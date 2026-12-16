/* NULL ITSM: on-call schedule calendar export (Dec 16 audit candidate 11).
   Read-only ICS of recorded assignments, event times in UTC. The export
   pages nobody. Demo offers no download and shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('oce-styles')) return;
    var style = document.createElement('style');
    style.id = 'oce-styles';
    style.textContent =
      '.oce-panel{margin:0 0 14px}.oce-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.oce-state{margin:0;color:var(--dim)}' +
      '.oce-tools{margin:0 0 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no on-call calendar is stored here, and no sample export is offered. Sign in against a live backend to export recorded assignments.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the on-call calendar cannot be exported. This does not mean there are no schedules.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and export the on-call calendar. This demo view stores none.';
    return 'Loading on-call calendar export\u2026';
  }
  function render() {
    var host = $('oncallCalendarBody');
    if (!host) return;
    host.innerHTML =
      '<div class="oce-tools"><label for="oceDays">Window</label>' +
      '<select id="oceDays" class="field">' +
      '<option value="7">Next 7 days</option>' +
      '<option value="14">Next 14 days</option>' +
      '<option value="28" selected>Next 28 days</option>' +
      '<option value="90">Next 90 days</option></select>' +
      '<button type="button" class="btn-ghost" id="oceDownload">Download ICS</button>' +
      '<span class="oce-state" id="oceStatus" role="status" aria-live="polite"></span></div>' +
      '<p class="oce-copy">Read-only export of recorded assignments. Event times are the recorded ' +
      'instants in UTC; the schedule timezone is a display label only. Inactive schedules and ' +
      'uncovered gaps export no event. This export pages nobody, and the downloaded file does ' +
      'not update when schedules change.</p>';
    $('oceDownload').addEventListener('click', function () {
      var status = $('oceStatus');
      status.textContent = 'Preparing export\u2026';
      T.req('/api/v1/on-call/calendar.ics?days=' + encodeURIComponent($('oceDays').value) + '&format=json')
        .then(function (data) {
          var blob = new Blob([data.ics || ''], { type: 'text/calendar; charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = data.filename || 'null-on-call.ics';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          status.textContent = 'Exported ' + data.events_exported + ' recorded assignment events' +
            (data.events_truncated ? ' (truncated from ' + data.events_total + ')' : '') +
            '. Nobody was paged.';
        })
        .catch(function (err) {
          var code = err && err.status ? Number(err.status) : null;
          status.textContent = code === 403
            ? 'You do not have permission to export the on-call calendar. Export needs oncall:read. Server said: ' + T.errMessage(err)
            : 'Could not export the on-call calendar. Server said: ' + T.errMessage(err);
        });
    });
  }
  function load() {
    var host = $('oncallCalendarBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="oce-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    render();
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLOncallCalendarExport = { refresh: load };
})();
