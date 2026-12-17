/* NULL ITSM: app deployment item failure aging queue (Dec 17 audit candidate 14).
   Deployment items by outcome and age, failed and long-pending oldest first. Nothing is retried here. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('aifa-styles')) return;
    var style = document.createElement('style');
    style.id = 'aifa-styles';
    style.textContent =
      '.aifa-panel{margin:0 0 14px}.aifa-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.aifa-state{margin:0;color:var(--dim)}' +
      '.aifa-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no app deployment item failure aging queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the app deployment item failure aging queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the app deployment item failure aging queue. This demo view stores none.';
    return 'Loading app deployment item failure aging queue\u2026';
  }
  function render(data) {
    var host = $('appItemFailureAgingBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.items_total) {
      host.innerHTML = '<p class="aifa-state">No app deployment items recorded yet, so there is no item record to summarize.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li>' + '<b>' + T.esc(i.package_name) + ' on ' + T.esc(i.hostname) + '</b>: ' +
        T.esc(i.status) + ' (' + T.esc(i.queue_state.replace('_', ' ')) + '), ' +
        T.esc(i.age_days) + ' days, deployment ' + T.esc(i.deployment_name) + '</li>';
    }).join('');
    host.innerHTML =
      '<p class="aifa-copy">' + T.esc(s.items_total) + ' recorded deployment items: ' +
      T.esc(s.failed_total) + ' failed or timed out, ' +
      T.esc(s.long_pending_total) + ' long pending, ' +
      T.esc(s.succeeded_total) + ' succeeded. Nothing is retried, installed, or uninstalled here.' + '</p>' +
      (rows ? '<ul class="aifa-list">' + rows + '</ul>'
        : '<p class="aifa-state">No failed or long-pending deployment items in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="aifa-state">More items exist, not shown.</p>' : '') +
      '<p class="aifa-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('appItemFailureAgingBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="aifa-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="aifa-state">Loading app deployment item failure aging queue\u2026</p>';
    T.req('/api/v1/apps/deployment-item-failure-aging?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the app deployment item failure aging queue. Viewing needs patching:read. Server said: ' + T.errMessage(err)
        : 'Could not load the app deployment item failure aging queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="aifa-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="aifaRetry">Retry</button></p>';
      var btn = $('aifaRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLAppItemFailureAging = { refresh: load };
})();
