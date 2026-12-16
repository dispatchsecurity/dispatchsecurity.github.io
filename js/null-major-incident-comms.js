/* ==========================================================================
   NULL ITSM: major incident stakeholder comms log and responder
   roster (night candidate 7).

   Record-keeping only: NULL sends nothing, pages nobody, and
   propagates no status. Comms entries record what a person sent
   through some other channel, to whom, and when they state they
   sent it, and the panel labels every entry recorded, not sent
   by NULL. The roster records who is on the response and in what
   role; listing someone notifies nobody.

   Demo, signed-out, and backend-down modes show no sample rows.
   Reads need incidents:read or incidents:manage; writes need
   incidents:manage and a 403 is surfaced in place. Deletes and
   roster removals use an inline two-step confirmation.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';
  var incidents = [];
  var members = [];
  var entries = [];
  var responders = [];
  var confirmDeleteEntryId = null;
  var confirmRemoveResponderId = null;

  var ROLE_LABELS = {
    incident_commander: 'Incident commander',
    deputy: 'Deputy',
    communications_lead: 'Communications lead',
    technical_lead: 'Technical lead',
    scribe: 'Scribe',
    stakeholder: 'Stakeholder',
    subject_matter_expert: 'Subject matter expert',
    other: 'Other'
  };
  var CHANNEL_LABELS = {
    email: 'Email',
    chat: 'Chat',
    phone: 'Phone',
    bridge: 'Bridge call',
    status_page: 'Status page',
    in_person: 'In person',
    other: 'Other'
  };

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-major-incident-comms-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-major-incident-comms-styles';
    style.textContent =
      '.mic-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.mic-state{margin:0;color:var(--dim)}' +
      '.mic-tools{margin:0 0 10px;display:flex;gap:8px;align-items:end;flex-wrap:wrap}' +
      '.mic-tools label{display:flex;flex-direction:column;gap:4px;font-size:13px}' +
      '.mic-table{width:100%;border-collapse:collapse}' +
      '.mic-table th,.mic-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.mic-badge{display:inline-block;padding:1px 8px;border:1px solid currentColor;border-radius:999px;font-size:12px}';
    document.head.appendChild(style);
  }

  function nonApiText(what) {
    if (mode === 'demo') {
      return 'Demonstration workspace: no ' + what +
        ' is stored here, and no sample rows are shown. Sign in against a live backend to record real entries.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so ' + what +
        ' cannot be loaded. This does not mean there is none.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and load ' + what +
        '. This demo view stores none.';
    }
    return 'Loading ' + what + '…';
  }

  function selectedIncident() {
    var sel = $('micIncident');
    var id = sel ? sel.value : '';
    return incidents.filter(function (i) { return i.id === id; })[0] || null;
  }

  function renderEntries() {
    var host = $('micBody');
    if (!host) return;
    if (!selectedIncident()) {
      host.innerHTML = '<p class="mic-state">No major incidents exist yet, so there is no comms log to record.</p>';
      return;
    }
    if (!entries.length) {
      host.innerHTML = '<p class="mic-state">No stakeholder communications recorded for this incident yet. Record one below after sending it through your own channel: NULL sends nothing.</p>';
      return;
    }
    var rows = entries.map(function (entry) {
      var del = confirmDeleteEntryId === entry.id
        ? '<button type="button" class="btn btn-small" data-mic-delete-confirm="' +
          T.esc(entry.id) + '">Confirm delete</button> ' +
          '<button type="button" class="btn btn-small" data-mic-delete-cancel="1">Cancel</button>'
        : '<button type="button" class="btn btn-small" data-mic-delete="' +
          T.esc(entry.id) + '">Delete</button>';
      return '<tr><td>' + T.esc(T.fmtDateTime(entry.recorded_sent_at)) +
        '<br><span class="mic-badge">Recorded, not sent by NULL</span></td>' +
        '<td>' + T.esc(CHANNEL_LABELS[entry.channel] || entry.channel) + '</td>' +
        '<td>' + T.esc(entry.audience) + '</td>' +
        '<td>' + T.esc(entry.message) + '</td>' +
        '<td>' + T.esc(entry.recorded_by_name || 'Unknown') + '</td>' +
        '<td>' + del + '</td></tr>';
    }).join('');
    host.innerHTML =
      '<div class="tablewrap"><table class="mic-table"><thead><tr>' +
      '<th scope="col">Recorded sent time</th><th scope="col">Channel</th>' +
      '<th scope="col">Audience</th><th scope="col">Message as recorded</th>' +
      '<th scope="col">Recorded by</th><th scope="col">Actions</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="mic-note">This log records communications people sent elsewhere. It is not a delivery record and NULL sent none of these.</p>';
  }

  function renderResponders() {
    var host = $('mirBody');
    if (!host) return;
    if (!selectedIncident()) {
      host.innerHTML = '<p class="mic-state">No major incidents exist yet, so there is no roster to record.</p>';
      return;
    }
    if (!responders.length) {
      host.innerHTML = '<p class="mic-state">No responders on the roster for this incident yet. Add one below: listing someone pages and notifies nobody.</p>';
      return;
    }
    var rows = responders.map(function (responder) {
      var remove = confirmRemoveResponderId === responder.id
        ? '<button type="button" class="btn btn-small" data-mir-remove-confirm="' +
          T.esc(responder.id) + '">Confirm remove</button> ' +
          '<button type="button" class="btn btn-small" data-mir-remove-cancel="1">Cancel</button>'
        : '<button type="button" class="btn btn-small" data-mir-remove="' +
          T.esc(responder.id) + '">Remove</button>';
      return '<tr><td>' + T.esc(responder.display_name) +
        (responder.user_id ? '' : ' <span class="mic-badge">External, name only</span>') +
        '</td><td>' + T.esc(ROLE_LABELS[responder.role] || responder.role) + '</td>' +
        '<td>' + T.esc(responder.contact_note || 'Not recorded') + '</td>' +
        '<td>' + remove + '</td></tr>';
    }).join('');
    host.innerHTML =
      '<div class="tablewrap"><table class="mic-table"><thead><tr>' +
      '<th scope="col">Responder</th><th scope="col">Role</th>' +
      '<th scope="col">Contact note</th><th scope="col">Actions</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="mic-note">The roster is a record only. NULL pages and notifies nobody on it.</p>';
  }

  function showError(hostId, err, action, retry) {
    var host = $(hostId);
    if (!host) return;
    var status = err && err.status ? Number(err.status) : null;
    var msg = status === 403
      ? 'You do not have permission to ' + action + '. Writing needs incidents:manage. Server said: ' + T.errMessage(err)
      : 'Could not ' + action + '. Server said: ' + T.errMessage(err) +
        ' This does not mean there is none.';
    host.innerHTML = '<p class="mic-state" role="alert">' + T.esc(msg) +
      ' <button type="button" class="btn btn-small" id="' + hostId + 'Retry">Retry</button></p>';
    var btn = $(hostId + 'Retry');
    if (btn) btn.addEventListener('click', retry);
  }

  function loadEntries() {
    var host = $('micBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="mic-state">' + T.esc(nonApiText('the comms log')) + '</p>';
      return;
    }
    var incident = selectedIncident();
    if (!incident) { entries = []; renderEntries(); return; }
    host.innerHTML = '<p class="mic-state">Loading comms log…</p>';
    T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id) +
      '/comms-log?limit=500')
      .then(function (data) {
        entries = Array.isArray(data) ? data : (data.items || []);
        renderEntries();
      })
      .catch(function (err) {
        showError('micBody', err, 'load the comms log', loadEntries);
      });
  }

  function loadResponders() {
    var host = $('mirBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="mic-state">' + T.esc(nonApiText('the responder roster')) + '</p>';
      return;
    }
    var incident = selectedIncident();
    if (!incident) { responders = []; renderResponders(); return; }
    host.innerHTML = '<p class="mic-state">Loading responder roster…</p>';
    T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id) +
      '/responders?limit=500')
      .then(function (data) {
        responders = Array.isArray(data) ? data : (data.items || []);
        renderResponders();
      })
      .catch(function (err) {
        showError('mirBody', err, 'load the responder roster', loadResponders);
      });
  }

  function fillSelects() {
    var sel = $('micIncident');
    if (sel) {
      sel.innerHTML = incidents.length
        ? incidents.map(function (i) {
            return '<option value="' + T.esc(i.id) + '">' +
              T.esc(i.title + ' (' + i.status + ')') + '</option>';
          }).join('')
        : '<option value="">No major incidents</option>';
    }
    var memberSel = $('mirMember');
    if (memberSel) {
      memberSel.innerHTML = '<option value="">External, name only</option>' +
        members.map(function (u) {
          return '<option value="' + T.esc(u.id) + '">' +
            T.esc(u.full_name) + '</option>';
        }).join('');
    }
  }

  function load() {
    if (mode !== 'api') { loadEntries(); loadResponders(); return; }
    var host = $('micBody');
    if (host) host.innerHTML = '<p class="mic-state">Loading major incidents…</p>';
    Promise.all([
      T.req('/api/v1/problems/incidents?limit=500'),
      T.req('/api/v1/users/directory?limit=500').catch(function () { return []; })
    ]).then(function (res) {
      incidents = Array.isArray(res[0]) ? res[0] : (res[0].items || []);
      members = Array.isArray(res[1]) ? res[1] : (res[1].items || []);
      fillSelects();
      loadEntries();
      loadResponders();
    }).catch(function (err) {
      showError('micBody', err, 'load major incidents', load);
      showError('mirBody', err, 'load major incidents', load);
    });
  }

  function wire() {
    var sel = $('micIncident');
    if (sel && !sel.dataset.wired) {
      sel.dataset.wired = '1';
      sel.addEventListener('change', function () {
        confirmDeleteEntryId = null;
        confirmRemoveResponderId = null;
        loadEntries();
        loadResponders();
      });
    }
    var recordBtn = $('micRecord');
    if (recordBtn && !recordBtn.dataset.wired) {
      recordBtn.dataset.wired = '1';
      recordBtn.addEventListener('click', function () {
        var incident = selectedIncident();
        if (!incident) return;
        var sentVal = ($('micSentAt') || {}).value || '';
        var body = {
          channel: ($('micChannel') || {}).value || 'other',
          audience: (($('micAudience') || {}).value || '').trim(),
          message: (($('micMessage') || {}).value || '').trim()
        };
        if (sentVal) body.recorded_sent_at = new Date(sentVal).toISOString();
        if (!body.audience || !body.message) {
          showError('micBody', { detail: 'Audience and message are required.' },
            'record the communication', loadEntries);
          return;
        }
        recordBtn.disabled = true;
        T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id) + '/comms-log',
          { method: 'POST', body: body })
          .then(function () {
            if ($('micAudience')) $('micAudience').value = '';
            if ($('micMessage')) $('micMessage').value = '';
            if ($('micSentAt')) $('micSentAt').value = '';
            loadEntries();
          })
          .catch(function (err) {
            showError('micBody', err, 'record the communication', loadEntries);
          })
          .then(function () { recordBtn.disabled = false; });
      });
    }
    var addBtn = $('mirAdd');
    if (addBtn && !addBtn.dataset.wired) {
      addBtn.dataset.wired = '1';
      addBtn.addEventListener('click', function () {
        var incident = selectedIncident();
        if (!incident) return;
        var body = {
          role: ($('mirRole') || {}).value || 'other',
          contact_note: (($('mirNote') || {}).value || '').trim()
        };
        var memberId = ($('mirMember') || {}).value || '';
        var name = (($('mirName') || {}).value || '').trim();
        if (memberId) body.user_id = memberId;
        if (name) body.display_name = name;
        if (!memberId && !name) {
          showError('mirBody', { detail: 'Pick a member or enter a name.' },
            'add the responder', loadResponders);
          return;
        }
        addBtn.disabled = true;
        T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id) + '/responders',
          { method: 'POST', body: body })
          .then(function () {
            if ($('mirName')) $('mirName').value = '';
            if ($('mirNote')) $('mirNote').value = '';
            loadResponders();
          })
          .catch(function (err) {
            showError('mirBody', err, 'add the responder', loadResponders);
          })
          .then(function () { addBtn.disabled = false; });
      });
    }
    var micHost = $('micBody');
    if (micHost && !micHost.dataset.wired) {
      micHost.dataset.wired = '1';
      micHost.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        var incident = selectedIncident();
        if (!incident) return;
        if (t.getAttribute('data-mic-delete-cancel')) {
          confirmDeleteEntryId = null; renderEntries(); return;
        }
        var deleteId = t.getAttribute('data-mic-delete');
        var confirmId = t.getAttribute('data-mic-delete-confirm');
        if (deleteId) { confirmDeleteEntryId = deleteId; renderEntries(); return; }
        if (confirmId) {
          confirmDeleteEntryId = null;
          T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id) +
            '/comms-log/' + encodeURIComponent(confirmId), { method: 'DELETE' })
            .then(loadEntries)
            .catch(function (err) {
              showError('micBody', err, 'delete the comms entry', loadEntries);
            });
        }
      });
    }
    var mirHost = $('mirBody');
    if (mirHost && !mirHost.dataset.wired) {
      mirHost.dataset.wired = '1';
      mirHost.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        var incident = selectedIncident();
        if (!incident) return;
        if (t.getAttribute('data-mir-remove-cancel')) {
          confirmRemoveResponderId = null; renderResponders(); return;
        }
        var removeId = t.getAttribute('data-mir-remove');
        var confirmId = t.getAttribute('data-mir-remove-confirm');
        if (removeId) { confirmRemoveResponderId = removeId; renderResponders(); return; }
        if (confirmId) {
          confirmRemoveResponderId = null;
          T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id) +
            '/responders/' + encodeURIComponent(confirmId), { method: 'DELETE' })
            .then(loadResponders)
            .catch(function (err) {
              showError('mirBody', err, 'remove the responder', loadResponders);
            });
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

  window.NULLMajorIncidentComms = { refresh: load };
})();
