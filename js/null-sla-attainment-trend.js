/* NULL ITSM: SLA attainment monthly trend (Dec 16 audit candidate 7).
   Recorded attainment legs by UTC due month. Empty months are gaps, never 100 percent. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('sat-styles')) return;
    var style = document.createElement('style');
    style.id = 'sat-styles';
    style.textContent =
      '.sat-panel{margin:0 0 14px}.sat-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.sat-state{margin:0;color:var(--dim)}' +
      '.sat-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no SLA attainment trend data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the SLA attainment trend cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the SLA attainment trend. This demo view stores none.';
    return 'Loading SLA attainment trend\u2026';
  }
  function render(data) {
    var host = $('slaTrendBody');
    if (!host) return;
    var rows = (data.months || []).map(function (m) {
      var c = m.combined || {};
      if (m.is_gap) {
        return '<li><b>' + T.esc(m.month) + '</b>' +
          (m.is_current_partial_month ? ' (current partial month)' : '') +
          ': no recorded legs, gap with no percent.</li>';
      }
      return '<li><b>' + T.esc(m.month) + '</b>' +
        (m.is_current_partial_month ? ' (current partial month)' : '') + ': ' +
        T.esc(m.recorded_legs) + ' recorded legs, ' + T.esc(c.met) + ' met, ' +
        T.esc(c.breached) + ' breached, ' + T.esc(c.unevaluated) + ' unevaluated; attainment ' +
        (c.attainment_percent === null ? 'unavailable, nothing evaluated' :
          T.esc(c.attainment_percent) + ' percent over ' + T.esc(c.evaluated) + ' evaluated legs') + '.</li>';
    }).join('');
    host.innerHTML =
      '<ul class="sat-list">' + rows + '</ul>' +
      '<p class="sat-copy">Legs without a stamped due time in the window: ' +
      T.esc(data.legs_without_due_in_window) + ', counted separately and never met.</p>' +
      '<p class="sat-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('slaTrendBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="sat-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="sat-state">Loading SLA attainment trend\u2026</p>';
    T.req('/api/v1/sla/attainment-trend').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the SLA attainment trend. Viewing needs sla:read plus a ticket read permission. Server said: ' + T.errMessage(err)
        : 'Could not load the SLA attainment trend. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="sat-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="satRetry">Retry</button></p>';
      var btn = $('satRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLSlaAttainmentTrend = { refresh: load };
})();
