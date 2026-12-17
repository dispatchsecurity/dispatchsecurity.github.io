/* NULL ITSM: declined and superseded patch exposure queue (Dec 17 audit candidate 6).
   Declined or superseded patches with open findings. Warning only: nothing is reinstated or deployed. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('dpe-styles')) return;
    var style = document.createElement('style');
    style.id = 'dpe-styles';
    style.textContent =
      '.dpe-panel{margin:0 0 14px}.dpe-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.dpe-state{margin:0;color:var(--dim)}' +
      '.dpe-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no declined patch exposure queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the declined patch exposure queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the declined patch exposure queue. This demo view stores none.';
    return 'Loading declined patch exposure queue\u2026';
  }
  function render(data) {
    var host = $('declinedPatchExposureBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.patches_declined && !s.patches_superseded) {
      host.innerHTML = '<p class="dpe-state">No declined or superseded patches recorded yet. That is an empty disposition record, not proof the fleet is patched.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.title) + '</b> (' + T.esc(i.kb_id || 'no KB recorded') +
        ', ' + T.esc(i.severity) + '): ' + T.esc(i.disposition) + ' ' +
        T.esc(i.age_days) + ' days ago, ' + T.esc(i.open_findings) +
        ' open findings' +
        (i.disposition_reason ? ', reason recorded: ' + T.esc(i.disposition_reason) : ', no reason recorded') +
        '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="dpe-copy">' + T.esc(s.patches_declined) + ' declined and ' +
      T.esc(s.patches_superseded) + ' superseded patches; ' +
      T.esc(s.with_open_findings) + ' still have open findings (' +
      T.esc(s.open_findings_total) + ' findings), ' +
      T.esc(s.without_open_findings) + ' have none recorded.</p>' +
      (rows ? '<ul class="dpe-list">' + rows + '</ul>'
        : '<p class="dpe-state">No declined or superseded patch has open findings recorded. That is not proof every endpoint was scanned.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="dpe-state">More items exist, not shown.</p>' : '') +
      '<p class="dpe-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('declinedPatchExposureBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="dpe-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="dpe-state">Loading declined patch exposure queue\u2026</p>';
    T.req('/api/v1/patching/declined-exposure-queue?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the declined patch exposure queue. Viewing needs patching:read. Server said: ' + T.errMessage(err)
        : 'Could not load the declined patch exposure queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="dpe-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="dpeRetry">Retry</button></p>';
      var btn = $('dpeRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLDeclinedPatchExposure = { refresh: load };
})();
