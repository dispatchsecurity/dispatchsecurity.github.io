/* NULL ITSM: GRC evidence freshness summary (Dec 17 audit candidate 10).
   Controls with no evidence first, then oldest evidence. No compliance verdict is computed. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('gef-styles')) return;
    var style = document.createElement('style');
    style.id = 'gef-styles';
    style.textContent =
      '.gef-panel{margin:0 0 14px}.gef-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.gef-state{margin:0;color:var(--dim)}' +
      '.gef-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no GRC evidence freshness summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the GRC evidence freshness summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the GRC evidence freshness summary. This demo view stores none.';
    return 'Loading GRC evidence freshness summary\u2026';
  }
  function render(data) {
    var host = $('grcEvidenceFreshnessBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.controls_total) {
      host.innerHTML = '<p class="gef-state">No GRC controls recorded yet, so there is no evidence record to summarize.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      var age = i.freshness_state === 'no_evidence' ? 'no evidence recorded'
        : i.freshness_state === 'age_unknown' ? 'evidence recorded, collected time unknown'
        : 'latest evidence ' + T.esc(i.evidence_age_days) + ' days old';
      return '<li><b>' + T.esc(i.code) + ' ' + T.esc(i.title) + '</b>: ' + age +
        ' (' + T.esc(i.evidence_count) + ' evidence records).</li>';
    }).join('');
    var e = s.exceptions_by_state || {};
    host.innerHTML =
      '<p class="gef-copy">' + T.esc(s.controls_without_evidence) + ' of ' +
      T.esc(s.controls_total) + ' controls have no evidence recorded. Exceptions: ' +
      T.esc(e.active || 0) + ' active, ' + T.esc(e.expired || 0) + ' expired, ' +
      T.esc(e.revoked || 0) + ' revoked; ' +
      T.esc(s.exceptions_expiring_within_30_days) +
      ' active exceptions expire within 30 days. No compliance verdict is computed.</p>' +
      (rows ? '<ul class="gef-list">' + rows + '</ul>'
        : '<p class="gef-state">No controls in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="gef-state">More items exist, not shown.</p>' : '') +
      '<p class="gef-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('grcEvidenceFreshnessBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="gef-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="gef-state">Loading GRC evidence freshness summary\u2026</p>';
    T.req('/api/v1/grc/evidence-freshness?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the GRC evidence freshness summary. Viewing needs compliance:read. Server said: ' + T.errMessage(err)
        : 'Could not load the GRC evidence freshness summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="gef-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="gefRetry">Retry</button></p>';
      var btn = $('gefRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLGrcEvidenceFreshness = { refresh: load };
})();
