/* ==========================================================================
   NULL ITSM — Patching workspace console
   File: js/null-patching.js

   The Patching module's own console logic. It runs inside the shared shell
   (css/null-shell.css + js/null-shell.js) and talks to the backend only
   through window.NULLEndpoints (js/null-endpoints.js) and the frozen
   window.NULLApi client (js/null-api.js). It never edits either file.

   DATA RULES (from patch-workspace-audit.md — read it before changing this):
   - There is no patching summary endpoint. Every number on this page is a
     client-side derivation from the five real list endpoints, except the
     deployment reliability panel, which reads GET /patching/reliability
     when connected. The page says so. Nothing here is a trend: all
     metrics are current state.
   - Patch disposition (approved | declined | superseded) is set per
     patch from the catalog detail. Writes need patching:approve; the
     actions stay visible in API mode (the approve modal pattern) and a
     403 from the API is surfaced, not pre-hidden. Demo mode shows no
     disposition actions and never mutates demo data. A patch object
     with no disposition field (demo data, or an older backend) reads
     "Not recorded", never a guessed Approved, and its reliability
     reads "Not recorded" rather than "No deployments yet".
   - Finding statuses are missing | installed | failed | superseded.
     Only status "missing" counts as open. (An earlier helper filtered on
     "open" / "detected", which no finding ever has, so compliance always
     read 100%. That bug is fixed here; see openFindingsFor().)
   - Deployment statuses are draft | scheduled | approved | deploying |
     completed | failed | cancelled. There is no "verified" deployment
     status; verification is a separate verification_status field
     (pending | passed | failed | null) and never changes the deployment.
   - The frozen client's list methods send no query params even though the
     router supports filters, so this file filters client-side over the
     full lists. New single-object reads (GET /patches/{id}) go through the
     local req() helper, the same pattern js/null-endpoints.js uses; the
     frozen client is never edited.
   - Approve before execute is enforced by the backend (execute is allowed
     only from "approved") and by this UI: Execute is offered only for
     approved deployments; Verify is offered for deploying and completed.
   - A future scheduled_at is an execution decision, not a reminder: the
     server sweep fires a scheduled deployment when its time arrives,
     without further approval. The create form says so in plain language
     and requires an explicit acknowledgement before a scheduled
     deployment can be created.
   - Deployment policies are real API records (migration 0051), but
     delivery is not connected: no MDM/DDM channel and no agent
     OS-update enforcement job exist, and the UI labels that.
   - Maintenance windows are real API records
     (/api/v1/maintenance-windows, read patching:read, write
     patching:deploy) and gate deployment execution server-side:
     an applicable active window must be open, no applicable active
     window means unrestricted, and outside its windows a deployment
     waits (manual execute refused, scheduled stays scheduled).
     Manual restart and shutdown jobs are gated only by windows
     that opt in with gates_power_actions (default off, so older
     windows never suddenly block power jobs); a blocked power
     job is refused with the window and next opening named and
     no job created. There is no reboot policy and no emergency
     override. Demo mode stores no windows and
     never mutates server or demo data.
   - HONEST GAPS (no backend): reboot
     policy, vendor feed / patch repository,
     test groups and auto-approve, pre/post-deployment activities, user
     deferral, Wake on LAN, deployment editing, per-item retry / pause /
     delete, per-finding actions. Those views are labelled planned or
     unavailable; no control on this page pretends they work.
   ========================================================================== */
(function () {
  'use strict';

  var E = window.NULLEndpoints;
  if (!E) return;

  /* ------------------------------------------------------------------ state */
  var endpoints = [], findings = [], scans = [], deployments = [], patches = [];
  var appPackages = [], appDeployments = [];
  var depPolicies = [], depPoliciesError = null, depGroups = [];
  var maintWindows = [], maintWindowsError = null,
    maintWindowsErrorStatus = null, maintWindowsLoaded = false;
  var reliability = null, reliabilityError = null;
  var announcementDismissed = null; // null = unknown, do not show yet
  var perms = {}, permsLoaded = false, mode = 'loading';
  var partialFailed = false, loadedOnce = false;
  var epById = {}, patchById = {}, appPkgById = {};
  var currentView = 'overview';
  var filters = {
    findings: { status: 'missing', severity: '', endpoint: '', q: '' },
    scans: { status: '', endpoint: '', q: '' },
    catalog: { severity: '', disposition: '', q: '' },
    deployments: { status: '', q: '' }
  };

  /* ---------------------------------------------------------------- helpers */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function apiName(ep) { return (ep && (ep.display_name || ep.hostname)) || '—'; }
  function $(id) { return document.getElementById(id); }

  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 4200);
  }

  /* Direct request through the frozen client, same pattern as the module
     layer's req() in js/null-endpoints.js. Used only for routes with no
     wrapper anywhere (GET /api/v1/patching/patches/{id}). */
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
    var promise = window.NULLApi.getClient().request(path, opts || {});
    return key ? deduped(key, promise) : promise;
  }
  function getPatch(id) {
    return req('/api/v1/patching/patches/' + encodeURIComponent(id));
  }

  function sevOf(f) { return String(f.patch_severity || '').toLowerCase(); }

  /* Newest-first date comparator: missing or invalid dates sort last
     instead of poisoning the sort with NaN. */
  function dateDesc(aVal, bVal) {
    var ta = Date.parse(aVal || ''), tb = Date.parse(bVal || '');
    if (isNaN(ta) && isNaN(tb)) return 0;
    if (isNaN(ta)) return 1;
    if (isNaN(tb)) return -1;
    return tb - ta;
  }

  /* FIX (audit 6.1): real finding statuses are missing / installed / failed /
     superseded. The old helper filtered on "open" / "detected", which no
     finding ever has, so it always returned empty and compliance always
     read 100%. */
  function openFindingsFor(epId) {
    return findings.filter(function (f) {
      return String(f.endpoint_id) === String(epId) && f.status === 'missing';
    });
  }
  function missingFindings() {
    return findings.filter(function (f) { return f.status === 'missing'; });
  }

  function depStatusLabel(s) {
    return { draft: 'Draft', scheduled: 'Scheduled', approved: 'Approved',
      deploying: 'Deploying', completed: 'Completed', failed: 'Failed',
      timed_out: 'Timed out', cancelled: 'Cancelled' }[s] || String(s || '—');
  }
  function depStatusClass(s) {
    return { draft: 'st-neutral', scheduled: 'st-neutral', approved: 'st-ok',
      deploying: 'st-warn', completed: 'st-ok', failed: 'st-crit',
      timed_out: 'st-warn', cancelled: 'st-neutral' }[s] || 'st-neutral';
  }
  function sevClass(sev) {
    return { critical: 'sev-critical', high: 'sev-high',
      medium: 'sev-medium', low: 'sev-low' }[String(sev || '').toLowerCase()] || 'sev-low';
  }
  function can(action) { return !!perms[action]; }

  /* ------------------------------------------------- disposition, reliability */
  /* Null when the patch object carries no disposition field at all
     (demo data or an older backend): display "Not recorded", do not
     guess Approved. */
  function dispositionOf(p) {
    var d = String((p && p.disposition) || '').toLowerCase();
    return (d === 'approved' || d === 'declined' || d === 'superseded') ? d : null;
  }
  function dispositionLabel(d) {
    return { approved: 'Approved', declined: 'Declined', superseded: 'Superseded' }[d] || 'Not recorded';
  }
  function dispositionBadge(p) {
    var d = dispositionOf(p);
    if (!d) return '<span class="dim">Not recorded</span>';
    var cls = d === 'approved' ? 'st-ok' : d === 'declined' ? 'st-declined' : 'st-superseded';
    return '<span class="st ' + cls + '">' + dispositionLabel(d) + '</span>';
  }
  function relCounts(p) {
    return {
      ok: Number(p.deployment_succeeded) || 0,
      failed: Number(p.deployment_failed) || 0,
      timedOut: Number(p.deployment_timed_out) || 0
    };
  }
  function relCountsText(c) {
    var parts = [c.ok + ' ok', c.failed + ' failed'];
    if (c.timedOut > 0) parts.push(c.timedOut + ' timed out');
    return parts.join(', ');
  }
  /* Reliability cell/detail text. Fields absent entirely reads
     "Not recorded"; fields present with a null rate means the patch
     has no completed deployment items yet. */
  function reliabilityHtml(p) {
    var recorded = p && (p.reliability_rate !== undefined ||
      p.deployment_succeeded !== undefined || p.deployment_failed !== undefined ||
      p.deployment_timed_out !== undefined);
    if (!recorded) return '<span class="dim">Not recorded</span>';
    var rate = (p.reliability_rate == null || isNaN(Number(p.reliability_rate)))
      ? null : Number(p.reliability_rate);
    if (rate === null) return '<span class="dim">No deployments yet</span>';
    var counts = relCountsText(relCounts(p));
    return '<span title="' + esc(counts) + '">' + Math.round(rate * 100) + '%</span>' +
      '<span class="pw-rel-sub">' + esc(counts) + '</span>';
  }

  /* ------------------------------------------------------- view switching */
  var VIEWS = ['overview', 'scans', 'findings', 'catalog', 'deployments',
    'applications', 'policies', 'windows', 'reboot'];

  function showView(name, opts) {
    if (VIEWS.indexOf(name) < 0) name = 'overview';
    currentView = name;
    document.querySelectorAll('.pw-view').forEach(function (v) {
      v.hidden = v.getAttribute('data-view') !== name;
    });
    document.querySelectorAll('.null-side-item').forEach(function (a) {
      var on = a.getAttribute('href') === '#view-' + name;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (!opts || opts.pushHash !== false) {
      try { history.replaceState(null, '', '#view-' + name); } catch (e) {}
    }
    var shell = $('null-shell');
    if (shell) shell.classList.remove('null-shell--sidebar-open');
    renderView(name);
    var main = $('null-main');
    if (main) main.scrollTop = 0;
    window.scrollTo(0, 0);
  }

  function renderView(name) {
    if (name === 'overview') { renderKpis(); renderCharts(); renderDepStatus(); renderReliability(); }
    else if (name === 'scans') renderScans();
    else if (name === 'findings') renderFindings();
    else if (name === 'catalog') renderCatalog();
    else if (name === 'deployments') renderDeployments();
    else if (name === 'applications') renderApplications();
    else if (name === 'policies') { renderDeploymentPolicies(); renderDraftPolicies(); }
    else if (name === 'windows') renderMaintenanceWindows();
  }

  function renderAll() {
    renderAnnouncement();
    renderView(currentView);
    renderSidebarBadges();
    updateQuickActions();
    updateAppForms();
  }

  /* App package and app deployment creation need patching:deploy.
     In API mode the forms disable without it (and while permissions
     load); demo keeps them usable so the demo qualification error
     on submit still explains itself. */
  function updateAppForms() {
    ['appPkgForm', 'appDepForm'].forEach(function (id) {
      var form = $(id);
      if (!form) return;
      var gated = mode === 'api' && !(permsLoaded && perms['patching:deploy']);
      form.querySelectorAll('input, select, button').forEach(function (el) {
        el.disabled = gated;
        el.title = gated
          ? (permsLoaded
            ? 'Creating approved packages and app deployments needs patch deploy access, which your role does not have.'
            : 'Your permissions are still loading.')
          : '';
      });
      var noteId = id + 'PermNote';
      var note = $(noteId);
      if (gated && permsLoaded) {
        if (!note) {
          note = document.createElement('p');
          note.id = noteId;
          note.className = 'pw-note';
          note.setAttribute('role', 'status');
          form.parentNode.insertBefore(note, form);
        }
        note.textContent = 'Your role can view approved packages and app deployments but not create them. Creating needs patch deploy access.';
        note.hidden = false;
      } else if (note) {
        note.hidden = true;
      }
    });
  }

  /* ------------------------------------------------------------- overview */
  function setText(id, value) {
    var el = $(id);
    if (el) el.textContent = value;
  }

  function renderKpis() {
    var total = endpoints.length;
    var missing = missingFindings();
    var behind = 0, crit = 0;
    endpoints.forEach(function (ep) {
      var open = openFindingsFor(ep.id);
      if (open.length > 0) behind++;
      open.forEach(function (f) { if (sevOf(f) === 'critical') crit++; });
    });
    var compliant = total - behind;
    var openDeps = deployments.filter(function (d) {
      return d.status === 'draft' || d.status === 'scheduled' ||
        d.status === 'approved' || d.status === 'deploying';
    }).length;
    var awaiting = deployments.filter(function (d) {
      return d.status === 'draft' || d.status === 'scheduled';
    }).length;

    setText('kpiTotal', String(total));
    setText('kpiPatched', String(compliant));
    setText('kpiBehind', String(behind));
    setText('kpiCompliance', total === 0 ? '—' : Math.round(compliant / total * 100) + '%');
    setText('kpiMissing', String(missing.length));
    setText('kpiMissingCrit', crit + ' critical');
    setText('kpiOpen', String(openDeps));
    setText('kpiAwaiting', awaiting + ' awaiting approval');

    var pill = $('modePill');
    if (pill) {
      pill.textContent = mode === 'loading' ? 'Loading patching data…'
        : mode !== 'api' ? pillTextForMode()
        : !loadedOnce ? 'Loading patching data…'
        : (total === 0 ? 'No patch data yet'
          : behind === 0 ? 'All endpoints patch compliant'
          : behind + ' endpoint' + (behind === 1 ? '' : 's') + ' behind on patches')
          + (partialFailed ? ' (some lists failed to refresh, figures may be stale)' : '');
    }
    var dot = $('modeDot');
    if (dot) {
      dot.style.background = (mode === 'api' && loadedOnce && !partialFailed)
        ? 'var(--jade)' : 'var(--ink-faint,#8a8a8a)';
    }
  }

  function pillTextForMode() {
    if (mode === 'loading') return 'Loading patching data…';
    if (mode === 'down') return 'Backend unreachable';
    if (mode === 'signedout') return 'Sign in to connect';
    return 'Demo view, no backend';
  }

  function barRow(label, count, total, tone) {
    var pct = total > 0 ? Math.round(count / total * 100) : 0;
    return '<div class="pw-bar"><span class="pw-bar-label">' + esc(label) + '</span>' +
      '<span class="pw-bar-track"><span class="pw-bar-fill ' + tone + '" style="width:' + pct + '%"></span></span>' +
      '<span class="pw-bar-val">' + count + ' · ' + pct + '%</span></div>';
  }

  /* Current-state bars only. There is no history endpoint, so nothing here
     is a trend; the old "Last 30 Days" label was wrong. */
  function renderCharts() {
    var total = endpoints.length;
    var compliant = 0, critEp = 0, nonCritEp = 0;
    endpoints.forEach(function (ep) {
      var open = openFindingsFor(ep.id);
      if (open.length === 0) compliant++;
      else if (open.some(function (f) { return sevOf(f) === 'critical'; })) critEp++;
      else nonCritEp++;
    });
    var cb = $('stateBars');
    if (cb) {
      cb.innerHTML = total === 0
        ? '<p class="pw-empty">No compliance data yet. No endpoints enrolled.</p>'
        : barRow('Fully patched', compliant, total, 'bar-ok') +
          barRow('Missing non-critical patches', nonCritEp, total, 'bar-warn') +
          barRow('Missing critical patches', critEp, total, 'bar-crit');
    }
    var sev = { critical: 0, high: 0, medium: 0, low: 0 };
    missingFindings().forEach(function (f) {
      var s = sevOf(f);
      if (sev[s] !== undefined) sev[s]++;
    });
    var missTotal = missingFindings().length;
    var sb = $('sevBars');
    if (sb) {
      sb.innerHTML = missTotal === 0
        ? '<p class="pw-empty">No missing patches. Every enrolled endpoint is current on the patches the agents have reported.</p>'
        : barRow('Critical', sev.critical, missTotal, 'bar-crit') +
          barRow('High', sev.high, missTotal, 'bar-warn') +
          barRow('Medium', sev.medium, missTotal, 'bar-neutral') +
          barRow('Low', sev.low, missTotal, 'bar-neutral');
    }
  }

  /* Deployment status counts, plus verification outcomes and failed
     deployments in the last 7 days keyed off updated_at (the last state
     change), not created_at. */
  function renderDepStatus() {
    var host = $('depStatusList');
    if (!host) return;
    var counts = {};
    deployments.forEach(function (d) {
      counts[d.status] = (counts[d.status] || 0) + 1;
    });
    var order = ['draft', 'scheduled', 'approved', 'deploying', 'completed', 'failed', 'cancelled'];
    var rows = order.filter(function (s) { return counts[s]; }).map(function (s) {
      return '<div class="pw-stat-row"><span class="st ' + depStatusClass(s) + '">' +
        esc(depStatusLabel(s)) + '</span><b>' + counts[s] + '</b></div>';
    }).join('');
    if (!rows) rows = '<p class="pw-empty">No deployments yet.</p>';
    var nowMs = Date.now();
    var weekAgo = nowMs - 7 * 24 * 3600 * 1000;
    var failed7 = deployments.filter(function (d) {
      var ts = d.updated_at ? Date.parse(d.updated_at) : NaN;
      return d.status === 'failed' && !isNaN(ts) && ts >= weekAgo && ts <= nowMs;
    }).length;
    var ver = { passed: 0, failed: 0, pending: 0 };
    deployments.forEach(function (d) {
      if (d.verification_status && ver[d.verification_status] !== undefined) ver[d.verification_status]++;
    });
    host.innerHTML = rows +
      '<div class="pw-stat-row"><span>Failed, last 7 days (by last update)</span><b>' + failed7 + '</b></div>' +
      '<div class="pw-stat-row"><span>Verification passed</span><b>' + ver.passed + '</b></div>' +
      '<div class="pw-stat-row"><span>Verification failed</span><b>' + ver.failed + '</b></div>' +
      '<div class="pw-stat-row"><span>Verification pending</span><b>' + ver.pending + '</b></div>';
  }

  /* Deployment reliability from GET /patching/reliability. Demo and
     other non-API modes show an honest not-connected state with no
     invented numbers; a failed load says so instead of reading zero. */
  function renderReliability() {
    var host = $('reliabilityBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="pw-empty">' + (mode === 'loading'
        ? 'Loading patching data…'
        : 'Deployment reliability is available when connected to the backend. No reliability figures are shown in this mode.') + '</p>';
      return;
    }
    if (reliabilityError) {
      host.innerHTML = '<p class="pw-empty">Deployment reliability could not be loaded: ' +
        esc(reliabilityError) + ' This does not mean there have been no deployments.</p>';
      return;
    }
    if (!reliability) {
      host.innerHTML = '<p class="pw-empty">Loading deployment reliability…</p>';
      return;
    }
    var r = reliability;
    function num(v) { return v == null || isNaN(Number(v)) ? 'Not recorded' : String(Number(v)); }
    var rate = (r.reliability_rate == null || isNaN(Number(r.reliability_rate)))
      ? null : Number(r.reliability_rate);
    function row(label, value) {
      return '<div class="pw-stat-row"><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>';
    }
    host.innerHTML =
      row('Deployment reliability', rate === null
        ? 'No completed deployment items yet'
        : Math.round(rate * 100) + '%') +
      row('Items succeeded', num(r.items_succeeded)) +
      row('Items failed', num(r.items_failed)) +
      row('Items timed out', num(r.items_timed_out)) +
      row('Items skipped', num(r.items_skipped)) +
      row('Patches approved', num(r.patches_approved)) +
      row('Patches declined', num(r.patches_declined)) +
      row('Patches superseded', num(r.patches_superseded)) +
      row('Missing findings', num(r.findings_missing)) +
      row('Missing findings on declined patches', num(r.findings_missing_declined)) +
      row('Superseded findings', num(r.findings_superseded));
  }

  /* ------------------------------------------------------------ quick actions */
  function updateQuickActions() {
    document.querySelectorAll('[data-qa]').forEach(function (btn) {
      var action = btn.getAttribute('data-qa');
      var need = { scan: 'endpoints:scan', approve: 'patching:approve',
        deploy: 'patching:deploy' }[action];
      if (mode !== 'api') { btn.disabled = false; return; }
      if (need && permsLoaded && !perms[need]) {
        btn.disabled = true;
        btn.title = 'Requires the ' + need + ' permission, which this account does not list.';
      } else {
        btn.disabled = false;
        btn.title = '';
      }
    });
  }

  /* ------------------------------------------------------------- scan history */
  function filteredScans() {
    var f = filters.scans;
    return scans.slice().sort(function (a, b) {
      return dateDesc(a.created_at, b.created_at);
    }).filter(function (s) {
      if (f.status && String(s.status) !== f.status) return false;
      if (f.endpoint && String(s.endpoint_id) !== f.endpoint) return false;
      if (f.q) {
        var ep = epById[s.endpoint_id];
        var hay = ((ep ? apiName(ep) + ' ' + ep.hostname : '') + ' ' + s.status + ' ' + (s.id || '')).toLowerCase();
        if (hay.indexOf(f.q.toLowerCase()) < 0) return false;
      }
      return true;
    });
  }

  function renderScans() {
    var host = $('scanBody');
    if (!host) return;
    var rows = filteredScans();
    var cnt = $('scanCount');
    if (cnt) cnt.textContent = 'Showing ' + rows.length + ' of ' + scans.length + ' scans';
    if (rows.length === 0) {
      host.innerHTML = '<tr class="no-rows"><td colspan="5">' +
        (scans.length === 0 ? 'No patch scans yet. Run one from an endpoint or the Quick Actions.'
          : 'No scans match these filters.') + '</td></tr>';
      return;
    }
    host.innerHTML = rows.map(function (s) {
      var ep = epById[s.endpoint_id];
      return '<tr class="pw-clickable" data-scan="' + esc(s.id) + '">' +
        '<td>' + esc(ep ? apiName(ep) : s.endpoint_id) + '</td>' +
        '<td><span class="st ' + (s.status === 'completed' ? 'st-ok' : s.status === 'failed' ? 'st-crit' : 'st-neutral') + '">' + esc(s.status) + '</span></td>' +
        '<td>' + esc(String(s.missing_count == null ? '—' : s.missing_count)) + '</td>' +
        '<td class="nowrap">' + esc(E.fmtDateTime(s.started_at || s.created_at)) + '</td>' +
        '<td class="nowrap">' + esc(E.fmtDateTime(s.finished_at)) + '</td></tr>';
    }).join('');
    host.querySelectorAll('[data-scan]').forEach(function (el) {
      el.addEventListener('click', function () { openScanDetail(el.getAttribute('data-scan')); });
    });
  }

  function openScanDetail(scanId) {
    E.getPatchScan(scanId).then(function (s) {
      var ep = epById[s.endpoint_id];
      var rows = (s.findings || []).map(function (f) {
        return '<tr><td>' + esc(f.patch_title || '—') + '</td><td>' + esc(f.patch_kb_id || '—') + '</td>' +
          '<td><span class="sev-dot ' + sevClass(f.patch_severity) + '"></span>' + esc(f.patch_severity || '—') + '</td>' +
          '<td>' + esc(f.status || '—') + '</td></tr>';
      }).join('');
      openModal('Scan result', '' +
        '<p>Status: <b>' + esc(s.status || '—') + '</b> · Endpoint: <b>' + esc(ep ? apiName(ep) : s.endpoint_id) + '</b></p>' +
        '<p class="dim">Started ' + esc(E.fmtDateTime(s.started_at || s.created_at)) +
        ' · Finished ' + esc(E.fmtDateTime(s.finished_at)) +
        ' · Missing count ' + esc(String(s.missing_count == null ? '—' : s.missing_count)) + '</p>' +
        ((s.findings || []).length === 0
          ? '<p class="dim">This scan reported no findings. A scan that reports an empty missing list marks everything installed for that endpoint.</p>'
          : '<div class="table-wrap"><table class="pw-table"><thead><tr><th scope="col">Patch</th><th scope="col">KB</th><th scope="col">Severity</th><th scope="col">Status</th></tr></thead><tbody>' + rows + '</tbody></table></div>') +
        '<p class="dim">A scan stays pending until the enrolled agent picks up the patch_scan job and reports a result. A long pending scan means the agent has not reported, or its report could not be read. The backend records no failure state for a scan.</p>');
    }).catch(function (err) { toast(E.errMessage(err)); });
  }

  /* ------------------------------------------------------------- findings */
  function filteredFindings() {
    var f = filters.findings;
    return findings.slice().sort(function (a, b) {
      var sev = { critical: 0, high: 1, medium: 2, low: 3 };
      var d = (sev[sevOf(a)] === undefined ? 9 : sev[sevOf(a)]) -
        (sev[sevOf(b)] === undefined ? 9 : sev[sevOf(b)]);
      return d !== 0 ? d : dateDesc(a.detected_at || a.created_at, b.detected_at || b.created_at);
    }).filter(function (x) {
      if (f.status && x.status !== f.status) return false;
      if (f.severity && sevOf(x) !== f.severity) return false;
      if (f.endpoint && String(x.endpoint_id) !== f.endpoint) return false;
      if (f.q) {
        var hay = ((x.patch_title || '') + ' ' + (x.patch_kb_id || '')).toLowerCase();
        if (hay.indexOf(f.q.toLowerCase()) < 0) return false;
      }
      return true;
    });
  }

  function renderFindings() {
    var host = $('findBody');
    if (!host) return;
    var rows = filteredFindings();
    var cnt = $('findCount');
    if (cnt) cnt.textContent = 'Showing ' + rows.length + ' of ' + findings.length + ' findings';
    if (rows.length === 0) {
      host.innerHTML = '<tr class="no-rows"><td colspan="6">' +
        (findings.length === 0 ? 'No findings yet. Findings appear when an agent scan reports patches for an endpoint.'
          : 'No findings match these filters.') + '</td></tr>';
      return;
    }
    host.innerHTML = rows.map(function (f) {
      var ep = epById[f.endpoint_id];
      return '<tr><td><a href="null-itsm-endpoint-detail.html?id=' + encodeURIComponent(f.endpoint_id) + '">' +
        esc(ep ? apiName(ep) : f.endpoint_id) + '</a></td>' +
        '<td><a href="#" data-patch="' + esc(f.patch_id) + '">' + esc(f.patch_title || '—') + '</a>' +
        (String(f.patch_disposition || '').toLowerCase() === 'declined'
          ? ' <span class="st st-declined">Declined</span>' : '') + '</td>' +
        '<td>' + esc(f.patch_kb_id || '—') + '</td>' +
        '<td><span class="sev-dot ' + sevClass(f.patch_severity) + '"></span>' + esc(f.patch_severity || '—') + '</td>' +
        '<td class="nowrap">' + esc(E.fmtDateTime(f.detected_at)) + '</td>' +
        '<td>' + esc(f.status) + '</td></tr>';
    }).join('');
    host.querySelectorAll('[data-patch]').forEach(function (el) {
      el.addEventListener('click', function (ev) {
        ev.preventDefault();
        openPatchDetail(el.getAttribute('data-patch'));
      });
    });
  }

  /* ------------------------------------------------------------- catalog */
  function filteredPatches() {
    var f = filters.catalog;
    return patches.slice().sort(function (a, b) {
      return dateDesc(a.created_at, b.created_at);
    }).filter(function (p) {
      if (f.severity && String(p.severity || '').toLowerCase() !== f.severity) return false;
      if (f.disposition && dispositionOf(p) !== f.disposition) return false;
      if (f.q) {
        var hay = ((p.title || '') + ' ' + (p.kb_id || '') + ' ' + (p.vendor || '')).toLowerCase();
        if (hay.indexOf(f.q.toLowerCase()) < 0) return false;
      }
      return true;
    });
  }

  function renderCatalog() {
    var host = $('catBody');
    if (!host) return;
    var rows = filteredPatches();
    var cnt = $('catCount');
    if (cnt) cnt.textContent = 'Showing ' + rows.length + ' of ' + patches.length + ' patches';
    if (rows.length === 0) {
      host.innerHTML = '<tr class="no-rows"><td colspan="9">' +
        (patches.length === 0 ? 'No patches in the catalog yet. Patches appear here only when an agent scan reports them.'
          : 'No patches match these filters.') + '</td></tr>';
      return;
    }
    host.innerHTML = rows.map(function (p) {
      return '<tr class="pw-clickable" data-patch="' + esc(p.id) + '">' +
        '<td>' + esc(p.title || '—') + '</td>' +
        '<td>' + esc(p.vendor || '—') + '</td>' +
        '<td>' + esc(p.kb_id || '—') + '</td>' +
        '<td><span class="sev-dot ' + sevClass(p.severity) + '"></span>' + esc(p.severity || '—') + '</td>' +
        '<td>' + esc(p.category || '—') + '</td>' +
        '<td>' + esc(p.os_family || '—') + '</td>' +
        '<td>' + esc((p.cve_ids || []).join(', ') || '—') + '</td>' +
        '<td>' + dispositionBadge(p) + '</td>' +
        '<td>' + reliabilityHtml(p) + '</td></tr>';
    }).join('');
    host.querySelectorAll('[data-patch]').forEach(function (el) {
      el.addEventListener('click', function () { openPatchDetail(el.getAttribute('data-patch')); });
    });
  }

  function openPatchDetail(patchId) {
    var cached = patchById[patchId];
    function show(p) {
      var missingHere = findings.filter(function (f) {
        return String(f.patch_id) === String(patchId) && f.status === 'missing';
      });
      var eps = missingHere.map(function (f) {
        var ep = epById[f.endpoint_id];
        return '<li>' + esc(ep ? apiName(ep) : f.endpoint_id) + ' <span class="dim">detected ' + esc(E.fmtDateTime(f.detected_at)) + '</span></li>';
      }).join('');
      var disp = dispositionOf(p);
      var supersededBy = p.superseded_by_patch_id
        ? (patchById[p.superseded_by_patch_id]
          ? patchById[p.superseded_by_patch_id].title
          : String(p.superseded_by_patch_id))
        : null;
      var dispActions = '';
      if (mode !== 'api') {
        dispActions = '<p class="dim">Disposition changes need the API. Decline, supersede, and reinstate are not available in demo, signed-out, or backend-down mode, and nothing here changes demo data.</p>';
      } else {
        if (permsLoaded && !can('patching:approve')) {
          dispActions += '<p class="dim">This account does not list the patching:approve permission. The server will reject a disposition change and show its reason below.</p>';
        }
        dispActions += '<div id="dispFormHost"></div>' +
          '<p class="err" id="dispErr" role="alert" hidden></p>' +
          '<div class="formfoot" id="dispActions">' +
          ((disp === 'declined' || disp === 'superseded')
            ? '<button type="button" class="null-btn-primary" data-disp-action="reinstate">Reinstate</button>'
            : '<button type="button" class="null-btn-ghost" data-disp-action="decline">Decline</button>' +
              '<button type="button" class="null-btn-ghost" data-disp-action="supersede">Supersede</button>') +
          '<button type="button" class="null-btn-ghost" data-disp-action="close">Close</button></div>';
      }
      openModal(p.title || 'Patch', '' +
        '<dl class="pw-defs">' +
        '<div><dt>Vendor</dt><dd>' + esc(p.vendor || 'Not reported') + '</dd></div>' +
        '<div><dt>KB</dt><dd>' + esc(p.kb_id || 'Not reported') + '</dd></div>' +
        '<div><dt>Severity</dt><dd>' + esc(p.severity || 'Not reported') + '</dd></div>' +
        '<div><dt>Category</dt><dd>' + esc(p.category || 'Not reported') + '</dd></div>' +
        '<div><dt>OS family</dt><dd>' + esc(p.os_family || 'Not reported') + '</dd></div>' +
        '<div><dt>CVE ids</dt><dd>' + esc((p.cve_ids || []).join(', ') || 'None reported') + '</dd></div>' +
        '<div><dt>Release date</dt><dd>' + esc(p.release_date ? E.fmtDateTime(p.release_date) : 'Not reported by the agent') + '</dd></div>' +
        '<div><dt>Description</dt><dd>' + esc(p.description || 'Not reported by the agent') + '</dd></div>' +
        '<div><dt>Disposition</dt><dd>' + dispositionBadge(p) + '</dd></div>' +
        '<div><dt>Disposition reason</dt><dd>' + esc(p.disposition_reason ||
          (disp === 'approved' ? 'Not applicable' : disp ? 'None recorded' : 'Not recorded')) + '</dd></div>' +
        '<div><dt>Superseded by</dt><dd>' + esc(supersededBy ||
          (disp === 'superseded' ? 'Not recorded' : 'Not applicable')) + '</dd></div>' +
        '<div><dt>Disposition changed</dt><dd>' + (p.disposition_at
          ? esc(E.fmtDateTime(p.disposition_at)) +
            (p.disposition_by_id ? ' by <span class="mono">' + esc(p.disposition_by_id) + '</span>' : '')
          : 'Not recorded') + '</dd></div>' +
        '<div><dt>Deployment reliability</dt><dd>' + reliabilityHtml(p) + '</dd></div>' +
        '</dl>' +
        '<h4>Currently missing on ' + missingHere.length + ' endpoint' + (missingHere.length === 1 ? '' : 's') + '</h4>' +
        (missingHere.length === 0 ? '<p class="dim">No endpoint currently reports this patch as missing.</p>'
          : '<ul class="pw-list">' + eps + '</ul>') +
        '<p class="dim">Patches are listed because agent scans reported them. There is no vendor feed and no manual add.</p>' +
        dispActions, function (modal) {
          if (mode !== 'api') return;
          var errEl = modal.querySelector('#dispErr');
          var formHost = modal.querySelector('#dispFormHost');
          function fail(msg) { errEl.textContent = msg; errEl.hidden = false; }
          function setBusy(busy) {
            modal.querySelectorAll('#dispActions button, #dispFormHost button').forEach(function (b) {
              b.disabled = busy;
            });
          }
          function submit(path, body, label) {
            errEl.hidden = true;
            setBusy(true);
            req(path, { method: 'POST', body: body }).then(function () {
              closeModal(modal);
              toast(label);
              return refreshAfterWrite();
            }).then(function (ok) {
              if (ok && patchById[patchId]) openPatchDetail(patchId);
            }).catch(function (err) {
              setBusy(false);
              fail(E.errMessage(err));
            });
          }
          function reasonField(placeholder) {
            return '<label class="flabel"><span class="eyebrow">Reason (required)</span>' +
              '<textarea class="field" id="dispReason" rows="3" placeholder="' + esc(placeholder) + '"></textarea></label>';
          }
          function wireForm(onSubmit) {
            var form = formHost.querySelector('form');
            form.querySelector('[data-disp-cancel]').addEventListener('click', function () {
              formHost.innerHTML = '';
              errEl.hidden = true;
            });
            form.addEventListener('submit', function (ev) {
              ev.preventDefault();
              var reasonEl = form.querySelector('#dispReason');
              var reason = reasonEl ? reasonEl.value.trim() : '';
              if (!reason) { fail('A reason is required.'); if (reasonEl) reasonEl.focus(); return; }
              onSubmit(reason);
            });
            var first = form.querySelector('select, textarea');
            if (first) first.focus();
          }
          modal.querySelectorAll('[data-disp-action]').forEach(function (b) {
            b.addEventListener('click', function () {
              var action = b.getAttribute('data-disp-action');
              errEl.hidden = true;
              if (action === 'close') { closeModal(modal); return; }
              if (action === 'reinstate') {
                submit('/api/v1/patching/patches/' + encodeURIComponent(patchId) + '/reinstate',
                  {}, 'Patch reinstated.');
                return;
              }
              if (action === 'decline') {
                formHost.innerHTML = '<form id="dispDeclineForm">' +
                  '<h4>Decline this patch</h4>' +
                  '<p class="dim">Its findings stay missing and are counted separately on the overview. It cannot be added to a new deployment while declined.</p>' +
                  reasonField('Why is this patch being declined?') +
                  '<div class="formfoot"><button type="button" class="null-btn-ghost" data-disp-cancel>Cancel</button>' +
                  '<button type="submit" class="null-btn-primary">Decline patch</button></div></form>';
                wireForm(function (reason) {
                  submit('/api/v1/patching/patches/' + encodeURIComponent(patchId) + '/decline',
                    { reason: reason }, 'Patch declined.');
                });
                return;
              }
              if (action === 'supersede') {
                var replacements = patches.filter(function (x) {
                  return dispositionOf(x) === 'approved' && String(x.id) !== String(patchId);
                });
                if (replacements.length === 0) {
                  formHost.innerHTML = '<h4>Supersede this patch</h4>' +
                    '<p class="dim">No other approved patch is available to supersede this one. A replacement must be an approved patch in the catalog.</p>';
                  return;
                }
                formHost.innerHTML = '<form id="dispSupersedeForm">' +
                  '<h4>Supersede this patch</h4>' +
                  '<p class="dim">Its missing findings flip to superseded. It cannot be added to a new deployment while superseded.</p>' +
                  '<label class="flabel"><span class="eyebrow">Replacement patch</span>' +
                  '<select class="field" id="dispReplacement">' +
                  replacements.map(function (x) {
                    return '<option value="' + esc(x.id) + '">' + esc(x.title || x.id) +
                      (x.kb_id ? ' (' + esc(x.kb_id) + ')' : '') + '</option>';
                  }).join('') + '</select></label>' +
                  reasonField('Why is this patch being superseded?') +
                  '<div class="formfoot"><button type="button" class="null-btn-ghost" data-disp-cancel>Cancel</button>' +
                  '<button type="submit" class="null-btn-primary">Supersede patch</button></div></form>';
                wireForm(function (reason) {
                  var replacementId = formHost.querySelector('#dispReplacement').value;
                  if (!replacementId) { fail('Pick a replacement patch first.'); return; }
                  submit('/api/v1/patching/patches/' + encodeURIComponent(patchId) + '/supersede',
                    { superseded_by_patch_id: replacementId, reason: reason },
                    'Patch superseded.');
                });
              }
            });
          });
        });
    }
    if (cached) { show(cached); return; }
    getPatch(patchId).then(show).catch(function (err) { toast(E.errMessage(err)); });
  }

  /* ------------------------------------------------------------- deployments */
  function filteredDeployments() {
    var f = filters.deployments;
    return deployments.slice().sort(function (a, b) {
      return dateDesc(a.created_at, b.created_at);
    }).filter(function (d) {
      if (f.status === 'in progress') {
        if (!(d.status === 'deploying' || d.status === 'approved')) return false;
      } else if (f.status === 'awaiting') {
        if (!(d.status === 'draft' || d.status === 'scheduled')) return false;
      } else if (f.status) {
        if (d.status !== f.status) return false;
      }
      if (f.q) {
        var hay = ((d.name || '') + ' ' + d.status).toLowerCase();
        if (hay.indexOf(f.q.toLowerCase()) < 0) return false;
      }
      return true;
    });
  }

  function renderDeployments() {
    var host = $('depBody');
    if (!host) return;
    var rows = filteredDeployments();
    var cnt = $('depCount');
    if (cnt) cnt.textContent = 'Showing ' + rows.length + ' of ' + deployments.length + ' deployments';
    var head = $('depHeading');
    if (head) head.textContent = 'Deployments (' + deployments.length + ')';
    if (rows.length === 0) {
      host.innerHTML = '<tr class="no-rows"><td colspan="6">' +
        (deployments.length === 0 ? 'No deployments yet. Create one to deploy patches to endpoints.'
          : 'No deployments match these filters.') + '</td></tr>';
      return;
    }
    /* Columns are only fields the list response actually carries. There is
       no policy field and no target group on a deployment, so those
       columns are gone rather than rendering "none". Progress is the
       verification state, Created is created_at, Scheduled is the
       scheduled fire time, and each is labelled as such. */
    host.innerHTML = rows.map(function (d) {
      return '<tr class="pw-clickable" data-dep="' + esc(d.id) + '">' +
        '<td><b>' + esc(d.name) + '</b></td>' +
        '<td><span class="st ' + depStatusClass(d.status) + '">' + esc(depStatusLabel(d.status)) + '</span></td>' +
        '<td>' + esc(d.verification_status ? 'Verification: ' + d.verification_status : '—') + '</td>' +
        '<td class="nowrap">' + esc(E.fmtDateTime(d.created_at)) + '</td>' +
        '<td class="nowrap">' + esc(E.fmtDateTime(d.scheduled_at)) + '</td>' +
        '<td><button type="button" class="pw-rowbtn" data-dep="' + esc(d.id) + '">View</button></td></tr>';
    }).join('');
    host.querySelectorAll('[data-dep]').forEach(function (el) {
      el.addEventListener('click', function (ev) {
        ev.preventDefault();
        openDeployment(el.getAttribute('data-dep'));
      });
    });
  }

  function openDeployment(id) {
    var d = deployments.filter(function (x) { return String(x.id) === String(id); })[0];
    if (!d) return;
    E.getPatchDeployment(id).then(function (full) {
      d = full;
      var items = (full.items || []).map(function (it) {
        var ep = epById[it.endpoint_id];
        var p = patchById[it.patch_id];
        return '<tr><td>' + esc(ep ? apiName(ep) : it.endpoint_id) + '</td>' +
          '<td>' + esc(p ? p.title : it.patch_id) + '</td>' +
          '<td>' + esc(it.status || '—') + '</td>' +
          '<td>' + esc(it.result || '—') + '</td></tr>';
      }).join('');
      var verLine = d.verification_status
        ? 'Verification: <b>' + esc(d.verification_status) + '</b>' +
          (d.verification_scan_id
            ? ' · <a href="#" data-ver-scan="' + esc(d.verification_scan_id) + '">verification scan</a>'
            : '')
        : 'Verification: not run';
      var notes = '';
      if ((d.status === 'draft' || d.status === 'scheduled') && can('patching:deploy')) {
        notes += '<p class="dim">Execute is available after approval. Approve this deployment first, then execute it.</p>';
      }
      if (d.status === 'scheduled' && d.scheduled_at) {
        notes += '<p class="dim">This deployment is scheduled and fires automatically when its scheduled time arrives, without further approval.</p>';
      }
      if (d.status === 'deploying' || d.status === 'completed') {
        notes += '<p class="dim">Verify issues a fresh patch scan for each endpoint in this deployment. The deployment status does not change; only the verification result updates when the stored verification scan completes.</p>';
      }
      openModal(d.name, '' +
        '<p>Status: <b>' + esc(depStatusLabel(d.status)) + '</b>' +
        (d.approved_at ? ' · approved ' + esc(E.fmtDateTime(d.approved_at)) : '') +
        (d.approved_by_id ? ' · approved by <span class="mono">' + esc(d.approved_by_id) + '</span>' : '') +
        (d.scheduled_at ? ' · scheduled ' + esc(E.fmtDateTime(d.scheduled_at)) : '') + '</p>' +
        '<p>' + verLine + '</p>' +
        '<div class="table-wrap"><table class="pw-table"><thead><tr><th scope="col">Endpoint</th><th scope="col">Patch</th><th scope="col">Item status</th><th scope="col">Result</th></tr></thead><tbody>' +
        (items || '<tr><td colspan="4">No items.</td></tr>') + '</tbody></table></div>' +
        '<p class="dim">Executing issues a <span class="mono">patch_deploy</span> agent job per item. Jobs stay pending until an agent reports a result. The console never claims a patch installed on its own.</p>' +
        notes +
        '<div class="formfoot" id="depActions"></div>', function (modal) {
          var scanLink = modal.querySelector('[data-ver-scan]');
          if (scanLink) scanLink.addEventListener('click', function (ev) {
            ev.preventDefault();
            openScanDetail(scanLink.getAttribute('data-ver-scan'));
          });
          var acts = modal.querySelector('#depActions');
          function btn(label, ok, fn) {
            if (!ok) return;
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'null-btn-primary'; b.textContent = label;
            b.addEventListener('click', function () {
              var siblings = acts.querySelectorAll('button');
              siblings.forEach(function (x) { x.disabled = true; });
              fn().then(function () {
                closeModal(modal);
                toast(label + ': deployment updated.');
                refreshAfterWrite();
              }).catch(function (err) {
                siblings.forEach(function (x) { x.disabled = false; });
                toast(E.errMessage(err));
              });
            });
            acts.appendChild(b);
          }
          /* FIX (audit 1.6): Execute is offered only for approved
             deployments; the backend returns 400 for any other status.
             Verify is offered for completed AND deploying; the backend
             allows both. Approve and Cancel match the backend gates. */
          btn('Approve', can('patching:approve') && (d.status === 'draft' || d.status === 'scheduled'),
            function () { return E.approvePatchDeployment(d.id); });
          btn('Execute', can('patching:deploy') && d.status === 'approved',
            function () { return E.executePatchDeployment(d.id); });
          btn('Verify', can('patching:deploy') && (d.status === 'completed' || d.status === 'deploying'),
            function () { return E.verifyPatchDeployment(d.id); });
          btn('Cancel', can('patching:deploy') &&
            (d.status === 'draft' || d.status === 'scheduled' || d.status === 'approved'),
            function () { return E.cancelPatchDeployment(d.id); });
          var close = document.createElement('button');
          close.type = 'button'; close.className = 'null-btn-ghost'; close.textContent = 'Close';
          close.addEventListener('click', function () { closeModal(modal); });
          acts.appendChild(close);
        });
    }).catch(function (err) { toast(E.errMessage(err)); });
  }

  /* ------------------------------------------------- application distribution */
  function renderApplications() {
    var pkgHost = $('appPkgBody');
    if (!pkgHost) return;
    var pkgHead = $('appPkgHeading');
    if (pkgHead) pkgHead.textContent = 'Approved Packages (' + appPackages.length + ')';
    if (appPackages.length === 0) {
      pkgHost.innerHTML = '<tr class="no-rows"><td colspan="5">' +
        (mode === 'api' ? (permsLoaded && !perms['patching:deploy'] ? 'No approved packages yet. Your role cannot add one; creating packages needs patch deploy access.' : 'No approved packages yet. Add one below.') : 'Demo mode: approved packages need the backend.') + '</td></tr>';
    } else {
      pkgHost.innerHTML = appPackages.map(function (p) {
        return '<tr><td><b>' + esc(p.name) + '</b></td><td class="mono">' + esc(p.package_name) + '</td>' +
          '<td>' + esc(p.version || '—') + '</td><td>' + esc(p.os_family || '—') + '</td>' +
          '<td class="nowrap">' + esc(E.fmtDateTime(p.created_at)) + '</td></tr>';
      }).join('');
    }
    var depHost = $('appDepBody');
    var depHead = $('appDepHeading');
    var depCnt = $('appDepCount');
    if (depHead) depHead.textContent = 'App Deployments (' + appDeployments.length + ')';
    if (depCnt) depCnt.textContent = 'Showing ' + appDeployments.length + ' of ' + appDeployments.length + ' deployments';
    if (appDeployments.length === 0) {
      depHost.innerHTML = '<tr class="no-rows"><td colspan="7">' +
        (mode === 'api' ? (permsLoaded && !perms['patching:deploy'] ? 'No app deployments yet. Your role cannot create one; creating deployments needs patch deploy access.' : 'No app deployments yet. Create one below.') : 'Demo mode: app deployments need the backend. Nothing here is a live deployment list.') + '</td></tr>';
    } else {
      depHost.innerHTML = appDeployments.map(function (d) {
        var act = d.action === 'uninstall' ? 'Uninstall' : d.action === 'install' ? 'Install' : 'Not recorded';
        return '<tr class="pw-clickable" data-appdep="' + esc(d.id) + '">' +
          '<td><b>' + esc(d.name) + '</b></td>' +
          '<td>' + esc(act) + '</td>' +
          '<td><span class="st ' + depStatusClass(d.status) + '">' + esc(depStatusLabel(d.status)) + '</span></td>' +
          '<td>' + esc(d.verification_status ? 'Verification: ' + d.verification_status : '—') + '</td>' +
          '<td class="nowrap">' + esc(E.fmtDateTime(d.created_at)) + '</td>' +
          '<td class="nowrap">' + esc(E.fmtDateTime(d.scheduled_at)) + '</td>' +
          '<td><button type="button" class="pw-rowbtn" data-appdep="' + esc(d.id) + '">View</button></td></tr>';
      }).join('');
      depHost.querySelectorAll('[data-appdep]').forEach(function (el) {
        el.addEventListener('click', function (ev) {
          ev.preventDefault();
          openAppDeployment(el.getAttribute('data-appdep'));
        });
      });
    }
    var pkgSel = $('appDepPkg');
    if (pkgSel) {
      pkgSel.innerHTML = appPackages.map(function (p) {
        return '<option value="' + esc(p.id) + '">' + esc(p.name) + ' (' + esc(p.package_name) + ')</option>';
      }).join('');
    }
    var epSel = $('appDepEp');
    if (epSel) {
      epSel.innerHTML = endpoints.map(function (ep) {
        return '<option value="' + esc(ep.id) + '">' + esc(apiName(ep)) + ' (' + esc(ep.hostname) + ')</option>';
      }).join('');
    }
    var groupSel = $('appDepGroup');
    if (groupSel) {
      groupSel.innerHTML = (depGroups || []).map(function (g) {
        var n = (g.member_count != null ? g.member_count : (g.endpoint_ids || []).length);
        return '<option value="' + esc(g.id) + '">' + esc(g.name) + ' (' + n + ' endpoints)</option>';
      }).join('');
    }
  }

  function openAppDeployment(id) {
    E.getAppDeployment(id).then(function (d) {
      var items = (d.items || []).map(function (it) {
        var ep = epById[it.endpoint_id];
        var p = appPkgById[it.app_package_id];
        return '<tr><td>' + esc(ep ? apiName(ep) : it.endpoint_id) + '</td>' +
          '<td>' + esc(p ? p.name + ' (' + p.package_name + ')' : it.app_package_id) + '</td>' +
          '<td>' + esc(it.status || '—') + '</td>' +
          '<td>' + esc(it.result || '—') + '</td></tr>';
      }).join('');
      var verLine = d.verification_status
        ? 'Verification: <b>' + esc(d.verification_status) + '</b>'
        : 'Verification: not run';
      var notes = '';
      var isUninstall = d.action === 'uninstall';
      if (d.status === 'timed_out') {
        notes += '<p class="dim">This deployment timed out: a delivered ' + (isUninstall ? 'app_uninstall' : 'app_deploy') + ' job went 60 minutes without a result. Re-executing re-issues only the timed-out items with fresh jobs.</p>';
      }
      if (d.status === 'deploying' || d.status === 'completed') {
        notes += '<p class="dim">Verify checks the latest agent inventory software list for the package name on each endpoint: ' + (isUninstall ? 'absent passes, still present fails.' : 'present passes, absent fails.') + ' No inventory means pending, never a pass.</p>';
      }
      openModal(d.name, '' +
        '<p>Action: <b>' + esc(isUninstall ? 'Uninstall' : d.action === 'install' ? 'Install' : 'Not recorded') + '</b> · Status: <b>' + esc(depStatusLabel(d.status)) + '</b>' +
        (d.approved_at ? ' · approved ' + esc(E.fmtDateTime(d.approved_at)) : '') +
        (d.scheduled_at ? ' · scheduled ' + esc(E.fmtDateTime(d.scheduled_at)) : '') + '</p>' +
        '<p>' + verLine + '</p>' +
        '<div class="table-wrap"><table class="pw-table"><thead><tr><th scope="col">Endpoint</th><th scope="col">Package</th><th scope="col">Item status</th><th scope="col">Result</th></tr></thead><tbody>' +
        (items || '<tr><td colspan="4">No items.</td></tr>') + '</tbody></table></div>' +
        '<p class="dim">Executing issues an <span class="mono">' + (isUninstall ? 'app_uninstall' : 'app_deploy') + '</span> agent job per item. Jobs stay pending until an agent reports a result. The console never claims a package ' + (isUninstall ? 'removed' : 'installed') + ' on its own.</p>' +
        notes +
        '<div class="formfoot" id="appDepActions"></div>', function (modal) {
          var acts = modal.querySelector('#appDepActions');
          function btn(label, ok, fn) {
            if (!ok) return;
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'null-btn-primary'; b.textContent = label;
            b.addEventListener('click', function () {
              var siblings = acts.querySelectorAll('button');
              siblings.forEach(function (x) { x.disabled = true; });
              fn().then(function () {
                closeModal(modal);
                toast(label + ': app deployment updated.');
                refreshAfterWrite();
              }).catch(function (err) {
                siblings.forEach(function (x) { x.disabled = false; });
                toast(E.errMessage(err));
              });
            });
            acts.appendChild(b);
          }
          btn('Approve', can('patching:approve') && (d.status === 'draft' || d.status === 'scheduled'),
            function () { return E.approveAppDeployment(d.id); });
          btn('Execute', can('patching:deploy') && (d.status === 'approved' || d.status === 'timed_out'),
            function () { return E.executeAppDeployment(d.id); });
          btn('Verify', can('patching:deploy') && (d.status === 'completed' || d.status === 'deploying'),
            function () { return E.verifyAppDeployment(d.id); });
          btn('Cancel', can('patching:deploy') &&
            (d.status === 'draft' || d.status === 'scheduled' || d.status === 'approved' || d.status === 'timed_out'),
            function () { return E.cancelAppDeployment(d.id); });
          var close = document.createElement('button');
          close.type = 'button'; close.className = 'null-btn-ghost'; close.textContent = 'Close';
          close.addEventListener('click', function () { closeModal(modal); });
          acts.appendChild(close);
        });
    }).catch(function (err) { toast(E.errMessage(err)); });
  }

  function bindAppForms() {
    var pkgForm = $('appPkgForm');
    if (pkgForm && !pkgForm._bound) {
      pkgForm._bound = true;
      pkgForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var errEl = $('appPkgErr');
        errEl.style.display = 'none';
        if (mode !== 'api') {
          errEl.textContent = 'Approved packages are saved by the backend. In demo, signed-out, or backend-down mode nothing is saved. Sign in to connect.';
          errEl.style.display = 'block';
          return;
        }
        var body = {
          name: $('appPkgName').value.trim(),
          package_name: $('appPkgPackage').value.trim(),
          version: $('appPkgVersion').value.trim() || null,
          os_family: $('appPkgOs').value.trim() || null
        };
        if (!body.name || !body.package_name) {
          errEl.textContent = 'Display name and package name are both required.';
          errEl.style.display = 'block';
          return;
        }
        window.NullBusy.run(pkgForm.querySelector('[type="submit"]'),
          E.createAppPackage(body).then(function () {
            pkgForm.reset();
            toast('Approved package added.');
            refreshAfterWrite();
          }).catch(function (err) {
            errEl.textContent = E.errMessage(err);
            errEl.style.display = 'block';
          }));
      });
    }
    var depForm = $('appDepForm');
    if (depForm && !depForm._bound) {
      depForm._bound = true;
      var targetSel = $('appDepTarget');
      if (targetSel) {
        targetSel.addEventListener('change', function () {
          var group = targetSel.value === 'group';
          if ($('appDepEpWrap')) $('appDepEpWrap').hidden = group;
          if ($('appDepGroupWrap')) $('appDepGroupWrap').hidden = !group;
        });
      }
      depForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var errEl = $('appDepErr');
        errEl.style.display = 'none';
        if (mode !== 'api') {
          errEl.textContent = 'App deployments are created by the backend. In demo, signed-out, or backend-down mode nothing is created. Sign in to connect.';
          errEl.style.display = 'block';
          return;
        }
        var name = $('appDepName').value.trim();
        var pkgId = $('appDepPkg').value;
        var action = $('appDepAction') ? $('appDepAction').value : 'install';
        var target = $('appDepTarget') ? $('appDepTarget').value : 'endpoint';
        var epId = $('appDepEp').value;
        var groupId = $('appDepGroup') ? $('appDepGroup').value : '';
        if (!name || !pkgId || (target === 'group' ? !groupId : !epId)) {
          errEl.textContent = target === 'group'
            ? 'Name, package, and endpoint group are all required.'
            : 'Name, package, and endpoint are all required.';
          errEl.style.display = 'block';
          return;
        }
        var body = { name: name, action: action };
        if (target === 'group') {
          body.endpoint_group_ids = [groupId];
          body.group_app_package_id = pkgId;
        } else {
          body.items = [{ endpoint_id: epId, app_package_id: pkgId }];
        }
        function create() {
          return window.NullBusy.run(depForm.querySelector('[type="submit"]'),
            E.createAppDeployment(body).then(function () {
              depForm.reset();
              if ($('appDepEpWrap')) $('appDepEpWrap').hidden = false;
              if ($('appDepGroupWrap')) $('appDepGroupWrap').hidden = true;
              toast(action === 'uninstall'
                ? 'Uninstall deployment created as a draft. Nothing is removed until it is approved and executed.'
                : 'App deployment created as a draft. Approve it before it can execute.');
              refreshAfterWrite();
            }).catch(function (err) {
              errEl.textContent = E.errMessage(err);
              errEl.style.display = 'block';
            }));
        }
        if (action === 'uninstall') {
          /* Destructive: explicit confirmation before creation. The
             deployment still needs approval before execution. */
          var pkg = appPkgById[pkgId];
          var where = target === 'group'
            ? 'every current member of the selected endpoint group (membership is snapshotted now)'
            : 'the selected endpoint';
          openModal('Confirm uninstall', '' +
            '<p>This creates a draft deployment to <b>remove</b> ' +
            esc(pkg ? pkg.name + ' (' + pkg.package_name + ')' : 'the selected package') +
            ' from ' + esc(where) + '.</p>' +
            '<p class="dim">Nothing is removed yet: the deployment must be approved, then executed, and each agent reports its own result. Configuration files are left in place.</p>' +
            '<div class="formfoot" id="appUninstallConfirm"></div>', function (modal) {
              var acts = modal.querySelector('#appUninstallConfirm');
              var yes = document.createElement('button');
              yes.type = 'button'; yes.className = 'null-btn-primary';
              yes.textContent = 'Create uninstall draft';
              yes.addEventListener('click', function () { closeModal(modal); create(); });
              var no = document.createElement('button');
              no.type = 'button'; no.className = 'null-btn-ghost';
              no.textContent = 'Cancel';
              no.addEventListener('click', function () { closeModal(modal); });
              acts.appendChild(yes); acts.appendChild(no);
            });
          return;
        }
        create();
      });
    }
  }

  /* ------------------------------------------------------------- modals */
  function openModal(title, bodyHtml, onOpen) {
    closeModal();
    var back = document.createElement('div');
    back.className = 'modalback';
    back.id = 'pw-modal';
    back.setAttribute('role', 'dialog');
    back.setAttribute('aria-modal', 'true');
    back.setAttribute('aria-label', title);
    back.innerHTML = '<div class="modal"><div class="modal-head"><h3></h3>' +
      '<button type="button" class="mClose" aria-label="Close dialog">×</button></div>' +
      '<div class="modal-body"></div></div>';
    back.querySelector('.modal-head h3').textContent = title;
    back.querySelector('.modal-body').innerHTML = bodyHtml;
    document.body.appendChild(back);
    back.querySelector('.mClose').addEventListener('click', function () { closeModal(); });
    back.addEventListener('click', function (e) { if (e.target === back) closeModal(); });
    back.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
    if (typeof onOpen === 'function') onOpen(back);
    return back;
  }
  function closeModal(modal) {
    var m = modal || $('pw-modal');
    if (m) m.remove();
  }

  /* ------------------------------------------------------------- scan modal */
  function openScanModal() {
    if (endpoints.length === 0) {
      toast('No endpoints enrolled yet. Enroll an endpoint before running a patch scan.');
      return;
    }
    var modal = openModal('Run Patch Scan', '' +
      '<form id="scanForm"><label class="flabel"><span class="eyebrow">Endpoint</span>' +
      '<select class="field" id="scanEp">' +
      endpoints.map(function (ep) {
        return '<option value="' + esc(ep.id) + '">' + esc(apiName(ep)) + ' (' + esc(ep.hostname) + ')</option>';
      }).join('') + '</select></label>' +
      '<p class="dim">Issues a <span class="mono">patch_scan</span> job for one endpoint. The scan stays pending until the agent picks it up and reports what is missing.</p>' +
      '<p class="err" id="scanErr" role="alert" hidden></p>' +
      '<div class="formfoot"><button type="button" class="null-btn-ghost" id="scanCancel">Cancel</button>' +
      '<button type="submit" class="null-btn-primary">Run scan</button></div></form>');
    modal.querySelector('#scanCancel').addEventListener('click', function () { closeModal(modal); });
    var submitBtn = modal.querySelector('#scanForm button[type="submit"]');
    var scanErr = modal.querySelector('#scanErr');
    modal.querySelector('#scanForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var epId = modal.querySelector('#scanEp').value;
      if (!epId) { scanErr.textContent = 'Pick an endpoint first.'; scanErr.hidden = false; return; }
      submitBtn.disabled = true;
      submitBtn.textContent = 'Running scan…';
      scanErr.hidden = true;
      E.createPatchScan(epId).then(function () {
        closeModal(modal);
        toast('Patch scan requested. Job pending, waiting for the agent.');
        refreshAfterWrite();
      }).catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Run scan';
        scanErr.textContent = E.errMessage(err);
        scanErr.hidden = false;
        toast(E.errMessage(err));
      });
    });
  }

  /* ------------------------------------------------------------- approve modal */
  function openApproveModal() {
    var pending = deployments.filter(function (d) {
      return d.status === 'draft' || d.status === 'scheduled';
    }).sort(function (a, b) { return dateDesc(a.created_at, b.created_at); });
    var rows = pending.map(function (d) {
      return '<tr><td>' + esc(d.name) + '</td><td>' + esc(depStatusLabel(d.status)) + '</td>' +
        '<td class="nowrap">' + esc(E.fmtDateTime(d.created_at)) + '</td>' +
        '<td><button type="button" class="pw-rowbtn" data-approve="' + esc(d.id) + '">Approve</button></td></tr>';
    }).join('');
    var modal = openModal('Approve Patches', '' +
      (permsLoaded && !perms['patching:approve']
        ? '<p class="dim">This account does not list the patching:approve permission. The server will reject the approval and show its reason below.</p>' : '') +
      (pending.length === 0
        ? '<p class="dim">No deployments are waiting for approval. Create a deployment first, then approve it here.</p>'
        : '<p class="dim">Only draft or scheduled deployments can be approved. Approving a deployment lets it execute. No patches are installed until it runs.</p>' +
          '<div class="table-wrap"><table class="pw-table"><thead><tr><th scope="col">Deployment</th><th scope="col">Status</th><th scope="col">Created</th><th scope="col"></th></tr></thead><tbody>' + rows + '</tbody></table></div>') +
      '<p class="err" id="approveErr" role="alert" hidden></p>' +
      '<div class="formfoot"><button type="button" class="null-btn-ghost" id="approveClose">Close</button></div>');
    modal.querySelector('#approveClose').addEventListener('click', function () { closeModal(modal); });
    modal.querySelectorAll('[data-approve]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-approve');
        var d = deployments.filter(function (x) { return String(x.id) === String(id); })[0];
        var errEl = modal.querySelector('#approveErr');
        b.disabled = true;
        b.textContent = 'Approving…';
        errEl.hidden = true;
        E.approvePatchDeployment(id).then(function (updated) {
          var st = updated && updated.status ? depStatusLabel(updated.status) : 'Approved';
          toast('Deployment approved. ' + (d ? d.name : id) + ' is now ' + st + '.');
          var row = b.closest('tr');
          if (row) row.remove();
          if (!modal.querySelector('[data-approve]')) {
            var tb = modal.querySelector('tbody');
            if (tb) tb.innerHTML = '<tr><td colspan="4">No deployments are waiting for approval.</td></tr>';
          }
          refreshAfterWrite();
        }).catch(function (err) {
          b.disabled = false;
          b.textContent = 'Approve';
          errEl.textContent = E.errMessage(err);
          errEl.hidden = false;
        });
      });
    });
  }

  /* ------------------------------------------------------------- create deployment */
  function openDeploymentModal() {
    if (endpoints.length === 0) {
      toast('No endpoints enrolled yet. Enroll an endpoint before creating a deployment.');
      return;
    }
    var modal = openModal('New Deployment', '' +
      '<form id="depForm">' +
      '<label class="flabel"><span class="eyebrow">Deployment name</span>' +
      '<input class="field" id="depName" placeholder="e.g. March critical patches" /></label>' +
      '<p class="eyebrow">Endpoints</p>' +
      '<div class="pw-checklist">' +
      endpoints.map(function (ep) {
        return '<label class="pw-check"><input type="checkbox" class="depEp" value="' + esc(ep.id) + '" /> ' +
          esc(apiName(ep)) + ' <span class="dim">· ' + openFindingsFor(ep.id).length + ' missing</span></label>';
      }).join('') + '</div>' +
      '<p class="eyebrow">Patches (from the patch catalog)</p>' +
      '<div class="pw-tools"><select class="sel" id="depPatchSev" aria-label="Filter patches by severity">' +
      '<option value="">All severities</option><option value="critical">Critical</option>' +
      '<option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>' +
      '<input class="field pw-search" id="depPatchSearch" type="search" placeholder="Filter patches by title or KB…" aria-label="Filter patches" />' +
      '<label class="pw-check"><input type="checkbox" id="depOnlyMissing" /> Only patches missing on the selected endpoints</label></div>' +
      '<div class="pw-checklist" id="depPatchList"></div>' +
      '<p class="dim" id="depItemNote"></p>' +
      '<label class="flabel"><span class="eyebrow">Schedule (optional)</span>' +
      '<input class="field" id="depSched" type="datetime-local" /></label>' +
      '<div class="pw-callout" id="depSchedWarn" hidden>' +
      '<b>Scheduling is an execution decision.</b> A deployment with a future scheduled time becomes scheduled, and the server sweep fires it automatically when that time arrives, without further approval. It will not wake powered off endpoints; jobs wait until the agent checks in.' +
      '<label class="pw-check"><input type="checkbox" id="depSchedAck" /> I understand this deployment will run on its own at the scheduled time.</label></div>' +
      '<p class="dim" id="depDraftNote">No schedule set. The deployment is created as a draft and must be approved before it can execute.</p>' +
      '<p class="err" id="depErr" role="alert" hidden></p>' +
      '<div class="formfoot"><button type="button" class="null-btn-ghost" id="depCancel">Cancel</button>' +
      '<button type="submit" class="null-btn-primary">Create deployment</button></div></form>');

    var patchList = modal.querySelector('#depPatchList');
    function selectedEpIds() {
      return Array.prototype.slice.call(modal.querySelectorAll('.depEp:checked')).map(function (c) { return c.value; });
    }
    function renderPatchList() {
      var sev = modal.querySelector('#depPatchSev').value;
      var q = modal.querySelector('#depPatchSearch').value.trim().toLowerCase();
      var onlyMissing = modal.querySelector('#depOnlyMissing').checked;
      var eps = selectedEpIds();
      if (patches.length === 0) {
        patchList.innerHTML = '<p class="dim">No patches in the catalog yet. Patches appear here once an agent scan reports them.</p>';
      } else {
        var rows = patches.filter(function (p) {
          if (sev && String(p.severity || '').toLowerCase() !== sev) return false;
          if (q && ((p.title || '') + ' ' + (p.kb_id || '')).toLowerCase().indexOf(q) < 0) return false;
          if (onlyMissing) {
            if (eps.length === 0) return false;
            var hit = findings.some(function (f) {
              return String(f.patch_id) === String(p.id) && f.status === 'missing' &&
                eps.indexOf(String(f.endpoint_id)) >= 0;
            });
            if (!hit) return false;
          }
          return true;
        }).map(function (p) {
          var disp = dispositionOf(p);
          var blocked = disp === 'declined' || disp === 'superseded';
          return '<label class="pw-check' + (blocked ? ' is-disabled' : '') + '">' +
            '<input type="checkbox" class="depPatch" value="' + esc(p.id) + '"' +
            (blocked ? ' disabled' : '') + ' /> ' +
            esc(p.title) + ' <span class="dim">· ' + esc(p.severity || '') + (p.kb_id ? ' · ' + esc(p.kb_id) : '') + '</span>' +
            (blocked ? ' <span class="st ' + (disp === 'declined' ? 'st-declined' : 'st-superseded') + '">' +
              dispositionLabel(disp) + ', cannot deploy</span>' : '') + '</label>';
        }).join('');
        patchList.innerHTML = rows || '<p class="dim">No patches match these filters.</p>';
      }
      updateItemNote();
    }
    function updateItemNote() {
      var epIds = selectedEpIds();
      var pIds = Array.prototype.slice.call(modal.querySelectorAll('.depPatch:checked')).map(function (c) { return c.value; });
      var n = epIds.length * pIds.length;
      modal.querySelector('#depItemNote').textContent = n === 0
        ? 'Pick at least one endpoint and one patch.'
        : 'Every selected patch will be deployed to every selected endpoint: ' + n + ' item' + (n === 1 ? '' : 's') + '.';
    }
    function updateSchedNote() {
      var v = modal.querySelector('#depSched').value;
      var warn = modal.querySelector('#depSchedWarn');
      var draft = modal.querySelector('#depDraftNote');
      var future = false;
      if (v) {
        var t = new Date(v).getTime();
        future = !isNaN(t) && t > Date.now();
      }
      warn.hidden = !future;
      draft.hidden = future;
      if (!future) modal.querySelector('#depSchedAck').checked = false;
    }
    modal.querySelector('#depPatchSev').addEventListener('change', renderPatchList);
    modal.querySelector('#depPatchSearch').addEventListener('input', renderPatchList);
    modal.querySelector('#depOnlyMissing').addEventListener('change', renderPatchList);
    modal.querySelectorAll('.depEp').forEach(function (c) {
      c.addEventListener('change', function () {
        if (modal.querySelector('#depOnlyMissing').checked) renderPatchList();
        else updateItemNote();
      });
    });
    patchList.addEventListener('change', updateItemNote);
    modal.querySelector('#depSched').addEventListener('change', updateSchedNote);
    renderPatchList();

    modal.querySelector('#depCancel').addEventListener('click', function () { closeModal(modal); });
    modal.querySelector('#depForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var name = modal.querySelector('#depName').value.trim();
      var epIds = selectedEpIds();
      var pIds = Array.prototype.slice.call(modal.querySelectorAll('.depPatch:checked')).map(function (c) { return c.value; });
      var err = modal.querySelector('#depErr');
      function fail(msg) { err.textContent = msg; err.hidden = false; }
      if (!name) { fail('Give the deployment a name first.'); return; }
      if (epIds.length === 0 || pIds.length === 0) { fail('Pick at least one endpoint and one patch.'); return; }
      var schedVal = modal.querySelector('#depSched').value;
      var scheduledAt = null, isFuture = false;
      if (schedVal) {
        var t = new Date(schedVal);
        if (isNaN(t.getTime())) { fail('The scheduled time could not be read. Pick a valid date and time, or leave it blank.'); return; }
        scheduledAt = t.toISOString();
        isFuture = t.getTime() > Date.now();
      }
      if (isFuture && !modal.querySelector('#depSchedAck').checked) {
        fail('A future scheduled time means this deployment fires on its own. Tick the acknowledgement to confirm.');
        return;
      }
      var items = [];
      epIds.forEach(function (eid) {
        pIds.forEach(function (pid) { items.push({ endpoint_id: eid, patch_id: pid }); });
      });
      var body = { name: name, items: items };
      if (scheduledAt) body.scheduled_at = scheduledAt;
      window.NullBusy.run(modal.querySelector('#depForm button[type="submit"]'),
        E.createPatchDeployment(body).then(function (created) {
        closeModal(modal);
        toast(created && created.status === 'scheduled'
          ? 'Deployment created as scheduled. It fires automatically at the scheduled time, without further approval.'
          : 'Deployment created as a draft. Approve it before it can execute.');
        showView('deployments');
        refreshAfterWrite();
        }).catch(function (err2) {
          err.textContent = E.errMessage(err2);
          err.hidden = false;
        }));
    });
  }

  /* --------------------------------------------------- deployment policies */
  var ANNOUNCE_KEY = 'null-itsm-macos-policy-announcement-dismissed-v1';
  var depPolEditingId = null;

  function platformLabel(platform) {
    return platform === 'macos' ? 'Mac' : 'Windows & Linux';
  }
  function deliveryLabel(policy) {
    if (policy.platform === 'macos') return 'DDM (not yet connected)';
    return 'NULL agent (not yet connected)';
  }

  function renderAnnouncement() {
    var host = $('macAnnouncement');
    if (!host) return;
    if (announcementDismissed !== false) { host.innerHTML = ''; return; }
    host.innerHTML =
      '<section class="pw-panel" aria-label="macOS deployment policy announcement" style="margin-bottom:16px">' +
      '<div class="pw-panel-head"><div><h3>macOS Deployment Policy</h3>' +
      '<p>Streamline delivery of macOS updates through Declarative Device Management (DDM) and notify end users to close running applications before installation. By default, macOS updates are enforced after 21 days, and the enforcement period can be adjusted at any time in the policy.</p>' +
      '<p>Delivery is not yet connected: NULL has no MDM or DDM enrollment channel today, so creating the policy stores the record and its settings, and no update is delivered through it yet.</p></div></div>' +
      '<div style="display:flex;gap:8px"><button type="button" class="null-btn-primary" id="macAnnounceReview">Review Policy</button>' +
      '<button type="button" class="null-btn-ghost" id="macAnnounceDismiss">Dismiss</button></div></section>';
    $('macAnnounceReview').addEventListener('click', function () {
      showView('policies');
      var mac = depPolicies.filter(function (pol) { return pol.platform === 'macos'; })[0];
      if (mac) openDepPolForm(mac);
      else openDepPolForm(null, 'macos');
    });
    $('macAnnounceDismiss').addEventListener('click', function () {
      var btn = this;
      if (mode !== 'api') {
        try { localStorage.setItem(ANNOUNCE_KEY, '1'); } catch (e) {}
        announcementDismissed = true;
        renderAnnouncement();
        return;
      }
      btn.disabled = true;
      E.dismissDeploymentAnnouncement().then(function () {
        announcementDismissed = true;
        renderAnnouncement();
      }).catch(function (err) {
        btn.disabled = false;
        toast('Dismiss failed: ' + E.errMessage(err));
      });
    });
  }

  function renderDeploymentPolicies() {
    var host = $('depPolBody');
    if (!host) return;
    var heading = $('depPolHeading');
    if (heading) heading.textContent = 'Deployment Policies (' + depPolicies.length + ')';
    if (mode !== 'api') {
      host.innerHTML = '<p class="pw-empty">' + (mode === 'demo'
        ? 'Demonstration workspace: no deployment policies are stored here. Sign in against a live backend to create real policies.'
        : 'No live API session, so deployment policies cannot be loaded. This does not mean there are none.') + '</p>';
      return;
    }
    if (depPoliciesError) {
      host.innerHTML = '<p class="pw-empty">Deployment policies could not be loaded: ' +
        esc(depPoliciesError) + ' This does not mean there are none.</p>';
      return;
    }
    if (depPolicies.length === 0) {
      host.innerHTML = '<p class="pw-empty">No deployment policies yet. Create one for Windows &amp; Linux or Mac.</p>';
      return;
    }
    var groupName = {};
    depGroups.forEach(function (g) { groupName[g.id] = g.name; });
    host.innerHTML = '<div class="table-wrap"><table class="pw-table" aria-label="Deployment policies">' +
      '<thead><tr><th scope="col">Name</th><th scope="col">Platform</th><th scope="col">Delivery</th>' +
      '<th scope="col">Enforcement</th><th scope="col">Close-apps notice</th><th scope="col">Target group</th>' +
      '<th scope="col">Active</th><th scope="col">Actions</th></tr></thead><tbody>' +
      depPolicies.map(function (pol) {
        return '<tr><td>' + esc(pol.name) + '</td><td>' + esc(platformLabel(pol.platform)) + '</td>' +
          '<td>' + esc(deliveryLabel(pol)) + '</td>' +
          '<td>After ' + esc(pol.enforcement_days) + ' day' + (pol.enforcement_days === 1 ? '' : 's') + '</td>' +
          '<td>' + (pol.notify_close_apps ? 'Yes' : 'No') + '</td>' +
          '<td>' + esc(pol.target_group_id ? (groupName[pol.target_group_id] || '(group not loaded)') : 'None') + '</td>' +
          '<td>' + (pol.is_active ? 'Yes' : 'No') + '</td>' +
          '<td><button type="button" class="null-btn-ghost" data-deppol-edit="' + esc(pol.id) + '">Edit</button> ' +
          '<button type="button" class="null-btn-ghost" data-deppol-del="' + esc(pol.id) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    host.querySelectorAll('[data-deppol-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var pol = depPolicies.filter(function (x) { return String(x.id) === b.getAttribute('data-deppol-edit'); })[0];
        if (pol) openDepPolForm(pol);
      });
    });
    host.querySelectorAll('[data-deppol-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        E.deleteDeploymentPolicy(b.getAttribute('data-deppol-del')).then(function () {
          return refresh();
        }).catch(function (err) {
          b.disabled = false;
          toast('Delete failed: ' + E.errMessage(err));
        });
      });
    });
  }

  function depPolDeliveryNote() {
    var note = $('depPolDeliveryNote');
    if (!note) return;
    var platform = $('depPolPlatform').value;
    note.textContent = platform === 'macos'
      ? 'Delivery mechanism: Declarative Device Management (DDM). Not yet connected: NULL has no MDM or DDM enrollment channel today, so this policy will be stored but will not deliver updates yet.'
      : 'Delivery mechanism: the NULL agent. Not yet connected: the agent has no OS-update enforcement job today, so this policy will be stored but will not enforce updates yet.';
  }

  function openDepPolForm(policy, presetPlatform) {
    var form = $('depPolForm');
    if (!form) return;
    depPolEditingId = policy ? String(policy.id) : null;
    $('depPolName').value = policy ? policy.name : '';
    $('depPolDesc').value = policy ? (policy.description || '') : '';
    var platformSel = $('depPolPlatform');
    platformSel.value = policy ? policy.platform : (presetPlatform || 'windows_linux');
    platformSel.disabled = !!policy;
    $('depPolDays').value = policy ? policy.enforcement_days : 21;
    $('depPolNotify').checked = policy ? !!policy.notify_close_apps : true;
    $('depPolActive').checked = policy ? !!policy.is_active : true;
    var groupSel = $('depPolGroup');
    groupSel.innerHTML = '<option value="">No target group</option>' + depGroups.map(function (g) {
      return '<option value="' + esc(g.id) + '">' + esc(g.name) + '</option>';
    }).join('');
    groupSel.value = policy && policy.target_group_id ? String(policy.target_group_id) : '';
    var err = $('depPolErr');
    err.style.display = 'none';
    $('depPolSave').textContent = policy ? 'Save changes' : 'Create policy';
    form.hidden = false;
    depPolDeliveryNote();
    $('depPolName').focus();
  }

  function bindDeploymentPolicies() {
    var btn = $('btnNewDepPol');
    if (btn) btn.addEventListener('click', function () {
      if (mode !== 'api') { toast('Deployment policies need a live backend session.'); return; }
      openDepPolForm(null);
    });
    var cancel = $('depPolCancel');
    if (cancel) cancel.addEventListener('click', function () { $('depPolForm').hidden = true; });
    var platformSel = $('depPolPlatform');
    if (platformSel) platformSel.addEventListener('change', function () {
      if (platformSel.value === 'macos') $('depPolDays').value = 21;
      depPolDeliveryNote();
    });
    var form = $('depPolForm');
    if (form) form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var err = $('depPolErr');
      var name = $('depPolName').value.trim();
      if (!name) { err.textContent = 'Give the policy a name first.'; err.style.display = 'block'; return; }
      var days = parseInt($('depPolDays').value, 10);
      if (!days || days < 1 || days > 365) {
        err.textContent = 'Enforcement period must be 1 to 365 days.';
        err.style.display = 'block';
        return;
      }
      var groupId = $('depPolGroup').value || null;
      var saveBtn = $('depPolSave');
      saveBtn.disabled = true;
      var call;
      if (depPolEditingId) {
        var patch = {
          name: name,
          description: $('depPolDesc').value.trim(),
          enforcement_days: days,
          notify_close_apps: $('depPolNotify').checked,
          is_active: $('depPolActive').checked
        };
        if (groupId) patch.target_group_id = groupId;
        else patch.clear_target_group = true;
        call = E.updateDeploymentPolicy(depPolEditingId, patch);
      } else {
        call = E.createDeploymentPolicy({
          name: name,
          description: $('depPolDesc').value.trim(),
          platform: platformSel.value,
          enforcement_days: days,
          notify_close_apps: $('depPolNotify').checked,
          target_group_id: groupId,
          is_active: $('depPolActive').checked
        });
      }
      call.then(function () {
        form.hidden = true;
        return refresh();
      }).then(function () {
        saveBtn.disabled = false;
        toast('Deployment policy saved.');
      }).catch(function (e) {
        saveBtn.disabled = false;
        err.textContent = E.errMessage(e);
        err.style.display = 'block';
      });
    });
  }

  /* --------------------------------------------------- maintenance windows */
  /* Real API records via the local req() helper (same pattern as the
     reliability read): the shared client in js/null-endpoints.js has no
     maintenance-window wrapper, and this file never edits it. Reads
     need patching:read, writes patching:deploy. Actions stay visible
     in API mode (the deployment policies pattern) and a 403 from the
     API is surfaced in place, not pre-hidden. Demo mode stores no
     windows, shows no sample data, and never mutates anything. */
  var maintWinEditingId = null;
  var DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  function maintWinRows(data) {
    /* House list shape is {items: [...]} (see listWithTotal in
       js/null-endpoints.js); a bare array is accepted too. Anything
       else is a load failure, never silently an empty list. */
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.items)) return data.items;
    throw new Error('The maintenance windows response was not a list.');
  }
  function loadMaintenanceWindows() {
    return req('/api/v1/maintenance-windows').then(function (data) {
      maintWindows = maintWinRows(data);
      maintWindowsError = null;
      maintWindowsErrorStatus = null;
      maintWindowsLoaded = true;
    }).catch(function (err) {
      /* Keep any previously loaded rows: they render under the error,
         labelled by it, instead of silently becoming empty. */
      maintWindowsError = E.errMessage(err);
      maintWindowsErrorStatus = err && err.status ? Number(err.status) : null;
    });
  }
  function maintWinErrText(err, action) {
    var server = E.errMessage(err);
    var status = err && err.status ? Number(err.status) : null;
    if (status === 403) {
      return 'You do not have permission to ' + action + ' maintenance windows. ' +
        (action === 'view'
          ? 'Viewing needs patching read access (patching:read).'
          : 'Saving and deleting need patch deploy access (patching:deploy).') +
        ' Server said: ' + server;
    }
    if (status === 409) {
      return 'A maintenance window with this name already exists. Pick a different name. Server said: ' + server;
    }
    if (status === 404) {
      return 'This maintenance window no longer exists, or it is not in your organization. Refresh and try again. Server said: ' + server;
    }
    return server;
  }

  function maintWinDays(win) {
    if (!Array.isArray(win.days_of_week)) return [];
    return win.days_of_week.map(function (d) { return Number(d); })
      .filter(function (d) { return d >= 0 && d <= 6; })
      .sort(function (a, b) { return a - b; });
  }
  function maintWinSchedule(win) {
    var days = maintWinDays(win);
    var dayText = days.length === 7 ? 'Every day'
      : days.length ? days.map(function (d) { return DAY_NAMES[d]; }).join(', ')
      : 'No days recorded';
    var start = String(win.start_time || '').slice(0, 5);
    var end = String(win.end_time || '').slice(0, 5);
    var text = dayText + ' ' + (start || 'Not recorded') + '-' + (end || 'Not recorded') +
      (win.timezone ? ' ' + win.timezone : '');
    var overnight = start && end && end < start;
    return esc(text) + (overnight
      ? '<span class="pw-rel-sub">Runs overnight into the next day</span>' : '');
  }
  function maintWinScope(win, groupName) {
    if (win.scope_type === 'group') {
      return 'Endpoint group: ' + esc(win.target_group_id
        ? (groupName[win.target_group_id] || '(group not loaded)') : '(no group recorded)');
    }
    if (win.scope_type === 'platform') {
      var label = { windows: 'Windows', macos: 'macOS', linux: 'Linux' }[win.platform];
      return 'Platform: ' + esc(label || win.platform || 'Not recorded');
    }
    if (win.scope_type === 'all') return 'All endpoints';
    return esc(win.scope_type || 'Not recorded');
  }
  function maintWinGates(win) {
    var parts = [];
    if (win.gates_patch_deployments) parts.push('patch deployments');
    if (win.gates_app_deployments) parts.push('app deployments');
    if (win.gates_power_actions) parts.push('manual restart and shutdown jobs');
    if (!parts.length) return 'None recorded';
    var text = parts.join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  function maintWinStatus(win) {
    if (!win.is_active) {
      return '<span class="st st-neutral">Inactive</span>' +
        '<span class="pw-rel-sub">Does not gate anything</span>';
    }
    if (typeof win.is_open_now !== 'boolean') {
      return '<span class="dim">Not recorded</span>';
    }
    if (win.is_open_now) return '<span class="st st-ok">Open now</span>';
    var next = win.next_open_at
      ? 'Next opens ' + E.fmtDateTime(win.next_open_at) + ' (your local time)'
      : 'Next opening not recorded';
    return '<span class="st st-warn">Closed</span>' +
      '<span class="pw-rel-sub">' + esc(next) + '</span>';
  }

  function renderMaintenanceWindows() {
    var host = $('maintWinBody');
    if (!host) return;
    var heading = $('maintWinHeading');
    if (heading) heading.textContent = 'Maintenance Windows (' + maintWindows.length + ')';
    if (mode === 'loading') {
      host.innerHTML = '<p class="pw-empty">Loading maintenance windows…</p>';
      return;
    }
    if (mode !== 'api') {
      host.innerHTML = '<p class="pw-empty">' + (mode === 'demo'
        ? 'Demonstration workspace: no maintenance windows are stored here, and nothing here gates deployments. Sign in against a live backend to create real windows.'
        : 'No live API session, so maintenance windows cannot be loaded. This does not mean there are none.') + '</p>';
      return;
    }
    if (!maintWindowsLoaded && !maintWindowsError) {
      host.innerHTML = '<p class="pw-empty">Loading maintenance windows…</p>';
      return;
    }
    var errHtml = '';
    if (maintWindowsError) {
      var msg = maintWindowsErrorStatus === 403
        ? maintWinErrText({ status: 403, detail: maintWindowsError }, 'view')
        : 'Maintenance windows could not be loaded: ' + maintWindowsError;
      errHtml = '<p class="pw-empty">' + esc(msg) +
        ' This does not mean there are none.' +
        (maintWindows.length ? ' The list below is from the last successful load and may be stale.' : '') +
        '</p>';
      if (maintWindows.length === 0) { host.innerHTML = errHtml; return; }
    }
    if (maintWindows.length === 0) {
      host.innerHTML = '<p class="pw-empty">No maintenance windows. Deployments are unrestricted until a window applies, and manual restart and shutdown jobs are unrestricted unless a window opts in to gating them. ' +
        (permsLoaded && !perms['patching:deploy']
          ? 'Your role cannot create one; creating windows needs patch deploy access.'
          : 'Create one to limit when deployments execute.') + '</p>';
      return;
    }
    var groupName = {};
    depGroups.forEach(function (g) { groupName[g.id] = g.name; });
    host.innerHTML = errHtml +
      '<div class="table-wrap"><table class="pw-table" aria-label="Maintenance windows">' +
      '<thead><tr><th scope="col">Name</th><th scope="col">Schedule</th><th scope="col">Scope</th>' +
      '<th scope="col">Gates</th><th scope="col">Status</th><th scope="col">Active</th>' +
      '<th scope="col">Actions</th></tr></thead><tbody>' +
      maintWindows.map(function (win) {
        return '<tr><td><b>' + esc(win.name) + '</b>' +
          (win.description ? '<span class="pw-rel-sub">' + esc(win.description) + '</span>' : '') + '</td>' +
          '<td>' + maintWinSchedule(win) + '</td>' +
          '<td>' + maintWinScope(win, groupName) + '</td>' +
          '<td>' + esc(maintWinGates(win)) + '</td>' +
          '<td>' + maintWinStatus(win) + '</td>' +
          '<td>' + (win.is_active ? 'Yes' : 'No') + '</td>' +
          '<td><button type="button" class="null-btn-ghost" data-maintwin-edit="' + esc(win.id) +
          '" aria-label="Edit ' + esc(win.name) + '">Edit</button> ' +
          '<button type="button" class="null-btn-ghost" data-maintwin-del="' + esc(win.id) +
          '" aria-label="Delete ' + esc(win.name) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    host.querySelectorAll('[data-maintwin-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var win = maintWindows.filter(function (x) {
          return String(x.id) === b.getAttribute('data-maintwin-edit');
        })[0];
        if (win) openMaintWinForm(win);
      });
    });
    host.querySelectorAll('[data-maintwin-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        var win = maintWindows.filter(function (x) {
          return String(x.id) === b.getAttribute('data-maintwin-del');
        })[0];
        if (win) confirmDeleteMaintWin(win, b);
      });
    });
  }

  function maintWinSyncScope() {
    var scope = $('maintWinScope').value;
    $('maintWinGroupWrap').hidden = scope !== 'group';
    $('maintWinPlatformWrap').hidden = scope !== 'platform';
  }

  function openMaintWinForm(win) {
    var form = $('maintWinForm');
    if (!form) return;
    maintWinEditingId = win ? String(win.id) : null;
    $('maintWinName').value = win ? win.name : '';
    $('maintWinDesc').value = win ? (win.description || '') : '';
    var browserTz = '';
    try { browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    $('maintWinTz').value = win ? (win.timezone || '') : (browserTz || 'UTC');
    var days = win ? maintWinDays(win) : [];
    form.querySelectorAll('[name="maintWinDay"]').forEach(function (box) {
      box.checked = days.indexOf(Number(box.value)) >= 0;
    });
    $('maintWinStart').value = win ? String(win.start_time || '').slice(0, 5) : '';
    $('maintWinEnd').value = win ? String(win.end_time || '').slice(0, 5) : '';
    $('maintWinScope').value = win && win.scope_type ? win.scope_type : 'all';
    var groupSel = $('maintWinGroup');
    groupSel.innerHTML = '<option value="">Select an endpoint group</option>' +
      depGroups.map(function (g) {
        return '<option value="' + esc(g.id) + '">' + esc(g.name) + '</option>';
      }).join('');
    if (win && win.target_group_id) {
      var known = depGroups.some(function (g) { return String(g.id) === String(win.target_group_id); });
      if (!known) {
        /* Keep the stored group selectable so an edit cannot silently
           drop it just because the group list failed to load. */
        groupSel.innerHTML += '<option value="' + esc(win.target_group_id) + '">(group not loaded)</option>';
      }
      groupSel.value = String(win.target_group_id);
    } else {
      groupSel.value = '';
    }
    $('maintWinPlatform').value = win && win.platform ? win.platform : 'windows';
    $('maintWinGatesPatch').checked = win ? !!win.gates_patch_deployments : true;
    $('maintWinGatesApp').checked = win ? !!win.gates_app_deployments : true;
    /* Power gating is opt-in: a new window never gates restart or
       shutdown jobs unless this is ticked. */
    $('maintWinGatesPower').checked = win ? !!win.gates_power_actions : false;
    $('maintWinActive').checked = win ? !!win.is_active : true;
    maintWinSyncScope();
    var err = $('maintWinErr');
    err.style.display = 'none';
    $('maintWinSave').textContent = win ? 'Save changes' : 'Create window';
    form.hidden = false;
    $('maintWinName').focus();
  }

  function confirmDeleteMaintWin(win, trigger) {
    var modal = openModal('Delete maintenance window', '' +
      '<p>Delete <b>' + esc(win.name) + '</b>?</p>' +
      '<p class="dim">Deployments this window gates will no longer wait for it, and manual restart or shutdown jobs it gated become unrestricted unless another opted-in window applies. If no other active window applies to an endpoint, execution there becomes unrestricted. This cannot be undone.</p>' +
      '<p class="err" id="maintWinDelErr" role="alert" style="display:none"></p>' +
      '<div class="formfoot"><button type="button" class="null-btn-ghost" id="maintWinDelCancel">Cancel</button>' +
      '<button type="button" class="null-btn-primary" id="maintWinDelConfirm">Delete window</button></div>');
    var cancelBtn = modal.querySelector('#maintWinDelCancel');
    var confirmBtn = modal.querySelector('#maintWinDelConfirm');
    var errEl = modal.querySelector('#maintWinDelErr');
    function closeAndRestore() {
      closeModal(modal);
      if (trigger && document.contains(trigger)) trigger.focus();
    }
    cancelBtn.addEventListener('click', closeAndRestore);
    modal.querySelector('.mClose').addEventListener('click', function () {
      if (trigger && document.contains(trigger)) trigger.focus();
    });
    confirmBtn.addEventListener('click', function () {
      cancelBtn.disabled = true;
      confirmBtn.disabled = true;
      errEl.style.display = 'none';
      req('/api/v1/maintenance-windows/' + encodeURIComponent(win.id),
        { method: 'DELETE' }).then(function () {
        closeModal(modal);
        toast('Maintenance window deleted.');
        return refresh();
      }).catch(function (err) {
        cancelBtn.disabled = false;
        confirmBtn.disabled = false;
        errEl.textContent = maintWinErrText(err, 'delete');
        errEl.style.display = 'block';
        confirmBtn.focus();
      });
    });
    /* Safe default focus: Cancel, not the destructive action. */
    cancelBtn.focus();
  }

  function bindMaintenanceWindows() {
    var btn = $('btnNewMaintWin');
    if (btn) btn.addEventListener('click', function () {
      if (mode !== 'api') { toast('Maintenance windows need a live backend session.'); return; }
      openMaintWinForm(null);
    });
    var cancel = $('maintWinCancel');
    if (cancel) cancel.addEventListener('click', function () { $('maintWinForm').hidden = true; });
    var scopeSel = $('maintWinScope');
    if (scopeSel) scopeSel.addEventListener('change', maintWinSyncScope);
    var form = $('maintWinForm');
    if (form) form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var err = $('maintWinErr');
      function fail(msg, focusEl) {
        err.textContent = msg;
        err.style.display = 'block';
        if (focusEl) focusEl.focus();
      }
      err.style.display = 'none';
      if (mode !== 'api') {
        fail('Maintenance windows are saved by the backend. In demo, signed-out, or backend-down mode nothing is saved. Sign in to connect.');
        return;
      }
      var name = $('maintWinName').value.trim();
      if (!name) { fail('Give the window a name first.', $('maintWinName')); return; }
      var timezone = $('maintWinTz').value.trim();
      if (!timezone) { fail('Give the window a timezone, for example America/Detroit.', $('maintWinTz')); return; }
      var days = [];
      form.querySelectorAll('[name="maintWinDay"]:checked').forEach(function (box) {
        days.push(Number(box.value));
      });
      days.sort(function (a, b) { return a - b; });
      if (days.length === 0) {
        fail('Pick at least one day of the week.', form.querySelector('[name="maintWinDay"]'));
        return;
      }
      var start = $('maintWinStart').value;
      var end = $('maintWinEnd').value;
      if (!start) { fail('Give the window a start time.', $('maintWinStart')); return; }
      if (!end) { fail('Give the window an end time.', $('maintWinEnd')); return; }
      var scope = $('maintWinScope').value;
      var groupId = scope === 'group' ? ($('maintWinGroup').value || null) : null;
      if (scope === 'group' && !groupId) {
        fail(depGroups.length === 0
          ? 'There are no endpoint groups to pick. Create one on the Endpoint Groups page, or choose a different scope.'
          : 'Pick the endpoint group this window applies to.', $('maintWinGroup'));
        return;
      }
      var gatesPatch = $('maintWinGatesPatch').checked;
      var gatesApp = $('maintWinGatesApp').checked;
      var gatesPower = $('maintWinGatesPower').checked;
      if (!gatesPatch && !gatesApp && !gatesPower) {
        fail('Tick at least one of patch deployments, app deployments, or manual restart and shutdown jobs. A window that gates nothing does nothing.',
          $('maintWinGatesPatch'));
        return;
      }
      var body = {
        name: name,
        description: $('maintWinDesc').value.trim(),
        timezone: timezone,
        days_of_week: days,
        start_time: start,
        end_time: end,
        scope_type: scope,
        target_group_id: groupId,
        platform: scope === 'platform' ? $('maintWinPlatform').value : null,
        gates_patch_deployments: gatesPatch,
        gates_app_deployments: gatesApp,
        gates_power_actions: gatesPower,
        is_active: $('maintWinActive').checked
      };
      var saveBtn = $('maintWinSave');
      var editing = !!maintWinEditingId;
      saveBtn.disabled = true;
      var call = editing
        ? req('/api/v1/maintenance-windows/' + encodeURIComponent(maintWinEditingId),
            { method: 'PATCH', body: body })
        : req('/api/v1/maintenance-windows', { method: 'POST', body: body });
      call.then(function () {
        form.hidden = true;
        return refresh();
      }).then(function () {
        saveBtn.disabled = false;
        toast(editing ? 'Maintenance window saved.' : 'Maintenance window created.');
      }).catch(function (e) {
        saveBtn.disabled = false;
        fail(maintWinErrText(e, 'save'));
      });
    });
  }

  /* ------------------------------------------------------------- draft policies */
  var POLICY_KEY = 'null-itsm-endpoint-policies-v1';
  function loadDraftPolicies() {
    try {
      var raw = localStorage.getItem(POLICY_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function renderDraftPolicies() {
    var host = $('policyDraftBody');
    if (!host) return;
    var list = loadDraftPolicies();
    var cnt = $('policyDraftCount');
    if (cnt) cnt.textContent = list.length + ' draft' + (list.length === 1 ? '' : 's') + ' in this browser';
    if (list.length === 0) {
      host.innerHTML = '<tr class="no-rows"><td colspan="5">No draft policies in this browser.</td></tr>';
      return;
    }
    host.innerHTML = list.map(function (p) {
      return '<tr><td>' + esc(p.name || 'Untitled draft') + '</td>' +
        '<td>' + esc(p.group_id || '—') + '</td>' +
        '<td>' + esc(p.schedule || '—') + '</td>' +
        '<td>' + esc(p.window || '—') + '</td>' +
        '<td class="nowrap">' + esc(p.created_at ? E.fmtDateTime(p.created_at) : '—') + '</td></tr>';
    }).join('');
  }

  /* ------------------------------------------------------------- sidebar badges */
  function renderSidebarBadges() {
    var awaiting = deployments.filter(function (d) {
      return d.status === 'draft' || d.status === 'scheduled';
    }).length;
    var crit = missingFindings().filter(function (f) { return sevOf(f) === 'critical'; }).length;
    setSideBadge('#view-deployments', awaiting, 'is-gold');
    setSideBadge('#view-findings', crit, 'is-critical');
    var qa = $('qaApproveCount');
    if (qa) { qa.hidden = awaiting === 0; qa.textContent = String(awaiting); }
  }
  function setSideBadge(href, n, tone) {
    var link = document.querySelector('.null-side-item[href="' + href + '"]');
    if (!link) return;
    var badge = link.querySelector('.null-side-badge');
    if (n <= 0) { if (badge) badge.remove(); return; }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'null-side-badge';
      link.appendChild(badge);
    }
    badge.className = 'null-side-badge ' + tone;
    badge.textContent = String(n);
  }

  /* ------------------------------------------------------------- mode banner */
  function showModeBanner() {
    var banner = $('modeBanner');
    if (!banner) return;
    if (mode === 'down') {
      banner.hidden = false;
      banner.className = 'pw-banner is-down';
      banner.innerHTML = '<b>The NULL backend is unreachable right now.</b> This page is showing empty states, not live patching data. Live data returns when the backend is back. Nothing here has been sent to the server.';
    } else if (mode === 'signedout') {
      banner.hidden = false;
      banner.className = 'pw-banner is-signedout';
      banner.innerHTML = '<b>Live backend available. Sign in to connect.</b> You are looking at the demo view. <a href="null-itsm-sign-in.html">Sign in with your NULL account</a> to load live patching data from the backend.';
    } else if (mode === 'api') {
      var trunc = (E && E.truncationText)
        ? [E.truncationText(endpoints, 'endpoints'), E.truncationText(findings, 'patch findings'),
           E.truncationText(scans, 'patch scans'), E.truncationText(deployments, 'patch deployments'),
           E.truncationText(patches, 'patches'), E.truncationText(appPackages, 'app packages'),
           E.truncationText(appDeployments, 'app deployments')].filter(Boolean)
        : [];
      if (partialFailed) {
        banner.hidden = false;
        banner.className = 'pw-banner is-down';
        banner.innerHTML = '<b>Some patching lists failed to refresh.</b> Figures below may be stale and are kept from the last successful load, not treated as empty.' +
          (trunc.length ? ' ' + trunc.map(esc).join(' ') : '');
      } else if (trunc.length) {
        banner.hidden = false;
        banner.className = 'pw-banner';
        banner.innerHTML = '<b>Live data from the NULL backend.</b> ' + trunc.map(esc).join(' ');
      } else {
        banner.hidden = true;
        banner.innerHTML = '';
      }
    } else if (mode === 'loading') {
      banner.hidden = true;
      banner.innerHTML = '';
    } else {
      banner.hidden = false;
      banner.className = 'pw-banner';
      banner.innerHTML = '<b>Demonstration workspace.</b> Patching figures below are placeholder or empty demo state, not live backend data. Nothing here is saved to a server.';
    }
    var pill = $('modePill');
    if (pill && mode !== 'api') pill.textContent = pillTextForMode();
    var dot = $('modeDot');
    if (dot && mode !== 'api') dot.style.background = 'var(--ink-faint,#8a8a8a)';
  }

  /* ------------------------------------------------------------- filter wiring */
  function bindFilters() {
    function sel(id, fn) {
      var el = $(id);
      if (el) el.addEventListener('change', fn);
    }
    function inp(id, fn) {
      var el = $(id);
      if (el) el.addEventListener('input', fn);
    }
    sel('findStatusFilter', function (e) { filters.findings.status = e.target.value; renderFindings(); });
    sel('findSevFilter', function (e) { filters.findings.severity = e.target.value; renderFindings(); });
    sel('findEpFilter', function (e) { filters.findings.endpoint = e.target.value; renderFindings(); });
    inp('findSearch', function (e) { filters.findings.q = e.target.value.trim(); renderFindings(); });
    sel('scanStatusFilter', function (e) { filters.scans.status = e.target.value; renderScans(); });
    sel('scanEpFilter', function (e) { filters.scans.endpoint = e.target.value; renderScans(); });
    inp('scanSearch', function (e) { filters.scans.q = e.target.value.trim(); renderScans(); });
    sel('catSevFilter', function (e) { filters.catalog.severity = e.target.value; renderCatalog(); });
    sel('catDispFilter', function (e) { filters.catalog.disposition = e.target.value; renderCatalog(); });
    inp('catSearch', function (e) { filters.catalog.q = e.target.value.trim(); renderCatalog(); });
    sel('depStatusFilter', function (e) { filters.deployments.status = e.target.value; renderDeployments(); });
    inp('depSearch', function (e) { filters.deployments.q = e.target.value.trim(); renderDeployments(); });
  }

  function fillEndpointSelects() {
    ['findEpFilter', 'scanEpFilter'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var cur = el.value;
      el.innerHTML = '<option value="">All endpoints</option>' +
        endpoints.map(function (ep) {
          return '<option value="' + esc(ep.id) + '">' + esc(apiName(ep)) + '</option>';
        }).join('');
      el.value = cur;
    });
  }

  /* ------------------------------------------------------------- shell search */
  document.addEventListener('null-shell:search', function (ev) {
    var q = ev.detail && ev.detail.query ? String(ev.detail.query) : '';
    applySearch(q);
  });
  function applySearch(q) {
    var map = { overview: null, scans: 'scans', findings: 'findings',
      catalog: 'catalog', deployments: 'deployments' };
    var key = map[currentView];
    /* Empty Enter on a view with no search input is a no-op: it must
       not yank the user to the deployments view. On a searchable view
       it clears that view's filter, like the other filter pages. */
    if (!q && !key) return;
    if (!key) { showView('deployments'); key = 'deployments'; }
    filters[key].q = q;
    var inputId = { scans: 'scanSearch', findings: 'findSearch',
      catalog: 'catSearch', deployments: 'depSearch' }[key];
    var input = $(inputId);
    if (input) input.value = q;
    renderView(currentView);
    if (q) toast('Filtered the ' + currentView + ' view by "' + q + '".');
  }

  /* ------------------------------------------------------------- quick actions */
  function demoToast(label) {
    toast(label + ' — not available yet.');
  }
  function bindQuickActions() {
    document.querySelectorAll('[data-qa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var action = btn.getAttribute('data-qa');
        if (action === 'policies') { showView('policies'); return; }
        if (action === 'windows') { showView('windows'); return; }
        if (mode !== 'api') {
          demoToast(btn.textContent.trim());
          return;
        }
        if (action === 'scan') openScanModal();
        else if (action === 'approve') openApproveModal();
        else if (action === 'deploy') openDeploymentModal();
        else if (action === 'jobs') showView('deployments');
      });
    });
    var refreshBtn = $('btnRefresh');
    if (refreshBtn) refreshBtn.addEventListener('click', function () {
      if (mode !== 'api') { toast('Nothing to refresh. The backend is not connected.'); return; }
      refresh().then(function (ok) {
        toast(ok ? 'Patching data refreshed.'
                 : 'Patching data could not be fully refreshed. Some lists failed to load.');
      });
    });
    /* btnNewDep and btnRunScan carry data-qa and are wired by the
       [data-qa] handler above; no second listener here. */
  }

  /* ------------------------------------------------------------- data loading */
  var refreshSeq = 0;
  function markStale(id, state) {
    if (window.NULLTickets && window.NULLTickets.markStale) window.NULLTickets.markStale(id, state);
  }
  function refreshAfterWrite() {
    return refresh().then(function (ok) {
      if (!ok) toast('Saved, but the patching data could not be refreshed and may be out of date.');
      return ok;
    });
  }
  function refresh() {
    var seq = ++refreshSeq;
    markStale('findBody', true);
    var failed = false;
    function guard(p) {
      return p.catch(function () { failed = true; return null; });
    }
    return Promise.all([
      guard(E.listEndpoints()),
      guard(E.listPatchFindings()),
      guard(E.listPatchScans()),
      guard(E.listPatchDeployments()),
      guard(E.listPatches()),
      guard(E.listAppPackages()),
      guard(E.listAppDeployments()),
      E.listDeploymentPolicies().then(function (rows) {
        depPolicies = rows || []; depPoliciesError = null;
      }).catch(function (err) {
        depPoliciesError = E.errMessage(err);
      }),
      loadMaintenanceWindows(),
      E.listEndpointGroups().then(function (rows) { depGroups = rows || []; })
        .catch(function () { depGroups = []; }),
      E.deploymentAnnouncementState().then(function (st) {
        announcementDismissed = !!(st && st.dismissed);
      }).catch(function () { announcementDismissed = true; }),
      req('/api/v1/patching/reliability').then(function (r) {
        reliability = r || null; reliabilityError = null;
      }).catch(function (err) {
        /* Panel-level failure only: keep any previous figures out of
           the render and say the load failed, never zero. */
        reliability = null;
        reliabilityError = E.errMessage(err);
      })
    ]).then(function (res) {
      if (seq !== refreshSeq) return false;
      /* Failed lists keep previous records, labeled stale, instead
         of silently becoming empty. */
      if (res[0]) endpoints = res[0];
      if (res[1]) findings = res[1];
      if (res[2]) scans = res[2];
      if (res[3]) deployments = res[3];
      if (res[4]) patches = res[4];
      if (res[5]) appPackages = res[5];
      if (res[6]) appDeployments = res[6];
      partialFailed = failed;
      loadedOnce = true;
      markStale('findBody', failed ? 'stale' : false);
      epById = {}; patchById = {}; appPkgById = {};
      endpoints.forEach(function (ep) { epById[ep.id] = ep; });
      patches.forEach(function (p) { patchById[p.id] = p; });
      appPackages.forEach(function (p) { appPkgById[p.id] = p; });
      fillEndpointSelects();
      bindAppForms();
      showModeBanner();
      renderAll();
      return !failed;
    }).catch(function (err) {
      if (seq === refreshSeq) markStale('findBody', 'stale');
      toast(E.errMessage(err)); return false;
    });
  }

  /* ------------------------------------------------------------- init */
  function initViewFromHash() {
    var h = (window.location.hash || '').replace(/^#view-/, '');
    if (VIEWS.indexOf(h) >= 0) { showView(h, { pushHash: false }); return; }
    showView('overview', { pushHash: false });
  }

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('.null-side-item[href^="#view-"]') : null;
    if (!a) return;
    e.preventDefault();
    showView(a.getAttribute('href').replace(/^#view-/, ''));
  });
  window.addEventListener('hashchange', function () { initViewFromHash(); });

  bindFilters();
  bindAppForms();
  bindDeploymentPolicies();
  bindMaintenanceWindows();
  bindQuickActions();
  initViewFromHash();
  showModeBanner();

  E.whenReady(function (state) {
    mode = state || 'demo';
    showModeBanner();
    updateAppForms();
    if (state !== 'api') {
      try {
        announcementDismissed = localStorage.getItem(ANNOUNCE_KEY) === '1';
      } catch (e) { announcementDismissed = false; }
      renderAll();
      return;
    }
    E.me().then(function (m) {
      perms = {};
      (m.permissions || []).forEach(function (p) { perms[p] = true; });
      permsLoaded = true;
      refresh();
    }).catch(function (err) {
      permsLoaded = true;
      toast('Your identity and permissions could not be loaded: ' + E.errMessage(err) +
        ' Permission-gated actions may be rejected by the server. That is a load failure, not a role decision.');
      refresh();
    });
  });

  /* Read-only handle for verification tooling: counts and current view,
     no session data, no mutation. */
  window.NULLPatching = {
    getState: function () {
      return {
        mode: mode,
        view: currentView,
        endpoints: endpoints.length,
        findings: findings.length,
        missing: missingFindings().length,
        scans: scans.length,
        deployments: deployments.length,
        patches: patches.length,
        appPackages: appPackages.length,
        appDeployments: appDeployments.length,
        deploymentPolicies: depPolicies.length,
        maintenanceWindows: maintWindows.length,
        reliabilityLoaded: !!reliability,
        perms: Object.keys(perms)
      };
    }
  };
})();
