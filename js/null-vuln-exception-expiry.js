/* NULL ITSM: vulnerability exception expiry queue (Dec 18 Endpoint slice).
   Live exceptions in urgency order: lapsed approved (no longer suppressing,
   sweep pending), lapsed pending (unapprovable), suppressing by soonest
   expiry, pending oldest first. Warning only: nothing is decided or swept
   here. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('vee-styles')) return;
    var style = document.createElement('style');
    style.id = 'vee-styles';
    style.textContent =
      '.vee-panel{margin:0 0 14px}.vee-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.vee-state{margin:0;color:var(--dim)}' +
      '.vee-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no exception expiry queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the exception expiry queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the exception expiry queue. This demo view stores none.';
    return 'Loading exception expiry queue\u2026';
  }
  var STATE_TEXT = {
    lapsed_awaiting_sweep: 'approved but past expiry: no longer suppressing, sweep pending',
    pending_lapsed_unapprovable: 'requested but past its proposed expiry: cannot be approved, blocks a fresh request until denied',
    suppressing: 'approved and suppressing',
    pending_decision: 'awaiting decision'
  };
  function render(data) {
    var host = $('vulnExceptionExpiryBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.live_total && !s.terminal_total) {
      host.innerHTML = '<p class="vee-state">No vulnerability exceptions recorded yet. That is an empty exception record, not proof findings are remediated.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      var timing = i.days_to_expiry > 0
        ? 'expires in ' + T.esc(i.days_to_expiry) + ' days'
        : 'expired ' + T.esc(Math.abs(i.days_to_expiry)) + ' days ago';
      return '<li><b>' + T.esc(i.finding_cve_id || 'CVE not recorded') + '</b> (' +
        T.esc(i.finding_severity || 'severity not recorded') + ', finding ' +
        T.esc(i.finding_status || 'status not recorded') + '): ' +
        T.esc(STATE_TEXT[i.state] || i.state) + ', requested ' +
        T.esc(i.age_days) + ' days ago, ' + timing + '.</li>';
    }).join('');
    var buckets = s.approved_expiry_buckets || {};
    host.innerHTML =
      '<p class="vee-copy">' + T.esc(s.live_total) + ' live exceptions: ' +
      T.esc(s.approved_lapsed_awaiting_sweep) + ' approved but lapsed, ' +
      T.esc(s.pending_lapsed_unapprovable) + ' requested but lapsed, ' +
      T.esc(s.approved_suppressing) + ' suppressing (' +
      T.esc(buckets.within_7_days || 0) + ' expire within 7 days, ' +
      T.esc(buckets['8_to_30_days'] || 0) + ' in 8 to 30 days), ' +
      T.esc(s.pending_decision) + ' awaiting decision. ' +
      T.esc(s.terminal_total) + ' denied, revoked, or expired counted apart.</p>' +
      (rows ? '<ul class="vee-list">' + rows + '</ul>'
        : '<p class="vee-state">No live exceptions. Terminal exceptions are counted above; that is not proof findings are remediated.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="vee-state">More items exist, not shown.</p>' : '') +
      '<p class="vee-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('vulnExceptionExpiryBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="vee-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="vee-state">Loading exception expiry queue\u2026</p>';
    T.req('/api/v1/vuln-exceptions/expiry-queue?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the exception expiry queue. Viewing needs vulnerabilities:read. Server said: ' + T.errMessage(err)
        : 'Could not load the exception expiry queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="vee-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="veeRetry">Retry</button></p>';
      var btn = $('veeRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLVulnExceptionExpiry = { refresh: load };
})();
