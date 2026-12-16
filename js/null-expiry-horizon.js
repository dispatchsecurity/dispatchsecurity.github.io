/* NULL ITSM: warranty and certificate expiry horizon (night
   candidate 14). Buckets by recorded date, missing dates unknown,
   creates no requests. Not an assets UI. Demo shows no samples. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('null-expiry-horizon-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-expiry-horizon-styles';
    style.textContent =
      '.exp-panel{margin:0 0 14px}.exp-panel h2{margin:0 0 6px}' +
      '.exp-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.exp-state{margin:0;color:var(--dim)}' +
      '.exp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px}' +
      '.exp-card{border:1px solid var(--border,rgba(0,0,0,.12));border-radius:10px;padding:10px 12px}' +
      '.exp-card h3{margin:0 0 6px;font-size:13px}' +
      '.exp-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no expiry horizon is stored here, and no sample numbers are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the expiry horizon cannot be loaded. This does not mean nothing expires.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the expiry horizon. This demo view stores none.';
    return 'Loading expiry horizon…';
  }
  var BUCKET_LABELS = {
    expired: 'Expired', within_30_days: 'Within 30 days',
    days_31_to_60: '31 to 60 days', days_61_to_90: '61 to 90 days',
    beyond_90_days: 'Beyond 90 days', unknown_date: 'Unknown date'
  };
  function section(title, data, labelOf) {
    var b = data.buckets || {};
    var bucketText = Object.keys(BUCKET_LABELS).map(function (key) {
      return BUCKET_LABELS[key] + ': ' + (b[key] || 0);
    }).join(', ');
    var rows = (data.items || []).map(function (i) {
      return '<li>' + T.esc(labelOf(i)) + ': ' + T.esc(BUCKET_LABELS[i.bucket] || i.bucket) +
        (i.expires_at ? ', expires ' + T.esc(T.fmtDateTime(i.expires_at)) : ', no recorded expiry date') +
        ', recorded status ' + T.esc(i.recorded_status) +
        (i.status_date_disagreement ? ' (status and date disagree)' : '') + '.</li>';
    }).join('');
    return '<div class="exp-card"><h3>' + T.esc(title) + '</h3>' +
      '<p class="exp-state">' + T.esc(data.total) + ' recorded: ' + T.esc(bucketText) +
      '. ' + T.esc(data.unknown_date_count) + ' unknown dates are never counted as safe; ' +
      T.esc(data.status_date_disagreements) + ' status and date disagreements.</p>' +
      (rows ? '<ul class="exp-list">' + rows + '</ul>'
        : '<p class="exp-state">None recorded.</p>') +
      (data.items_truncated ? '<p class="exp-state">More items exist, not shown.</p>' : '') +
      '</div>';
  }
  function render(data) {
    var host = $('expiryHorizonBody');
    if (!host) return;
    host.innerHTML =
      '<p class="exp-copy">' + T.esc(data.bucket_note) + '</p><div class="exp-grid">' +
      section('Warranties', data.warranties || {}, function (i) {
        return (i.asset_tag || 'unknown asset') + (i.asset_name ? ' ' + i.asset_name : '');
      }) +
      section('Certificates', data.certificates || {}, function (i) {
        return i.hostname + (i.issuer ? ' (' + i.issuer + ')' : '');
      }) +
      '</div><p class="exp-copy">' + T.esc((data.enforcement || {}).note || '') + '</p>';
  }
  function load() {
    var host = $('expiryHorizonBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="exp-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="exp-state">Loading expiry horizon…</p>';
    T.req('/api/v1/assets/expiry-horizon').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var msg = status === 403
        ? 'You do not have permission to view the expiry horizon. Viewing needs vendors:read and network:read. Server said: ' + T.errMessage(err)
        : 'Could not load the expiry horizon. Server said: ' + T.errMessage(err) + ' This does not mean nothing expires.';
      host.innerHTML = '<p class="exp-state" role="alert">' + T.esc(msg) +
        ' <button type="button" class="btn-ghost" id="expRetry">Retry</button></p>';
      var btn = $('expRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLExpiryHorizon = { refresh: load };
})();
