/* ==========================================================================
   NULL ITSM: fleet composition, duplicate endpoint candidates, and
   agent job outcome summary (night candidates 9 and 10).

   Distributions carry denominators with unknown separate.
   Duplicate candidates are warnings for review only: nothing
   merges, deletes, or renames, and serial numbers and MAC
   addresses arrive masked from the backend, never in full.
   Job rates divide by succeeded plus failed, rejected and
   expired stay separate, durations unknown stay separate, and
   stuck means past a job's own recorded expiry: descriptive,
   not policy, with no paging, retry, or sweep implied.

   Demo, signed-out, and backend-down modes show no sample
   numbers. Reads need endpoints:read and a 403 is surfaced in
   place.
   ========================================================================== */
(function () {
  'use strict';

  var E = window.NULLEndpoints;
  if (!E) return;

  var mode = 'loading';

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-fleet-jobs-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-fleet-jobs-styles';
    style.textContent =
      '.fj-panel{margin:0 0 14px}' +
      '.fj-panel h2{margin:0 0 6px}' +
      '.fj-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.fj-state{margin:0;color:var(--dim)}' +
      '.fj-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin:0 0 10px}' +
      '.fj-card{border:1px solid var(--border,rgba(0,0,0,.12));border-radius:10px;padding:10px 12px}' +
      '.fj-card h3{margin:0 0 6px;font-size:13px}' +
      '.fj-table{width:100%;border-collapse:collapse}' +
      '.fj-table th,.fj-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.fj-list{margin:4px 0 8px;padding-left:18px}';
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

  function errorHtml(err, what, retryId) {
    var status = err && err.status ? Number(err.status) : null;
    var msg = status === 403
      ? 'You do not have permission to view ' + what +
        '. Viewing needs endpoints:read. Server said: ' + E.errMessage(err)
      : 'Could not load ' + what + '. Server said: ' + E.errMessage(err) +
        ' This does not mean there is none.';
    return '<p class="fj-state" role="alert">' + E.esc(msg) +
      ' <button type="button" class="btn-ghost" id="' + retryId + '">Retry</button></p>';
  }

  function pct(share) {
    if (share == null) return 'unknown';
    return (Math.round(share * 1000) / 10) + '%';
  }

  function durationText(seconds) {
    if (seconds == null) return 'unknown';
    seconds = Math.round(seconds);
    if (seconds < 60) return seconds + 's';
    if (seconds < 3600) return Math.round(seconds / 60) + 'm';
    if (seconds < 86400) return (Math.round(seconds / 360) / 10) + 'h';
    return (Math.round(seconds / 8640) / 10) + 'd';
  }

  /* ---------------------------------------------------- fleet composition */
  function distributionCard(title, dist) {
    var rows = (dist.buckets || []).map(function (b) {
      return '<li>' + E.esc(b.value) + ': ' + E.esc(b.count) + ' of ' +
        E.esc(dist.total_endpoints) + ' (' + pct(b.share_of_total) +
        ' of fleet, ' + pct(b.share_of_known) + ' of known)</li>';
    }).join('');
    var omitted = dist.buckets_truncated
      ? '<li>And ' + E.esc(dist.buckets_omitted) + ' more values, not shown.</li>'
      : '';
    return '<div class="fj-card"><h3>' + E.esc(title) + '</h3>' +
      '<p class="fj-state">' + E.esc(dist.known) + ' known, ' +
      E.esc(dist.unknown) + ' unknown, of ' + E.esc(dist.total_endpoints) +
      ' endpoints.</p><ul class="fj-list">' + rows + omitted + '</ul></div>';
  }

  var DUPLICATE_LABELS = {
    hostname: 'Shared hostname',
    ip_address: 'Shared IP address',
    serial_number: 'Shared serial number (masked)',
    mac_address: 'Shared MAC address (masked)'
  };

  function duplicateSection(kind, data) {
    var html = '<div class="fj-card"><h3>' + E.esc(DUPLICATE_LABELS[kind] || kind) +
      '</h3><p class="fj-state">' + E.esc(data.candidate_group_count) +
      ' candidate groups covering ' + E.esc(data.endpoints_in_candidates) +
      ' endpoints. ' + E.esc(data.endpoints_with_value) + ' of ' +
      E.esc(data.eligible_endpoints) + ' eligible endpoints have a recorded value; ' +
      E.esc(data.endpoints_unknown) + ' are unknown for this check.</p>';
    if (!data.groups.length) {
      return html + '<p class="fj-state">No duplicate candidates found among recorded values.</p></div>';
    }
    var rows = data.groups.map(function (g) {
      var names = g.endpoints.map(function (e) {
        return e.hostname + ' (' + e.status + ')';
      }).join(', ');
      return '<li>' + E.esc(g.display_value) + ': ' + E.esc(g.endpoint_count) +
        ' endpoints: ' + E.esc(names) +
        (g.endpoints_truncated ? ', and more not shown' : '') + '</li>';
    }).join('');
    var more = data.groups_truncated
      ? '<li>More candidate groups exist, not shown.</li>' : '';
    return html + '<ul class="fj-list">' + rows + more + '</ul></div>';
  }

  function renderFleet(data) {
    var host = $('fleetCompositionBody');
    if (!host) return;
    if (!data.endpoints_total) {
      host.innerHTML = '<p class="fj-state">No endpoints enrolled yet, so fleet ' +
        'composition is zero of zero endpoints: nothing measured yet, which is ' +
        'not the same as a uniform or healthy fleet.</p>';
      return;
    }
    var d = data.distributions || {};
    var dup = data.duplicates || {};
    host.innerHTML =
      '<p class="fj-copy">Distributions over ' + E.esc(data.endpoints_total) +
      ' endpoints. Unknown is counted separately and never folded into a known ' +
      'value. Duplicate matching covers ' + E.esc(data.duplicate_eligible_endpoints) +
      ' endpoints; ' + E.esc(data.duplicate_excluded_unenrolled) +
      ' unenrolled records are excluded because they are historical.</p>' +
      '<div class="fj-grid">' +
      distributionCard('Operating system', d.os_name || {}) +
      distributionCard('Architecture', d.arch || {}) +
      distributionCard('Agent version', d.agent_version || {}) +
      distributionCard('Endpoint status', d.status || {}) +
      '</div><h3>Duplicate endpoint candidates</h3>' +
      '<p class="fj-copy">' + E.esc(data.enforcement.note) + '</p>' +
      '<div class="fj-grid">' +
      duplicateSection('hostname', dup.hostname || {}) +
      duplicateSection('ip_address', dup.ip_address || {}) +
      duplicateSection('serial_number', dup.serial_number || {}) +
      duplicateSection('mac_address', dup.mac_address || {}) +
      '</div>';
  }

  function loadFleet() {
    var host = $('fleetCompositionBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="fj-state">' + E.esc(nonApiText('fleet composition')) + '</p>';
      return;
    }
    host.innerHTML = '<p class="fj-state">Loading fleet composition…</p>';
    E.getFleetComposition().then(renderFleet).catch(function (err) {
      host.innerHTML = errorHtml(err, 'fleet composition', 'fjFleetRetry');
      var btn = $('fjFleetRetry');
      if (btn) btn.addEventListener('click', loadFleet);
    });
  }

  /* ------------------------------------------------------ job summary */
  function rateText(rate) {
    if (!rate || rate.rate == null) {
      return 'unknown (0 of 0 reported outcomes)';
    }
    return pct(rate.rate) + ' (' + rate.numerator + ' of ' + rate.denominator + ')';
  }

  function oldestText(label, oldest) {
    if (!oldest) return label + ': none recorded.';
    return label + ': ' + oldest.type + ' on ' + (oldest.hostname || 'unknown endpoint') +
      ', waiting ' + durationText(oldest.age_seconds) +
      ' since ' + E.fmtDateTime(oldest.created_at) + '.';
  }

  function renderJobs(data) {
    var host = $('agentJobSummaryBody');
    if (!host) return;
    if (!data.jobs_total) {
      host.innerHTML = '<p class="fj-state">No agent jobs recorded yet, so outcomes ' +
        'are zero of zero jobs: nothing measured yet, which is not a success rate.</p>';
      return;
    }
    var s = data.by_status || {};
    var typeRows = (data.by_type || []).map(function (t) {
      var bs = t.by_status || {};
      return '<tr><td>' + E.esc(t.type) + '</td><td>' + E.esc(t.total) + '</td>' +
        '<td>' + E.esc(bs.pending || 0) + '</td><td>' + E.esc(bs.delivered || 0) + '</td>' +
        '<td>' + E.esc(bs.succeeded || 0) + '</td><td>' + E.esc(bs.failed || 0) + '</td>' +
        '<td>' + E.esc(bs.rejected || 0) + '</td><td>' + E.esc(bs.expired || 0) + '</td>' +
        '<td>' + E.esc(rateText(t.success_rate)) + '</td></tr>';
    }).join('');
    var stuck = data.stuck || {};
    var stuckRows = (stuck.jobs || []).map(function (j) {
      return '<li>' + E.esc(j.type) + ' (' + E.esc(j.status) + ') on ' +
        E.esc(j.hostname || 'unknown endpoint') + ': ' +
        E.esc(durationText(j.overdue_seconds)) + ' past its recorded expiry.</li>';
    }).join('');
    var buckets = data.pending_age_buckets || {};
    host.innerHTML =
      '<p class="fj-copy">' + E.esc(data.jobs_total) + ' recorded jobs: ' +
      E.esc(s.pending || 0) + ' pending, ' + E.esc(s.delivered || 0) +
      ' delivered, ' + E.esc(s.succeeded || 0) + ' succeeded, ' +
      E.esc(s.failed || 0) + ' failed, ' + E.esc(s.rejected || 0) +
      ' rejected, ' + E.esc(s.expired || 0) + ' expired. Success rate ' +
      E.esc(rateText(data.success_rate)) + '; failure rate ' +
      E.esc(rateText(data.failure_rate)) + '. ' + E.esc(data.rate_denominator_note) +
      '</p><p class="fj-copy">Median recorded duration ' +
      E.esc(durationText(data.duration.median_seconds)) + ' over ' +
      E.esc(data.duration.recorded_count) + ' jobs with both stamps; ' +
      E.esc(data.duration.unknown_count) +
      ' terminal jobs have unknown duration. ' +
      E.esc(oldestText('Oldest pending', data.oldest_pending)) + ' ' +
      E.esc(oldestText('Oldest delivered', data.oldest_delivered)) +
      ' Pending age: ' + E.esc(buckets.under_1h || 0) + ' under 1h, ' +
      E.esc(buckets.from_1h_to_24h || 0) + ' from 1h to 24h, ' +
      E.esc(buckets.over_24h || 0) + ' over 24h (descriptive buckets, not policy).</p>' +
      '<div class="tablewrap"><table class="fj-table"><thead><tr>' +
      '<th scope="col">Job type</th><th scope="col">Total</th><th scope="col">Pending</th>' +
      '<th scope="col">Delivered</th><th scope="col">Succeeded</th><th scope="col">Failed</th>' +
      '<th scope="col">Rejected</th><th scope="col">Expired</th><th scope="col">Success rate</th>' +
      '</tr></thead><tbody>' + typeRows + '</tbody></table></div>' +
      '<h3>Stuck candidates</h3><p class="fj-copy">' + E.esc(stuck.definition) +
      ' ' + E.esc(stuck.count) + ' stuck (' + E.esc(stuck.pending_count) +
      ' pending, ' + E.esc(stuck.delivered_count) + ' delivered); ' +
      E.esc(stuck.expiry_unknown_count) +
      ' non-terminal jobs have no recorded expiry and are never called stuck.</p>' +
      (stuckRows ? '<ul class="fj-list">' + stuckRows + '</ul>' : '') +
      (stuck.jobs_truncated ? '<p class="fj-state">More stuck candidates exist, not shown.</p>' : '') +
      '<p class="fj-copy">' + E.esc(data.enforcement.note) + '</p>';
  }

  function loadJobs() {
    var host = $('agentJobSummaryBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="fj-state">' + E.esc(nonApiText('agent job outcomes')) + '</p>';
      return;
    }
    host.innerHTML = '<p class="fj-state">Loading agent job summary…</p>';
    E.getAgentJobSummary().then(renderJobs).catch(function (err) {
      host.innerHTML = errorHtml(err, 'agent job outcomes', 'fjJobsRetry');
      var btn = $('fjJobsRetry');
      if (btn) btn.addEventListener('click', loadJobs);
    });
  }

  function loadAll() {
    loadFleet();
    loadJobs();
  }

  injectStyles();
  E.whenReady(function (state) {
    mode = state || 'demo';
    loadAll();
  });

  window.NULLFleetJobs = { refresh: loadAll };
})();
