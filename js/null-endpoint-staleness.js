/* NULL ITSM: endpoint last-seen staleness queue (Dec 16 audit candidate 2).
   Enrolled endpoints by recorded last-seen age. Silence has unknown cause and confirms neither offline nor compliance. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('els-styles')) return;
    var style = document.createElement('style');
    style.id = 'els-styles';
    style.textContent =
      '.els-panel{margin:0 0 14px}.els-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.els-state{margin:0;color:var(--dim)}' +
      '.els-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no last-seen staleness queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the last-seen staleness queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the last-seen staleness queue. This demo view stores none.';
    return 'Loading last-seen staleness queue\u2026';
  }
  function render(data) {
    var host = $('endpointStalenessBody');
    if (!host) return;
    var b = data.last_seen_buckets || {};
    var silent = data.silent_over_7_days || {};
    if (!data.endpoints_total) {
      host.innerHTML = '<p class="els-state">No endpoints recorded yet, so there is no last-seen data. That is an empty fleet record, not a healthy fleet.</p>';
      return;
    }
    var rows = (silent.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.hostname) + '</b> (' + T.esc(i.status) +
        (i.os_name ? ', ' + T.esc(i.os_name) : '') + '): last seen ' +
        T.esc(i.age_days) + ' days ago.</li>';
    }).join('');
    host.innerHTML =
      '<p class="els-copy">' + T.esc(data.enrolled_total) + ' enrolled endpoints (' +
      T.esc(data.unenrolled_total) + ' unenrolled, counted apart). Last seen: ' +
      T.esc(b.within_1_day || 0) + ' within 1 day, ' + T.esc(b.days_2_to_7 || 0) +
      ' at 2 to 7 days, ' + T.esc(b.days_8_to_30 || 0) + ' at 8 to 30 days, ' +
      T.esc(b.days_31_to_90 || 0) + ' at 31 to 90 days, ' + T.esc(b.over_90_days || 0) +
      ' over 90 days, ' + T.esc(b.never_seen || 0) + ' never seen, ' +
      T.esc(b.unknown_age || 0) + ' unknown age.</p>' +
      '<h3>Silent over 7 days</h3>' +
      (rows ? '<ul class="els-list">' + rows + '</ul>' : '<p class="els-state">No enrolled endpoint has been silent over 7 days in the records.</p>') +
      (silent.truncated ? '<p class="els-state">More silent endpoints exist, not shown.</p>' : '') +
      '<p class="els-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('endpointStalenessBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="els-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="els-state">Loading last-seen staleness queue\u2026</p>';
    T.req('/api/v1/endpoints/last-seen-staleness').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the last-seen staleness queue. Viewing needs endpoints:read. Server said: ' + T.errMessage(err)
        : 'Could not load the last-seen staleness queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="els-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="elsRetry">Retry</button></p>';
      var btn = $('elsRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLEndpointStaleness = { refresh: load };
})();
