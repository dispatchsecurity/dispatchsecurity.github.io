/* NULL ITSM: major incident duration and comms cadence summary (Dec 16 audit candidate 8).
   Recorded outage windows and comms-log counts. Unrecorded windows are unknown, never zero. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('mid-styles')) return;
    var style = document.createElement('style');
    style.id = 'mid-styles';
    style.textContent =
      '.mid-panel{margin:0 0 14px}.mid-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.mid-state{margin:0;color:var(--dim)}' +
      '.mid-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no major incident duration summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the major incident duration summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the major incident duration summary. This demo view stores none.';
    return 'Loading major incident duration summary\u2026';
  }
  function render(data) {
    var host = $('majorDurationBody');
    if (!host) return;
    if (!data.incidents_total) {
      host.innerHTML = '<p class="mid-state">No major incidents recorded yet.</p>';
      return;
    }
    var recent = data.recent_incidents || {};
    var rows = (recent.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.title) + '</b> (' + T.esc(i.status) + ', ' + T.esc(i.severity) + '): ' +
        (i.recorded_duration_minutes === null ?
          'recorded window ' + T.esc(i.window_state) + ', duration unknown' :
          'recorded duration ' + T.esc(i.recorded_duration_minutes) + ' minutes') +
        '; ' + T.esc(i.comms_entries_recorded) + ' comms entries recorded' +
        (i.comms_per_recorded_outage_hour === null ? '' :
          ', ' + T.esc(i.comms_per_recorded_outage_hour) + ' per recorded outage hour') + '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="mid-copy">' + T.esc(data.incidents_total) + ' major incidents, ' +
      T.esc(data.complete_recorded_windows) + ' with a complete recorded outage window' +
      (data.median_recorded_duration_minutes === null ? '' :
        ', median recorded duration ' + T.esc(data.median_recorded_duration_minutes) + ' minutes') +
      '. ' + T.esc(data.comms_entries_total) + ' comms entries recorded; ' +
      T.esc(data.incidents_with_no_comms_recorded) + ' incidents with none recorded.</p>' +
      '<h3>Recent incidents</h3><ul class="mid-list">' + rows + '</ul>' +
      (recent.truncated ? '<p class="mid-state">More incidents exist, not shown.</p>' : '') +
      '<p class="mid-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('majorDurationBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="mid-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="mid-state">Loading major incident duration summary\u2026</p>';
    T.req('/api/v1/problems/incidents/duration-summary').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the major incident duration summary. Viewing needs incidents:read. Server said: ' + T.errMessage(err)
        : 'Could not load the major incident duration summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="mid-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="midRetry">Retry</button></p>';
      var btn = $('midRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLMajorIncidentDuration = { refresh: load };
})();
