/* NULL ITSM — Org Management dashboard client (js/null-tenants.js)
 *
 * Platform-admin API client for the Tenant Management, Platform Admin
 * Users, and Platform Audit Logs pages.
 * Lives ALONGSIDE the frozen bridge (js/null-api.js / the inlined
 * <!-- NULL-API --> block) and never edits it.
 *
 * The platform API uses a SEPARATE token type (platform_access) from the
 * org API, so this module keeps its own platform session in sessionStorage
 * (null-itsm-platform-access-token / -refresh-token / -user) and calls
 * /api/v1/platform/* with its own fetch. The base URL comes from the bridge
 * (window.NULLApi.getClient().baseUrl) so ?api= / the stored URL work the
 * same way as on the org pages.
 *
 * API-mode rule: when the bridge reports a configured, reachable backend
 * AND a platform session exists, the page reads/writes tenants through
 * PostgreSQL only — no localStorage tenant path. When there is no backend
 * configured (file://, live host) the page keeps its demo behaviour
 * untouched. A configured-but-down backend does NOT silently fall back:
 * the page shows an honest "backend unreachable" state, never demo data
 * presented as platform data. An org session alone never unlocks this
 * page: org tokens cannot authenticate to /platform/* by design.
 */
(function () {
  "use strict";

  var NS = (window.NULLTenants = window.NULLTenants || {});
  var API = "/api/v1";

  var ACCESS_KEY = "null-itsm-platform-access-token";
  var REFRESH_KEY = "null-itsm-platform-refresh-token";
  var USER_KEY = "null-itsm-platform-user";

  /* Plan catalog seeded by the backend (migration 0020: starter /
   * professional / enterprise). There is NO platform-side plan list
   * endpoint — GET /subscriptions/plans requires an org token — so the
   * dashboard cannot fetch the catalog with a platform token. These
   * three slugs are the seeded catalog; the assign endpoint still
   * validates them (unknown plan -> 400), so a backend-side catalog
   * change surfaces as an honest error, not silent success. */
  var PLANS = [
    { slug: "starter", name: "Starter", note: "$0" },
    { slug: "professional", name: "Professional", note: "$49/mo" },
    { slug: "enterprise", name: "Enterprise", note: "Contact sales" },
  ];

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
  function fmtDate(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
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
  function decodeJwtPayload(token) {
    try {
      var parts = String(token).split(".");
      if (parts.length !== 3) return null;
      var b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      return JSON.parse(atob(b64));
    } catch (e) {
      return null;
    }
  }

  /* ---------------- base URL (from the bridge) ---------------- */
  function baseUrl() {
    try {
      var B = window.NULLApi;
      if (B && typeof B.getClient === "function") {
        var c = B.getClient();
        if (c && c.baseUrl) return String(c.baseUrl).replace(/\/$/, "");
      }
    } catch (e) {}
    return null;
  }
  function isConfigured() {
    try {
      var B = window.NULLApi;
      return !!(B && typeof B.isConfigured === "function" && B.isConfigured());
    } catch (e) {
      return false;
    }
  }
  function checkApi() {
    try {
      var B = window.NULLApi;
      if (B && typeof B.checkApi === "function") return B.checkApi();
    } catch (e) {}
    return Promise.resolve(false);
  }

  /* ---------------- platform session (sessionStorage) ---------------- */
  function getAccessToken() {
    try {
      return sessionStorage.getItem(ACCESS_KEY) || null;
    } catch (e) {
      return null;
    }
  }
  function getRefreshToken() {
    try {
      return sessionStorage.getItem(REFRESH_KEY) || null;
    } catch (e) {
      return null;
    }
  }
  function getPlatformUser() {
    try {
      var raw = sessionStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }
  function setSession(tokens, email) {
    try {
      if (tokens.access_token) sessionStorage.setItem(ACCESS_KEY, tokens.access_token);
      if (tokens.refresh_token) sessionStorage.setItem(REFRESH_KEY, tokens.refresh_token);
      if (email) sessionStorage.setItem(USER_KEY, JSON.stringify({ email: email }));
    } catch (e) {}
  }
  function clearSession() {
    try {
      sessionStorage.removeItem(ACCESS_KEY);
      sessionStorage.removeItem(REFRESH_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch (e) {}
  }
  function accessTokenValid() {
    var t = getAccessToken();
    if (!t) return false;
    var payload = decodeJwtPayload(t);
    if (!payload || !payload.exp) return true; // cannot tell: let the server decide
    return payload.exp * 1000 > Date.now() + 30000;
  }

  /* ---------------- API-mode detection ---------------- */
  // States: 'demo' | 'api' | 'signedout' | 'down'. Resolved once, cached.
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
        if (!isConfigured()) {
          _state = "demo";
          flush("demo");
          return;
        }
        checkApi().then(function (ok) {
          if (!ok) {
            _state = "down";
            flush("down");
            return;
          }
          if (!getAccessToken()) {
            _state = "signedout";
            flush("signedout");
            return;
          }
          // Verify the platform token against the session read, which
          // needs no permission code: a platform admin without
          // platform:tenants:read is still signed in, and each page
          // surfaces its own 403 for the reads it cannot make. An org
          // token can never authenticate here, so a 401 means "not a
          // platform session", not "backend problem".
          platformRequest("/platform/auth/me")
            .then(function () {
              _state = "api";
              flush("api");
            })
            .catch(function (err) {
              if (err && err.status === 401) {
                clearSession();
                _state = "signedout";
                flush("signedout");
                return;
              }
              /* Any other failure is a backend problem, not a sign-out:
                 keep the session and let the page say unreachable. */
              _state = "down";
              flush("down");
            });
        });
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
  function state() { return _state; }

  /* ---------------- raw platform request ---------------- */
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
  function rawFetch(path, opts) {
    var key = dedupeKey(path, opts);
    if (key && _inflight[key]) return _inflight[key];
    var promise = rawFetchOnce(path, opts);
    return key ? deduped(key, promise) : promise;
  }
  function rawFetchOnce(path, opts) {
    var url = baseUrl();
    if (!url) return Promise.reject({ status: 0, message: "No API backend configured." });
    var fetchOpts = {
      method: (opts && opts.method) || "GET",
      headers: { "Content-Type": "application/json" },
    };
    var token = getAccessToken();
    if (token) fetchOpts.headers.Authorization = "Bearer " + token;
    if (opts && opts.body !== undefined) fetchOpts.body = JSON.stringify(opts.body);
    return fetch(url + path, fetchOpts).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!response.ok) {
          var err = data && typeof data === "object" ? data : { detail: text || ("HTTP " + response.status) };
          err.status = response.status;
          throw err;
        }
        return data;
      });
    });
  }
  function refreshPlatformToken() {
    var rt = getRefreshToken();
    if (!rt) return Promise.reject({ status: 401, message: "No refresh token." });
    return rawFetch(API + "/platform/auth/refresh", { method: "POST", body: { refresh_token: rt } })
      .then(function (tokens) {
        setSession(tokens);
        return tokens;
      });
  }
  function platformRequest(path, opts) {
    opts = opts || {};
    var fullPath = opts.params ? q(API + path, opts.params) : API + path;
    // Refresh proactively when the access token is expired, mirroring the
    // org bridge: a rotated-out token must never be sent first.
    var attempt = function () {
      return rawFetch(fullPath, opts);
    };
    var go = function () {
      if (!accessTokenValid() && getRefreshToken()) {
        return refreshPlatformToken().then(attempt, attempt);
      }
      return attempt();
    };
    return go().catch(function (err) {
      if (err && err.status === 401 && getRefreshToken() && !opts._retried) {
        opts._retried = true;
        return refreshPlatformToken().then(function () { return rawFetch(fullPath, opts); });
      }
      if (err && err.status === 401) clearSession();
      throw err;
    });
  }

  /* ---------------- platform auth ---------------- */
  // All login-flow methods return the raw API payload so the caller can
  // branch on status: ok | mfa_required | password_change_required.
  function platformLogin(email, password) {
    return rawFetch(API + "/platform/auth/login", { method: "POST", body: { email: email, password: password } })
      .then(function (result) {
        if (result && result.status === "ok") setSession(result, email);
        return result;
      });
  }
  function platformMfaChallenge(mfaToken, code) {
    return rawFetch(API + "/platform/auth/mfa-challenge", { method: "POST", body: { mfa_token: mfaToken, code: code } })
      .then(function (result) {
        if (result && result.status === "ok") {
          var u = getPlatformUser();
          setSession(result, u && u.email);
        }
        return result;
      });
  }
  function platformPasswordChange(passwordChangeToken, newPassword) {
    return rawFetch(API + "/platform/auth/password-change", {
      method: "POST",
      body: { password_change_token: passwordChangeToken, new_password: newPassword },
    });
  }
  function platformMe() {
    return platformRequest("/platform/auth/me");
  }
  function platformLogout() {
    var rt = getRefreshToken();
    var done = function () { clearSession(); };
    if (!rt) { done(); return Promise.resolve({ status: "ok" }); }
    return rawFetch(API + "/platform/auth/logout", { method: "POST", body: { refresh_token: rt } })
      .then(done, done);
  }

  /* ---------------- tenant endpoints (Phase 5) ---------------- */
  function listTenants(params) {
    var p = Object.assign({}, params || {}, { include_total: true });
    return platformRequest("/platform/tenants", { params: p }).then(function (d) {
      if (d && !Array.isArray(d) && Array.isArray(d.items)) {
        var rows = d.items;
        rows.totalCount = typeof d.total === "number" ? d.total : rows.length;
        rows.truncated = rows.totalCount > rows.length;
        return rows;
      }
      return Array.isArray(d) ? d : [];
    });
  }
  function getTenant(orgId) {
    return platformRequest("/platform/tenants/" + encodeURIComponent(orgId));
  }
  function getTenantHealth(orgId) {
    return platformRequest("/platform/tenants/" + encodeURIComponent(orgId) + "/health");
  }
  function getTenantUsage(orgId) {
    return platformRequest("/platform/tenants/" + encodeURIComponent(orgId) + "/usage");
  }
  function getTenantsUsage() {
    return platformRequest("/platform/tenants/usage", {
      params: { limit: 500, include_total: true },
    }).then(function (d) {
      if (d && !Array.isArray(d) && Array.isArray(d.items)) {
        var rows = d.items;
        rows.totalCount = typeof d.total === "number" ? d.total : rows.length;
        rows.truncated = rows.totalCount > rows.length;
        return rows;
      }
      return Array.isArray(d) ? d : [];
    });
  }
  function getTenantAudit(orgId, params) {
    var p = Object.assign({}, params || {}, { include_total: true });
    return platformRequest("/platform/tenants/" + encodeURIComponent(orgId) + "/audit", { params: p }).then(function (d) {
      if (d && !Array.isArray(d) && Array.isArray(d.items)) {
        var rows = d.items;
        rows.totalCount = typeof d.total === "number" ? d.total : rows.length;
        rows.truncated = rows.totalCount > rows.length;
        return rows;
      }
      return Array.isArray(d) ? d : [];
    });
  }
  function provisionTenant(body) {
    return platformRequest("/platform/tenants", { method: "POST", body: body });
  }
  function suspendTenant(orgId) {
    return platformRequest("/platform/tenants/" + encodeURIComponent(orgId) + "/suspend", { method: "POST", body: {} });
  }
  function reactivateTenant(orgId) {
    return platformRequest("/platform/tenants/" + encodeURIComponent(orgId) + "/reactivate", { method: "POST", body: {} });
  }
  function assignPlan(orgId, planSlug) {
    return platformRequest("/platform/tenants/" + encodeURIComponent(orgId) + "/subscription", {
      method: "POST",
      body: { plan_slug: planSlug },
    });
  }
  function cancelPlan(orgId) {
    return platformRequest("/platform/tenants/" + encodeURIComponent(orgId) + "/subscription/cancel", {
      method: "POST",
      body: {},
    });
  }

  /* ---------------- platform admin directory, roles, audit ---------------- */
  /* Same list contract as the tenant reads: the returned array carries
     totalCount and truncated so a capped page is never presented as
     the whole directory or the whole audit history. */
  function unwrapList(d) {
    if (d && !Array.isArray(d) && Array.isArray(d.items)) {
      var rows = d.items;
      rows.totalCount = typeof d.total === "number" ? d.total : rows.length;
      rows.truncated = rows.totalCount > rows.length;
      return rows;
    }
    return Array.isArray(d) ? d : [];
  }
  function listPlatformAdmins() {
    return platformRequest("/platform/admins", {
      params: { limit: 1000, include_total: true },
    }).then(unwrapList);
  }
  function createPlatformAdmin(body) {
    return platformRequest("/platform/admins", { method: "POST", body: body });
  }
  function suspendPlatformAdmin(userId) {
    return platformRequest("/platform/admins/" + encodeURIComponent(userId) + "/suspend", {
      method: "PATCH", body: {},
    });
  }
  function reactivatePlatformAdmin(userId) {
    return platformRequest("/platform/admins/" + encodeURIComponent(userId) + "/reactivate", {
      method: "POST", body: {},
    });
  }
  function assignPlatformRole(userId, roleId) {
    return platformRequest("/platform/admins/" + encodeURIComponent(userId) + "/roles", {
      method: "POST", body: { role_id: roleId },
    });
  }
  function revokePlatformRole(userId, roleId) {
    return platformRequest(
      "/platform/admins/" + encodeURIComponent(userId) + "/roles/" + encodeURIComponent(roleId),
      { method: "DELETE" }
    );
  }
  function listPlatformRoles() {
    return platformRequest("/platform/roles", {
      params: { limit: 1000, include_total: true },
    }).then(unwrapList);
  }
  function listPlatformPermissions() {
    return platformRequest("/platform/permissions", {
      params: { limit: 1000, include_total: true },
    }).then(unwrapList);
  }
  function configurePlatformRolePermissions(roleId, permissionCodes) {
    return platformRequest("/platform/roles/" + encodeURIComponent(roleId) + "/permissions", {
      method: "PUT", body: { permission_codes: permissionCodes },
    });
  }
  function listPlatformInvitations() {
    return platformRequest("/platform/admin-invitations", {
      params: { limit: 1000, include_total: true },
    }).then(unwrapList);
  }
  function invitePlatformAdmin(body) {
    return platformRequest("/platform/admin-invitations", { method: "POST", body: body });
  }
  function resendPlatformInvitation(invitationId) {
    return platformRequest(
      "/platform/admin-invitations/" + encodeURIComponent(invitationId) + "/resend",
      { method: "POST", body: {} }
    );
  }
  function revokePlatformInvitation(invitationId) {
    return platformRequest(
      "/platform/admin-invitations/" + encodeURIComponent(invitationId) + "/revoke",
      { method: "POST", body: {} }
    );
  }
  function listPlatformAudit(params) {
    var p = Object.assign({ limit: 500 }, params || {}, { include_total: true });
    return platformRequest("/platform/audit", { params: p }).then(unwrapList);
  }

  /* ---------------- public surface ---------------- */
  NS.esc = esc;
  NS.cap = cap;
  NS.relTime = relTime;
  NS.fmtDateTime = fmtDateTime;
  NS.fmtDate = fmtDate;
  NS.errMessage = errMessage;
  NS.PLANS = PLANS;
  NS.whenReady = whenReady;
  NS.isApi = isApi;
  NS.state = state;
  NS.isConfigured = isConfigured;
  NS.baseUrl = baseUrl;
  NS.getPlatformUser = getPlatformUser;
  NS.clearSession = clearSession;
  NS.platformLogin = platformLogin;
  NS.platformMfaChallenge = platformMfaChallenge;
  NS.platformPasswordChange = platformPasswordChange;
  NS.platformLogout = platformLogout;
  NS.platformMe = platformMe;
  NS.listTenants = listTenants;
  NS.getTenant = getTenant;
  NS.getTenantHealth = getTenantHealth;
  NS.getTenantUsage = getTenantUsage;
  NS.getTenantsUsage = getTenantsUsage;
  NS.getTenantAudit = getTenantAudit;
  NS.provisionTenant = provisionTenant;
  NS.suspendTenant = suspendTenant;
  NS.reactivateTenant = reactivateTenant;
  NS.assignPlan = assignPlan;
  NS.cancelPlan = cancelPlan;
  NS.listPlatformAdmins = listPlatformAdmins;
  NS.createPlatformAdmin = createPlatformAdmin;
  NS.suspendPlatformAdmin = suspendPlatformAdmin;
  NS.reactivatePlatformAdmin = reactivatePlatformAdmin;
  NS.assignPlatformRole = assignPlatformRole;
  NS.revokePlatformRole = revokePlatformRole;
  NS.listPlatformRoles = listPlatformRoles;
  NS.listPlatformPermissions = listPlatformPermissions;
  NS.configurePlatformRolePermissions = configurePlatformRolePermissions;
  NS.listPlatformInvitations = listPlatformInvitations;
  NS.invitePlatformAdmin = invitePlatformAdmin;
  NS.resendPlatformInvitation = resendPlatformInvitation;
  NS.revokePlatformInvitation = revokePlatformInvitation;
  NS.listPlatformAudit = listPlatformAudit;
})();
