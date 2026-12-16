/* NULL ITSM: asset lifecycle and purchase order summary (Dec 16 audit candidate 5).
   Recorded asset states, assignment coverage, and purchase order aging. Missing dates and prices are unknown; this is not an assets UI and creates no requests or orders. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('als-styles')) return;
    var style = document.createElement('style');
    style.id = 'als-styles';
    style.textContent =
      '.als-panel{margin:0 0 14px}.als-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.als-state{margin:0;color:var(--dim)}' +
      '.als-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no asset lifecycle summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the asset lifecycle summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the asset lifecycle summary. This demo view stores none.';
    return 'Loading asset lifecycle summary\u2026';
  }
  function counts(obj) {
    return Object.keys(obj || {}).sort().map(function (k) {
      return T.esc(k) + ': ' + T.esc(obj[k]);
    }).join(', ') || 'none recorded';
  }
  function render(data) {
    var host = $('assetLifecycleBody');
    if (!host) return;
    if (!data.assets_total && !data.purchase_orders_total) {
      host.innerHTML = '<p class="als-state">No assets or purchase orders recorded yet.</p>';
      return;
    }
    var cov = data.assignment_coverage || {};
    var oldest = data.oldest_open_purchase_orders || {};
    var rows = (oldest.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.po_number) + '</b> (' + T.esc(i.status) + '): ' +
        (i.age_days === null ? 'age unknown' : T.esc(i.age_days) + ' days by ' + T.esc(i.age_basis)) + '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="als-copy">' + T.esc(data.assets_total) + ' assets by status (' +
      counts(data.assets_by_status) + ') and type (' + counts(data.assets_by_type) + '). ' +
      T.esc(cov.with_assigned_to || 0) + ' with an assignee recorded, ' +
      T.esc(cov.with_active_assignment || 0) + ' with an active assignment, ' +
      T.esc(cov.with_neither || 0) + ' with neither.</p>' +
      '<p class="als-copy">Purchase price recorded for ' + T.esc(data.purchase_price_recorded_count) +
      ' assets, unknown for ' + T.esc(data.purchase_price_missing_unknown_count) +
      (data.recorded_purchase_price_total_cents === null ? '.' :
        '; recorded total ' + T.esc(data.recorded_purchase_price_total_cents) + ' cents over recorded prices only.') +
      ' Purchase date unknown for ' + T.esc(data.purchase_date_missing_unknown) + ' assets.</p>' +
      '<p class="als-copy">' + T.esc(data.purchase_orders_total) + ' purchase orders by status (' +
      counts(data.purchase_orders_by_status) + '). Open order age: ' +
      counts(data.open_purchase_order_age_buckets) + '.</p>' +
      (rows ? '<h3>Oldest open purchase orders</h3><ul class="als-list">' + rows + '</ul>' : '') +
      (oldest.truncated ? '<p class="als-state">More open purchase orders exist, not shown.</p>' : '') +
      '<p class="als-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('assetLifecycleBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="als-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="als-state">Loading asset lifecycle summary\u2026</p>';
    T.req('/api/v1/assets/lifecycle-summary').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the asset lifecycle summary. Viewing needs assets:read plus vendors:read. Server said: ' + T.errMessage(err)
        : 'Could not load the asset lifecycle summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="als-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="alsRetry">Retry</button></p>';
      var btn = $('alsRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLAssetLifecycleSummary = { refresh: load };
})();
