/* NULL ITSM: device policy state summary (Dec 17 audit candidate 8).
   Recorded device policies by status, applying by age. Nothing is applied or enforced. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('dps-styles')) return;
    var style = document.createElement('style');
    style.id = 'dps-styles';
    style.textContent =
      '.dps-panel{margin:0 0 14px}.dps-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.dps-state{margin:0;color:var(--dim)}' +
      '.dps-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no device policy state summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the device policy state summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the device policy state summary. This demo view stores none.';
    return 'Loading device policy state summary\u2026';
  }
  function render(data) {
    var host = $('devicePolicyStateBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.policies_total && !s.endpoints_total) {
      host.innerHTML = '<p class="dps-state">No endpoints or device policies recorded yet.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.name) + '</b> on ' + T.esc(i.hostname) +
        ': applying, last changed ' + T.esc(i.age_days) + ' days ago.</li>';
    }).join('');
    var b = s.policies_by_status || {};
    host.innerHTML =
      '<p class="dps-copy">' + T.esc(s.policies_total) + ' device policies: ' +
      T.esc(b.draft || 0) + ' draft, ' + T.esc(b.approved || 0) + ' approved, ' +
      T.esc(b.applying || 0) + ' applying, ' + T.esc(b.applied || 0) + ' applied, ' +
      T.esc(b.failed || 0) + ' failed. ' + T.esc(s.endpoints_no_policy) +
      ' of ' + T.esc(s.endpoints_total) +
      ' endpoints have no policy recorded, which is unknown configuration, not compliance.</p>' +
      (rows ? '<ul class="dps-list">' + rows + '</ul>'
        : '<p class="dps-state">No policies are recorded as applying.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="dps-state">More items exist, not shown.</p>' : '') +
      '<p class="dps-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('devicePolicyStateBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="dps-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="dps-state">Loading device policy state summary\u2026</p>';
    T.req('/api/v1/endpoints/device-policy-state?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the device policy state summary. Viewing needs endpoints:read. Server said: ' + T.errMessage(err)
        : 'Could not load the device policy state summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="dps-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="dpsRetry">Retry</button></p>';
      var btn = $('dpsRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLDevicePolicyState = { refresh: load };
})();
