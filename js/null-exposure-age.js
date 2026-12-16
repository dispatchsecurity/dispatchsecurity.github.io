/* ==========================================================================
   NULL ITSM: high-risk software and patch exposure age
   (late-audit candidate 12).

   Computed on the server from stored rows only: open findings joined
   to the CVE/KEV catalog, and missing patch findings joined to their
   patch rows. Unattributed KEV findings group under unknown, never
   guessed. A missing patch release date counts as unknown date, never
   as age zero. Viewing needs vulnerabilities:read and patching:read.

   Demo, signed-out, and backend-down modes show no sample rows.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-exposure-age-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-exposure-age-styles';
    style.textContent =
      '.exposure-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.exposure-state{margin:0;color:var(--dim)}' +
      '.exposure-table{width:100%;border-collapse:collapse;margin:0 0 14px}' +
      '.exposure-table th,.exposure-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no exposure ages are computed here, and no sample rows are shown. Sign in against a live backend to see real findings.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so exposure cannot be computed. This does not mean there is no exposure.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and compute exposure age. This demo view stores none.';
    }
    return 'Loading exposure age…';
  }

  function bucketRows(age) {
    var rows = (age.buckets || []).map(function (b) {
      return '<tr><td>' + T.esc(b.label) + '</td><td>' + T.esc(b.count) + '</td></tr>';
    });
    rows.push('<tr><td>Unknown date</td><td>' + T.esc(age.unknown_date) + '</td></tr>');
    if (age.future_dated) {
      rows.push('<tr><td>Future dated (stored date is after today)</td><td>' +
        T.esc(age.future_dated) + '</td></tr>');
    }
    return rows.join('');
  }

  function ageTable(title, age) {
    return '<h3>' + T.esc(title) + ' (' + T.esc(age.total) + ' missing patch findings)</h3>' +
      '<div class="tablewrap"><table class="exposure-table"><thead><tr>' +
      '<th scope="col">Age</th><th scope="col">Findings</th></tr></thead><tbody>' +
      bucketRows(age) + '</tbody></table></div>';
  }

  function render(data) {
    var host = $('exposureAgeBody');
    if (!host) return;
    var html = '<p class="exposure-note">Computed from stored dates only. ' +
      T.esc(data.open_kev_findings) + ' of ' + T.esc(data.open_findings) +
      ' open findings are in the CISA KEV catalog. ' +
      (data.open_findings_without_catalog
        ? T.esc(data.open_findings_without_catalog) +
          ' open findings have no catalog row, so their KEV membership is unknown, not absent. '
        : '') +
      'Vendor and product come from the catalog row; where the catalog records neither, ' +
      'the finding groups under unknown.</p>';

    html += '<h3>Open KEV findings by vendor and product (' +
      T.esc(data.kev_groups_total) + ' groups)</h3>';
    if (!data.kev_groups || !data.kev_groups.length) {
      html += '<p class="exposure-state">No open KEV findings among the ' +
        T.esc(data.open_findings) + ' open findings. That covers findings whose CVE ' +
        'is in the catalog; it does not prove the fleet is free of exploited software.</p>';
    } else {
      html += '<div class="tablewrap"><table class="exposure-table"><thead><tr>' +
        '<th scope="col">Vendor</th><th scope="col">Product</th><th scope="col">Findings</th>' +
        '<th scope="col">Endpoints</th><th scope="col">CVEs</th></tr></thead><tbody>' +
        data.kev_groups.map(function (g) {
          return '<tr><td>' + T.esc(g.vendor) + '</td><td>' + T.esc(g.product) +
            '</td><td>' + T.esc(g.findings) + '</td><td>' + T.esc(g.endpoints) +
            '</td><td>' + T.esc(g.cves) + '</td></tr>';
        }).join('') +
        '</tbody></table></div>';
      if (data.kev_groups_truncated) {
        html += '<p class="exposure-state">Showing the largest ' + data.kev_groups.length +
          ' of ' + T.esc(data.kev_groups_total) + ' vendor and product groups.</p>';
      }
    }

    html += ageTable('Missing patch age since patch release', data.patch_release_age);
    html += '<p class="exposure-note">Release dates are often absent on scan-derived ' +
      'patch records; those findings count as unknown date above, not as newly released.</p>';
    html += ageTable('Missing patch age since first recorded missing', data.first_recorded_missing_age);
    host.innerHTML = html;
  }

  function load() {
    var host = $('exposureAgeBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="exposure-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="exposure-state">Computing exposure age…</p>';
    T.req('/api/v1/vulnerabilities/exposure-age')
      .then(render)
      .catch(function (err) {
        var status = err && err.status ? Number(err.status) : null;
        var msg = status === 403
          ? 'You do not have permission to view exposure age. Viewing needs vulnerabilities:read and patching:read. Server said: ' + T.errMessage(err)
          : 'Could not compute exposure age. Server said: ' + T.errMessage(err) +
            ' This does not mean there is no exposure.';
        host.innerHTML = '<p class="exposure-state" role="alert">' + T.esc(msg) +
          ' <button type="button" class="btn btn-small" id="exposureAgeRetry">Retry</button></p>';
        var btn = $('exposureAgeRetry');
        if (btn) btn.addEventListener('click', load);
      });
  }

  injectStyles();
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLExposureAge = { refresh: load };
})();
