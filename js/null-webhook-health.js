/* NULL ITSM: webhook delivery health summary (Dec 16 audit candidate 4).
   Recorded delivery attempts by status and HTTP class. Target URLs and secrets are never shown; nothing is resent. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('whh-styles')) return;
    var style = document.createElement('style');
    style.id = 'whh-styles';
    style.textContent =
      '.whh-panel{margin:0 0 14px}.whh-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.whh-state{margin:0;color:var(--dim)}' +
      '.whh-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no webhook delivery health summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the webhook delivery health summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the webhook delivery health summary. This demo view stores none.';
    return 'Loading webhook delivery health summary\u2026';
  }
  function render(data) {
    var host = $('webhookHealthBody');
    if (!host) return;
    var s = data.by_status || {};
    var hooks = data.webhooks || {};
    var none = data.no_recorded_delivery_in_window || {};
    if (!data.webhooks_total) {
      host.innerHTML = '<p class="whh-state">No webhooks recorded yet, so there are no deliveries to summarise.</p>';
      return;
    }
    var rows = (hooks.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.name) + '</b> (' + T.esc(i.event_type) + ', ' +
        (i.is_active ? 'active' : 'inactive') + '): ' + T.esc(i.attempts) +
        ' attempts, ' + T.esc(i.success) + ' succeeded, ' + T.esc(i.failed) +
        ' failed, ' + T.esc(i.pending) + ' pending.</li>';
    }).join('');
    var noneRows = (none.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.name) + '</b> (' + T.esc(i.event_type) +
        '): no recorded delivery in the window.</li>';
    }).join('');
    host.innerHTML =
      '<p class="whh-copy">Last ' + T.esc(data.window_days) + ' days: ' +
      T.esc(data.deliveries_total) + ' recorded delivery attempts across ' +
      T.esc(data.webhooks_total) + ' webhooks: ' + T.esc(s.success || 0) +
      ' succeeded, ' + T.esc(s.failed || 0) + ' failed, ' + T.esc(s.pending || 0) +
      ' pending' + (data.oldest_pending_at ? ', oldest pending since ' + T.esc(data.oldest_pending_at) : '') + '.</p>' +
      '<h3>Per webhook</h3>' +
      (rows ? '<ul class="whh-list">' + rows + '</ul>' : '<p class="whh-state">No delivery attempts recorded in the window.</p>') +
      (hooks.truncated ? '<p class="whh-state">More webhooks with deliveries exist, not shown.</p>' : '') +
      (noneRows ? '<h3>No recorded delivery in window</h3><ul class="whh-list">' + noneRows + '</ul>' : '') +
      (none.truncated ? '<p class="whh-state">More webhooks without deliveries exist, not shown.</p>' : '') +
      '<p class="whh-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('webhookHealthBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="whh-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="whh-state">Loading webhook delivery health summary\u2026</p>';
    T.req('/api/v1/webhooks/delivery-health').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the webhook delivery health summary. Viewing needs webhooks:read. Server said: ' + T.errMessage(err)
        : 'Could not load the webhook delivery health summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="whh-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="whhRetry">Retry</button></p>';
      var btn = $('whhRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLWebhookHealth = { refresh: load };
})();
