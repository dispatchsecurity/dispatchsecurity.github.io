/* NULL ITSM: knowledge stale and feedback triage queue (night
   candidate 17). Descriptive age buckets, not-helpful queue, and
   unmatched searches. Nothing is approved, published, archived, or
   edited here. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('null-knowledge-triage-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-knowledge-triage-styles';
    style.textContent =
      '.kbt-panel{margin:0 0 14px}.kbt-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.kbt-state{margin:0;color:var(--dim)}' +
      '.kbt-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no knowledge triage data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the triage queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the triage queue. This demo view stores none.';
    return 'Loading knowledge triage queue…';
  }
  function render(data) {
    var host = $('knowledgeTriageBody');
    if (!host) return;
    if (!data.articles_total && !data.unmatched_searches.terms_total) {
      host.innerHTML = '<p class="kbt-state">No articles or unmatched searches recorded yet, ' +
        'so the triage queue is empty because nothing is recorded, not because everything is current.</p>';
      return;
    }
    var b = data.age_buckets || {};
    var s = data.by_status || {};
    var stale = data.stale_published || {};
    var fb = data.feedback || {};
    var gaps = data.unmatched_searches || {};
    var staleRows = (stale.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.title) + '</b> (' + T.esc(i.category) + '): last updated ' +
        T.esc(i.age_days) + ' days ago, ' + T.esc(i.view_count) + ' views.</li>';
    }).join('');
    var fbRows = (fb.not_helpful_queue || []).map(function (i) {
      return '<li><b>' + T.esc(i.title) + '</b> (' + T.esc(i.status) + '): ' +
        T.esc(i.not_helpful_count) + ' not helpful, ' + T.esc(i.helpful_count) + ' helpful.</li>';
    }).join('');
    var gapRows = (gaps.items || []).map(function (g) {
      return '<li>' + T.esc(g.query) + ': ' + T.esc(g.count) + ' zero-result searches.</li>';
    }).join('');
    host.innerHTML =
      '<p class="kbt-copy">' + T.esc(data.articles_total) + ' visible articles: ' +
      T.esc(s.published || 0) + ' published, ' + T.esc(s.draft || 0) + ' draft, ' +
      T.esc(s.archived || 0) + ' archived. Age by last update: ' +
      T.esc(b.within_30_days || 0) + ' within 30 days, ' + T.esc(b.days_31_to_90 || 0) +
      ' at 31 to 90 days, ' + T.esc(b.days_91_to_180 || 0) + ' at 91 to 180 days, ' +
      T.esc(b.over_180_days || 0) + ' over 180 days, ' + T.esc(b.unknown_age || 0) +
      ' unknown age. ' + T.esc(data.age_basis) + '</p>' +
      '<h3>Stale published articles</h3><p class="kbt-copy">' + T.esc(stale.total || 0) +
      ' published articles not updated in over ' + T.esc(stale.threshold_days) + ' days.</p>' +
      (staleRows ? '<ul class="kbt-list">' + staleRows + '</ul>'
        : '<p class="kbt-state">None recorded past the threshold.</p>') +
      (stale.truncated ? '<p class="kbt-state">More stale articles exist, not shown.</p>' : '') +
      '<h3>Not-helpful feedback queue</h3><p class="kbt-copy">' +
      T.esc(fb.not_helpful_total || 0) + ' not-helpful and ' + T.esc(fb.helpful_total || 0) +
      ' helpful ratings recorded on visible articles.</p>' +
      (fbRows ? '<ul class="kbt-list">' + fbRows + '</ul>'
        : '<p class="kbt-state">No not-helpful feedback recorded.</p>') +
      (fb.truncated ? '<p class="kbt-state">More articles with not-helpful feedback exist, not shown.</p>' : '') +
      '<h3>Unmatched searches</h3><p class="kbt-copy">' + T.esc(gaps.terms_total || 0) +
      ' terms with zero results in the last ' + T.esc(gaps.window_days) + ' days.</p>' +
      (gapRows ? '<ul class="kbt-list">' + gapRows + '</ul>'
        : '<p class="kbt-state">No zero-result searches recorded in the window.</p>') +
      (gaps.truncated ? '<p class="kbt-state">More unmatched terms exist, not shown.</p>' : '') +
      '<p class="kbt-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('knowledgeTriageBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="kbt-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="kbt-state">Loading knowledge triage queue…</p>';
    T.req('/api/v1/knowledge/triage-queue').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the knowledge triage queue. Viewing needs knowledge:read. Server said: ' + T.errMessage(err)
        : 'Could not load the knowledge triage queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="kbt-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="kbtRetry">Retry</button></p>';
      var btn = $('kbtRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLKnowledgeTriage = { refresh: load };
})();
