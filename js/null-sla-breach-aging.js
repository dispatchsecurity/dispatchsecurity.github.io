/* NULL ITSM: SLA breach aging queue (Dec 17 audit candidate 5).
   Unresolved breach records oldest first. Nothing is acknowledged, resolved, or notified. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('sba-styles')) return;
    var style = document.createElement('style');
    style.id = 'sba-styles';
    style.textContent =
      '.sba-panel{margin:0 0 14px}.sba-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.sba-state{margin:0;color:var(--dim)}' +
      '.sba-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no SLA breach aging queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the SLA breach aging queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the SLA breach aging queue. This demo view stores none.';
    return 'Loading SLA breach aging queue\u2026';
  }
  function render(data) {
    var host = $('slaBreachAgingBody');
    if (!host) return;
    var s = data.summary || {};
    if (!s.breaches_total) {
      host.innerHTML = '<p class="sba-state">No SLA breach records yet, so there is no queue. That is an empty breach record, not proof targets were met.</p>';
      return;
    }
    var rows = (data.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.ticket_number) + ' ' + T.esc(i.ticket_title) +
        '</b>: ' + T.esc(i.breach_type) + ' breach, ' + T.esc(i.status) + ', ' +
        T.esc(i.age_days) + ' days since breached, ' +
        (i.notified ? 'notification recorded' : 'no notification recorded') + '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="sba-copy">' + T.esc(s.unresolved_total) + ' unresolved and ' +
      T.esc(s.breaches_resolved) + ' resolved breach records. Of the unresolved, ' +
      T.esc(s.unresolved_not_notified) + ' have no notification recorded.</p>' +
      (rows ? '<ul class="sba-list">' + rows + '</ul>'
        : '<p class="sba-state">No unresolved breach records.</p>') +
      (data.total > (data.items || []).length
        ? '<p class="sba-state">More items exist, not shown.</p>' : '') +
      '<p class="sba-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('slaBreachAgingBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="sba-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="sba-state">Loading SLA breach aging queue\u2026</p>';
    T.req('/api/v1/sla/breach-aging-queue?limit=100').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the SLA breach aging queue. Viewing needs sla:read. Server said: ' + T.errMessage(err)
        : 'Could not load the SLA breach aging queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="sba-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="sbaRetry">Retry</button></p>';
      var btn = $('sbaRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLSlaBreachAging = { refresh: load };
})();
