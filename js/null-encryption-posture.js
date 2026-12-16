/* ==========================================================================
   NULL ITSM: encryption and USB detection posture
   (night-audit candidate 2).

   Computed on the server from stored endpoints, misconfiguration
   scans, and findings for the five data-security detection checks.
   Detection only: NULL enables no encryption, manages no keys, and
   restricts no USB devices. Passing by absence requires a recorded
   scan on an applicable endpoint with no open finding; unknown-OS,
   unverifiable, and never-scanned endpoints are never passing, and
   accepted-risk or false-positive findings are counted separately.
   Viewing needs endpoints:read.

   Demo, signed-out, and backend-down modes show no sample rows.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-encryption-posture-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-encryption-posture-styles';
    style.textContent =
      '.encpost-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.encpost-state{margin:0;color:var(--dim)}' +
      '.encpost-table{width:100%;border-collapse:collapse;margin:0 0 14px}' +
      '.encpost-table th,.encpost-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no encryption posture is computed here, and no sample rows are shown. Sign in against a live backend to see real scan results.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so encryption posture cannot be computed. This does not mean disks are encrypted.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and compute encryption posture. This demo view stores none.';
    }
    return 'Loading encryption and USB posture…';
  }

  function num(v) { return typeof v === 'number' ? v : 0; }

  function checkRow(c) {
    var denominator = num(c.applicable_endpoints) + ' applicable of ' +
      num(c.enrolled_endpoints) + ' enrolled (' +
      num(c.unknown_os_endpoints) + ' unknown OS, ' +
      num(c.not_applicable_endpoints) + ' not applicable)';
    var unverifiable = num(c.unverifiable) +
      (c.unverifiable_signal === 'none'
        ? ' (no cannot-run signal for this check: passing by absence can include hosts where the state could not be read)'
        : '');
    return '<tr><td><b>' + T.esc(c.label) + '</b><br><span class="mono">' +
      T.esc(c.check_id) + '</span></td>' +
      '<td>' + T.esc(denominator) + '</td>' +
      '<td>' + T.esc(num(c.confirmed_bad)) + '</td>' +
      '<td>' + T.esc(unverifiable) + '</td>' +
      '<td>' + T.esc(num(c.passing_by_absence)) + '</td>' +
      '<td>' + T.esc(num(c.never_scanned)) + '</td>' +
      '<td>' + T.esc(num(c.accepted_risk)) + ' accepted risk, ' +
      T.esc(num(c.false_positive)) + ' false positive, ' +
      T.esc(num(c.remediated_unverified)) + ' remediated unverified' +
      (num(c.scan_recorded_no_checks)
        ? ', ' + T.esc(num(c.scan_recorded_no_checks)) + ' scanned with no checks run'
        : '') +
      '</td></tr>';
  }

  function render(data) {
    var host = $('encryptionPostureBody');
    if (!host) return;
    var summary = data.summary || {};
    var html = '<p class="encpost-note">' + T.esc(data.note || '') + '</p>' +
      '<p class="encpost-note">' + T.esc(num(summary.enrolled_endpoints)) +
      ' enrolled endpoints counted' +
      (num(summary.unenrolled_excluded)
        ? '; ' + T.esc(num(summary.unenrolled_excluded)) + ' unenrolled excluded'
        : '') +
      '. Counts below are endpoints, per check, over the stated denominator.</p>';
    html += '<div class="tablewrap"><table class="encpost-table">' +
      '<thead><tr><th scope="col">Check</th><th scope="col">Denominator</th>' +
      '<th scope="col">Confirmed bad</th><th scope="col">Unverifiable</th>' +
      '<th scope="col">Passing by absence</th><th scope="col">Never scanned</th>' +
      '<th scope="col">Separate states (not passing)</th></tr></thead><tbody>' +
      (data.checks || []).map(checkRow).join('') +
      '</tbody></table></div>';
    host.innerHTML = html;
  }

  function load() {
    var host = $('encryptionPostureBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="encpost-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="encpost-state">Computing encryption and USB posture…</p>';
    T.req('/api/v1/misconfigurations/encryption-posture')
      .then(render)
      .catch(function (err) {
        var status = err && err.status ? Number(err.status) : null;
        var msg = status === 403
          ? 'You do not have permission to view encryption posture. Viewing needs endpoints:read. Server said: ' + T.errMessage(err)
          : 'Could not compute encryption posture. Server said: ' + T.errMessage(err) +
            ' This does not mean disks are encrypted or USB storage is restricted.';
        host.innerHTML = '<p class="encpost-state" role="alert">' + T.esc(msg) +
          ' <button type="button" class="btn btn-small" id="encryptionPostureRetry">Retry</button></p>';
        var btn = $('encryptionPostureRetry');
        if (btn) btn.addEventListener('click', load);
      });
  }

  injectStyles();
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLEncryptionPosture = { refresh: load };
})();
