/* NULL ITSM: CMDB orphan and unlinked CI queue (Dec 16 audit candidate 15).
   CIs with no recorded relationships and no endpoint or asset link, oldest first. Warning only: nothing is merged, linked, changed, or deleted. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('coq-styles')) return;
    var style = document.createElement('style');
    style.id = 'coq-styles';
    style.textContent =
      '.coq-panel{margin:0 0 14px}.coq-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.coq-state{margin:0;color:var(--dim)}' +
      '.coq-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no CMDB orphan queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the CMDB orphan queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the CMDB orphan queue. This demo view stores none.';
    return 'Loading CMDB orphan queue\u2026';
  }
  function render(data) {
    var host = $('cmdbOrphanQueueBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.cis_total) {
      host.innerHTML = '<p class="coq-state">No configuration items recorded yet, so there is no orphan queue. That is an empty CMDB record, not a complete one.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.name) + '</b> (' + T.esc(i.ci_type) + ', ' +
        T.esc(i.status) + '): recorded ' + T.esc(i.age_days) +
        ' days ago, no relationships, no endpoint or asset link' +
        (i.owner_recorded ? ', owner recorded' : ', no owner recorded') + '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="coq-copy">' + T.esc(s.orphans_total) + ' of ' + T.esc(s.cis_total) +
      ' configuration items have no recorded relationships and no endpoint or asset link. ' +
      T.esc(s.relationships_but_no_endpoint_or_asset_link) +
      ' have relationships but no link, ' +
      T.esc(s.endpoint_or_asset_link_but_no_relationships) +
      ' have a link but no relationships, and ' + T.esc(s.linked_and_related) +
      ' have both.</p>' +
      (rows ? '<ul class="coq-list">' + rows + '</ul>'
        : '<p class="coq-state">No orphan configuration items in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="coq-state">More orphan configuration items exist, not shown.</p>' : '') +
      '<p class="coq-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('cmdbOrphanQueueBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="coq-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="coq-state">Loading CMDB orphan queue\u2026</p>';
    T.req('/api/v1/cmdb/orphan-queue?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the CMDB orphan queue. Viewing needs cmdb:read. Server said: ' + T.errMessage(err)
        : 'Could not load the CMDB orphan queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="coq-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="coqRetry">Retry</button></p>';
      var btn = $('coqRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLCmdbOrphanQueue = { refresh: load };
})();
