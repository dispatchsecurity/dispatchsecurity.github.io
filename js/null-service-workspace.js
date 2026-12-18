/* NULL Service workspace tabs + collapsible module nav.
   Ticketing pages only (tickets, ticket queue, ticket detail).
   Open records are kept in sessionStorage so several tickets stay
   open as workspace tabs while moving between list, queue, detail.
   No backend calls, no copied vendor text or assets. */
(function () {
  'use strict';
  var OPEN_KEY = 'null-service-open-records-v1';
  var NAV_KEY = 'null-service-nav-collapsed';
  var MAX_OPEN = 8;

  function readOpen() {
    try {
      var v = JSON.parse(sessionStorage.getItem(OPEN_KEY) || '[]');
      return Array.isArray(v) ? v.filter(function (r) {
        return r && typeof r.id === 'string' && typeof r.href === 'string';
      }) : [];
    } catch (e) { return []; }
  }
  function writeOpen(list) {
    try { sessionStorage.setItem(OPEN_KEY, JSON.stringify(list.slice(-MAX_OPEN))); } catch (e) {}
  }
  function file() {
    return (window.location.pathname.split('/').pop() || '').split('?')[0];
  }
  function recordId() {
    try { return new URLSearchParams(window.location.search).get('id') || ''; }
    catch (e) { return ''; }
  }

  /* Register the record being viewed so it stays open as a tab.
     Label comes from the rendered title once the page fills it in. */
  function registerCurrent() {
    if (file() !== 'null-itsm-ticket-detail.html') return;
    var id = recordId();
    if (!id) return;
    var tries = 0;
    (function attempt() {
      var nf = document.getElementById('notFound');
      if (nf && !nf.hidden) {
        writeOpen(readOpen().filter(function (r) { return r.id !== id; }));
        renderBar();
        return;
      }
      var titleEl = document.getElementById('dTitle');
      var subEl = document.getElementById('dSub');
      var label = id;
      var sub = subEl ? subEl.textContent.trim() : '';
      if (sub && sub !== ' ') label = id + ' · ' + sub;
      var list = readOpen().filter(function (r) { return r.id !== id; });
      list.push({ id: id, label: label.slice(0, 64),
        href: 'null-itsm-ticket-detail.html?id=' + encodeURIComponent(id) });
      writeOpen(list);
      renderBar();
      /* Title/subtitle may land after first paint; refresh the label. */
      if ((!titleEl || !sub) && ++tries < 6) setTimeout(attempt, 600);
    })();
  }

  function tab(href, label, active, closeId) {
    var wrap = document.createElement('span');
    wrap.className = 'null-ws-tab' + (active ? ' active' : '');
    var a = document.createElement('a');
    a.href = href;
    a.className = 'lbl';
    a.textContent = label;
    a.title = label;
    a.style.color = 'inherit';
    a.style.textDecoration = 'none';
    if (active) a.setAttribute('aria-current', 'page');
    wrap.appendChild(a);
    if (closeId) {
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'null-ws-close';
      x.textContent = '×';
      x.setAttribute('aria-label', 'Close tab ' + label);
      x.addEventListener('click', function () {
        writeOpen(readOpen().filter(function (r) { return r.id !== closeId; }));
        if (active) window.location.href = 'null-itsm-tickets.html';
        else renderBar();
      });
      wrap.appendChild(x);
    }
    return wrap;
  }

  function renderBar() {
    var main = document.getElementById('null-main');
    var content = document.getElementById('null-page-content');
    if (!main && !content) return;
    var old = document.getElementById('null-ws-bar');
    if (old) old.remove();

    var bar = document.createElement('nav');
    bar.id = 'null-ws-bar';
    bar.className = 'null-ws-bar';
    bar.setAttribute('aria-label', 'Service workspace tabs');

    var collapsed = document.body.classList.contains('null-ws-nav-collapsed');
    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'null-ws-toggle';
    toggle.textContent = collapsed ? '☰ Modules' : '⟨ Modules';
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-label', collapsed ? 'Expand module navigation' : 'Collapse module navigation');
    toggle.addEventListener('click', function () {
      var now = document.body.classList.toggle('null-ws-nav-collapsed');
      try { localStorage.setItem(NAV_KEY, now ? '1' : '0'); } catch (e) {}
      renderBar();
    });
    bar.appendChild(toggle);

    var f = file();
    bar.appendChild(tab('null-itsm-tickets.html', 'Tickets', f === 'null-itsm-tickets.html'));
    bar.appendChild(tab('null-itsm-ticket-queue.html', 'Queue', f === 'null-itsm-ticket-queue.html'));
    var cur = recordId();
    readOpen().forEach(function (r) {
      bar.appendChild(tab(r.href, r.label || r.id,
        f === 'null-itsm-ticket-detail.html' && r.id === cur, r.id));
    });

    if (main && content && content.parentNode === main) main.insertBefore(bar, content);
    else if (content) content.insertBefore(bar, content.firstChild);
  }

  /* Make the module-nav section heading collapsible (shell renders a
     plain label unless the page config asks for a toggle). */
  function collapsibleSections() {
    document.querySelectorAll('.null-sidebar .null-side-section').forEach(function (sec) {
      var label = sec.querySelector('.null-side-label');
      var items = sec.querySelector('.null-side-items');
      if (!label || !items || label.tagName === 'BUTTON') return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = label.className;
      btn.textContent = label.textContent;
      btn.setAttribute('aria-expanded', 'true');
      btn.addEventListener('click', function () {
        var closed = items.classList.toggle('collapsed');
        btn.setAttribute('aria-expanded', String(!closed));
      });
      label.replaceWith(btn);
    });
  }

  function init() {
    try {
      if (localStorage.getItem(NAV_KEY) === '1') {
        document.body.classList.add('null-ws-nav-collapsed');
      }
    } catch (e) {}
    collapsibleSections();
    renderBar();
    registerCurrent();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else { init(); }
})();
