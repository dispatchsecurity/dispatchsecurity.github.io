/* ==========================================================================
   NULL ITSM: major incident affected services and outage window
   (late-audit candidate 8).

   CMDB items linked as affected services, plus the recorded
   outage window with computed duration. Linking propagates
   nothing: the CI status is never changed by the incident and
   the incident never moves because of a CI. The outage window
   is recorded by a human; duration is computed from the
   recorded stamps, never measured by NULL, and the panel says
   so. No window recorded does not mean no outage.

   Demo, signed-out, and backend-down modes show no sample rows.
   Reads need incidents:read or incidents:manage; writes need
   incidents:manage and a 403 is surfaced in place. Unlink uses
   an inline two-step confirmation.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';
  var incidents = [];
  var cis = [];
  var links = [];
  var confirmUnlinkId = null;

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-major-incident-services-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-major-incident-services-styles';
    style.textContent =
      '.mis-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.mis-state{margin:0;color:var(--dim)}' +
      '.mis-tools{margin:0 0 10px;display:flex;gap:8px;align-items:end;flex-wrap:wrap}' +
      '.mis-tools label{display:flex;flex-direction:column;gap:4px;font-size:13px}' +
      '.mis-table{width:100%;border-collapse:collapse}' +
      '.mis-table th,.mis-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.mis-badge{display:inline-block;padding:1px 8px;border:1px solid currentColor;border-radius:999px;font-size:12px}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no affected services or outage window are stored here, and no sample rows are shown. Sign in against a live backend to record real impact.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so affected services cannot be loaded. This does not mean none are affected.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and load affected services. This demo view stores none.';
    }
    return 'Loading affected services…';
  }

  function selectedIncident() {
    var sel = $('misIncident');
    var id = sel ? sel.value : '';
    return incidents.filter(function (i) { return i.id === id; })[0] || null;
  }

  function durationText(incident) {
    if (!incident || incident.outage_duration_seconds == null) {
      return 'Duration unavailable until both outage stamps are recorded.';
    }
    var seconds = Number(incident.outage_duration_seconds);
    var hours = Math.floor(seconds / 3600);
    var minutes = Math.round((seconds % 3600) / 60);
    return 'Recorded duration: ' + hours + 'h ' + minutes + 'm (' + seconds +
      ' seconds), computed from the recorded window. NULL did not measure this outage.';
  }

  function toLocalInput(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function renderOutage() {
    var incident = selectedIncident();
    var start = $('misOutageStart');
    var end = $('misOutageEnd');
    var note = $('misOutageNote');
    if (start) start.value = incident ? toLocalInput(incident.outage_started_at) : '';
    if (end) end.value = incident ? toLocalInput(incident.outage_ended_at) : '';
    if (note) {
      note.textContent = incident
        ? durationText(incident) +
          (incident.outage_started_at ? '' : ' No outage window recorded yet; that does not mean there was no outage.')
        : '';
    }
  }

  function renderLinks() {
    var host = $('misBody');
    if (!host) return;
    renderOutage();
    if (!selectedIncident()) {
      host.innerHTML = '<p class="mis-state">No major incidents exist yet, so there are no affected services to record.</p>';
      return;
    }
    if (!links.length) {
      host.innerHTML = '<p class="mis-state">No affected services linked to this incident yet. Link a CMDB item below.</p>';
      return;
    }
    var rows = links.map(function (link) {
      var unlink = confirmUnlinkId === link.id
        ? '<button type="button" class="btn btn-small" data-mis-unlink-confirm="' +
          T.esc(link.id) + '">Confirm unlink</button> ' +
          '<button type="button" class="btn btn-small" data-mis-unlink-cancel="1">Cancel</button>'
        : '<button type="button" class="btn btn-small" data-mis-unlink="' +
          T.esc(link.id) + '">Unlink</button>';
      return '<tr><td>' + T.esc(link.ci_name || 'Configuration item unknown') + '</td>' +
        '<td>' + T.esc(link.ci_type || 'Unknown') + '</td>' +
        '<td><span class="mis-badge">' + T.esc(link.ci_status || 'Unknown') + '</span></td>' +
        '<td>' + unlink + '</td></tr>';
    }).join('');
    host.innerHTML =
      '<div class="tablewrap"><table class="mis-table"><thead><tr>' +
      '<th scope="col">Affected service</th><th scope="col">Type</th>' +
      '<th scope="col">CMDB status</th><th scope="col">Actions</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="mis-note">CMDB status is the status recorded in the CMDB. Linking never changes it.</p>';
  }

  function showError(err, action) {
    var host = $('misBody');
    if (!host) return;
    var status = err && err.status ? Number(err.status) : null;
    var msg = status === 403
      ? 'You do not have permission to ' + action + '. Writing affected services needs incidents:manage. Server said: ' + T.errMessage(err)
      : 'Could not ' + action + '. Server said: ' + T.errMessage(err) +
        ' This does not mean no services are affected.';
    host.innerHTML = '<p class="mis-state" role="alert">' + T.esc(msg) +
      ' <button type="button" class="btn btn-small" id="misRetry">Retry</button></p>';
    var btn = $('misRetry');
    if (btn) btn.addEventListener('click', loadLinks);
  }

  function loadLinks() {
    var host = $('misBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="mis-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    var incident = selectedIncident();
    if (!incident) { links = []; renderLinks(); return; }
    host.innerHTML = '<p class="mis-state">Loading affected services…</p>';
    T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id) +
      '/affected-services?limit=500')
      .then(function (data) {
        links = Array.isArray(data) ? data : (data.items || []);
        renderLinks();
      })
      .catch(function (err) { showError(err, 'load affected services'); });
  }

  function fillSelects() {
    var sel = $('misIncident');
    if (sel) {
      sel.innerHTML = incidents.length
        ? incidents.map(function (i) {
            return '<option value="' + T.esc(i.id) + '">' +
              T.esc(i.title + ' (' + i.status + ')') + '</option>';
          }).join('')
        : '<option value="">No major incidents</option>';
    }
    var ciSel = $('misCi');
    if (ciSel) {
      ciSel.innerHTML = cis.length
        ? cis.map(function (ci) {
            return '<option value="' + T.esc(ci.id) + '">' +
              T.esc(ci.name + ' (' + ci.ci_type + ')') + '</option>';
          }).join('')
        : '<option value="">No CMDB items</option>';
    }
  }

  function load() {
    var host = $('misBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="mis-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="mis-state">Loading major incidents…</p>';
    Promise.all([
      T.req('/api/v1/problems/incidents?limit=500'),
      T.req('/api/v1/cmdb/items?limit=500').catch(function () { return []; })
    ]).then(function (res) {
      incidents = Array.isArray(res[0]) ? res[0] : (res[0].items || []);
      cis = Array.isArray(res[1]) ? res[1] : (res[1].items || []);
      fillSelects();
      loadLinks();
    }).catch(function (err) { showError(err, 'load major incidents'); });
  }

  function refreshIncident(updated) {
    incidents = incidents.map(function (i) {
      return i.id === updated.id ? updated : i;
    });
    renderOutage();
  }

  function wire() {
    var sel = $('misIncident');
    if (sel && !sel.dataset.wired) {
      sel.dataset.wired = '1';
      sel.addEventListener('change', function () { confirmUnlinkId = null; loadLinks(); });
    }
    var linkBtn = $('misLink');
    if (linkBtn && !linkBtn.dataset.wired) {
      linkBtn.dataset.wired = '1';
      linkBtn.addEventListener('click', function () {
        var incident = selectedIncident();
        var ciId = ($('misCi') || {}).value || '';
        if (!incident || !ciId) return;
        linkBtn.disabled = true;
        T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id) +
          '/affected-services',
          { method: 'POST', body: { configuration_item_id: ciId } })
          .then(loadLinks)
          .catch(function (err) { showError(err, 'link the affected service'); })
          .then(function () { linkBtn.disabled = false; });
      });
    }
    var saveBtn = $('misOutageSave');
    if (saveBtn && !saveBtn.dataset.wired) {
      saveBtn.dataset.wired = '1';
      saveBtn.addEventListener('click', function () {
        var incident = selectedIncident();
        if (!incident) return;
        var startVal = ($('misOutageStart') || {}).value || '';
        var endVal = ($('misOutageEnd') || {}).value || '';
        var body = {
          outage_started_at: startVal ? new Date(startVal).toISOString() : null,
          outage_ended_at: endVal ? new Date(endVal).toISOString() : null
        };
        saveBtn.disabled = true;
        T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id),
          { method: 'PATCH', body: body })
          .then(function (updated) { refreshIncident(updated); loadLinks(); })
          .catch(function (err) { showError(err, 'save the outage window'); })
          .then(function () { saveBtn.disabled = false; });
      });
    }
    var host = $('misBody');
    if (host && !host.dataset.wired) {
      host.dataset.wired = '1';
      host.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        var incident = selectedIncident();
        if (!incident) return;
        var unlinkId = t.getAttribute('data-mis-unlink');
        var confirmId = t.getAttribute('data-mis-unlink-confirm');
        if (t.getAttribute('data-mis-unlink-cancel')) {
          confirmUnlinkId = null;
          renderLinks();
          return;
        }
        if (unlinkId) { confirmUnlinkId = unlinkId; renderLinks(); return; }
        if (confirmId) {
          confirmUnlinkId = null;
          T.req('/api/v1/problems/incidents/' + encodeURIComponent(incident.id) +
            '/affected-services/' + encodeURIComponent(confirmId),
            { method: 'DELETE' })
            .then(loadLinks)
            .catch(function (err) { showError(err, 'unlink the affected service'); });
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

  window.NULLMajorIncidentServices = { refresh: load };
})();
