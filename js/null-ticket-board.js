/* ==========================================================================
   NULL ITSM: incident task board (late-audit candidate 5).

   Board view of the tickets visible to the caller, grouped by the
   existing ticket statuses only: open, in_progress, pending,
   resolved, closed. There is no On Hold status in NULL and no such
   column is invented. Cards link to ticket detail. Status moves
   use explicit move controls (not drag) and go through the
   existing PATCH /tickets/{id} transition, so its permission and
   visibility rules apply and its errors are surfaced in place; a
   failed move leaves the card where it was.

   Counts come from the loaded visible tickets. The loader pages
   through the visible set up to a safety cap and truncation is
   disclosed when the cap is hit. Demo, signed-out, and
   backend-down modes show no sample cards.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var STATUSES = [
    { key: 'open', label: 'Open' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'pending', label: 'Pending' },
    { key: 'resolved', label: 'Resolved' },
    { key: 'closed', label: 'Closed' },
  ];

  var mode = 'loading';
  var tickets = [];
  var truncated = false;
  var cap = 0;

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-ticket-board-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-ticket-board-styles';
    style.textContent =
      '.tb-panel{margin:0 0 14px}' +
      '.tb-panel h2{margin:0 0 6px}' +
      '.tb-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.tb-state{margin:0 0 10px;color:var(--dim)}' +
      '.tb-msg{margin:0 0 10px}' +
      '.tb-board{display:grid;grid-template-columns:repeat(5,minmax(190px,1fr));gap:10px;overflow-x:auto;padding-bottom:6px}' +
      '.tb-col{border:1px solid var(--border,rgba(0,0,0,.12));border-radius:10px;padding:8px;min-height:120px}' +
      '.tb-col h3{margin:0 0 8px;font-size:13px}' +
      '.tb-card{border:1px solid var(--border,rgba(0,0,0,.12));border-radius:8px;padding:8px;margin:0 0 8px;background:var(--card,transparent)}' +
      '.tb-card a{font-weight:600}' +
      '.tb-meta{margin:4px 0;color:var(--dim);font-size:12px}' +
      '.tb-move{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}' +
      '.tb-move select{max-width:130px}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no ticket board is stored here, and no sample cards are shown. Sign in against a live backend to see real tickets.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so the board cannot be loaded. This does not mean there are no tickets.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and load the ticket board. This demo view stores none.';
    }
    return 'Loading ticket board…';
  }

  function setMsg(text, isError) {
    var msg = $('ticketBoardMsg');
    if (!msg) return;
    msg.textContent = text || '';
    msg.hidden = !text;
    if (isError) msg.setAttribute('role', 'alert');
    else msg.removeAttribute('role');
  }

  function card(t) {
    var options = STATUSES.filter(function (s) { return s.key !== t.status; })
      .map(function (s) {
        return '<option value="' + s.key + '">' + s.label + '</option>';
      }).join('');
    return '<article class="tb-card">' +
      '<a href="' + T.esc(T.ticketUrl(t)) + '">' + T.esc(t.number) + '</a> ' +
      T.esc(t.title) +
      '<p class="tb-meta">' + T.esc(t.priority || '') +
      (t.category ? ' · ' + T.esc(t.category) : '') +
      (t.assignee_id ? ' · ' + T.esc(T.displayName(t.assignee_id)) : ' · Unassigned') +
      '</p>' +
      '<div class="tb-move">' +
      '<label class="sr-only" for="tb-move-' + T.esc(t.id) + '">Move ' +
      T.esc(t.number) + ' to status</label>' +
      '<select class="field" id="tb-move-' + T.esc(t.id) + '" data-tb-select="' +
      T.esc(t.id) + '">' + options + '</select>' +
      '<button type="button" class="btn-ghost" data-tb-move="' + T.esc(t.id) +
      '">Move</button></div></article>';
  }

  function render() {
    var host = $('ticketBoardBody');
    if (!host) return;
    var known = {};
    STATUSES.forEach(function (s) { known[s.key] = true; });
    var unknown = tickets.filter(function (t) { return !known[t.status]; }).length;
    var notes = '';
    if (truncated) {
      notes += '<p class="tb-state">Showing the first ' + tickets.length +
        ' visible tickets (safety cap ' + cap + '); column counts cover the loaded tickets only.</p>';
    }
    if (unknown) {
      notes += '<p class="tb-state">' + unknown + ' loaded ticket' +
        (unknown === 1 ? ' has' : 's have') +
        ' a status outside the five board columns and are not shown as cards.</p>';
    }
    if (!tickets.length) {
      host.innerHTML = notes +
        '<p class="tb-state">No tickets are visible to you yet, so every column is empty.</p>';
      return;
    }
    host.innerHTML = notes + '<div class="tb-board">' + STATUSES.map(function (s) {
      var rows = tickets.filter(function (t) { return t.status === s.key; });
      return '<section class="tb-col" aria-label="' + s.label + ' tickets">' +
        '<h3>' + s.label + ' (' + rows.length + ')</h3>' +
        (rows.length ? rows.map(card).join('')
          : '<p class="tb-state">No ' + s.label.toLowerCase() + ' tickets.</p>') +
        '</section>';
    }).join('') + '</div>';

    host.querySelectorAll('[data-tb-move]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-tb-move');
        var sel = host.querySelector('[data-tb-select="' + id + '"]');
        if (!sel) return;
        var target = sel.value;
        btn.disabled = true;
        setMsg('');
        T.updateTicket(id, { status: target }).then(function (updated) {
          tickets = tickets.map(function (t) {
            return String(t.id) === String(id)
              ? Object.assign({}, t, { status: (updated && updated.status) || target })
              : t;
          });
          render();
          setMsg('Ticket moved to ' + target.replace('_', ' ') + '.');
        }).catch(function (err) {
          btn.disabled = false;
          var status = err && err.status ? Number(err.status) : null;
          setMsg('Move failed' + (status === 403
            ? ': changing status needs ticket update access (tickets:update)'
            : '') + '. Server said: ' + T.errMessage(err) +
            ' The card was not moved.', true);
        });
      });
    });
  }

  function load() {
    var host = $('ticketBoardBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="tb-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="tb-state">Loading ticket board…</p>';
    T.listAllTickets().then(function (result) {
      tickets = result.tickets || [];
      truncated = !!result.truncated;
      cap = result.cap || 0;
      render();
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var msg = status === 403
        ? 'You do not have permission to view the ticket board. Server said: ' + T.errMessage(err)
        : 'Could not load the ticket board. Server said: ' + T.errMessage(err) +
          ' This does not mean there are no tickets.';
      host.innerHTML = '<p class="tb-state" role="alert">' + T.esc(msg) +
        ' <button type="button" class="btn-ghost" id="tbRetry">Retry</button></p>';
      var btn = $('tbRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }

  injectStyles();
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLTicketBoard = { refresh: load };
})();
