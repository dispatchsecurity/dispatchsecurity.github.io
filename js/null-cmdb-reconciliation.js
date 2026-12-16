/* ==========================================================================
   NULL ITSM: CMDB duplicate and reconciliation candidates
   (late-audit candidate 9).

   Computed on the server from CMDB rows and endpoints NULL
   already holds. Warning only: nothing is merged, linked, or
   changed here, no discovery runs, and no credentials are used.
   A human confirms a match and links it through the existing CI
   editor. Endpoint suggestions need endpoints:read on top of
   cmdb:read; without it the server omits them and the panel
   says they are unavailable instead of showing zero.

   Demo, signed-out, and backend-down modes show no sample rows.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-cmdb-reconciliation-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-cmdb-reconciliation-styles';
    style.textContent =
      '.recon-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.recon-state{margin:0;color:var(--dim)}' +
      '.recon-table{width:100%;border-collapse:collapse;margin:0 0 14px}' +
      '.recon-table th,.recon-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.recon-badge{display:inline-block;padding:1px 8px;border:1px solid currentColor;border-radius:999px;font-size:12px;margin:0 4px 4px 0}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no reconciliation candidates are computed here, and no sample rows are shown. Sign in against a live backend to compare real CMDB records.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so candidates cannot be computed. This does not mean there are no duplicates.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and compute reconciliation candidates. This demo view stores none.';
    }
    return 'Loading reconciliation candidates…';
  }

  var REASON_LABEL = {
    same_name: 'Same name',
    same_endpoint: 'Same linked endpoint',
    same_asset: 'Same linked asset',
    same_serial: 'Same recorded serial',
    hostname_matches_ci_name: 'Hostname matches CI name',
    serial_matches_ci_attribute: 'Serial matches CI attribute'
  };

  function reasonsHtml(reasons) {
    return (reasons || []).map(function (r) {
      return '<span class="recon-badge">' + T.esc(REASON_LABEL[r] || r) + '</span>';
    }).join('');
  }

  function ciText(ci) {
    return T.esc(ci.name) + ' (' + T.esc(ci.ci_type) + ', ' + T.esc(ci.status) + ')';
  }

  function render(data) {
    var host = $('reconBody');
    if (!host) return;
    var html = '<p class="recon-note">Warning only: these are candidates for a human to review. ' +
      'Nothing here merges, links, or changes any record, and no discovery ran. ' +
      'Scanned ' + T.esc(data.cis_scanned) + ' configuration items' +
      (data.cis_truncated ? ' (scan capped, more items exist)' : '') + '.</p>';

    html += '<h3>Possible duplicates (' + T.esc(data.duplicate_pairs_total) + ')</h3>';
    if (!data.duplicate_pairs || !data.duplicate_pairs.length) {
      html += '<p class="recon-state">No duplicate candidates found among the scanned items. ' +
        'That covers recorded names, links, and serials only; it does not prove every record is unique.</p>';
    } else {
      html += '<div class="tablewrap"><table class="recon-table"><thead><tr>' +
        '<th scope="col">First item</th><th scope="col">Second item</th><th scope="col">Why flagged</th>' +
        '</tr></thead><tbody>' +
        data.duplicate_pairs.map(function (pair) {
          return '<tr><td>' + ciText(pair.first) + '</td><td>' + ciText(pair.second) +
            '</td><td>' + reasonsHtml(pair.reasons) + '</td></tr>';
        }).join('') +
        '</tbody></table></div>';
      if (data.duplicate_pairs_truncated) {
        html += '<p class="recon-state">Showing the first ' + data.duplicate_pairs.length +
          ' of ' + T.esc(data.duplicate_pairs_total) + ' candidate pairs.</p>';
      }
    }

    html += '<h3>Endpoint match suggestions</h3>';
    if (!data.endpoint_suggestions_available) {
      html += '<p class="recon-state">Unavailable: endpoint suggestions need endpoints:read ' +
        'on top of cmdb:read, so none are shown. Unavailable is not zero suggestions.</p>';
    } else if (!data.endpoint_suggestions || !data.endpoint_suggestions.length) {
      html += '<p class="recon-state">No unlinked endpoint matches an unlinked configuration item ' +
        'by hostname or recorded serial among ' + T.esc(data.endpoints_scanned) +
        ' scanned endpoints' + (data.endpoints_truncated ? ' (scan capped)' : '') + '.</p>';
    } else {
      html += '<p class="recon-note">' + T.esc(data.endpoint_suggestions_total) +
        ' suggestions. Confirm a match yourself, then link it in the CI editor; ' +
        'this panel never links anything.</p>' +
        '<div class="tablewrap"><table class="recon-table"><thead><tr>' +
        '<th scope="col">Endpoint</th><th scope="col">Configuration item</th><th scope="col">Why suggested</th>' +
        '</tr></thead><tbody>' +
        data.endpoint_suggestions.map(function (s) {
          return '<tr><td>' + T.esc(s.endpoint.hostname) + ' (' +
            T.esc(s.endpoint.status) + ')</td><td>' + ciText(s.configuration_item) +
            '</td><td>' + reasonsHtml(s.reasons) + '</td></tr>';
        }).join('') +
        '</tbody></table></div>';
      if (data.endpoint_suggestions_truncated) {
        html += '<p class="recon-state">Showing the first ' + data.endpoint_suggestions.length +
          ' of ' + T.esc(data.endpoint_suggestions_total) + ' suggestions.</p>';
      }
    }
    host.innerHTML = html;
  }

  function load() {
    var host = $('reconBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="recon-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="recon-state">Computing reconciliation candidates…</p>';
    T.req('/api/v1/cmdb/reconciliation-candidates')
      .then(render)
      .catch(function (err) {
        var status = err && err.status ? Number(err.status) : null;
        var msg = status === 403
          ? 'You do not have permission to view reconciliation candidates. Viewing needs cmdb:read. Server said: ' + T.errMessage(err)
          : 'Could not compute reconciliation candidates. Server said: ' + T.errMessage(err) +
            ' This does not mean there are no duplicates.';
        host.innerHTML = '<p class="recon-state" role="alert">' + T.esc(msg) +
          ' <button type="button" class="btn btn-small" id="reconRetry">Retry</button></p>';
        var btn = $('reconRetry');
        if (btn) btn.addEventListener('click', load);
      });
  }

  injectStyles();
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLCmdbReconciliation = { refresh: load };
})();
