/* NULL ITSM: incident playbook checklists (candidate 6).
   Playbooks are ordered checklist templates managed on the
   Templates page. Applying one copies its steps onto a ticket as a
   snapshot: later template edits or deletion never rewrite a
   checklist already on a ticket. Checking a step records who did
   it and when; nothing auto-executes and ticket status never
   moves. Server data only: demo, signed-out, and unreachable
   states show an honest note and no sample rows. */
(function () {
  "use strict";
  var NT = function () { return window.NULLTickets; };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtWhen(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    return isNaN(d.getTime()) ? "" : d.toLocaleString();
  }
  function stateNote(el, st) {
    if (st === "demo") {
      el.innerHTML = '<p class="cell-sub">Playbooks live on the server. ' +
        "This demo has no backend configured, so there are no playbooks to show " +
        "and none are invented here.</p>";
    } else if (st === "down") {
      el.innerHTML = '<p class="cell-sub">The backend is unreachable, so playbooks ' +
        "cannot be loaded. Nothing is shown in their place.</p>";
    } else {
      el.innerHTML = '<p class="cell-sub">Sign in to load playbooks from the server.</p>';
    }
  }
  function errText(err) {
    return NT() && NT().errMessage ? NT().errMessage(err) : "request failed";
  }

  /* ---------------- Templates page: playbook management ---------------- */
  function mountTemplates(root) {
    root.innerHTML = '<p class="cell-sub">Loading playbooks from the server.</p>';
    NT().whenReady(function (st) {
      if (st !== "api") { stateNote(root, st); return; }
      NT().me().then(function () { load(); }, function () { load(); });
    });
    var editing = null;
    function canManage() { return NT().hasPerm && NT().hasPerm("templates:manage"); }
    function canRead() {
      return NT().hasPerm && (NT().hasPerm("templates:read") || NT().hasPerm("templates:manage"));
    }
    function load() {
      if (!canRead()) {
        root.innerHTML = '<p class="cell-sub">Your role cannot read playbooks ' +
          "(needs templates:read). This does not mean none exist.</p>";
        return;
      }
      NT().listPlaybooks().then(function (res) {
        render(res || [], res.totalCount, res.truncated);
      }).catch(function (err) {
        root.innerHTML = '<p class="cell-sub">Could not load playbooks: ' +
          esc(errText(err)) + ". Empty here does not mean none exist.</p>";
      });
    }
    function itemsText(pb) {
      return (pb.items || []).map(function (i) {
        return i.instructions ? i.title + " | " + i.instructions : i.title;
      }).join("\n");
    }
    function parseItems(text) {
      return text.split("\n").map(function (line) { return line.trim(); })
        .filter(Boolean).map(function (line) {
          var parts = line.split("|");
          return {
            title: parts[0].trim(),
            instructions: parts.slice(1).join("|").trim()
          };
        }).filter(function (i) { return i.title; });
    }
    function render(playbooks, total, truncated) {
      var html = "";
      if (truncated) {
        html += '<p class="cell-sub">Showing ' + playbooks.length + " of " + total +
          " playbooks (list capped).</p>";
      }
      if (!playbooks.length) {
        html += '<p class="cell-sub">No playbooks yet. ' +
          (canManage() ? "Create the first one below." : "") + "</p>";
      }
      playbooks.forEach(function (pb) {
        html += '<div class="pb-row" data-pb="' + esc(pb.id) + '">' +
          "<strong>" + esc(pb.name) + "</strong> " +
          '<span class="cell-sub">' + esc(pb.category) + " · " +
          (pb.items || []).length + " steps · " +
          (pb.is_active ? "active" : "inactive") + "</span>" +
          (pb.description ? '<div class="cell-sub">' + esc(pb.description) + "</div>" : "") +
          '<ol class="cell-sub" style="margin:6px 0 6px 18px">' +
          (pb.items || []).map(function (i) {
            return "<li>" + esc(i.title) +
              (i.instructions ? ' <span class="cell-sub">(' + esc(i.instructions) + ")</span>" : "") +
              "</li>";
          }).join("") + "</ol>";
        if (canManage()) {
          html += '<button type="button" class="btn btn-ghost" data-pb-edit="' + esc(pb.id) + '">Edit</button> ' +
            '<button type="button" class="btn btn-ghost" data-pb-toggle="' + esc(pb.id) + '">' +
            (pb.is_active ? "Deactivate" : "Activate") + "</button> " +
            '<button type="button" class="btn btn-ghost" data-pb-delete="' + esc(pb.id) + '">Delete</button>';
        }
        html += "</div>";
      });
      if (canManage()) {
        var e = editing || {};
        html += '<form id="pbForm" style="margin-top:14px">' +
          "<h3>" + (editing ? "Edit playbook" : "New playbook") + "</h3>" +
          '<label class="cell-sub">Name <input class="field" id="pbName" required maxlength="255" value="' + esc(e.name || "") + '"></label> ' +
          '<label class="cell-sub">Category <input class="field" id="pbCategory" maxlength="50" value="' + esc(e.category || "Incident") + '"></label>' +
          '<div><label class="cell-sub">Description<br><textarea class="field" id="pbDesc" rows="2" style="width:100%">' + esc(e.description || "") + "</textarea></label></div>" +
          '<div><label class="cell-sub">Steps, one per line. Add instructions after a pipe: Confirm scope | Check affected services.<br>' +
          '<textarea class="field" id="pbItems" rows="6" style="width:100%">' +
          esc(editing ? itemsText(editing) : "") + "</textarea></label></div>" +
          '<label class="cell-sub"><input type="checkbox" id="pbActive"' +
          (!editing || editing.is_active ? " checked" : "") + "> Active</label> " +
          '<button type="submit" class="btn btn-primary">' + (editing ? "Save playbook" : "Create playbook") + "</button>" +
          (editing ? ' <button type="button" class="btn btn-ghost" id="pbCancel">Cancel edit</button>' : "") +
          '<p class="cell-sub" id="pbError" role="status"></p></form>';
      } else {
        html += '<p class="cell-sub">Your role can read playbooks but not change them ' +
          "(needs templates:manage).</p>";
      }
      root.innerHTML = html;
      root.querySelectorAll("[data-pb-edit]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          editing = playbooks.filter(function (p) { return p.id === btn.getAttribute("data-pb-edit"); })[0] || null;
          render(playbooks, total, truncated);
        });
      });
      root.querySelectorAll("[data-pb-toggle]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var pb = playbooks.filter(function (p) { return p.id === btn.getAttribute("data-pb-toggle"); })[0];
          if (!pb) return;
          btn.disabled = true;
          NT().updatePlaybook(pb.id, { is_active: !pb.is_active }).then(load)
            .catch(function (err) { btn.disabled = false; window.alert("Could not update: " + errText(err)); });
        });
      });
      root.querySelectorAll("[data-pb-delete]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var pb = playbooks.filter(function (p) { return p.id === btn.getAttribute("data-pb-delete"); })[0];
          if (!pb) return;
          if (!window.confirm('Delete playbook "' + pb.name + '"? Checklists already copied onto tickets stay as snapshots.')) return;
          btn.disabled = true;
          NT().deletePlaybook(pb.id).then(function () { editing = null; load(); })
            .catch(function (err) { btn.disabled = false; window.alert("Could not delete: " + errText(err)); });
        });
      });
      var cancel = root.querySelector("#pbCancel");
      if (cancel) cancel.addEventListener("click", function () { editing = null; render(playbooks, total, truncated); });
      var form = root.querySelector("#pbForm");
      if (form) form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var body = {
          name: root.querySelector("#pbName").value.trim(),
          category: root.querySelector("#pbCategory").value.trim() || "General",
          description: root.querySelector("#pbDesc").value,
          is_active: root.querySelector("#pbActive").checked,
          items: parseItems(root.querySelector("#pbItems").value)
        };
        var done = editing ? NT().updatePlaybook(editing.id, body) : NT().createPlaybook(body);
        done.then(function () { editing = null; load(); }).catch(function (err) {
          root.querySelector("#pbError").textContent = "Could not save: " + errText(err);
        });
      });
    }
  }

  /* ---------------- Ticket detail: checklist tab ---------------- */
  function mountTicket(root) {
    root.innerHTML = '<p class="cell-sub">Loading checklists from the server.</p>';
    var params = new URLSearchParams(window.location.search);
    var idParam = params.get("id") || "";
    var typeParam = (params.get("type") || "").toLowerCase();
    if (typeParam === "problem" || typeParam === "change" ||
        /^(PRB|CHG)-/i.test(idParam)) {
      root.innerHTML = '<p class="cell-sub">Playbook checklists apply to tickets. ' +
        "This record is not a ticket, so no checklist is loaded here.</p>";
      return;
    }
    var ticketId = null;
    NT().whenReady(function (st) {
      if (st !== "api") { stateNote(root, st); return; }
      NT().me().then(resolve, resolve);
    });
    function resolve() {
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idParam)) {
        ticketId = idParam; load(); return;
      }
      NT().getTicketByNumber(idParam).then(function (t) {
        ticketId = t.id; load();
      }).catch(function (err) {
        root.innerHTML = '<p class="cell-sub">Could not resolve this ticket on the server: ' +
          esc(errText(err)) + "</p>";
      });
    }
    function canWork() { return NT().hasPerm && NT().hasPerm("tickets:update"); }
    function load() {
      Promise.all([
        NT().listTicketChecklists(ticketId),
        NT().listPlaybooks().catch(function () { return null; })
      ]).then(function (results) {
        render(results[0] || [], results[1]);
      }).catch(function (err) {
        root.innerHTML = '<p class="cell-sub">Could not load checklists: ' +
          esc(errText(err)) + ". Empty here does not mean none exist.</p>";
      });
    }
    function render(checklists, playbookRes) {
      var html = '<p class="cell-sub">A playbook copies its steps onto this ticket. ' +
        "Checking a step records who did it and when. Nothing runs automatically " +
        "and the ticket status does not change.</p>";
      if (!checklists.length) {
        html += '<p class="cell-sub">No playbook checklists on this ticket yet.</p>';
      }
      checklists.forEach(function (cl) {
        html += '<div class="pb-checklist" data-cl="' + esc(cl.id) + '">' +
          "<strong>" + esc(cl.playbook_name) + "</strong> " +
          '<span class="cell-sub">' + cl.done_count + " done · " + cl.skipped_count +
          " skipped · " + cl.open_count + " open" +
          (cl.applied_by_name ? " · applied by " + esc(cl.applied_by_name) : "") +
          " · " + esc(fmtWhen(cl.created_at)) + "</span>";
        (cl.items || []).forEach(function (item) {
          html += '<div class="pb-item" data-item="' + esc(item.id) + '">' +
            '<span class="pb-status">' + esc(item.status) + "</span> " +
            "<span>" + esc(item.title) + "</span>" +
            (item.instructions ? ' <span class="cell-sub">(' + esc(item.instructions) + ")</span>" : "");
          if (item.status !== "open") {
            html += ' <span class="cell-sub">by ' + esc(item.checked_by_name || "unknown") +
              " · " + esc(fmtWhen(item.checked_at)) + "</span>";
          }
          if (item.note) html += '<div class="cell-sub">Note: ' + esc(item.note) + "</div>";
          if (canWork()) {
            html += ' <input class="field pb-note" placeholder="Note (optional)" value="' + esc(item.note || "") + '"> ';
            if (item.status !== "done") html += '<button type="button" class="btn btn-ghost" data-pb-done>Done</button> ';
            if (item.status !== "skipped") html += '<button type="button" class="btn btn-ghost" data-pb-skip>Skip</button> ';
            if (item.status !== "open") html += '<button type="button" class="btn btn-ghost" data-pb-reopen>Reopen</button>';
          }
          html += "</div>";
        });
        if (canWork()) {
          html += '<button type="button" class="btn btn-ghost" data-pb-remove="' + esc(cl.id) +
            '">Remove checklist</button>';
        }
        html += "</div>";
      });
      if (canWork()) {
        if (playbookRes && playbookRes.length) {
          var active = playbookRes.filter(function (p) { return p.is_active; });
          if (active.length) {
            html += '<div style="margin-top:12px"><label class="cell-sub">Apply playbook ' +
              '<select class="field" id="pbApplySelect">' +
              active.map(function (p) {
                return '<option value="' + esc(p.id) + '">' + esc(p.name) +
                  " (" + (p.items || []).length + " steps)</option>";
              }).join("") + "</select></label> " +
              '<button type="button" class="btn btn-primary" id="pbApplyBtn">Apply to ticket</button></div>';
          } else {
            html += '<p class="cell-sub">No active playbooks to apply. ' +
              "Activate or create one on the Templates page.</p>";
          }
        } else if (playbookRes) {
          html += '<p class="cell-sub">No playbooks exist yet. Create one on the Templates page.</p>';
        } else {
          html += '<p class="cell-sub">Playbook list could not be loaded for your role, ' +
            "so applying is unavailable here. Existing checklists above are unaffected.</p>";
        }
      } else {
        html += '<p class="cell-sub">Your role can read checklists but not apply or check steps ' +
          "(needs tickets:update).</p>";
      }
      root.innerHTML = html;
      root.querySelectorAll(".pb-checklist").forEach(function (clEl) {
        var checklistId = clEl.getAttribute("data-cl");
        clEl.querySelectorAll(".pb-item").forEach(function (itemEl) {
          var itemId = itemEl.getAttribute("data-item");
          function act(status) {
            var note = itemEl.querySelector(".pb-note");
            var body = { status: status };
            if (note) body.note = note.value;
            NT().updateChecklistItem(ticketId, checklistId, itemId, body).then(load)
              .catch(function (err) { window.alert("Could not update step: " + errText(err)); });
          }
          var done = itemEl.querySelector("[data-pb-done]");
          var skip = itemEl.querySelector("[data-pb-skip]");
          var reopen = itemEl.querySelector("[data-pb-reopen]");
          if (done) done.addEventListener("click", function () { act("done"); });
          if (skip) skip.addEventListener("click", function () { act("skipped"); });
          if (reopen) reopen.addEventListener("click", function () { act("open"); });
        });
      });
      root.querySelectorAll("[data-pb-remove]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!window.confirm("Remove this checklist from the ticket? The audit record of it stays.")) return;
          btn.disabled = true;
          NT().deleteTicketChecklist(ticketId, btn.getAttribute("data-pb-remove")).then(load)
            .catch(function (err) { btn.disabled = false; window.alert("Could not remove: " + errText(err)); });
        });
      });
      var applyBtn = root.querySelector("#pbApplyBtn");
      if (applyBtn) applyBtn.addEventListener("click", function () {
        var sel = root.querySelector("#pbApplySelect");
        applyBtn.disabled = true;
        NT().applyPlaybook(ticketId, sel.value).then(load)
          .catch(function (err) { applyBtn.disabled = false; window.alert("Could not apply: " + errText(err)); });
      });
    }
  }

  function init() {
    if (!window.NULLTickets) { setTimeout(init, 100); return; }
    var templatesRoot = document.getElementById("pbTemplatesPanel");
    if (templatesRoot) mountTemplates(templatesRoot);
    var ticketRoot = document.getElementById("pbTicketPanel");
    if (ticketRoot) mountTicket(ticketRoot);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
