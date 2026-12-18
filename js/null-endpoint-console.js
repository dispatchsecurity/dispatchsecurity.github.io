/* NULL Endpoint console toolbar (2026-12-18). Endpoint module pages
   only. Adds the dashboard toolbar under the horizontal nav: scope,
   module links, refresh, and a compact/comfortable density toggle.
   Hides the contextual sidebar when it only duplicates the top nav
   (4 or fewer items); modules with real sub-navigation keep it. */
(function () {
  'use strict';
  var MODULES = [
    ['Endpoints', 'null-itsm-endpoints.html'],
    ['Endpoint Groups', 'null-itsm-endpoint-groups.html'],
    ['Patching', 'null-itsm-patching.html'],
    ['Vulnerabilities', 'null-itsm-vulnerabilities.html'],
    ['EDR (observe only)', 'null-itsm-edr.html']
  ];
  function init() {
    var main = document.querySelector('.null-main') ||
               document.getElementById('null-page-content');
    if (!main || document.querySelector('.ep-toolbar')) return;

    var sideItems = document.querySelectorAll('.null-sidebar .null-side-item');
    if (sideItems.length && sideItems.length <= 4) {
      document.body.classList.add('ep-no-sidebar');
    }
    if (localStorage.getItem('null-endpoint-density') === 'comfortable') {
      document.body.classList.add('ep-comfortable');
    }

    var org = document.querySelector('.null-sidebar .org-name');
    var here = location.pathname.split('/').pop();
    var bar = document.createElement('div');
    bar.className = 'ep-toolbar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Endpoint dashboard toolbar');

    var scope = document.createElement('span');
    scope.className = 'ep-scope';
    scope.textContent = org ? org.textContent.trim() : 'All endpoints';
    var sub = document.createElement('span');
    sub.className = 'ep-scope-sub';
    sub.textContent = 'Endpoint scope';
    bar.appendChild(scope);
    bar.appendChild(sub);

    var nav = document.createElement('nav');
    nav.setAttribute('aria-label', 'Endpoint modules');
    MODULES.forEach(function (m) {
      var a = document.createElement('a');
      a.href = m[1];
      a.textContent = m[0];
      if (m[1] === here) a.setAttribute('aria-current', 'page');
      nav.appendChild(a);
    });
    bar.appendChild(nav);

    var tools = document.createElement('span');
    tools.className = 'ep-tools';
    var density = document.createElement('button');
    density.type = 'button';
    function densityLabel() {
      density.textContent = document.body.classList.contains('ep-comfortable')
        ? 'Density: Comfortable' : 'Density: Compact';
    }
    densityLabel();
    density.addEventListener('click', function () {
      var comfortable = document.body.classList.toggle('ep-comfortable');
      localStorage.setItem('null-endpoint-density',
        comfortable ? 'comfortable' : 'compact');
      densityLabel();
    });
    var refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.textContent = 'Refresh';
    refresh.addEventListener('click', function () { location.reload(); });
    tools.appendChild(density);
    tools.appendChild(refresh);
    bar.appendChild(tools);

    main.insertBefore(bar, main.firstChild);
    /* The shell fills the organization name asynchronously. */
    var scopeTries = 0;
    var scopeTimer = setInterval(function () {
      scopeTries += 1;
      var orgNow = document.querySelector('.null-sidebar .org-name');
      if (orgNow && orgNow.textContent.trim() &&
          !/loading/i.test(orgNow.textContent)) {
        scope.textContent = orgNow.textContent.trim();
        clearInterval(scopeTimer);
      } else if (scopeTries > 30) {
        if (/loading/i.test(scope.textContent)) scope.textContent = 'All endpoints';
        clearInterval(scopeTimer);
      }
    }, 200);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else { init(); }
  /* The shell builds .null-main around page content; retry briefly
     if it was not present yet. */
  var tries = 0;
  var timer = setInterval(function () {
    tries += 1;
    if (document.querySelector('.ep-toolbar') || tries > 20) {
      clearInterval(timer);
    } else { init(); }
  }, 150);
})();
