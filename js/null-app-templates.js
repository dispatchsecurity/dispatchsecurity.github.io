/* NULL ITSM: app deployment templates and package outcomes (night
   candidate 15). Templates are copy-at-creation presets: applying
   one creates the same guarded draft deployment as manual creation.
   Nothing auto-executes. No silent-install option exists in the
   agent payload, so none is offered. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  var templates = [], packages = [], endpoints = [], groups = [], outcomes = null;
  var pendingMsg = '';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('null-app-templates-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-app-templates-styles';
    style.textContent =
      '.apt-panel{margin:14px 0}.apt-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.apt-state{margin:0;color:var(--dim)}' +
      '.apt-table{width:100%;border-collapse:collapse}' +
      '.apt-table th,.apt-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.apt-form{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0}' +
      '.apt-form label{display:flex;flex-direction:column;gap:4px;font-size:13px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no deployment templates are stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so deployment templates cannot be loaded. This does not mean there are none.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load deployment templates. This demo view stores none.';
    return 'Loading deployment templates…';
  }
  function pkgName(id) {
    var p = packages.filter(function (x) { return String(x.id) === String(id); })[0];
    return p ? p.name + ' (' + p.package_name + ')' : String(id);
  }
  function definitionText(t) {
    var d = t.definition || {};
    var parts = [];
    (d.items || []).forEach(function (i) {
      var ep = endpoints.filter(function (x) { return String(x.id) === String(i.endpoint_id); })[0];
      parts.push(pkgName(i.app_package_id) + ' to ' + (ep ? (ep.hostname || ep.name || ep.id) : i.endpoint_id));
    });
    if ((d.endpoint_group_ids || []).length) {
      var names = d.endpoint_group_ids.map(function (gid) {
        var g = groups.filter(function (x) { return String(x.id) === String(gid); })[0];
        return g ? g.name : gid;
      });
      parts.push(pkgName(d.group_app_package_id) + ' to group ' + names.join(', ') +
        ' (membership expanded when applied)');
    }
    return parts.join('; ') || 'Empty definition';
  }
  function shareText(o) {
    if (o.succeeded_share == null) {
      return 'unknown (' + o.succeeded + ' of ' + o.completed_denominator + ' completed)';
    }
    return (Math.round(o.succeeded_share * 1000) / 10) + '% (' + o.succeeded +
      ' of ' + o.completed_denominator + ' completed)';
  }
  function render() {
    var host = $('appTemplatesBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="apt-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    var rows = templates.map(function (t) {
      return '<tr><td><b>' + T.esc(t.name) + '</b>' +
        (t.description ? '<br><span class="apt-state">' + T.esc(t.description) + '</span>' : '') +
        '</td><td>' + T.esc(t.action === 'uninstall' ? 'Uninstall' : t.action === 'install' ? 'Install' : 'Not recorded') +
        '</td><td>' + T.esc(definitionText(t)) + '</td>' +
        '<td><button type="button" class="btn-ghost" data-apt-apply="' + T.esc(t.id) + '">Apply</button> ' +
        '<button type="button" class="btn-ghost" data-apt-delete="' + T.esc(t.id) + '">Delete</button></td></tr>';
    }).join('');
    var outcomeRows = outcomes && outcomes.packages ? outcomes.packages.map(function (o) {
      var s = o.items_by_status || {};
      return '<tr><td><b>' + T.esc(o.name) + '</b> (' + T.esc(o.package_name) + ')</td>' +
        '<td>' + T.esc(o.deployment_count) + '</td><td>' + T.esc(o.item_count) + '</td>' +
        '<td>' + T.esc(s.succeeded || 0) + ' succeeded, ' + T.esc(s.failed || 0) +
        ' failed, ' + T.esc(s.timed_out || 0) + ' timed out, ' +
        T.esc((s.pending || 0) + (s.queued || 0) + (s.deploying || 0)) +
        ' not completed, ' + T.esc(s.skipped || 0) + ' skipped</td>' +
        '<td>' + T.esc(shareText(o)) + '</td></tr>';
    }).join('') : '';
    host.innerHTML =
      '<p class="apt-copy">Applying a template copies it into a new draft deployment. ' +
      'It still needs approval before it can execute, and maintenance windows apply at ' +
      'execute time exactly as for a manual deployment. Editing or deleting a template ' +
      'never changes deployments already created from it. There is no silent-install ' +
      'option: the agent job payload carries no silent flag.</p>' +
      (templates.length
        ? '<div class="tablewrap"><table class="apt-table"><thead><tr><th scope="col">Template</th>' +
          '<th scope="col">Action</th><th scope="col">Definition</th><th scope="col"></th></tr></thead>' +
          '<tbody>' + rows + '</tbody></table></div>'
        : '<p class="apt-state">No deployment templates yet. Save one below; saving creates no deployment.</p>') +
      '<form class="apt-form" id="aptForm">' +
      '<label>Template name<input class="field" id="aptName" required maxlength="255"></label>' +
      '<label>Action<select class="field" id="aptAction"><option value="install">Install</option>' +
      '<option value="uninstall">Uninstall</option></select></label>' +
      '<label>Package<select class="field" id="aptPkg">' +
      packages.map(function (p) {
        return '<option value="' + T.esc(p.id) + '">' + T.esc(p.name) + ' (' + T.esc(p.package_name) + ')</option>';
      }).join('') + '</select></label>' +
      '<label>Target<select class="field" id="aptTarget"><option value="endpoint">One endpoint</option>' +
      '<option value="group">Endpoint group</option></select></label>' +
      '<label id="aptEpWrap">Endpoint<select class="field" id="aptEp">' +
      endpoints.map(function (e) {
        return '<option value="' + T.esc(e.id) + '">' + T.esc(e.hostname || e.name || e.id) + '</option>';
      }).join('') + '</select></label>' +
      '<label id="aptGroupWrap" hidden>Endpoint group<select class="field" id="aptGroup">' +
      groups.map(function (g) {
        return '<option value="' + T.esc(g.id) + '">' + T.esc(g.name) + '</option>';
      }).join('') + '</select></label>' +
      '<button type="submit" class="null-btn-primary">Save template</button></form>' +
      '<p class="apt-state" id="aptMsg" role="status">' + T.esc(pendingMsg) + '</p>' +
      '<h3>Package outcomes</h3>' +
      (outcomes
        ? '<p class="apt-copy">' + T.esc(outcomes.note) + '</p>' +
          (outcomeRows
            ? '<div class="tablewrap"><table class="apt-table"><thead><tr><th scope="col">Package</th>' +
              '<th scope="col">Deployments</th><th scope="col">Items</th><th scope="col">Recorded item outcomes</th>' +
              '<th scope="col">Succeeded share</th></tr></thead><tbody>' + outcomeRows + '</tbody></table></div>' +
              (outcomes.truncated ? '<p class="apt-state">More packages exist, not shown.</p>' : '')
            : '<p class="apt-state">No approved packages yet, so there are no outcomes to count.</p>')
        : '<p class="apt-state">Package outcomes unavailable.</p>');
    bind();
  }
  function msg(text) { var el = $('aptMsg'); if (el) el.textContent = text; }
  function bind() {
    var target = $('aptTarget');
    if (target) target.addEventListener('change', function () {
      var group = target.value === 'group';
      if ($('aptEpWrap')) $('aptEpWrap').hidden = group;
      if ($('aptGroupWrap')) $('aptGroupWrap').hidden = !group;
    });
    var form = $('aptForm');
    if (form) form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var name = $('aptName').value.trim();
      var pkgId = $('aptPkg').value;
      var isGroup = $('aptTarget').value === 'group';
      var targetId = isGroup ? $('aptGroup').value : $('aptEp').value;
      if (!name || !pkgId || !targetId) {
        msg('Name, package, and target are all required. Add a package and an endpoint or group first if the lists are empty.');
        return;
      }
      var definition = isGroup
        ? { endpoint_group_ids: [targetId], group_app_package_id: pkgId }
        : { items: [{ endpoint_id: targetId, app_package_id: pkgId }] };
      T.req('/api/v1/apps/templates', {
        method: 'POST',
        body: { name: name, action: $('aptAction').value, definition: definition }
      }).then(function () { load(); }).catch(function (err) {
        msg('Could not save template. Server said: ' + T.errMessage(err));
      });
    });
    document.querySelectorAll('[data-apt-apply]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = templates.filter(function (x) {
          return String(x.id) === btn.getAttribute('data-apt-apply');
        })[0];
        if (!t) return;
        var warning = t.action === 'uninstall'
          ? 'Apply template "' + t.name + '"? This creates a draft uninstall deployment. Nothing is removed until it is approved and executed.'
          : 'Apply template "' + t.name + '"? This creates a draft deployment that still needs approval before it can execute.';
        if (!window.confirm(warning)) return;
        btn.disabled = true;
        T.req('/api/v1/apps/templates/' + encodeURIComponent(t.id) + '/apply', {
          method: 'POST', body: {}
        }).then(function (dep) {
          pendingMsg = 'Created draft deployment "' + dep.name + '" with ' +
            (dep.items || []).length + ' items. Approve it before it can execute.';
          load();
        }).catch(function (err) {
          btn.disabled = false;
          msg('Could not apply template. Server said: ' + T.errMessage(err) +
            ' Nothing was created.');
        });
      });
    });
    document.querySelectorAll('[data-apt-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = templates.filter(function (x) {
          return String(x.id) === btn.getAttribute('data-apt-delete');
        })[0];
        if (!t) return;
        if (!window.confirm('Delete template "' + t.name + '"? Deployments already created from it are unchanged.')) return;
        btn.disabled = true;
        T.req('/api/v1/apps/templates/' + encodeURIComponent(t.id), { method: 'DELETE' })
          .then(function () { load(); })
          .catch(function (err) {
            btn.disabled = false;
            msg('Could not delete template. Server said: ' + T.errMessage(err));
          });
      });
    });
  }
  function asList(data) {
    if (Array.isArray(data)) return data;
    return (data && data.items) || [];
  }
  function load() {
    var host = $('appTemplatesBody');
    if (!host) return;
    if (mode !== 'api') { render(); return; }
    host.innerHTML = '<p class="apt-state">Loading deployment templates…</p>';
    Promise.all([
      T.req('/api/v1/apps/templates'),
      T.req('/api/v1/apps/packages'),
      T.req('/api/v1/apps/package-outcomes')
    ]).then(function (results) {
      templates = asList(results[0]);
      packages = asList(results[1]);
      outcomes = results[2];
      return Promise.all([
        T.req('/api/v1/endpoints?limit=500').catch(function () { return []; }),
        T.req('/api/v1/endpoint-groups').catch(function () { return []; })
      ]);
    }).then(function (results) {
      endpoints = asList(results[0]);
      groups = asList(results[1]);
      render();
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view deployment templates. Viewing needs patching:read. Server said: ' + T.errMessage(err)
        : 'Could not load deployment templates. Server said: ' + T.errMessage(err) + ' This does not mean there are none.';
      host.innerHTML = '<p class="apt-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="aptRetry">Retry</button></p>';
      var btn = $('aptRetry');
      if (btn) btn.addEventListener('click', function () { load(); });
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLAppTemplates = { refresh: load };
})();
