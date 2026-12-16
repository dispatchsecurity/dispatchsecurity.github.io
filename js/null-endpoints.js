/**
 * NULL ITSM — Endpoint Management module client (frontend only).
 *
 * Shared helpers for the Endpoints console, Endpoint Detail, System
 * Manager, Patching, Vulnerabilities and Endpoint Groups pages. Every
 * call goes through window.NULLApi.getClient() — this file never edits
 * js/null-api.js and never talks to the backend directly.
 *
 * Two modes, same as null-tickets.js:
 *  - 'api'  — a configured backend with a live session; all data comes
 *             from the backend. Nothing is invented.
 *  - 'demo' — no backend: the pages keep their existing demo behaviour
 *             (her two real devices in "Your Devices", empty fleet).
 *
 * Honesty rules built into the helpers:
 *  - Liveness is DERIVED from last_seen_at, never from the row existing:
 *    Online only when a heartbeat arrived inside the 35-minute window
 *    (30-minute agent check-in + grace). Anything older is Stale; a
 *    device that never checked in is "Enrolled — awaiting first
 *    check-in".
 *  - Jobs are issued through the backend and stay "pending" until an
 *    agent reports a result. The UI must show that state, never a
 *    fabricated success.
 *  - Assigned user / department have no backend field (endpoint model
 *    carries no assignee; PATCH allows display_name/hostname only), so
 *    the console shows "—" and the gap is documented in the boundary
 *    report — it never guesses an owner.
 */
(function () {
  'use strict';

  var API = '/api/v1';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function errMessage(err) {
    if (!err) return 'Request failed.';
    if (typeof err === 'string') return err;
    /* Field errors first: a generic detail string ('Validation error')
       must not shadow the specific per-field messages. */
    if (err.errors && Array.isArray(err.errors) && err.errors.length) {
      return err.errors.map(function (e) {
        if (typeof e === 'string') return e;
        var field = e && e.loc && e.loc.length ? e.loc[e.loc.length - 1] : null;
        return (field ? field + ': ' : '') + ((e && e.msg) || 'invalid value');
      }).join('; ');
    }
    if (err.detail) {
      if (typeof err.detail === 'string') return err.detail;
      if (err.detail.message) return err.detail.message;
      return 'Validation failed.';
    }
    if (err.message) return err.message;
    return 'Request failed (status ' + (err.status || '?') + ').';
  }

  function relTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    var s = Math.floor((Date.now() - d.getTime()) / 1000);
    /* Future check-ins (beyond 5 minutes of clock skew) are not
       "just now": show the date and flag it. */
    if (s < -300) {
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + ' (future)';
    }
    if (s < 5) return 'just now';
    if (s < 60) return s + 's ago';
    var m = Math.floor(s / 60);
    if (m < 60) return m + ' min ago';
    var h = Math.floor(m / 60);
    if (h < 24) return h + 'h ' + (m % 60) + 'm ago';
    var days = Math.floor(h / 24);
    if (days < 7) return days + (days === 1 ? ' day ago' : ' days ago');
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: 'numeric', minute: '2-digit'
    });
  }

  function q(path, params) {
    if (!params) return path;
    var parts = [];
    Object.keys(params).forEach(function (k) {
      var v = params[k];
      if (v === undefined || v === null || v === '') return;
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    });
    return parts.length ? path + '?' + parts.join('&') : path;
  }

  /* ---------------- API-mode detection (mirrors null-tickets.js) ---------------- */
  var _state = null;
  var _stateWaiters = [];
  function resolveState() {
    if (_state) return Promise.resolve(_state);
    return new Promise(function (resolve) {
      _stateWaiters.push(resolve);
      if (_stateWaiters.length > 1) return;
      var waited = 0;
      var timer = setInterval(function () {
        waited += 100;
        var B = window.NULLApi;
        if (B) { clearInterval(timer); finish(); return; }
        if (waited >= 5000) { clearInterval(timer); finish(); }
      }, 100);
      function finish() {
        var B = window.NULLApi;
        var st = 'demo';
        if (B && typeof B.isConfigured === 'function' && B.isConfigured()) {
          B.checkApi().then(function (ok) {
            if (!ok) st = 'down';
            else if (!B.hasApiSession()) st = 'signedout';
            else st = 'api';
            _state = st;
            flush(st);
          });
          return;
        }
        _state = st;
        flush(st);
      }
      function flush(st) {
        var ws = _stateWaiters;
        _stateWaiters = [];
        if (st !== "api" && window.NullShell && window.NullShell.labelDemoIdentity) {
          window.NullShell.labelDemoIdentity(st);
        }
        ws.forEach(function (fn) { fn(st); });
      }
    });
  }
  function whenReady(cb) { resolveState().then(cb); }
  function isApi() { return _state === 'api'; }

  function client() { return window.NULLApi.getClient(); }
  /* In-flight mutation dedupe: an identical non-GET request (same
     method, path, and body) issued while the first is still in
     flight returns the first request's promise instead of sending a
     second one. Double clicks and Enter spam on create, approve,
     delete, and submit controls therefore cannot create duplicates,
     even where a control was not disabled. Sequential repeats after
     the first settles are unaffected. */
  var _inflight = {};
  function dedupeKey(path, opts) {
    var method = String((opts && opts.method) || "GET").toUpperCase();
    if (method === "GET" || method === "HEAD") return null;
    var body = "";
    try { body = JSON.stringify((opts && opts.body) || null); } catch (e) { body = ""; }
    return method + " " + path + " " + body;
  }
  function deduped(key, promise) {
    _inflight[key] = promise;
    var clear = function () { if (_inflight[key] === promise) delete _inflight[key]; };
    promise.then(clear, clear);
    return promise;
  }
  function req(path, opts) {
    var key = dedupeKey(path, opts);
    if (key && _inflight[key]) return _inflight[key];
    var promise = client().request(path, opts || {});
    return key ? deduped(key, promise) : promise;
  }

  /* Capped list with a real total. The frozen typed wrappers send no
     limit and no query, so these go through request() directly (the
     bridge passes the path and query string through verbatim). The
     envelope unwraps back to the array callers already expect,
     carrying totalCount and truncated; a bare-array answer from an
     older backend passes through with neither flag, so no disclosure
     is claimed that the backend did not support. */
  function listWithTotal(path, params) {
    var p = Object.assign({ limit: 500 }, params || {}, { include_total: true });
    return req(q(path, p)).then(function (d) {
      if (d && !Array.isArray(d) && Array.isArray(d.items)) {
        var rows = d.items;
        rows.totalCount = typeof d.total === 'number' ? d.total : rows.length;
        rows.truncated = rows.totalCount > rows.length;
        return rows;
      }
      return Array.isArray(d) ? d : [];
    });
  }
  function truncationText(rows, noun) {
    if (!rows || !rows.truncated) return '';
    return 'Showing the first ' + rows.length + ' of ' + rows.totalCount +
      ' ' + noun + '. Counts and search on this page cover the loaded records only.';
  }

  /* ---------------- identity / permissions ---------------- */
  var _me = null;
  function me(force) {
    if (_me && !force) return Promise.resolve(_me);
    return req(API + '/me/permissions').then(function (d) {
      _me = d || {};
      _me.permissions = _me.permissions || [];
      _me.modules = _me.modules || [];
      return _me;
    });
  }
  function hasPerm(code) {
    return (_me && _me.permissions || []).indexOf(code) !== -1;
  }

  /* ---------------- endpoints ---------------- */
  function listEndpoints() { return listWithTotal(API + '/endpoints'); }
  function getEndpoint(id) { return client().getEndpoint(id); }
  function getEndpointInventory(id) { return listWithTotal(API + '/endpoints/' + encodeURIComponent(id) + '/inventory'); }
  function listEndpointJobs(id) { return listWithTotal(API + '/endpoints/' + encodeURIComponent(id) + '/jobs'); }
  function updateEndpoint(id, patch) { return client().updateEndpoint(id, patch); }
  function revokeEndpoint(id) { return client().revokeEndpoint(id); }
  function issueEndpointJob(id, type, payload) {
    return client().issueEndpointJob(id, { type: type, payload: payload || {} });
  }
  function listAgentReleases() { return listWithTotal(API + '/endpoints/releases'); }
  /* Browser inventory (computed from collected software) and
     DEX-lite utilization (agent heartbeat samples). Both are
     summary-plus-items envelopes, not bare lists, so they return
     the response object as-is. */
  function getBrowserInventory(params) {
    return req(q(API + '/endpoints/browser-inventory', params || {}));
  }
  function getUtilization(params) {
    return req(q(API + '/endpoints/utilization', params || {}));
  }
  function getEndpointUtilization(id, params) {
    return req(q(API + '/endpoints/' + encodeURIComponent(id) + '/utilization', params || {}));
  }
  /* Cross-module posture summary and fleet software aggregation
     (computed reads; summary envelopes, returned as-is). */
  function getPostureSummary() {
    return req(API + '/endpoints/posture-summary');
  }
  function getSoftwareInventory(params) {
    return req(q(API + '/endpoints/software-inventory', params || {}));
  }
  function getInventoryChanges(id) {
    return req(API + '/endpoints/' + encodeURIComponent(id) + '/inventory-changes');
  }
  function getFleetComposition() {
    return req(API + '/endpoints/fleet-composition');
  }
  function getAgentJobSummary() {
    return req(API + '/endpoints/agent-job-summary');
  }
  function listEnrollmentTokens() { return listWithTotal(API + '/endpoints/enrollment-tokens'); }
  function createEnrollmentToken(hours) { return client().createEnrollmentToken(hours || 24); }
  function revokeEnrollmentToken(id) { return client().revokeEnrollmentToken(id); }

  /* ---------------- patching ---------------- */
  function listPatches() { return listWithTotal(API + '/patching/patches'); }
  function listPatchFindings() { return listWithTotal(API + '/patching/findings'); }
  function listPatchScans() { return listWithTotal(API + '/patching/scans'); }
  function createPatchScan(endpointId) {
    return req(API + '/patching/scans', { method: 'POST', body: { endpoint_id: endpointId } });
  }
  function getPatchScan(scanId) {
    return req(API + '/patching/scans/' + encodeURIComponent(scanId));
  }
  function listPatchDeployments() { return listWithTotal(API + '/patching/deployments'); }
  function getPatchDeployment(id) {
    return req(API + '/patching/deployments/' + encodeURIComponent(id));
  }
  function createPatchDeployment(d) { return client().createPatchDeployment(d); }
  function approvePatchDeployment(id) { return client().approvePatchDeployment(id); }
  function executePatchDeployment(id) { return client().executePatchDeployment(id); }
  function cancelPatchDeployment(id) { return client().cancelPatchDeployment(id); }
  function verifyPatchDeployment(id) { return client().verifyPatchDeployment(id); }

  /* ---------------- application distribution (Phase 3) ---------------- */
  function listAppPackages() { return listWithTotal(API + '/apps/packages'); }
  function createAppPackage(d) { return req(API + '/apps/packages', { method: 'POST', body: d }); }
  function listAppDeployments() { return listWithTotal(API + '/apps/deployments'); }
  function getAppDeployment(id) {
    return req(API + '/apps/deployments/' + encodeURIComponent(id));
  }
  function createAppDeployment(d) { return req(API + '/apps/deployments', { method: 'POST', body: d }); }
  function approveAppDeployment(id) {
    return req(API + '/apps/deployments/' + encodeURIComponent(id) + '/approve', { method: 'POST', body: {} });
  }
  function executeAppDeployment(id) {
    return req(API + '/apps/deployments/' + encodeURIComponent(id) + '/execute', { method: 'POST', body: {} });
  }
  function cancelAppDeployment(id) {
    return req(API + '/apps/deployments/' + encodeURIComponent(id) + '/cancel', { method: 'POST', body: {} });
  }
  function verifyAppDeployment(id) {
    return req(API + '/apps/deployments/' + encodeURIComponent(id) + '/verify', { method: 'POST', body: {} });
  }

  /* ---------------- device policies, diagnostics (Phase 3) ---------------- */
  function listDevicePolicies(endpointId) {
    return listWithTotal(API + '/endpoints/' + encodeURIComponent(endpointId) + '/policies');
  }
  function createDevicePolicy(endpointId, d) {
    return req(API + '/endpoints/' + encodeURIComponent(endpointId) + '/policies', { method: 'POST', body: d });
  }
  function approveDevicePolicy(endpointId, policyId) {
    return req(API + '/endpoints/' + encodeURIComponent(endpointId) + '/policies/' + encodeURIComponent(policyId) + '/approve', { method: 'POST', body: {} });
  }
  function applyDevicePolicy(endpointId, policyId) {
    return req(API + '/endpoints/' + encodeURIComponent(endpointId) + '/policies/' + encodeURIComponent(policyId) + '/apply', { method: 'POST', body: {} });
  }
  function issueDiagnostics(endpointId) {
    return issueEndpointJob(endpointId, 'diagnostics', {});
  }
  function latestDiagnostics(endpointId) {
    return listEndpointJobs(endpointId).then(function (jobs) {
      var diags = (jobs || []).filter(function (j) { return j.type === 'diagnostics'; });
      return diags.length ? diags[0] : null;
    });
  }

  /* ---------------- vulnerabilities ---------------- */
  function listVulnEngines() { return listWithTotal(API + '/vulnerabilities/engines'); }
  function createVulnEngine(e) { return client().createVulnEngine(e); }
  function deleteVulnEngine(id) { return client().deleteVulnEngine(id); }
  function setDefaultVulnEngine(id) { return client().setDefaultVulnEngine(id); }
  function getVulnSummary() { return client().getVulnSummary(); }
  function listVulnFindings() { return listWithTotal(API + '/vulnerabilities/findings'); }
  function getVulnFinding(id) { return client().getVulnFinding(id); }
  function updateVulnFinding(id, patch) { return client().updateVulnFinding(id, patch); }
  function remediateVulnFinding(id) { return client().remediateVulnFinding(id); }
  function verifyVulnFinding(id) { return client().verifyVulnFinding(id); }
  function listVulnScans() { return listWithTotal(API + '/vulnerabilities/scans'); }
  function createVulnScan(body) {
    return req(API + '/vulnerabilities/scans', { method: 'POST', body: body });
  }
  function getVulnScan(id) {
    return req(API + '/vulnerabilities/scans/' + encodeURIComponent(id));
  }
  function importVulnScanResults(id, results) {
    return client().importVulnScanResults(id, results);
  }
  function listCves(filters) { return listWithTotal(API + '/vulnerabilities/cves', filters || {}); }
  /* Encryption and USB detection posture (computed server-side,
     detection only; summary envelope returned as-is). */
  function getEncryptionPosture() {
    return req(API + '/misconfigurations/encryption-posture');
  }

  /* ---------------- tickets (for the detail page's Related tab) ---------------- */
  function listTickets(params) {
    return listWithTotal(API + '/tickets', params || { limit: 100 });
  }

  /* ---------------- derived values (never invented) ---------------- */

  /** Device type derived from the OS the agent reported. */
  function deviceType(ep) {
    var os = String((ep && ep.os_name) || '');
    if (/macos/i.test(os)) return 'Mac';
    if (/ios/i.test(os)) return 'Mobile';
    if (/windows/i.test(os)) return 'Windows';
    if (/linux/i.test(os)) return 'Linux';
    return 'Device';
  }

  var LIVE_WINDOW_MS = 35 * 60 * 1000; // 30-min agent check-in + 5-min grace
  /**
   * Display liveness, derived from last_seen_at — never from the row
   * merely existing. Returns {label, live, stale, detail}.
   */
  function liveness(ep) {
    var st = String((ep && ep.status) || '');
    if (st === 'unenrolled') return { label: 'Unenrolled', live: false, stale: false, detail: 'Credential revoked' };
    if (!ep || !ep.last_seen_at) {
      return { label: 'Enrolled', live: false, stale: false, detail: 'Awaiting first check-in' };
    }
    var seen = new Date(ep.last_seen_at).getTime();
    if (isNaN(seen)) return { label: 'Unknown', live: false, stale: false, detail: 'No valid check-in time' };
    var age = Date.now() - seen;
    /* A check-in stamped in the future (device clock ahead, bad agent
       report) must not read Online indefinitely. */
    if (age < -5 * 60 * 1000) {
      return { label: 'Unknown', live: false, stale: false, detail: 'Check-in time is in the future: ' + relTime(ep.last_seen_at) };
    }
    if (age <= LIVE_WINDOW_MS) return { label: 'Online', live: true, stale: false, detail: 'Last seen ' + relTime(ep.last_seen_at) };
    return { label: 'Stale', live: false, stale: true, detail: 'Last seen ' + relTime(ep.last_seen_at) };
  }

  /** Agent status line: Live only with a version AND a recent heartbeat. */
  function agentStatus(ep) {
    if (!ep) return '—';
    var lv = liveness(ep);
    if (lv.live) return 'Live' + (ep.agent_version ? ' · v' + ep.agent_version : '');
    if (!ep.last_seen_at) return 'Not seen yet';
    return 'Not live · ' + lv.detail;
  }

  /**
   * Patch state for one endpoint. Compliant requires proof: the
   * patch findings source loaded, scan evidence exists for this
   * endpoint (a completed patch scan, or patch findings recorded
   * from one), and no missing findings are open. A failed load or
   * an endpoint with no scan recorded is Unknown, never compliant:
   * an empty findings list alone proves nothing.
   * evidence: {scans, findingsLoaded, scansLoaded}. Callers that
   * pass no evidence get Unknown rather than a guessed compliant.
   */
  function patchCompliance(ep, findings, evidence) {
    var mine = (findings || []).filter(function (f) { return String(f.endpoint_id) === String(ep.id); });
    var open = mine.filter(function (f) { return f.status === 'missing'; });
    var crit = open.filter(function (f) {
      return String(f.patch_severity || '').toLowerCase() === 'critical';
    }).length;
    var ev = evidence || {};
    var findingsLoaded = ev.findingsLoaded === true;
    var scansLoaded = ev.scansLoaded === true;
    var scanned = mine.length > 0 || (ev.scans || []).some(function (s) {
      return String(s.endpoint_id) === String(ep.id) && s.status === 'completed';
    });
    var state, label;
    if (open.length > 0) {
      state = 'missing';
      label = open.length + ' missing' + (crit ? ' · ' + crit + ' critical' : '');
    } else if (!findingsLoaded || !scansLoaded) {
      state = 'unknown';
      label = 'Unknown: patch data not loaded';
    } else if (!scanned) {
      state = 'unknown';
      label = 'Unknown: no scan recorded';
    } else {
      state = 'compliant';
      label = 'Compliant';
    }
    return {
      total: mine.length, open: open.length, critical: crit,
      compliant: state === 'compliant', state: state, label: label,
      scanned: scanned
    };
  }

  /** Open vulnerability count for one endpoint from the findings list. */
  function openVulnCount(ep, findings) {
    return (findings || []).filter(function (f) {
      return String(f.endpoint_id) === String(ep.id) &&
        (f.status === 'open' || f.status === 'in_progress');
    }).length;
  }

  /* ---------------- CSV export (client-side, from loaded rows only) ---------------- */
  function downloadCsv(filename, headers, rows) {
    function cell(v) {
      var s = String(v == null ? '' : v);
      if (/^[\t\r\n]/.test(s) || /^ *[=+\-@|%]/.test(s)) s = "'" + s;
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    var lines = [headers.map(cell).join(',')];
    rows.forEach(function (r) { lines.push(r.map(cell).join(',')); });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------------- endpoint groups (API, migration 0050) ----------------
   * Saved groups are real server data: org-scoped static sets of
   * endpoints, shared with every admin in the org. Reads need
   * endpoints:read, writes endpoints:manage.
   */
  function listEndpointGroups() { return listWithTotal(API + '/endpoint-groups'); }
  function createEndpointGroup(d) {
    return req(API + '/endpoint-groups', { method: 'POST', body: d });
  }
  function updateEndpointGroup(id, patch) {
    return req(API + '/endpoint-groups/' + encodeURIComponent(id), { method: 'PATCH', body: patch });
  }
  function deleteEndpointGroup(id) {
    return req(API + '/endpoint-groups/' + encodeURIComponent(id), { method: 'DELETE' });
  }
  function addEndpointGroupMembers(id, endpointIds) {
    return req(API + '/endpoint-groups/' + encodeURIComponent(id) + '/members',
      { method: 'POST', body: { endpoint_ids: endpointIds } });
  }
  function removeEndpointGroupMember(id, endpointId) {
    return req(API + '/endpoint-groups/' + encodeURIComponent(id) + '/members/' +
      encodeURIComponent(endpointId), { method: 'DELETE' });
  }

  /* ---------------- deployment policies (API, migration 0051) ----------------
   * Org-scoped OS update policies. macOS delivery mode is DDM, which
   * is not yet connected: delivery_connected is always false today
   * and the UI labels it as such. Reads need patching:read, writes
   * patching:deploy.
   */
  function listDeploymentPolicies() { return listWithTotal(API + '/deployment-policies'); }
  function createDeploymentPolicy(d) {
    return req(API + '/deployment-policies', { method: 'POST', body: d });
  }
  function updateDeploymentPolicy(id, patch) {
    return req(API + '/deployment-policies/' + encodeURIComponent(id), { method: 'PATCH', body: patch });
  }
  function deleteDeploymentPolicy(id) {
    return req(API + '/deployment-policies/' + encodeURIComponent(id), { method: 'DELETE' });
  }
  function deploymentAnnouncementState() {
    return req(API + '/deployment-policies/announcement');
  }
  function dismissDeploymentAnnouncement() {
    return req(API + '/deployment-policies/announcement/dismiss', { method: 'POST', body: {} });
  }

  /* ---------------- draft device groups (browser-local only) ----------------
   * Demo mode only: with no API session there is nowhere server-side
   * to save a group, so demo groups live in localStorage and are
   * labelled as drafts on the page. They are never presented as
   * server data, and API mode never reads or writes them as groups.
   */
  var GROUP_KEY = 'null-itsm-endpoint-groups-v1';
  function loadDraftGroups() {
    try {
      var raw = localStorage.getItem(GROUP_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveDraftGroups(groups) {
    try { localStorage.setItem(GROUP_KEY, JSON.stringify(groups || [])); } catch (e) {}
  }

  window.NULLEndpoints = {
    whenReady: whenReady,
    isApi: isApi,
    me: me,
    hasPerm: hasPerm,
    esc: esc,
    errMessage: errMessage,
    relTime: relTime,
    fmtDateTime: fmtDateTime,
    listEndpoints: listEndpoints,
    getEndpoint: getEndpoint,
    getEndpointInventory: getEndpointInventory,
    listEndpointJobs: listEndpointJobs,
    updateEndpoint: updateEndpoint,
    revokeEndpoint: revokeEndpoint,
    issueEndpointJob: issueEndpointJob,
    listAgentReleases: listAgentReleases,
    getBrowserInventory: getBrowserInventory,
    getUtilization: getUtilization,
    getEndpointUtilization: getEndpointUtilization,
    getPostureSummary: getPostureSummary,
    getSoftwareInventory: getSoftwareInventory,
    getInventoryChanges: getInventoryChanges,
    getFleetComposition: getFleetComposition,
    getAgentJobSummary: getAgentJobSummary,
    listEnrollmentTokens: listEnrollmentTokens,
    createEnrollmentToken: createEnrollmentToken,
    revokeEnrollmentToken: revokeEnrollmentToken,
    listPatches: listPatches,
    listPatchFindings: listPatchFindings,
    listPatchScans: listPatchScans,
    createPatchScan: createPatchScan,
    getPatchScan: getPatchScan,
    listPatchDeployments: listPatchDeployments,
    getPatchDeployment: getPatchDeployment,
    createPatchDeployment: createPatchDeployment,
    approvePatchDeployment: approvePatchDeployment,
    executePatchDeployment: executePatchDeployment,
    cancelPatchDeployment: cancelPatchDeployment,
    verifyPatchDeployment: verifyPatchDeployment,
    listAppPackages: listAppPackages,
    createAppPackage: createAppPackage,
    listAppDeployments: listAppDeployments,
    getAppDeployment: getAppDeployment,
    createAppDeployment: createAppDeployment,
    approveAppDeployment: approveAppDeployment,
    executeAppDeployment: executeAppDeployment,
    cancelAppDeployment: cancelAppDeployment,
    verifyAppDeployment: verifyAppDeployment,
    listDevicePolicies: listDevicePolicies,
    createDevicePolicy: createDevicePolicy,
    approveDevicePolicy: approveDevicePolicy,
    applyDevicePolicy: applyDevicePolicy,
    issueDiagnostics: issueDiagnostics,
    latestDiagnostics: latestDiagnostics,
    listVulnEngines: listVulnEngines,
    createVulnEngine: createVulnEngine,
    deleteVulnEngine: deleteVulnEngine,
    setDefaultVulnEngine: setDefaultVulnEngine,
    getVulnSummary: getVulnSummary,
    listVulnFindings: listVulnFindings,
    getVulnFinding: getVulnFinding,
    updateVulnFinding: updateVulnFinding,
    remediateVulnFinding: remediateVulnFinding,
    verifyVulnFinding: verifyVulnFinding,
    listVulnScans: listVulnScans,
    createVulnScan: createVulnScan,
    getVulnScan: getVulnScan,
    importVulnScanResults: importVulnScanResults,
    listCves: listCves,
    getEncryptionPosture: getEncryptionPosture,
    listTickets: listTickets,
    listWithTotal: listWithTotal,
    truncationText: truncationText,
    deviceType: deviceType,
    liveness: liveness,
    agentStatus: agentStatus,
    patchCompliance: patchCompliance,
    openVulnCount: openVulnCount,
    downloadCsv: downloadCsv,
    listEndpointGroups: listEndpointGroups,
    createEndpointGroup: createEndpointGroup,
    updateEndpointGroup: updateEndpointGroup,
    deleteEndpointGroup: deleteEndpointGroup,
    addEndpointGroupMembers: addEndpointGroupMembers,
    removeEndpointGroupMember: removeEndpointGroupMember,
    listDeploymentPolicies: listDeploymentPolicies,
    createDeploymentPolicy: createDeploymentPolicy,
    updateDeploymentPolicy: updateDeploymentPolicy,
    deleteDeploymentPolicy: deleteDeploymentPolicy,
    deploymentAnnouncementState: deploymentAnnouncementState,
    dismissDeploymentAnnouncement: dismissDeploymentAnnouncement,
    loadDraftGroups: loadDraftGroups,
    saveDraftGroups: saveDraftGroups
  };
})();
