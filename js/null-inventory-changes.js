/* ==========================================================================
   NULL ITSM: endpoint inventory change view (night candidate 8).

   Latest stored inventory record compared with the previous one.
   One record means history is unknown, not no changes. Missing or
   unreadable sections are unknown. Software and service removals
   are conclusive only when the latest list was complete, and
   additions only when the previous list was complete: possible
   changes are labelled as possible with the reason.

   Demo, signed-out, and backend-down modes show no sample
   changes. Viewing collects and changes nothing. Reads need
   endpoints:read and a 403 is surfaced in place.
   ========================================================================== */
(function () {
  'use strict';

  var E = window.NULLEndpoints;
  if (!E) return;

  var mode = 'loading';

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-inventory-changes-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-inventory-changes-styles';
    style.textContent =
      '.ic-note{margin:0 0 10px;color:var(--dim);max-width:900px}' +
      '.ic-state{margin:0;color:var(--dim)}' +
      '.ic-section{margin:0 0 14px}' +
      '.ic-section h3{margin:0 0 4px;font-size:14px}' +
      '.ic-list{margin:4px 0 8px;padding-left:18px}' +
      '.ic-badge{display:inline-block;padding:1px 8px;border:1px solid currentColor;border-radius:999px;font-size:12px}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no inventory history is stored here, and no sample changes are shown. Sign in against a live backend to compare real records.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so inventory changes cannot be loaded. This does not mean nothing changed.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and load inventory changes. This demo view stores none.';
    }
    return 'Loading inventory changes…';
  }

  function endpointId() {
    try {
      return new URLSearchParams(location.search).get('id') || '';
    } catch (e) {
      return '';
    }
  }

  function cappedList(title, capped, renderItem) {
    if (!capped || !capped.total) return '';
    var items = (capped.items || []).map(function (item) {
      return '<li>' + renderItem(item) + '</li>';
    }).join('');
    var more = capped.truncated
      ? '<li>And ' + E.esc(capped.total - capped.items.length) + ' more, not shown.</li>'
      : '';
    return '<p class="ic-state"><strong>' + E.esc(title) + ' (' +
      E.esc(capped.total) + ')</strong></p><ul class="ic-list">' + items + more + '</ul>';
  }

  function dictSection(title, section) {
    if (!section) return '';
    var html = '<div class="ic-section"><h3>' + E.esc(title) + '</h3>';
    if (section.state === 'unknown') {
      return html + '<p class="ic-state"><span class="ic-badge">Unknown</span> ' +
        E.esc(section.note) + '</p></div>';
    }
    html += cappedList('Added fields', section.added, function (i) {
      return E.esc(i.field) + ': ' + E.esc(i.latest == null ? 'Not recorded' : i.latest);
    });
    html += cappedList('Changed fields', section.changed, function (i) {
      return E.esc(i.field) + ': ' + E.esc(i.previous == null ? 'Not recorded' : i.previous) +
        ' to ' + E.esc(i.latest == null ? 'Not recorded' : i.latest);
    });
    html += cappedList('Possible removed fields', section.possible_removed, function (i) {
      return E.esc(i.field) + ' (was ' +
        E.esc(i.previous == null ? 'Not recorded' : i.previous) + ')';
    });
    if (!section.added.total && !section.changed.total && !section.possible_removed.total) {
      html += '<p class="ic-state">No field differences between the two records.</p>';
    }
    return html + '<p class="ic-note">' + E.esc(section.note) + '</p></div>';
  }

  function listSection(title, section, detailKey) {
    if (!section) return '';
    var html = '<div class="ic-section"><h3>' + E.esc(title) + '</h3>';
    if (section.state === 'unknown') {
      return html + '<p class="ic-state"><span class="ic-badge">Unknown</span> ' +
        E.esc(section.note) + '</p></div>';
    }
    function named(i) {
      var detail = i[detailKey];
      return E.esc(i.name) + (detail ? ' (' + E.esc(detail) + ')' : ' (version unknown)');
    }
    html += cappedList('Added', section.added, named);
    html += cappedList('Possible additions', section.possible_added, named);
    html += cappedList('Removed', section.removed, named);
    html += cappedList('Possible removals', section.possible_removed, named);
    html += cappedList('Changed', section.changed, function (i) {
      var prev = i['previous_' + detailKey];
      var latest = i['latest_' + detailKey];
      return E.esc(i.name) + ': ' + E.esc(prev || 'unknown') + ' to ' +
        E.esc(latest || 'unknown');
    });
    var total = section.added.total + section.possible_added.total +
      section.removed.total + section.possible_removed.total + section.changed.total;
    if (!total) {
      html += '<p class="ic-state">No differences between the two complete lists.</p>';
    }
    html += '<p class="ic-note">Previous list ' +
      E.esc(section.previous_completeness) + ', latest list ' +
      E.esc(section.latest_completeness) + '. ' + E.esc(section.note) + '</p>';
    return html + '</div>';
  }

  function render(data) {
    var host = $('invChangesBody');
    if (!host) return;
    if (data.state === 'no_inventory' || data.state === 'single_record') {
      host.innerHTML = '<p class="ic-state"><span class="ic-badge">History unknown</span> ' +
        E.esc(data.note) + ' Inventory records stored: ' +
        E.esc(data.inventory_record_count) + '.</p>';
      return;
    }
    var sections = data.sections || {};
    host.innerHTML =
      '<p class="ic-note">' + E.esc(data.note) + ' Latest record received ' +
      E.esc(E.fmtDateTime(data.latest && data.latest.received_at)) +
      ', previous received ' +
      E.esc(E.fmtDateTime(data.previous && data.previous.received_at)) +
      ', of ' + E.esc(data.inventory_record_count) + ' stored records.</p>' +
      listSection('Software', sections.software, 'version') +
      listSection('Services', sections.services, 'status') +
      dictSection('Operating system', sections.os) +
      dictSection('Hardware', sections.hardware) +
      dictSection('Network', sections.network);
  }

  function load() {
    var host = $('invChangesBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="ic-state">' + E.esc(nonApiText()) + '</p>';
      return;
    }
    var id = endpointId();
    if (!id) {
      host.innerHTML = '<p class="ic-state">No endpoint selected, so inventory changes are unknown.</p>';
      return;
    }
    host.innerHTML = '<p class="ic-state">Loading inventory changes…</p>';
    E.getInventoryChanges(id).then(render).catch(function (err) {
      var status = err && err.status ? Number(err.status) : null;
      var msg = status === 403
        ? 'You do not have permission to view inventory changes. Viewing needs endpoints:read. Server said: ' + E.errMessage(err)
        : 'Could not load inventory changes. Server said: ' + E.errMessage(err) +
          ' This does not mean nothing changed.';
      host.innerHTML = '<p class="ic-state" role="alert">' + E.esc(msg) +
        ' <button type="button" class="btn-ghost" id="icRetry">Retry</button></p>';
      var btn = $('icRetry');
      if (btn) btn.addEventListener('click', load);
    });
  }

  injectStyles();
  E.whenReady(function (state) {
    mode = state || 'demo';
    load();
  });

  window.NULLInventoryChanges = { refresh: load };
})();
