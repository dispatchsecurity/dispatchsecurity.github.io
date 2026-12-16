/* NULL ITSM — ticket workstream client (js/null-tickets.js)
 *
 * Shared client for the 8 ticket-workstream specs. Lives ALONGSIDE the
 * frozen bridge (js/null-api.js / the inlined <!-- NULL-API --> block) and
 * never edits it. Every call goes through window.NULLApi.getClient()
 * (baseUrl + "/api/v1/..." paths, Bearer <redacted> + auto refresh).
 *
 * API-mode rule: when the bridge reports a configured, reachable backend
 * AND an API session exists, pages read/write tickets through PostgreSQL
 * only — no localStorage ticket path. When there is no backend configured
 * (file://, live host) the pages keep their demo behaviour untouched.
 * A configured-but-down backend does NOT silently fall back: pages show
 * an honest "backend unreachable" banner over the demo data.
 */
(function () {
  "use strict";

  var NS = (window.NULLTickets = window.NULLTickets || {});
  var API = "/api/v1";

  /* ---------------- small helpers ---------------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function cap(s) {
    s = String(s == null ? "" : s);
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }
  function relTime(iso) {
    if (!iso) return "—";
    var t = Date.parse(iso);
    if (isNaN(t)) return "—";
    var diff = Date.now() - t;
    /* Future timestamps (beyond a 5-minute clock-skew allowance) are
       not "just now": show the date and say it is ahead. */
    if (diff < -5 * 60 * 1000) {
      return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) + " (future)";
    }
    if (diff < 45 * 1000) return "Just now";
    if (diff < 3600 * 1000) return Math.floor(diff / 60000) + "m ago";
    if (diff < 86400 * 1000) return Math.floor(diff / 3600000) + "h ago";
    if (diff < 7 * 86400 * 1000) return Math.floor(diff / 86400000) + "d ago";
    var d = new Date(t);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }
  function fmtDateTime(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  }
  function dueText(iso) {
    if (!iso) return null;
    var t = Date.parse(iso);
    if (isNaN(t)) return null;
    var diff = t - Date.now();
    if (diff < 0) return "Overdue";
    if (diff < 3600 * 1000) return "Due in " + Math.max(1, Math.round(diff / 60000)) + "m";
    if (diff < 86400 * 1000) return "Due in " + Math.round(diff / 3600000) + "h";
    return "Due " + new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  function q(path, params) {
    if (!params) return path;
    var parts = [];
    Object.keys(params).forEach(function (k) {
      var v = params[k];
      if (v === undefined || v === null || v === "") return;
      parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(v));
    });
    return parts.length ? path + "?" + parts.join("&") : path;
  }
  function errMessage(err) {
    if (!err) return "Request failed.";
    if (typeof err === "string") return err;
    /* Field errors first: a generic detail string ("Validation error")
       must not shadow the specific per-field messages. */
    if (err.errors && Array.isArray(err.errors) && err.errors.length) {
      return err.errors.map(function (e) {
        if (typeof e === "string") return e;
        var field = e && e.loc && e.loc.length ? e.loc[e.loc.length - 1] : null;
        return (field ? field + ": " : "") + ((e && e.msg) || "invalid value");
      }).join("; ");
    }
    if (err.detail) {
      if (typeof err.detail === "string") return err.detail;
      if (err.detail.message) return err.detail.message;
      return "Validation failed.";
    }
    if (err.message) return err.message;
    return "Request failed (status " + (err.status || "?") + ").";
  }

  /* ---------------- API-mode detection ---------------- */
  // States: 'demo' | 'api' | 'down' | 'signedout'. Resolved once, cached.
  var _state = null;
  var _stateWaiters = [];
  function resolveState() {
    if (_state) return Promise.resolve(_state);
    return new Promise(function (resolve) {
      _stateWaiters.push(resolve);
      if (_stateWaiters.length > 1) return;
      var waited = 0;
      var timer = setInterval(function () {
        waited += 100;
        var B = window.NULLApi;
        if (B) {
          clearInterval(timer);
          finish();
          return;
        }
        if (waited >= 5000) {
          clearInterval(timer);
          finish();
        }
      }, 100);
      function finish() {
        var B = window.NULLApi;
        var st = "demo";
        if (B && typeof B.isConfigured === "function" && B.isConfigured()) {
          // Configured: reachability is async; resolve after checkApi.
          // Bounded: a backend that never answers must not hold the
          // page in its pre-resolution state forever (banner hidden,
          // table state undecided). A slow or failed check resolves
          // "down" after 3s; a later page load re-checks.
          var safe;
          try {
            safe = Promise.resolve(B.checkApi()).then(function (ok) { return !!ok; }, function () { return false; });
          } catch (e) { safe = Promise.resolve(false); }
          var timeout = new Promise(function (res) { setTimeout(function () { res(false); }, 3000); });
          Promise.race([safe, timeout]).then(function (ok) {
            if (!ok) st = "down";
            else if (!B.hasApiSession()) st = "signedout";
            else st = "api";
            _state = st;
            flush(st);
          });
          return;
        }
        _state = st;
        flush(st);
      }
      function flush(st) {
        var ws = _stateWaiters;
        _stateWaiters = [];
        if (st !== "api" && window.NullShell && window.NullShell.labelDemoIdentity) {
          window.NullShell.labelDemoIdentity(st);
        }
        ws.forEach(function (fn) { fn(st); });
      }
    });
  }
  function whenReady(cb) {
    resolveState().then(cb);
  }
  function isApi() { return _state === "api"; }

  /* ---------------- raw request ---------------- */
  /* In-flight mutation dedupe: an identical non-GET request (same
     method, path, and body) issued while the first is still in
     flight returns the first request's promise instead of sending a
     second one. Double clicks and Enter spam on create, approve,
     delete, and submit controls therefore cannot create duplicates,
     even where a control was not disabled. Sequential repeats after
     the first settles are unaffected. */
  var _inflight = {};
  function dedupeKey(path, opts) {
    var method = String((opts && opts.method) || "GET").toUpperCase();
    if (method === "GET" || method === "HEAD") return null;
    var body = "";
    try { body = JSON.stringify((opts && opts.body) || null); } catch (e) { body = ""; }
    return method + " " + path + " " + body;
  }
  function deduped(key, promise) {
    _inflight[key] = promise;
    var clear = function () { if (_inflight[key] === promise) delete _inflight[key]; };
    promise.then(clear, clear);
    return promise;
  }
  function req(path, opts) {
    var key = dedupeKey(path, opts);
    if (key && _inflight[key]) return _inflight[key];
    var promise = window.NULLApi.getClient().request(path, opts || {});
    if (key) return deduped(key, promise);
    /* Reads get a hard ceiling: a backend that accepts the connection
       and never answers must not leave a page on its Loading state
       forever. Mutations are not raced, because a timed-out write may
       still have landed and reporting failure would be a guess. */
    var timeout = new Promise(function (resolve, reject) {
      setTimeout(function () {
        var err = new Error("The request timed out after 30 seconds. The backend may be unavailable.");
        err.code = "request_timeout";
        reject(err);
      }, 30000);
    });
    return Promise.race([promise, timeout]);
  }
  /* Capped list with an honest total. The backend wraps the page as
     {items, total} when include_total=true; unwrap it back to the
     array every caller already expects, carrying totalCount and
     truncated on the array so pages can say "showing X of Y"
     instead of presenting the page length as the count. A bare
     array answer (older backend) is passed through untouched. */
  function listWithTotal(path, params) {
    var p = Object.assign({}, params || {}, { include_total: true });
    return req(q(path, p)).then(function (d) {
      if (d && !Array.isArray(d) && Array.isArray(d.items)) {
        var rows = d.items;
        rows.totalCount = typeof d.total === "number" ? d.total : rows.length;
        rows.truncated = rows.totalCount > rows.length;
        return rows;
      }
      return Array.isArray(d) ? d : [];
    });
  }
  /* Disclosure sentence for a truncated capped list, or "" when the
     loaded page is the whole set. noun is plural, e.g. "workflows". */
  function truncationText(rows, noun) {
    if (!rows || !rows.truncated) return "";
    return "Showing the first " + rows.length + " of " + rows.totalCount +
      " " + noun + ". Counts and search on this page cover the loaded records only.";
  }

  /* ---------------- cached identity ---------------- */
  var _me = null; // {user_id, organization_id, permissions:[], modules:[]}
  var _meFlight = null;
  function me(force) {
    if (_me && !force) return Promise.resolve(_me);
    if (_meFlight && !force) return _meFlight;
    _meFlight = req(API + "/me/permissions").then(function (d) {
      _me = d || {};
      _me.permissions = _me.permissions || [];
      _me.modules = _me.modules || [];
      if (_me.user_id && _me.full_name) {
        rememberPeople([{ user_id: _me.user_id, full_name: _me.full_name }]);
      }
      applyShellIdentity();
      // The shared shell may render after identity resolves; re-apply so
      // the real org/role replace the seeded placeholders either way.
      setTimeout(applyShellIdentity, 400);
      setTimeout(applyShellIdentity, 1500);
      // Pages call applyNavGating() before me() resolves, where it is a
      // no-op; run it here so module gating actually happens in API mode.
      applyNavGating();
      return _me;
    });
    var clearMe = function () { _meFlight = null; };
    _meFlight.then(clearMe, clearMe);
    return _meFlight;
  }
  function hasPerm(code) {
    return !!(_me && _me.permissions.indexOf(code) !== -1);
  }
  function hasModule(key) {
    return !!(_me && _me.modules.indexOf(key) !== -1);
  }
  // Replace the shell's seeded name/org/role with the real signed-in
  // identity once /me/permissions resolves. Demo mode never calls me(),
  // so the demo identity is untouched.
  function applyShellIdentity() {
    if (!_me || !_me.full_name) return;
    var role = (_me.roles && _me.roles[0]) || "";
    document.querySelectorAll("[data-session-user]").forEach(function (el) {
      el.textContent = _me.full_name;
    });
    document.querySelectorAll("[data-session-avatar]").forEach(function (el) {
      el.textContent = initialsOf(_me.full_name);
    });
    if (role) {
      document.querySelectorAll(".who .role").forEach(function (el) { el.textContent = role; });
    }
    if (_me.organization_name) {
      document.querySelectorAll(".org-name").forEach(function (el) {
        el.textContent = _me.organization_name;
      });
    }
    var head = document.querySelector(".um-head span");
    if (head && (role || _me.organization_name)) {
      head.textContent = [role, _me.organization_name].filter(Boolean).join(" · ");
    }
  }

  var _ctx = null; // intake context: {user_id, full_name, email, department, team, organization_id, organization_name, location, devices:[]}
  var _ctxFlight = null;
  function intakeContext(force) {
    if (_ctx && !force) return Promise.resolve(_ctx);
    if (_ctxFlight && !force) return _ctxFlight;
    _ctxFlight = req(API + "/tickets/intake/context").then(function (d) {
      _ctx = d || {};
      if (_ctx.user_id) rememberPeople([{ user_id: _ctx.user_id, full_name: _ctx.full_name, initials: initialsOf(_ctx.full_name) }]);
      return _ctx;
    });
    var clearCtx = function () { _ctxFlight = null; };
    _ctxFlight.then(clearCtx, clearCtx);
    return _ctxFlight;
  }

  var _groups = null; // AssignmentGroupOut[]
  /* Page through every assignment group instead of silently
     stopping at 200: group selects and name lookups must not lose
     groups past the first page. Safety cap mirrors tickets; the
     truncated flag rides on the cached array. */
  var _groupsFlight = null;
  function groups(force) {
    if (_groups && !force) return Promise.resolve(_groups);
    if (_groupsFlight && !force) return _groupsFlight;
    var rows = [];
    function page(offset) {
      return listWithTotal(API + "/assignment-groups", { limit: 200, offset: offset })
        .then(function (batch) {
          rows = rows.concat(batch);
          if (batch.length === 200 && rows.length < LIST_ALL_CAP) {
            return page(offset + 200);
          }
          rows.truncated = batch.length === 200 && rows.length >= LIST_ALL_CAP;
          rows.totalCount = batch.totalCount;
          _groups = rows;
          return _groups;
        });
    }
    _groupsFlight = page(0);
    var clearGroups = function () { _groupsFlight = null; };
    _groupsFlight.then(clearGroups, clearGroups);
    return _groupsFlight;
  }
  function activeGroups() {
    return (_groups || []).filter(function (g) { return g.is_active; });
  }
  function groupName(id) {
    if (!id) return "";
    var g = (_groups || []).filter(function (x) { return String(x.id) === String(id); })[0];
    return g ? g.name : "";
  }
  function groupById(id) {
    return (_groups || []).filter(function (x) { return String(x.id) === String(id); })[0] || null;
  }

  /* ---------------- name resolution ----------------
     The backend returns author/assignee IDs without display names on
     comments and timeline entries. Names come from the eligible-
     technician and mention-autocomplete endpoints (and the intake
     context / me, and the narrow /users/directory endpoint). Anything
     unresolvable renders as "Unknown user", never invented. */
  var _names = {}; // user_id -> {name, initials}
  function initialsOf(name) {
    if (!name) return "?";
    var parts = String(name).trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }
  function rememberPeople(list) {
    (list || []).forEach(function (p) {
      if (!p || !p.user_id) return;
      _names[String(p.user_id)] = {
        name: p.full_name || p.name || "Unknown user",
        initials: p.initials || initialsOf(p.full_name || p.name || "?"),
      };
    });
  }
  function displayName(id) {
    if (!id) return "Unassigned";
    var n = _names[String(id)];
    return n ? n.name : "Unknown user";
  }
  function displayInitials(id) {
    var n = _names[String(id)];
    return n ? n.initials : "?";
  }

  /* ---------------- tickets ---------------- */
  function listTickets(params) {
    return req(q(API + "/tickets", Object.assign({ limit: 500 }, params || {})));
  }
  /* Page through the whole visible ticket set instead of silently
     stopping at the first 500. Stops at a safety cap and reports
     truncation so callers can say so instead of understating counts. */
  var LIST_ALL_CAP = 10000;
  function listAllTickets(params) {
    var rows = [];
    function page(offset) {
      return listTickets(Object.assign({}, params || {}, { limit: 500, offset: offset }))
        .then(function (batch) {
          batch = Array.isArray(batch) ? batch : [];
          rows = rows.concat(batch);
          if (batch.length === 500 && rows.length < LIST_ALL_CAP) return page(offset + 500);
          return { tickets: rows, truncated: batch.length === 500 && rows.length >= LIST_ALL_CAP, cap: LIST_ALL_CAP };
        });
    }
    return page(0);
  }
  function getTicket(id) {
    return req(API + "/tickets/" + encodeURIComponent(id));
  }
  function getTicketByNumber(number) {
    return req(q(API + "/tickets", { search: number, limit: 10 })).then(function (rows) {
      rows = Array.isArray(rows) ? rows : [];
      var hit = rows.filter(function (t) { return String(t.number).toUpperCase() === String(number).toUpperCase(); })[0];
      if (!hit) throw new Error("Ticket " + number + " was not found in this organization.");
      return hit;
    });
  }
  function getProblemByNumber(number) {
    return listProblems().then(function (rows) {
      rows = Array.isArray(rows) ? rows : [];
      var hit = rows.filter(function (p) { return String(p.number).toUpperCase() === String(number).toUpperCase(); })[0];
      if (!hit) throw new Error("Problem " + number + " was not found in this organization.");
      return hit;
    });
  }
  function getChangeByNumber(number) {
    return listChanges().then(function (rows) {
      rows = Array.isArray(rows) ? rows : [];
      var hit = rows.filter(function (c) { return String(c.number).toUpperCase() === String(number).toUpperCase(); })[0];
      if (!hit) throw new Error("Change " + number + " was not found in this organization.");
      return hit;
    });
  }
  function listAudit(params) {
    return listWithTotal(API + "/audit", params || {});
  }
  function directoryPeople() {
    return Object.keys(_names).map(function (id) {
      return { user_id: id, name: _names[id].name, initials: _names[id].initials };
    });
  }
  function getQueue(params) {
    return req(q(API + "/tickets/queue", Object.assign({ limit: 50 }, params || {})));
  }
  function createIntake(body) {
    return req(API + "/tickets/intake", { method: "POST", body: body });
  }
  function updateTicket(id, body) {
    return req(API + "/tickets/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function assignTicket(id, userId, reason, note) {
    return req(API + "/tickets/" + encodeURIComponent(id) + "/assign", {
      method: "POST", body: { user_id: userId, reason: reason || "", note: note || "" },
    });
  }
  function assignGroup(id, groupId, reason, note) {
    return req(API + "/tickets/" + encodeURIComponent(id) + "/assign-group", {
      method: "POST", body: { group_id: groupId, reason: reason || "", note: note || "" },
    });
  }
  function returnToQueue(id, reason) {
    return req(API + "/tickets/" + encodeURIComponent(id) + "/return-to-queue", {
      method: "POST", body: { reason: reason || "" },
    });
  }
  function escalateTicket(id) {
    return req(API + "/tickets/" + encodeURIComponent(id) + "/escalate", { method: "POST", body: {} });
  }
  function getComments(id) {
    return req(API + "/tickets/" + encodeURIComponent(id) + "/comments");
  }
  function postComment(id, body, isInternal, mentions) {
    return req(API + "/tickets/" + encodeURIComponent(id) + "/comments", {
      method: "POST",
      body: { body: body, is_internal: !!isInternal, mentions: mentions || [] },
    });
  }
  function getTimeline(id) {
    return req(API + "/tickets/" + encodeURIComponent(id) + "/timeline");
  }
  function getAssignmentHistory(id) {
    return req(API + "/tickets/" + encodeURIComponent(id) + "/assignment-history");
  }
  /* Identical eligible-technician lookups repeat on page load (name
     resolution, then the bulk-assign picker). A 15 second cache keyed
     by ticket and group collapses those without serving a stale
     roster for long; a different group always refetches. */
  var _eligibleCache = {};
  function eligibleTechnicians(ticketId, groupId) {
    var key = (ticketId || "") + "|" + (groupId || "");
    var hit = _eligibleCache[key];
    if (hit && Date.now() - hit.at < 15000) return hit.promise;
    var promise = req(q(API + "/tickets/eligible-technicians", { ticket_id: ticketId || undefined, group_id: groupId || undefined }))
      .then(function (rows) { rememberPeople(rows); return rows; });
    _eligibleCache[key] = { at: Date.now(), promise: promise };
    promise.catch(function () { delete _eligibleCache[key]; });
    return promise;
  }
  function mentionAutocomplete(ticketId, query) {
    return req(q(API + "/tickets/" + encodeURIComponent(ticketId) + "/mentions/autocomplete", { q: query || "" }))
      .then(function (rows) { rememberPeople(rows); return rows; });
  }
  function bulkAssign(ticketIds, groupId, userId, reason) {
    var body = { ticket_ids: ticketIds, reason: reason || "" };
    if (groupId) body.group_id = groupId;
    if (userId) body.user_id = userId;
    return req(API + "/tickets/queue/bulk-assign", { method: "POST", body: body });
  }

  /* ---------------- problems + known errors ---------------- */
  function listProblems() {
    return req(API + "/problems");
  }
  /* Recurring incident candidates: computed by the backend from the
     incident tickets visible to the caller. Warning only; listing
     candidates never creates a problem. */
  function listRecurringCandidates(params) {
    return req(q(API + "/problems/recurring-candidates",
      Object.assign({ window_days: 30, min_count: 3 }, params || {})));
  }
  function listKnownErrors() {
    return req(API + "/problems/known-errors");
  }
  function createProblem(body) {
    return req(API + "/problems", { method: "POST", body: body });
  }
  function getProblem(id) {
    return req(API + "/problems/" + encodeURIComponent(id));
  }
  function updateProblem(id, body) {
    return req(API + "/problems/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function createKnownError(body) {
    return req(API + "/problems/known-errors", { method: "POST", body: body });
  }
  function getKnownError(id) {
    return req(API + "/problems/known-errors/" + encodeURIComponent(id));
  }
  function updateKnownError(id, body) {
    return req(API + "/problems/known-errors/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function linkKnownError(problemId, knownErrorId) {
    return req(API + "/problems/" + encodeURIComponent(problemId) + "/link-known-error", {
      method: "POST", body: { known_error_id: knownErrorId },
    });
  }
  function unlinkKnownError(knownErrorId) {
    return req(API + "/problems/known-errors/" + encodeURIComponent(knownErrorId) + "/link", {
      method: "DELETE",
    });
  }

  /* ---------------- changes ---------------- */
  function listChanges() {
    return req(API + "/changes");
  }
  function listServiceRequests() {
    return listWithTotal(API + "/requests", { limit: 500 });
  }
  function listChangeApprovers() {
    return req(API + "/changes/approvers").then(function (rows) {
      rememberPeople((rows || []).map(function (u) {
        return { user_id: u.id, full_name: u.full_name };
      }));
      return rows || [];
    });
  }
  function createChange(body) {
    return req(API + "/changes", { method: "POST", body: body });
  }
  function submitChange(id) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/submit", { method: "POST", body: {} });
  }
  function approveChange(id, comment) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/approve", { method: "POST", body: { comment: comment || "" } });
  }
  function updateChange(id, body) {
    return req(API + "/changes/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function executeChange(id) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/execute", { method: "POST", body: {} });
  }
  function getChange(id) {
    return req(API + "/changes/" + encodeURIComponent(id));
  }
  function rejectChange(id, comment) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/reject", { method: "POST", body: { comment: comment || "" } });
  }
  function rollbackChange(id, reason) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/rollback", {
      method: "POST", body: { reason: reason || "" },
    });
  }
  function listChangeApprovals(id) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/approvals");
  }
  function listChangeTasks(id) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/tasks");
  }
  function createChangeTask(id, body) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/tasks", { method: "POST", body: body });
  }
  function updateChangeTask(id, taskId, body) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/tasks/" + encodeURIComponent(taskId), { method: "PATCH", body: body });
  }
  function deleteChangeTask(id, taskId) {
    return req(API + "/changes/" + encodeURIComponent(id) + "/tasks/" + encodeURIComponent(taskId), { method: "DELETE" });
  }

  /* ---------------- record notes / attachments / links ----------------
     Problems and changes share the generic record endpoints; tickets
     keep their dedicated comment/attachment endpoints above. */
  function listRecordNotes(kind, id) {
    return listWithTotal(API + "/" + kind + "s/" + encodeURIComponent(id) + "/notes", { limit: 500 });
  }
  function createRecordNote(kind, id, body, isInternal) {
    return req(API + "/" + kind + "s/" + encodeURIComponent(id) + "/notes", {
      method: "POST", body: { body: body, is_internal: !!isInternal },
    });
  }
  function listRecordAttachments(kind, id) {
    return listWithTotal(API + "/" + kind + "s/" + encodeURIComponent(id) + "/attachments", { limit: 500 });
  }
  function createRecordAttachment(kind, id, body) {
    return req(API + "/" + kind + "s/" + encodeURIComponent(id) + "/attachments", {
      method: "POST", body: body,
    });
  }
  /* Attachment download/delete. Download returns JSON base64 (the
     frozen API client parses JSON only); saveAttachmentDownload
     turns that payload into a real browser download. Delete is
     uploader-or-upload-permission on the backend. */
  function downloadRecordAttachment(kind, id, attachmentId) {
    return req(API + "/" + kind + "s/" + encodeURIComponent(id) +
      "/attachments/" + encodeURIComponent(attachmentId) + "/download");
  }
  function deleteRecordAttachment(kind, id, attachmentId) {
    return req(API + "/" + kind + "s/" + encodeURIComponent(id) +
      "/attachments/" + encodeURIComponent(attachmentId), { method: "DELETE" });
  }
  function listTicketAttachments(id) {
    return listWithTotal(API + "/tickets/" + encodeURIComponent(id) + "/attachments", { limit: 500 });
  }
  function createTicketAttachment(id, body) {
    return req(API + "/tickets/" + encodeURIComponent(id) + "/attachments", {
      method: "POST", body: body,
    });
  }
  function downloadTicketAttachment(id, attachmentId) {
    return req(API + "/tickets/" + encodeURIComponent(id) +
      "/attachments/" + encodeURIComponent(attachmentId) + "/download");
  }
  function deleteTicketAttachment(id, attachmentId) {
    return req(API + "/tickets/" + encodeURIComponent(id) +
      "/attachments/" + encodeURIComponent(attachmentId), { method: "DELETE" });
  }
  function saveAttachmentDownload(payload) {
    var binary = atob(payload.content_base64 || "");
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    var blob = new Blob([bytes], { type: payload.content_type || "application/octet-stream" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = payload.filename || "attachment";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function linkGraph(entityType, entityId) {
    return req(q(API + "/links/graph", { entity_type: entityType, entity_id: entityId }));
  }
  function createLink(sourceType, sourceId, targetType, targetId, linkType) {
    return req(API + "/links", {
      method: "POST",
      body: {
        source_type: sourceType, source_id: sourceId,
        target_type: targetType, target_id: targetId,
        link_type: linkType || "relates_to",
      },
    });
  }
  function deleteLink(linkId) {
    return req(API + "/links/" + encodeURIComponent(linkId), { method: "DELETE" });
  }

  /* ---------------- knowledge base ---------------- */
  function listArticles(params) {
    return req(q(API + "/knowledge/articles", params || {}));
  }
  function getArticle(id) {
    return req(API + "/knowledge/articles/" + encodeURIComponent(id));
  }
  function createArticle(body) {
    return req(API + "/knowledge/articles", { method: "POST", body: body });
  }
  function updateArticle(id, body) {
    return req(API + "/knowledge/articles/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function publishArticle(id) {
    return req(API + "/knowledge/articles/" + encodeURIComponent(id) + "/publish", { method: "POST", body: {} });
  }
  function topSearches() {
    return req(API + "/knowledge/top-searches");
  }
  function knowledgeGaps() {
    return req(API + "/knowledge/gaps?include_low_results=true");
  }
  function listArticleVersions(id) {
    return req(API + "/knowledge/articles/" + encodeURIComponent(id) + "/versions");
  }
  function getArticleVersion(id, versionNumber) {
    return req(API + "/knowledge/articles/" + encodeURIComponent(id) +
      "/versions/" + encodeURIComponent(versionNumber));
  }
  function restoreArticleVersion(id, versionNumber, changeNote) {
    return req(API + "/knowledge/articles/" + encodeURIComponent(id) +
      "/versions/" + encodeURIComponent(versionNumber) + "/restore",
      { method: "POST", body: { change_note: changeNote || null } });
  }
  function articleFeedback(id, helpful, comment) {
    return req(API + "/knowledge/articles/" + encodeURIComponent(id) + "/feedback", {
      method: "POST", body: { helpful: !!helpful, comment: comment || "" },
    });
  }

  /* ---------------- CMDB ---------------- */
  function listCmdbItems() {
    return listWithTotal(API + "/cmdb/items", { limit: 500 });
  }
  function createCmdbItem(body) {
    return req(API + "/cmdb/items", { method: "POST", body: body });
  }
  function updateCmdbItem(id, body) {
    return req(API + "/cmdb/items/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteCmdbItem(id) {
    return req(API + "/cmdb/items/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function cmdbRelationships(id) {
    return listWithTotal(API + "/cmdb/items/" + encodeURIComponent(id) + "/relationships", { limit: 500 });
  }
  function createCmdbRelationship(id, body) {
    return req(API + "/cmdb/items/" + encodeURIComponent(id) + "/relationships", { method: "POST", body: body });
  }
  function deleteCmdbRelationship(relId) {
    return req(API + "/cmdb/relationships/" + encodeURIComponent(relId), { method: "DELETE" });
  }
  function cmdbGraph(id) {
    return req(API + "/cmdb/items/" + encodeURIComponent(id) + "/graph");
  }
  /* Recorded-field completeness scoring computed by the backend over
     every CI in the organization. The summary covers all items; the
     items page is worst first and capped by limit. */
  function cmdbDataQuality(params) {
    return req(q(API + "/cmdb/data-quality",
      Object.assign({ stale_after_days: 90, limit: 10 }, params || {})));
  }

  /* ---------------- assignment groups ---------------- */
  function createGroup(body) {
    return req(API + "/assignment-groups", { method: "POST", body: body });
  }
  function updateGroup(id, body) {
    return req(API + "/assignment-groups/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteGroup(id) {
    return req(API + "/assignment-groups/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function groupWorkload(id) {
    return req(API + "/assignment-groups/" + encodeURIComponent(id) + "/workload");
  }
  function groupMembers(id) {
    return req(API + "/assignment-groups/" + encodeURIComponent(id) + "/members");
  }
  function addGroupMember(id, userId) {
    return req(API + "/assignment-groups/" + encodeURIComponent(id) + "/members", {
      method: "POST", body: { user_id: userId },
    });
  }
  function removeGroupMember(id, userId) {
    return req(API + "/assignment-groups/" + encodeURIComponent(id) + "/members/" + encodeURIComponent(userId), { method: "DELETE" });
  }

  /* ---------------- dashboards / notifications / email ---------------- */
  function dashboardsMe() {
    return req(API + "/dashboards/me");
  }
  function analyticsOverview(days) {
    return req(q(API + "/analytics/overview", { days: days || 30 }));
  }
  /* Descriptive technician workload and process flow. The backend
     sorts rows alphabetically and returns no rank or score. */
  function technicianPerformance(windowDays) {
    return req(q(API + "/analytics/technician-performance",
      { window_days: windowDays || 30 }));
  }

  /* ---------------- service level management ---------------- */
  function listBusinessHours() {
    return req(API + "/sla/business-hours");
  }
  function createBusinessHours(body) {
    return req(API + "/sla/business-hours", { method: "POST", body: body });
  }
  function updateBusinessHours(id, body) {
    return req(API + "/sla/business-hours/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteBusinessHours(id) {
    return req(API + "/sla/business-hours/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function setDefaultBusinessHours(id) {
    return req(API + "/sla/business-hours/" + encodeURIComponent(id) + "/set-default", { method: "POST", body: {} });
  }
  function listSlaPolicies() {
    return req(API + "/sla/policies");
  }
  function createSlaPolicy(body) {
    return req(API + "/sla/policies", { method: "POST", body: body });
  }
  function updateSlaPolicy(id, body) {
    return req(API + "/sla/policies/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteSlaPolicy(id) {
    return req(API + "/sla/policies/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function setDefaultSlaPolicy(id) {
    return req(API + "/sla/policies/" + encodeURIComponent(id) + "/set-default", { method: "POST", body: {} });
  }
  function listSlaBreaches(params) {
    return req(q(API + "/sla/breaches", params || {}));
  }
  /* Backend-computed overdue and at-risk legs for visible open
     tickets. Summary counts cover all visible legs; items are
     paginated by limit. Default threshold is the next 4 hours,
     including legs already overdue. */
  function listSlaWarnings(params) {
    return req(q(API + "/sla/warnings",
      Object.assign({ within_minutes: 240, include_overdue: true, limit: 500 }, params || {})));
  }
  function acknowledgeSlaBreach(id) {
    return req(API + "/sla/breaches/" + encodeURIComponent(id) + "/acknowledge", { method: "POST", body: {} });
  }
  function resolveSlaBreach(id) {
    return req(API + "/sla/breaches/" + encodeURIComponent(id) + "/resolve", { method: "POST", body: {} });
  }
  /* Current on-call holders as an escalation target preview. The
     backend routes nothing: rules keep their fixed users. */
  function slaEscalationTargets(params) {
    return req(q(API + "/sla/escalation-targets",
      Object.assign({ limit: 500 }, params || {})));
  }
  function listEscalationRules() {
    return req(API + "/sla/escalation-rules");
  }
  function createEscalationRule(body) {
    return req(API + "/sla/escalation-rules", { method: "POST", body: body });
  }
  function updateEscalationRule(id, body) {
    return req(API + "/sla/escalation-rules/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteEscalationRule(id) {
    return req(API + "/sla/escalation-rules/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function listEscalationEvents(ruleId) {
    return req(API + "/sla/escalation-rules/" + encodeURIComponent(ruleId) + "/events");
  }
  function getPriorityMatrix(orgId) {
    return req(API + "/organizations/" + encodeURIComponent(orgId) + "/priority-matrix");
  }
  function setPriorityMatrix(orgId, matrix) {
    return req(API + "/organizations/" + encodeURIComponent(orgId) + "/priority-matrix", {
      method: "PUT", body: { matrix: matrix },
    });
  }

  /* ---------------- major incidents ---------------- */
  function listMajorIncidents() {
    return req(API + "/problems/incidents");
  }
  function getMajorIncident(id) {
    return req(API + "/problems/incidents/" + encodeURIComponent(id));
  }
  function declareMajorIncident(body) {
    return req(API + "/problems/incidents", { method: "POST", body: body });
  }
  function updateMajorIncident(id, body) {
    return req(API + "/problems/incidents/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function listMajorIncidentNotes(id) {
    return listWithTotal(API + "/problems/incidents/" + encodeURIComponent(id) + "/notes", { limit: 500 });
  }
  function createMajorIncidentNote(id, body, isInternal) {
    return req(API + "/problems/incidents/" + encodeURIComponent(id) + "/notes", {
      method: "POST", body: { body: body, is_internal: !!isInternal },
    });
  }
  function listMajorIncidentAttachments(id) {
    return listWithTotal(API + "/problems/incidents/" + encodeURIComponent(id) + "/attachments", { limit: 500 });
  }
  function createMajorIncidentAttachment(id, body) {
    return req(API + "/problems/incidents/" + encodeURIComponent(id) + "/attachments", {
      method: "POST", body: body,
    });
  }
  function downloadMajorIncidentAttachment(id, attachmentId) {
    return req(API + "/problems/incidents/" + encodeURIComponent(id) +
      "/attachments/" + encodeURIComponent(attachmentId) + "/download");
  }
  function deleteMajorIncidentAttachment(id, attachmentId) {
    return req(API + "/problems/incidents/" + encodeURIComponent(id) +
      "/attachments/" + encodeURIComponent(attachmentId), { method: "DELETE" });
  }

  /* ---------------- workflows + automation ---------------- */
  function listWorkflows() {
    return listWithTotal(API + "/workflows", { limit: 500 });
  }
  function createWorkflow(body) {
    return req(API + "/workflows", { method: "POST", body: body });
  }
  function updateWorkflow(id, body) {
    return req(API + "/workflows/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteWorkflow(id) {
    return req(API + "/workflows/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function publishWorkflow(id) {
    return req(API + "/workflows/" + encodeURIComponent(id) + "/publish", { method: "POST", body: {} });
  }
  function archiveWorkflow(id) {
    return req(API + "/workflows/" + encodeURIComponent(id) + "/archive", { method: "POST", body: {} });
  }
  function listWorkflowVersions(id) {
    return listWithTotal(API + "/workflows/" + encodeURIComponent(id) + "/versions", { limit: 500 });
  }
  function runWorkflow(id, entityType, entityId) {
    return req(API + "/workflows/" + encodeURIComponent(id) + "/run", {
      method: "POST", body: { entity_type: entityType, entity_id: entityId },
    });
  }
  function listWorkflowRuns(id) {
    return listWithTotal(API + "/workflows/" + encodeURIComponent(id) + "/runs", { limit: 200 });
  }
  function retryWorkflowRun(runId) {
    return req(API + "/workflows/runs/" + encodeURIComponent(runId) + "/retry", { method: "POST", body: {} });
  }
  function listAutomationRules() {
    return listWithTotal(API + "/workflows/automation-rules", { limit: 500 });
  }
  function createAutomationRule(body) {
    return req(API + "/workflows/automation-rules", { method: "POST", body: body });
  }
  function updateAutomationRule(id, body) {
    return req(API + "/workflows/automation-rules/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteAutomationRule(id) {
    return req(API + "/workflows/automation-rules/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function listAutomationRuleRuns(id) {
    return listWithTotal(API + "/workflows/automation-rules/" + encodeURIComponent(id) + "/runs", { limit: 200 });
  }
  function listAutomationRuns() {
    return listWithTotal(API + "/workflows/automation-runs", { limit: 200 });
  }
  function evaluateAutomationRules(trigger, entityId) {
    return req(API + "/workflows/automation-rules/evaluate", {
      method: "POST", body: { trigger: trigger, entity_type: "ticket", entity_id: entityId },
    });
  }

  /* ---------------- custom forms ---------------- */
  function listForms() {
    return listWithTotal(API + "/forms", { limit: 500 });
  }
  function createForm(body) {
    return req(API + "/forms", { method: "POST", body: body });
  }
  function updateForm(id, body) {
    return req(API + "/forms/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteForm(id) {
    return req(API + "/forms/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function addFormField(formId, body) {
    return req(API + "/forms/" + encodeURIComponent(formId) + "/fields", {
      method: "POST", body: body,
    });
  }
  function updateFormField(formId, fieldId, body) {
    return req(API + "/forms/" + encodeURIComponent(formId) + "/fields/" +
      encodeURIComponent(fieldId), { method: "PATCH", body: body });
  }
  function deleteFormField(formId, fieldId) {
    return req(API + "/forms/" + encodeURIComponent(formId) + "/fields/" +
      encodeURIComponent(fieldId), { method: "DELETE" });
  }
  function listFormTicketValues(formId, ticketId) {
    return listWithTotal(API + "/forms/" + encodeURIComponent(formId) + "/tickets/" +
      encodeURIComponent(ticketId) + "/values", { limit: 500 });
  }
  function submitFormTicketValues(formId, ticketId, values) {
    return req(API + "/forms/" + encodeURIComponent(formId) + "/tickets/" +
      encodeURIComponent(ticketId) + "/values", {
      method: "POST", body: { values: values },
    });
  }
  function listTicketForms(ticketId) {
    return listWithTotal(API + "/forms/tickets/" + encodeURIComponent(ticketId) + "/values", { limit: 500 });
  }
  /* ---------------- reporting: dashboards, reports, schedules ---------------- */
  function listDashboards() {
    return listWithTotal(API + "/dashboards", { limit: 500 });
  }
  function createDashboard(body) {
    return req(API + "/dashboards", { method: "POST", body: body });
  }
  function updateDashboard(id, body) {
    return req(API + "/dashboards/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteDashboard(id) {
    return req(API + "/dashboards/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function addDashboardWidget(dashboardId, body) {
    return req(API + "/dashboards/" + encodeURIComponent(dashboardId) + "/widgets", {
      method: "POST", body: body,
    });
  }
  function updateDashboardWidget(dashboardId, widgetId, body) {
    return req(API + "/dashboards/" + encodeURIComponent(dashboardId) + "/widgets/" +
      encodeURIComponent(widgetId), { method: "PATCH", body: body });
  }
  function deleteDashboardWidget(dashboardId, widgetId) {
    return req(API + "/dashboards/" + encodeURIComponent(dashboardId) + "/widgets/" +
      encodeURIComponent(widgetId), { method: "DELETE" });
  }
  function dashboardData(id) {
    return req(API + "/dashboards/" + encodeURIComponent(id) + "/data");
  }
  function listReports() {
    return listWithTotal(API + "/reports", { limit: 500 });
  }
  function reportRegistry() {
    return req(API + "/reports/registry");
  }
  function createReport(body) {
    return req(API + "/reports", { method: "POST", body: body });
  }
  function updateReport(id, body) {
    return req(API + "/reports/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteReport(id) {
    return req(API + "/reports/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function generateReport(id) {
    return req(q(API + "/reports/" + encodeURIComponent(id) + "/generate", { format: "json" }),
      { method: "POST", body: {} });
  }
  function listSchedules() {
    return listWithTotal(API + "/reports/schedules", { limit: 500 });
  }
  function createSchedule(reportId, body) {
    return req(API + "/reports/" + encodeURIComponent(reportId) + "/schedules", {
      method: "POST", body: body,
    });
  }
  function updateSchedule(reportId, scheduleId, body) {
    return req(API + "/reports/" + encodeURIComponent(reportId) + "/schedules/" +
      encodeURIComponent(scheduleId), { method: "PATCH", body: body });
  }
  function deleteSchedule(reportId, scheduleId) {
    return req(API + "/reports/" + encodeURIComponent(reportId) + "/schedules/" +
      encodeURIComponent(scheduleId), { method: "DELETE" });
  }
  function runSchedule(reportId, scheduleId) {
    return req(API + "/reports/" + encodeURIComponent(reportId) + "/schedules/" +
      encodeURIComponent(scheduleId) + "/run", { method: "POST", body: {} });
  }
  /* Excel generation returns JSON base64 (the frozen API client
     parses JSON only), same payload shape as attachment downloads;
     saveAttachmentDownload turns it into a real .xlsx download. */
  function generateReportXlsx(id) {
    return req(q(API + "/reports/" + encodeURIComponent(id) + "/generate",
      { format: "xlsx", encoding: "base64" }), { method: "POST", body: {} });
  }
  function listScheduleRuns(reportId, scheduleId) {
    return listWithTotal(API + "/reports/" + encodeURIComponent(reportId) +
      "/schedules/" + encodeURIComponent(scheduleId) + "/runs", { limit: 50 });
  }


  /* ---------------- templates, recurring tickets, surveys ---------------- */
  function listTemplates() {
    return listWithTotal(API + "/tickets/templates", { limit: 500 });
  }
  function createTemplate(body) {
    return req(API + "/tickets/templates", { method: "POST", body: body });
  }
  function updateTemplate(id, body) {
    return req(API + "/tickets/templates/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteTemplate(id) {
    return req(API + "/tickets/templates/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function applyTemplate(id) {
    return req(API + "/tickets/templates/" + encodeURIComponent(id) + "/apply",
      { method: "POST", body: {} });
  }
  /* Incident playbook checklists (candidate 6). Templates copy onto
     a ticket as snapshots; checking a step records actor and time
     and never moves ticket status. */
  function listPlaybooks() {
    return listWithTotal(API + "/tickets/playbooks", { limit: 500 });
  }
  function createPlaybook(body) {
    return req(API + "/tickets/playbooks", { method: "POST", body: body });
  }
  function updatePlaybook(id, body) {
    return req(API + "/tickets/playbooks/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deletePlaybook(id) {
    return req(API + "/tickets/playbooks/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function listTicketChecklists(ticketId) {
    return listWithTotal(API + "/tickets/" + encodeURIComponent(ticketId) + "/playbook-checklists", { limit: 500 });
  }
  function applyPlaybook(ticketId, playbookId) {
    return req(API + "/tickets/" + encodeURIComponent(ticketId) + "/playbook-checklists",
      { method: "POST", body: { playbook_id: playbookId } });
  }
  function updateChecklistItem(ticketId, checklistId, itemId, body) {
    return req(API + "/tickets/" + encodeURIComponent(ticketId) +
      "/playbook-checklists/" + encodeURIComponent(checklistId) +
      "/items/" + encodeURIComponent(itemId), { method: "PATCH", body: body });
  }
  function deleteTicketChecklist(ticketId, checklistId) {
    return req(API + "/tickets/" + encodeURIComponent(ticketId) +
      "/playbook-checklists/" + encodeURIComponent(checklistId), { method: "DELETE" });
  }
  function listRecurring() {
    return listWithTotal(API + "/tickets/recurring", { limit: 500 });
  }
  function createRecurring(body) {
    return req(API + "/tickets/recurring", { method: "POST", body: body });
  }
  function updateRecurring(id, body) {
    return req(API + "/tickets/recurring/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteRecurring(id) {
    return req(API + "/tickets/recurring/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function listSurveys() {
    return listWithTotal(API + "/tickets/surveys", { limit: 500 });
  }
  function createSurvey(body) {
    return req(API + "/tickets/surveys", { method: "POST", body: body });
  }
  function updateSurvey(id, body) {
    return req(API + "/tickets/surveys/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteSurvey(id) {
    return req(API + "/tickets/surveys/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function listSurveyResponses(surveyId) {
    return listWithTotal(API + "/tickets/surveys/" + encodeURIComponent(surveyId) + "/responses", { limit: 500 });
  }
  function submitSurveyResponse(surveyId, body) {
    return req(API + "/tickets/surveys/" + encodeURIComponent(surveyId) + "/responses",
      { method: "POST", body: body });
  }

  /* ---------------- releases and feature flags (internal) ---------------- */
  function listReleases() {
    return listWithTotal(API + "/releases", { limit: 500 });
  }
  function createRelease(body) {
    return req(API + "/releases", { method: "POST", body: body });
  }
  function updateRelease(id, body) {
    return req(API + "/releases/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteRelease(id) {
    return req(API + "/releases/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function listFeatureFlags() {
    return listWithTotal(API + "/feature-flags", { limit: 500 });
  }
  function createFeatureFlag(body) {
    return req(API + "/feature-flags", { method: "POST", body: body });
  }
  function updateFeatureFlag(key, body) {
    return req(API + "/feature-flags/" + encodeURIComponent(key), { method: "PATCH", body: body });
  }
  function deleteFeatureFlag(key) {
    return req(API + "/feature-flags/" + encodeURIComponent(key), { method: "DELETE" });
  }
  function evaluateFeatureFlag(key) {
    return req(API + "/feature-flags/" + encodeURIComponent(key) + "/evaluate");
  }

  /* ---------------- on-call schedules ---------------- */
  function listOnCallSchedules() {
    return listWithTotal(API + "/on-call/schedules", { limit: 500 });
  }
  function getOnCallSchedule(id) {
    return req(API + "/on-call/schedules/" + encodeURIComponent(id));
  }
  function createOnCallSchedule(body) {
    return req(API + "/on-call/schedules", { method: "POST", body: body });
  }
  function updateOnCallSchedule(id, body) {
    return req(API + "/on-call/schedules/" + encodeURIComponent(id), { method: "PATCH", body: body });
  }
  function deleteOnCallSchedule(id) {
    return req(API + "/on-call/schedules/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function currentOnCall() {
    return listWithTotal(API + "/on-call/current", { limit: 500 });
  }
  function createOnCallOverride(scheduleId, body) {
    return req(API + "/on-call/schedules/" + encodeURIComponent(scheduleId) + "/overrides",
      { method: "POST", body: body });
  }
  function updateOnCallOverride(scheduleId, overrideId, body) {
    return req(API + "/on-call/schedules/" + encodeURIComponent(scheduleId) +
      "/overrides/" + encodeURIComponent(overrideId), { method: "PATCH", body: body });
  }
  function deleteOnCallOverride(scheduleId, overrideId) {
    return req(API + "/on-call/schedules/" + encodeURIComponent(scheduleId) +
      "/overrides/" + encodeURIComponent(overrideId), { method: "DELETE" });
  }

  function unreadCount() {
    return req(API + "/notifications/unread-count").then(function (d) {
      if (d && typeof d.unread === "number") return d.unread;
      throw new Error("Unread count response had no count.");
    });
  }
  function listNotifications(limit) {
    return listWithTotal(API + "/notifications", { limit: limit || 20 });
  }
  function markRead(id) {
    return req(API + "/notifications/" + encodeURIComponent(id) + "/read", { method: "POST", body: {} });
  }
  function markAllRead() {
    return req(API + "/notifications/read-all", { method: "POST", body: {} });
  }
  function mailboxRoles() {
    return req(API + "/email/mailboxes/roles");
  }
  function gmailAuthorizeUrl(role) {
    return req(q(API + "/email/mailboxes/gmail/authorize", { role: role }));
  }

  /* ---------------- mapping ---------------- */
  var PRI = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };
  function priLabel(p) { return PRI[String(p || "").toLowerCase()] || "Medium"; }
  var STATUS = { open: "Open", in_progress: "In Progress", pending: "Pending", resolved: "Resolved", closed: "Closed", on_hold: "On Hold" };
  /* Unknown or missing values stay unknown, with the recorded value
     preserved. They never default to Open or Portal, which would
     hide malformed or newer backend values. */
  function statusLabel(s) {
    var key = String(s || "").trim().toLowerCase();
    if (STATUS[key]) return STATUS[key];
    return key ? "Unknown status (recorded: " + String(s).trim() + ")" : "Unknown status";
  }
  var SOURCE = { portal: "Portal", email: "Email", api: "API", import: "Import", technician: "Technician" };
  function sourceLabel(s) {
    var key = String(s || "").trim().toLowerCase();
    if (SOURCE[key]) return SOURCE[key];
    return key ? "Unknown source (recorded: " + String(s).trim() + ")" : "Unknown source";
  }
  /* SLA legs still owed: a leg already satisfied (first response
     recorded, or the ticket resolved/closed) must not read Overdue or
     Breached just because its due time has passed. */
  function slaOpenLegDues(t) {
    var dues = [];
    var status = String(t.status || "").toLowerCase();
    /* A resolved or closed ticket owes neither leg, even when no
       first response was recorded before it was resolved. */
    if (t.resolved_at || status === "resolved" || status === "closed") return dues;
    if (!t.first_response_at && t.first_response_due_at) dues.push(t.first_response_due_at);
    if (t.resolution_due_at) dues.push(t.resolution_due_at);
    return dues.filter(function (d) { return !isNaN(Date.parse(d)); })
      .sort(function (a, b) { return Date.parse(a) - Date.parse(b); });
  }
  function slaText(t) {
    var dues = slaOpenLegDues(t);
    if (!dues.length) return "—";
    if (t.sla_breached) return "Breached";
    return dueText(dues[0]) || "—";
  }
  function slaState(t) {
    var dues = slaOpenLegDues(t);
    if (!dues.length) return "";
    if (t.sla_breached) return "breached";
    var ms = Date.parse(dues[0]) - Date.now();
    if (ms < 0) return "breached";
    if (ms < 4 * 3600 * 1000) return "warn";
    return "";
  }
  // Map a backend TicketOut to the shape the demo list/detail pages render.
  // `mineId` (optional) marks the caller's own tickets for the "My Tickets" tab.
  function mapTicket(t, mineId) {
    var st = slaState(t);
    return {
      uuid: t.id,
      id: t.number, // display number, e.g. INC-000001
      title: t.title,
      category: t.category || "General",
      subcategory: t.subcategory || "",
      priority: priLabel(t.priority),
      priorityKey: String(t.priority || "medium").toLowerCase(),
      status: String(t.status || "").trim().toLowerCase(),
      statusLabel: statusLabel(t.status),
      sla: slaText(t),
      slaState: st,
      assignee: t.assignee_id ? displayName(t.assignee_id) : "Unassigned",
      assigneeId: t.assignee_id || null,
      requesterId: t.requester_id || null,
      requesterName: t.requester_id ? displayName(t.requester_id) : "—",
      group: groupName(t.assignment_group_id) || "",
      groupId: t.assignment_group_id || null,
      assignmentState: t.assignment_state || "unassigned",
      source: sourceLabel(t.source),
      sourceKey: String(t.source || "").trim().toLowerCase(),
      requestType: t.request_type || "incident",
      impact: t.impact || "",
      urgency: t.urgency || "",
      affectedService: t.affected_service || "",
      desc: t.description || "",
      req: (t.requester_id ? displayName(t.requester_id) : "Requester unknown") +
        " · " + sourceLabel(t.source),
      created: t.created_at,
      updated: relTime(t.updated_at),
      /* Ascending sort key: undated tickets go last, not to year 2000
         (Date.parse(0)) and not to the top. */
      updatedSort: (function () {
        var ts = Date.parse(t.updated_at || t.created_at || "");
        return isNaN(ts) ? Number.MAX_SAFE_INTEGER : -ts;
      })(),
      _mine: !!(mineId && t.assignee_id && String(t.assignee_id) === String(mineId)),
      _raw: t,
    };
  }
  function ticketUrl(t) {
    return "null-itsm-ticket-detail.html?id=" + encodeURIComponent(t.id || t.uuid);
  }
  var PROBLEM_STATUS = { open: "Open", investigating: "Investigating", root_cause_identified: "Root Cause Identified", resolved: "Resolved", closed: "Closed" };
  function problemStatusLabel(s) { return PROBLEM_STATUS[String(s || "").toLowerCase()] || "Open"; }
  // Map a backend ProblemOut to the shape the problem list page renders.
  function mapProblem(p) {
    var st = String(p.status || "open").toLowerCase();
    return {
      uuid: p.id,
      id: p.number, // display number, e.g. PRB-000001
      title: p.title,
      priority: priLabel(p.priority),
      priorityKey: String(p.priority || "medium").toLowerCase(),
      status: problemStatusLabel(st),
      statusKey: st,
      incidents: "\u2014", // the backend does not return a linked-incident count
      assignee: p.assignee_id ? displayName(p.assignee_id) : "Unassigned",
      assigneeId: p.assignee_id || null,
      desc: p.description || "",
      opened: relTime(p.created_at),
      created: p.created_at,
      _raw: p,
    };
  }
  var CHANGE_STATUS = { draft: "Draft", pending_approval: "Pending Approval", approved: "Approved", scheduled: "Scheduled", implementing: "In Progress", implemented: "Completed", failed: "Failed", rolled_back: "Rolled Back", closed: "Closed", cancelled: "Cancelled" };
  function changeStatusLabel(s) { return CHANGE_STATUS[String(s || "").toLowerCase()] || "Draft"; }
  // Map a backend ChangeOut to the shape the changes list page renders.
  function mapChange(c) {
    var st = String(c.status || "draft").toLowerCase();
    var when = c.scheduled_at || c.implementation_window_start;
    return {
      uuid: c.id,
      ref: c.number, // display number, e.g. CHG-000001
      title: c.title,
      risk: cap(String(c.risk || "medium").toLowerCase()),
      riskKey: String(c.risk || "medium").toLowerCase(),
      type: cap(String(c.type || "normal").toLowerCase()),
      typeKey: String(c.type || "normal").toLowerCase(),
      status: st,
      statusLabel: changeStatusLabel(st),
      cab: true, // every submitted backend change goes through assigned approval
      assignedApproverIds: c.assigned_approver_ids || [],
      approvalQuorum: c.approval_quorum || 1,
      approvalsReceived: c.approvals_received || 0,
      pendingApproverIds: c.pending_approver_ids || [],
      /* Approval-row detail for the changes:approve gate. The list
         payload may carry pending approval rows (with
         assignment_source) now or in a later backend shape; read
         every plausible field and stay empty when none is sent, in
         which case the page requires changes:approve. */
      pendingApprovalRows: (c.pending_approvals || c.pending_approval_rows ||
        (c.approvals || []).filter(function (a) { return a && a.status === "pending"; }) || [])
        .map(function (a) {
          return { approver_id: a.approver_id || a.approverId || null,
            assignment_source: a.assignment_source || a.assignmentSource || null };
        }),
      myAssignmentSource: c.my_assignment_source || c.assignment_source || null,
      requesterId: c.requester_id || null,
      when: when ? fmtDateTime(when) : "TBD",
      desc: c.description || "",
      created: c.created_at,
      _raw: c,
    };
  }

  /* ---------------- banners ---------------- */
  function injectStyle() {
    if (document.getElementById("null-tickets-style")) return;
    var st = document.createElement("style");
    st.id = "null-tickets-style";
    st.textContent = [
      ".null-api-banner{margin:14px 22px 0;padding:12px 16px;border-radius:10px;font-size:13.5px;line-height:1.5;border:1px solid}",
      ".null-api-banner.down{background:#FFF4E0;border-color:#E8C87A;color:#5C430A}",
      ".null-api-banner.signedout{background:#F3EDFB;border-color:#C9A8E8;color:#3D2A5C}",
      ".null-api-banner a{font-weight:700;color:inherit}",
      ".null-api-banner b{font-weight:700}",
      ".null-denied{max-width:640px;margin:60px auto;padding:32px 28px;background:#FBF9F4;border:1px solid #E5DED2;border-radius:14px;text-align:center}",
      ".null-denied h2{font-family:Georgia,'Times New Roman',serif;font-size:28px;margin:0 0 10px}",
      ".null-denied p{color:#5A544A;line-height:1.6;margin:0 0 18px}",
      ".null-denied .btn{display:inline-block;background:#171512;color:#F5F1E6;border-radius:8px;padding:10px 18px;text-decoration:none;font-weight:700}",
      // Scoped to .null-legacy (the dynamically created legacy panel):
      // the restyled shell renders its own #null-shell-notif-panel, styled
      // by css/null-shell.css. Unscoped rules here used to override the
      // shell panel (position:fixed, beige background) and distort its list.
      ".null-notif-panel.null-legacy{position:fixed;width:360px;max-width:calc(100vw - 24px);max-height:440px;overflow:auto;background:#FBF9F4;border:1px solid #E5DED2;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.18);z-index:9999;font-size:13.5px}",
      ".null-legacy .null-notif-head{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid #E5DED2;font-weight:700}",
      ".null-legacy .null-notif-head button{border:0;background:none;color:#6B4E9E;font-weight:700;cursor:pointer;font-size:12.5px}",
      ".null-legacy .null-notif-item{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #EFE9DC;background:none;padding:11px 14px;cursor:pointer;font:inherit;color:inherit}",
      ".null-legacy .null-notif-item:hover{background:#F3EEE1}",
      ".null-legacy .null-notif-item.unread{background:#F3EDFB}",
      ".null-legacy .null-notif-item .nt-type{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#6B4E9E;margin-right:6px}",
      ".null-legacy .null-notif-item .nt-time{color:#8A8375;font-size:12px}",
      ".null-legacy .null-notif-item .nt-title{font-weight:700;margin:2px 0}",
      ".null-legacy .null-notif-item .nt-body{color:#5A544A;line-height:1.45}",
      ".null-legacy .null-notif-empty{padding:22px 14px;text-align:center;color:#8A8375}",
      ".null-mention-list{position:absolute;z-index:9998;background:#fff;border:1px solid #DDD5C5;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.16);max-height:220px;overflow:auto;min-width:260px}",
      ".null-mention-item{display:flex;align-items:center;gap:9px;width:100%;border:0;background:none;padding:8px 10px;cursor:pointer;font:inherit;text-align:left}",
      ".null-mention-item.sel,.null-mention-item:hover{background:#F3EDFB}",
      ".null-mention-ava{width:26px;height:26px;border-radius:50%;background:#171512;color:#F5F1E6;display:grid;place-items:center;font-size:11px;font-weight:700;flex:0 0 auto}",
      ".null-mention-item .nm-name{font-weight:700}",
      ".null-mention-item .nm-meta{color:#8A8375;font-size:12px}",
      ".null-mention-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}",
      ".null-mention-chip{background:#F3EDFB;border:1px solid #C9A8E8;border-radius:20px;padding:3px 10px;font-size:12px;font-weight:600;color:#3D2A5C}",
    ].join("\n");
    document.head.appendChild(st);
  }
  function showApiBanner(kind) {
    injectStyle();
    if (document.getElementById("null-api-banner")) return;
    var main = document.querySelector("main") || document.body;
    var div = document.createElement("div");
    div.id = "null-api-banner";
    div.className = "null-api-banner " + kind;
    if (kind === "down") {
      div.innerHTML = "<b>The NULL backend is unreachable right now.</b> This page is showing browser-stored demo data, not live tickets. Live data returns when the backend is back — nothing here has been sent to the server.";
    } else if (kind === "signedout") {
      div.innerHTML = "<b>Live backend available — sign in to connect.</b> You are signed in to the demo view. <a href=\"null-itsm-sign-in.html\">Sign in with your NULL account</a> to load live tickets from the backend.";
    }
    if (main.firstChild) main.insertBefore(div, main.firstChild);
    else main.appendChild(div);
  }

  /* ---------------- navigation gating (spec 1) ---------------- */
  // Sidebar href -> backend module key. null = not a backend module (left alone).
  var MODULE_LINKS = {
    "null-itsm-command-center.html": "dashboards",
    "null-itsm-tickets.html": "tickets",
    "null-itsm-ticket-queue.html": "tickets",
    "null-itsm-ticket-detail.html": "tickets",
    "null-itsm-requests.html": "requests",
    "null-itsm-knowledge-base.html": "knowledge_base",
    "null-itsm-service-catalog.html": null,
    "null-itsm-endpoints.html": "endpoints",
    "null-itsm-patching.html": "patching",
    "null-itsm-vulnerabilities.html": "vulnerabilities",
    "null-itsm-cmdb.html": "assets",
    "null-itsm-changes.html": "changes",
    "null-itsm-problem-management.html": "problems",
    "null-itsm-analytics.html": "reports",
    "null-itsm-sla.html": "sla",
    "null-itsm-major-incidents.html": "incidents",
    "null-itsm-workflows.html": "workflows",
    "null-itsm-forms.html": "forms",
    "null-itsm-reporting.html": "reports",
    "null-itsm-templates.html": "templates",
    "null-itsm-releases.html": "releases",
    "null-itsm-on-call.html": "oncall",
    "null-itsm-platform-settings.html": "organizations",
    "null-itsm-assignment-groups.html": "assignment_groups",
    "null-itsm-organization-users.html": "users",
  };
  var MODULE_LABELS = {
    dashboards: "Command Center", tickets: "Tickets", requests: "Requests",
    knowledge_base: "Knowledge Base", endpoints: "Endpoints", patching: "Patching",
    vulnerabilities: "Vulnerabilities", assets: "CMDB", changes: "Changes",
    problems: "Problem Management", reports: "Reports & Analytics",
    sla: "Service Level Management", incidents: "Major Incidents",
    workflows: "Workflows", forms: "Forms", reporting: "Reporting",
    templates: "Templates",
    releases: "Releases", oncall: "On-Call",
    organizations: "Platform Settings", assignment_groups: "Assignment Groups",
    users: "Organization Users",
  };
  // Returns true when the CURRENT page is denied (caller must stop rendering).
  function applyNavGating() {
    if (!_me) return false;
    var current = (window.location.pathname.split("/").pop() || "").toLowerCase();
    var currentModule = MODULE_LINKS[current];
    var denied = false;
    if (currentModule && !hasModule(currentModule)) {
      denied = true;
      showAccessDenied(MODULE_LABELS[currentModule] || currentModule);
    }
    // Hide sidebar links the caller may not open. Never hardcode by role name.
    var links = document.querySelectorAll("aside a[href], nav a[href], .sidebar a[href]");
    var hiddenByGroup = {};
    var totalByGroup = {};
    links.forEach(function (a) {
      var href = (a.getAttribute("href") || "").split("?")[0].split("#")[0];
      var file = href.split("/").pop().toLowerCase();
      var mod = MODULE_LINKS[file];
      if (!mod) return;
      var group = a.closest(".nav-group");
      var gid = group ? (group.id || group.className) : "";
      totalByGroup[gid] = (totalByGroup[gid] || 0) + 1;
      if (!hasModule(mod)) {
        a.style.display = "none";
        a.setAttribute("aria-hidden", "true");
        hiddenByGroup[gid] = (hiddenByGroup[gid] || 0) + 1;
      }
    });
    // Hide a nav group whose every link is hidden.
    document.querySelectorAll(".nav-group").forEach(function (g) {
      var gid = g.id || g.className;
      if (totalByGroup[gid] && hiddenByGroup[gid] === totalByGroup[gid]) g.style.display = "none";
    });
    return denied;
  }
  function showAccessDenied(moduleLabel) {
    injectStyle();
    var main = document.querySelector("main") || document.body;
    var div = document.createElement("div");
    div.className = "null-denied";
    div.innerHTML = "<h2>Access denied</h2><p>You don’t have permission to open <b>" + esc(moduleLabel || "this module") + "</b>. " +
      "Your access is set by your organization administrator — if you need it, ask them to grant it.</p>" +
      "<a class=\"btn\" href=\"null-itsm-command-center.html\">Return to Command Center</a>";
    main.innerHTML = "";
    main.appendChild(div);
    document.title = "Access denied — NULL ITSM";
  }

  /* ---------------- bell notifications ---------------- */
  /* One bell: the shell top bar (#null-shell-bell +
     #null-shell-notif-panel, rendered by js/null-shell.js). This
     module fills it with live notifications in API mode and labels
     it honestly in demo, backend-down, and signed-out states. It
     auto-boots on every page that loads this client and renders the
     shell, so pages that never called initBell() no longer show a
     static empty panel in API mode. The old legacy bell
     (#bellBtn) existed only on the frozen organization-users page,
     which does not load this client, so that code path was dead
     and is removed; that page needs a freeze exception. */
  var _bellWired = false;
  var _bellSeq = 0;
  var _bellPollTimer = null;
  var _bellPollFailures = 0;

  function initBell() {
    if (_bellWired) return;
    var tries = 0;
    (function waitShell() {
      var shellBtn = document.getElementById("null-shell-bell");
      if (shellBtn) { initShellBell(shellBtn); return; }
      if (++tries < 15) setTimeout(waitShell, 200);
    })();
  }
  function initShellBell(btn) {
    if (_bellWired) return;
    _bellWired = true;
    refreshBellBadge();
    btn.addEventListener("click", function () {
      // The shell's own handler (registered at render) already toggled
      // #null-shell-notif-panel.hidden by the time this listener runs.
      var panel = document.getElementById("null-shell-notif-panel");
      if (panel && !panel.hidden) populateShellPanel(panel);
    });
    startBellPolling();
  }
  function startBellPolling() {
    if (_bellPollTimer) return;
    _bellPollTimer = setInterval(function () {
      if (document.hidden) return;
      refreshBellBadge().then(function (ok) {
        if (ok) { _bellPollFailures = 0; return; }
        _bellPollFailures += 1;
        if (_bellPollFailures >= 3) {
          // Stop polling a failing backend and stop presenting the
          // last known count as current.
          clearInterval(_bellPollTimer);
          _bellPollTimer = null;
          setBadge(null);
        }
      });
    }, 60000);
  }
  // Demo, backend-down, and signed-out states have no live
  // notifications. Say so in the panel instead of showing the
  // shell's static empty state, which reads as "caught up".
  function labelBellUnavailable(state) {
    var tries = 0;
    (function waitShell() {
      var btn = document.getElementById("null-shell-bell");
      var panel = document.getElementById("null-shell-notif-panel");
      if (!btn || !panel) {
        if (++tries < 15) setTimeout(waitShell, 200);
        return;
      }
      if (_bellWired) return;
      var copy = state === "down"
        ? "Notifications could not load because the backend is unreachable. Nothing here is live."
        : state === "signedout"
          ? "Sign in with your NULL account to see your notifications."
          : "Demo view: notifications are live in the backend. Sign in to a live workspace to see yours.";
      panel.innerHTML = '<div class="np-head">Notifications<span>Not live</span></div>' +
        '<div class="null-notif-empty">' + esc(copy) + '</div>';
      setBadge(0);
      btn.setAttribute("aria-label", "Notifications (not live in this view)");
    })();
  }
  function notifHref(rtype, rid) {
    if (!rid) return "#";
    var id = encodeURIComponent(rid);
    if (rtype === "ticket") return "null-itsm-ticket-detail.html?id=" + id;
    if (rtype === "problem") return "null-itsm-ticket-detail.html?type=problem&id=" + id;
    if (rtype === "change") return "null-itsm-ticket-detail.html?type=change&id=" + id;
    if (rtype === "major_incident" || rtype === "incident") {
      return "null-itsm-major-incidents.html?id=" + id;
    }
    // Requests and knowledge articles have no per-record URL the
    // page reads yet, so these land on the list; documented.
    if (rtype === "request") return "null-itsm-requests.html";
    if (rtype === "knowledge_article" || rtype === "article") return "null-itsm-knowledge-base.html";
    return "#";
  }
  function bellHead(stateText, markAllDisabled, markAllTitle) {
    return '<div class="np-head">Notifications<span>' + esc(stateText) + '</span>' +
      '<button type="button" id="null-notif-readall"' +
      (markAllDisabled ? ' disabled title="' + esc(markAllTitle || "") + '"' : "") +
      ' style="border:0;background:none;font:inherit;font-size:12px;font-weight:700;color:var(--purple,#6B4E9E);cursor:pointer;padding:0' +
      (markAllDisabled ? ';opacity:.45;cursor:default' : "") +
      '">Mark all read</button></div>';
  }
  function populateShellPanel(panel) {
    var seq = ++_bellSeq;
    panel.setAttribute("aria-busy", "true");
    panel.innerHTML = bellHead("Loading", true, "Notifications are still loading.") +
      '<div class="null-notif-empty">Loading notifications…</div>';
    /* Marking read needs notifications:read on the backend. Load
       permissions first so a role without that code is not offered
       mark-read calls that would only fail; if permissions cannot
       load, keep the previous behaviour rather than guessing. */
    var canMarkRead = true;
    Promise.all([listNotifications(20), unreadCount().catch(function () { return null; }),
      me().then(function () { canMarkRead = hasPerm("notifications:read"); },
        function () { canMarkRead = true; })])
    .then(function (parts) {
      if (seq !== _bellSeq) return;
      panel.removeAttribute("aria-busy");
      var rows = Array.isArray(parts[0]) ? parts[0] : [];
      /* The badge and header come from the server unread count,
         never from this latest-20 page. If the count request
         failed, say the count is unavailable instead of deriving
         one from the page or claiming nothing is new. */
      var unread = parts[1];
      var anyUnread = rows.some(function (n) { return !n.read_at; });
      setBadge(unread);
      var head = bellHead(
        unread === null ? "Unread count unavailable"
          : unread ? unread + " unread" : "Nothing new",
        unread === 0 || !rows.length || !canMarkRead,
        !canMarkRead ? "Marking notifications read needs notification read access, which your role does not have."
          : !rows.length ? "There are no notifications to mark read."
          : "Nothing unread to mark read.");
      if (!rows.length) {
        panel.innerHTML = head + '<div class="null-notif-empty">' +
          (unread === null
            ? "No notifications in the latest list, and the unread count could not be loaded."
            : "No notifications yet.") + '</div>';
        wireMarkAll(panel);
        return;
      }
      var lis = rows.map(function (n) {
        var href = notifHref(n.resource_type, n.resource_id);
        return '<li class="null-notif-item' + (n.read_at ? "" : " unread") + '"><a href="' + esc(href) + '" data-notif-id="' + esc(n.id) + '" data-notif-resource="' + esc(n.resource_type || "") + '" data-notif-resource-id="' + esc(n.resource_id || "") + '">' +
          '<span class="dot" aria-hidden="true"></span>' +
          '<span><span class="np-title">' + esc(n.title || "") + '</span>' +
          (n.body ? '<span class="np-body">' + esc(n.body) + '</span>' : "") +
          '<span class="np-time">' + esc(relTime(n.created_at)) + '</span>' +
          '</span></a></li>';
      }).join("");
      var moreNote = rows.truncated
        ? '<div class="null-notif-empty">Showing the latest ' + rows.length +
          ' of ' + rows.totalCount + ' notifications.</div>'
        : "";
      panel.innerHTML = head + '<ul class="null-notif-list">' + lis + '</ul>' + moreNote;
      wireMarkAll(panel);
      panel.querySelectorAll("a[data-notif-id]").forEach(function (a) {
        a.addEventListener("click", function (e) {
          e.stopPropagation();
          var id = a.getAttribute("data-notif-id");
          var href = notifHref(a.getAttribute("data-notif-resource"),
            a.getAttribute("data-notif-resource-id"));
          var item = a.closest(".null-notif-item");
          var wasUnread = item && item.classList.contains("unread");
          if (href === "#") {
            e.preventDefault();
            if (!wasUnread || !canMarkRead) return;
            markRead(id).then(function () {
              if (item) item.classList.remove("unread");
              refreshBellBadge();
            }).catch(function (err) {
              bellPanelError(panel, "Could not mark that notification read: " + errMessage(err));
            });
            return;
          }
          if (!wasUnread || !canMarkRead) return;
          // Persist the read before navigating, bounded so a slow
          // backend cannot trap the click; the destination page
          // re-fetches the badge on load either way.
          e.preventDefault();
          var done = false;
          function go() { if (!done) { done = true; window.location.href = href; } }
          setTimeout(go, 1000);
          markRead(id).then(go, go);
        });
      });
    }).catch(function (err) {
      if (seq !== _bellSeq) return;
      panel.removeAttribute("aria-busy");
      setBadge(null);
      panel.innerHTML = '<div class="np-head">Notifications<span>Error</span></div>' +
        '<div class="null-notif-empty">Could not load notifications: ' + esc(errMessage(err)) + '</div>' +
        '<div class="null-notif-empty"><button type="button" id="null-notif-retry" ' +
        'style="border:0;background:none;font:inherit;font-size:12px;font-weight:700;color:var(--purple,#6B4E9E);cursor:pointer;padding:0">Retry</button></div>';
      var retry = panel.querySelector("#null-notif-retry");
      if (retry) retry.addEventListener("click", function (e) {
        e.stopPropagation();
        populateShellPanel(panel);
      });
    });
  }
  function bellPanelError(panel, text) {
    var old = panel.querySelector(".null-notif-error");
    if (old) old.remove();
    var div = document.createElement("div");
    div.className = "null-notif-empty null-notif-error";
    div.textContent = text;
    panel.appendChild(div);
  }
  function wireMarkAll(panel) {
    var readAll = panel.querySelector("#null-notif-readall");
    if (!readAll || readAll.disabled) return;
    readAll.addEventListener("click", function (e) {
      e.stopPropagation();
      readAll.disabled = true;
      readAll.textContent = "Marking…";
      markAllRead().then(function () {
        // Repopulating re-fetches the list and the server unread
        // count; the badge is never set from a local assumption.
        populateShellPanel(panel);
      }).catch(function (err) {
        readAll.disabled = false;
        readAll.textContent = "Mark all read";
        bellPanelError(panel, "Could not mark all read: " + errMessage(err));
      });
    });
  }
  var _badgeSeq = 0;
  function refreshBellBadge() {
    var seq = ++_badgeSeq;
    return unreadCount().then(function (n) {
      if (seq !== _badgeSeq) return true; /* a newer count owns the badge */
      setBadge(n);
      return true;
    }).catch(function () { return false; });
  }
  function setBadge(n) {
    var btn = document.getElementById("null-shell-bell");
    if (n === null || n === undefined) {
      // Unknown count: hide the badge and say so, rather than
      // presenting a stale number or a fabricated zero.
      if (window.NULLTopbar && typeof window.NULLTopbar.setNotifCount === "function") {
        window.NULLTopbar.setNotifCount(0);
      }
      var b0 = document.getElementById("notifBadge");
      if (b0) b0.hidden = true;
      if (btn) btn.setAttribute("aria-label", "Notifications (unread count unavailable)");
      return;
    }
    if (btn) btn.setAttribute("aria-label",
      n > 0 ? "Notifications, " + n + " unread" : "Notifications");
    if (window.NULLTopbar && typeof window.NULLTopbar.setNotifCount === "function") {
      window.NULLTopbar.setNotifCount(n);
      return;
    }
    var b = document.getElementById("notifBadge");
    if (!b) return;
    b.textContent = String(n);
    b.hidden = !(n > 0);
  }
  /* Auto-boot: wire the bell (or label it not-live) on every page
     that renders the shell, without each page having to call
     initBell() in API mode only. Also answer the shell search on
     the endpoint pages that registered no listener, by carrying
     the query to the Endpoints list. */
  var _bellBooted = false;
  function bootBell() {
    if (_bellBooted) return;
    var file = (window.location.pathname.split("/").pop() || "").toLowerCase();
    if (file === "null-itsm-endpoint-detail.html" ||
        file === "null-itsm-endpoint-groups.html" ||
        file === "null-itsm-system-manager.html") {
      document.addEventListener("null-shell:search", function (e) {
        var q = ((e.detail && e.detail.query) || "").trim();
        if (!q) return; /* empty Enter must not navigate away */
        try { sessionStorage.setItem("null-itsm-endpoint-search", q); } catch (err) {}
        window.location.href = "null-itsm-endpoints.html";
      });
    }
    var tries = 0;
    (function waitShell() {
      if (document.getElementById("null-shell-bell")) {
        _bellBooted = true;
        whenReady(function (st) {
          if (st === "api") initBell();
          else labelBellUnavailable(st);
        });
        return;
      }
      if (++tries < 25) setTimeout(waitShell, 200);
    })();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootBell);
  } else {
    bootBell();
  }

  /* ---------------- @mention autocomplete (spec 8) ---------------- */
  // Attaches to a textarea used for INTERNAL notes only. Returns a handle:
  // { getMentionIds(), mentioned(), clear() }.
  // Inserted mentions are structured tokens: the composer keeps the exact
  // "@Full Name" strings it inserted plus their user_ids; on submit only
  // tokens still intact in the text are sent as user_ids.
  function attachMentions(textarea, ticketId, opts) {
    opts = opts || {};
    var inserted = {}; // "@Full Name" -> user_id
    var chipsBox = null;
    if (opts.chipsContainer) {
      chipsBox = typeof opts.chipsContainer === "string" ? document.querySelector(opts.chipsContainer) : opts.chipsContainer;
    }
    var list = null;
    var items = [];
    var selIdx = -1;
    var query = "";
    var seq = 0;

    function closeList() {
      if (list) { list.remove(); list = null; }
      items = []; selIdx = -1;
    }
    function renderChips() {
      if (!chipsBox) return;
      var names = Object.keys(inserted);
      chipsBox.innerHTML = names.map(function (tok) {
        return '<span class="null-mention-chip">' + esc(tok) + '</span>';
      }).join("");
    }
    function mentionAtCaret() {
      var pos = textarea.selectionStart;
      var before = textarea.value.slice(0, pos);
      /* Allow email queries (the backend matches email too) and
         Unicode letters in names. The @ must start a word so an
         address typed in prose does not open the list mid-email. */
      var m = before.match(/(^|[\s(])@([\p{L}\p{N}_' .@+-]*)$/u);
      if (!m) return null;
      return { start: before.length - m[0].length + m[1].length, query: m[2] };
    }
    function openList(anchor) {
      closeList();
      list = document.createElement("div");
      list.className = "null-mention-list";
      var r = textarea.getBoundingClientRect();
      list.style.left = Math.max(8, r.left + window.scrollX) + "px";
      list.style.top = (r.bottom + window.scrollY + 4) + "px";
      list.style.width = Math.min(340, r.width) + "px";
      document.body.appendChild(list);
      return list;
    }
    var listError = "";
    function renderList() {
      if (!list) return;
      list.innerHTML = "";
      if (!items.length) {
        var none = document.createElement("div");
        none.className = "null-notif-empty";
        none.textContent = listError
          ? "Technician search failed: " + listError + " Keep typing to retry."
          : query ? "No technicians match “" + query + "”." : "Type a name to mention a technician.";
        list.appendChild(none);
        return;
      }
      items.forEach(function (p, i) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "null-mention-item" + (i === selIdx ? " sel" : "");
        b.innerHTML = '<span class="null-mention-ava">' + esc(p.initials || initialsOf(p.full_name)) + '</span>' +
          '<span><span class="nm-name">' + esc(p.full_name) + '</span><br>' +
          '<span class="nm-meta">' + esc((p.job_title || "") + ((p.groups && p.groups.length) ? " · " + p.groups.join(", ") : "")) + '</span></span>';
        b.addEventListener("mousedown", function (e) { e.preventDefault(); choose(i); });
        list.appendChild(b);
      });
    }
    function choose(i) {
      var p = items[i];
      if (!p) return;
      var at = mentionAtCaret();
      if (!at) { closeList(); return; }
      var token = "@" + p.full_name;
      var pos = textarea.selectionStart;
      textarea.value = textarea.value.slice(0, at.start) + token + " " + textarea.value.slice(pos);
      var caret = at.start + token.length + 1;
      textarea.setSelectionRange(caret, caret);
      inserted[token] = String(p.user_id);
      renderChips();
      closeList();
      textarea.focus();
    }
    var deb = null;
    textarea.addEventListener("input", function () {
      if (opts.enabled && !opts.enabled()) { closeList(); return; }
      var at = mentionAtCaret();
      if (!at) { closeList(); return; }
      query = at.query;
      clearTimeout(deb);
      var mySeq = ++seq;
      deb = setTimeout(function () {
        mentionAutocomplete(ticketId, query).then(function (rows) {
          if (mySeq !== seq) return;
          /* openList() clears the list state (closeList resets items), so
             open it BEFORE assigning the fresh rows. */
          openList();
          listError = "";
          items = rows || [];
          selIdx = items.length ? 0 : -1;
          renderList();
        }).catch(function (err) {
          if (mySeq !== seq) return;
          /* A backend failure is not "no technicians": say so. */
          openList();
          items = [];
          selIdx = -1;
          listError = errMessage(err);
          renderList();
        });
      }, 180);
    });
    textarea.addEventListener("keydown", function (e) {
      if (!list) return;
      if (e.key === "ArrowDown") { e.preventDefault(); selIdx = Math.min(items.length - 1, selIdx + 1); renderList(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); selIdx = Math.max(0, selIdx - 1); renderList(); }
      else if (e.key === "Enter" && items.length) { e.preventDefault(); choose(selIdx < 0 ? 0 : selIdx); }
      else if (e.key === "Escape") { e.preventDefault(); closeList(); }
      else if (e.key === "Tab") { closeList(); }
    });
    textarea.addEventListener("blur", function () { setTimeout(closeList, 150); });

    return {
      getMentionIds: function () {
        var ids = [];
        Object.keys(inserted).forEach(function (tok) {
          if (textarea.value.indexOf(tok) !== -1 && ids.indexOf(inserted[tok]) === -1) ids.push(inserted[tok]);
        });
        return ids;
      },
      mentioned: function () {
        return Object.keys(inserted).filter(function (tok) { return textarea.value.indexOf(tok) !== -1; });
      },
      clear: function () { inserted = {}; renderChips(); closeList(); },
    };
  }

  /* ---------------- intake form helpers (spec 3) ---------------- */
  function fillGroupSelect(sel, opts) {
    opts = opts || {};
    if (!sel) return Promise.resolve([]);
    return groups().then(function () {
      var act = activeGroups();
      sel.innerHTML = "";
      var blank = document.createElement("option");
      blank.value = "";
      blank.textContent = opts.blankLabel || "No group — goes to the central queue";
      sel.appendChild(blank);
      act.forEach(function (g) {
        var o = document.createElement("option");
        o.value = g.id;
        o.textContent = g.name;
        sel.appendChild(o);
      });
      return act;
    });
  }
  function fillDeviceSelect(sel, ctx) {
    if (!sel) return;
    sel.innerHTML = "";
    var devices = (ctx && ctx.devices) || [];
    if (!devices.length) {
      var o = document.createElement("option");
      o.value = "";
      o.textContent = "No devices on file";
      sel.appendChild(o);
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    var blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "No device — general issue";
    sel.appendChild(blank);
    devices.forEach(function (d) {
      var o = document.createElement("option");
      o.value = d.asset_id || d.id || d.device_id || "";
      o.textContent = d.name || d.hostname || d.asset_tag || String(o.value);
      sel.appendChild(o);
    });
  }

  /* ---------------- directory (opportunistic) ----------------
     GET /api/v1/users/directory returns only id + display name for
     active organization members and is readable by any signed-in
     member, so requester/assignee names resolve without users:manage.
     Failure is silent: the UI never blocks on this, and unresolved
     names stay "Unknown user", never invented. */
  var _directoryTried = false;
  function ensureDirectory() {
    if (_directoryTried) return Promise.resolve();
    _directoryTried = true;
    /* Page through the whole directory instead of silently losing
       people past the first page; same safety cap as groups. */
    var rows = [];
    function page(offset) {
      return listWithTotal(API + "/users/directory", { limit: 500, offset: offset })
        .then(function (batch) {
          rows = rows.concat(batch);
          if (batch.length === 500 && rows.length < LIST_ALL_CAP) {
            return page(offset + 500);
          }
          rememberPeople(rows.map(function (u) {
            return { user_id: u.id, full_name: u.full_name, initials: initialsOf(u.full_name) };
          }));
        });
    }
    return page(0).catch(function () {
      /* Not permitted or unavailable: names stay unknown, but a later
         call may retry instead of the failure lasting the page
         lifetime. */
      _directoryTried = false;
    });
  }


  /* Stale-data marker shared by list pages. state=true while a reload
     is in flight (old records stay visible but dimmed and labeled
     Updating), state="stale" after a failed reload (old records stay
     but are labeled as possibly out of date), state=false clears.
     Silently-current old data under new filter values is the bug this
     prevents. */
  function markStale(region, state) {
    if (typeof region === "string") region = document.getElementById(region);
    if (!region) return;
    var el = region._nullStaleEl;
    if (!state) {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      region._nullStaleEl = null;
      region.removeAttribute("aria-busy");
      region.removeAttribute("data-stale");
      region.style.opacity = "";
      return;
    }
    if (!el) {
      el = document.createElement("p");
      el.className = "null-stale-note";
      el.setAttribute("role", "status");
      el.style.cssText = "margin:8px 0;font-size:12.5px;font-weight:700;color:var(--muted,#667085)";
      region._nullStaleEl = el;
    }
    var anchor = (region.closest && region.closest("table")) || region;
    if (anchor.parentNode && el.parentNode !== anchor.parentNode) {
      anchor.parentNode.insertBefore(el, anchor);
    }
    el.textContent = state === "stale"
      ? "The latest load failed. Anything below may be out of date."
      : "Updating\u2026";
    region.setAttribute("aria-busy", state === true ? "true" : "false");
    region.setAttribute("data-stale", state === "stale" ? "true" : "updating");
    region.style.opacity = "0.55";
  }

  /* ---------------- Ticket Queue page (spec 2) ---------------- */
  function initQueuePage() {
    var $ = function (id) { return document.getElementById(id); };
    var toastEl = $("toast");
    var toastTimer = null;
    function toast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 3200);
    }
    var state = { offset: 0, limit: 25, status: "", priority: "", category: "", source: "", search: "", sort: "created_at_desc", selected: {} };
    var current = { total: 0, unassigned: 0, counts: {}, tickets: [] };
    var myId = null;

    var queueSeq = 0;
    function loadQueue() {
      var seq = ++queueSeq;
      markStale($("qBody"), true);
      var params = { limit: state.limit, offset: state.offset, sort: state.sort };
      if (state.status) params.status = state.status;
      if (state.priority) params.priority = state.priority;
      if (state.category) params.category = state.category;
      if (state.source) params.source = state.source;
      if (state.search) params.search = state.search;
      return getQueue(params).then(function (d) {
        if (seq !== queueSeq) return; /* a newer load superseded this one */
        markStale($("qBody"), false);
        current = d || { total: 0, unassigned: 0, counts: {}, tickets: [] };
        renderCounts();
        renderRows();
      }).catch(function (err) {
        if (seq === queueSeq) markStale($("qBody"), "stale");
        throw err;
      });
    }
    function renderCounts() {
      var c = current.counts || {};
      var byPri = c.by_priority || {};
      var byCat = c.by_category || {};
      var bySrc = c.by_source || {};
      function set(id, v) { var el = $(id); if (el) el.textContent = v; }
      set("qUnassigned", current.unassigned);
      set("qTotal", current.total);
      /* total is the filtered count; the chips beside it are
         queue-wide. Label it for what it is. */
      var qt = $("qTotal");
      var qtLabel = qt && qt.parentNode ? qt.parentNode.querySelector("span") : null;
      if (qtLabel) qtLabel.textContent =
        (state.status || state.priority || state.category || state.source || state.search)
          ? "Matching filters" : "In queue";
      /* Category options come from the queue itself, so a category
         outside the static list can still be selected. */
      var catSel = $("qCategory");
      if (catSel) {
        var have = {};
        Array.prototype.forEach.call(catSel.options, function (o) { have[o.value || o.textContent] = true; });
        Object.keys(byCat).sort().forEach(function (k) {
          if (k && !have[k]) {
            var o = document.createElement("option");
            o.value = k; o.textContent = k;
            catSel.appendChild(o);
          }
        });
        if (state.category) catSel.value = state.category;
      }
      set("qHigh", (byPri.high || 0) + (byPri.critical || 0));
      set("qCritical", byPri.critical || 0);
      set("qOverdue", c.overdue || 0);
      var catParts = Object.keys(byCat).map(function (k) { return cap(k) + " " + byCat[k]; });
      var srcParts = Object.keys(bySrc).map(function (k) { return sourceLabel(k) + " " + bySrc[k]; });
      var bd = $("qBreakdown");
      if (bd) bd.textContent = (catParts.length ? "By category: " + catParts.join(" · ") : "No tickets in the queue.") +
        (srcParts.length ? "    By source: " + srcParts.join(" · ") : "");
    }
    function canBulkAssign() {
      return hasPerm("tickets.assign") || hasPerm("tickets.assign_group") ||
        hasPerm("tickets:assign");
    }
    function renderRows() {
      var body = $("qBody");
      if (!body) return;
      var rows = current.tickets || [];
      var selCount = Object.keys(state.selected).filter(function (k) { return state.selected[k]; }).length;
      var bulk = $("bulkBar");
      if (bulk) {
        bulk.hidden = selCount === 0 || !canBulkAssign();
        var bc = $("bulkCount");
        if (bc) bc.textContent = selCount + (selCount === 1 ? " ticket selected" : " tickets selected");
      }
      if (!rows.length) {
        body.innerHTML = "";
        var empty = $("qEmpty");
        if (empty) {
          empty.hidden = false;
          var filtering = !!(state.status || state.priority || state.category || state.source || state.search);
          var big = empty.querySelector(".big");
          var sub = $("qEmptyText");
          if (big) big.textContent = filtering ? "No matches in this view" : "Queue is clear";
          if (sub) sub.textContent = filtering
            ? "No unassigned tickets match the current search or filters. Clear them to see the whole queue."
            : "No unassigned tickets are waiting in the queue.";
        }
        var sh = $("qShowing");
        if (sh) sh.textContent = "Showing 0 of " + (current.total || 0);
        var pg = $("qPager");
        if (pg) pg.innerHTML = "";
        return;
      }
      var empty2 = $("qEmpty");
      if (empty2) empty2.hidden = true;
      body.innerHTML = rows.map(function (t) {
        var m = mapTicket(t, myId);
        var checked = state.selected[t.id] ? " checked" : "";
        return '<tr data-uuid="' + esc(t.id) + '">' +
          '<td class="checkcell">' + (canBulkAssign()
            ? '<input type="checkbox" class="rowcheck" data-check="' + esc(t.id) + '"' + checked + ' aria-label="Select ' + esc(t.number) + '">'
            : "") + '</td>' +
          '<td class="id">' + esc(t.number) + '</td>' +
          '<td class="title">' + esc(t.title) + '<span class="req">' + esc(m.source) + " · " + esc(relTime(t.created_at)) + "</span></td>" +
          "<td>" + esc(m.category) + "</td>" +
          '<td><span class="pill ' + (m.priorityKey === "critical" || m.priorityKey === "high" ? "p-high" : m.priorityKey === "medium" ? "p-med" : "p-low") + '">' + esc(m.priority) + "</span></td>" +
          "<td>" + esc(m.sla) + "</td>" +
          "<td>" + esc(m.requesterName) + "</td>" +
          '<td class="updated">' + esc(relTime(t.created_at)) + "</td></tr>";
      }).join("");
      var sh2 = $("qShowing");
      if (sh2) sh2.textContent = "Showing " + (state.offset + 1) + "–" + (state.offset + rows.length) + " of " + current.total;
      var pages = Math.max(1, Math.ceil(current.total / state.limit));
      var page = Math.floor(state.offset / state.limit) + 1;
      var pg2 = $("qPager");
      if (pg2) {
        var html = '<button data-pg="prev"' + (page <= 1 ? " disabled" : "") + ">‹</button>";
        for (var i = 1; i <= pages; i++) html += '<button data-pg="' + i + '" class="' + (i === page ? "cur" : "") + '">' + i + "</button>";
        html += '<button data-pg="next"' + (page >= pages ? " disabled" : "") + ">›</button>";
        pg2.innerHTML = html;
        Array.prototype.forEach.call(pg2.querySelectorAll("[data-pg]"), function (b) {
          b.addEventListener("click", function () {
            var v = b.getAttribute("data-pg");
            if (v === "prev") state.offset = Math.max(0, state.offset - state.limit);
            else if (v === "next") state.offset += state.limit;
            else state.offset = (parseInt(v, 10) - 1) * state.limit;
            loadQueue().catch(function (err) { toast("Could not load the queue: " + errMessage(err)); });
          });
        });
      }
      Array.prototype.forEach.call(body.querySelectorAll("tr[data-uuid]"), function (tr) {
        tr.addEventListener("click", function (e) {
          if (e.target && e.target.matches("[data-check]")) return;
          openAssign(tr.getAttribute("data-uuid"));
        });
      });
      Array.prototype.forEach.call(body.querySelectorAll("[data-check]"), function (c) {
        c.addEventListener("change", function () {
          state.selected[c.getAttribute("data-check")] = c.checked;
          renderRows();
        });
      });
    }

    /* ----- assignment drawer ----- */
    var drawerTicket = null;
    function openAssign(uuid) {
      var t = (current.tickets || []).filter(function (x) { return String(x.id) === String(uuid); })[0];
      if (!t) return;
      drawerTicket = t;
      var m = mapTicket(t, myId);
      function setText(id, v) { var el = $(id); if (el) el.textContent = v; }
      setText("aNumber", t.number);
      setText("aTitle", t.title);
      setText("aRequester", m.requesterName);
      setText("aDesc", t.description || "No description provided.");
      setText("aImpact", cap(t.impact || "—") + "  ·  Urgency " + cap(t.urgency || "—"));
      setText("aCategory", m.category + (t.subcategory ? " · " + t.subcategory : ""));
      setText("aSource", m.source + " · " + fmtDateTime(t.created_at));
      setText("aCreated", "SLA: " + m.sla +
        (m.slaState === "breached" && m.sla !== "Breached" ? " (breached)" : ""));
      var pri = $("aPriority");
      if (pri) { pri.value = m.priorityKey; pri.disabled = !hasPerm("tickets:update");
        pri.title = pri.disabled ? "Changing priority needs ticket update access." : ""; }
      /* Drawer fields gate on the exact backend code for each step
         Confirm can take, so a read-only role sees a read-only
         drawer instead of controls that only fail on save. */
      var canAssignGroup = hasPerm("tickets.assign_group") || hasPerm("tickets:assign");
      var canAssignTech = hasPerm("tickets.assign") || hasPerm("tickets:assign");
      var isReassign = !!(t.assignee_id);
      if (isReassign && !hasPerm("tickets.reassign") && !hasPerm("tickets:assign")) {
        canAssignTech = false;
      }
      var canNote = hasPerm("tickets:comment");
      var gEl = $("aGroup");
      if (gEl) { gEl.disabled = !canAssignGroup;
        gEl.title = canAssignGroup ? "" : "Assigning a group needs ticket assign access."; }
      var tEl = $("aTech");
      if (tEl) { tEl.disabled = !canAssignTech;
        tEl.title = canAssignTech ? "" : (isReassign
          ? "Reassigning a ticket needs ticket reassign access."
          : "Assigning a technician needs ticket assign access."); }
      var nEl = $("aNote");
      if (nEl) { nEl.disabled = !canNote;
        nEl.title = canNote ? "" : "Adding a note needs ticket comment access.";
        nEl.placeholder = canNote ? nEl.placeholder
          : "Your role cannot add notes to tickets."; }
      var confirmEl = $("aConfirm");
      var anyStep = canAssignGroup || canAssignTech || canNote || hasPerm("tickets:update");
      if (confirmEl) { confirmEl.disabled = !anyStep;
        confirmEl.title = anyStep ? ""
          : "Your role can view this ticket but not change it. Assigning, priority, and notes each need their own ticket access."; }
      var openDetail = $("aOpenDetail");
      if (openDetail) openDetail.href = ticketUrl(t);
      var note = $("aNote");
      if (note) note.value = "";
      fillGroupSelect($("aGroup"), { blankLabel: "Select a group…" }).then(function () {
        var g = $("aGroup");
        if (g && t.assignment_group_id) g.value = t.assignment_group_id;
        return refreshTechList();
      });
      var wrap = $("assignWrap");
      if (wrap) wrap.classList.add("open");
      loadHistory(uuid);
    }
    function refreshTechList() {
      var g = $("aGroup");
      var techSel = $("aTech");
      var wl = $("aWorkload");
      if (!techSel) return Promise.resolve([]);
      techSel.innerHTML = '<option value="">Loading technicians…</option>';
      techSel.disabled = true;
      if (wl) wl.textContent = "";
      var groupId = g ? g.value : "";
      var drawerId = drawerTicket ? drawerTicket.id : null;
      return eligibleTechnicians(drawerId, groupId || null).then(function (rows) {
        if ((drawerTicket ? drawerTicket.id : null) !== drawerId ||
            (g ? g.value : "") !== groupId) return rows; /* drawer moved on */
        techSel.innerHTML = '<option value="">Select a technician…</option>';
        (rows || []).forEach(function (p) {
          var o = document.createElement("option");
          o.value = p.user_id;
          o.textContent = p.full_name + " — " + (p.job_title || p.roles.join(", ")) + (p.groups && p.groups.length ? " · " + p.groups.join(", ") : "") + " (" + p.status + ")";
          techSel.appendChild(o);
        });
        techSel.disabled = !(hasPerm("tickets.assign") || hasPerm("tickets:assign")) ||
          (!!(drawerTicket && drawerTicket.assignee_id) &&
            !hasPerm("tickets.reassign") && !hasPerm("tickets:assign"));
        if (!rows.length) {
          techSel.innerHTML = '<option value="">No verified technicians are available for this assignment group.</option>';
        }
        if (groupId) {
          return groupWorkload(groupId).then(function (w) {
            if (wl) {
              var parts = [];
              if (w && typeof w.open === "number") parts.push(w.open + " open in group");
              if (w && typeof w.unassigned_in_group === "number") parts.push(w.unassigned_in_group + " unassigned");
              if (w && typeof w.high_priority === "number") parts.push(w.high_priority + " high priority");
              if (w && typeof w.overdue === "number") parts.push(w.overdue + " overdue");
              wl.textContent = parts.join(" · ") || "No workload data.";
            }
          }).catch(function () { if (wl) wl.textContent = "Workload unavailable."; });
        }
        return rows;
      }).catch(function () {
        if ((drawerTicket ? drawerTicket.id : null) === drawerId) {
          techSel.innerHTML = '<option value="">Unable to load technicians. Please try again.</option>';
          techSel.disabled = !(hasPerm("tickets.assign") || hasPerm("tickets:assign"));
        }
        return [];
      });
    }
    function loadHistory(uuid) {
      var box = $("aHistory");
      if (!box) return;
      box.textContent = "Loading history…";
      getAssignmentHistory(uuid).then(function (d) {
        if (!drawerTicket || String(drawerTicket.id) !== String(uuid)) return;
        var h = (d && d.history) || [];
        if (!h.length) { box.textContent = "No assignment changes yet — this ticket is unassigned."; return; }
        box.innerHTML = h.map(function (e) {
          var bits = [];
          if (e.new_group_id) bits.push("group: " + groupName(e.new_group_id));
          if (e.new_assignee_id) bits.push("technician: " + displayName(e.new_assignee_id));
          else if (e.previous_assignee_id) bits.push("technician cleared");
          var label = bits.length ? "Assigned to " + bits.join(", ") : "Assignment change";
          if (e.reason) label += " (" + String(e.reason).replace(/_/g, " ") + ")";
          if (e.note) label += ": " + e.note;
          return "<div>• " + esc(label) + " — " + esc(relTime(e.created_at)) + "</div>";
        }).join("");
      }).catch(function () {
        if (drawerTicket && String(drawerTicket.id) === String(uuid)) box.textContent = "History unavailable.";
      });
    }
    function closeAssign() {
      var wrap = $("assignWrap");
      if (wrap) wrap.classList.remove("open");
      drawerTicket = null;
    }
    function confirmAssign() {
      if (!drawerTicket) return;
      var t = drawerTicket;
      var groupId = ($("aGroup") || {}).value || "";
      var techId = ($("aTech") || {}).value || "";
      var note = (($("aNote") || {}).value || "").trim();
      var priEl = $("aPriority");
      var newPri = priEl ? priEl.value : "";
      var priChanged = !!(newPri && newPri !== String(t.priority || "").toLowerCase() &&
        hasPerm("tickets:update"));
      var groupChanged = !!(groupId && String(groupId) !== String(t.assignment_group_id || ""));
      if (!priChanged && !groupChanged && !techId && !note) {
        toast("Nothing changed: choose a group, technician, priority, or add a note first.");
        return;
      }
      var confirmBtn = $("aConfirm");
      if (confirmBtn) confirmBtn.disabled = true;
      var doneSteps = [];
      function step(label, fn) {
        return function () {
          return fn().then(function () { doneSteps.push(label); });
        };
      }
      var chain = Promise.resolve();
      if (priChanged) {
        chain = chain.then(step("priority", function () { return updateTicket(t.id, { priority: newPri }); }));
      }
      if (groupChanged) {
        chain = chain.then(step("group", function () { return assignGroup(t.id, groupId, "Assigned from the central queue"); }));
      }
      if (techId) {
        chain = chain.then(step("technician", function () { return assignTicket(t.id, techId, "Assigned from the central queue"); }));
      }
      if (note) {
        chain = chain.then(step("note", function () { return postComment(t.id, note, true, []); }));
      }
      chain.then(function () {
        toast(t.number + " assigned. The queue has been updated.");
        closeAssign();
        state.selected = {};
        return loadQueue().catch(function () {
          toast("Assigned, but the queue could not be refreshed and may be out of date.");
        });
      }).catch(function (err) {
        if (confirmBtn) confirmBtn.disabled = false;
        if (doneSteps.length) {
          /* Earlier steps are already committed. Say so, and refresh
             so a retry does not duplicate them. */
          toast("Assignment partly applied (" + doneSteps.join(", ") + " saved), then failed: " +
            errMessage(err) + " Check the ticket before retrying.");
          loadQueue().catch(function () {});
        } else {
          toast("Assignment failed: " + errMessage(err));
        }
      });
    }

    function bindFilters() {
      function bind(id, key, isSelect) {
        var el = $(id);
        if (!el) return;
        el.addEventListener(isSelect ? "change" : "input", function () {
          state[key] = el.value;
          state.offset = 0;
          loadQueue().catch(function (err) { toast("Could not load the queue: " + errMessage(err)); });
        });
      }
      var searchTimer = null;
      var qSearchEl = $("qSearch");
      if (qSearchEl) qSearchEl.addEventListener("input", function () {
        state.search = qSearchEl.value;
        state.offset = 0;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          loadQueue().catch(function (err) { toast("Could not load the queue: " + errMessage(err)); });
        }, 250);
      });
      // The shell top search dispatches null-shell:search; forward it
      // into the queue search so the top bar is not a dead control.
      document.addEventListener("null-shell:search", function (e) {
        var q = (e.detail && e.detail.query) || "";
        state.search = q;
        state.offset = 0;
        var el = $("qSearch");
        if (el) el.value = q;
        loadQueue().catch(function (err) { toast("Could not load the queue: " + errMessage(err)); });
      });
      bind("qPriority", "priority", true);
      bind("qCategory", "category", true);
      bind("qSource", "source", true);
      bind("qSort", "sort", true);
      var clear = $("qClear");
      if (clear) clear.addEventListener("click", function () {
        state.search = ""; state.priority = ""; state.category = ""; state.source = ""; state.sort = "created_at_desc"; state.offset = 0;
        ["qSearch", "qPriority", "qCategory", "qSource", "qSort"].forEach(function (id) { var el = $(id); if (el) el.value = id === "qSort" ? "created_at_desc" : ""; });
        loadQueue().catch(function (err) { toast("Could not load the queue: " + errMessage(err)); });
      });
      var bg = $("bulkGroup");
      if (bg) fillGroupSelect(bg, { blankLabel: "Assign to group…" });
      var bt = $("bulkTech");
      var bulkTechSeq = 0;
      function refreshBulkTech() {
        if (!bt) return;
        var seq = ++bulkTechSeq;
        var gid = bg ? bg.value : "";
        bt.disabled = true;
        bt.innerHTML = '<option value="">Loading technicians…</option>';
        eligibleTechnicians(null, gid || null).then(function (rows) {
          if (seq !== bulkTechSeq) return;
          bt.innerHTML = '<option value="">Then a technician (optional)…</option>';
          (rows || []).forEach(function (p) {
            var o = document.createElement("option");
            o.value = p.user_id;
            o.textContent = p.full_name + " — " + (p.job_title || (p.roles || []).join(", "));
            bt.appendChild(o);
          });
          bt.disabled = false;
        }).catch(function () {
          if (seq !== bulkTechSeq) return;
          bt.innerHTML = '<option value="">Technicians unavailable</option>';
          bt.disabled = false;
        });
      }
      if (bg) bg.addEventListener("change", refreshBulkTech);
      refreshBulkTech();
      var ba = $("bulkAssignBtn");
      if (ba) ba.addEventListener("click", function () {
        var ids = Object.keys(state.selected).filter(function (k) { return state.selected[k]; });
        var gid = bg ? bg.value : "";
        var tid = bt ? bt.value : "";
        if (!ids.length) { toast("Select at least one ticket first."); return; }
        if (!gid && !tid) { toast("Choose a group or a technician first."); return; }
        ba.disabled = true;
        bulkAssign(ids, gid || null, tid || null, "Bulk assignment from the central queue").then(function (res) {
          var ok = 0, failed = 0, firstError = null;
          (res && res.results ? res.results : []).forEach(function (r) {
            if (r.success || r.status === "assigned") { ok++; delete state.selected[r.ticket_id]; }
            else { failed++; if (!firstError && r.error) firstError = r.error; }
          });
          toast("Bulk assignment: " + ok + " assigned" +
            (failed ? ", " + failed + " failed" + (firstError ? " (" + firstError + ")" : "") +
              ". Failed tickets stay selected." : "") + ".");
          return loadQueue().catch(function () {
            toast("Bulk assignment saved, but the queue could not be refreshed and may be out of date.");
          });
        }).catch(function (err) { toast("Bulk assignment failed: " + errMessage(err)); })
          .then(function () { ba.disabled = false; });
      });
      var ag = $("aGroup");
      if (ag) ag.addEventListener("change", refreshTechList);
      var ac = $("aConfirm");
      if (ac) ac.addEventListener("click", confirmAssign);
      var ax = $("aCancel");
      if (ax) ax.addEventListener("click", closeAssign);
      var wrap = $("assignWrap");
      if (wrap) wrap.addEventListener("click", function (e) { if (e.target === wrap) closeAssign(); });
      var esc2 = $("aEscalate");
      if (esc2) {
        esc2.hidden = !(hasPerm("tickets.escalate") || hasPerm("tickets:update"));
        esc2.addEventListener("click", function () {
          if (!drawerTicket) return;
          window.NullBusy.run(esc2, escalateTicket(drawerTicket.id).then(function () {
            toast(drawerTicket.number + " escalated.");
            closeAssign();
            return loadQueue().catch(function () {
              toast("Escalated, but the queue could not be refreshed and may be out of date.");
            });
          }).catch(function (err) { toast("Escalation failed: " + errMessage(err)); }));
        });
      }
      var rq = $("aReturnQueue");
      if (rq) {
        rq.hidden = !(hasPerm("tickets.assign") || hasPerm("tickets:assign"));
        rq.addEventListener("click", function () {
          if (!drawerTicket) return;
          window.NullBusy.run(rq, returnToQueue(drawerTicket.id, "Returned to the central queue").then(function () {
            toast(drawerTicket.number + " returned to the queue.");
            closeAssign();
            return loadQueue().catch(function () {
              toast("Returned, but the queue could not be refreshed and may be out of date.");
            });
          }).catch(function (err) { toast("Return to queue failed: " + errMessage(err)); }));
        });
      }
    }

    whenReady(function (st) {
      var demo = $("qDemoNote");
      if (st === "api") {
        if (applyNavGating()) return;
        initBell();
        me().then(function (m) {
          myId = m.user_id;
          return Promise.all([groups(), ensureDirectory()]);
        }).then(function () {
          bindFilters();
          return loadQueue();
        }).then(function () {
          var note = document.querySelector(".count-note");
          if (note) note.textContent = "Live queue, stored in PostgreSQL.";
        }).catch(function (err) {
          toast("Could not load the queue: " + errMessage(err));
          /* Filters were never bound because loading failed; disable
             them with an explanation instead of leaving dead controls. */
          ["qSearch", "qPriority", "qCategory", "qSource", "qSort", "qClear"].forEach(function (cid) {
            var c = $(cid);
            if (c) { c.disabled = true; c.title = "Queue filters are unavailable because the queue could not load. Reload the page to retry."; }
          });
          var empty = $("qEmpty");
          if (empty) {
            empty.hidden = false;
            empty.querySelector(".big").textContent = "Could not load the queue";
            var sub = $("qEmptyText");
            if (sub) sub.textContent = "The queue could not be loaded, so its contents are unknown. Reload the page to retry.";
          }
        });
      } else {
        if (st === "down") showApiBanner("down");
        if (st === "signedout") showApiBanner("signedout");
        if (demo) demo.hidden = false;
        var demoNote = document.querySelector(".count-note");
        if (demoNote) demoNote.textContent = "Demo queue. Nothing here is stored on a server.";
        /* The table stays visible in demo with its empty state, like
           the Assignment Groups page: the queue is legitimately empty
           here, so the header and the "Queue is clear" empty state are
           the true demo view. Hiding the whole table here made the
           banner and the header mutually exclusive across the async
           resolve, so an observer saw one or the other depending on
           when it sampled. */
        var empty = $("qEmpty");
        if (empty) empty.hidden = false;
        var bulk = $("bulkBar");
        if (bulk) bulk.hidden = true;
        /* Demo has no queue rows to filter: disable the toolbar
           instead of leaving controls that silently do nothing. */
        ["qSearch", "qPriority", "qCategory", "qSource", "qSort", "qClear"].forEach(function (cid) {
          var c = $(cid);
          if (c) { c.disabled = true; c.title = "Queue filters work when signed in to the live backend. The demo queue is empty."; }
        });
        /* The shell top search is wired only in API mode; answer it
           honestly in demo instead of silently doing nothing. */
        document.addEventListener("null-shell:search", function () {
          toast("Queue search works when signed in to the live backend. The demo queue is empty.");
        });
        /* The summary chips stay visible in demo: the central queue is
           empty by design (demo tickets live in this browser only, on
           the Tickets page), so the static zeros are the true demo
           counts. Hiding them here ran after the first paint, which is
           why they were absent on first load and present on return. */
      }
    });
  }

  /* ---------------- Assignment Groups page (spec 6) ---------------- */
  function initGroupsPage() {
    var $ = function (id) { return document.getElementById(id); };
    var toastEl = $("toast");
    var toastTimer = null;
    function toast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 3200);
    }
    var list = [];
    var searchText = "";
    var selectedId = null;
    var editingId = null;
    var editingEscalation = null; /* stored config snapshot for the open form */
    var pendingDelete = null; /* group awaiting delete confirmation */
    var demoMode = false; /* true with no backend: groups live in this browser only */

    /* Demo store: versioned localStorage, same pattern as Problems
       (null-itsm-problems-v2). Starts empty; the 12 provisioned groups
       are backend-seeded and are never faked here. */
    var GROUPS_KEY = "null-itsm-assignment-groups-v2";
    var demoGroups = [];
    function saveDemoGroups(){ try{ localStorage.setItem(GROUPS_KEY, JSON.stringify({v:2, groups:demoGroups})); }catch(e){} }
    (function loadDemoGroups(){
      try{
        var raw = localStorage.getItem(GROUPS_KEY);
        if(raw){
          var d = JSON.parse(raw);
          if(d && d.v===2 && Array.isArray(d.groups) && d.groups.every(function(x){ return x && typeof x.id==="string" && typeof x.name==="string"; })){ demoGroups = d.groups; return; }
        }
      }catch(e){}
      saveDemoGroups();
    })();

    var groupsSeq = 0;
    function loadGroups(useCache) {
      if (demoMode) {
        list = demoGroups.slice();
        renderTable();
        return Promise.resolve(list);
      }
      var seq = ++groupsSeq;
      markStale($("gBody"), true);
      return groups(!useCache).then(function (rows) {
        if (seq !== groupsSeq) return list;
        markStale($("gBody"), false);
        list = rows || [];
        renderTable();
        return list;
      }).catch(function (err) {
        if (seq === groupsSeq) markStale($("gBody"), "stale");
        throw err;
      });
    }
    function renderTable() {
      var body = $("gBody");
      if (!body) return;
      if (!list.length) {
        body.innerHTML = "";
        var e = $("gEmpty");
        if (e) e.hidden = false;
        return;
      }
      var e2 = $("gEmpty");
      if (e2) e2.hidden = true;
      var visible = searchText
        ? list.filter(function (g) {
            return (g.name + " " + (g.description || "")).toLowerCase()
              .indexOf(searchText.toLowerCase()) !== -1;
          })
        : list;
      if (!visible.length) {
        body.innerHTML = '<tr><td colspan="5">No assignment groups match "' + esc(searchText) + '".' +
          (list.truncated
            ? " Search covers the first " + list.length + " of " + list.totalCount +
              " loaded groups only, so a group beyond the loaded set would not appear here."
            : "") + "</td></tr>";
        return;
      }
      var truncRow = list.truncated
        ? '<tr><td colspan="5">Showing the first ' + list.length + " of " +
          list.totalCount + ' assignment groups. Search covers the loaded groups only.</td></tr>'
        : "";
      body.innerHTML = truncRow + visible.map(function (g) {
        return '<tr data-gid="' + esc(g.id) + '" class="' + (selectedId === g.id ? "selected" : "") + '">' +
          '<td class="title"><b>' + esc(g.name) + '</b><span class="req">' + esc(g.description || "") + "</span></td>" +
          "<td>" + esc(g.manager_id ? displayName(g.manager_id) : "—") + "</td>" +
          "<td>" + esc((g.supported_categories || []).join(", ") || "All") + "</td>" +
          '<td><span class="pill ' + (g.is_active ? "p-med" : "p-low") + '">' + (g.is_active ? "Active" : "Inactive") + "</span></td>" +
          '<td class="updated">' + esc(relTime(g.updated_at)) + "</td></tr>";
      }).join("");
      Array.prototype.forEach.call(body.querySelectorAll("tr[data-gid]"), function (tr) {
        tr.addEventListener("click", function () { selectGroup(tr.getAttribute("data-gid")); });
      });
    }
    function selectGroup(id) {
      selectedId = id;
      renderTable();
      var g = list.filter(function (x) { return String(x.id) === String(id); })[0];
      var panel = $("gDetail");
      if (!g || !panel) return;
      panel.hidden = false;
      function setText(i, v) { var el = $(i); if (el) el.textContent = v; }
      setText("gdName", g.name);
      setText("gdDesc", g.description || "No description.");
      setText("gdManager", g.manager_id ? displayName(g.manager_id) : "No manager assigned.");
      setText("gdCats", (g.supported_categories || []).join(", ") || "All categories");
      setText("gdStatus", g.is_active ? "Active" : "Inactive");
      var escCfg = g.escalation_config || {};
      if (escCfg.escalate_to_group_id) {
        var target = list.filter(function (x) { return String(x.id) === String(escCfg.escalate_to_group_id); })[0];
        setText("gdEscalation",
          "After " + escCfg.sla_breach_minutes + " minutes in SLA breach, tickets move to " +
          (target ? target.name : "a group that no longer exists") + "." +
          (demoMode ? " Demo groups never escalate; there is no backend sweep in demo." : ""));
      } else {
        setText("gdEscalation", "Off. Breached tickets stay in this group.");
      }
      var editBtn = $("gdEdit");
      if (editBtn) editBtn.hidden = !(demoMode || hasPerm("assignment_groups.update"));
      var toggleBtn = $("gdToggle");
      if (toggleBtn) {
        toggleBtn.hidden = !(demoMode || hasPerm("assignment_groups.update"));
        toggleBtn.textContent = g.is_active ? "Deactivate group" : "Reactivate group";
      }
      var delBtn = $("gdDelete");
      if (delBtn) delBtn.hidden = !(demoMode || hasPerm("assignment_groups.update"));
      loadMembers(id);
      loadWorkload(id);
    }
    function loadMembers(id) {
      var box = $("gdMembers");
      if (!box) return;
      if (demoMode) {
        box.textContent = "Members are managed in the live backend; demo groups have no members.";
        var addSel = $("gdAddMember");
        if (addSel) addSel.hidden = true;
        return;
      }
      box.textContent = "Loading members…";
      groupMembers(id).then(function (data) {
        if (String(selectedId) !== String(id)) return;
        var rows = (data && data.members) || [];
        rememberPeople(rows.map(function (m) { return { user_id: m.user_id, full_name: m.full_name }; }));
        if (!rows.length) { box.textContent = "No members yet."; return; }
        box.innerHTML = rows.map(function (m) {
          return '<div class="gm-row"><span class="null-mention-ava">' + esc(m.initials || initialsOf(m.full_name)) + "</span>" +
            "<span><b>" + esc(m.full_name) + "</b> <span class='muted'>" + esc(m.email || "") + "</span></span>" +
            (hasPerm("assignment_groups.manage_members") ? '<button type="button" class="btn-ghost gm-remove" data-uid="' + esc(m.user_id) + '">Remove</button>' : "") + "</div>";
        }).join("");
        Array.prototype.forEach.call(box.querySelectorAll(".gm-remove"), function (b) {
          b.addEventListener("click", function () {
            window.NullBusy.run(b, removeGroupMember(id, b.getAttribute("data-uid")).then(function () {
              toast("Member removed.");
              loadMembers(id);
            }).catch(function (err) { toast("Could not remove member: " + errMessage(err)); }));
          });
        });
      }).catch(function () {
        if (String(selectedId) === String(id)) box.textContent = "Members unavailable.";
      });
      var addSel = $("gdAddMember");
      if (addSel) {
        addSel.innerHTML = '<option value="">Loading technicians…</option>';
        eligibleTechnicians(null, id).then(function (rows) {
          if (String(selectedId) !== String(id)) return;
          addSel.innerHTML = '<option value="">Add a technician…</option>';
          (rows || []).forEach(function (p) {
            var o = document.createElement("option");
            o.value = p.user_id;
            o.textContent = p.full_name + " — " + (p.job_title || p.roles.join(", "));
            addSel.appendChild(o);
          });
        }).catch(function () { addSel.innerHTML = '<option value="">Technicians unavailable</option>'; });
        addSel.onchange = function () {
          if (!addSel.value) return;
          var uid = addSel.value;
          addSel.value = "";
          window.NullBusy.run(addSel, addGroupMember(id, uid).then(function () {
            toast("Member added.");
            loadMembers(id);
          }).catch(function (err) { toast("Could not add member: " + errMessage(err)); }));
        };
        addSel.hidden = !hasPerm("assignment_groups.manage_members");
      }
    }
    function loadWorkload(id) {
      var box = $("gdWorkload");
      if (!box) return;
      if (demoMode) { box.textContent = "Workload is not available in demo."; return; }
      box.textContent = "Loading workload…";
      groupWorkload(id).then(function (w) {
        if (String(selectedId) !== String(id)) return;
        var parts = [];
        if (w && typeof w.open === "number") parts.push(w.open + " open tickets");
        if (w && typeof w.unassigned_in_group === "number") parts.push(w.unassigned_in_group + " unassigned in group");
        if (w && typeof w.high_priority === "number") parts.push(w.high_priority + " high priority");
        if (w && typeof w.overdue === "number") parts.push(w.overdue + " overdue");
        if (w && typeof w.member_count === "number") parts.push(w.member_count + " members");
        box.textContent = parts.length ? parts.join(" · ") : "No open tickets.";
      }).catch(function () {
        if (String(selectedId) === String(id)) box.textContent = "Workload unavailable.";
      });
    }
    function openForm(mode, g) {
      editingId = mode === "edit" ? g.id : null;
      var wrap = $("gModalWrap");
      if (!wrap) return;
      var title = $("gFormTitle");
      if (title) title.textContent = mode === "edit" ? "Edit group" : "New assignment group";
      var name = $("gName");
      if (name) name.value = g ? g.name : "";
      var desc = $("gDesc");
      if (desc) desc.value = g ? g.description : "";
      var mgr = $("gManager");
      var mgrHint = $("gManagerHint");
      if (mgrHint) mgrHint.hidden = !demoMode;
      var escHint = $("gEscHint");
      if (escHint && demoMode && escHint.textContent.indexOf("Demo groups never escalate") === -1) {
        escHint.textContent += " Demo groups never escalate; there is no backend sweep in demo, so this setting is stored in this browser only.";
      }
      if (mgr) {
        mgr.disabled = demoMode;
        mgr.innerHTML = '<option value="">No manager</option>';
        if (!demoMode) {
          eligibleTechnicians(null, null).then(function (rows) {
            (rows || []).forEach(function (p) {
              var o = document.createElement("option");
              o.value = p.user_id;
              o.textContent = p.full_name + " — " + (p.job_title || p.roles.join(", "));
              mgr.appendChild(o);
            });
            if (g && g.manager_id) {
              mgr.value = g.manager_id;
              if (mgr.value !== g.manager_id) {
                /* Current manager is not in the eligible list; keep
                   them selectable so saving does not silently clear
                   the manager. */
                var keep = document.createElement("option");
                keep.value = g.manager_id;
                keep.textContent = displayName(g.manager_id) + " (current manager)";
                mgr.appendChild(keep);
                mgr.value = g.manager_id;
              }
            }
          }).catch(function (err) {
            /* Managers could not load: keep the current manager
               selected and lock the field, so saving an unrelated
               edit cannot silently clear the manager. */
            if (g && g.manager_id) {
              var keep2 = document.createElement("option");
              keep2.value = g.manager_id;
              keep2.textContent = displayName(g.manager_id) + " (current manager)";
              mgr.appendChild(keep2);
              mgr.value = g.manager_id;
            }
            mgr.disabled = true;
            toast("Managers unavailable: " + errMessage(err) + " The manager field is locked so the current manager is kept.");
          });
        }
      }
      var cats = $("gCats");
      if (cats) {
        var cur = (g && g.supported_categories) || [];
        Array.prototype.forEach.call(cats.querySelectorAll("input[type=checkbox]"), function (cb) {
          cb.checked = cur.indexOf(cb.value) !== -1;
        });
      }
      var act = $("gActive");
      if (act) act.checked = g ? !!g.is_active : true;
      var escTarget = $("gEscTarget");
      var escMinutes = $("gEscMinutes");
      var escCfg = (g && g.escalation_config) || {};
      editingEscalation = escCfg;
      if (escTarget) {
        escTarget.innerHTML = '<option value="">No group escalation</option>';
        list.forEach(function (x) {
          if (g && String(x.id) === String(g.id)) return;
          if (!x.is_active) return;
          var o = document.createElement("option");
          o.value = x.id;
          o.textContent = x.name;
          escTarget.appendChild(o);
        });
        escTarget.value = escCfg.escalate_to_group_id || "";
        /* Changing escalation needs its own permission in API mode;
           the backend enforces it, the disabled state just says so
           before save. Demo stores the setting locally. */
        escTarget.disabled = !demoMode && !hasPerm("assignment_groups.manage_escalations");
      }
      if (escMinutes) {
        escMinutes.value = escCfg.sla_breach_minutes != null ? escCfg.sla_breach_minutes : "";
        escMinutes.disabled = !demoMode && !hasPerm("assignment_groups.manage_escalations");
      }
      wrap.classList.add("open");
      if (name) name.focus();
    }
    function closeForm() {
      var wrap = $("gModalWrap");
      if (wrap) wrap.classList.remove("open");
      editingId = null;
    }
    /* Delete confirmation is an in-page modal, not window.confirm():
       a native confirm returns false when the browser or automation
       auto-dismisses it, so the delete silently did nothing. */
    function closeDelete() {
      var wrap = $("gDeleteWrap");
      if (wrap) wrap.classList.remove("open");
      pendingDelete = null;
    }
    function doDeleteGroup(g) {
      if (demoMode) {
        demoGroups = demoGroups.filter(function (x) { return String(x.id) !== String(g.id); });
        saveDemoGroups();
        toast(g.name + " deleted. Saved in this browser only.");
        selectedId = null;
        var panel = $("gDetail");
        if (panel) panel.hidden = true;
        loadGroups();
        return;
      }
      return window.NullBusy.run($("gDeleteConfirm"), deleteGroup(g.id).then(function () {
        toast(g.name + " deleted.");
        selectedId = null;
        var panel2 = $("gDetail");
        if (panel2) panel2.hidden = true;
        return loadGroups();
      }).catch(function (err) { toast("Could not delete the group: " + errMessage(err)); }));
    }
    function submitForm(e) {
      e.preventDefault();
      var name = (($("gName") || {}).value || "").trim();
      if (!name) return;
      var cats = [];
      var catsBox = $("gCats");
      if (catsBox) Array.prototype.forEach.call(catsBox.querySelectorAll("input[type=checkbox]:checked"), function (cb) { cats.push(cb.value); });
      var escTargetId = (($("gEscTarget") || {}).value || "") || null;
      var escMinutesRaw = (($("gEscMinutes") || {}).value || "").trim();
      var escalationConfig = {};
      if (escTargetId || escMinutesRaw) {
        var escMinutes = Number(escMinutesRaw);
        if (!escTargetId || !escMinutesRaw || !isFinite(escMinutes) ||
            Math.floor(escMinutes) !== escMinutes || escMinutes < 0 || escMinutes > 43200) {
          toast("Escalation needs a target group and whole breach minutes between 0 and 43200, or neither.");
          return;
        }
        escalationConfig = { sla_breach_minutes: escMinutes, escalate_to_group_id: escTargetId };
      }
      var body = {
        name: name,
        description: (($("gDesc") || {}).value || "").trim(),
        manager_id: (($("gManager") || {}).value || "") || null,
        supported_categories: cats,
        is_active: ($("gActive") || {}).checked !== false,
      };
      /* Send escalation_config only when it changed, so editing a
         group without the manage-escalations permission still works
         and legacy stored values are never silently rewritten. */
      var prevEsc = editingEscalation || {};
      if (JSON.stringify(escalationConfig) !== JSON.stringify(prevEsc)) {
        body.escalation_config = escalationConfig;
      }
      var p;
      if (demoMode) {
        var now = new Date().toISOString();
        var g;
        if (editingId) {
          g = demoGroups.filter(function (x) { return String(x.id) === String(editingId); })[0];
          if (!g) { toast("Could not save the group."); return; }
          g.name = name;
          g.description = body.description;
          g.manager_id = null;
          g.supported_categories = cats;
          g.escalation_config = escalationConfig;
          g.is_active = body.is_active;
          g.updated_at = now;
        } else {
          g = { id: "demo-" + Math.random().toString(36).slice(2, 10), name: name,
            description: body.description, manager_id: null, supported_categories: cats,
            escalation_config: escalationConfig,
            is_active: body.is_active, created_at: now, updated_at: now };
          demoGroups.unshift(g);
        }
        saveDemoGroups();
        p = Promise.resolve(g);
      } else {
        p = editingId ? updateGroup(editingId, body) : createGroup(body);
      }
      var editedId = editingId; /* closeForm() clears editingId below */
      var wasDemo = demoMode;
      window.NullBusy.run(e.target.querySelector('[type="submit"]'), p.then(function (g) {
        toast((editedId ? g.name + " updated." : g.name + " created.") +
          (wasDemo ? " Saved in this browser only." : ""));
        closeForm();
        return loadGroups().catch(function () {
          toast("Saved, but the group list could not be refreshed and may be out of date.");
        }).then(function () {
          /* Re-render the detail panel from the saved values. The
             table re-render alone leaves the open panel showing the
             pre-edit description until reload or another row click.
             Mirrors the Toggle handler. Creates do not auto-open. */
          if (editedId) selectGroup(editedId);
        });
      }).catch(function (err) { toast("Could not save the group: " + errMessage(err)); }));
    }

    whenReady(function (st) {
      demoMode = st !== "api";
      document.addEventListener("null-shell:search", function (e) {
        searchText = (e.detail && e.detail.query) || "";
        renderTable();
      });
      var demo = $("gDemoNote");
      /* Handlers are registered in both modes, so a failed API load or
         demo mode never leaves a visible button that does nothing. The
         create permission is still applied in API mode once me() resolves. */
      var nb = $("gNewBtn");
      if (nb) nb.addEventListener("click", function () { openForm("create", null); });
      var form = $("gForm");
      if (form) form.addEventListener("submit", submitForm);
      var cancel = $("gCancel");
      if (cancel) cancel.addEventListener("click", closeForm);
      var wrap = $("gModalWrap");
      if (wrap) wrap.addEventListener("click", function (e) { if (e.target === wrap) closeForm(); });
      var eb = $("gdEdit");
      if (eb) eb.addEventListener("click", function () {
        var g = list.filter(function (x) { return String(x.id) === String(selectedId); })[0];
        if (g) openForm("edit", g);
      });
      var tb = $("gdToggle");
      if (tb) tb.addEventListener("click", function () {
        var g = list.filter(function (x) { return String(x.id) === String(selectedId); })[0];
        if (!g) return;
        if (demoMode) {
          g.is_active = !g.is_active;
          g.updated_at = new Date().toISOString();
          saveDemoGroups();
          toast(g.name + (g.is_active ? " reactivated." : " deactivated.") + " Saved in this browser only.");
          loadGroups().then(function () { selectGroup(g.id); });
          return;
        }
        window.NullBusy.run(tb, updateGroup(g.id, { is_active: !g.is_active }).then(function () {
          toast(g.name + (g.is_active ? " deactivated." : " reactivated."));
          return loadGroups().catch(function () {
            toast("Saved, but the group list could not be refreshed and may be out of date.");
          });
        }).then(function () { selectGroup(g.id); })
          .catch(function (err) { toast("Could not update the group: " + errMessage(err)); }));
      });
      var db = $("gdDelete");
      if (db) db.addEventListener("click", function () {
        var g = list.filter(function (x) { return String(x.id) === String(selectedId); })[0];
        if (!g) return;
        pendingDelete = g;
        var txt = $("gDeleteText");
        if (txt) txt.textContent = demoMode
          ? "Delete the group \u201c" + g.name + "\u201d? This removes it from this browser only."
          : "Delete the group \u201c" + g.name + "\u201d? The backend refuses this while any ticket references the group.";
        var wrap = $("gDeleteWrap");
        if (wrap) wrap.classList.add("open");
      });
      var dc = $("gDeleteCancel");
      if (dc) dc.addEventListener("click", closeDelete);
      var df = $("gDeleteConfirm");
      if (df) df.addEventListener("click", function () {
        var g = pendingDelete;
        if (!g || df.disabled) return;
        if (demoMode) { closeDelete(); doDeleteGroup(g); return; }
        var result = doDeleteGroup(g);
        var settle = function () { closeDelete(); };
        if (result && typeof result.then === "function") result.then(settle, settle);
        else settle();
      });
      var dw = $("gDeleteWrap");
      if (dw) dw.addEventListener("click", function (e) { if (e.target === dw) closeDelete(); });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") closeDelete();
      });
      if (st === "api") {
        if (applyNavGating()) return;
        initBell();
        me().then(function () {
          var nb2 = $("gNewBtn");
          if (nb2) nb2.hidden = !hasPerm("assignment_groups.create");
          return Promise.all([groups(), ensureDirectory()]);
        }).then(function () {
          return loadGroups(true);
        }).catch(function (err) {
          toast("Could not load assignment groups: " + errMessage(err));
        });
      } else {
        if (st === "down") showApiBanner("down");
        if (st === "signedout") showApiBanner("signedout");
        if (demo) demo.hidden = false;
        loadGroups();
      }
    });
  }

  /* ---------------- exports ---------------- */
  NS.initQueuePage = initQueuePage;
  NS.initGroupsPage = initGroupsPage;
  NS.ensureDirectory = ensureDirectory;
  NS.esc = esc;
  NS.cap = cap;
  NS.relTime = relTime;
  NS.fmtDateTime = fmtDateTime;
  NS.dueText = dueText;
  NS.errMessage = errMessage;
  NS.markStale = markStale;
  NS.whenReady = whenReady;
  NS.isApi = isApi;
  NS.req = req;
  NS.me = me;
  NS.hasPerm = hasPerm;
  NS.hasModule = hasModule;
  NS.intakeContext = intakeContext;
  NS.groups = groups;
  NS.truncationText = truncationText;
  NS.activeGroups = activeGroups;
  NS.groupName = groupName;
  NS.groupById = groupById;
  NS.rememberPeople = rememberPeople;
  NS.directoryPeople = directoryPeople;
  NS.listAudit = listAudit;
  NS.displayName = displayName;
  NS.displayInitials = displayInitials;
  NS.initialsOf = initialsOf;
  NS.listTickets = listTickets;
  NS.listAllTickets = listAllTickets;
  NS.getTicket = getTicket;
  NS.getTicketByNumber = getTicketByNumber;
  NS.getQueue = getQueue;
  NS.createIntake = createIntake;
  NS.updateTicket = updateTicket;
  NS.assignTicket = assignTicket;
  NS.assignGroup = assignGroup;
  NS.returnToQueue = returnToQueue;
  NS.escalateTicket = escalateTicket;
  NS.getComments = getComments;
  NS.postComment = postComment;
  NS.getTimeline = getTimeline;
  NS.getAssignmentHistory = getAssignmentHistory;
  NS.eligibleTechnicians = eligibleTechnicians;
  NS.mentionAutocomplete = mentionAutocomplete;
  NS.bulkAssign = bulkAssign;
  NS.listProblems = listProblems;
  NS.listRecurringCandidates = listRecurringCandidates;
  NS.getProblemByNumber = getProblemByNumber;
  NS.listKnownErrors = listKnownErrors;
  NS.createProblem = createProblem;
  NS.getProblem = getProblem;
  NS.updateProblem = updateProblem;
  NS.createKnownError = createKnownError;
  NS.getKnownError = getKnownError;
  NS.updateKnownError = updateKnownError;
  NS.linkKnownError = linkKnownError;
  NS.unlinkKnownError = unlinkKnownError;
  NS.listChanges = listChanges;
  NS.listChangeApprovers = listChangeApprovers;
  NS.getChangeByNumber = getChangeByNumber;
  NS.createChange = createChange;
  NS.submitChange = submitChange;
  NS.approveChange = approveChange;
  NS.updateChange = updateChange;
  NS.executeChange = executeChange;
  NS.getChange = getChange;
  NS.rejectChange = rejectChange;
  NS.rollbackChange = rollbackChange;
  NS.listChangeApprovals = listChangeApprovals;
  NS.listChangeTasks = listChangeTasks;
  NS.createChangeTask = createChangeTask;
  NS.updateChangeTask = updateChangeTask;
  NS.deleteChangeTask = deleteChangeTask;
  NS.listRecordNotes = listRecordNotes;
  NS.createRecordNote = createRecordNote;
  NS.listRecordAttachments = listRecordAttachments;
  NS.createRecordAttachment = createRecordAttachment;
  NS.downloadRecordAttachment = downloadRecordAttachment;
  NS.deleteRecordAttachment = deleteRecordAttachment;
  NS.listTicketAttachments = listTicketAttachments;
  NS.createTicketAttachment = createTicketAttachment;
  NS.downloadTicketAttachment = downloadTicketAttachment;
  NS.deleteTicketAttachment = deleteTicketAttachment;
  NS.saveAttachmentDownload = saveAttachmentDownload;
  NS.linkGraph = linkGraph;
  NS.createLink = createLink;
  NS.deleteLink = deleteLink;
  NS.listArticles = listArticles;
  NS.getArticle = getArticle;
  NS.createArticle = createArticle;
  NS.updateArticle = updateArticle;
  NS.publishArticle = publishArticle;
  NS.articleFeedback = articleFeedback;
  NS.listArticleVersions = listArticleVersions;
  NS.getArticleVersion = getArticleVersion;
  NS.restoreArticleVersion = restoreArticleVersion;
  NS.topSearches = topSearches;
  NS.knowledgeGaps = knowledgeGaps;
  NS.listCmdbItems = listCmdbItems;
  NS.createCmdbItem = createCmdbItem;
  NS.updateCmdbItem = updateCmdbItem;
  NS.deleteCmdbItem = deleteCmdbItem;
  NS.cmdbRelationships = cmdbRelationships;
  NS.createCmdbRelationship = createCmdbRelationship;
  NS.deleteCmdbRelationship = deleteCmdbRelationship;
  NS.cmdbGraph = cmdbGraph;
  NS.cmdbDataQuality = cmdbDataQuality;
  NS.createGroup = createGroup;
  NS.updateGroup = updateGroup;
  NS.deleteGroup = deleteGroup;
  NS.groupWorkload = groupWorkload;
  NS.groupMembers = groupMembers;
  NS.addGroupMember = addGroupMember;
  NS.removeGroupMember = removeGroupMember;
  NS.dashboardsMe = dashboardsMe;
  NS.analyticsOverview = analyticsOverview;
  NS.technicianPerformance = technicianPerformance;
  NS.listBusinessHours = listBusinessHours;
  NS.createBusinessHours = createBusinessHours;
  NS.updateBusinessHours = updateBusinessHours;
  NS.deleteBusinessHours = deleteBusinessHours;
  NS.setDefaultBusinessHours = setDefaultBusinessHours;
  NS.listSlaPolicies = listSlaPolicies;
  NS.createSlaPolicy = createSlaPolicy;
  NS.updateSlaPolicy = updateSlaPolicy;
  NS.deleteSlaPolicy = deleteSlaPolicy;
  NS.setDefaultSlaPolicy = setDefaultSlaPolicy;
  NS.listSlaBreaches = listSlaBreaches;
  NS.listSlaWarnings = listSlaWarnings;
  NS.acknowledgeSlaBreach = acknowledgeSlaBreach;
  NS.resolveSlaBreach = resolveSlaBreach;
  NS.slaEscalationTargets = slaEscalationTargets;
  NS.listEscalationRules = listEscalationRules;
  NS.createEscalationRule = createEscalationRule;
  NS.updateEscalationRule = updateEscalationRule;
  NS.deleteEscalationRule = deleteEscalationRule;
  NS.listEscalationEvents = listEscalationEvents;
  NS.getPriorityMatrix = getPriorityMatrix;
  NS.setPriorityMatrix = setPriorityMatrix;
  NS.listMajorIncidents = listMajorIncidents;
  NS.getMajorIncident = getMajorIncident;
  NS.declareMajorIncident = declareMajorIncident;
  NS.updateMajorIncident = updateMajorIncident;
  NS.listMajorIncidentNotes = listMajorIncidentNotes;
  NS.createMajorIncidentNote = createMajorIncidentNote;
  NS.listMajorIncidentAttachments = listMajorIncidentAttachments;
  NS.createMajorIncidentAttachment = createMajorIncidentAttachment;
  NS.downloadMajorIncidentAttachment = downloadMajorIncidentAttachment;
  NS.deleteMajorIncidentAttachment = deleteMajorIncidentAttachment;
  NS.listWorkflows = listWorkflows;
  NS.createWorkflow = createWorkflow;
  NS.updateWorkflow = updateWorkflow;
  NS.deleteWorkflow = deleteWorkflow;
  NS.publishWorkflow = publishWorkflow;
  NS.archiveWorkflow = archiveWorkflow;
  NS.listWorkflowVersions = listWorkflowVersions;
  NS.runWorkflow = runWorkflow;
  NS.listWorkflowRuns = listWorkflowRuns;
  NS.retryWorkflowRun = retryWorkflowRun;
  NS.listAutomationRules = listAutomationRules;
  NS.createAutomationRule = createAutomationRule;
  NS.updateAutomationRule = updateAutomationRule;
  NS.deleteAutomationRule = deleteAutomationRule;
  NS.listAutomationRuleRuns = listAutomationRuleRuns;
  NS.listAutomationRuns = listAutomationRuns;
  NS.evaluateAutomationRules = evaluateAutomationRules;
  NS.listForms = listForms;
  NS.createForm = createForm;
  NS.updateForm = updateForm;
  NS.deleteForm = deleteForm;
  NS.addFormField = addFormField;
  NS.updateFormField = updateFormField;
  NS.deleteFormField = deleteFormField;
  NS.listFormTicketValues = listFormTicketValues;
  NS.submitFormTicketValues = submitFormTicketValues;
  NS.listTicketForms = listTicketForms;
  NS.listServiceRequests = listServiceRequests;
  NS.listDashboards = listDashboards;
  NS.createDashboard = createDashboard;
  NS.updateDashboard = updateDashboard;
  NS.deleteDashboard = deleteDashboard;
  NS.addDashboardWidget = addDashboardWidget;
  NS.updateDashboardWidget = updateDashboardWidget;
  NS.deleteDashboardWidget = deleteDashboardWidget;
  NS.dashboardData = dashboardData;
  NS.listReports = listReports;
  NS.reportRegistry = reportRegistry;
  NS.createReport = createReport;
  NS.updateReport = updateReport;
  NS.deleteReport = deleteReport;
  NS.generateReport = generateReport;
  NS.generateReportXlsx = generateReportXlsx;
  NS.listScheduleRuns = listScheduleRuns;
  NS.listSchedules = listSchedules;
  NS.createSchedule = createSchedule;
  NS.updateSchedule = updateSchedule;
  NS.deleteSchedule = deleteSchedule;
  NS.runSchedule = runSchedule;
  NS.listTemplates = listTemplates;
  NS.createTemplate = createTemplate;
  NS.updateTemplate = updateTemplate;
  NS.deleteTemplate = deleteTemplate;
  NS.applyTemplate = applyTemplate;
  NS.listPlaybooks = listPlaybooks;
  NS.createPlaybook = createPlaybook;
  NS.updatePlaybook = updatePlaybook;
  NS.deletePlaybook = deletePlaybook;
  NS.listTicketChecklists = listTicketChecklists;
  NS.applyPlaybook = applyPlaybook;
  NS.updateChecklistItem = updateChecklistItem;
  NS.deleteTicketChecklist = deleteTicketChecklist;
  NS.listRecurring = listRecurring;
  NS.createRecurring = createRecurring;
  NS.updateRecurring = updateRecurring;
  NS.deleteRecurring = deleteRecurring;
  NS.listSurveys = listSurveys;
  NS.createSurvey = createSurvey;
  NS.updateSurvey = updateSurvey;
  NS.deleteSurvey = deleteSurvey;
  NS.listSurveyResponses = listSurveyResponses;
  NS.submitSurveyResponse = submitSurveyResponse;
  NS.listReleases = listReleases;
  NS.createRelease = createRelease;
  NS.updateRelease = updateRelease;
  NS.deleteRelease = deleteRelease;
  NS.listFeatureFlags = listFeatureFlags;
  NS.createFeatureFlag = createFeatureFlag;
  NS.updateFeatureFlag = updateFeatureFlag;
  NS.deleteFeatureFlag = deleteFeatureFlag;
  NS.evaluateFeatureFlag = evaluateFeatureFlag;
  NS.listOnCallSchedules = listOnCallSchedules;
  NS.getOnCallSchedule = getOnCallSchedule;
  NS.createOnCallSchedule = createOnCallSchedule;
  NS.updateOnCallSchedule = updateOnCallSchedule;
  NS.deleteOnCallSchedule = deleteOnCallSchedule;
  NS.currentOnCall = currentOnCall;
  NS.createOnCallOverride = createOnCallOverride;
  NS.updateOnCallOverride = updateOnCallOverride;
  NS.deleteOnCallOverride = deleteOnCallOverride;
  NS.unreadCount = unreadCount;
  NS.listNotifications = listNotifications;
  NS.markRead = markRead;
  NS.markAllRead = markAllRead;
  NS.mailboxRoles = mailboxRoles;
  NS.gmailAuthorizeUrl = gmailAuthorizeUrl;
  NS.priLabel = priLabel;
  NS.statusLabel = statusLabel;
  NS.sourceLabel = sourceLabel;
  NS.slaText = slaText;
  NS.slaState = slaState;
  NS.mapTicket = mapTicket;
  NS.ticketUrl = ticketUrl;
  NS.mapProblem = mapProblem;
  NS.mapChange = mapChange;
  NS.problemStatusLabel = problemStatusLabel;
  NS.changeStatusLabel = changeStatusLabel;
  NS.showApiBanner = showApiBanner;
  NS.applyNavGating = applyNavGating;
  NS.showAccessDenied = showAccessDenied;
  NS.initBell = initBell;
  NS.refreshBellBadge = refreshBellBadge;
  NS.attachMentions = attachMentions;
  NS.fillGroupSelect = fillGroupSelect;
  NS.fillDeviceSelect = fillDeviceSelect;
})();
