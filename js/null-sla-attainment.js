/* ==========================================================================
   NULL ITSM: SLA attainment by policy and priority
   (late-audit candidate 14).

   Descriptive attainment computed on the server from stamped due
   times, recorded outcomes, and breach records. A leg with no outcome
   counts unevaluated, never met; an overdue leg with no breach record
   yet stays unevaluated and is shown as such. Percent is met over
   evaluated legs and is unavailable when nothing has been evaluated.
   No technician is ranked or named. Viewing needs sla:read plus a
   ticket read permission.

   Demo, signed-out, and backend-down modes show no sample rows.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-sla-attainment-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-sla-attainment-styles';
    style.textContent =
      '.attainment-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.attainment-state{margin:0;color:var(--dim)}' +
      '.attainment-table{width:100%;border-collapse:collapse;margin:0 0 14px}' +
      '.attainment-table th,.attainment-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no attainment is computed here, and no sample rows are shown. Sign in against a live backend to see real service levels.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so attainment cannot be computed. This does not mean targets are being met.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and compute attainment. This demo view stores none.';
    }
    return 'Loading attainment…';
  }

  function percentText(leg) {
    if (leg.attainment_percent === null || leg.attainment_percent === undefined) {
      return 'Unavailable (no evaluated legs)';
    }
    return T.esc(leg.attainment_percent) + '% of ' + T.esc(leg.evaluated) + ' evaluated';
  }

  function legCells(leg) {
    return '<td>' + T.esc(leg.met) + '</td><td>' + T.esc(leg.breached) + '</td><td>' +
      T.esc(leg.unevaluated) +
      (leg.unevaluated_overdue
        ? ' (' + T.esc(leg.unevaluated_overdue) + ' overdue, no outcome or breach record yet)'
        : '') +
      '</td><td>' + percentText(leg) + '</td>';
  }

  function groupTable(title, groups, nameOf) {
    var html = '<h3>' + T.esc(title) + '</h3>';
    if (!groups || !groups.length) {
      return html + '<p class="attainment-state">No SLA-covered tickets in this window, ' +
        'so there is nothing to group. That is not 100 percent attainment.</p>';
    }
    html += '<div class="tablewrap"><table class="attainment-table"><thead><tr>' +
      '<th scope="col">Group</th><th scope="col">Leg</th><th scope="col">Met</th>' +
      '<th scope="col">Breached</th><th scope="col">Unevaluated</th>' +
      '<th scope="col">Attainment</th></tr></thead><tbody>';
    groups.forEach(function (g) {
      html += '<tr><td>' + T.esc(nameOf(g)) + '</td><td>First response</td>' +
        legCells(g.first_response) + '</tr>';
      html += '<tr><td>' + T.esc(nameOf(g)) + '</td><td>Resolution</td>' +
        legCells(g.resolution) + '</tr>';
      html += '<tr><td>' + T.esc(nameOf(g)) + '</td><td>Combined</td>' +
        legCells(g.combined) + '</tr>';
    });
    return html + '</tbody></table></div>';
  }

  function render(data) {
    var host = $('slaAttainmentBody');
    if (!host) return;
    var html = '<p class="attainment-note">Last ' + T.esc(data.window_days) +
      ' days, ' + T.esc(data.tickets_in_window) + ' SLA-covered tickets. ' +
      'A leg is met only when its outcome was recorded at or before the stamped due time ' +
      'with no breach record. Legs with no outcome count unevaluated, never met. ' +
      (data.legs_without_due
        ? T.esc(data.legs_without_due) +
          ' legs carry no stamped due time, so they have no target and are counted nowhere else. '
        : '') +
      'Overall combined attainment: ' + percentText(data.overall.combined) + '.</p>';
    html += groupTable('By policy', data.by_policy, function (g) {
      return g.policy_name || 'No policy recorded';
    });
    html += groupTable('By priority', data.by_priority, function (g) {
      return g.priority || 'unknown';
    });
    host.innerHTML = html;
  }

  function load() {
    var host = $('slaAttainmentBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="attainment-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="attainment-state">Computing attainment…</p>';
    T.req('/api/v1/sla/attainment')
      .then(render)
      .catch(function (err) {
        var status = err && err.status ? Number(err.status) : null;
        var msg = status === 403
          ? 'You do not have permission to view attainment. Viewing needs sla:read plus a ticket read permission. Server said: ' + T.errMessage(err)
          : 'Could not compute attainment. Server said: ' + T.errMessage(err) +
            ' This does not mean targets are being met.';
        host.innerHTML = '<p class="attainment-state" role="alert">' + T.esc(msg) +
          ' <button type="button" class="btn btn-small" id="slaAttainmentRetry">Retry</button></p>';
        var btn = $('slaAttainmentRetry');
        if (btn) btn.addEventListener('click', load);
      });
  }

  injectStyles();
  T.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLSlaAttainment = { refresh: load };
})();
