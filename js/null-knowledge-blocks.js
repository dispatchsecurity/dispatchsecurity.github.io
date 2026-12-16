/* ==========================================================================
   NULL ITSM: Knowledge reusable content blocks
   (late-audit candidate 13).

   Named snippets copied into an article body at insert time.
   There is no live reference from any article to a block, so
   editing or deleting a block never rewrites a published (or
   any) article that copied it. Blocks have no approval step:
   an approval workflow is a separate, undecided policy and
   nothing here implies one.

   Insert behavior: when the create-article editor is open, the
   block text is inserted into its body field at the cursor.
   Otherwise the text is copied to the clipboard and the status
   line says which of the two happened.

   Demo, signed-out, and backend-down modes show no sample rows.
   ========================================================================== */
(function () {
  'use strict';

  var T = window.NULLTickets;
  if (!T) return;

  var mode = 'loading';
  var blocks = [];
  var total = 0;
  var canCreate = false;
  var canManage = false;
  var editingId = null;
  var confirmingDeleteId = null;
  var statusText = '';

  function $(id) { return document.getElementById(id); }

  function injectStyles() {
    if ($('null-knowledge-blocks-styles')) return;
    var style = document.createElement('style');
    style.id = 'null-knowledge-blocks-styles';
    style.textContent =
      '.kbb-note{margin:0 0 10px;color:var(--muted);font-size:13px;line-height:1.5}' +
      '.kbb-state{margin:0;color:var(--muted);font-size:13px}' +
      '.kbb-list{display:grid;gap:8px;margin:0 0 14px}' +
      '.kbb-item{border:1px solid var(--line,rgba(0,0,0,.12));border-radius:6px;padding:10px 12px;background:var(--card)}' +
      '.kbb-item summary{cursor:pointer;font-weight:700;font-size:13.5px}' +
      '.kbb-content{white-space:pre-wrap;word-break:break-word;font:inherit;font-size:13px;line-height:1.55;margin:8px 0;color:var(--ink-2,var(--ink))}' +
      '.kbb-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}' +
      '.kbb-btn{border:1px solid var(--line,rgba(0,0,0,.2));border-radius:6px;background:var(--card);color:var(--ink);font:inherit;font-size:12.5px;font-weight:700;padding:7px 12px;cursor:pointer}' +
      '.kbb-btn:hover{border-color:var(--purple,#97ba9c)}' +
      '.kbb-btn:disabled{opacity:.55;cursor:default}' +
      '.kbb-btn-primary{background:var(--purple-deep,#5b7a61);border-color:var(--purple-deep,#5b7a61);color:#fff}' +
      '.kbb-form{display:grid;gap:10px;margin-top:6px}' +
      '.kbb-form label{display:block;font-size:12.5px;font-weight:700}' +
      '.kbb-form input,.kbb-form textarea{display:block;width:100%;box-sizing:border-box;margin-top:5px;padding:9px 11px;border:1px solid var(--line,rgba(0,0,0,.2));border-radius:6px;background:var(--card);color:var(--ink);font:inherit;font-weight:400}' +
      '.kbb-status{margin:10px 0 0;font-size:13px;font-weight:600}' +
      '.kbb-confirm{font-size:13px;font-weight:600}';
    document.head.appendChild(style);
  }

  function nonApiText() {
    if (mode === 'demo') {
      return 'Demonstration workspace: no content blocks are stored here, and no sample rows are shown. Sign in against a live backend to manage real blocks.';
    }
    if (mode === 'down') {
      return 'The NULL backend is unreachable right now, so content blocks cannot be loaded. This does not mean there are none.';
    }
    if (mode === 'signedout') {
      return 'Live backend available. Sign in to connect and manage content blocks. This demo view stores none.';
    }
    return 'Loading content blocks…';
  }

  function blockById(id) {
    for (var i = 0; i < blocks.length; i++) {
      if (String(blocks[i].id) === String(id)) return blocks[i];
    }
    return null;
  }

  function itemHtml(block) {
    var id = T.esc(block.id);
    if (editingId === String(block.id)) {
      return '<div class="kbb-item"><div class="kbb-form">' +
        '<label>Block name<input id="kbbEditName" type="text" maxlength="255" value="' + T.esc(block.name) + '"></label>' +
        '<label>Block content<textarea id="kbbEditContent" rows="5" maxlength="10000">' + T.esc(block.content) + '</textarea></label>' +
        '<div class="kbb-actions">' +
        '<button type="button" class="kbb-btn kbb-btn-primary" id="kbbEditSave">Save block</button>' +
        '<button type="button" class="kbb-btn" id="kbbEditCancel">Cancel</button>' +
        '</div></div></div>';
    }
    var actions = '<button type="button" class="kbb-btn" data-kbb-insert="' + id + '">Insert copy</button>';
    if (canManage) {
      actions += '<button type="button" class="kbb-btn" data-kbb-edit="' + id + '">Edit</button>';
      if (confirmingDeleteId === String(block.id)) {
        actions += '<span class="kbb-confirm">Delete this block? Articles that copied it keep their text.</span>' +
          '<button type="button" class="kbb-btn" data-kbb-delete-confirm="' + id + '">Confirm delete</button>' +
          '<button type="button" class="kbb-btn" data-kbb-delete-cancel="' + id + '">Cancel</button>';
      } else {
        actions += '<button type="button" class="kbb-btn" data-kbb-delete="' + id + '">Delete</button>';
      }
    }
    /* Keep the item open while its delete confirmation is showing;
       a re-render must not hide the confirm control. */
    var open = confirmingDeleteId === String(block.id) ? ' open' : '';
    return '<details class="kbb-item"' + open + '><summary>' + T.esc(block.name) + '</summary>' +
      '<pre class="kbb-content">' + T.esc(block.content) + '</pre>' +
      '<div class="kbb-actions">' + actions + '</div></details>';
  }

  function render() {
    var host = $('kbBlocksBody');
    if (!host) return;
    if (mode !== 'api') {
      host.innerHTML = '<p class="kbb-state">' + T.esc(nonApiText()) + '</p>';
      return;
    }
    var html = '<p class="kbb-note">Inserting a block copies its text into the article. ' +
      'Later edits to a block do not rewrite published articles or any article that copied it: ' +
      'to change an article, edit the article itself. Blocks have no approval step.</p>';
    if (!blocks.length) {
      html += '<p class="kbb-state">No content blocks in this organization yet.</p>';
    } else {
      html += '<div class="kbb-list">' + blocks.map(itemHtml).join('') + '</div>';
      if (total > blocks.length) {
        html += '<p class="kbb-state">Showing the first ' + blocks.length + ' of ' + T.esc(total) + ' blocks.</p>';
      }
    }
    if (canCreate) {
      html += '<div class="kbb-form">' +
        '<label>New block name<input id="kbbName" type="text" maxlength="255" placeholder="For example: MFA reset note"></label>' +
        '<label>New block content<textarea id="kbbContent" rows="4" maxlength="10000" placeholder="Text copied into articles when this block is inserted"></textarea></label>' +
        '<div class="kbb-actions"><button type="button" class="kbb-btn kbb-btn-primary" id="kbbAdd">Add block</button></div>' +
        '</div>';
    } else {
      html += '<p class="kbb-state">Your role can read and insert blocks but not create them. Creating needs knowledge create access' +
        (canManage ? '.' : ', and editing or deleting needs knowledge manage access.') + '</p>';
    }
    if (statusText) {
      html += '<p class="kbb-status" id="kbbStatus" role="status">' + T.esc(statusText) + '</p>';
    }
    host.innerHTML = html;
    wire();
  }

  function setStatus(text) {
    statusText = text;
    /* Re-rendering must not wipe a half-typed create form. */
    var nameEl = $('kbbName');
    var contentEl = $('kbbContent');
    var keepName = nameEl ? nameEl.value : null;
    var keepContent = contentEl ? contentEl.value : null;
    render();
    if (keepName !== null && $('kbbName')) $('kbbName').value = keepName;
    if (keepContent !== null && $('kbbContent')) $('kbbContent').value = keepContent;
  }

  function fail(prefix, err) {
    var status = err && err.status ? Number(err.status) : null;
    setStatus(prefix + (status === 403
      ? ' You do not have permission for that. Server said: '
      : ' Server said: ') + T.errMessage(err));
  }

  function load() {
    var host = $('kbBlocksBody');
    if (!host) return;
    if (mode !== 'api') { render(); return; }
    host.innerHTML = '<p class="kbb-state">Loading content blocks…</p>';
    T.req('/api/v1/knowledge/blocks?limit=200&include_total=true')
      .then(function (data) {
        blocks = (data && data.items) || [];
        total = (data && data.total) || blocks.length;
        render();
      })
      .catch(function (err) {
        var status = err && err.status ? Number(err.status) : null;
        var msg = status === 403
          ? 'You do not have permission to view content blocks. Viewing needs knowledge:read. Server said: ' + T.errMessage(err)
          : 'Could not load content blocks. Server said: ' + T.errMessage(err) +
            ' This does not mean there are none.';
        host.innerHTML = '<p class="kbb-state" role="alert">' + T.esc(msg) +
          ' <button type="button" class="kbb-btn" id="kbbRetry">Retry</button></p>';
        var btn = $('kbbRetry');
        if (btn) btn.addEventListener('click', load);
      });
  }

  function insertIntoEditor(block, editor) {
    var start = typeof editor.selectionStart === 'number' ? editor.selectionStart : editor.value.length;
    var end = typeof editor.selectionEnd === 'number' ? editor.selectionEnd : start;
    var before = editor.value.slice(0, start);
    var after = editor.value.slice(end);
    var prefix = before && !/\n\n$/.test(before) ? '\n\n' : '';
    var suffix = after && !/^\n\n/.test(after) ? '\n\n' : '';
    editor.value = before + prefix + block.content + suffix + after;
    editor.focus();
    var pos = (before + prefix + block.content).length;
    try { editor.setSelectionRange(pos, pos); } catch (e) { /* selection is a nicety */ }
  }

  function insertCopy(block) {
    var editor = $('kbNewBody');
    if (editor) {
      insertIntoEditor(block, editor);
      setStatus('Inserted a copy of "' + block.name + '" into the article editor. ' +
        'Editing the block later will not change this article.');
      return;
    }
    function copied() {
      setStatus('Copied "' + block.name + '" to the clipboard. Paste it into an article body. ' +
        'Editing the block later will not change any article that copied it.');
    }
    function copyFailed() {
      setStatus('Could not copy "' + block.name + '" automatically. Open the block above and copy its text manually.');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(block.content).then(copied, copyFailed);
    } else {
      var ta = document.createElement('textarea');
      ta.value = block.content;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (ok) copied(); else copyFailed();
    }
  }

  function wire() {
    var add = $('kbbAdd');
    if (add) {
      add.addEventListener('click', function () {
        var name = $('kbbName').value.trim();
        var content = $('kbbContent').value;
        if (!name) { setStatus('Give the block a name first.'); return; }
        if (!content.trim()) { setStatus('Give the block some content first.'); return; }
        add.disabled = true;
        T.req('/api/v1/knowledge/blocks', { method: 'POST', body: { name: name, content: content } })
          .then(function () {
            statusText = 'Block "' + name + '" created.';
            load();
          })
          .catch(function (err) { add.disabled = false; fail('Could not create the block.', err); });
      });
    }
    var save = $('kbbEditSave');
    if (save) {
      save.addEventListener('click', function () {
        var name = $('kbbEditName').value.trim();
        var content = $('kbbEditContent').value;
        if (!name) { setStatus('Give the block a name first.'); return; }
        if (!content.trim()) { setStatus('Give the block some content first.'); return; }
        save.disabled = true;
        T.req('/api/v1/knowledge/blocks/' + encodeURIComponent(editingId), {
          method: 'PATCH', body: { name: name, content: content }
        }).then(function () {
          editingId = null;
          statusText = 'Block "' + name + '" saved. Articles that copied it earlier keep their text.';
          load();
        }).catch(function (err) { save.disabled = false; fail('Could not save the block.', err); });
      });
      $('kbbEditCancel').addEventListener('click', function () {
        editingId = null;
        render();
      });
    }
    var host = $('kbBlocksBody');
    host.querySelectorAll('[data-kbb-insert]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var block = blockById(btn.getAttribute('data-kbb-insert'));
        if (block) insertCopy(block);
      });
    });
    host.querySelectorAll('[data-kbb-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        editingId = btn.getAttribute('data-kbb-edit');
        confirmingDeleteId = null;
        render();
      });
    });
    host.querySelectorAll('[data-kbb-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        confirmingDeleteId = btn.getAttribute('data-kbb-delete');
        render();
      });
    });
    host.querySelectorAll('[data-kbb-delete-cancel]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        confirmingDeleteId = null;
        render();
      });
    });
    host.querySelectorAll('[data-kbb-delete-confirm]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-kbb-delete-confirm');
        var block = blockById(id);
        btn.disabled = true;
        T.req('/api/v1/knowledge/blocks/' + encodeURIComponent(id), { method: 'DELETE' })
          .then(function () {
            confirmingDeleteId = null;
            statusText = 'Block "' + (block ? block.name : '') + '" deleted. Articles that copied it keep their text.';
            load();
          })
          .catch(function (err) { btn.disabled = false; fail('Could not delete the block.', err); });
      });
    });
  }

  /* The create-article editor is a modal dialog, so the panel
     behind it cannot be clicked while it is open. When the
     editor appears, add a block picker inside the dialog so
     insert-by-copy works where authors actually write. */
  function editorPickerOptions(select) {
    /* The MutationObserver below fires on our own DOM writes, so
       rewriting identical options would loop forever and freeze
       the page. Only write when the option set actually changed. */
    var signature = blocks.map(function (b) { return b.id + ':' + b.name; }).join('|');
    if (select.getAttribute('data-kbb-signature') === signature) return;
    select.setAttribute('data-kbb-signature', signature);
    var keep = select.value;
    select.innerHTML = blocks.length
      ? blocks.map(function (b) {
          return '<option value="' + T.esc(b.id) + '">' + T.esc(b.name) + '</option>';
        }).join('')
      : '<option value="">No content blocks yet</option>';
    if (keep) select.value = keep;
  }

  function watchEditor() {
    if (!window.MutationObserver) return;
    var observer = new MutationObserver(function () {
      var editor = $('kbNewBody');
      if (!editor || mode !== 'api') return;
      var existing = $('kbbEditorPicker');
      if (existing) { editorPickerOptions(existing); return; }
      var wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px';
      wrap.innerHTML =
        '<label style="font-size:12.5px;font-weight:700">Insert a content block copy ' +
        '<select id="kbbEditorPicker" aria-label="Content block to insert" ' +
        'style="margin-left:6px;padding:8px 10px;border:1px solid var(--line);border-radius:6px;background:var(--card);color:var(--ink);font:inherit"></select></label>' +
        '<button type="button" id="kbbEditorInsert" class="kbb-btn">Insert copy</button>' +
        '<span id="kbbEditorStatus" role="status" style="font-size:12.5px;font-weight:600"></span>';
      var label = editor.parentNode;
      if (label && label.parentNode) {
        label.parentNode.insertBefore(wrap, label.nextSibling);
      }
      editorPickerOptions($('kbbEditorPicker'));
      $('kbbEditorInsert').addEventListener('click', function () {
        var block = blockById($('kbbEditorPicker').value);
        var note = $('kbbEditorStatus');
        if (!block) {
          if (note) note.textContent = 'No block selected. Create one in Reusable Content Blocks first.';
          return;
        }
        insertIntoEditor(block, editor);
        if (note) {
          note.textContent = 'Inserted a copy of "' + block.name + '". Editing the block later will not change this article.';
        }
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  injectStyles();
  watchEditor();
  T.whenReady(function (state) {
    mode = state || 'demo';
    if (mode !== 'api') { render(); return; }
    /* Permission hints only decide which controls render; the
       server gates every call either way. */
    T.me().then(function () {
      canCreate = T.hasPerm('knowledge:create');
      canManage = T.hasPerm('knowledge:manage');
      load();
    }, load);
  });

  window.NULLKnowledgeBlocks = { refresh: load };
})();
