/* NULL ITSM: workflow and automation run health (Dec 16 audit candidate 3).
   Recorded run outcomes and never-run rules and workflows. Nothing is retried, enabled, or executed. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('wrh-styles')) return;
    var style = document.createElement('style');
    style.id = 'wrh-styles';
    style.textContent =
      '.wrh-panel{margin:0 0 14px}.wrh-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.wrh-state{margin:0;color:var(--dim)}' +
      '.wrh-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no run health summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the run health summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the run health summary. This demo view stores none.';
    return 'Loading run health summary\u2026';
  }
  function shareText(share) {
    return share === null || share === undefined ? 'not recorded (no completed runs)' : Math.round(share * 100) + ' percent of completed runs failed';
  }
  function render(data) {
    var host = $('workflowRunHealthBody');
    if (!host) return;
    var nr = data.never_run_rules || {};
    var nw = data.never_run_workflows || {};
    if (!data.rules_total && !data.workflows_total) {
      host.innerHTML = '<p class="wrh-state">No automation rules or workflows recorded yet, so there is no run history to summarise.</p>';
      return;
    }
    var ruleRows = (nr.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.name) + '</b> (' + T.esc(i.trigger) + ', ' +
        (i.is_enabled ? 'enabled' : 'disabled') + '): no recorded run.</li>';
    }).join('');
    var wfRows = (nw.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.name) + '</b> (' + T.esc(i.status) + ', ' +
        T.esc(i.trigger) + '): no recorded run.</li>';
    }).join('');
    host.innerHTML =
      '<p class="wrh-copy">Last ' + T.esc(data.window_days) + ' days: ' +
      T.esc(data.automation_runs_total) + ' automation runs (' + shareText(data.automation_failure_share) +
      '), ' + T.esc(data.workflow_runs_total) + ' workflow runs (' +
      shareText(data.workflow_failure_share) + '). ' + T.esc(data.rules_total) +
      ' rules and ' + T.esc(data.workflows_total) + ' workflows recorded.</p>' +
      '<h3>Rules with no recorded run</h3>' +
      (ruleRows ? '<ul class="wrh-list">' + ruleRows + '</ul>' : '<p class="wrh-state">Every recorded rule has at least one recorded run.</p>') +
      (nr.truncated ? '<p class="wrh-state">More never-run rules exist, not shown.</p>' : '') +
      '<h3>Workflows with no recorded run</h3>' +
      (wfRows ? '<ul class="wrh-list">' + wfRows + '</ul>' : '<p class="wrh-state">Every recorded workflow has at least one recorded run.</p>') +
      (nw.truncated ? '<p class="wrh-state">More never-run workflows exist, not shown.</p>' : '') +
      '<p class="wrh-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('workflowRunHealthBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="wrh-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="wrh-state">Loading run health summary\u2026</p>';
    T.req('/api/v1/workflows/run-health').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the run health summary. Viewing needs automation:read. Server said: ' + T.errMessage(err)
        : 'Could not load the run health summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="wrh-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="wrhRetry">Retry</button></p>';
      var btn = $('wrhRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLWorkflowRunHealth = { refresh: load };
})();
