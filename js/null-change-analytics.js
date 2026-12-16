/* NULL ITSM: change outcome analytics and approval queue (night
   candidate 11). Descriptive recorded statuses; the pending list
   is an approval queue, not a CAB workbench, and nothing here
   auto-approves or executes. Demo shows no sample numbers. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('null-change-analytics-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-change-analytics-styles';
    style.textContent =
      '.coa-panel{margin:0 0 14px}.coa-panel h2{margin:0 0 6px}' +
      '.coa-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.coa-state{margin:0;color:var(--dim)}' +
      '.coa-table{width:100%;border-collapse:collapse}' +
      '.coa-table th,.coa-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.coa-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no change outcomes are stored here, and no sample numbers are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so change outcomes cannot be loaded. This does not mean there are none.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load change outcomes. This demo view stores none.';
    return 'Loading change outcomes…';
  }
  function pct(rate) {
    if (!rate || rate.rate == null) return 'unknown (' + (rate ? rate.numerator : 0) + ' of ' + (rate ? rate.denominator : 0) + ')';
    return (Math.round(rate.rate * 1000) / 10) + '% (' + rate.numerator + ' of ' + rate.denominator + ')';
  }
  function ageText(seconds) {
    if (seconds == null) return 'unknown age';
    if (seconds < 3600) return Math.round(seconds / 60) + 'm waiting';
    if (seconds < 86400) return (Math.round(seconds / 360) / 10) + 'h waiting';
    return (Math.round(seconds / 8640) / 10) + 'd waiting';
  }
  function breakdownRows(title, rows) {
    if (!rows || !rows.length) return '';
    var body = rows.map(function (r) {
      var s = r.by_status || {};
      return '<tr><td>' + T.esc(r.value) + '</td><td>' + T.esc(r.total) + '</td><td>' +
        T.esc(s.implemented || 0) + '</td><td>' + T.esc(s.failed || 0) + '</td><td>' +
        T.esc(s.rolled_back || 0) + '</td><td>' + T.esc(s.closed || 0) + '</td><td>' +
        T.esc(s.cancelled || 0) + '</td><td>' + T.esc(pct(r.implemented_share)) + '</td></tr>';
    }).join('');
    return '<h3>' + T.esc(title) + '</h3><div class="tablewrap"><table class="coa-table"><thead><tr>' +
      '<th scope="col">Value</th><th scope="col">Total</th><th scope="col">Implemented</th>' +
      '<th scope="col">Failed</th><th scope="col">Rolled back</th><th scope="col">Closed</th>' +
      '<th scope="col">Cancelled</th><th scope="col">Implemented share</th></tr></thead><tbody>' +
      body + '</tbody></table></div>';
  }
  function render(data) {
    var host = $('changeAnalyticsBody');
    if (!host) return;
    if (!data.changes_total) {
      host.innerHTML = '<p class="coa-state">No changes recorded yet, so outcomes are zero of zero changes: nothing measured yet, which is not a success rate. The approval queue is empty because nothing is recorded as pending approval.</p>';
      return;
    }
    var s = data.by_status || {};
    var a = data.approvals || {};
    var q = data.approval_queue || {};
    var queueRows = (q.items || []).map(function (i) {
      return '<li>' + T.esc(i.number) + ' ' + T.esc(i.title) + ' (' + T.esc(i.type) +
        ', risk ' + T.esc(i.risk) + ', priority ' + T.esc(i.priority) + '): ' +
        T.esc(ageText(i.age_seconds)) + ', ' + T.esc(i.approved_in_round) + ' of ' +
        T.esc(i.approval_quorum) + ' approvals recorded, ' +
        T.esc(i.pending_approver_count) + ' pending' +
        (i.pending_approvers && i.pending_approvers.length
          ? ' (' + T.esc(i.pending_approvers.join(', ')) + ')' : '') + '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="coa-copy">' + T.esc(data.changes_total) + ' recorded changes: ' +
      T.esc(s.draft || 0) + ' draft, ' + T.esc(s.pending_approval || 0) +
      ' pending approval, ' + T.esc(s.approved || 0) + ' approved, ' +
      T.esc(s.scheduled || 0) + ' scheduled, ' + T.esc(s.implementing || 0) +
      ' implementing, ' + T.esc(s.implemented || 0) + ' implemented, ' +
      T.esc(s.failed || 0) + ' failed, ' + T.esc(s.rolled_back || 0) +
      ' rolled back, ' + T.esc(s.closed || 0) + ' closed, ' +
      T.esc(s.cancelled || 0) + ' cancelled. Implemented share ' +
      T.esc(pct(data.implemented_share)) + '. ' + T.esc(data.rate_denominator_note) + '</p>' +
      '<p class="coa-copy">Approval decisions recorded: ' +
      T.esc((a.by_status || {}).approved || 0) + ' approved, ' +
      T.esc((a.by_status || {}).rejected || 0) + ' rejected, ' +
      T.esc((a.by_status || {}).pending || 0) + ' pending, ' +
      T.esc((a.by_status || {}).superseded || 0) + ' superseded, of ' +
      T.esc(a.total || 0) + ' approval rows. Median recorded decision time ' +
      T.esc(a.median_decision_seconds == null ? 'unknown' : Math.round(a.median_decision_seconds / 60) + 'm') +
      ' over ' + T.esc(a.decision_time_recorded_count || 0) + ' decisions; ' +
      T.esc(a.decision_time_unknown_count || 0) + ' have unknown decision time.</p>' +
      breakdownRows('By type', data.by_type) +
      breakdownRows('By risk', data.by_risk) +
      breakdownRows('By priority', data.by_priority) +
      '<h3>Approval queue</h3><p class="coa-copy">' + T.esc(q.note || '') + ' ' +
      T.esc(q.total || 0) + ' changes pending approval' +
      (q.unknown_submitted_at_count ? ', ' + T.esc(q.unknown_submitted_at_count) + ' with unknown submission time' : '') +
      '.</p>' +
      (queueRows ? '<ul class="coa-list">' + queueRows + '</ul>'
        : '<p class="coa-state">Nothing is recorded as pending approval.</p>') +
      (q.truncated ? '<p class="coa-state">More pending changes exist, not shown.</p>' : '') +
      '<p class="coa-copy">' + T.esc((data.enforcement || {}).note || '') + '</p>';
  }
  function load() {
    var host = $('changeAnalyticsBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="coa-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="coa-state">Loading change outcomes…</p>';
    T.req('/api/v1/changes/outcome-analytics').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var msg = status === 403
        ? 'You do not have permission to view change outcomes. Viewing needs changes:read. Server said: ' + T.errMessage(err)
        : 'Could not load change outcomes. Server said: ' + T.errMessage(err) + ' This does not mean there are none.';
      host.innerHTML = '<p class="coa-state" role="alert">' + T.esc(msg) +
        ' <button type="button" class="btn-ghost" id="coaRetry">Retry</button></p>';
      var btn = $('coaRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLChangeAnalytics = { refresh: load };
})();
