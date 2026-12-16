/* ==========================================================================
   NULL ITSM: Workflow diagram and execution log filters
   (late-audit candidate 16).

   A read-only view of existing workflow and automation rule
   definitions exactly as stored: trigger, conditions, then
   steps or actions in order. This is not the visual builder:
   there is no dragging, no editing, and nothing here changes a
   definition. Use the existing workflow and rule editors above
   to change one.

   The execution log filters run server-side over stored run
   fields (status and date range, plus trigger on the
   organization automation log).

   Demo, signed-out, and backend-down modes show no sample rows.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';
  var workflows = [];
  var rules = [];
  var selected = null; /* {kind: 'workflow'|'rule', id} */
  var logSource = 'selected'; /* 'selected' | 'automation' */

  var TRIGGER_LABEL = {
    'manual': 'Manual run',
    'ticket.created': 'Ticket created',
    'ticket.updated': 'Ticket updated',
    'ticket.priority_changed': 'Ticket priority changed',
    'sla_breach': 'SLA breach',
    'request.created': 'Request created',
    'request.updated': 'Request updated',
    'change.created': 'Change created',
    'change.updated': 'Change updated'
  };
  var OPERATOR_LABEL = {
    eq: 'equals', ne: 'does not equal', 'in': 'is one of',
    not_in: 'is not one of', is_null: 'is empty', is_not_null: 'is not empty'
  };

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-workflow-diagram-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-workflow-diagram-styles';
    style.textContent =
      '.wfd-note{margin:0 0 12px;color:var(--dim,var(--muted));max-width:900px}' +
      '.wfd-state{margin:0;color:var(--dim,var(--muted))}' +
      '.wfd-controls{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin:0 0 14px}' +
      '.wfd-controls label{display:grid;gap:4px;font-size:12px;font-weight:700}' +
      '.wfd-diagram{display:grid;justify-items:start;gap:0;margin:0 0 18px}' +
      '.wfd-node{border:1px solid var(--border,rgba(0,0,0,.15));border-radius:8px;padding:10px 14px;background:var(--surface,var(--card));max-width:640px}' +
      '.wfd-node .wfd-kind{display:block;font-size:10.5px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--dim,var(--muted))}' +
      '.wfd-node .wfd-main{display:block;font-weight:700;margin-top:2px}' +
      '.wfd-node .wfd-sub{display:block;font-size:12.5px;color:var(--dim,var(--muted));margin-top:2px;word-break:break-word}' +
      '.wfd-arrow{padding:2px 0 2px 22px;color:var(--dim,var(--muted));font-size:12px}' +
      '.wfd-table{width:100%;border-collapse:collapse;margin:8px 0 4px}' +
      '.wfd-table th,.wfd-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no workflow definitions are stored here, and no sample diagram is shown. Sign in against a live backend to view real definitions.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so definitions cannot be loaded. This does not mean there are none.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and view workflow definitions. This demo view stores none.';
    }
    return 'Loading workflow definitions…';
  }

  function cap(s) {
    s = String(s == null ? '' : s);
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function selectedRecord() {
    if (!selected) return null;
    var list = selected.kind === 'workflow' ? workflows : rules;
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(selected.id)) return list[i];
    }
    return null;
  }

  function nodeHtml(kind, main, sub) {
    return '<div class="wfd-node"><span class="wfd-kind">' + T.esc(kind) + '</span>' +
      '<span class="wfd-main">' + T.esc(main) + '</span>' +
      (sub ? '<span class="wfd-sub">' + T.esc(sub) + '</span>' : '') + '</div>';
  }

  function stepDetail(step) {
    var parts = [];
    Object.keys(step || {}).forEach(function (key) {
      if (key === 'type' || key === 'name') return;
      var value = step[key];
      if (value === null || value === undefined || value === '') return;
      var text = typeof value === 'object' ? JSON.stringify(value) : String(value);
      if (text.length > 140) text = text.slice(0, 140) + '…';
      parts.push(key + ': ' + text);
    });
    return parts.join(' · ');
  }

  function diagramHtml() {
    var record = selectedRecord();
    if (!record) {
      return '<p class="wfd-state">No workflow or automation rule selected. ' +
        'Create one with the editors above, then its stored definition appears here as a read-only diagram.</p>';
    }
    var nodes = [];
    if (selected.kind === 'workflow') {
      nodes.push(nodeHtml('Trigger',
        TRIGGER_LABEL[record.trigger] || record.trigger || 'Manual run',
        'Record type: ' + (record.entity_type || 'ticket') +
          ' · Status: ' + (record.status || 'unknown') +
          (record.current_version_number ? ' · Version v' + record.current_version_number : '')));
      var steps = record.steps || [];
      if (!steps.length) {
        nodes.push(nodeHtml('Steps', 'No steps recorded', 'This workflow definition has an empty step list as stored.'));
      } else {
        steps.forEach(function (step, i) {
          nodes.push(nodeHtml('Step ' + (i + 1),
            cap(String(step.type || step.name || 'step').replace(/_/g, ' ')),
            stepDetail(step)));
        });
      }
    } else {
      nodes.push(nodeHtml('Trigger',
        TRIGGER_LABEL[record.trigger] || record.trigger || 'Unknown trigger',
        'Record type: ' + (record.entity_type || 'ticket') +
          ' · ' + (record.is_enabled ? 'Enabled' : 'Disabled')));
      var conditions = record.conditions || [];
      if (!conditions.length) {
        nodes.push(nodeHtml('Conditions', 'No conditions recorded',
          'As stored, this rule matches every record for its trigger.'));
      } else {
        conditions.forEach(function (condition, i) {
          var value = condition.value === undefined || condition.value === null
            ? '' : ' ' + (typeof condition.value === 'object'
              ? JSON.stringify(condition.value) : String(condition.value));
          nodes.push(nodeHtml('Condition ' + (i + 1) + ' (all must match)',
            String(condition.field || 'field') + ' ' +
              (OPERATOR_LABEL[condition.operator] || condition.operator || '') + value,
            ''));
        });
      }
      var actions = record.actions || [];
      if (!actions.length) {
        nodes.push(nodeHtml('Actions', 'No actions recorded', 'This rule definition has an empty action list as stored.'));
      } else {
        actions.forEach(function (action, i) {
          nodes.push(nodeHtml('Action ' + (i + 1),
            cap(String(action.type || action.name || 'action').replace(/_/g, ' ')),
            stepDetail(action)));
        });
      }
    }
    return '<div class="wfd-diagram" id="wfdDiagram" aria-label="Read-only diagram of the selected definition">' +
      nodes.join('<div class="wfd-arrow" aria-hidden="true">↓ then</div>') + '</div>';
  }

  function statusOptions() {
    /* Workflow runs and automation runs store different statuses;
       the filter only offers the set the chosen log can hold. */
    if (logSource === 'automation' || (selected && selected.kind === 'rule')) {
      return ['', 'succeeded', 'partial', 'failed'];
    }
    return ['', 'running', 'succeeded', 'failed', 'cancelled'];
  }

  function render() {
    var host = $('wfDiagramBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="wfd-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    var picker = '<label>Definition<select class="field" id="wfdPicker" aria-label="Workflow or automation rule to view">';
    if (workflows.length) {
      picker += '<optgroup label="Workflows">' + workflows.map(function (w) {
        var value = 'workflow:' + w.id;
        var on = selected && selected.kind === 'workflow' && String(selected.id) === String(w.id);
        return '<option value="' + T.esc(value) + '"' + (on ? ' selected' : '') + '>' + T.esc(w.name) + '</option>';
      }).join('') + '</optgroup>';
    }
    if (rules.length) {
      picker += '<optgroup label="Automation rules">' + rules.map(function (r) {
        var value = 'rule:' + r.id;
        var on = selected && selected.kind === 'rule' && String(selected.id) === String(r.id);
        return '<option value="' + T.esc(value) + '"' + (on ? ' selected' : '') + '>' + T.esc(r.name) + '</option>';
      }).join('') + '</optgroup>';
    }
    if (!workflows.length && !rules.length) {
      picker += '<option value="">No definitions yet</option>';
    }
    picker += '</select></label>';

    var statusSelect = '<label>Run status<select class="field" id="wfdStatus" aria-label="Filter runs by status">' +
      statusOptions().map(function (s) {
        return '<option value="' + T.esc(s) + '">' + (s ? cap(s) : 'All statuses') + '</option>';
      }).join('') + '</select></label>';

    host.innerHTML =
      '<p class="wfd-note"><strong>Read-only view, not a builder.</strong> This diagram renders the ' +
      'selected definition exactly as stored: trigger, conditions, then steps or actions in order. ' +
      'There is no dragging or editing here; change a definition with the workflow and rule editors above.</p>' +
      '<div class="wfd-controls">' + picker + '</div>' +
      diagramHtml() +
      '<h3 class="detail-h">Execution log</h3>' +
      '<p class="wfd-note">Filters run on the server over stored run records. ' +
      'An empty result means no runs match these filters, not that filtering failed.</p>' +
      '<div class="wfd-controls">' +
      '<label>Log<select class="field" id="wfdSource" aria-label="Execution log source">' +
      '<option value="selected"' + (logSource === 'selected' ? ' selected' : '') + '>Selected definition runs</option>' +
      '<option value="automation"' + (logSource === 'automation' ? ' selected' : '') + '>All automation runs</option>' +
      '</select></label>' +
      statusSelect +
      (logSource === 'automation'
        ? '<label>Trigger<select class="field" id="wfdTrigger" aria-label="Filter automation runs by trigger">' +
          '<option value="">All triggers</option>' +
          ['ticket.created', 'ticket.updated', 'ticket.priority_changed', 'sla_breach'].map(function (t) {
            return '<option value="' + t + '">' + T.esc(TRIGGER_LABEL[t]) + '</option>';
          }).join('') + '</select></label>'
        : '') +
      '<label>From<input class="field" id="wfdFrom" type="datetime-local" aria-label="Runs from"></label>' +
      '<label>To<input class="field" id="wfdTo" type="datetime-local" aria-label="Runs to"></label>' +
      '<button type="button" class="btn btn-small" id="wfdApply">Apply filters</button>' +
      '<button type="button" class="btn btn-small" id="wfdClear">Clear filters</button>' +
      '</div>' +
      '<div id="wfdLogBody" role="status" aria-live="polite"><p class="wfd-state">Loading runs…</p></div>';
    wire();
    loadLog();
  }

  function logUrl() {
    var params = ['limit=100', 'include_total=true'];
    var status = $('wfdStatus') ? $('wfdStatus').value : '';
    if (status) params.push('status=' + encodeURIComponent(status));
    var from = $('wfdFrom') && $('wfdFrom').value
      ? new Date($('wfdFrom').value).toISOString() : '';
    var to = $('wfdTo') && $('wfdTo').value
      ? new Date($('wfdTo').value).toISOString() : '';
    if (logSource === 'automation') {
      var trigger = $('wfdTrigger') ? $('wfdTrigger').value : '';
      if (trigger) params.push('trigger=' + encodeURIComponent(trigger));
      if (from) params.push('created_from=' + encodeURIComponent(from));
      if (to) params.push('created_to=' + encodeURIComponent(to));
      return '/api/v1/workflows/automation-runs?' + params.join('&');
    }
    if (!selected) return null;
    if (selected.kind === 'workflow') {
      if (from) params.push('started_from=' + encodeURIComponent(from));
      if (to) params.push('started_to=' + encodeURIComponent(to));
      return '/api/v1/workflows/' + encodeURIComponent(selected.id) + '/runs?' + params.join('&');
    }
    if (from) params.push('created_from=' + encodeURIComponent(from));
    if (to) params.push('created_to=' + encodeURIComponent(to));
    return '/api/v1/workflows/automation-rules/' + encodeURIComponent(selected.id) +
      '/runs?' + params.join('&');
  }

  function loadLog() {
    var host = $('wfdLogBody');
    if (!host || mode !== 'api') return;
    var url = logUrl();
    if (!url) {
      host.innerHTML = '<p class="wfd-state">No definition selected, so there is no run log to filter.</p>';
      return;
    }
    host.innerHTML = '<p class="wfd-state">Loading runs…</p>';
    T.req(url).then(function (data) {
      var rows = (data && data.items) || [];
      var total = (data && data.total) || rows.length;
      if (!rows.length) {
        host.innerHTML = '<p class="wfd-state">No runs match these filters.</p>';
        return;
      }
      var html = '<p class="wfd-state">Showing ' + rows.length + ' of ' + T.esc(total) +
        ' matching run(s), newest first.</p>';
      html += '<div class="tablewrap"><table class="wfd-table"><thead><tr>' +
        '<th scope="col">When</th><th scope="col">Status</th><th scope="col">Detail</th>' +
        '</tr></thead><tbody>' +
        rows.map(function (run) {
          var when = run.started_at || run.created_at || '';
          var detail = [];
          if (run.trigger) detail.push(TRIGGER_LABEL[run.trigger] || run.trigger);
          if (run.entity_type) detail.push(run.entity_type + ' ' + String(run.entity_id || '').slice(0, 8));
          if (run.version_number) detail.push('v' + run.version_number);
          if (run.error) detail.push(run.error);
          return '<tr><td>' + T.esc(T.fmtDateTime ? T.fmtDateTime(when) : when) + '</td>' +
            '<td>' + T.esc(cap(run.status || 'unknown')) + '</td>' +
            '<td>' + T.esc(detail.join(' · ') || 'No detail recorded') + '</td></tr>';
        }).join('') +
        '</tbody></table></div>';
      host.innerHTML = html;
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var msg = status === 403
        ? 'You do not have permission to view run history. Viewing needs automation:read. Server said: ' + T.errMessage(err)
        : 'Could not load runs. Server said: ' + T.errMessage(err) +
          ' This does not mean there are no runs.';
      host.innerHTML = '<p class="wfd-state" role="alert">' + T.esc(msg) +
        ' <button type="button" class="btn btn-small" id="wfdRetry">Retry</button></p>';
      var btn = $('wfdRetry');
      if (btn) btn.addEventListener('click', loadLog);
    });
  }

  function wire() {
    var picker = $('wfdPicker');
    if (picker) {
      picker.addEventListener('change', function () {
        var parts = String(picker.value || '').split(':');
        if (parts.length === 2) {
          selected = { kind: parts[0], id: parts[1] };
        }
        render();
      });
    }
    var source = $('wfdSource');
    if (source) {
      source.addEventListener('change', function () {
        logSource = source.value === 'automation' ? 'automation' : 'selected';
        render();
      });
    }
    var apply = $('wfdApply');
    if (apply) apply.addEventListener('click', loadLog);
    var clear = $('wfdClear');
    if (clear) {
      clear.addEventListener('click', function () {
        if ($('wfdStatus')) $('wfdStatus').value = '';
        if ($('wfdTrigger')) $('wfdTrigger').value = '';
        if ($('wfdFrom')) $('wfdFrom').value = '';
        if ($('wfdTo')) $('wfdTo').value = '';
        loadLog();
      });
    }
  }

  function load() {
    var host = $('wfDiagramBody');
    if (!host) return;
    if (mode !== 'api') { render(); return; }
    host.innerHTML = '<p class="wfd-state">Loading workflow definitions…</p>';
    Promise.all([
      T.req('/api/v1/workflows?limit=500'),
      T.req('/api/v1/workflows/automation-rules?limit=500')
    ]).then(function (res) {
      workflows = Array.isArray(res[0]) ? res[0] : [];
      rules = Array.isArray(res[1]) ? res[1] : [];
      if (!selectedRecord()) {
        if (workflows.length) selected = { kind: 'workflow', id: workflows[0].id };
        else if (rules.length) selected = { kind: 'rule', id: rules[0].id };
        else selected = null;
      }
      render();
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var msg = status === 403
        ? 'You do not have permission to view workflow definitions. Viewing needs automation:read. Server said: ' + T.errMessage(err)
        : 'Could not load workflow definitions. Server said: ' + T.errMessage(err) +
          ' This does not mean there are none.';
      host.innerHTML = '<p class="wfd-state" role="alert">' + T.esc(msg) +
        ' <button type="button" class="btn btn-small" id="wfdLoadRetry">Retry</button></p>';
      var btn = $('wfdLoadRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }

  injectStyles();
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLWorkflowDiagram = { refresh: load };
})();
