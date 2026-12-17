/* NULL ITSM: inventory alert aging queue (Dec 17 audit candidate 2).
   Unresolved persisted alerts oldest first with age buckets. Nothing is acknowledged, resolved, notified, or escalated. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('iaa-styles')) return;
    var style = document.createElement('style');
    style.id = 'iaa-styles';
    style.textContent =
      '.iaa-panel{margin:0 0 14px}.iaa-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.iaa-state{margin:0;color:var(--dim)}' +
      '.iaa-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no inventory alert aging queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the inventory alert aging queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the inventory alert aging queue. This demo view stores none.';
    return 'Loading inventory alert aging queue\u2026';
  }
  function render(data) {
    var host = $('inventoryAlertAgingBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.alerts_total) {
      host.innerHTML = '<p class="iaa-state">No inventory alerts recorded yet, so there is no aging queue. That is an empty alert record, not proof nothing is wrong.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.title) + '</b> (' + T.esc(i.severity) + ', ' +
        T.esc(i.state) + (i.hostname ? ', ' + T.esc(i.hostname) : '') + '): first recorded ' +
        T.esc(i.age_days) + ' days ago, notification ' + T.esc(i.notification_status) + '.</li>';
    }).join('');
    var f = s.firing_age_buckets || {};
    host.innerHTML =
      '<p class="iaa-copy">' + T.esc(s.unresolved_total) + ' of ' + T.esc(s.alerts_total) +
      ' recorded inventory alerts are unresolved. Firing by age: ' +
      T.esc(f.under_1_day || 0) + ' under 1 day, ' + T.esc(f['1_to_7_days'] || 0) +
      ' at 1 to 7 days, ' + T.esc(f['7_to_30_days'] || 0) + ' at 7 to 30 days, ' +
      T.esc(f['30_plus_days'] || 0) + ' at 30 plus days.</p>' +
      (rows ? '<ul class="iaa-list">' + rows + '</ul>'
        : '<p class="iaa-state">No unresolved inventory alerts in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="iaa-state">More unresolved alerts exist, not shown.</p>' : '') +
      '<p class="iaa-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('inventoryAlertAgingBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="iaa-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="iaa-state">Loading inventory alert aging queue\u2026</p>';
    T.req('/api/v1/inventory-alerts/aging-queue?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the inventory alert aging queue. Viewing needs endpoints:read. Server said: ' + T.errMessage(err)
        : 'Could not load the inventory alert aging queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="iaa-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="iaaRetry">Retry</button></p>';
      var btn = $('iaaRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLInventoryAlertAging = { refresh: load };
})();
