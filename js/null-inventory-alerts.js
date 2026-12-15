/* ==========================================================================
   NULL ITSM: Inventory alerts (endpoints page)
   File: js/null-inventory-alerts.js

   Server-side inventory alert rules and persisted alert instances
   (/api/v1/inventory-alert-rules and /api/v1/inventory-alerts,
   migration 0055). This module replaces the old client-only alerts
   strip, which computed stale endpoints, critical missing patches,
   and failed deployments in the browser from loaded rows only and
   could claim "no alerts" from partial data. The strip now reads
   GET /api/v1/inventory-alerts/current, a derived evaluation that
   persists and notifies nothing. Persisted alerts change when the
   scheduled sweep runs (Celery beat, default every 15 minutes,
   operator-configurable), when someone runs Evaluate now (POST
   /api/v1/inventory-alerts/evaluate), or when an alert is
   acknowledged or resolved. The strip shows the last scheduled
   sweep outcome from scheduled_evaluation on /current: never_run
   before the first sweep, and a failed attempt beside the last
   successful summary, never as zero alerts. Manual Evaluate now
   does not update that record.

   Honesty rules, mirroring the API contract (section 7.35):
   - No custom rules means built-in default rules evaluate, labelled
     as defaults. Default rules have no recipients and notify nobody.
   - Rules exist but none are active means the state is UNKNOWN.
     It is never rendered as zero alerts or healthy.
   - Unknown data (never checked in, missing inventory, missing disk
     or memory data) is counted and shown as unknown, never folded
     into firing or healthy. Unenrolled endpoints are excluded and
     counted separately.
   - A load error never renders as "no alerts".
   - low_memory is a total installed memory capacity floor. NULL
     collects no memory utilization, so the UI never calls it usage.
   - Notification is in-app or email only, through the existing
     notification service. There is no paging, SMS, or push channel
     in NULL, so none is claimed. A rule with no recipients records
     not_configured; a schedule with no current holder records
     no_current_holder and escalates to nobody.
   - Demo, signed-out, and backend-down modes store nothing here and
     show no sample rules or alerts.
   Reads need endpoints:read, writes need endpoints:manage. Actions
   stay visible in API mode (the maintenance windows pattern) and a
   403 from the API is surfaced in place, not pre-hidden.
   ========================================================================== */
(function () {
  'use strict';

  var E = window.NULLEndpoints;
  if (!E) return;

  var SIGNALS = {
    stale_checkin: {
      label: 'Stale check-in',
      threshold: { min: 1, max: 525600, unit: 'minutes since last check-in', def: 35 }
    },
    missing_inventory: { label: 'Missing inventory', threshold: null },
    stale_inventory: {
      label: 'Stale inventory',
      threshold: { min: 1, max: 8760, unit: 'hours since latest inventory', def: 48 }
    },
    eol_software: { label: 'End-of-life software', threshold: null },
    low_disk_space: {
      label: 'Low disk space',
      threshold: { min: 1, max: 99, unit: 'percent free on any disk', def: 10 }
    },
    low_memory: {
      label: 'Low total memory',
      threshold: { min: 128, max: 1048576, unit: 'total installed memory in MB', def: 4096 },
      note: 'This is a capacity floor on total installed memory, so this rule never measures memory usage. Current memory utilization is in the DEX-lite panel below.'
    },
    critical_patches_missing: {
      label: 'Critical patches missing',
      threshold: { min: 1, max: 10000, unit: 'critical patches missing', def: 1 }
    },
    failed_deployment: {
      label: 'Failed deployment', threshold: null,
      note: 'Failed deployment rules always cover all deployments. A deployment is not one endpoint, so group and platform scope do not apply.'
    }
  };
  var REASONS = {
    never_checked_in: 'never checked in',
    checkin_in_future: 'check-in time in the future',
    missing_inventory: 'no inventory collected',
    no_disk_data: 'no disk data in inventory',
    no_memory_data: 'no memory data in inventory'
  };

  /* ------------------------------------------------------------------ state */
  var mode = 'loading';
  var current = null, currentError = null, currentErrorStatus = null,
    currentLoaded = false, currentLoading = false, stripDenied = false;
  var alerts = [], alertsTotal = null, alertsError = null,
    alertsErrorStatus = null, alertsLoaded = false;
  var rules = [], rulesTotal = null, rulesError = null,
    rulesErrorStatus = null, rulesLoaded = false;
  var groups = [], groupsFailed = false;
  var directory = [], directoryFailed = false;
  var schedules = [], schedulesFailed = false;
  var editingId = null;

  /* ---------------------------------------------------------------- helpers */
  function esc(s) { return E.esc(s == null ? '' : s); }
  function $(id) { return document.getElementById(id); }
  function signalLabel(signal) {
    return (SIGNALS[signal] && SIGNALS[signal].label) || String(signal || 'Unknown signal');
  }
  function humanize(v) { return String(v || '').replace(/_/g, ' '); }
  function cap(s) { s = String(s || ''); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  /* Direct request through the frozen client, same pattern as
     js/null-patching.js: the shared client has no inventory alert
     wrapper, and this file never edits it. Identical in-flight
     mutations dedupe so double clicks cannot double-submit. */
  var _inflight = {};
  function req(path, opts) {
    var method = String((opts && opts.method) || 'GET').toUpperCase();
    var key = null;
    if (method !== 'GET' && method !== 'HEAD') {
      var body = '';
      try { body = JSON.stringify((opts && opts.body) || null); } catch (e) { body = ''; }
      key = method + ' ' + path + ' ' + body;
      if (_inflight[key]) return _inflight[key];
    }
    var promise = window.NULLApi.getClient().request(path, opts || {});
    if (key) {
      _inflight[key] = promise;
      var clear = function () { if (_inflight[key] === promise) delete _inflight[key]; };
      promise.then(clear, clear);
    }
    return promise;
  }
  function rowsOf(data, what) {
    if (Array.isArray(data)) return { items: data, total: data.length };
    if (data && Array.isArray(data.items)) {
      return { items: data.items, total: typeof data.total === 'number' ? data.total : data.items.length };
    }
    throw new Error('The ' + what + ' response was not a list.');
  }
  function errText(err, action) {
    var server = E.errMessage(err);
    var status = err && err.status ? Number(err.status) : null;
    if (status === 403) {
      return 'You do not have permission to ' + action + '. ' +
        (action.indexOf('view') === 0
          ? 'Viewing inventory alerts needs endpoint read access (endpoints:read).'
          : 'This needs endpoint manage access (endpoints:manage).') +
        ' Server said: ' + server;
    }
    if (status === 409 && action.indexOf('save') === 0) {
      return 'An inventory alert rule with this name already exists. Pick a different name. Server said: ' + server;
    }
    if (status === 404) {
      return 'This record no longer exists, or it is not in your organization. Refresh and try again. Server said: ' + server;
    }
    return server;
  }
  function setMsg(text, isError) {
    var el = $('iaMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'ia-msg' + (isError ? ' ia-msg-err' : '');
    el.hidden = !text;
  }

  /* ------------------------------------------------------------------ styles */
  function injectStyles() {
    if ($('ia-styles')) return;
    var st = document.createElement('style');
    st.id = 'ia-styles';
    st.textContent =
      '.ia-panel{border:1px solid var(--border);background:var(--surface);padding:14px 16px;margin:0 0 14px}' +
      '.ia-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px}' +
      '.ia-head h2{font-family:var(--font-display);font-size:16px;font-weight:700;margin:0}' +
      '.ia-head p{margin:6px 0 0;font-size:13px;line-height:1.55;color:var(--dim);max-width:760px}' +
      '.ia-tools{display:flex;gap:8px;flex-wrap:wrap;padding-top:2px}' +
      '.ia-subhead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:16px 0 8px}' +
      '.ia-subhead h3{font-size:13px;font-weight:700;margin:0;text-transform:uppercase;letter-spacing:.02em}' +
      '.ia-empty{font-size:13.5px;line-height:1.55;color:var(--dim);margin:0;padding:10px 0}' +
      '.ia-msg{font-size:13.5px;line-height:1.55;margin:10px 0 0;padding:10px 12px;border:1px solid var(--border);border-left:4px solid #97ba9c;background:var(--surface-2)}' +
      '.ia-msg-err{border-left-color:#b92d38}' +
      '.ia-sub{display:block;font-size:12px;color:var(--dim);margin-top:2px;line-height:1.45}' +
      '.ia-chip{display:inline-block;padding:1px 8px;border:1px solid var(--border);border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap}' +
      '.ia-sev-critical,.ia-sev-high{border-color:#b92d38;color:#b92d38}' +
      '.ia-sev-medium{border-color:#d3af37;color:inherit}' +
      '.ia-sev-low{border-color:#97ba9c;color:inherit}' +
      '.ia-state-firing{border-color:#d3af37}' +
      '.ia-state-acknowledged{border-color:#e4aebb;background:rgba(228,174,187,.18)}' +
      '.ia-state-resolved{border-color:#97ba9c;background:rgba(151,186,156,.18)}' +
      '.ia-form{border:1px solid var(--border);background:var(--surface-2);padding:14px;margin-top:12px}' +
      '.ia-form-row{display:grid;grid-template-columns:1fr;gap:12px;margin-bottom:12px}' +
      '@media(min-width:768px){.ia-form-row{grid-template-columns:repeat(3,1fr)}}' +
      '.ia-fieldset{border:1px solid var(--border);padding:10px 12px;margin:0 0 12px}' +
      '.ia-fieldset legend{font-size:11px;text-transform:uppercase;font-weight:600;color:var(--dim);padding:0 4px}' +
      '.ia-checkrow{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:13px}' +
      '.ia-check{display:inline-flex;align-items:center;gap:6px;font-size:13px}' +
      '.ia-note{font-size:12.5px;line-height:1.55;color:var(--dim);margin:6px 0 0}' +
      '.ia-strip-summary{font-size:13px;line-height:1.55;color:var(--dim);margin:0 0 8px}' +
      'html[data-theme="dark"] .ia-sev-critical,html[data-theme="dark"] .ia-sev-high{color:#e0785f;border-color:#e0785f}';
    document.head.appendChild(st);
  }

  /* ------------------------------------------------------------ strip (current) */
  function unknownText(data) {
    var bySignal = data.unknown_by_signal || {};
    var parts = Object.keys(bySignal).map(function (signal) {
      var entry = bySignal[signal] || {};
      var reasons = entry.reasons || {};
      var reasonText = Object.keys(reasons).map(function (r) {
        return (REASONS[r] || humanize(r)) + ': ' + reasons[r];
      }).join(', ');
      return signalLabel(signal) + ' (' + (entry.count || 0) +
        (reasonText ? ', ' + reasonText : '') + ')';
    });
    return parts.join('; ');
  }
  function sourceText(data) {
    if (data.rules_source === 'default') {
      return 'Built-in default rules are evaluating because no custom rules are configured. ' +
        'Defaults cover stale check-in past 35 minutes, missing inventory, end-of-life software, ' +
        'disk below 10 percent free, critical patches missing, and failed deployments, and they notify nobody.';
    }
    if (data.rules_source === 'configured') {
      return 'Your configured rules are evaluating. Built-in defaults do not run while custom rules exist.';
    }
    return '';
  }
  function coverageText(data) {
    var text = data.rules_evaluated + (data.rules_evaluated === 1 ? ' rule' : ' rules') +
      ' evaluated over ' + data.endpoints_evaluated + ' of ' + data.endpoints_total + ' endpoints.';
    if (data.endpoints_excluded_unenrolled > 0) {
      text += ' ' + data.endpoints_excluded_unenrolled +
        ' unenrolled endpoint' + (data.endpoints_excluded_unenrolled === 1 ? ' was' : 's were') +
        ' excluded and not evaluated.';
    }
    return text;
  }

  function sweepText(data) {
    var sweep = data && data.scheduled_evaluation;
    if (!sweep) {
      return 'Scheduled evaluation status was not returned by the server, so whether the sweep has run is unknown.';
    }
    var cadence = 'Scheduled evaluation runs every ' + sweep.interval_minutes +
      (sweep.interval_minutes === 1 ? ' minute' : ' minutes') + ' by default configuration.';
    if (sweep.status === 'never_run') {
      return cadence + ' It has not run yet for this organization, so persisted alerts may be stale. ' +
        'That is unknown, not a zero-alert state. Run Evaluate now to persist the current set.';
    }
    if (sweep.status === 'failed') {
      var failed = 'The last scheduled evaluation failed at ' +
        E.fmtDateTime(sweep.last_attempt_at) + ' (your local time)' +
        (sweep.last_error_type ? ' with ' + sweep.last_error_type : '') +
        '. Persisted alerts may be stale; this failure does not mean there are no alerts.';
      if (sweep.last_success_at) {
        failed += ' Last successful scheduled evaluation: ' +
          E.fmtDateTime(sweep.last_success_at) + ' (your local time), ' +
          sweepSummaryText(sweep) + '.';
      } else {
        failed += ' No scheduled evaluation has succeeded yet, so firing counts are unknown, not zero.';
      }
      return cadence + ' ' + failed;
    }
    return cadence + ' Last scheduled evaluation: ' +
      E.fmtDateTime(sweep.last_success_at || sweep.last_attempt_at) +
      ' (your local time), ' + sweepSummaryText(sweep) + '.';
  }
  function sweepSummaryText(sweep) {
    if (sweep.rules_source === 'none_active') {
      return 'no active rules, so nothing opened or resolved and firing counts are unknown, not zero';
    }
    return sweep.opened + ' opened, ' + sweep.refired + ' re-fired, ' +
      sweep.still_firing + ' still firing, ' + sweep.auto_resolved +
      ' auto-resolved, now firing ' + sweep.firing +
      ', acknowledged ' + sweep.acknowledged +
      ', notifications attempted ' + sweep.notifications_attempted;
  }
  function renderStrip() {
    var host = $('alertStrip');
    if (!host) return;
    if (stripDenied) {
      host.innerHTML = '<div class="alert">You do not have permission to view endpoints in this organization, so inventory alerts cannot be shown either. Viewing them needs endpoint read access (endpoints:read).</div>';
      return;
    }
    if (mode !== 'api') return; /* demo and signed-out copy is owned by renderNonApi */
    if (!currentLoaded && !currentError) {
      host.innerHTML = '<div class="alert" role="status">Loading inventory alerts from the server…</div>';
      loadCurrent();
      return;
    }
    if (currentError) {
      var msg = currentErrorStatus === 403
        ? errText({ status: 403, detail: currentError }, 'view inventory alerts')
        : 'Inventory alerts could not be loaded: ' + currentError;
      host.innerHTML = '<div class="alert crit" role="alert">' + esc(msg) +
        ' This does not mean there are no alerts.' +
        (current ? ' The strip below is from the last successful load and may be stale.' : '') +
        ' <button type="button" class="btn-ghost" id="iaStripRetry">Retry</button></div>' +
        (current ? stripBody(current) : '');
      var retry = $('iaStripRetry');
      if (retry) retry.addEventListener('click', function () { loadCurrent(true); });
      return;
    }
    host.innerHTML = stripBody(current);
  }

  function stripBody(data) {
    if (!data) return '';
    if (data.rules_source === 'none_active') {
      return '<div class="alert" role="alert"><b>Inventory alert state is unknown.</b> ' +
        'Alert rules exist but none are active, so nothing is evaluating. This is not a zero-alert or healthy state. ' +
        'Activate a rule in Inventory Alerts below, or delete every custom rule to bring back the built-in defaults. ' +
        esc(coverageText(data)) + ' ' + esc(sweepText(data)) + '</div>';
    }
    var candidates = Array.isArray(data.candidates) ? data.candidates : [];
    var html = '<p class="ia-strip-summary">' + esc(sourceText(data)) + ' ' + esc(coverageText(data)) +
      ' Current candidates are derived on read and notify nobody by themselves; the scheduled sweep and Evaluate now persist them and notify. ' +
      esc(sweepText(data)) + '</p>';
    if (candidates.length === 0) {
      if (data.unknown_endpoint_count > 0) {
        html += '<div class="alert">No firing inventory alert candidates were found, but data for ' +
          data.unknown_endpoint_count + ' endpoint' + (data.unknown_endpoint_count === 1 ? '' : 's') +
          ' is unknown, so this is not a clean bill of health. Unknown: ' + esc(unknownText(data)) + '.</div>';
      } else {
        html += '<div class="alert ok">No current inventory alert candidates under ' +
          (data.rules_source === 'default' ? 'the built-in default rules' : 'your configured rules') +
          ' across ' + data.endpoints_evaluated + ' evaluated endpoint' +
          (data.endpoints_evaluated === 1 ? '' : 's') + '.</div>';
      }
    } else {
      var shown = candidates.slice(0, 20);
      html += shown.map(function (c) {
        var sev = String(c.severity || '').toLowerCase();
        var cls = (sev === 'high' || sev === 'critical') ? 'alert crit' : 'alert';
        return '<div class="' + cls + '"><b>' + esc(c.title) + '</b>' +
          '<span class="ia-sub">' + esc(signalLabel(c.signal)) + ' · ' + esc(cap(sev || 'medium')) +
          ' severity · Rule: ' + esc(c.rule_name) + '</span></div>';
      }).join('');
      if (candidates.length > shown.length) {
        html += '<div class="alert">Showing the first ' + shown.length + ' of ' + candidates.length +
          ' current candidates. The scheduled sweep or Evaluate now below persists the full set as alerts.</div>';
      }
      if (data.unknown_endpoint_count > 0) {
        html += '<div class="alert">Data for ' + data.unknown_endpoint_count + ' endpoint' +
          (data.unknown_endpoint_count === 1 ? ' is' : 's are') +
          ' also unknown and counted separately, never as firing or healthy. Unknown: ' +
          esc(unknownText(data)) + '.</div>';
      }
    }
    return html;
  }

  function loadCurrent(force) {
    if (mode !== 'api' || currentLoading) return Promise.resolve();
    if (currentLoaded && !force) return Promise.resolve();
    currentLoading = true;
    return req('/api/v1/inventory-alerts/current').then(function (data) {
      current = data;
      currentError = null;
      currentErrorStatus = null;
      currentLoaded = true;
    }).catch(function (err) {
      /* Keep any previous strip: it renders under the error, labelled
         stale, instead of silently becoming no alerts. */
      currentError = E.errMessage(err);
      currentErrorStatus = err && err.status ? Number(err.status) : null;
    }).then(function () {
      currentLoading = false;
      renderStrip();
    });
  }

  /* --------------------------------------------------------------- data loads */
  function loadAlerts() {
    var filter = $('iaAlertStateFilter');
    var state = filter ? filter.value : '';
    var path = '/api/v1/inventory-alerts?limit=200&include_total=true' +
      (state ? '&state=' + encodeURIComponent(state) : '');
    return req(path).then(function (data) {
      var parsed = rowsOf(data, 'inventory alerts');
      alerts = parsed.items;
      alertsTotal = parsed.total;
      alertsError = null;
      alertsErrorStatus = null;
      alertsLoaded = true;
    }).catch(function (err) {
      alertsError = E.errMessage(err);
      alertsErrorStatus = err && err.status ? Number(err.status) : null;
    });
  }
  function loadRules() {
    return req('/api/v1/inventory-alert-rules?limit=200&include_total=true').then(function (data) {
      var parsed = rowsOf(data, 'inventory alert rules');
      rules = parsed.items;
      rulesTotal = parsed.total;
      rulesError = null;
      rulesErrorStatus = null;
      rulesLoaded = true;
    }).catch(function (err) {
      rulesError = E.errMessage(err);
      rulesErrorStatus = err && err.status ? Number(err.status) : null;
    });
  }
  function loadAux() {
    return Promise.all([
      E.listEndpointGroups().then(function (rows) {
        groups = rows || []; groupsFailed = false;
      }).catch(function () { groups = []; groupsFailed = true; }),
      req('/api/v1/users/directory?limit=500').then(function (data) {
        directory = rowsOf(data, 'user directory').items; directoryFailed = false;
      }).catch(function () { directory = []; directoryFailed = true; }),
      req('/api/v1/on-call/schedules?limit=500').then(function (data) {
        schedules = rowsOf(data, 'on-call schedules').items; schedulesFailed = false;
      }).catch(function () { schedules = []; schedulesFailed = true; })
    ]);
  }
  function loadAll() {
    return Promise.all([loadAlerts(), loadRules(), loadAux()]).then(function () {
      renderAlerts();
      renderRules();
    });
  }
  function refreshAfterWrite() {
    return Promise.all([loadAll(), loadCurrent(true)]);
  }

  /* ------------------------------------------------------------- alerts table */
  function notificationText(a) {
    var status = String(a.notification_status || '');
    var notified = Array.isArray(a.notified_user_ids) ? a.notified_user_ids.length : 0;
    var text;
    if (status === 'not_configured') {
      text = 'Not configured: the rule had no recipients, so nobody was notified.';
    } else if (status === 'in_app') {
      text = 'In-app notification sent to ' + notified + (notified === 1 ? ' person.' : ' people.');
    } else if (status === 'partial') {
      text = 'Partially delivered to ' + notified + (notified === 1 ? ' person.' : ' people.');
    } else if (status) {
      text = cap(humanize(status)) + ' for ' + notified + (notified === 1 ? ' person.' : ' people.');
    } else {
      text = 'Not recorded.';
    }
    var escStatus = String(a.escalation_status || '');
    if (escStatus === 'no_current_holder') {
      text += ' The on-call schedule had no current holder, so nobody was escalated to.';
    } else if (escStatus === 'notified') {
      text += ' The current on-call holder was also notified.';
    } else if (escStatus === 'not_configured') {
      text += ' No on-call schedule on the rule.';
    }
    return text;
  }

  function renderAlerts() {
    var host = $('iaAlertsBody');
    if (!host) return;
    var heading = $('iaAlertsHeading');
    if (heading) {
      heading.textContent = 'Persisted alerts' +
        (alertsLoaded && alertsTotal != null ? ' (' + alertsTotal + ')' : '');
    }
    if (mode === 'loading') {
      host.innerHTML = '<p class="ia-empty">Loading inventory alerts…</p>';
      return;
    }
    if (mode !== 'api') {
      host.innerHTML = '<p class="ia-empty">' + esc(nonApiText('alerts')) + '</p>';
      return;
    }
    if (!alertsLoaded && !alertsError) {
      host.innerHTML = '<p class="ia-empty">Loading inventory alerts…</p>';
      return;
    }
    var errHtml = '';
    if (alertsError) {
      var msg = alertsErrorStatus === 403
        ? errText({ status: 403, detail: alertsError }, 'view inventory alerts')
        : 'Inventory alerts could not be loaded: ' + alertsError;
      errHtml = '<p class="ia-empty" role="alert">' + esc(msg) +
        ' This does not mean there are none.' +
        (alerts.length ? ' The list below is from the last successful load and may be stale.' : '') + '</p>';
      if (alerts.length === 0) { host.innerHTML = errHtml; return; }
    }
    if (alerts.length === 0) {
      var filter = $('iaAlertStateFilter');
      var state = filter ? filter.value : '';
      host.innerHTML = errHtml + '<p class="ia-empty">' +
        (state
          ? 'No persisted alerts in the ' + esc(state) + ' state. Alerts are persisted by the scheduled sweep and Evaluate now; the strip above shows current candidates whether or not they have been persisted.'
          : 'No persisted alerts yet. The strip above shows current candidates derived on read and when the scheduled sweep last ran. Run Evaluate now to persist them as alerts right away, notify recipients, and auto-resolve cleared ones.') +
        '</p>';
      return;
    }
    var trunc = alertsTotal != null && alertsTotal > alerts.length
      ? '<p class="ia-note">Showing ' + alerts.length + ' of ' + alertsTotal +
        ' persisted alerts, newest first. Narrow the state filter to see the rest.</p>'
      : '';
    host.innerHTML = errHtml + trunc +
      '<div class="tablewrap"><table class="itsm" aria-label="Persisted inventory alerts">' +
      '<thead><tr><th scope="col">Alert</th><th scope="col">Severity</th><th scope="col">State</th>' +
      '<th scope="col">Endpoint</th><th scope="col">First seen</th><th scope="col">Last seen</th>' +
      '<th scope="col">Notification</th><th scope="col">Actions</th></tr></thead><tbody>' +
      alerts.map(function (a) {
        var sev = String(a.severity || '').toLowerCase();
        var stateSub = '';
        if (a.state === 'acknowledged' && a.acknowledged_at) {
          stateSub = '<span class="ia-sub">Acknowledged ' + esc(E.fmtDateTime(a.acknowledged_at)) + '</span>';
        } else if (a.state === 'resolved' && a.resolved_at) {
          stateSub = '<span class="ia-sub">Resolved ' + esc(E.fmtDateTime(a.resolved_at)) + '</span>';
        }
        var actions = '';
        if (a.state === 'firing') {
          actions = '<button type="button" class="btn-ghost" data-ia-ack="' + esc(a.id) +
            '" aria-label="Acknowledge ' + esc(a.title) + '">Acknowledge</button> ' +
            '<button type="button" class="btn-ghost" data-ia-resolve="' + esc(a.id) +
            '" aria-label="Resolve ' + esc(a.title) + '">Resolve</button>';
        } else if (a.state === 'acknowledged') {
          actions = '<button type="button" class="btn-ghost" data-ia-resolve="' + esc(a.id) +
            '" aria-label="Resolve ' + esc(a.title) + '">Resolve</button>';
        } else {
          actions = '<span class="dim">None</span>';
        }
        return '<tr><td><b>' + esc(a.title) + '</b>' +
          '<span class="ia-sub">' + esc(signalLabel(a.signal)) + ' · Rule: ' + esc(a.rule_name) + '</span></td>' +
          '<td><span class="ia-chip ia-sev-' + esc(sev || 'low') + '">' + esc(cap(sev || 'Not recorded')) + '</span></td>' +
          '<td><span class="ia-chip ia-state-' + esc(a.state) + '">' + esc(cap(a.state)) + '</span>' + stateSub + '</td>' +
          '<td>' + esc(a.hostname || (a.endpoint_id ? '(hostname not recorded)' : 'Not one endpoint')) + '</td>' +
          '<td>' + esc(E.fmtDateTime(a.first_seen_at)) + '</td>' +
          '<td>' + esc(E.fmtDateTime(a.last_seen_at)) + '</td>' +
          '<td>' + esc(notificationText(a)) + '</td>' +
          '<td>' + actions + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    host.querySelectorAll('[data-ia-ack]').forEach(function (b) {
      b.addEventListener('click', function () { alertAction(b, 'acknowledge'); });
    });
    host.querySelectorAll('[data-ia-resolve]').forEach(function (b) {
      b.addEventListener('click', function () { alertAction(b, 'resolve'); });
    });
  }

  function alertAction(btn, action) {
    var id = btn.getAttribute(action === 'acknowledge' ? 'data-ia-ack' : 'data-ia-resolve');
    btn.disabled = true;
    req('/api/v1/inventory-alerts/' + encodeURIComponent(id) + '/' + action,
      { method: 'POST', body: {} }).then(function () {
      setMsg(action === 'acknowledge'
        ? 'Alert acknowledged. It stays acknowledged while the condition keeps firing, and nobody is re-notified.'
        : 'Alert resolved. If the condition still holds, it will re-fire on the next evaluation. Acknowledgement is the suppression path.');
      return loadAlerts().then(renderAlerts);
    }).catch(function (err) {
      btn.disabled = false;
      var status = err && err.status ? Number(err.status) : null;
      setMsg(errText(err, action + ' this alert') +
        (status === 409 ? ' The list has been refreshed.' : ''), true);
      if (status === 409 || status === 404) loadAlerts().then(renderAlerts);
    });
  }

  /* -------------------------------------------------------------- rules table */
  function ruleThresholdText(rule) {
    var meta = SIGNALS[rule.signal];
    if (!meta || !meta.threshold) return 'No threshold: the condition itself is the alert';
    return 'Threshold: ' + rule.threshold_value + ' ' +
      (rule.threshold_unit || meta.threshold.unit);
  }
  function ruleScopeText(rule) {
    if (rule.scope_type === 'group') {
      var name = null;
      groups.forEach(function (g) { if (String(g.id) === String(rule.target_group_id)) name = g.name; });
      return 'Endpoint group: ' + (name || '(group not loaded)');
    }
    if (rule.scope_type === 'platform') {
      return 'Platform: ' + ({ windows: 'Windows', macos: 'macOS', linux: 'Linux' }[rule.platform] || rule.platform || 'Not recorded');
    }
    if (rule.scope_type === 'all') return 'All endpoints';
    return String(rule.scope_type || 'Not recorded');
  }
  function ruleNotifyText(rule) {
    var ids = Array.isArray(rule.notify_user_ids) ? rule.notify_user_ids : [];
    var names = ids.map(function (id) {
      var found = null;
      directory.forEach(function (u) { if (String(u.id) === String(id)) found = u.full_name; });
      return found || '(recipient not loaded)';
    });
    var text = ids.length ? names.join(', ') : 'No direct recipients';
    if (rule.notify_on_call_schedule_id) {
      var sched = null;
      schedules.forEach(function (s) {
        if (String(s.id) === String(rule.notify_on_call_schedule_id)) sched = s.name;
      });
      text += ' · On-call: ' + (sched || '(schedule not loaded)');
    }
    text += ' · Channel: ' + (rule.notification_channel === 'email' ? 'Email' : 'In-app');
    if (!ids.length && !rule.notify_on_call_schedule_id) {
      text += '. Nobody is notified when this rule fires.';
    }
    return text;
  }

  function renderRules() {
    var host = $('iaRulesBody');
    if (!host) return;
    var heading = $('iaRulesHeading');
    if (heading) {
      heading.textContent = 'Alert rules' +
        (rulesLoaded && rulesTotal != null ? ' (' + rulesTotal + ')' : '');
    }
    if (mode === 'loading') {
      host.innerHTML = '<p class="ia-empty">Loading alert rules…</p>';
      return;
    }
    if (mode !== 'api') {
      host.innerHTML = '<p class="ia-empty">' + esc(nonApiText('rules')) + '</p>';
      return;
    }
    if (!rulesLoaded && !rulesError) {
      host.innerHTML = '<p class="ia-empty">Loading alert rules…</p>';
      return;
    }
    var errHtml = '';
    if (rulesError) {
      var msg = rulesErrorStatus === 403
        ? errText({ status: 403, detail: rulesError }, 'view inventory alert rules')
        : 'Alert rules could not be loaded: ' + rulesError;
      errHtml = '<p class="ia-empty" role="alert">' + esc(msg) +
        ' This does not mean there are none, and it does not mean the built-in defaults are evaluating.' +
        (rules.length ? ' The list below is from the last successful load and may be stale.' : '') + '</p>';
      if (rules.length === 0) { host.innerHTML = errHtml; return; }
    }
    if (rules.length === 0) {
      host.innerHTML = errHtml + '<p class="ia-empty">No custom alert rules. Built-in default rules evaluate instead: ' +
        'stale check-in past 35 minutes, missing inventory, end-of-life software, disk below 10 percent free, ' +
        'critical patches missing, and failed deployments. Default rules have no recipients, so they notify nobody. ' +
        'Creating your first custom rule replaces the defaults: after that, only your active custom rules evaluate.</p>';
      return;
    }
    var noneActive = rules.every(function (r) { return !r.is_active; });
    var banner = noneActive
      ? '<p class="ia-empty" role="alert"><b>No rule is active, so the inventory alert state is unknown.</b> ' +
        'Nothing is evaluating, and the built-in defaults do not run while custom rules exist. ' +
        'This is not a zero-alert or healthy state.</p>'
      : '';
    var trunc = rulesTotal != null && rulesTotal > rules.length
      ? '<p class="ia-note">Showing ' + rules.length + ' of ' + rulesTotal + ' rules.</p>'
      : '';
    host.innerHTML = errHtml + banner + trunc +
      '<div class="tablewrap"><table class="itsm" aria-label="Inventory alert rules">' +
      '<thead><tr><th scope="col">Name</th><th scope="col">Signal</th><th scope="col">Severity</th>' +
      '<th scope="col">Scope</th><th scope="col">Notify</th><th scope="col">Active</th>' +
      '<th scope="col">Actions</th></tr></thead><tbody>' +
      rules.map(function (rule) {
        var sev = String(rule.severity || '').toLowerCase();
        return '<tr><td><b>' + esc(rule.name) + '</b>' +
          (rule.description ? '<span class="ia-sub">' + esc(rule.description) + '</span>' : '') + '</td>' +
          '<td>' + esc(signalLabel(rule.signal)) +
          '<span class="ia-sub">' + esc(ruleThresholdText(rule)) + '</span></td>' +
          '<td><span class="ia-chip ia-sev-' + esc(sev || 'low') + '">' + esc(cap(sev || 'Not recorded')) + '</span></td>' +
          '<td>' + esc(ruleScopeText(rule)) + '</td>' +
          '<td>' + esc(ruleNotifyText(rule)) + '</td>' +
          '<td>' + (rule.is_active ? 'Yes' : 'No') + '</td>' +
          '<td><button type="button" class="btn-ghost" data-ia-edit="' + esc(rule.id) +
          '" aria-label="Edit ' + esc(rule.name) + '">Edit</button> ' +
          '<button type="button" class="btn-ghost" data-ia-del="' + esc(rule.id) +
          '" aria-label="Delete ' + esc(rule.name) + '">Delete</button></td></tr>';
      }).join('') + '</tbody></table></div>';
    host.querySelectorAll('[data-ia-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var rule = rules.filter(function (x) {
          return String(x.id) === b.getAttribute('data-ia-edit');
        })[0];
        if (rule) openRuleForm(rule);
      });
    });
    host.querySelectorAll('[data-ia-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        var rule = rules.filter(function (x) {
          return String(x.id) === b.getAttribute('data-ia-del');
        })[0];
        if (rule) confirmDeleteRule(rule, b);
      });
    });
  }

  /* --------------------------------------------------------------- rule form */
  function syncSignalFields(resetThreshold) {
    var signal = $('iaRuleSignal').value;
    var meta = SIGNALS[signal] || {};
    var wrap = $('iaThresholdWrap');
    wrap.hidden = !meta.threshold;
    if (meta.threshold) {
      var input = $('iaRuleThreshold');
      input.min = meta.threshold.min;
      input.max = meta.threshold.max;
      if (resetThreshold || input.value === '') input.value = meta.threshold.def;
      $('iaThresholdHint').textContent = 'Unit: ' + meta.threshold.unit +
        '. Allowed range ' + meta.threshold.min + ' to ' + meta.threshold.max + '.';
    }
    var note = $('iaSignalNote');
    note.textContent = meta.note || '';
    note.hidden = !meta.note;
    var scope = $('iaRuleScope');
    if (signal === 'failed_deployment') {
      scope.value = 'all';
      scope.disabled = true;
    } else {
      scope.disabled = false;
    }
    syncScopeFields();
  }
  function syncScopeFields() {
    var scope = $('iaRuleScope').value;
    $('iaGroupWrap').hidden = scope !== 'group';
    $('iaPlatformWrap').hidden = scope !== 'platform';
  }

  function fillGroupOptions(selectedId) {
    var sel = $('iaRuleGroup');
    sel.innerHTML = '<option value="">Select an endpoint group</option>' +
      groups.map(function (g) {
        return '<option value="' + esc(g.id) + '">' + esc(g.name) + '</option>';
      }).join('');
    if (selectedId) {
      var known = groups.some(function (g) { return String(g.id) === String(selectedId); });
      if (!known) {
        /* Keep the stored group selectable so an edit cannot silently
           drop it just because the group list failed to load. */
        sel.innerHTML += '<option value="' + esc(selectedId) + '">(group not loaded)</option>';
      }
      sel.value = String(selectedId);
    }
    $('iaGroupNote').textContent = groupsFailed
      ? 'Endpoint groups could not be loaded, so group scope may be unavailable. This does not mean there are no groups.'
      : (groups.length === 0
        ? 'There are no endpoint groups yet. Create one on the Endpoint Groups page, or choose a different scope.'
        : '');
  }
  function fillScheduleOptions(selectedId) {
    var sel = $('iaRuleSchedule');
    sel.innerHTML = '<option value="">No on-call schedule</option>' +
      schedules.map(function (s) {
        return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>';
      }).join('');
    if (selectedId) {
      var known = schedules.some(function (s) { return String(s.id) === String(selectedId); });
      if (!known) {
        sel.innerHTML += '<option value="' + esc(selectedId) + '">(schedule not loaded)</option>';
      }
      sel.value = String(selectedId);
    }
    $('iaScheduleNote').textContent = (schedulesFailed
      ? 'On-call schedules could not be loaded. This does not mean there are none. '
      : '') +
      'When a schedule is set, its current holder is notified as well. If the schedule has no current holder, nobody is escalated to and the alert records that. NULL has no paging, SMS, or push channel.';
  }
  function fillRecipients(selectedIds) {
    var host = $('iaRecipients');
    var selected = (selectedIds || []).map(String);
    var knownIds = directory.map(function (u) { return String(u.id); });
    var html = directory.map(function (u) {
      return '<label class="ia-check"><input type="checkbox" name="iaRecipient" value="' +
        esc(u.id) + '"' + (selected.indexOf(String(u.id)) >= 0 ? ' checked' : '') + ' /> ' +
        esc(u.full_name) + '</label>';
    }).join('');
    /* Recipients who did not load stay checked and visible, so saving
       an edit cannot silently drop them. */
    selected.forEach(function (id) {
      if (knownIds.indexOf(id) === -1) {
        html += '<label class="ia-check"><input type="checkbox" name="iaRecipient" value="' +
          esc(id) + '" checked /> (recipient not loaded)</label>';
      }
    });
    host.innerHTML = html || '<span class="dim">No recipients available to pick.</span>';
    $('iaRecipientsNote').textContent = directoryFailed
      ? 'The user directory could not be loaded, so recipients cannot be picked right now. Existing recipients above stay selected. This does not mean there are no users.'
      : 'Recipients are notified through the channel below when a new alert opens. A rule with no recipients and no on-call schedule notifies nobody.';
  }

  function openRuleForm(rule) {
    var form = $('iaRuleForm');
    if (!form) return;
    editingId = rule ? String(rule.id) : null;
    $('iaRuleName').value = rule ? rule.name : '';
    $('iaRuleDesc').value = rule ? (rule.description || '') : '';
    $('iaRuleSignal').value = rule && SIGNALS[rule.signal] ? rule.signal : 'stale_checkin';
    $('iaRuleSeverity').value = rule && rule.severity ? rule.severity : 'medium';
    $('iaRuleThreshold').value = rule && rule.threshold_value != null ? rule.threshold_value : '';
    $('iaRuleScope').value = rule && rule.scope_type ? rule.scope_type : 'all';
    fillGroupOptions(rule ? rule.target_group_id : null);
    $('iaRulePlatform').value = rule && rule.platform ? rule.platform : 'windows';
    $('iaRuleChannel').value = rule && rule.notification_channel ? rule.notification_channel : 'in_app';
    fillScheduleOptions(rule ? rule.notify_on_call_schedule_id : null);
    fillRecipients(rule ? rule.notify_user_ids : []);
    $('iaRuleActive').checked = rule ? !!rule.is_active : true;
    syncSignalFields(false);
    var err = $('iaRuleErr');
    err.style.display = 'none';
    $('iaRuleSave').textContent = rule ? 'Save changes' : 'Create rule';
    form.hidden = false;
    $('iaRuleName').focus();
  }

  function bindRuleForm() {
    var form = $('iaRuleForm');
    if (!form) return;
    $('iaRuleSignal').addEventListener('change', function () { syncSignalFields(true); });
    $('iaRuleScope').addEventListener('change', syncScopeFields);
    $('iaRuleCancel').addEventListener('click', function () { form.hidden = true; });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var err = $('iaRuleErr');
      function fail(msg, focusEl) {
        err.textContent = msg;
        err.style.display = 'block';
        if (focusEl) focusEl.focus();
      }
      err.style.display = 'none';
      if (mode !== 'api') {
        fail('Alert rules are saved by the backend. In demo, signed-out, or backend-down mode nothing is saved. Sign in to connect.');
        return;
      }
      var name = $('iaRuleName').value.trim();
      if (!name) { fail('Give the rule a name first.', $('iaRuleName')); return; }
      var signal = $('iaRuleSignal').value;
      var meta = SIGNALS[signal];
      var threshold = null;
      if (meta && meta.threshold) {
        var raw = $('iaRuleThreshold').value.trim();
        threshold = raw === '' ? NaN : Number(raw);
        if (!isFinite(threshold) || Math.floor(threshold) !== threshold ||
            threshold < meta.threshold.min || threshold > meta.threshold.max) {
          fail('Threshold for ' + meta.label + ' must be a whole number between ' +
            meta.threshold.min + ' and ' + meta.threshold.max + ' (' + meta.threshold.unit + ').',
            $('iaRuleThreshold'));
          return;
        }
      }
      var scope = signal === 'failed_deployment' ? 'all' : $('iaRuleScope').value;
      var groupId = scope === 'group' ? ($('iaRuleGroup').value || null) : null;
      if (scope === 'group' && !groupId) {
        fail(groups.length === 0 && !groupsFailed
          ? 'There are no endpoint groups to pick. Create one on the Endpoint Groups page, or choose a different scope.'
          : 'Pick the endpoint group this rule applies to.', $('iaRuleGroup'));
        return;
      }
      var recipients = [];
      form.querySelectorAll('[name="iaRecipient"]:checked').forEach(function (box) {
        recipients.push(box.value);
      });
      if (recipients.length > 50) {
        fail('A rule can notify at most 50 recipients. Untick some and try again.');
        return;
      }
      var body = {
        name: name,
        description: $('iaRuleDesc').value.trim(),
        signal: signal,
        severity: $('iaRuleSeverity').value,
        threshold_value: threshold,
        scope_type: scope,
        target_group_id: groupId,
        platform: scope === 'platform' ? $('iaRulePlatform').value : null,
        notify_user_ids: recipients,
        notify_on_call_schedule_id: $('iaRuleSchedule').value || null,
        notification_channel: $('iaRuleChannel').value,
        is_active: $('iaRuleActive').checked
      };
      var saveBtn = $('iaRuleSave');
      var editing = !!editingId;
      saveBtn.disabled = true;
      var call = editing
        ? req('/api/v1/inventory-alert-rules/' + encodeURIComponent(editingId),
            { method: 'PATCH', body: body })
        : req('/api/v1/inventory-alert-rules', { method: 'POST', body: body });
      call.then(function () {
        form.hidden = true;
        editingId = null;
        return refreshAfterWrite();
      }).then(function () {
        saveBtn.disabled = false;
        setMsg(editing ? 'Alert rule saved.' : 'Alert rule created. Only active custom rules evaluate now; the built-in defaults no longer run.');
      }).catch(function (e) {
        saveBtn.disabled = false;
        fail(errText(e, 'save this alert rule'));
      });
    });
  }

  /* ------------------------------------------------------------ delete modal */
  function confirmDeleteRule(rule, trigger) {
    var lastRule = rules.length === 1;
    var back = document.createElement('div');
    back.className = 'modalback';
    back.setAttribute('role', 'dialog');
    back.setAttribute('aria-modal', 'true');
    back.setAttribute('aria-label', 'Delete inventory alert rule');
    back.innerHTML = '<div class="modal"><div class="modal-head"><h3>Delete alert rule</h3>' +
      '<button type="button" class="mClose" aria-label="Close dialog">×</button></div>' +
      '<div class="modal-body">' +
      '<p style="margin:0">Delete <b>' + esc(rule.name) + '</b>?</p>' +
      '<p class="dim" style="margin:0">' +
      (lastRule
        ? 'This is your only custom rule. Deleting it brings back the built-in default rules, which notify nobody. '
        : 'The remaining custom rules keep evaluating. ') +
      'Persisted alert history keeps this rule name as a snapshot. This cannot be undone.</p>' +
      '<p class="err" id="iaDelErr" role="alert" style="display:none"></p>' +
      '<div class="formfoot"><button type="button" class="btn-ghost" id="iaDelCancel">Cancel</button>' +
      '<button type="button" class="btn-primary" id="iaDelConfirm">Delete rule</button></div>' +
      '</div></div>';
    document.body.appendChild(back);
    var cancelBtn = back.querySelector('#iaDelCancel');
    var confirmBtn = back.querySelector('#iaDelConfirm');
    var errEl = back.querySelector('#iaDelErr');
    function closeAndRestore() {
      back.remove();
      if (trigger && document.contains(trigger)) trigger.focus();
    }
    cancelBtn.addEventListener('click', closeAndRestore);
    back.querySelector('.mClose').addEventListener('click', closeAndRestore);
    back.addEventListener('click', function (e) { if (e.target === back) closeAndRestore(); });
    back.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeAndRestore(); });
    confirmBtn.addEventListener('click', function () {
      cancelBtn.disabled = true;
      confirmBtn.disabled = true;
      errEl.style.display = 'none';
      req('/api/v1/inventory-alert-rules/' + encodeURIComponent(rule.id),
        { method: 'DELETE' }).then(function () {
        back.remove();
        setMsg(lastRule
          ? 'Alert rule deleted. Built-in default rules evaluate again and notify nobody.'
          : 'Alert rule deleted.');
        return refreshAfterWrite();
      }).catch(function (err) {
        cancelBtn.disabled = false;
        confirmBtn.disabled = false;
        errEl.textContent = errText(err, 'delete this alert rule');
        errEl.style.display = 'block';
        confirmBtn.focus();
      });
    });
    /* Safe default focus: Cancel, not the destructive action. */
    cancelBtn.focus();
  }

  /* ---------------------------------------------------------------- evaluate */
  function evaluateSummary(data) {
    if (data.rules_source === 'none_active') {
      return 'Evaluation ran with no active rules, so nothing was opened, resolved, or notified. ' +
        'Firing and acknowledged counts are unknown, not zero. Activate a rule, or delete every custom rule to bring back the built-in defaults.';
    }
    var text = 'Evaluation complete under ' +
      (data.rules_source === 'default' ? 'the built-in default rules' : 'your configured rules') +
      ': ' + data.opened + ' opened, ' + data.refired + ' re-fired, ' +
      data.still_firing + ' still firing, ' + data.auto_resolved + ' auto-resolved. ' +
      'Now firing: ' + data.firing + ', acknowledged: ' + data.acknowledged + '. ' +
      'Notifications attempted: ' + data.notifications_attempted + '.';
    if (data.unknown_endpoint_count > 0) {
      text += ' Data for ' + data.unknown_endpoint_count + ' endpoint' +
        (data.unknown_endpoint_count === 1 ? ' is' : 's are') +
        ' unknown and was counted separately, never as firing or healthy.';
    }
    if (data.endpoints_excluded_unenrolled > 0) {
      text += ' ' + data.endpoints_excluded_unenrolled + ' unenrolled endpoint' +
        (data.endpoints_excluded_unenrolled === 1 ? ' was' : 's were') + ' excluded.';
    }
    return text;
  }
  function bindEvaluate() {
    var btn = $('iaEvaluateBtn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (mode !== 'api') {
        setMsg(nonApiText('evaluate'), true);
        return;
      }
      btn.disabled = true;
      req('/api/v1/inventory-alerts/evaluate', { method: 'POST', body: {} })
        .then(function (data) {
          setMsg(evaluateSummary(data));
          return refreshAfterWrite();
        }).catch(function (err) {
          setMsg('Evaluation did not run. ' + errText(err, 'evaluate inventory alerts') +
            ' Persisted alerts below are unchanged by this attempt.', true);
        }).then(function () { btn.disabled = false; });
    });
  }

  /* --------------------------------------------------------------- non-API */
  function nonApiText(what) {
    if (mode === 'demo') {
      if (what === 'evaluate') {
        return 'Demonstration workspace: evaluation needs a live backend. Nothing was evaluated, persisted, or notified here.';
      }
      return 'Demonstration workspace: no inventory alert ' + what +
        ' are stored here, and no sample ' + what + ' are shown. Sign in against a live backend to see real ones.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so inventory alert ' + what +
        ' cannot be loaded. This does not mean there are none.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and load inventory alert ' + what +
        '. This demo view stores none.';
    }
    return 'Loading inventory alerts…';
  }
  function renderNonApi(state) {
    mode = state || mode;
    if (mode === 'api') return;
    var host = $('alertStrip');
    if (host && !$('iaStripDemo')) {
      var div = document.createElement('div');
      div.className = 'alert';
      div.id = 'iaStripDemo';
      div.textContent = mode === 'demo'
        ? 'Inventory alerts: demonstration workspace. No alert rules or alerts are stored here, and no sample alerts are shown.'
        : mode === 'down'
          ? 'Inventory alerts cannot be loaded while the backend is unreachable. This does not mean there are none.'
          : 'Inventory alerts need a live backend session. Sign in to connect; this view stores none.';
      host.appendChild(div);
    }
    renderAlerts();
    renderRules();
  }

  /* -------------------------------------------------------------------- init */
  function bindControls() {
    var newBtn = $('iaNewRuleBtn');
    if (newBtn) newBtn.addEventListener('click', function () {
      if (mode !== 'api') { setMsg(nonApiText('rules'), true); return; }
      openRuleForm(null);
    });
    var filter = $('iaAlertStateFilter');
    if (filter) filter.addEventListener('change', function () {
      if (mode !== 'api') return;
      loadAlerts().then(renderAlerts);
    });
    bindEvaluate();
    bindRuleForm();
  }

  injectStyles();
  bindControls();
  renderAlerts();
  renderRules();
  E.whenReady(function (state) {
    mode = state || 'demo';
    if (mode !== 'api') {
      renderNonApi(mode);
      return;
    }
    loadCurrent();
    loadAll();
  });

  window.NULLInventoryAlerts = {
    /* Called by the endpoints page strip hook in API mode. */
    renderStrip: function (opts) {
      stripDenied = !!(opts && opts.denied);
      if (mode === 'loading') mode = 'api';
      renderStrip();
    },
    /* Called by the endpoints page boot in demo, down, and signed-out
       states, after it writes its own banner into the strip. */
    renderNonApi: renderNonApi,
    refresh: function () { return refreshAfterWrite(); }
  };
})();
