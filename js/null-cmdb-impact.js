/* NULL ITSM: CMDB dependency impact preview (night candidate
   16). Recorded relationship traversal in both directions; no
   outage or impact inferred, nothing changes. Demo no samples. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('null-cmdb-impact-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-cmdb-impact-styles';
    style.textContent =
      '.imp-panel{margin:0 0 14px}.imp-panel h2{margin:0 0 6px}' +
      '.imp-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.imp-state{margin:0;color:var(--dim)}' +
      '.imp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px}' +
      '.imp-card{border:1px solid var(--border,rgba(0,0,0,.12));border-radius:10px;padding:10px 12px}' +
      '.imp-card h3{margin:0 0 6px;font-size:13px}' +
      '.imp-list{margin:4px 0 8px;padding-left:18px}' +
      '.imp-controls{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 10px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no impact preview is stored here, and no sample items are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the impact preview cannot be loaded. This does not mean there are no relationships.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the impact preview. This demo view stores none.';
    return 'Loading impact preview…';
  }
  function directionCard(title, data, names) {
    var rows = (data.nodes || []).filter(function (n) { return n.depth > 0; })
      .map(function (n) {
        return '<li>' + T.esc(n.name) + ' (' + T.esc(n.ci_type) + ', ' +
          T.esc(n.status) + '), depth ' + T.esc(n.depth) + '.</li>';
      }).join('');
    var edgeRows = (data.edges || []).map(function (e) {
      return '<li>' + T.esc(names[e.source_ci_id] || 'unknown CI') + ' ' +
        T.esc(e.relationship_type) + ' ' +
        T.esc(names[e.target_ci_id] || 'unknown CI') + '.</li>';
    }).join('');
    return '<div class="imp-card"><h3>' + T.esc(title) + '</h3>' +
      '<p class="imp-state">' + T.esc(data.node_count) + ' CIs including the root, ' +
      T.esc(data.edge_count) + ' recorded edges traversed, depth reached ' +
      T.esc(data.depth_reached) + ', ' + T.esc(data.cycle_count) +
      ' edges back into the visited set (cycles).' +
      (data.truncated ? ' Node cap reached: more CIs exist, not shown.' : '') + '</p>' +
      (rows ? '<ul class="imp-list">' + rows + '</ul>'
        : '<p class="imp-state">No recorded edges in this direction. That means none recorded, not that nothing is connected in reality.</p>') +
      (edgeRows ? '<p class="imp-state">Recorded edges:</p><ul class="imp-list">' + edgeRows + '</ul>' : '') +
      '</div>';
  }
  function render(data) {
    var host = $('cmdbImpactResult');
    if (!host) return;
    var names = {};
    [data.outgoing, data.incoming].forEach(function (d) {
      (d.nodes || []).forEach(function (n) { names[n.id] = n.name; });
    });
    host.innerHTML =
      '<p class="imp-copy">Preview for ' + T.esc(data.root.name) + ' (' +
      T.esc(data.root.ci_type) + ', ' + T.esc(data.root.status) +
      '), depth cap ' + T.esc(data.max_depth) + ', node cap ' +
      T.esc(data.node_cap) + '. ' + T.esc(data.note) + '</p><div class="imp-grid">' +
      directionCard('Outgoing: this CI points at', data.outgoing || {}, names) +
      directionCard('Incoming: points at this CI', data.incoming || {}, names) +
      '</div><p class="imp-copy">' + T.esc((data.enforcement || {}).note || '') + '</p>';
  }
  function loadItems() {
    var host = $('cmdbImpactBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="imp-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="imp-state">Loading configuration items…</p>';
    T.req('/api/v1/cmdb/items?limit=200').then(function (items) {
      var list = Array.isArray(items) ? items : (items.items || []);
      if (!list.length) {
        host.innerHTML = '<p class="imp-state">No configuration items recorded yet, so there is nothing to preview. That is an empty CMDB, not proof nothing depends on anything.</p>';
        return;
      }
      var options = list.map(function (i) {
        return '<option value="' + T.esc(i.id) + '">' + T.esc(i.name) +
          ' (' + T.esc(i.ci_type) + ')</option>';
      }).join('');
      host.innerHTML =
        '<div class="imp-controls"><label>Configuration item ' +
        '<select id="cmdbImpactSelect">' + options + '</select></label>' +
        '<button type="button" class="btn-ghost" id="cmdbImpactRun">Preview recorded relationships</button></div>' +
        '<div id="cmdbImpactResult"><p class="imp-state">Choose an item and run the preview. Nothing changes.</p></div>';
      $('cmdbImpactRun').addEventListener('click', function () {
        var id = $('cmdbImpactSelect').value;
        var result = $('cmdbImpactResult');
        result.innerHTML = '<p class="imp-state">Loading preview…</p>';
        T.req('/api/v1/cmdb/items/' + encodeURIComponent(id) + '/impact-preview')
          .then(render)
          .catch(function (err) {
            result.innerHTML = '<p class="imp-state" role="alert">' +
              T.esc('Could not load the preview. Server said: ' + T.errMessage(err)) + '</p>';
          });
      });
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var msg = status === 403
        ? 'You do not have permission to view the impact preview. Viewing needs cmdb:read. Server said: ' + T.errMessage(err)
        : 'Could not load configuration items. Server said: ' + T.errMessage(err) + ' This does not mean there are none.';
      host.innerHTML = '<p class="imp-state" role="alert">' + T.esc(msg) +
        ' <button type="button" class="btn-ghost" id="impRetry">Retry</button></p>';
      var btn = $('impRetry');
      if (btn) btn.addEventListener('click', loadItems);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; loadItems(); });
  window.NULLCmdbImpact = { refresh: loadItems };
})();
