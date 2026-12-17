/* NULL ITSM: scheduled report run health summary (Dec 17 audit candidate 3).
   Active schedules that never ran or last failed, with recorded run denominators. Recipients, error text, and row counts never shown. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('srh-styles')) return;
    var style = document.createElement('style');
    style.id = 'srh-styles';
    style.textContent =
      '.srh-panel{margin:0 0 14px}.srh-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.srh-state{margin:0;color:var(--dim)}' +
      '.srh-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no scheduled report run health summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the scheduled report run health summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the scheduled report run health summary. This demo view stores none.';
    return 'Loading scheduled report run health summary\u2026';
  }
  function render(data) {
    var host = $('scheduleRunHealthBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.schedules_total) {
      host.innerHTML = '<p class="srh-state">No scheduled reports recorded yet, so there is no run health summary. That is an empty schedule record, not a healthy one.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.report_name) + '</b>: ' +
        (i.attention === 'never_run' ? 'active and never run' : 'last recorded run failed') +
        ', schedule ' + T.esc(i.cron_expression) + ' UTC, recorded ' +
        T.esc(i.age_days) + ' days ago.</li>';
    }).join('');
    host.innerHTML =
      '<p class="srh-copy">' + T.esc(s.schedules_active) + ' active and ' +
      T.esc(s.schedules_inactive) + ' inactive schedules; ' +
      T.esc(s.active_never_run) + ' active have never run and ' +
      T.esc(s.active_last_run_failed) + ' last failed. Recorded runs: ' +
      T.esc((s.runs_by_status || {}).success || 0) + ' succeeded and ' +
      T.esc((s.runs_by_status || {}).failed || 0) + ' failed of ' +
      T.esc(s.runs_recorded) + '.</p>' +
      (rows ? '<ul class="srh-list">' + rows + '</ul>'
        : '<p class="srh-state">No active schedule is waiting on a first run or a failed last run.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="srh-state">More attention schedules exist, not shown.</p>' : '') +
      '<p class="srh-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('scheduleRunHealthBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="srh-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="srh-state">Loading scheduled report run health summary\u2026</p>';
    T.req('/api/v1/reports/schedules/run-health?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the scheduled report run health summary. Viewing needs reports:read. Server said: ' + T.errMessage(err)
        : 'Could not load the scheduled report run health summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="srh-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="srhRetry">Retry</button></p>';
      var btn = $('srhRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLScheduleRunHealth = { refresh: load };
})();
