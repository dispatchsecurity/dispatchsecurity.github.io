/* ==========================================================================
   NULL ITSM: Service operations executive summary
   (night candidate 3).

   Tiered descriptive counts from the server: open major incidents,
   SLA breaches and warnings, change conflicts and blackout
   violations, knowledge gaps, and on-call coverage gaps. There is
   no composite score or grade. A section the caller cannot read is
   omitted by the server and is not shown here at all, never as
   zero. Every count is shown with its denominator and the window
   it covers; the range selector drives the window in days.

   Demo, signed-out, and backend-down modes show no sample figures.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';
  var loadSeq = 0;

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-service-summary-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-service-summary-styles';
    style.textContent =
      '.svc-summary-note{margin:0 0 12px;color:var(--dim);max-width:900px}' +
      '.svc-summary-state{margin:0;color:var(--dim)}' +
      '.svc-summary-grid{display:grid;gap:12px}' +
      '@media (min-width:1000px){.svc-summary-grid{grid-template-columns:1fr 1fr}}' +
      '.svc-summary-card{border:1px solid var(--border);padding:12px 14px}' +
      '.svc-summary-card h3{margin:0 0 8px;font-size:13px;font-weight:700}' +
      '.svc-summary-card p{margin:0 0 6px;font-size:13px;line-height:1.5}' +
      '.svc-summary-card .svc-basis{color:var(--dim);font-size:12px;margin-bottom:0}';
    document.head.appendChild(style);
  }

  function currentDays() {
    var range = $('range');
    var days = range ? parseInt(range.value, 10) : 30;
    return days === 7 || days === 90 ? days : 30;
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demo view: no service operations summary is computed here, and no sample figures are shown. Sign in against a live backend to load recorded counts.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so the service operations summary cannot load. That does not mean there is nothing open.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to load the service operations summary. This demo view stores none.';
    }
    return 'Loading service operations summary…';
  }

  function card(title, lines, basis) {
    var html = '<div class="svc-summary-card"><h3>' + T.esc(title) + '</h3>';
    lines.forEach(function (line) { html += '<p>' + line + '</p>'; });
    if (basis) html += '<p class="svc-basis">' + T.esc(basis) + '</p>';
    return html + '</div>';
  }

  function num(value) { return T.esc(value == null ? 'unavailable' : value); }

  function majorCard(s) {
    var sev = s.open_by_severity || {};
    return card('Major incidents', [
      '<strong>' + num(s.open_count) + ' open</strong> of ' + num(s.denominator) +
        ' recorded (declared ' + num((s.by_status || {}).declared) +
        ', investigating ' + num((s.by_status || {}).investigating) +
        ', mitigating ' + num((s.by_status || {}).mitigating) + ').',
      'Open by severity: critical ' + num(sev.critical) + ', high ' + num(sev.high) +
        ', medium ' + num(sev.medium) + ', low ' + num(sev.low) + '.',
      num(s.declared_in_window) + ' declared and ' + num(s.resolved_in_window) +
        ' resolved in the window.'
    ], s.window_basis);
  }

  function slaCard(s) {
    var c = s.combined || {};
    return card('Service levels', [
      '<strong>' + num(s.breach_records_in_window) + ' breach records</strong> on ' +
        num(s.tickets_with_breach_records_in_window) + ' tickets in the window ' +
        '(first response ' + num((s.breach_records_by_type || {}).first_response) +
        ', resolution ' + num((s.breach_records_by_type || {}).resolution) + ').',
      'Attainment legs: ' + num(c.met) + ' met, ' + num(c.breached) + ' breached, ' +
        num(c.unevaluated) + ' unevaluated of ' + num(c.denominator) +
        ' evaluated, over ' + num(s.tickets_in_window) +
        ' SLA-covered tickets created in the window. Unevaluated is never met.',
      '<strong>' + num(s.warnings_total_legs) + ' warning legs</strong> now: ' +
        num(s.warnings_overdue_legs) + ' overdue and ' + num(s.warnings_at_risk_legs) +
        ' due within ' + num(s.warning_within_minutes) + ' minutes, of ' +
        num(s.open_legs_with_due) + ' open legs with a due time (' +
        T.esc(s.ticket_visibility_scope) + ' ticket scope).'
    ], s.window_basis);
  }

  function changesCard(s) {
    return card('Changes', [
      '<strong>' + num(s.conflict_pairs) + ' conflict pairs</strong> covering ' +
        num(s.changes_in_conflicts) + ' changes in the upcoming window.',
      '<strong>' + num(s.blackout_violations) + ' blackout violations</strong> covering ' +
        num(s.changes_with_blackout_violations) + ' changes and ' +
        num(s.blackouts_with_violations) + ' blackout periods, of ' +
        num(s.active_blackouts_in_window) + ' active blackouts in the window.',
      num(s.denominator) + ' active changes evaluated in the window, of ' +
        num(s.active_changes_total) + ' active changes (' +
        num(s.active_changes_without_complete_window) +
        ' have no complete implementation window and are counted nowhere else). ' +
        'Conflicts and violations are warnings: they block nothing.'
    ], s.window_basis);
  }

  function knowledgeCard(s) {
    return card('Knowledge gaps', [
      '<strong>' + num(s.gap_terms) + ' gap terms</strong> with ' +
        num(s.zero_result_searches) + ' zero-result searches, of ' +
        num(s.denominator) + ' recorded searches (' + num(s.terms_total) +
        ' distinct terms) in the window.',
      num(s.low_result_searches) + ' low-result searches returned 1 or 2 results.' +
        (s.includes_draft_searches
          ? ' Searches recorded with draft visibility are included for your role.'
          : ' Searches recorded with draft visibility are not included for your role.')
    ], s.window_basis);
  }

  function oncallCard(s) {
    return card('On-call coverage', [
      '<strong>' + num(s.gaps_total) + ' coverage gaps</strong> across ' +
        num(s.schedules_with_gaps) + ' schedules in the upcoming window, of ' +
        num(s.denominator) + ' active schedules (' + num(s.schedules_total) +
        ' total, ' + num(s.schedules_inactive) + ' inactive).',
      num(s.schedules_with_no_current_holder) +
        ' active schedules have no current holder.'
    ], s.window_basis);
  }

  var CARDS = {
    major_incidents: majorCard,
    sla: slaCard,
    changes: changesCard,
    knowledge: knowledgeCard,
    oncall: oncallCard
  };

  function render(data) {
    var host = $('serviceSummaryBody');
    if (!host) return;
    var days = data.window && data.window.days;
    var included = Array.isArray(data.included_sections) ? data.included_sections : [];
    var html = '<p class="svc-summary-note">Window: ' + T.esc(days) +
      ' days (UTC). Trailing counts cover the last ' + T.esc(days) +
      ' days; change and on-call counts cover the next ' + T.esc(days) +
      ' days. ' + T.esc(data.note || '') + '</p>';
    if (!included.length) {
      html += '<p class="svc-summary-state">No sections are included for your ' +
        'permissions, so no figures are shown. Sections for modules you cannot ' +
        'read are omitted, not shown as zero.</p>';
      host.innerHTML = html;
      return;
    }
    html += '<div class="svc-summary-grid">';
    included.forEach(function (name) {
      if (CARDS[name] && data[name]) html += CARDS[name](data[name]);
    });
    html += '</div>';
    host.innerHTML = html;
  }

  function load() {
    var host = $('serviceSummaryBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="svc-summary-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    var seq = ++loadSeq;
    var days = currentDays();
    host.innerHTML = '<p class="svc-summary-state">Loading service operations summary for the last ' +
      T.esc(days) + ' days…</p>';
    T.req('/api/v1/analytics/service-operations-summary?days=' + encodeURIComponent(days))
      .then(function (data) {
        if (seq !== loadSeq) return;
        render(data);
      })
      .catch(function (err) {
        if (seq !== loadSeq) return;
        var status = err && err.status ? Number(err.status) : null;
        var msg = status === 403
          ? 'You do not have permission to view the service operations summary. Viewing needs reports:read or reports:manage. Server said: ' + T.errMessage(err)
          : 'The service operations summary could not be loaded. Server said: ' +
            T.errMessage(err) + ' No figures are shown rather than zeros.';
        host.innerHTML = '<p class="svc-summary-state" role="alert">' + T.esc(msg) +
          ' <button type="button" class="btn btn-small" id="serviceSummaryRetry">Retry</button></p>';
        var btn = $('serviceSummaryRetry');
        if (btn) btn.addEventListener('click', load);
      });
  }

  injectStyles();
  var range = $('range');
  if (range) range.addEventListener('change', load);
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLServiceSummary = { refresh: load };
})();
