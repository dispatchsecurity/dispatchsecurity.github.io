/* NULL ITSM: change pending approval aging queue (Dec 17 audit candidate 13).
   Changes awaiting approval oldest first. Not a CAB workbench; nothing is approved here. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('cpa-styles')) return;
    var style = document.createElement('style');
    style.id = 'cpa-styles';
    style.textContent =
      '.cpa-panel{margin:0 0 14px}.cpa-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.cpa-state{margin:0;color:var(--dim)}' +
      '.cpa-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no change pending approval aging queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the change pending approval aging queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the change pending approval aging queue. This demo view stores none.';
    return 'Loading change pending approval aging queue\u2026';
  }
  function render(data) {
    var host = $('changePendingApprovalBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.changes_total) {
      host.innerHTML = '<p class="cpa-state">No changes recorded yet, so there is no approval queue to summarize.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li>' + '<b>' + T.esc(i.number) + ' ' + T.esc(i.title) + '</b>: ' +
        T.esc(i.type) + ', waiting ' + T.esc(i.age_days) + ' days, ' +
        T.esc(i.pending_approver_assignments) + ' pending approver assignments' + '</li>';
    }).join('');
    host.innerHTML =
      '<p class="cpa-copy">' + T.esc(s.pending_approval_total) + ' of ' + T.esc(s.changes_total) +
      ' changes are awaiting approval, with ' +
      T.esc(s.pending_approver_assignments_total) +
      ' pending approver assignments. This is not a CAB workbench and nothing is approved here.' + '</p>' +
      (rows ? '<ul class="cpa-list">' + rows + '</ul>'
        : '<p class="cpa-state">No changes awaiting approval in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="cpa-state">More items exist, not shown.</p>' : '') +
      '<p class="cpa-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('changePendingApprovalBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="cpa-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="cpa-state">Loading change pending approval aging queue\u2026</p>';
    T.req('/api/v1/changes/pending-approval-aging?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the change pending approval aging queue. Viewing needs changes:read. Server said: ' + T.errMessage(err)
        : 'Could not load the change pending approval aging queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="cpa-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="cpaRetry">Retry</button></p>';
      var btn = $('cpaRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLChangePendingApproval = { refresh: load };
})();
