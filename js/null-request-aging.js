/* NULL ITSM: request aging and pending approval queue (Dec 17 audit candidate 7).
   Open service requests oldest first. Nothing is approved, assigned, or notified. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('rqa-styles')) return;
    var style = document.createElement('style');
    style.id = 'rqa-styles';
    style.textContent =
      '.rqa-panel{margin:0 0 14px}.rqa-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.rqa-state{margin:0;color:var(--dim)}' +
      '.rqa-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no request aging queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the request aging queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the request aging queue. This demo view stores none.';
    return 'Loading request aging queue\u2026';
  }
  function render(data) {
    var host = $('requestAgingBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.requests_total) {
      host.innerHTML = '<p class="rqa-state">No service requests recorded yet, so there is no queue.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.number) + ' ' + T.esc(i.title) + '</b>: ' +
        T.esc(i.status) + ', ' + T.esc(i.priority) + ' priority, ' +
        T.esc(i.age_days) + ' days old, ' +
        (i.assignee_recorded ? 'assignee recorded' : 'no assignee recorded') + '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="rqa-copy">' + T.esc(s.requests_open) + ' open and ' +
      T.esc(s.requests_closed) + ' closed requests. Open: ' +
      T.esc(s.open_pending_approval) + ' pending approval, ' +
      T.esc(s.open_unassigned) + ' with no assignee recorded.</p>' +
      (rows ? '<ul class="rqa-list">' + rows + '</ul>'
        : '<p class="rqa-state">No open service requests in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="rqa-state">More items exist, not shown.</p>' : '') +
      '<p class="rqa-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('requestAgingBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="rqa-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="rqa-state">Loading request aging queue\u2026</p>';
    T.req('/api/v1/requests/aging-queue?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the request aging queue. Viewing needs requests:read. Server said: ' + T.errMessage(err)
        : 'Could not load the request aging queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="rqa-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="rqaRetry">Retry</button></p>';
      var btn = $('rqaRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLRequestAging = { refresh: load };
})();
