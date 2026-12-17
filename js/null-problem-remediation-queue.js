/* NULL ITSM: problem remediation queue (Dec 17 audit candidate 4).
   Open remediation items across all problems by due state, overdue first. Nothing is completed, reassigned, or notified. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('prq-styles')) return;
    var style = document.createElement('style');
    style.id = 'prq-styles';
    style.textContent =
      '.prq-panel{margin:0 0 14px}.prq-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.prq-state{margin:0;color:var(--dim)}' +
      '.prq-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no problem remediation queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the problem remediation queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the problem remediation queue. This demo view stores none.';
    return 'Loading problem remediation queue\u2026';
  }
  function render(data) {
    var host = $('problemRemediationQueueBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.items_total) {
      host.innerHTML = '<p class="prq-state">No remediation plan items recorded yet, so there is no queue. That is an empty plan record, not proof root causes are fixed.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      var due = i.due_state === 'overdue' ? T.esc(i.days_overdue) + ' days overdue'
        : i.due_state === 'due_today' ? 'due today (UTC)'
        : i.due_state === 'upcoming' ? 'due ' + T.esc(i.due_date)
        : 'no due date recorded';
      return '<li><b>' + T.esc(i.title) + '</b> (' + T.esc(i.problem_number) + ' ' +
        T.esc(i.problem_title) + '): ' + due + ', ' +
        (i.owner_recorded ? 'owner recorded' : 'no owner recorded') + '.</li>';
    }).join('');
    var d = s.open_by_due_state || {};
    host.innerHTML =
      '<p class="prq-copy">' + T.esc(s.items_open) + ' open and ' + T.esc(s.items_done) +
      ' done remediation items. Open by due state: ' + T.esc(d.overdue || 0) +
      ' overdue, ' + T.esc(d.due_today || 0) + ' due today, ' + T.esc(d.upcoming || 0) +
      ' upcoming, ' + T.esc(d.no_due_date || 0) + ' with no due date; ' +
      T.esc(s.open_no_owner_recorded) + ' open items have no owner recorded.</p>' +
      (rows ? '<ul class="prq-list">' + rows + '</ul>'
        : '<p class="prq-state">No open remediation items in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="prq-state">More open items exist, not shown.</p>' : '') +
      '<p class="prq-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('problemRemediationQueueBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="prq-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="prq-state">Loading problem remediation queue\u2026</p>';
    T.req('/api/v1/problems/remediation-queue?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the problem remediation queue. Viewing needs problems:read. Server said: ' + T.errMessage(err)
        : 'Could not load the problem remediation queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="prq-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="prqRetry">Retry</button></p>';
      var btn = $('prqRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLProblemRemediationQueue = { refresh: load };
})();
