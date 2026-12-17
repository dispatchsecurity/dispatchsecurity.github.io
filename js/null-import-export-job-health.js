/* NULL ITSM: import and export job health summary (Dec 17 audit candidate 12).
   Recorded jobs by status and age, failed and never-finished listed. Payloads and storage keys never shown. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('iejh-styles')) return;
    var style = document.createElement('style');
    style.id = 'iejh-styles';
    style.textContent =
      '.iejh-panel{margin:0 0 14px}.iejh-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.iejh-state{margin:0;color:var(--dim)}' +
      '.iejh-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no import and export job health summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the import and export job health summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the import and export job health summary. This demo view stores none.';
    return 'Loading import and export job health summary\u2026';
  }
  function render(data) {
    var host = $('importExportJobHealthBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.jobs_total) {
      host.innerHTML = '<p class="iejh-state">No import or export jobs recorded yet, so there is no job record to summarize.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li>' + '<b>' + T.esc(i.kind) + ' ' + T.esc(i.job_type) + '</b>: ' +
        T.esc(i.status) + ' (' + T.esc(i.health_state.replace('_', ' ')) + '), ' +
        T.esc(i.age_days) + ' days old' + '</li>';
    }).join('');
    host.innerHTML =
      '<p class="iejh-copy">' + T.esc(s.jobs_total) + ' recorded jobs (' + T.esc(s.imports_total) +
      ' imports, ' + T.esc(s.exports_total) + ' exports): ' +
      T.esc(s.failed_total) + ' failed, ' + T.esc(s.never_finished_total) +
      ' never finished. Nothing is reprocessed, downloaded, or deleted here.' + '</p>' +
      (rows ? '<ul class="iejh-list">' + rows + '</ul>'
        : '<p class="iejh-state">No failed or never-finished jobs in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="iejh-state">More items exist, not shown.</p>' : '') +
      '<p class="iejh-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('importExportJobHealthBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="iejh-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="iejh-state">Loading import and export job health summary\u2026</p>';
    T.req('/api/v1/reports/import-export-job-health?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the import and export job health summary. Viewing needs imports:read and exports:read. Server said: ' + T.errMessage(err)
        : 'Could not load the import and export job health summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="iejh-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="iejhRetry">Retry</button></p>';
      var btn = $('iejhRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLImportExportJobHealth = { refresh: load };
})();
