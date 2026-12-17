/* NULL ITSM: ticket survey response summary (Dec 17 audit candidate 15).
   Surveys with recorded response counts and surveys with none, by age. Counts only, no ranking. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('srs-styles')) return;
    var style = document.createElement('style');
    style.id = 'srs-styles';
    style.textContent =
      '.srs-panel{margin:0 0 14px}.srs-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.srs-state{margin:0;color:var(--dim)}' +
      '.srs-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no ticket survey response summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the ticket survey response summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the ticket survey response summary. This demo view stores none.';
    return 'Loading ticket survey response summary\u2026';
  }
  function render(data) {
    var host = $('surveyResponseSummaryBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.surveys_total) {
      host.innerHTML = '<p class="srs-state">No surveys recorded yet, so there is no response record to summarize.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li>' + '<b>' + T.esc(i.name) + '</b>: ' +
        (i.response_count ? T.esc(i.response_count) + ' recorded responses'
          : 'no responses recorded') + ', survey ' + T.esc(i.age_days) + ' days old' + '</li>';
    }).join('');
    host.innerHTML =
      '<p class="srs-copy">' + T.esc(s.surveys_without_responses) + ' of ' + T.esc(s.surveys_total) +
      ' surveys have no responses recorded; ' + T.esc(s.responses_total) +
      ' responses recorded in total. Counts only: no answers, scores, or ranking.' + '</p>' +
      (rows ? '<ul class="srs-list">' + rows + '</ul>'
        : '<p class="srs-state">No surveys in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="srs-state">More items exist, not shown.</p>' : '') +
      '<p class="srs-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('surveyResponseSummaryBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="srs-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="srs-state">Loading ticket survey response summary\u2026</p>';
    T.req('/api/v1/tickets/surveys/response-summary?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the ticket survey response summary. Viewing needs surveys:read or surveys:manage. Server said: ' + T.errMessage(err)
        : 'Could not load the ticket survey response summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="srs-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="srsRetry">Retry</button></p>';
      var btn = $('srsRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLSurveyResponseSummary = { refresh: load };
})();
