/* ==========================================================================
   NULL ITSM: browser inventory + DEX-lite utilization panels
   (evening-audit candidates 9 and 10).

   Browser inventory is derived on the server from the latest
   collected software inventory per endpoint. It is inventory only:
   NULL does not restrict browsers, manage extensions, or filter web
   traffic, and the panel says so. Endpoints with no inventory or an
   empty software list are unknown, never shown as having no
   browsers.

   DEX-lite shows the latest agent-reported utilization sample per
   endpoint (CPU, memory, fullest disk), sampled on the 30-minute
   heartbeat. A sample older than 90 minutes is labelled stale with
   its age and is never presented as live. No sample means unknown,
   never zero. There is no experience score; attention thresholds
   (CPU and memory 85 percent, disk 90 percent, battery discharging
   at or below 20 percent) are descriptive defaults. Battery rides
   the same sample: no battery reported by the platform is shown as
   "No battery", never 0 percent, and health only when the platform
   reported full-charge and design capacity. Application
   performance is not collected.

   Demo, signed-out, and backend-down modes show no sample rows.
   Reads need endpoints:read; a 403 is surfaced in place with retry.
   ========================================================================== */
(function () {
  'use strict';

  var E = window.NULLEndpoints;
  if (!E) return;

  var mode = 'loading';

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-browser-dex-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-browser-dex-styles';
    style.textContent =
      '.bd-panel{margin:0 0 14px}' +
      '.bd-panel h2{margin:0 0 6px}' +
      '.bd-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.bd-state{margin:0;color:var(--dim)}' +
      '.bd-summary{margin:0 0 10px}' +
      '.bd-table{width:100%;border-collapse:collapse}' +
      '.bd-table th,.bd-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08))}' +
      '.bd-badge{display:inline-block;padding:1px 8px;border:1px solid currentColor;border-radius:999px;font-size:12px}' +
      '.bd-tools{margin:0 0 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}';
    document.head.appendChild(style);
  }

  function nonApiText(what) {
    if (mode === 'demo') {
      return 'Demonstration workspace: no ' + what +
        ' is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so ' + what +
        ' cannot be loaded. This does not mean there is none.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and load ' + what +
        '. This demo view stores none.';
    }
    return 'Loading ' + what + '…';
  }

  function errorHtml(err, what, retryId) {
    var status = err && err.status ? Number(err.status) : null;
    var msg = status === 403
      ? 'You do not have permission to view ' + what +
        '. Viewing needs endpoint read access (endpoints:read). Server said: ' + E.errMessage(err)
      : 'Could not load ' + what + '. Server said: ' + E.errMessage(err) +
        ' This does not mean there is none.';
    return '<p class="bd-state" role="alert">' + E.esc(msg) +
      ' <button type="button" class="btn-ghost" id="' + retryId + '">Retry</button></p>';
  }

  function pct(v) {
    if (v === null || v === undefined || !isFinite(Number(v))) return 'Not measured';
    return (Math.round(Number(v) * 10) / 10) + '%';
  }

  function batteryText(sample) {
    if (!sample) return 'Unknown';
    if (sample.battery_present === false) return 'No battery';
    if (sample.battery_present !== true || sample.battery_percent === null ||
        sample.battery_percent === undefined) return 'Not measured';
    var text = pct(sample.battery_percent);
    if (sample.battery_state) text += ' (' + sample.battery_state.replace('_', ' ') + ')';
    return text;
  }

  function ageText(sample) {
    if (!sample) return 'No sample reported';
    var when = E.fmtDateTime(sample.sampled_at) + ' (' + E.relTime(sample.sampled_at) + ')';
    if (sample.future_dated) return 'Sampled ' + when + ': clock ahead, treated as stale';
    if (sample.stale) return 'Stale sample from ' + when;
    return 'Sampled ' + when;
  }

  function attentionText(sample) {
    if (!sample || !sample.attention || !sample.attention.length) return '';
    var labels = { cpu: 'CPU', memory: 'Memory', disk: 'Disk', battery_low: 'Battery low' };
    return ' <span class="bd-badge">Attention: ' +
      sample.attention.map(function (a) { return labels[a] || a; }).join(', ') + '</span>';
  }

  /* ------------------------------------------------ browser inventory */
  function renderBrowser(data) {
    var host = $('browserInventoryBody');
    if (!host) return;
    var s = data.summary || {};
    var summary = '<p class="bd-summary">' +
      E.esc(s.endpoints_with_browsers_detected) + ' of ' + E.esc(s.endpoints_total) +
      ' endpoints have a known browser in their latest collected software inventory. ' +
      E.esc(s.endpoints_no_known_browser_detected) +
      ' have inventory with no known browser detected. ' +
      E.esc(s.endpoints_unknown) + ' are unknown (' +
      E.esc(s.endpoints_without_inventory) + ' with no inventory, ' +
      E.esc(s.endpoints_empty_software_list) +
      ' with an empty software list): unknown never means no browsers installed. ' +
      E.esc(s.endpoints_no_known_browser_inconclusive || 0) +
      ' have no browser match but an inconclusive software list (' +
      E.esc(s.endpoints_software_truncated || 0) + ' truncated by a collection cap, ' +
      E.esc(s.endpoints_software_unavailable || 0) + ' unreadable, ' +
      E.esc(s.endpoints_software_completeness_unknown || 0) +
      ' with no completeness record): a browser could sit past the cap, so absence is not claimed for them.</p>';
    if (!data.items || !data.items.length) {
      host.innerHTML = summary +
        '<p class="bd-state">No known browsers detected in collected software inventory yet.</p>';
      return;
    }
    var rows = data.items.map(function (r) {
      return '<tr><td>' + E.esc(r.browser_name) + '</td>' +
        '<td>' + E.esc(r.version || 'Version unknown') + '</td>' +
        '<td><a href="null-itsm-endpoint-detail.html?id=' + encodeURIComponent(r.endpoint_id) + '">' +
        E.esc(r.display_name || r.hostname) + '</a></td>' +
        '<td>' + E.esc(r.os_name || 'Unknown') + '</td>' +
        '<td>' + E.esc(r.software_name) + '</td>' +
        '<td>' + E.esc(E.relTime(r.inventory_collected_at || r.inventory_received_at)) + '</td></tr>';
    }).join('');
    var trunc = data.total > data.items.length
      ? '<p class="bd-state">Showing ' + data.items.length + ' of ' + data.total + ' browser rows.</p>'
      : '';
    host.innerHTML = summary + trunc +
      '<div class="tablewrap"><table class="bd-table"><thead><tr>' +
      '<th scope="col">Browser</th><th scope="col">Version</th><th scope="col">Endpoint</th>' +
      '<th scope="col">OS</th><th scope="col">Collected software name</th>' +
      '<th scope="col">Inventory collected</th></tr></thead><tbody>' + rows +
      '</tbody></table></div>';
  }

  function loadBrowser() {
    var host = $('browserInventoryBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="bd-state">' + E.esc(nonApiText('browser inventory')) + '</p>';
      return;
    }
    host.innerHTML = '<p class="bd-state">Loading browser inventory…</p>';
    E.getBrowserInventory({ limit: 500 }).then(renderBrowser).catch(function (err) {
      host.innerHTML = errorHtml(err, 'browser inventory', 'bdBrowserRetry');
      var btn = $('bdBrowserRetry');
      if (btn) btn.addEventListener('click', loadBrowser);
    });
  }

  /* ------------------------------------------------------------- DEX */
  function dexRow(item) {
    var sample = item.sample;
    var state = item.state === 'unknown'
      ? '<span class="bd-badge">Unknown</span>'
      : item.state === 'stale'
        ? '<span class="bd-badge">Stale</span>'
        : '<span class="bd-badge">Fresh</span>';
    return '<tr><td><a href="null-itsm-endpoint-detail.html?id=' +
      encodeURIComponent(item.endpoint_id) + '">' +
      E.esc(item.display_name || item.hostname) + '</a></td>' +
      '<td>' + state + attentionText(sample) + '</td>' +
      '<td>' + E.esc(sample ? pct(sample.cpu_percent) : 'Unknown') + '</td>' +
      '<td>' + E.esc(sample ? pct(sample.memory_percent) : 'Unknown') + '</td>' +
      '<td>' + E.esc(sample ? pct(sample.disk_percent) : 'Unknown') +
      (sample && sample.disk_mount_point ? ' (' + E.esc(sample.disk_mount_point) + ')' : '') + '</td>' +
      '<td>' + E.esc(batteryText(sample)) + '</td>' +
      '<td>' + E.esc(ageText(sample)) + '</td></tr>';
  }

  function renderDex(data) {
    var host = $('dexBody');
    if (!host) return;
    var s = data.summary || {};
    var summary = '<p class="bd-summary">' +
      E.esc(s.endpoints_fresh) + ' fresh, ' + E.esc(s.endpoints_stale) + ' stale, ' +
      E.esc(s.endpoints_unknown) + ' unknown of ' + E.esc(s.endpoints_total) +
      ' endpoints. ' + E.esc(s.endpoints_attention_fresh) +
      ' fresh endpoints are at or above an attention threshold (CPU or memory 85%, disk 90%, battery discharging at or below 20%). ' +
      'Unknown means no sample was reported, never zero utilization.</p>';
    if (!data.items || !data.items.length) {
      host.innerHTML = summary +
        '<p class="bd-state">No endpoints enrolled yet, so there is no utilization to show.</p>';
      return;
    }
    var trunc = data.total > data.items.length
      ? '<p class="bd-state">Showing ' + data.items.length + ' of ' + data.total + ' endpoints.</p>'
      : '';
    host.innerHTML = summary + trunc +
      '<div class="tablewrap"><table class="bd-table"><thead><tr>' +
      '<th scope="col">Endpoint</th><th scope="col">Sample state</th>' +
      '<th scope="col">CPU</th><th scope="col">Memory</th><th scope="col">Fullest disk</th>' +
      '<th scope="col">Battery</th><th scope="col">Sample age</th></tr></thead><tbody>' +
      data.items.map(dexRow).join('') + '</tbody></table></div>';
  }

  function loadDex() {
    var host = $('dexBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="bd-state">' + E.esc(nonApiText('utilization')) + '</p>';
      return;
    }
    host.innerHTML = '<p class="bd-state">Loading utilization…</p>';
    E.getUtilization({ limit: 500 }).then(renderDex).catch(function (err) {
      host.innerHTML = errorHtml(err, 'utilization', 'bdDexRetry');
      var btn = $('bdDexRetry');
      if (btn) btn.addEventListener('click', loadDex);
    });
  }

  /* -------------------------------------------------- DEX detail page */
  function endpointIdFromUrl() {
    try {
      return new URLSearchParams(window.location.search).get('id');
    } catch (e) {
      return null;
    }
  }

  function renderDexDetail(data) {
    var host = $('dexDetailBody');
    if (!host) return;
    if (!data.latest) {
      host.innerHTML = '<p class="bd-state">No utilization sample has been reported for this ' +
        'endpoint. That is unknown, not zero utilization. Samples arrive on the agent ' +
        'heartbeat when the agent can measure them.</p>';
      return;
    }
    var sample = data.latest;
    var unsupported = sample.unsupported && sample.unsupported.length
      ? '<p class="bd-state">Not measured on this platform: ' +
        E.esc(sample.unsupported.join(', ')) + '.</p>'
      : '';
    var history = (data.items || []).slice(0, 10).map(function (row) {
      return '<tr><td>' + E.esc(E.fmtDateTime(row.sampled_at)) + '</td>' +
        '<td>' + E.esc(row.stale ? 'Stale' : 'Fresh') + '</td>' +
        '<td>' + E.esc(pct(row.cpu_percent)) + '</td>' +
        '<td>' + E.esc(pct(row.memory_percent)) + '</td>' +
        '<td>' + E.esc(pct(row.disk_percent)) + '</td>' +
        '<td>' + E.esc(batteryText(row)) + '</td></tr>';
    }).join('');
    host.innerHTML =
      '<p class="bd-summary">' + E.esc(ageText(sample)) + attentionText(sample) +
      '. CPU ' + E.esc(pct(sample.cpu_percent)) +
      ', memory ' + E.esc(pct(sample.memory_percent)) +
      ', fullest disk ' + E.esc(pct(sample.disk_percent)) +
      (sample.disk_mount_point ? ' (' + E.esc(sample.disk_mount_point) + ')' : '') +
      ', battery ' + E.esc(batteryText(sample)) +
      (sample.battery_health_percent !== null && sample.battery_health_percent !== undefined
        ? ', battery health ' + E.esc(pct(sample.battery_health_percent)) +
          ' (full-charge against design capacity, as reported by the platform)'
        : '') +
      (sample.battery_cycle_count !== null && sample.battery_cycle_count !== undefined
        ? ', ' + E.esc(sample.battery_cycle_count) + ' cycles'
        : '') +
      (sample.source ? '. Measured by ' + E.esc(sample.source) + '.' : '.') + '</p>' +
      unsupported +
      '<div class="tablewrap"><table class="bd-table"><thead><tr>' +
      '<th scope="col">Sampled</th><th scope="col">State now</th><th scope="col">CPU</th>' +
      '<th scope="col">Memory</th><th scope="col">Fullest disk</th></tr></thead><tbody>' +
      history + '</tbody></table></div>' +
      '<p class="bd-state">Showing the newest ' + Math.min(10, data.items.length) + ' of ' +
      E.esc(data.total) + ' retained samples (30-day retention).</p>';
  }

  function loadDexDetail() {
    var host = $('dexDetailBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="bd-state">' + E.esc(nonApiText('utilization')) + '</p>';
      return;
    }
    var id = endpointIdFromUrl();
    if (!id) {
      host.innerHTML = '<p class="bd-state">No endpoint selected.</p>';
      return;
    }
    host.innerHTML = '<p class="bd-state">Loading utilization…</p>';
    E.getEndpointUtilization(id, { limit: 50 }).then(renderDexDetail).catch(function (err) {
      host.innerHTML = errorHtml(err, 'utilization', 'bdDexDetailRetry');
      var btn = $('bdDexDetailRetry');
      if (btn) btn.addEventListener('click', loadDexDetail);
    });
  }

  function loadAll() {
    loadBrowser();
    loadDex();
    loadDexDetail();
  }

  injectStyles();
  E.whenReady(function (state) {
    mode = state || 'demo';
    loadAll();
  });

  window.NULLBrowserDex = { refresh: loadAll };
})();
