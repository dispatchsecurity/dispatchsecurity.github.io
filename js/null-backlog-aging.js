/* NULL ITSM: ticket backlog aging queue (Dec 16 audit candidate 1).
   Age buckets and oldest open tickets over tickets visible to the caller. Nothing is assigned, escalated, or paged. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('bka-styles')) return;
    var style = document.createElement('style');
    style.id = 'bka-styles';
    style.textContent =
      '.bka-panel{margin:0 0 14px}.bka-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.bka-state{margin:0;color:var(--dim)}' +
      '.bka-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no backlog aging queue data is stored here, and no sample rows are shown. Sign in against a live backend to see real data.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so the backlog aging queue cannot be loaded. This does not mean it is empty.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load the backlog aging queue. This demo view stores none.';
    return 'Loading backlog aging queue\u2026';
  }
  function render(data) {
    var host = $('backlogAgingBody');
    if (!host) return;
    var b = data.age_buckets || {};
    var oldest = data.oldest_open || {};
    if (!data.visible_total) {
      host.innerHTML = '<p class="bka-state">No tickets are visible to you yet, so the backlog is empty because nothing is recorded in your view, not because everything is resolved.</p>';
      return;
    }
    var rows = (oldest.items || []).map(function (i) {
      return '<li><b>' + T.esc(i.number) + '</b> ' + T.esc(i.title) + ' (' +
        T.esc(i.status) + ', ' + T.esc(i.priority) + '): ' + T.esc(i.age_days) +
        ' days old, ' + (i.first_response_recorded ? 'first response recorded' : 'no first response recorded') + '.</li>';
    }).join('');
    host.innerHTML =
      '<p class="bka-copy">' + T.esc(data.open_total) + ' open of ' + T.esc(data.visible_total) +
      ' visible tickets (' + T.esc(data.closed_total) + ' resolved or closed, ' +
      T.esc(data.unknown_status_total) + ' unknown status). Age: ' +
      T.esc(b.within_1_day || 0) + ' within 1 day, ' + T.esc(b.days_2_to_3 || 0) +
      ' at 2 to 3 days, ' + T.esc(b.days_4_to_7 || 0) + ' at 4 to 7 days, ' +
      T.esc(b.days_8_to_30 || 0) + ' at 8 to 30 days, ' + T.esc(b.over_30_days || 0) +
      ' over 30 days, ' + T.esc(b.unknown_age || 0) + ' unknown age. ' +
      T.esc(data.unassigned_open) + ' open unassigned, ' +
      T.esc(data.no_first_response_recorded_open) + ' open with no first response recorded.</p>' +
      '<h3>Oldest open tickets</h3>' +
      (rows ? '<ul class="bka-list">' + rows + '</ul>' : '<p class="bka-state">No open tickets with a recorded creation date.</p>') +
      (oldest.truncated ? '<p class="bka-state">More open tickets exist, not shown.</p>' : '') +
      '<p class="bka-copy">' + T.esc(data.note) + '</p>';
  }
  function load() {
    var host = $('backlogAgingBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="bka-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="bka-state">Loading backlog aging queue\u2026</p>';
    T.req('/api/v1/tickets/backlog-aging').then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view the backlog aging queue. Viewing needs a ticket read permission. Server said: ' + T.errMessage(err)
        : 'Could not load the backlog aging queue. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
      host.innerHTML = '<p class="bka-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="bkaRetry">Retry</button></p>';
      var btn = $('bkaRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLBacklogAging = { refresh: load };
})();
