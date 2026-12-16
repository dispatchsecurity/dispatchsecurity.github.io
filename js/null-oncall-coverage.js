/* ==========================================================================
   NULL ITSM: on-call coverage gaps and next-holder preview
   (late-audit candidate 6).

   Computed on the server from existing schedules, rotations, and
   overrides over a stated window (default 14 days). Preview only:
   it notifies nobody, pages nobody, and assigns nothing, and the
   panel says so. A schedule with rotation members is covered at
   every instant; a memberless schedule is covered only where an
   override covers it, and the uncovered parts are the gaps.
   Inactive schedules are listed as inactive, not as gaps.

   Demo, signed-out, and backend-down modes show no sample rows.
   Reads need oncall:read or oncall:manage; a 403 is surfaced in
   place with retry.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';
  var windowDays = 14;

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-oncall-coverage-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-oncall-coverage-styles';
    style.textContent =
      '.oc-cov-panel{margin:0 0 14px}' +
      '.oc-cov-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.oc-cov-state{margin:0;color:var(--dim)}' +
      '.oc-cov-tools{margin:0 0 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}' +
      '.oc-cov-table{width:100%;border-collapse:collapse}' +
      '.oc-cov-table th,.oc-cov-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}' +
      '.oc-cov-badge{display:inline-block;padding:1px 8px;border:1px solid currentColor;border-radius:999px;font-size:12px}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no coverage preview is stored here, and no sample rows are shown. Sign in against a live backend to see real schedules.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so coverage cannot be loaded. This does not mean there are no schedules or no gaps.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and load the coverage preview. This demo view stores none.';
    }
    return 'Loading coverage preview…';
  }

  function holderText(holder, kind) {
    if (!holder) return 'None';
    var name = holder.full_name || 'Unknown user';
    if (kind === 'current') {
      return name + ' (' + holder.source + ', until ' +
        T.fmtDateTime(holder.shift_end) + ')';
    }
    return name + ' (' + holder.source + ', from ' +
      T.fmtDateTime(holder.starts_at) + ')';
  }

  function stateText(row) {
    if (row.state === 'schedule_inactive') return 'Inactive';
    if (row.state === 'no_current_holder') return 'No current holder';
    return 'Covered';
  }

  function render(data) {
    var host = $('oncallCoverageBody');
    if (!host) return;
    var s = data.summary || {};
    var w = data.window || {};
    var summary = '<p class="oc-cov-note">' + T.esc(s.schedules_total) +
      ' schedules (' + T.esc(s.schedules_active) + ' active, ' +
      T.esc(s.schedules_inactive) + ' inactive) over the next ' +
      T.esc(w.window_days) + ' days, ' + T.esc(T.fmtDateTime(w.starts_at)) +
      ' to ' + T.esc(T.fmtDateTime(w.ends_at)) + '. ' +
      T.esc(s.schedules_with_gaps) + ' schedules have ' + T.esc(s.gaps_total) +
      ' coverage gaps in that window. Preview only: nobody is notified or paged, and nothing is assigned.</p>';
    if (!data.items || !data.items.length) {
      host.innerHTML = summary +
        '<p class="oc-cov-state">No on-call schedules exist yet, so there is no coverage to preview and no holder to name.</p>';
      return;
    }
    var rows = data.items.map(function (r) {
      var gaps = (r.gaps || []).length
        ? r.gaps.map(function (g) {
            return T.esc(T.fmtDateTime(g.starts_at)) + ' to ' +
              T.esc(T.fmtDateTime(g.ends_at));
          }).join('<br>')
        : (r.is_active ? 'No gaps in window' : 'Inactive, not a gap');
      return '<tr><td>' + T.esc(r.schedule_name) + '</td>' +
        '<td><span class="oc-cov-badge">' + T.esc(stateText(r)) + '</span></td>' +
        '<td>' + T.esc(holderText(r.current_holder, 'current')) + '</td>' +
        '<td>' + T.esc(holderText(r.next_holder, 'next')) + '</td>' +
        '<td>' + gaps + '</td></tr>';
    }).join('');
    var trunc = data.total > data.items.length
      ? '<p class="oc-cov-state">Showing ' + data.items.length + ' of ' + data.total + ' schedules.</p>'
      : '';
    host.innerHTML = summary + trunc +
      '<div class="tablewrap"><table class="oc-cov-table"><thead><tr>' +
      '<th scope="col">Schedule</th><th scope="col">State</th>' +
      '<th scope="col">Current holder</th><th scope="col">Next holder</th>' +
      '<th scope="col">Coverage gaps in window</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function load() {
    var host = $('oncallCoverageBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="oc-cov-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="oc-cov-state">Loading coverage preview…</p>';
    T.req('/api/v1/on-call/coverage-preview?window_days=' + windowDays + '&limit=500')
      .then(render)
      .catch(function (err) {
        var status = err && err.status ? Number(err.status) : null;
        var msg = status === 403
          ? 'You do not have permission to view on-call coverage. Viewing needs on-call read access (oncall:read). Server said: ' + T.errMessage(err)
          : 'Could not load the coverage preview. Server said: ' + T.errMessage(err) +
            ' This does not mean there are no gaps.';
        host.innerHTML = '<p class="oc-cov-state" role="alert">' + T.esc(msg) +
          ' <button type="button" class="btn" id="ocCovRetry">Retry</button></p>';
        var btn = $('ocCovRetry');
        if (btn) btn.addEventListener('click', load);
      });
  }

  function wireWindow() {
    var sel = $('oncallCoverageWindow');
    if (!sel || sel.dataset.wired) return;
    sel.dataset.wired = '1';
    sel.addEventListener('change', function () {
      windowDays = Number(sel.value) || 14;
      load();
    });
  }

  injectStyles();
  wireWindow();
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLOncallCoverage = { refresh: load };
})();
