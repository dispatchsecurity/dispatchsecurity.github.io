/* NULL ITSM: request fulfillment task record-keeping (Dec 16 audit candidate 10).
   Tasks recorded against existing service requests. Completing tasks never
   fulfills a request or notifies the requester. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  var requests = [];
  var selectedId = null;
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('rft-styles')) return;
    var style = document.createElement('style');
    style.id = 'rft-styles';
    style.textContent =
      '.rft-panel{margin:0 0 14px}.rft-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.rft-state{margin:0;color:var(--dim)}' +
      '.rft-tools{margin:0 0 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}' +
      '.rft-list{margin:4px 0 8px;padding-left:18px}' +
      '.rft-list li{margin:0 0 6px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no fulfillment tasks are stored here, and no sample rows are shown. Sign in against a live backend to record real tasks.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so fulfillment tasks cannot be loaded. This does not mean none are recorded.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load fulfillment tasks. This demo view stores none.';
    return 'Loading fulfillment tasks\u2026';
  }
  function renderTasks(rows) {
    var host = $('fulfillmentTaskList');
    if (!host) return;
    if (!rows.length) {
      host.innerHTML = '<p class="rft-state">No fulfillment task recorded for this request yet. That does not mean no work is needed.</p>';
      return;
    }
    host.innerHTML = '<ul class="rft-list">' + rows.map(function (t) {
      var statusOptions = ['pending', 'in_progress', 'done', 'skipped'].map(function (s) {
        return '<option value="' + s + '"' + (s === t.status ? ' selected' : '') + '>' +
          s.replace(/_/g, ' ') + '</option>';
      }).join('');
      return '<li><b>' + T.esc(t.title) + '</b> (' + T.esc(t.status.replace(/_/g, ' ')) + ')' +
        (t.description ? ': ' + T.esc(t.description) : '') +
        (t.completed_at ? ' Completed ' + T.esc(T.fmtDateTime(t.completed_at)) + '.' : '') +
        ' <label>Status <select class="field rft-status" data-task-id="' + T.esc(t.id) +
        '" aria-label="Status for ' + T.esc(t.title) + '">' + statusOptions + '</select></label></li>';
    }).join('') + '</ul>';
    Array.prototype.forEach.call(host.querySelectorAll('.rft-status'), function (select) {
      select.addEventListener('change', function () {
        var status = $('rftStatus');
        status.textContent = 'Recording\u2026';
        T.req('/api/v1/requests/' + encodeURIComponent(selectedId) +
          '/fulfillment-tasks/' + encodeURIComponent(select.getAttribute('data-task-id')), {
          method: 'PATCH',
          body: { status: select.value }
        }).then(function () {
          status.textContent = 'Task status recorded. The request itself is unchanged.';
          loadTasks();
        }).catch(function (err) {
          status.textContent = 'Could not record task status. Server said: ' + T.errMessage(err);
          loadTasks();
        });
      });
    });
  }
  function loadTasks() {
    var host = $('fulfillmentTaskList');
    if (!host || !selectedId) return;
    host.innerHTML = '<p class="rft-state">Loading fulfillment tasks\u2026</p>';
    T.req('/api/v1/requests/' + encodeURIComponent(selectedId) + '/fulfillment-tasks')
      .then(renderTasks)
      .catch(function (err) {
        host.innerHTML = '<p class="rft-state" role="alert">Could not load fulfillment tasks. Server said: ' +
          T.esc(T.errMessage(err)) + ' This does not mean none are recorded.</p>';
      });
  }
  function render() {
    var host = $('fulfillmentTasksBody');
    if (!host) return;
    if (!requests.length) {
      host.innerHTML = '<p class="rft-state">No service requests recorded yet, so there is nothing to record tasks against.</p>';
      return;
    }
    if (!selectedId) selectedId = requests[0].id;
    var requestOptions = requests.map(function (r) {
      return '<option value="' + T.esc(r.id) + '"' +
        (r.id === selectedId ? ' selected' : '') + '>' +
        T.esc(r.title + ' (' + r.status + ')') + '</option>';
    }).join('');
    host.innerHTML =
      '<div class="rft-tools"><label for="rftRequest">Service request</label>' +
      '<select id="rftRequest" class="field">' + requestOptions + '</select></div>' +
      '<div id="fulfillmentTaskList" role="status" aria-live="polite"></div>' +
      '<div class="rft-tools"><label for="rftTitle">New task</label>' +
      '<input id="rftTitle" class="field" type="text" maxlength="255" placeholder="Task title">' +
      '<button type="button" class="btn-ghost" id="rftAdd">Record task</button>' +
      '<span class="rft-state" id="rftStatus" role="status" aria-live="polite"></span></div>' +
      '<p class="rft-copy">Record-keeping only: completing every task never fulfills the request, ' +
      'moves its status, or notifies the requester, and nothing is copied from the catalog.</p>';
    $('rftRequest').addEventListener('change', function () {
      selectedId = this.value;
      loadTasks();
    });
    $('rftAdd').addEventListener('click', function () {
      var status = $('rftStatus');
      var title = $('rftTitle').value.trim();
      if (!title) { status.textContent = 'Enter a task title first.'; return; }
      status.textContent = 'Recording\u2026';
      T.req('/api/v1/requests/' + encodeURIComponent(selectedId) + '/fulfillment-tasks', {
        method: 'POST',
        body: { title: title }
      }).then(function () {
        $('rftTitle').value = '';
        status.textContent = 'Task recorded. No requester notification was sent.';
        loadTasks();
      }).catch(function (err) {
        status.textContent = 'Could not record task. Server said: ' + T.errMessage(err);
      });
    });
    loadTasks();
  }
  function load() {
    var host = $('fulfillmentTasksBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="rft-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="rft-state">Loading service requests\u2026</p>';
    T.req('/api/v1/requests?limit=100').then(function (data) {
      requests = Array.isArray(data) ? data : (data.items || []);
      render();
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view fulfillment tasks. Viewing needs requests:read. Server said: ' + T.errMessage(err)
        : 'Could not load service requests for fulfillment tasks. Server said: ' + T.errMessage(err) + ' This does not mean there are none.';
      host.innerHTML = '<p class="rft-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="rftRetry">Retry</button></p>';
      var btn = $('rftRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLRequestFulfillmentTasks = { refresh: load };
})();
