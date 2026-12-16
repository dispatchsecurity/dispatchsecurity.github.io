/* ==========================================================================
   NULL ITSM: problem remediation plan action items
   (late-audit candidate 7).

   Owner, due date, and open/done items on a selected problem,
   mirroring the post-incident review action item shape. Marking
   an item done records that the step was done: it does not claim
   the root cause is fixed and never moves the problem status,
   and the panel says so.

   Demo, signed-out, and backend-down modes show no sample rows.
   Reads need problems:read; writes need problems:manage and a
   403 is surfaced in place. Delete uses an inline two-step
   confirmation.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';
  var problems = [];
  var owners = [];
  var items = [];
  var confirmDeleteId = null;

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-problem-remediation-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-problem-remediation-styles';
    style.textContent =
      '.pr-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.pr-state{margin:0;color:var(--dim)}' +
      '.pr-tools{margin:0 0 10px;display:flex;gap:8px;align-items:end;flex-wrap:wrap}' +
      '.pr-tools label{display:flex;flex-direction:column;gap:4px;font-size:13px}' +
      '.pr-table{width:100%;border-collapse:collapse}' +
      '.pr-table th,.pr-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.pr-badge{display:inline-block;padding:1px 8px;border:1px solid currentColor;border-radius:999px;font-size:12px}' +
      '.pr-done{color:#97ba9c}' +
      '.pr-overdue{color:#b92d38}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no remediation plan is stored here, and no sample items are shown. Sign in against a live backend to track real plan items.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so remediation items cannot be loaded. This does not mean there are none.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and load remediation plan items. This demo view stores none.';
    }
    return 'Loading remediation plan…';
  }

  function selectedProblemId() {
    var sel = $('prProblem');
    return sel ? sel.value : '';
  }

  function dueText(item) {
    if (!item.due_date) return 'No due date';
    var overdue = item.status === 'open' &&
      item.due_date < new Date().toISOString().slice(0, 10);
    return overdue
      ? '<span class="pr-overdue">' + T.esc(item.due_date) + ' (overdue)</span>'
      : T.esc(item.due_date);
  }

  function renderItems() {
    var host = $('prBody');
    if (!host) return;
    if (!selectedProblemId()) {
      host.innerHTML = '<p class="pr-state">No problems exist yet, so there is no remediation plan to track. Create a problem first.</p>';
      return;
    }
    if (!items.length) {
      host.innerHTML = '<p class="pr-state">No remediation items recorded for this problem yet. Add the first step below.</p>';
      return;
    }
    var rows = items.map(function (item) {
      var done = item.status === 'done';
      var toggle = '<button type="button" class="btn btn-small" data-pr-toggle="' +
        T.esc(item.id) + '">' + (done ? 'Reopen' : 'Mark done') + '</button>';
      var del = confirmDeleteId === item.id
        ? '<button type="button" class="btn btn-small" data-pr-delete-confirm="' +
          T.esc(item.id) + '">Confirm delete</button> ' +
          '<button type="button" class="btn btn-small" data-pr-delete-cancel="1">Cancel</button>'
        : '<button type="button" class="btn btn-small" data-pr-delete="' +
          T.esc(item.id) + '">Delete</button>';
      return '<tr><td>' + T.esc(item.title) + '</td>' +
        '<td>' + T.esc(item.owner_name || (item.owner_id ? 'Owner unknown' : 'Unassigned')) + '</td>' +
        '<td>' + dueText(item) + '</td>' +
        '<td><span class="pr-badge' + (done ? ' pr-done' : '') + '">' +
        (done ? 'Done' : 'Open') + '</span>' +
        (done && item.completed_at
          ? '<br><span class="pr-state">' + T.esc(T.fmtDateTime(item.completed_at)) + '</span>'
          : '') +
        '</td><td>' + toggle + ' ' + del + '</td></tr>';
    }).join('');
    host.innerHTML =
      '<div class="tablewrap"><table class="pr-table"><thead><tr>' +
      '<th scope="col">Action item</th><th scope="col">Owner</th>' +
      '<th scope="col">Due</th><th scope="col">Status</th><th scope="col">Actions</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function showError(err, action) {
    var host = $('prBody');
    if (!host) return;
    var status = err && err.status ? Number(err.status) : null;
    var msg = status === 403
      ? 'You do not have permission to ' + action + '. Writing remediation items needs problems:manage. Server said: ' + T.errMessage(err)
      : 'Could not ' + action + '. Server said: ' + T.errMessage(err) +
        ' This does not mean there are no items.';
    host.innerHTML = '<p class="pr-state" role="alert">' + T.esc(msg) +
      ' <button type="button" class="btn btn-small" id="prRetry">Retry</button></p>';
    var btn = $('prRetry');
    if (btn) btn.addEventListener('click', loadItems);
  }

  function loadItems() {
    var host = $('prBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="pr-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    var problemId = selectedProblemId();
    if (!problemId) { items = []; renderItems(); return; }
    host.innerHTML = '<p class="pr-state">Loading remediation items…</p>';
    T.req('/api/v1/problems/' + encodeURIComponent(problemId) + '/remediation-items?limit=500')
      .then(function (data) {
        items = Array.isArray(data) ? data : (data.items || []);
        renderItems();
      })
      .catch(function (err) { showError(err, 'load remediation items'); });
  }

  function fillSelects() {
    var sel = $('prProblem');
    if (sel) {
      sel.innerHTML = problems.length
        ? problems.map(function (p) {
            return '<option value="' + T.esc(p.id) + '">' +
              T.esc((p.number ? p.number + ': ' : '') + p.title) + '</option>';
          }).join('')
        : '<option value="">No problems</option>';
    }
    var owner = $('prOwner');
    if (owner) {
      owner.innerHTML = '<option value="">Unassigned</option>' + owners.map(function (u) {
        return '<option value="' + T.esc(u.id) + '">' + T.esc(u.full_name) + '</option>';
      }).join('');
    }
  }

  function load() {
    var host = $('prBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="pr-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="pr-state">Loading problems…</p>';
    Promise.all([
      T.req('/api/v1/problems?limit=500'),
      T.req('/api/v1/users/directory?limit=500').catch(function () { return []; })
    ]).then(function (res) {
      problems = Array.isArray(res[0]) ? res[0] : (res[0].items || []);
      owners = Array.isArray(res[1]) ? res[1] : (res[1].items || []);
      fillSelects();
      loadItems();
    }).catch(function (err) { showError(err, 'load problems'); });
  }

  function wire() {
    var sel = $('prProblem');
    if (sel && !sel.dataset.wired) {
      sel.dataset.wired = '1';
      sel.addEventListener('change', function () { confirmDeleteId = null; loadItems(); });
    }
    var add = $('prAdd');
    if (add && !add.dataset.wired) {
      add.dataset.wired = '1';
      add.addEventListener('click', function () {
        var title = ($('prTitle') || {}).value || '';
        title = title.trim();
        if (!title || !selectedProblemId()) return;
        var body = { title: title };
        var ownerId = ($('prOwner') || {}).value || '';
        if (ownerId) body.owner_id = ownerId;
        var due = ($('prDue') || {}).value || '';
        if (due) body.due_date = due;
        add.disabled = true;
        T.req('/api/v1/problems/' + encodeURIComponent(selectedProblemId()) + '/remediation-items',
          { method: 'POST', body: body })
          .then(function () {
            if ($('prTitle')) $('prTitle').value = '';
            loadItems();
          })
          .catch(function (err) { showError(err, 'add the remediation item'); })
          .then(function () { add.disabled = false; });
      });
    }
    var host = $('prBody');
    if (host && !host.dataset.wired) {
      host.dataset.wired = '1';
      host.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        var problemId = selectedProblemId();
        var toggleId = t.getAttribute('data-pr-toggle');
        var deleteId = t.getAttribute('data-pr-delete');
        var confirmId = t.getAttribute('data-pr-delete-confirm');
        if (t.getAttribute('data-pr-delete-cancel')) {
          confirmDeleteId = null;
          renderItems();
          return;
        }
        if (deleteId) { confirmDeleteId = deleteId; renderItems(); return; }
        if (toggleId) {
          var item = items.filter(function (i) { return i.id === toggleId; })[0];
          if (!item) return;
          T.req('/api/v1/problems/' + encodeURIComponent(problemId) +
            '/remediation-items/' + encodeURIComponent(toggleId),
            { method: 'PATCH', body: { status: item.status === 'done' ? 'open' : 'done' } })
            .then(loadItems)
            .catch(function (err) { showError(err, 'update the remediation item'); });
        }
        if (confirmId) {
          confirmDeleteId = null;
          T.req('/api/v1/problems/' + encodeURIComponent(problemId) +
            '/remediation-items/' + encodeURIComponent(confirmId),
            { method: 'DELETE' })
            .then(loadItems)
            .catch(function (err) { showError(err, 'delete the remediation item'); });
        }
      });
    }
  }

  injectStyles();
  wire();
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLProblemRemediation = { refresh: load };
})();
