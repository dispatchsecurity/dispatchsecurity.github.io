/* NULL ITSM: installed versus licensed reconciliation candidates (Dec 16 audit candidate 12).
   Name-matched installed counts beside recorded license seats. Warning only:
   a match is a candidate to review, never a compliance verdict. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('slr-styles')) return;
    var style = document.createElement('style');
    style.id = 'slr-styles';
    style.textContent =
      '.slr-panel{margin:0 0 14px}.slr-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.slr-state{margin:0;color:var(--dim)}' +
      '.slr-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no reconciliation data is stored here, and no sample rows are shown. Sign in against a live backend to see real candidates.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so reconciliation candidates cannot be loaded. This does not mean there are none.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load reconciliation candidates. This demo view stores none.';
    return 'Loading reconciliation candidates\u2026';
  }
  function warningText(warnings) {
    return (warnings || []).map(function (w) {
      if (w === 'installed_count_exceeds_recorded_seats') return 'installed count exceeds recorded seats, candidate to review';
      if (w === 'expired_license_still_seen_installed') return 'expired license still seen installed, candidate to review';
      return w.replace(/_/g, ' ');
    }).join('; ');
  }
  function render(data) {
    var host = $('softwareLicenseReconBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.licenses_total && !s.installed_products_total) {
      host.innerHTML = '<p class="slr-state">No licenses recorded and no installed software collected yet. ' +
        'That is not a compliance finding.</p><p class="slr-copy">' + T.esc(data.note) + '</p>';
      return;
    }
    var matched = (data.matched_candidates || []).map(function (r) {
      return '<li><b>' + T.esc(r.license_names.join(', ')) + '</b>: installed on ' +
        T.esc(r.installed_endpoint_count) + ' endpoints in collected lists, ' +
        T.esc(r.total_seats_recorded) + ' recorded seats (' +
        T.esc(r.seats_assigned_active) + ' assigned)' +
        (r.license_count > 1 ? ', grouped from ' + T.esc(r.license_count) + ' licenses with the same name' : '') +
        (r.warnings && r.warnings.length ? '. Warning: ' + T.esc(warningText(r.warnings)) + '.' : '.') +
        '</li>';
    }).join('');
    var notSeen = (data.licenses_not_seen_installed || []).map(function (r) {
      return '<li><b>' + T.esc(r.license_names.join(', ')) + '</b>: not seen in collected lists, ' +
        T.esc(r.total_seats_recorded) + ' recorded seats. Installed count unknown, not zero.</li>';
    }).join('');
    var unmatched = data.installed_without_license_match || {};
    host.innerHTML =
      '<p class="slr-copy">' + T.esc(s.matched_candidates) + ' name-matched candidates, ' +
      T.esc(s.candidates_with_warnings) + ' with warnings; ' +
      T.esc(s.license_groups_not_seen_installed) + ' license groups not seen in collected lists; ' +
      T.esc(s.installed_products_without_license_match) + ' installed products with no license name match. ' +
      T.esc(s.endpoints_unknown) + ' endpoints unknown, ' +
      T.esc(s.endpoints_software_truncated) + ' truncated lists, ' +
      T.esc(s.endpoints_software_completeness_unknown) + ' lists of unknown completeness, so installed counts are a floor.</p>' +
      (matched ? '<h3>Matched candidates</h3><ul class="slr-list">' + matched + '</ul>' : '') +
      (notSeen ? '<h3>Licenses not seen installed</h3><ul class="slr-list">' + notSeen + '</ul>' : '') +
      (unmatched.total ? '<p class="slr-state">' + T.esc(unmatched.total) +
        ' installed products have no license name match' +
        (unmatched.truncated ? ' (list truncated in the API response)' : '') + '.</p>' : '') +
      '<p class="slr-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('softwareLicenseReconBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="slr-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="slr-state">Loading reconciliation candidates\u2026</p>';
    T.req('/api/v1/assets/licenses/reconciliation-candidates').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view reconciliation candidates. Viewing needs licenses:read and endpoints:read. Server said: ' + T.errMessage(err)
        : 'Could not load reconciliation candidates. Server said: ' + T.errMessage(err) + ' This does not mean there are none.';
      host.innerHTML = '<p class="slr-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="slrRetry">Retry</button></p>';
      var btn = $('slrRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLSoftwareLicenseReconciliation = { refresh: load };
})();
