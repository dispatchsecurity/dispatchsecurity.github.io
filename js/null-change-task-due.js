/* NULL ITSM: change implementation task due queue (Dec 18 Service audit).
   Open change tasks across all changes by due state, overdue first.
   Descriptive only: nothing is completed or reassigned here, and no
   due-soon window is invented. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('ctd-styles')) return;
    var style = document.createElement('style');
    style.id = 'ctd-styles';
    style.textContent =
      '.ctd-panel{margin:0 0 14px}.ctd-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.ctd-state{margin:0;color:var(--dim)}' +
      '.ctd-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no change task due queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the change task due queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the change task due queue. This demo view stores none.';
    return 'Loading change task due queue\u2026';
  }
  function dueText(i) {
    if (i.due_state === 'overdue') return 'overdue by ' + i.days_overdue + ' days';
    if (i.due_state === 'upcoming') return 'due in ' + i.days_until_due + ' days';
    return 'no due date recorded, open ' + i.age_days + ' days';
  }
  function render(data) {
    var host = $('changeTaskDueBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.tasks_total) {
      host.innerHTML = '<p class="ctd-state">No change tasks recorded yet, so there is no task due queue to summarize.</p>';
      return;
    }
    var byState = s.open_by_due_state || {};
    var rows = (data.items || []).map(function (i) {
      return '<li>' + '<b>' + T.esc(i.change_number) + ': ' + T.esc(i.task_title) + '</b>: ' +
        T.esc(i.task_status) + ', ' + T.esc(dueText(i)) +
        (i.assignee_recorded ? ', assignee recorded' : ', unassigned') + '</li>';
    }).join('');
    host.innerHTML =
      '<p class="ctd-copy">' + T.esc(s.open_total) + ' open change tasks across ' +
      T.esc(s.changes_with_open_tasks) + ' changes: ' +
      T.esc(byState.overdue || 0) + ' overdue, ' +
      T.esc(byState.upcoming || 0) + ' upcoming, ' +
      T.esc(byState.no_due_date || 0) + ' with no due date recorded, ' +
      T.esc(s.open_unassigned) + ' unassigned. Done and skipped tasks are counted apart (' +
      T.esc(s.done_total) + ' done, ' + T.esc(s.skipped_total) +
      ' skipped). Nothing is completed or reassigned here.</p>' +
      (rows ? '<ul class="ctd-list">' + rows + '</ul>'
        : '<p class="ctd-state">No open change tasks in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="ctd-state">More items exist, not shown.</p>' : '') +
      '<p class="ctd-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('changeTaskDueBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="ctd-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="ctd-state">Loading change task due queue\u2026</p>';
    T.req('/api/v1/changes/task-due-queue?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the change task due queue. Viewing needs changes:read. Server said: ' + T.errMessage(err)
        : 'Could not load the change task due queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="ctd-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="ctdRetry">Retry</button></p>';
      var btn = $('ctdRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLChangeTaskDue = { refresh: load };
})();
