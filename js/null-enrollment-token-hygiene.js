/* NULL ITSM: enrollment token hygiene summary (Dec 16 audit candidate 14).
   Counts, states, and ages only: token values and hashes are never shown. Nothing is revoked, rotated, or deleted. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('eth-styles')) return;
    var style = document.createElement('style');
    style.id = 'eth-styles';
    style.textContent =
      '.eth-panel{margin:0 0 14px}.eth-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.eth-state{margin:0;color:var(--dim)}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no enrollment token hygiene data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the enrollment token hygiene summary cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the enrollment token hygiene summary. This demo view stores none.';
    return 'Loading enrollment token hygiene summary\u2026';
  }
  function render(data) {
    var host = $('enrollmentTokenHygieneBody');
    if (!host) return;
    var st = data.states || {};
    var ex = data.expiry_buckets || {};
    var age = data.active_age_buckets || {};
    if (!data.tokens_total) {
      host.innerHTML = '<p class="eth-state">No enrollment tokens recorded yet. That is an empty token record, not a hygiene verdict.</p>';
      return;
    }
    var oldest = data.oldest_active_age_seconds == null ? ''
      : ' Oldest active token is ' + Math.round(data.oldest_active_age_seconds / 86400) + ' days old.';
    host.innerHTML =
      '<p class="eth-copy">' + T.esc(data.tokens_total) + ' enrollment tokens recorded: ' +
      T.esc(st.active || 0) + ' active, ' + T.esc(st.expired_unused || 0) +
      ' expired unused, ' + T.esc(st.used || 0) + ' used, ' +
      T.esc(st.revoked || 0) + ' revoked. Expiry across all tokens: ' +
      T.esc(ex.within_24_hours || 0) + ' within 24 hours, ' +
      T.esc(ex.days_2_to_7 || 0) + ' at 2 to 7 days, ' +
      T.esc(ex.days_8_to_30 || 0) + ' at 8 to 30 days, ' +
      T.esc(ex.over_30_days || 0) + ' over 30 days, ' +
      T.esc(ex.already_expired || 0) + ' already expired, ' +
      T.esc(ex.no_expiry_recorded || 0) + ' with no expiry recorded. Active token ages: ' +
      T.esc(age.within_1_day || 0) + ' within 1 day, ' +
      T.esc(age.days_2_to_7 || 0) + ' at 2 to 7 days, ' +
      T.esc(age.days_8_to_30 || 0) + ' at 8 to 30 days, ' +
      T.esc(age.over_30_days || 0) + ' over 30 days.' + T.esc(oldest) + '</p>' +
      '<p class="eth-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('enrollmentTokenHygieneBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="eth-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="eth-state">Loading enrollment token hygiene summary\u2026</p>';
    T.req('/api/v1/endpoints/enrollment-tokens/hygiene-summary').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view enrollment token hygiene. Viewing needs endpoints:manage. Server said: ' + T.errMessage(err)
        : 'Could not load the enrollment token hygiene summary. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="eth-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="ethRetry">Retry</button></p>';
      var btn = $('ethRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLEnrollmentTokenHygiene = { refresh: load };
})();
