/* NULL ITSM: agent version distribution summary (Dec 17 audit candidate 1).
   Recorded agent versions with denominators, unknown separate, no outdated verdict and no minimum-version gate. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('avs-styles')) return;
    var style = document.createElement('style');
    style.id = 'avs-styles';
    style.textContent =
      '.avs-panel{margin:0 0 14px}.avs-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.avs-state{margin:0;color:var(--dim)}' +
      '.avs-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no agent version summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the agent version summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the agent version summary. This demo view stores none.';
    return 'Loading agent version summary\u2026';
  }
  function render(data) {
    var host = $('agentVersionSummaryBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.endpoints_total) {
      host.innerHTML = '<p class="avs-state">No endpoints recorded yet, so there is no agent version distribution. That is an empty fleet record, not a current fleet.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.agent_version) + '</b>: ' + T.esc(i.endpoints) +
        ' of ' + T.esc(s.endpoints_total) + ' endpoints' +
        (i.never_seen ? ', ' + T.esc(i.never_seen) + ' never seen' : '') + '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="avs-copy">' + T.esc(s.endpoints_with_recorded_version) + ' of ' +
      T.esc(s.endpoints_total) + ' endpoints have a recorded agent version across ' +
      T.esc(s.distinct_versions) + ' distinct versions; ' +
      T.esc(s.endpoints_unknown_version) + ' are unknown, never assumed current.</p>' +
      (rows ? '<ul class="avs-list">' + rows + '</ul>'
        : '<p class="avs-state">No agent versions recorded yet.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="avs-state">More recorded versions exist, not shown.</p>' : '') +
      '<p class="avs-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('agentVersionSummaryBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="avs-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="avs-state">Loading agent version summary\u2026</p>';
    T.req('/api/v1/endpoints/agent-version-summary?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the agent version summary. Viewing needs endpoints:read. Server said: ' + T.errMessage(err)
        : 'Could not load the agent version summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="avs-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="avsRetry">Retry</button></p>';
      var btn = $('avsRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLAgentVersionSummary = { refresh: load };
})();
