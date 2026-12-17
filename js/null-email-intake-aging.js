/* NULL ITSM: email intake unconverted aging queue (Dec 17 audit candidate 9).
   Inbound messages with no ticket recorded, oldest first. Nothing is converted or replied to. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('eia-styles')) return;
    var style = document.createElement('style');
    style.id = 'eia-styles';
    style.textContent =
      '.eia-panel{margin:0 0 14px}.eia-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.eia-state{margin:0;color:var(--dim)}' +
      '.eia-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no email intake aging queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the email intake aging queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the email intake aging queue. This demo view stores none.';
    return 'Loading email intake aging queue\u2026';
  }
  function render(data) {
    var host = $('emailIntakeAgingBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.messages_total) {
      host.innerHTML = '<p class="eia-state">No mailbox messages recorded yet, so there is no intake queue.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.subject || '(no subject recorded)') + '</b>: ' +
        T.esc(i.mailbox_name || 'no mailbox recorded') + ', ' + T.esc(i.status) +
        ', ' + T.esc(i.age_days) + ' days old' +
        (i.review_reason ? ', review reason: ' + T.esc(i.review_reason) : '') + '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="eia-copy">' + T.esc(s.unconverted_total) +
      ' inbound messages have no ticket recorded, of ' + T.esc(s.inbound_total) +
      ' inbound recorded; ' + T.esc(s.converted_total) +
      ' converted. Sender addresses and bodies are not shown.</p>' +
      (rows ? '<ul class="eia-list">' + rows + '</ul>'
        : '<p class="eia-state">No unconverted inbound messages in the records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="eia-state">More items exist, not shown.</p>' : '') +
      '<p class="eia-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('emailIntakeAgingBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="eia-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="eia-state">Loading email intake aging queue\u2026</p>';
    T.req('/api/v1/email/intake-aging-queue?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the email intake aging queue. Viewing needs email:read. Server said: ' + T.errMessage(err)
        : 'Could not load the email intake aging queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="eia-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="eiaRetry">Retry</button></p>';
      var btn = $('eiaRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLEmailIntakeAging = { refresh: load };
})();
