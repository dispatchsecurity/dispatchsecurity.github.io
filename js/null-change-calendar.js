/* ==========================================================================
   NULL ITSM: change maintenance calendar (late-audit candidate 4).

   Read-only month view layering scheduled change windows, blackout
   periods, and conflict or blackout-violation badges from the
   existing endpoints (GET /changes, /changes/conflicts,
   /blackout-periods, /blackout-periods/violations). Display only:
   conflicts and blackouts warn and never block approval,
   scheduling, or execution, and the panel says so. No backend
   change was needed because those endpoints already carry the
   windows and the warning pairs.

   Demo, signed-out, and backend-down modes show no sample events.
   Reads need changes:read; a 403 is surfaced in place with retry.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';
  var data = null;
  var cursor = startOfMonth(new Date());

  function $(id) { return document.getElementById(id); }

  function startOfMonth(d) {
    return new Date(d.getFullYear(), d.getMonth(), 1);
  }

  function injectStyles() {
    if ($('null-change-calendar-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-change-calendar-styles';
    style.textContent =
      '.cal-panel{margin:0 0 14px}' +
      '.cal-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 10px}' +
      '.cal-head h2{margin:0}' +
      '.cal-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.cal-state{margin:0;color:var(--dim)}' +
      '.cal-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}' +
      '.cal-dow{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--dim);padding:0 2px}' +
      '.cal-day{border:1px solid var(--border,rgba(0,0,0,.12));border-radius:8px;min-height:92px;padding:6px;overflow:hidden}' +
      '.cal-day.out{opacity:.45}' +
      '.cal-day.today{outline:2px solid #97ba9c;outline-offset:-2px}' +
      '.cal-num{font-weight:700;font-size:13px;margin:0 0 4px}' +
      '.cal-ev{display:block;font-size:12px;line-height:1.35;margin:0 0 4px;padding:2px 6px;border-radius:6px;background:rgba(151,186,156,.22);color:inherit;text-decoration:none;overflow-wrap:anywhere}' +
      '.cal-ev.blackout{background:rgba(185,45,56,.16)}' +
      '.cal-ev.inactive{opacity:.6}' +
      '.cal-badge{display:inline-block;padding:0 6px;border:1px solid currentColor;border-radius:999px;font-size:11px;margin-left:4px}' +
      '@media (max-width:760px){.cal-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.cal-dow{display:none}}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no change calendar is stored here, and no sample events are shown. Sign in against a live backend to see real windows.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so the calendar cannot be loaded. This does not mean there are no scheduled changes.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and load the change calendar. This demo view stores none.';
    }
    return 'Loading change calendar…';
  }

  function unwrap(d) {
    if (d && !Array.isArray(d) && Array.isArray(d.items)) {
      return { items: d.items, total: typeof d.total === 'number' ? d.total : d.items.length };
    }
    var rows = Array.isArray(d) ? d : [];
    return { items: rows, total: rows.length };
  }

  function load() {
    var host = $('changeCalendarBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="cal-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="cal-state">Loading change calendar…</p>';
    Promise.all([
      T.listChanges(),
      T.req('/api/v1/changes/conflicts?limit=500&include_total=true'),
      T.req('/api/v1/blackout-periods?limit=500&include_total=true'),
      T.req('/api/v1/blackout-periods/violations?limit=500&include_total=true'),
    ]).then(function (parts) {
      data = {
        changes: Array.isArray(parts[0]) ? parts[0] : [],
        conflicts: unwrap(parts[1]),
        blackouts: unwrap(parts[2]),
        violations: unwrap(parts[3]),
      };
      render();
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var msg = status === 403
        ? 'You do not have permission to view the change calendar. Viewing needs change read access (changes:read). Server said: ' + T.errMessage(err)
        : 'Could not load the change calendar. Server said: ' + T.errMessage(err) +
          ' This does not mean there are no scheduled changes.';
      host.innerHTML = '<p class="cal-state" role="alert">' + T.esc(msg) +
        ' <button type="button" class="btn-ghost" id="calRetry">Retry</button></p>';
      var btn = $('calRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }

  function dayKey(d) {
    return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
  }

  function overlapsDay(start, end, dayStart) {
    var dayEnd = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() + 1);
    return start < dayEnd && end > dayStart;
  }

  function render() {
    var host = $('changeCalendarBody');
    var title = $('changeCalendarTitle');
    if (!host || !data) return;
    var monthLabel = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    if (title) title.textContent = 'Maintenance calendar: ' + monthLabel;

    var conflictIds = {};
    data.conflicts.items.forEach(function (p) {
      if (p.change_a) conflictIds[p.change_a.id] = true;
      if (p.change_b) conflictIds[p.change_b.id] = true;
    });
    var violationIds = {};
    data.violations.items.forEach(function (v) {
      if (v.change) violationIds[v.change.id] = true;
    });

    var events = [];
    var unscheduled = 0;
    data.changes.forEach(function (c) {
      var startRaw = c.implementation_window_start || c.scheduled_at;
      var endRaw = c.implementation_window_end || c.scheduled_at;
      var start = startRaw ? new Date(startRaw) : null;
      var end = endRaw ? new Date(endRaw) : null;
      if (!start || isNaN(start.getTime())) { unscheduled += 1; return; }
      if (!end || isNaN(end.getTime()) || end <= start) {
        end = new Date(start.getTime() + 60 * 60 * 1000);
      }
      var badges = '';
      if (conflictIds[c.id]) badges += '<span class="cal-badge">Conflict</span>';
      if (violationIds[c.id]) badges += '<span class="cal-badge">Blackout violation</span>';
      events.push({
        start: start, end: end, kind: 'change',
        html: '<a class="cal-ev" href="null-itsm-ticket-detail.html?type=change&id=' +
          encodeURIComponent(c.number) + '">' + T.esc(c.number) + ' ' + T.esc(c.title) +
          ' (' + T.esc(c.status) + ')' + badges + '</a>',
      });
    });
    data.blackouts.items.forEach(function (b) {
      var start = new Date(b.starts_at);
      var end = new Date(b.ends_at);
      if (isNaN(start.getTime()) || isNaN(end.getTime())) return;
      events.push({
        start: start, end: end, kind: 'blackout',
        html: '<span class="cal-ev blackout' + (b.is_active ? '' : ' inactive') +
          '">Blackout: ' + T.esc(b.name) + (b.is_active ? '' : ' (inactive)') + '</span>',
      });
    });

    var first = startOfMonth(cursor);
    var gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
    var todayKey = dayKey(new Date());
    var cells = '';
    var monthEvents = 0;
    for (var i = 0; i < 42; i += 1) {
      var day = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      var inMonth = day.getMonth() === cursor.getMonth();
      var dayEvents = events.filter(function (e) { return overlapsDay(e.start, e.end, day); });
      if (inMonth) monthEvents += dayEvents.length;
      cells += '<div class="cal-day' + (inMonth ? '' : ' out') +
        (dayKey(day) === todayKey ? ' today' : '') + '">' +
        '<p class="cal-num">' + day.getDate() + '</p>' +
        dayEvents.map(function (e) { return e.html; }).join('') + '</div>';
    }
    var trunc = [];
    [['conflicts', data.conflicts], ['blackout periods', data.blackouts],
     ['blackout violations', data.violations]].forEach(function (pair) {
      if (pair[1].total > pair[1].items.length) {
        trunc.push('Showing the first ' + pair[1].items.length + ' of ' +
          pair[1].total + ' ' + pair[0] + '; badges cover the loaded records only.');
      }
    });
    var empty = monthEvents === 0
      ? '<p class="cal-state">No scheduled change windows or blackout periods fall in ' +
        T.esc(monthLabel) + '.</p>'
      : '';
    var unsched = unscheduled
      ? '<p class="cal-state">' + unscheduled + ' change' + (unscheduled === 1 ? '' : 's') +
        ' have no implementation window or scheduled time and do not appear on the calendar.</p>'
      : '';
    host.innerHTML = empty + unsched +
      (trunc.length ? '<p class="cal-state">' + T.esc(trunc.join(' ')) + '</p>' : '') +
      '<div class="cal-grid" role="grid" aria-label="Change maintenance calendar for ' +
      T.esc(monthLabel) + '">' +
      ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(function (d) {
        return '<div class="cal-dow">' + d + '</div>';
      }).join('') + cells + '</div>';
  }

  function wireNav() {
    [['changeCalendarPrev', -1], ['changeCalendarNext', 1]].forEach(function (pair) {
      var btn = $(pair[0]);
      if (!btn || btn.dataset.wired) return;
      btn.dataset.wired = '1';
      btn.addEventListener('click', function () {
        cursor = new Date(cursor.getFullYear(), cursor.getMonth() + pair[1], 1);
        if (data) render(); else load();
      });
    });
    var today = $('changeCalendarToday');
    if (today && !today.dataset.wired) {
      today.dataset.wired = '1';
      today.addEventListener('click', function () {
        cursor = startOfMonth(new Date());
        if (data) render(); else load();
      });
    }
  }

  injectStyles();
  wireNav();
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLChangeCalendar = { refresh: load };
})();
