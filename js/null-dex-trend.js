/* NULL ITSM: DEX utilization trend (night candidate 12). Daily
   buckets with coverage and attention denominators; gap days are
   unknown, never zero. No experience score. Demo shows no sample
   numbers. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('null-dex-trend-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-dex-trend-styles';
    style.textContent =
      '.dex-panel{margin:0 0 14px}.dex-panel h2{margin:0 0 6px}' +
      '.dex-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.dex-state{margin:0;color:var(--dim)}' +
      '.dex-table{width:100%;border-collapse:collapse}' +
      '.dex-table th,.dex-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.dex-bar{height:8px;background:rgba(151,186,156,.25);border-radius:4px;min-width:60px}' +
      '.dex-bar span{display:block;height:8px;background:#97ba9c;border-radius:4px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no utilization trend is stored here, and no sample numbers are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the utilization trend cannot be loaded. This does not mean there is none.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the utilization trend. This demo view stores none.';
    return 'Loading utilization trend…';
  }
  function pctShare(share) {
    if (share == null) return 'unknown';
    return (Math.round(share * 1000) / 10) + '%';
  }
  function meanText(value, count) {
    if (value == null) return 'unknown (0 samples)';
    return value + '% mean over ' + count + ' samples';
  }
  function render(data) {
    var host = $('dexTrendBody');
    if (!host) return;
    var rows = (data.buckets || []).map(function (b) {
      var share = b.attention_share || {};
      var barWidth = share.rate == null ? 0 : Math.round(share.rate * 100);
      return '<tr><td>' + T.esc(b.date) + '</td><td>' +
        (b.state === 'gap_no_samples' ? 'Gap: no samples retained' : T.esc(b.samples) + ' samples') +
        '</td><td>' + T.esc(b.endpoints_with_samples) + ' of ' + T.esc(b.endpoints_total) +
        ' (' + T.esc(pctShare(b.coverage_share)) + ' coverage)</td><td>' +
        (share.rate == null
          ? 'unknown (0 of 0 endpoints with samples)'
          : T.esc(pctShare(share.rate)) + ' (' + T.esc(share.numerator) + ' of ' + T.esc(share.denominator) + ')') +
        '<div class="dex-bar" aria-hidden="true"><span style="width:' + barWidth + '%"></span></div></td><td>' +
        T.esc(meanText(b.cpu_percent_mean, b.cpu_samples)) + '</td><td>' +
        T.esc(meanText(b.memory_percent_mean, b.memory_samples)) + '</td><td>' +
        T.esc(meanText(b.disk_percent_mean, b.disk_samples)) + '</td><td>' +
        T.esc(meanText(b.battery.percent_mean, b.battery.samples_with_battery_percent)) +
        '; ' + T.esc(b.battery.low_discharging_samples) + ' low discharging, ' +
        T.esc(b.battery.no_battery_samples) + ' no battery, ' +
        T.esc(b.battery.battery_unknown_samples) + ' battery unknown</td></tr>';
    }).join('');
    host.innerHTML =
      '<p class="dex-copy">Last ' + T.esc(data.window.days) + ' days (UTC), ' +
      T.esc(data.window.start_date) + ' to ' + T.esc(data.window.end_date) +
      ', over ' + T.esc(data.endpoints_total) + ' endpoints. ' +
      T.esc(data.gap_days) + ' gap days with no retained samples; ' +
      T.esc(data.future_dated_samples_excluded) +
      ' future-dated samples excluded. ' + T.esc(data.note) + '</p>' +
      '<div class="tablewrap"><table class="dex-table"><thead><tr>' +
      '<th scope="col">Date</th><th scope="col">Samples</th><th scope="col">Coverage</th>' +
      '<th scope="col">Attention share</th><th scope="col">CPU</th><th scope="col">Memory</th>' +
      '<th scope="col">Disk</th><th scope="col">Battery</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' +
      '<p class="dex-copy">' + T.esc((data.enforcement || {}).note || '') + '</p>';
  }
  function load() {
    var host = $('dexTrendBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="dex-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="dex-state">Loading utilization trend…</p>';
    T.req('/api/v1/endpoints/utilization-trend?days=7').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var msg = status === 403
        ? 'You do not have permission to view the utilization trend. Viewing needs endpoints:read. Server said: ' + T.errMessage(err)
        : 'Could not load the utilization trend. Server said: ' + T.errMessage(err) + ' This does not mean there is none.';
      host.innerHTML = '<p class="dex-state" role="alert">' + T.esc(msg) +
        ' <button type="button" class="btn-ghost" id="dexRetry">Retry</button></p>';
      var btn = $('dexRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLDexTrend = { refresh: load };
})();
