/* NULL ITSM: browser version distribution summary (Dec 17 audit candidate 11).
   Recorded versions with completeness states, unknown separate. No currency verdict; extensions are not inventoried. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('bvs-styles')) return;
    var style = document.createElement('style');
    style.id = 'bvs-styles';
    style.textContent =
      '.bvs-panel{margin:0 0 14px}.bvs-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.bvs-state{margin:0;color:var(--dim)}' +
      '.bvs-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no browser version distribution summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the browser version distribution summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the browser version distribution summary. This demo view stores none.';
    return 'Loading browser version distribution summary\u2026';
  }
  function render(data) {
    var host = $('browserVersionSummaryBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.endpoints_total) {
      host.innerHTML = '<p class="bvs-state">No endpoints recorded yet, so there is no browser version record to summarize. This is not proof no browsers are installed.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li>' + '<b>' + T.esc(i.browser_name) + ' ' +
        (i.version ? T.esc(i.version) : 'version unknown') + '</b>: ' +
        T.esc(i.endpoint_count) + ' endpoints' + '</li>';
    }).join('');
    host.innerHTML =
      '<p class="bvs-copy">' + T.esc(s.endpoints_with_browsers_detected) + ' of ' +
      T.esc(s.endpoints_total) + ' endpoints have a known browser detected in collected software; ' +
      T.esc(s.endpoints_unknown) + ' are unknown and ' +
      T.esc(s.endpoints_no_known_browser_inconclusive) +
      ' inconclusive, never counted as browser-free. ' +
      T.esc(s.endpoints_with_unknown_version) +
      ' endpoints have a browser with no version recorded. No currency verdict is computed.' + '</p>' +
      (rows ? '<ul class="bvs-list">' + rows + '</ul>'
        : '<p class="bvs-state">No known browsers detected in collected software. Unknown and inconclusive endpoints are not proof no browsers are installed.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="bvs-state">More items exist, not shown.</p>' : '') +
      '<p class="bvs-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('browserVersionSummaryBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="bvs-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="bvs-state">Loading browser version distribution summary\u2026</p>';
    T.req('/api/v1/endpoints/browser-version-summary?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the browser version distribution summary. Viewing needs endpoints:read. Server said: ' + T.errMessage(err)
        : 'Could not load the browser version distribution summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="bvs-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="bvsRetry">Retry</button></p>';
      var btn = $('bvsRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLBrowserVersionSummary = { refresh: load };
})();
