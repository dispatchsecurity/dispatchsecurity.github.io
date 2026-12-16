/* NULL ITSM PWA shell registration (night candidate 19).
   Registers sw.js, which caches static shell assets only and never
   API data. No push notifications, no background sync. Frozen
   pages do not load this script; the guard below also refuses to
   register from them if it is ever included there by mistake. */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
  var file = window.location.pathname.split('/').pop();
  var frozen = {
    'null-itsm-sign-in.html': true,
    'null-itsm-command-center.html': true,
    'null-itsm-organization-users.html': true
  };
  if (frozen[file]) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {
      /* Installable shell is progressive enhancement: a failed
         registration leaves the normal online console untouched. */
    });
  });
})();
