/* NULL ITSM: automation rule dry-run match preview (night
   candidate 18). Read-only condition evaluation over recent
   tickets. No action executes and nothing is written. Demo shows
   no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  var rules = [];
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('null-workflow-dry-run-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-workflow-dry-run-styles';
    style.textContent =
      '.wdr-panel{margin:0 0 14px}.wdr-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.wdr-state{margin:0;color:var(--dim)}' +
      '.wdr-list{margin:4px 0 8px;padding-left:18px}' +
      '.wdr-form{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0}' +
      '.wdr-form label{display:flex;flex-direction:column;gap:4px;font-size:13px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no automation rules are stored here, and no sample rows are shown. Sign in against a live backend to preview a real rule.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so automation rules cannot be loaded. This does not mean there are none.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and preview automation rules. This demo view stores none.';
    return 'Loading automation rules…';
  }
  function renderShell(resultHtml) {
    var host = $('workflowDryRunBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="wdr-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML =
      '<p class="wdr-copy">Pick a rule to check its conditions against the most recent ' +
      'tickets. This is a dry run: no action executes, no run is recorded, and no ticket ' +
      'changes. Current field values only; the trigger event is not simulated.</p>' +
      (rules.length
        ? '<form class="wdr-form" id="wdrForm"><label>Automation rule' +
          '<select class="field" id="wdrRule">' + rules.map(function (r) {
            return '<option value="' + T.esc(r.id) + '">' + T.esc(r.name) +
              (r.is_enabled ? '' : ' (disabled)') + '</option>';
          }).join('') + '</select></label>' +
          '<label>Recent tickets to scan<input class="field" id="wdrLimit" type="number" ' +
          'min="1" max="200" value="50"></label>' +
          '<button type="submit" class="null-btn-primary">Run dry-run preview</button></form>'
        : '<p class="wdr-state">No automation rules yet, so there is nothing to preview.</p>') +
      '<div id="wdrResult" role="status">' + (resultHtml || '') + '</div>';
    var form = $('wdrForm');
    if (form) form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      runPreview();
    });
  }
  function renderResult(data) {
    var condRows = (data.conditions || []).map(function (c) {
      return '<li>' + T.esc(c.field) + ' ' + T.esc(c.operator) + ' ' +
        T.esc(JSON.stringify(c.value)) + ': matched ' + T.esc(c.matched_count) +
        ' of ' + T.esc(c.scanned_count) + ' scanned.</li>';
    }).join('');
    var matchRows = (data.matched || []).map(function (m) {
      return '<li>' + T.esc(m.number) + ' ' + T.esc(m.title) + ' (' +
        T.esc(m.status) + ', ' + T.esc(m.priority) + ', ' + T.esc(m.category) + ').</li>';
    }).join('');
    return '<p class="wdr-copy">Rule <b>' + T.esc(data.rule_name) + '</b> (' +
      T.esc(data.trigger) + (data.is_enabled ? ', enabled' : ', disabled') +
      ') matched ' + T.esc(data.matched_count) + ' of ' + T.esc(data.scanned_count) +
      ' recent tickets scanned. Actions that would run on a real firing: ' +
      T.esc((data.action_types || []).join(', ') || 'none recorded') +
      '. None ran in this preview.</p>' +
      (condRows ? '<ul class="wdr-list">' + condRows + '</ul>' : '') +
      (matchRows ? '<h3>Matching tickets</h3><ul class="wdr-list">' + matchRows + '</ul>'
        : '<p class="wdr-state">No scanned ticket matches every condition.</p>') +
      (data.matched_truncated ? '<p class="wdr-state">More matching tickets exist, not shown.</p>' : '') +
      '<p class="wdr-copy">' + T.esc(data.note) + '</p>';
  }
  function runPreview() {
    var ruleId = $('wdrRule') ? $('wdrRule').value : '';
    var limit = $('wdrLimit') ? Number($('wdrLimit').value) || 50 : 50;
    var host = $('wdrResult');
    if (!ruleId || !host) return;
    host.innerHTML = '<p class="wdr-state">Running dry-run preview…</p>';
    T.req('/api/v1/workflows/automation-rules/' + encodeURIComponent(ruleId) +
      '/dry-run?limit=' + encodeURIComponent(limit)).then(function (data) {
      host.innerHTML = renderResult(data);
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to preview automation rules. Viewing needs automation:read. Server said: ' + T.errMessage(err)
        : 'Could not run the dry-run preview. Server said: ' + T.errMessage(err);
      host.innerHTML = '<p class="wdr-state" role="alert">' + T.esc(text) + '</p>';
    });
  }
  function load() {
    var host = $('workflowDryRunBody');
    if (!host) return;
    if (mode !== 'api') { renderShell(); return; }
    host.innerHTML = '<p class="wdr-state">Loading automation rules…</p>';
    T.req('/api/v1/workflows/automation-rules').then(function (data) {
      rules = Array.isArray(data) ? data : ((data && data.items) || []);
      renderShell();
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view automation rules. Viewing needs automation:read. Server said: ' + T.errMessage(err)
        : 'Could not load automation rules. Server said: ' + T.errMessage(err) + ' This does not mean there are none.';
      host.innerHTML = '<p class="wdr-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="wdrRetry">Retry</button></p>';
      var btn = $('wdrRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLWorkflowDryRun = { refresh: load };
})();
