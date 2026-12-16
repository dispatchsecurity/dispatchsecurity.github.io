/* NULL ITSM: structured change risk assessment record (Dec 16 audit candidate 9).
   Stated factors and mitigation only. No score is computed, and recording
   approves and blocks nothing. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  var changes = [];
  var selectedId = null;
  function $(id) { return document.getElementById(id); }
  function injectStyles() {
    if ($('cra-styles')) return;
    var style = document.createElement('style');
    style.id = 'cra-styles';
    style.textContent =
      '.cra-panel{margin:0 0 14px}.cra-copy{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.cra-state{margin:0;color:var(--dim)}' +
      '.cra-tools{margin:0 0 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}' +
      '.cra-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin:0 0 8px}' +
      '.cra-grid label{display:block;font-size:13px;color:var(--dim)}' +
      '.cra-grid select,.cra-grid textarea{width:100%;box-sizing:border-box}' +
      '.cra-list{margin:4px 0 8px;padding-left:18px}';
    document.head.appendChild(style);
  }
  function nonApiText() {
    if (mode === 'demo') return 'Demonstration workspace: no risk assessments are stored here, and no sample rows are shown. Sign in against a live backend to record real assessments.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so risk assessments cannot be loaded. This does not mean none are recorded.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load risk assessments. This demo view stores none.';
    return 'Loading risk assessments\u2026';
  }
  function label(value) { return String(value || 'unknown').replace(/_/g, ' '); }
  function options(values) {
    return values.map(function (v) {
      return '<option value="' + T.esc(v) + '">' + T.esc(label(v)) + '</option>';
    }).join('');
  }
  function renderAssessments(rows) {
    var host = $('changeRiskList');
    if (!host) return;
    if (!rows.length) {
      host.innerHTML = '<p class="cra-state">No risk assessment recorded for this change yet. That is not a low-risk finding.</p>';
      return;
    }
    host.innerHTML = '<ul class="cra-list">' + rows.map(function (r) {
      return '<li><b>' + T.esc(T.fmtDateTime(r.created_at)) + '</b>: blast radius ' +
        T.esc(label(r.blast_radius)) + ', complexity ' + T.esc(label(r.implementation_complexity)) +
        ', rollback ' + T.esc(label(r.rollback_readiness)) + ', testing ' +
        T.esc(label(r.testing_evidence)) +
        (r.factors_note ? '. Factors: ' + T.esc(r.factors_note) : '') +
        (r.mitigation ? '. Mitigation: ' + T.esc(r.mitigation) : '') + '</li>';
    }).join('') + '</ul>';
  }
  function loadAssessments() {
    var host = $('changeRiskList');
    if (!host || !selectedId) return;
    host.innerHTML = '<p class="cra-state">Loading risk assessments\u2026</p>';
    T.req('/api/v1/changes/' + encodeURIComponent(selectedId) + '/risk-assessments')
      .then(renderAssessments)
      .catch(function (err) {
        host.innerHTML = '<p class="cra-state" role="alert">Could not load risk assessments. Server said: ' +
          T.esc(T.errMessage(err)) + ' This does not mean none are recorded.</p>';
      });
  }
  function render() {
    var host = $('changeRiskBody');
    if (!host) return;
    if (!changes.length) {
      host.innerHTML = '<p class="cra-state">No changes recorded yet, so there is nothing to assess.</p>';
      return;
    }
    if (!selectedId) selectedId = changes[0].id;
    var changeOptions = changes.map(function (c) {
      return '<option value="' + T.esc(c.id) + '"' +
        (c.id === selectedId ? ' selected' : '') + '>' +
        T.esc(c.title + ' (' + c.status + ', recorded risk ' + c.risk + ')') +
        '</option>';
    }).join('');
    host.innerHTML =
      '<div class="cra-tools"><label for="craChange">Change</label>' +
      '<select id="craChange" class="field">' + changeOptions + '</select></div>' +
      '<div id="changeRiskList" role="status" aria-live="polite"></div>' +
      '<div class="cra-grid">' +
      '<label>Blast radius<select id="craBlast" class="field">' +
        options(['unknown', 'single_service', 'multiple_services', 'organization_wide']) + '</select></label>' +
      '<label>Implementation complexity<select id="craComplexity" class="field">' +
        options(['unknown', 'low', 'medium', 'high']) + '</select></label>' +
      '<label>Rollback readiness<select id="craRollback" class="field">' +
        options(['unknown', 'tested', 'documented_untested', 'none_recorded']) + '</select></label>' +
      '<label>Testing evidence<select id="craTesting" class="field">' +
        options(['unknown', 'tested', 'partially_tested', 'not_tested']) + '</select></label>' +
      '<label>Risk factors<textarea id="craFactors" rows="3" maxlength="10000"></textarea></label>' +
      '<label>Stated mitigation<textarea id="craMitigation" rows="3" maxlength="10000"></textarea></label>' +
      '</div>' +
      '<div class="cra-tools"><button type="button" class="btn-ghost" id="craRecord">Record assessment</button>' +
      '<span class="cra-state" id="craStatus" role="status" aria-live="polite"></span></div>' +
      '<p class="cra-copy">Recording an assessment computes no score and approves and blocks nothing: ' +
      'the change risk field, status, and approval are unchanged.</p>';
    $('craChange').addEventListener('change', function () {
      selectedId = this.value;
      loadAssessments();
    });
    $('craRecord').addEventListener('click', function () {
      var status = $('craStatus');
      status.textContent = 'Recording\u2026';
      T.req('/api/v1/changes/' + encodeURIComponent(selectedId) + '/risk-assessments', {
        method: 'POST',
        body: {
          blast_radius: $('craBlast').value,
          implementation_complexity: $('craComplexity').value,
          rollback_readiness: $('craRollback').value,
          testing_evidence: $('craTesting').value,
          factors_note: $('craFactors').value,
          mitigation: $('craMitigation').value
        }
      }).then(function () {
        status.textContent = 'Assessment recorded. No score computed; nothing approved or blocked.';
        loadAssessments();
      }).catch(function (err) {
        status.textContent = 'Could not record assessment. Server said: ' + T.errMessage(err);
      });
    });
    loadAssessments();
  }
  function load() {
    var host = $('changeRiskBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="cra-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    host.innerHTML = '<p class="cra-state">Loading changes\u2026</p>';
    T.req('/api/v1/changes?limit=100').then(function (data) {
      changes = Array.isArray(data) ? data : (data.items || []);
      render();
    }).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var text = status === 403
        ? 'You do not have permission to view change risk assessments. Viewing needs changes:read. Server said: ' + T.errMessage(err)
        : 'Could not load changes for risk assessments. Server said: ' + T.errMessage(err) + ' This does not mean there are none.';
      host.innerHTML = '<p class="cra-state" role="alert">' + T.esc(text) +
        ' <button type="button" class="btn-ghost" id="craRetry">Retry</button></p>';
      var btn = $('craRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }
  injectStyles();
  T.whenReady(function (state) { mode = state || 'demo'; load(); });
  window.NULLChangeRiskAssessments = { refresh: load };
})();
