/* NULL ITSM: patch compliance by endpoint group and OS family (Dec 16 audit candidate 6).
   Recorded missing findings with scanned denominators. No scan evidence is unknown, never compliant. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('pcg-styles')) return;
    var style = document.createElement('style');
    style.id = 'pcg-styles';
    style.textContent =
      '.pcg-panel{margin:0 0 14px}.pcg-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.pcg-state{margin:0;color:var(--dim)}' +
      '.pcg-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no patch compliance summary data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the patch compliance summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the patch compliance summary. This demo view stores none.';
    return 'Loading patch compliance summary\u2026';
  }
  function line(name, r) {
    return '<li><b>' + T.esc(name) + '</b>: ' + T.esc(r.enrolled_endpoints) +
      ' enrolled, ' + T.esc(r.with_completed_scan) + ' with a completed scan, ' +
      T.esc(r.without_scan_evidence_unknown) + ' without scan evidence (unknown), ' +
      T.esc(r.missing_findings_recorded) + ' missing findings recorded on ' +
      T.esc(r.endpoints_with_missing_recorded) + ' endpoints.</li>';
  }
  function render(data) {
    var host = $('patchComplianceBody');
    if (!host) return;
    var fleet = data.fleet || {};
    if (!fleet.enrolled_endpoints) {
      host.innerHTML = '<p class="pcg-state">No enrolled endpoints recorded yet, so there is no patch scan evidence to summarise.</p>';
      return;
    }
    var groups = (data.by_group || []).map(function (g) { return line(g.name, g); }).join('');
    var osRows = (data.by_os_family || []).map(function (o) { return line(o.os_family, o); }).join('');
    host.innerHTML =
      '<p class="pcg-copy">Fleet: ' + T.esc(fleet.enrolled_endpoints) + ' enrolled, ' +
      T.esc(fleet.with_completed_scan) + ' with a completed scan, ' +
      T.esc(fleet.without_scan_evidence_unknown) + ' without scan evidence (unknown, never compliant), ' +
      T.esc(fleet.missing_findings_recorded) + ' missing findings recorded.</p>' +
      '<h3>By endpoint group</h3>' +
      (groups ? '<ul class="pcg-list">' + groups + '</ul>' : '<p class="pcg-state">No endpoint groups recorded yet.</p>') +
      '<h3>By OS family</h3><ul class="pcg-list">' + osRows + '</ul>' +
      '<p class="pcg-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('patchComplianceBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="pcg-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="pcg-state">Loading patch compliance summary\u2026</p>';
    T.req('/api/v1/patching/compliance-by-group').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the patch compliance summary. Viewing needs patching:read. Server said: ' + T.errMessage(err)
        : 'Could not load the patch compliance summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="pcg-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="pcgRetry">Retry</button></p>';
      var btn = $('pcgRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLPatchComplianceGroups = { refresh: load };
})();
