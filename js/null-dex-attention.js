/* NULL ITSM: DEX attention endpoint list (Dec 16 audit candidate 13).
   Endpoints whose latest recorded sample crosses the existing descriptive thresholds, stale labelled, unknown never healthy. No experience score, no automated remediation. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('dexa-styles')) return;
    var style = document.createElement('style');
    style.id = 'dexa-styles';
    style.textContent =
      '.dexa-panel{margin:0 0 14px}.dexa-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.dexa-state{margin:0;color:var(--dim)}' +
      '.dexa-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no DEX attention data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the DEX attention list cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the DEX attention list. This demo view stores none.';
    return 'Loading DEX attention list\u2026';
  }
  function ageText(seconds) {
    var s = Math.abs(Number(seconds) || 0);
    if (s < 3600) return Math.round(s / 60) + ' minutes';
    if (s < 86400) return (Math.round(s / 360) / 10) + ' hours';
    return (Math.round(s / 8640) / 10) + ' days';
  }
  function signalText(item) {
    var parts = [];
    (item.attention || []).forEach(function (signal) {
      if (signal === 'cpu') parts.push('CPU ' + item.cpu_percent + '%');
      else if (signal === 'memory') parts.push('memory ' + item.memory_percent + '%');
      else if (signal === 'disk') parts.push('disk ' + item.disk_percent + '%');
      else if (signal === 'battery_low') parts.push('battery ' + item.battery_percent + '% discharging');
      else parts.push(signal);
    });
    return parts.join(', ');
  }
  function render(data) {
    var host = $('dexAttentionBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.endpoints_total) {
      host.innerHTML = '<p class="dexa-state">No endpoints recorded yet, so there is no DEX sample data. That is an empty fleet record, not a healthy fleet.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      var state = i.state === 'stale' ? 'stale sample, not a current reading'
        : i.state === 'future_dated' ? 'future-dated sample, timing unknown'
        : 'fresh sample';
      return '<li><b>' + T.esc(i.hostname) + '</b> (' + T.esc(i.endpoint_status) +
        (i.os_name ? ', ' + T.esc(i.os_name) : '') + '): ' + T.esc(signalText(i)) +
        '. Sample age ' + T.esc(ageText(i.age_seconds)) + ' (' + T.esc(state) + ').</li>';
    }).join('');
    host.innerHTML =
      '<p class="dexa-copy">' + T.esc(s.endpoints_with_sample) + ' of ' +
      T.esc(s.endpoints_total) + ' endpoints have a recorded sample: ' +
      T.esc(s.endpoints_fresh) + ' fresh, ' + T.esc(s.endpoints_stale) +
      ' stale, ' + T.esc(s.endpoints_future_dated) + ' future-dated, ' +
      T.esc(s.endpoints_unknown_no_sample) + ' with no sample (unknown, never healthy). ' +
      T.esc(s.attention_total) + ' latest samples cross a descriptive threshold (' +
      T.esc(s.attention_fresh) + ' fresh of ' + T.esc(s.endpoints_fresh) +
      ' fresh samples, ' + T.esc(s.attention_stale) + ' stale, ' +
      T.esc(s.attention_future_dated) + ' future-dated).</p>' +
      (rows ? '<ul class="dexa-list">' + rows + '</ul>'
        : '<p class="dexa-state">No latest recorded sample crosses a descriptive threshold. Endpoints with no sample stay unknown, not healthy.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="dexa-state">More attention endpoints exist, not shown.</p>' : '') +
      '<p class="dexa-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('dexAttentionBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="dexa-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="dexa-state">Loading DEX attention list\u2026</p>';
    T.req('/api/v1/endpoints/utilization-attention?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the DEX attention list. Viewing needs endpoints:read. Server said: ' + T.errMessage(err)
        : 'Could not load the DEX attention list. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="dexa-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="dexaRetry">Retry</button></p>';
      var btn = $('dexaRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLDexAttention = { refresh: load };
})();
