/* ==========================================================================
   NULL ITSM: endpoint posture summary + fleet software inventory
   (late-audit candidates 2 and 3).

   Posture is a descriptive summary of counts the backend computes
   from stored signals. It is not a compliance or risk score: no
   composite score or grade exists, and the panel says so. Unknown
   and stale counts are shown beside every signal, never folded
   into zero.

   Software inventory is application discovery from the latest
   collected software list per endpoint. NULL does not allowlist,
   blocklist, or otherwise enforce what may run, and no version is
   called outdated. Endpoints with no inventory or an empty
   software list are unknown, never shown as having nothing
   installed.

   Demo, signed-out, and backend-down modes show no sample numbers.
   Posture needs endpoints:read plus patching:read plus
   vulnerabilities:read; software needs endpoints:read. A 403 is
   surfaced in place with retry.
   ========================================================================== */
(function () {
  'use strict';

  var E = window.NULLEndpoints;
  if (!E) return;

  var mode = 'loading';

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-endpoint-posture-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-endpoint-posture-styles';
    style.textContent =
      '.ps-panel{margin:0 0 14px}' +
      '.ps-panel h2{margin:0 0 6px}' +
      '.ps-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.ps-state{margin:0;color:var(--dim)}' +
      '.ps-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin:0 0 10px}' +
      '.ps-card{border:1px solid var(--border,rgba(0,0,0,.12));border-radius:10px;padding:10px 12px}' +
      '.ps-card h3{margin:0 0 4px;font-size:13px}' +
      '.ps-big{font-size:26px;font-weight:700;line-height:1.1}' +
      '.ps-sub{margin:4px 0 0;color:var(--dim);font-size:13px}' +
      '.ps-table{width:100%;border-collapse:collapse}' +
      '.ps-table th,.ps-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.ps-tools{margin:0 0 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}';
    document.head.appendChild(style);
  }

  function nonApiText(what) {
    if (mode === 'demo') {
      return 'Demonstration workspace: no ' + what +
        ' is stored here, and no sample numbers are shown. Sign in against a live backend to see real data.';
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

  function errorHtml(err, what, needs, retryId) {
    var status = err && err.status ? Number(err.status) : null;
    var msg = status === 403
      ? 'You do not have permission to view ' + what + '. Viewing needs ' +
        needs + '. Server said: ' + E.errMessage(err)
      : 'Could not load ' + what + '. Server said: ' + E.errMessage(err) +
        ' This does not mean there is none.';
    return '<p class="ps-state" role="alert">' + E.esc(msg) +
      ' <button type="button" class="btn-ghost" id="' + retryId + '">Retry</button></p>';
  }

  function card(title, big, sub) {
    return '<div class="ps-card"><h3>' + E.esc(title) + '</h3>' +
      '<div class="ps-big">' + E.esc(big) + '</div>' +
      '<p class="ps-sub">' + E.esc(sub) + '</p></div>';
  }

  /* ---------------------------------------------------------- posture */
  function renderPosture(data) {
    var host = $('postureBody');
    if (!host) return;
    var s = data.summary || {};
    var total = s.endpoints_total;
    if (!total) {
      host.innerHTML = '<p class="ps-state">No endpoints enrolled yet, so every ' +
        'count below is zero of zero endpoints: there is nothing measured yet, ' +
        'which is not the same as a healthy fleet.</p>';
      return;
    }
    var crit = s.critical_patches_missing || {};
    var kev = s.kev_findings_open || {};
    var mis = s.misconfigurations_open || {};
    var sev = mis.by_severity || {};
    var eol = s.eol_software || {};
    var alerts = s.inventory_alerts || {};
    var util = s.utilization || {};
    var checkin = s.checkin || {};
    var inv = s.inventory || {};
    var sweepNote = alerts.evaluation_state === 'never_evaluated'
      ? 'Alert evaluation has never run, so firing counts cover persisted alerts only.'
      : 'Last alert evaluation state: ' + alerts.evaluation_state + '.';
    host.innerHTML =
      '<p class="ps-sub" style="margin:0 0 10px">Counts over ' + E.esc(total) +
      ' endpoints, generated ' + E.esc(E.fmtDateTime(data.generated_at)) +
      '. Descriptive summary only: not a compliance or risk score.</p>' +
      '<div class="ps-grid">' +
      card('Critical patches missing', crit.count,
        crit.endpoints_affected + ' endpoints affected of ' + crit.endpoints_evaluated +
        ' patch-scanned; ' + crit.endpoints_unknown + ' never patch-scanned (unknown).') +
      card('Open KEV findings', kev.count,
        'Of ' + kev.open_findings_total + ' open findings; ' + kev.kev_status_unknown +
        ' have no catalog entry, so their KEV status is unknown.') +
      card('Open misconfigurations', mis.count,
        'Critical ' + (sev.critical || 0) + ', high ' + (sev.high || 0) +
        ', medium ' + (sev.medium || 0) + ', low ' + (sev.low || 0) +
        (mis.other_severity ? ', other ' + mis.other_severity : '') +
        '. ' + mis.endpoints_unknown + ' endpoints never misconfig-scanned (unknown).') +
      card('End-of-life software matches', eol.count,
        eol.endpoints_affected + ' endpoints affected of ' + eol.endpoints_evaluated +
        ' with inventory; ' + eol.endpoints_unknown + ' without inventory (unknown).') +
      card('Firing inventory alerts', alerts.firing,
        alerts.acknowledged + ' acknowledged. ' + sweepNote) +
      card('Utilization attention (fresh)', util.attention_fresh,
        util.fresh + ' fresh, ' + util.stale + ' stale, ' + util.unknown +
        ' unknown samples. Stale and unknown are never counted as attention or as zero.') +
      card('Stale check-in', checkin.stale,
        checkin.fresh + ' fresh, ' + checkin.unknown +
        ' unknown (never checked in or future-dated), past 35 minutes counts as stale.') +
      card('Stale or unknown inventory', (inv.stale || 0) + (inv.unknown || 0),
        inv.stale + ' stale (past 48 hours), ' + inv.unknown + ' unknown (no inventory), ' +
        inv.fresh + ' fresh.') +
      '</div>';
  }

  function loadPosture() {
    var host = $('postureBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="ps-state">' + E.esc(nonApiText('endpoint posture')) + '</p>';
      return;
    }
    host.innerHTML = '<p class="ps-state">Loading endpoint posture…</p>';
    E.getPostureSummary().then(renderPosture).catch(function (err) {
      host.innerHTML = errorHtml(err, 'endpoint posture',
        'endpoint, patching, and vulnerability read access (endpoints:read, patching:read, vulnerabilities:read)',
        'psPostureRetry');
      var btn = $('psPostureRetry');
      if (btn) btn.addEventListener('click', loadPosture);
    });
  }

  /* ------------------------------------------------- software inventory */
  var softwareSearch = '';

  function versionText(row) {
    var parts = (row.versions || []).map(function (v) {
      return v.version + ' (' + v.endpoint_count + ')';
    });
    if (row.versions_truncated) {
      parts.push('and ' + (row.versions_total - row.versions.length) + ' more versions');
    }
    if (row.version_unknown_endpoint_count) {
      parts.push('version unknown (' + row.version_unknown_endpoint_count + ')');
    }
    return parts.length ? parts.join(', ') : 'Version unknown';
  }

  function renderSoftware(data) {
    var host = $('softwareInventoryBody');
    if (!host) return;
    var s = data.summary || {};
    var summary = '<p class="ps-sub" style="margin:0 0 10px">' +
      E.esc(s.distinct_products) + ' distinct products across ' +
      E.esc(s.endpoints_total) + ' endpoints. ' + E.esc(s.endpoints_unknown) +
      ' endpoints are unknown (' + E.esc(s.endpoints_without_inventory) +
      ' with no inventory, ' + E.esc(s.endpoints_empty_software_list) +
      ' with an empty software list): unknown never means nothing installed. Software lists: ' +
      E.esc(s.endpoints_software_complete || 0) + ' complete, ' +
      E.esc(s.endpoints_software_truncated || 0) + ' truncated by a collection cap, ' +
      E.esc(s.endpoints_software_unavailable || 0) + ' unreadable, ' +
      E.esc(s.endpoints_software_completeness_unknown || 0) +
      ' with no completeness record. Product endpoint counts are a floor where lists are truncated or unreported.</p>';
    if (!data.items || !data.items.length) {
      host.innerHTML = summary + '<p class="ps-state">' +
        (softwareSearch
          ? 'No collected software matches that search.'
          : 'No software has been collected yet.') + '</p>';
      return;
    }
    var rows = data.items.map(function (r) {
      return '<tr><td>' + E.esc(r.name) + '</td>' +
        '<td>' + E.esc((r.vendors || []).join(', ') || 'Vendor unknown') + '</td>' +
        '<td>' + E.esc(r.endpoint_count) + '</td>' +
        '<td>' + E.esc(versionText(r)) + '</td></tr>';
    }).join('');
    var trunc = data.total > data.items.length
      ? '<p class="ps-state">Showing ' + data.items.length + ' of ' + data.total + ' products.</p>'
      : '';
    host.innerHTML = summary + trunc +
      '<div class="tablewrap"><table class="ps-table"><thead><tr>' +
      '<th scope="col">Product (as collected)</th><th scope="col">Vendor</th>' +
      '<th scope="col">Endpoints</th><th scope="col">Versions as collected (endpoint count)</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function loadSoftware() {
    var host = $('softwareInventoryBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="ps-state">' + E.esc(nonApiText('software inventory')) + '</p>';
      return;
    }
    host.innerHTML = '<p class="ps-state">Loading software inventory…</p>';
    var params = { limit: 500 };
    if (softwareSearch) params.search = softwareSearch;
    E.getSoftwareInventory(params).then(renderSoftware).catch(function (err) {
      host.innerHTML = errorHtml(err, 'software inventory',
        'endpoint read access (endpoints:read)', 'psSoftwareRetry');
      var btn = $('psSoftwareRetry');
      if (btn) btn.addEventListener('click', loadSoftware);
    });
  }

  function wireSoftwareSearch() {
    var input = $('softwareSearch');
    var btn = $('softwareSearchBtn');
    if (!input || !btn || btn.dataset.wired) return;
    btn.dataset.wired = '1';
    function run() {
      softwareSearch = input.value.trim();
      loadSoftware();
    }
    btn.addEventListener('click', run);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); run(); }
    });
  }

  function loadAll() {
    wireSoftwareSearch();
    loadPosture();
    loadSoftware();
  }

  injectStyles();
  E.whenReady(function (state) {
    mode = state || 'demo';
    loadAll();
  });

  window.NULLEndpointPosture = { refresh: loadAll };
})();
