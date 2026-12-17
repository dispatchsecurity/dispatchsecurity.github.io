/* NULL ITSM: EDR Phase 1 observe-only workspace (Dec 17, 2026).
   Coverage, hunt, endpoint timeline, process relationships, and
   deterministic detections over recorded agent telemetry. Observe
   only: nothing here kills, quarantines, isolates, or claims
   prevention, antivirus protection, or a clean endpoint. Snapshot
   polling can miss short-lived activity. Demo shows no sample rows. */
(function () {
  'use strict';
  var T = window.NULLTickets;
  if (!T) return;
  var mode = 'loading';
  var endpoints = [];

  function $(id) { return document.getElementById(id); }
  function esc(v) { return T.esc(v == null ? '' : v); }
  function when(v) {
    if (!v) return 'not recorded';
    var d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString();
  }
  function stateText(what) {
    if (mode === 'demo') return 'Demonstration workspace: no ' + what + ' data is stored here, and no sample rows are shown. Sign in against a live backend to see real telemetry.';
    if (mode === 'down') return 'The NULL backend is unreachable right now, so ' + what + ' cannot be loaded. This does not mean it is empty or that endpoints are clean.';
    if (mode === 'signedout') return 'Live backend available. Sign in to connect and load ' + what + '. This demo view stores none.';
    return 'Loading ' + what + '...';
  }
  function errorText(what, err) {
    var status = err && err.status ? Number(err.status) : null;
    if (status === 403) {
      return 'You do not have permission to view ' + what + '. Viewing needs edr:read, and managing detections needs edr:manage. Server said: ' + T.errMessage(err);
    }
    return 'Could not load ' + what + '. Server said: ' + T.errMessage(err) + ' This does not mean it is empty.';
  }
  function setBody(id, html) {
    var host = $(id);
    if (host) host.innerHTML = html;
  }
  function emptyOrState(id, what) {
    setBody(id, '<p class="edr-state">' + esc(stateText(what)) + '</p>');
  }

  function eventSummary(e) {
    var parts = [];
    if (e.process_name) parts.push(e.process_name + (e.pid != null ? ' (pid ' + e.pid + ')' : ''));
    if (e.executable_path) parts.push(e.executable_path);
    if (e.remote_address) parts.push('to ' + e.remote_address + ':' + (e.remote_port == null ? '?' : e.remote_port));
    if (e.local_port != null && e.event_type === 'network_listening') parts.push('listening on ' + e.local_port);
    if (e.file_path) parts.push(e.file_path);
    if (e.attributes && e.attributes.hash_unavailable_reason) {
      parts.push('hash unavailable: ' + e.attributes.hash_unavailable_reason);
    }
    if (e.attributes && e.attributes.attribution_unavailable_reason) {
      parts.push('attribution unavailable: ' + e.attributes.attribution_unavailable_reason);
    }
    if (e.attributes && e.attributes.dropped_count) {
      parts.push('dropped ' + e.attributes.dropped_count + ' events');
    }
    return parts.join(' · ') || 'recorded event';
  }
  function eventRows(items) {
    if (!items.length) {
      return '<p class="edr-state">No matching events were recorded. That never means an endpoint is clean: polling can miss short-lived activity, and coverage gaps stay gaps.</p>';
    }
    var rows = items.map(function (e) {
      return '<tr><td class="nowrap">' + esc(when(e.observed_at)) + '</td>' +
        '<td>' + esc(e.hostname || e.endpoint_id) + '</td>' +
        '<td><code>' + esc(e.event_type) + '</code></td>' +
        '<td>' + esc(eventSummary(e)) + '</td></tr>';
    }).join('');
    return '<div class="edr-tablewrap"><table class="edr-table"><thead><tr>' +
      '<th>Observed</th><th>Endpoint</th><th>Event</th><th>Detail</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function totalsLine(data, noun) {
    var shown = (data.items || []).length;
    var line = 'Showing ' + shown + ' of ' + data.total + ' ' + noun + '.';
    if (data.truncated) line += ' Results are truncated by the page limit; narrow the filters to see the rest.';
    return '<p class="edr-copy">' + esc(line) + '</p>';
  }

  function renderCoverage(data) {
    var s = data.summary || {};
    endpoints = data.items || [];
    var select = $('edrEndpointSelect');
    if (select) {
      var current = select.value;
      select.innerHTML = endpoints.map(function (i) {
        return '<option value="' + esc(i.endpoint_id) + '">' + esc(i.hostname) +
          ' (' + esc(i.collector_state.replace(/_/g, ' ')) + ')</option>';
      }).join('');
      if (current) select.value = current;
    }
    if (!s.endpoints_total) {
      setBody('edrCoverageBody',
        '<p class="edr-state">No endpoints recorded yet, so there is no collector coverage to report. ' +
        'Enroll an agent and let it report telemetry. Absence of telemetry is never a clean verdict.</p>');
      return;
    }
    var rows = endpoints.map(function (i) {
      return '<tr><td>' + esc(i.hostname) + '</td>' +
        '<td>' + esc(i.collector_state.replace(/_/g, ' ')) + '</td>' +
        '<td>' + esc(i.platform || 'not reported') + '</td>' +
        '<td class="nowrap">' + esc(when(i.last_upload_at)) + '</td>' +
        '<td>' + esc(i.dropped_count) + ' dropped, ' + esc(i.gap_count) + ' gaps</td>' +
        '<td>' + esc(i.spool_events) + ' queued</td></tr>';
    }).join('');
    var retention = data.retention || {};
    var purge = retention.last_purge
      ? 'Last recorded purge ' + when(retention.last_purge.created_at) + ' deleted ' +
        retention.last_purge.raw_events_deleted + ' raw events and ' +
        retention.last_purge.detections_deleted + ' detections.'
      : 'No retention purge has been recorded yet.';
    setBody('edrCoverageBody',
      '<p class="edr-copy">' + esc(s.reporting) + ' reporting, ' + esc(s.stale) + ' stale, ' +
      esc(s.never_reported) + ' never reported, ' + esc(s.gap_detected) + ' with gaps, ' +
      esc(s.collector_failure) + ' with collector failures, of ' + esc(s.endpoints_total) +
      ' endpoints. ' + esc(data.stored_events) + ' stored events, ' + esc(data.open_detections) +
      ' open detections. Never-reported and stale endpoints are not healthy and not clean.</p>' +
      '<div class="edr-tablewrap"><table class="edr-table"><thead><tr><th>Endpoint</th><th>Collector</th>' +
      '<th>Platform</th><th>Last upload</th><th>Drops and gaps</th><th>Spool</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
      '<p class="edr-copy">Retention: raw events ' + esc(retention.raw_retention_days) +
      ' days, detections ' + esc(retention.detection_retention_days) + ' days. ' + esc(purge) +
      ' ' + esc(retention.audit_note || '') + '</p>' +
      '<p class="edr-copy">' + esc(data.note) + '</p>');
  }

  function loadCoverage() {
    if (mode !== 'api') { emptyOrState('edrCoverageBody', 'EDR coverage'); return Promise.resolve(); }
    setBody('edrCoverageBody', '<p class="edr-state">Loading EDR coverage...</p>');
    return T.req('/api/v1/edr/coverage').then(renderCoverage).catch(function (err) {
      setBody('edrCoverageBody', '<p class="edr-state" role="alert">' + esc(errorText('EDR coverage', err)) + '</p>');
    });
  }

  function huntQuery() {
    var params = new URLSearchParams();
    var fields = [
      ['edrHuntType', 'event_type'], ['edrHuntProcess', 'process_name'],
      ['edrHuntPath', 'executable_path'], ['edrHuntHash', 'sha256'],
      ['edrHuntRemote', 'remote_address'], ['edrHuntPort', 'remote_port']
    ];
    fields.forEach(function (pair) {
      var el = $(pair[0]);
      if (el && el.value.trim()) params.set(pair[1], el.value.trim());
    });
    var from = $('edrHuntFrom');
    var to = $('edrHuntTo');
    if (from && from.value) params.set('observed_from', new Date(from.value).toISOString());
    if (to && to.value) params.set('observed_to', new Date(to.value).toISOString());
    params.set('limit', '100');
    return '/api/v1/edr/events?' + params.toString();
  }
  function loadHunt() {
    if (mode !== 'api') { emptyOrState('edrHuntBody', 'EDR hunt results'); return; }
    setBody('edrHuntBody', '<p class="edr-state">Hunting recorded events...</p>');
    T.req(huntQuery()).then(function (data) {
      setBody('edrHuntBody', totalsLine(data, 'matching events') + eventRows(data.items || []) +
        '<p class="edr-copy">' + esc(data.note) + '</p>');
    }).catch(function (err) {
      setBody('edrHuntBody', '<p class="edr-state" role="alert">' + esc(errorText('EDR hunt results', err)) + '</p>');
    });
  }

  function selectedEndpoint() {
    var select = $('edrEndpointSelect');
    return select && select.value ? select.value : '';
  }
  function loadTimeline() {
    if (mode !== 'api') { emptyOrState('edrTimelineBody', 'the endpoint timeline'); return; }
    var endpointId = selectedEndpoint();
    if (!endpointId) {
      setBody('edrTimelineBody', '<p class="edr-state">No endpoint is available to show a timeline for yet.</p>');
      return;
    }
    setBody('edrTimelineBody', '<p class="edr-state">Loading endpoint timeline...</p>');
    T.req('/api/v1/edr/endpoints/' + encodeURIComponent(endpointId) + '/timeline?limit=200')
      .then(function (data) {
        var detections = (data.detections || []).map(function (d) {
          return '<li><b>' + esc(d.title) + '</b> (' + esc(d.status) + ', ' + esc(d.severity) +
            '): ' + esc(d.explanation) + '</li>';
        }).join('');
        setBody('edrTimelineBody',
          totalsLine(data, 'timeline events for ' + data.endpoint.hostname) +
          eventRows(data.items || []) +
          (detections
            ? '<h4>Detections in this window</h4><ul class="edr-list">' + detections + '</ul>'
            : '<p class="edr-copy">No detections recorded for this endpoint in the window. That is not a clean verdict.</p>') +
          '<p class="edr-copy">' + esc(data.note) + '</p>');
      }).catch(function (err) {
        setBody('edrTimelineBody', '<p class="edr-state" role="alert">' + esc(errorText('the endpoint timeline', err)) + '</p>');
      });
  }

  function loadProcess() {
    if (mode !== 'api') { emptyOrState('edrProcessBody', 'the process view'); return; }
    var endpointId = selectedEndpoint();
    var pidEl = $('edrProcessPid');
    var pid = pidEl ? pidEl.value.trim() : '';
    if (!endpointId || !pid) {
      setBody('edrProcessBody', '<p class="edr-state">Choose an endpoint and enter a recorded PID to see its relationships.</p>');
      return;
    }
    setBody('edrProcessBody', '<p class="edr-state">Loading process relationships...</p>');
    T.req('/api/v1/edr/process?endpoint_id=' + encodeURIComponent(endpointId) +
      '&pid=' + encodeURIComponent(pid)).then(function (data) {
      function rel(list, label) {
        if (!list.length) return '<p class="edr-copy">' + label + ': none recorded. A missing relationship means it was not recorded, not that there was none.</p>';
        return '<p class="edr-copy">' + label + ': ' + list.map(function (r) {
          return esc((r.process_name || 'unknown') + ' (pid ' + r.pid + ')');
        }).join(', ') + '</p>';
      }
      setBody('edrProcessBody',
        rel(data.parents || [], 'Recorded parents') + rel(data.children || [], 'Recorded children') +
        '<h4>Process events</h4>' + eventRows(data.process_events || []) +
        '<h4>Network attributed to this process</h4>' + eventRows(data.network_events || []) +
        '<h4>File events in the same window</h4>' + eventRows(data.file_events_same_window || []) +
        '<p class="edr-copy">' + esc(data.note) + '</p>');
    }).catch(function (err) {
      setBody('edrProcessBody', '<p class="edr-state" role="alert">' + esc(errorText('the process view', err)) + '</p>');
    });
  }

  function detectionRow(d) {
    return '<article class="edr-detection" data-detection-id="' + esc(d.id) + '">' +
      '<h4>' + esc(d.title) + '</h4>' +
      '<p class="edr-copy">' + esc(d.hostname || d.endpoint_id) + ' · ' + esc(d.severity) +
      ' · ' + esc(d.status.replace(/_/g, ' ')) + ' · rule version ' + esc(d.rule_version) +
      (d.mitre_technique ? ' · MITRE ' + esc(d.mitre_technique) : ' · no MITRE technique declared') +
      ' · ' + esc(d.event_count) + ' matched events · last ' + esc(when(d.last_observed_at)) + '</p>' +
      '<p class="edr-copy">' + esc(d.explanation) + '</p>' +
      '<p class="edr-copy">' + esc(d.limitations) + '</p>' +
      '<div class="edr-actions">' +
      '<button type="button" class="null-btn-ghost" data-edr-action="detail">Matched events and notes</button>' +
      '<label>Status <select data-edr-status>' +
      ['open', 'acknowledged', 'resolved', 'false_positive'].map(function (s) {
        return '<option value="' + s + '"' + (d.status === s ? ' selected' : '') + '>' +
          s.replace(/_/g, ' ') + '</option>';
      }).join('') + '</select></label>' +
      '<button type="button" class="null-btn-ghost" data-edr-action="save-status">Save status</button>' +
      '</div><div class="edr-detection-detail" hidden></div></article>';
  }
  function loadDetections() {
    if (mode !== 'api') { emptyOrState('edrDetectionsBody', 'EDR detections'); return; }
    var statusEl = $('edrDetectionStatus');
    var query = '/api/v1/edr/detections?limit=100' +
      (statusEl && statusEl.value ? '&status=' + encodeURIComponent(statusEl.value) : '');
    setBody('edrDetectionsBody', '<p class="edr-state">Loading detections...</p>');
    T.req(query).then(function (data) {
      if (!data.items.length) {
        setBody('edrDetectionsBody',
          '<p class="edr-state">No detections recorded for this filter. That never means endpoints are clean: ' +
          'rules only match recorded telemetry, and polling can miss short-lived activity.</p>');
        return;
      }
      setBody('edrDetectionsBody', totalsLine(data, 'detections') +
        data.items.map(detectionRow).join('') +
        '<p class="edr-copy">A detection creates no incident, pages nobody, and acts on nothing by itself. ' +
        'Linking to an incident or problem is a human decision.</p>');
      wireDetections();
    }).catch(function (err) {
      setBody('edrDetectionsBody', '<p class="edr-state" role="alert">' + esc(errorText('EDR detections', err)) + '</p>');
    });
  }
  function wireDetections() {
    document.querySelectorAll('[data-detection-id]').forEach(function (card) {
      var id = card.getAttribute('data-detection-id');
      var detailHost = card.querySelector('.edr-detection-detail');
      card.querySelector('[data-edr-action="detail"]').addEventListener('click', function () {
        detailHost.hidden = false;
        detailHost.innerHTML = '<p class="edr-state">Loading matched events...</p>';
        T.req('/api/v1/edr/detections/' + encodeURIComponent(id)).then(function (data) {
          var matched = (data.matched_events || []).map(function (m) {
            var s = m.snapshot || {};
            return '<li><code>' + esc(s.event_type) + '</code> ' + esc(when(s.observed_at)) + ': ' +
              esc([s.process_name, s.executable_path, s.file_path,
                s.remote_address ? s.remote_address + ':' + s.remote_port : '']
                .filter(Boolean).join(' · ')) +
              (m.raw_event_purged ? ' (raw event purged by retention; snapshot kept)' : '') + '</li>';
          }).join('');
          var notes = (data.notes || []).map(function (n) {
            return '<li>' + esc(when(n.created_at)) + ': ' + esc(n.body) + '</li>';
          }).join('');
          detailHost.innerHTML =
            '<h5>Matched events</h5><ul class="edr-list">' + matched + '</ul>' +
            '<h5>Notes</h5>' + (notes ? '<ul class="edr-list">' + notes + '</ul>'
              : '<p class="edr-copy">No notes yet.</p>') +
            '<label class="edr-note-label">Add a note ' +
            '<input type="text" data-edr-note maxlength="4000" placeholder="Investigation note"></label>' +
            '<button type="button" class="null-btn-ghost" data-edr-action="add-note">Add note</button>' +
            '<p class="edr-copy" data-edr-note-result></p>';
          detailHost.querySelector('[data-edr-action="add-note"]').addEventListener('click', function () {
            var input = detailHost.querySelector('[data-edr-note]');
            var result = detailHost.querySelector('[data-edr-note-result]');
            if (!input.value.trim()) { result.textContent = 'Write a note first.'; return; }
            T.req('/api/v1/edr/detections/' + encodeURIComponent(id) + '/notes', {
              method: 'POST', body: { body: input.value.trim() }
            }).then(function () {
              result.textContent = 'Note recorded.';
              input.value = '';
            }).catch(function (err) {
              result.textContent = errorText('detection notes', err);
            });
          });
        }).catch(function (err) {
          detailHost.innerHTML = '<p class="edr-state" role="alert">' + esc(errorText('detection detail', err)) + '</p>';
        });
      });
      card.querySelector('[data-edr-action="save-status"]').addEventListener('click', function () {
        var select = card.querySelector('[data-edr-status]');
        T.req('/api/v1/edr/detections/' + encodeURIComponent(id), {
          method: 'PATCH', body: { status: select.value }
        }).then(function () {
          loadDetections();
          loadCoverage();
        }).catch(function (err) {
          detailHost.hidden = false;
          detailHost.innerHTML = '<p class="edr-state" role="alert">' + esc(errorText('detection status', err)) + '</p>';
        });
      });
    });
  }

  function loadRules() {
    if (mode !== 'api') { emptyOrState('edrRulesBody', 'EDR rules'); return; }
    setBody('edrRulesBody', '<p class="edr-state">Loading rules...</p>');
    T.req('/api/v1/edr/rules').then(function (data) {
      if (!data.items.length) {
        setBody('edrRulesBody',
          '<p class="edr-state">No rules recorded yet. Default deterministic rules are created on first ' +
          'telemetry ingest, or by an edr:manage holder from the API. No rules means no detections, not clean endpoints.</p>');
        return;
      }
      var rows = data.items.map(function (r) {
        return '<tr><td>' + esc(r.name) + '</td><td><code>' + esc(r.rule_type) + '</code></td>' +
          '<td>' + esc(r.severity) + '</td><td>v' + esc(r.version) + '</td>' +
          '<td>' + (r.enabled ? 'enabled' : 'disabled') + '</td>' +
          '<td>' + esc(r.mitre_technique || 'not declared') + '</td>' +
          '<td>' + esc(r.description) + '</td></tr>';
      }).join('');
      setBody('edrRulesBody',
        '<div class="edr-tablewrap"><table class="edr-table"><thead><tr><th>Rule</th><th>Type</th>' +
        '<th>Severity</th><th>Version</th><th>State</th><th>MITRE</th><th>What it matches</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div>' +
        '<p class="edr-copy">' + esc(data.note) + '</p>');
    }).catch(function (err) {
      setBody('edrRulesBody', '<p class="edr-state" role="alert">' + esc(errorText('EDR rules', err)) + '</p>');
    });
  }

  function loadAll() {
    var pill = $('edrModePill');
    if (pill) {
      pill.textContent = mode === 'api' ? 'Live telemetry'
        : mode === 'demo' ? 'Demonstration workspace, no telemetry stored'
        : mode === 'down' ? 'Backend unreachable'
        : mode === 'signedout' ? 'Sign in for live telemetry'
        : 'Loading EDR workspace...';
    }
    loadCoverage().then(function () {
      loadHunt();
      loadTimeline();
      loadDetections();
      loadRules();
      if (mode !== 'api') emptyOrState('edrProcessBody', 'the process view');
    });
  }

  function wire() {
    var refresh = $('edrRefresh');
    if (refresh) refresh.addEventListener('click', loadAll);
    var hunt = $('edrHuntRun');
    if (hunt) hunt.addEventListener('click', loadHunt);
    var timeline = $('edrTimelineRun');
    if (timeline) timeline.addEventListener('click', loadTimeline);
    var process = $('edrProcessRun');
    if (process) process.addEventListener('click', loadProcess);
    var detections = $('edrDetectionsRun');
    if (detections) detections.addEventListener('click', loadDetections);
    var select = $('edrEndpointSelect');
    if (select) select.addEventListener('change', loadTimeline);
  }

  wire();
  T.whenReady(function (state) {
    mode = state || 'demo';
    loadAll();
  });
  window.NULLEdr = { refresh: loadAll };
})();
