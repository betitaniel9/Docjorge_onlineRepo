/* Documents page: one explorer for folders and files.
   Left: folder tree. Right: the open folder, drawn as folders and paper documents.
   Clicking a file (or Share / Details in its ⋯ menu) opens a pop-up with its
   details, sharing with people and share links.
   Drag files from the computer to upload; drag a file onto a folder to move it. */
Store.page(function () {
  'use strict';
  const me = App.requireLogin();
  const esc = App.esc;
  const ALLOWED = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'csv', 'txt', 'rtf', 'odt', 'ods', 'odp', 'zip', 'jpg', 'jpeg', 'png'];
  const MAX_BYTES = 40 * 1024 * 1024;

  let saved = [];
  try { saved = JSON.parse(localStorage.getItem('dj-folders-open') || '[]'); } catch (e) { saved = []; }
  const state = {
    folderId: Number(App.param('folder')) || null,   // null = files not in any folder (only shown if there are some)
    fileId: Number(App.param('file')) || null,       // the file shown in the pop-up
    view: App.param('view') || localStorage.getItem('dj-docs-view') || 'grid',
    query: '',
    open: new Set(saved),                            // expanded folders in the tree
    linkEdit: undefined                              // undefined = pop-up main view; null = new link form; link = edit form
  };
  if (state.view !== 'list') { state.view = 'grid'; }

  App.renderShell('documents', {
    searchPlaceholder: me.role === 'admin' ? 'Search files and folders' : 'Search shared files',
    onSearch: me.role === 'admin' ? function (q) { state.query = q.toLowerCase(); render(); } : null
  });

  if (me.role !== 'admin') { renderUserView(); return; }
  App.$('#adminView').classList.remove('d-none');

  // ------------------------------------------------------------
  //  Helpers
  // ------------------------------------------------------------
  function permsFor(docId) { return Store.where('permissions', function (p) { return p.docId === docId; }); }
  function user(id) { return Store.find('users', id); }
  function children(parentId) {
    return Store.where('folders', function (f) { return (f.parentId || null) === parentId; })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  function filesIn(folderId) { return Store.where('documents', function (d) { return (d.folderId || null) === folderId; }); }
  function docsIn(ids) { return Store.where('documents', function (d) { return ids.indexOf(d.folderId) !== -1; }); }
  function sizeOf(docs) { return docs.reduce(function (s, d) { return s + (d.size || 0); }, 0); }
  function byDate(a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function pathText(folderId) { return Store.folderPath(folderId).map(function (f) { return f.name; }).join(' / ') || 'Not in a folder'; }
  /** 'own' | 'inherited' | null */
  function privacy(f) {
    if (f.private) { return 'own'; }
    return Store.folderPath(f.id).some(function (p) { return p.private; }) ? 'inherited' : null;
  }
  function saveOpen() { localStorage.setItem('dj-folders-open', JSON.stringify(Array.from(state.open))); }
  /** Expands the folder and its parents in the tree, so it and its subfolders show. */
  function openAncestors(id) {
    Store.folderPath(id).forEach(function (p) { state.open.add(p.id); });
    saveOpen();
  }
  function isImage(doc) { return ['jpg', 'jpeg', 'png'].indexOf(String(doc.ext).toLowerCase()) !== -1; }

  // ----- share links -----
  function linksFor(docId) { return Store.where('links', function (l) { return l.docId === docId; }); }
  /** 'active' | 'off' | 'expired' */
  function linkStatus(l) { return !l.active ? 'off' : l.expired ? 'expired' : 'active'; }
  function activeLinks(doc) { return linkBlocked(doc) ? [] : linksFor(doc.id).filter(function (l) { return linkStatus(l) === 'active'; }); }
  /** Links never work for private files or files in a private folder. */
  function linkBlocked(doc) { return doc.private || (doc.folderId && Store.privateFolderIds().indexOf(doc.folderId) !== -1); }
  /** Types a browser can show; others need download access to be opened at all. */
  function previewable(doc) { return ['pdf', 'jpg', 'jpeg', 'png', 'txt', 'csv'].indexOf(String(doc.ext).toLowerCase()) !== -1; }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) { return navigator.clipboard.writeText(text); }
    return new Promise(function (resolve, reject) {          // older browsers / plain http on another computer
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) { resolve(); } else { reject(new Error('copy failed')); }
    });
  }
  function copyLink(l, msg) {
    const url = Store.shareUrl(l);
    copyText(url).then(function () { App.toast(msg || 'Link copied.'); })
      .catch(function () { window.prompt('Copy this link:', url); });
  }

  // ------------------------------------------------------------
  //  Drawing folders and documents
  // ------------------------------------------------------------
  /** A manila folder with a tab. Private folders are maroon with a lock. */
  function folderShape(f, small) {
    const p = privacy(f);
    const n = filesIn(f.id).length;
    return '<span class="folder-shape' + (p ? ' is-private' : '') + (small ? ' is-sm' : '') + '" aria-hidden="true">' +
      '<span class="f-tab"></span><span class="f-back"></span><span class="f-front"></span>' +
      (small ? '' : '<span class="folder-badges">' +
        (p ? '<span class="fb"><i class="bi bi-lock-fill"></i></span>' : '') +
        (n ? '<span class="fb">' + n + '</span>' : '') +
      '</span>') +
    '</span>';
  }
  /** A sheet of paper with a folded corner and a coloured type label; images show a preview. */
  function docShape(d, small) {
    const k = App.fileKind(d.ext);
    const thumb = !small && isImage(d) ? '<img class="doc-thumb" src="' + esc(Store.fileUrl(d, false)) + '" alt="" loading="lazy" draggable="false">' : '';
    return '<span class="doc-shape doc-' + k[1] + (small ? ' is-sm' : '') + '" aria-hidden="true">' +
      (thumb || '<span class="doc-lines"></span>') +
      '<span class="doc-type">' + k[0] + '</span>' +
    '</span>';
  }
  /** Small icons under a document: private, shared with people, share link. */
  function docBadges(d) {
    const out = [];
    if (d.private) { out.push('<span class="doc-badge is-private" title="Private: only you"><i class="bi bi-lock-fill"></i></span>'); }
    const people = d.private ? 0 : permsFor(d.id).length;
    if (people) { out.push('<span class="doc-badge" title="Shared with ' + plural(people, 'person') .replace('persons', 'people') + '"><i class="bi bi-people-fill"></i>' + people + '</span>'); }
    const links = activeLinks(d).length;
    if (links) { out.push('<span class="doc-badge is-link" title="' + plural(links, 'active share link') + '"><i class="bi bi-link-45deg"></i>' + (links > 1 ? links : '') + '</span>'); }
    if (d.allowDownload && !d.private) { out.push('<span class="doc-badge" title="Downloads allowed"><i class="bi bi-download"></i></span>'); }
    return out.join('');
  }
  function accessText(d) {
    if (d.private) { return '<span class="text-maroon"><i class="bi bi-lock-fill me-1"></i>Private</span>'; }
    const people = permsFor(d.id).length;
    const links = activeLinks(d).length;
    if (!people && !links) { return '<span class="text-muted">Only you</span>'; }
    return [people ? '<i class="bi bi-people-fill me-1"></i>' + plural(people, 'person').replace('persons', 'people') : '',
      links ? '<i class="bi bi-link-45deg"></i>' + plural(links, 'link') : ''].filter(Boolean).join(' · ');
  }
  function folderMeta(f) {
    const n = filesIn(f.id).length;
    const s = children(f.id).length;
    return [plural(n, 'file'), s ? plural(s, 'folder') : ''].filter(Boolean).join(' · ');
  }

  /** <option>s for every folder, indented by depth. */
  function folderOptions(selected, rootLabel) {
    const out = rootLabel ? ['<option value="">' + esc(rootLabel) + '</option>'] : [];
    (function walk(parentId, depth) {
      children(parentId).forEach(function (f) {
        out.push('<option value="' + f.id + '"' + (f.id === selected ? ' selected' : '') + '>' + '&nbsp;&nbsp;'.repeat(depth) + esc(f.name) + '</option>');
        walk(f.id, depth + 1);
      });
    })(null, 0);
    return out.join('');
  }

  // ----- ⋯ menus -----
  function dots(label, cls) {
    return '<button class="btn btn-ghost btn-sm dots-btn ' + (cls || '') + '" data-bs-toggle="dropdown" data-menu-portal aria-expanded="false" aria-label="' + label + '"><i class="bi bi-three-dots"></i></button>';
  }
  function folderMenu(f, cls) {
    return '<div class="dropdown">' + dots('Folder options', cls) +
      '<div class="dropdown-menu dropdown-menu-end">' +
        '<button class="dropdown-item" data-folder-act="open" data-id="' + f.id + '"><i class="bi bi-folder2-open me-2"></i>Open</button>' +
        '<button class="dropdown-item" data-folder-act="upload" data-id="' + f.id + '"><i class="bi bi-upload me-2"></i>Add files</button>' +
        '<button class="dropdown-item" data-folder-act="sub" data-id="' + f.id + '"><i class="bi bi-folder-plus me-2"></i>New subfolder</button>' +
        '<button class="dropdown-item" data-folder-act="rename" data-id="' + f.id + '"><i class="bi bi-pencil me-2"></i>Rename</button>' +
        '<button class="dropdown-item" data-folder-act="privacy" data-id="' + f.id + '"><i class="bi ' + (f.private ? 'bi-unlock' : 'bi-lock') + ' me-2"></i>' + (f.private ? 'Make shareable' : 'Make private') + '</button>' +
        '<div class="dropdown-divider"></div>' +
        '<button class="dropdown-item text-danger" data-folder-act="delete" data-id="' + f.id + '"><i class="bi bi-trash me-2"></i>Delete</button>' +
      '</div></div>';
  }
  function fileMenu(d, cls) {
    return '<div class="dropdown">' + dots('File options', cls) +
      '<div class="dropdown-menu dropdown-menu-end">' +
        '<button class="dropdown-item fw-600" data-file-act="share" data-id="' + d.id + '"><i class="bi bi-share me-2 text-maroon"></i>Share</button>' +
        '<button class="dropdown-item" data-file-act="details" data-id="' + d.id + '"><i class="bi bi-info-circle me-2"></i>Details</button>' +
        '<div class="dropdown-divider"></div>' +
        '<button class="dropdown-item" data-file-act="view" data-id="' + d.id + '"><i class="bi bi-eye me-2"></i>Open</button>' +
        '<button class="dropdown-item" data-file-act="download" data-id="' + d.id + '"><i class="bi bi-download me-2"></i>Download</button>' +
        '<button class="dropdown-item" data-file-act="edit" data-id="' + d.id + '"><i class="bi bi-pencil me-2"></i>Rename / move</button>' +
        '<div class="dropdown-divider"></div>' +
        '<button class="dropdown-item text-danger" data-file-act="delete" data-id="' + d.id + '"><i class="bi bi-trash me-2"></i>Delete</button>' +
      '</div></div>';
  }

  // ------------------------------------------------------------
  //  Render
  // ------------------------------------------------------------
  function render() {
    if (state.folderId && !Store.find('folders', state.folderId)) { state.folderId = null; }
    // there is no "All Files" root: each top-level folder stands on its own, so open the first one
    if (!state.folderId && !filesIn(null).length && children(null).length) {
      state.folderId = children(null)[0].id;
      openAncestors(state.folderId);
    }
    if (state.fileId && !Store.find('documents', state.fileId)) { closePopup(); }
    App.setParams({ folder: state.folderId, file: state.fileId, view: null });
    renderHeader();
    renderStats();
    renderTree();
    renderContents();
    if (state.fileId) { renderPopup(); }
  }

  function renderHeader() {
    const path = state.folderId ? Store.folderPath(state.folderId) : [];
    const crumbs = ['<span>Folders</span>'];
    path.forEach(function (f, i) {
      crumbs.push('<i class="bi bi-chevron-right"></i>' + (i === path.length - 1
        ? '<span class="current">' + esc(f.name) + '</span>'
        : '<a href="#" data-go="' + f.id + '" data-drop-folder="' + f.id + '">' + esc(f.name) + '</a>'));
    });
    App.$('#crumbs').innerHTML = crumbs.join('');
    App.$('#folderTitle').textContent = state.query ? 'Search results' : (path.length ? path[path.length - 1].name : (filesIn(null).length ? 'Not in a folder' : 'Documents'));
    document.title = App.$('#folderTitle').textContent + ' · Doc Jorge';
  }

  function renderStats() {
    const docs = Store.all('documents');
    const folders = Store.all('folders');
    let depth = 0;
    folders.forEach(function (f) { depth = Math.max(depth, Store.folderPath(f.id).length); });
    App.$('#statDocs').textContent = docs.length;
    App.$('#statSize').textContent = docs.length ? App.humanSize(sizeOf(docs)) : '';
    App.$('#statFolders').textContent = folders.length;
    App.$('#statLevels').textContent = depth ? plural(depth, 'level') : '';
    App.$('#statShared').textContent = docs.filter(function (d) { return !d.private && (permsFor(d.id).length || activeLinks(d).length); }).length;
    App.$('#statPrivate').textContent = docs.filter(function (d) { return d.private; }).length;
  }

  // ----- folder tree -----
  function renderTree() {
    let html = '';
    (function walk(parentId, depth) {
      children(parentId).forEach(function (f) {
        const subs = children(f.id).length;
        const open = state.open.has(f.id);
        const n = filesIn(f.id).length;
        html += '<div class="tree-node' + (f.id === state.folderId && !state.query ? ' active' : '') + '" data-go="' + f.id + '" data-drop-folder="' + f.id + '" style="padding-left:' + (.35 + depth * .85) + 'rem" title="' + esc(f.name) + '">' +
          (subs ? '<button class="tree-chev" data-toggle-folder="' + f.id + '" aria-expanded="' + open + '" aria-label="' + (open ? 'Collapse ' : 'Expand ') + esc(f.name) + '"><i class="bi bi-chevron-right"></i></button>' : '<span class="tree-chev-space"></span>') +
          '<i class="bi ' + (open && subs ? 'bi-folder2-open' : 'bi-folder-fill') + ' tree-ic' + (privacy(f) ? ' is-private' : '') + '"></i>' +
          '<span class="tree-name">' + esc(f.name) + (f.private ? ' <i class="bi bi-lock-fill tree-lock"></i>' : '') + '</span>' +
          '<span class="tree-count">' + (n || '') + '</span>' +
          '<span class="tree-menu">' + folderMenu(f) + '</span>' +
        '</div>';
        if (open) { walk(f.id, depth + 1); }
      });
    })(null, 0);
    const loose = filesIn(null).length;   // older files saved outside any folder
    if (loose) {
      html += '<div class="tree-node mt-1' + (state.folderId === null && !state.query ? ' active' : '') + '" data-go="" title="Files not in a folder">' +
        '<span class="tree-chev-space"></span><i class="bi bi-inbox tree-ic"></i><span class="tree-name">Not in a folder</span>' +
        '<span class="tree-count">' + loose + '</span></div>';
    }
    if (!Store.all('folders').length) {
      html += '<button class="new-tile tree-empty mt-2" data-new-folder="top"><i class="bi bi-folder-plus fs-5"></i>Create your first folder</button>';
    }
    App.$('#folderTree').innerHTML = html;
  }

  // ----- the open folder -----
  function renderContents() {
    let folders, files;
    if (state.query) {
      folders = Store.where('folders', function (f) { return f.name.toLowerCase().indexOf(state.query) !== -1; });
      files = Store.where('documents', function (d) { return d.name.toLowerCase().indexOf(state.query) !== -1; });
    } else {
      folders = state.folderId ? children(state.folderId) : [];   // top-level folders are only listed in the tree
      files = filesIn(state.folderId);
    }
    files.sort(byDate);
    const showPath = !!state.query;

    App.$('#filesTitle').textContent = state.query
      ? 'Results for "' + state.query + '"'
      : (folders.length || files.length ? [folders.length ? plural(folders.length, 'folder') : '', files.length ? plural(files.length, 'file') : ''].filter(Boolean).join(' · ') : 'Contents');
    App.$('#dragHint').classList.toggle('d-none', !!state.query || !files.length && !folders.length);
    App.$$('[data-view]').forEach(function (b) { b.classList.toggle('active', b.dataset.view === state.view); });
    App.$('#dropOverlayText').textContent = 'Drop to upload to ' + (state.folderId ? Store.find('folders', state.folderId).name : 'this folder');
    const area = App.$('#fileArea');

    if (!state.query && !state.folderId && !files.length) {
      area.innerHTML = '<div class="file-drop file-drop-lg" data-new-folder="top" role="button" tabindex="0">' +
          '<span class="empty-folder-art">' + folderShape({ id: 0, private: false }, false) + '</span>' +
          '<div class="fw-700 mb-1">No folders yet</div>' +
          '<div class="mb-3">Each folder stands on its own. Create one, then add files to it.</div>' +
          '<span class="btn btn-maroon btn-sm"><i class="bi bi-folder-plus me-1"></i>New folder</span>' +
        '</div>';
      return;
    }
    if (!folders.length && !files.length) {
      area.innerHTML = state.query
        ? '<div class="empty"><i class="bi bi-search"></i>Nothing matches your search.</div>'
        : '<div class="file-drop file-drop-lg" data-upload role="button" tabindex="0">' +
            '<span class="empty-folder-art">' + folderShape({ id: 0, private: false }, false) + '</span>' +
            '<div class="fw-700 mb-1">' + 'This folder is empty' + '</div>' +
            '<div class="mb-3">Drag files here, or click to choose them.</div>' +
            '<span class="btn btn-maroon btn-sm me-2"><i class="bi bi-upload me-1"></i>Upload files</span>' +
            '<button class="btn btn-light-card btn-sm" data-new-folder><i class="bi bi-folder-plus me-1"></i>New folder</button>' +
          '</div>';
      return;
    }

    area.innerHTML = state.view === 'grid' ? gridView(folders, files, showPath) : listView(folders, files, showPath);
  }

  function gridView(folders, files, showPath) {
    let html = '';
    if (folders.length) {
      html += '<div class="section-label">Folders</div><div class="tile-grid mb-4">' + folders.map(function (f) {
        return '<div class="tile folder-tile" tabindex="0" role="button" data-go="' + f.id + '" data-drop-folder="' + f.id + '" title="' + esc(f.name) + '">' +
          '<div class="tile-menu">' + folderMenu(f) + '</div>' +
          '<div class="tile-art">' + folderShape(f, false) + '</div>' +
          '<div class="tile-name">' + esc(f.name) + '</div>' +
          '<div class="tile-meta">' + esc(showPath && f.parentId ? 'In ' + pathText(f.parentId) : folderMeta(f)) + '</div>' +
        '</div>';
      }).join('') + '</div>';
    }
    if (files.length) {
      html += '<div class="section-label">Files</div><div class="tile-grid">' + files.map(function (d) {
        return '<div class="tile doc-tile" tabindex="0" role="button" data-open-doc="' + d.id + '" draggable="true" data-drag-doc="' + d.id + '" title="' + esc(d.name) + '">' +
          '<div class="tile-menu">' + fileMenu(d) + '</div>' +
          '<div class="tile-art">' + docShape(d, false) + '</div>' +
          '<div class="tile-name">' + esc(d.name) + '</div>' +
          '<div class="tile-meta">' + (showPath ? esc('In ' + pathText(d.folderId)) : App.humanSize(d.size) + ' · ' + esc(App.shortDate(d.updatedAt))) + '</div>' +
          '<div class="tile-badges">' + docBadges(d) + '</div>' +
        '</div>';
      }).join('') + '</div>';
    }
    return html;
  }

  function listView(folders, files, showPath) {
    return '<div class="table-responsive explorer-table"><table class="table files-table align-middle"><thead><tr>' +
      '<th>Name</th><th class="d-none d-md-table-cell">Sharing</th><th class="d-none d-sm-table-cell">Updated</th><th class="d-none d-sm-table-cell">Size</th><th></th></tr></thead><tbody>' +
      folders.map(function (f) {
        return '<tr class="folder-row" data-go="' + f.id + '" data-drop-folder="' + f.id + '">' +
          '<td><div class="d-flex align-items-center gap-3">' + folderShape(f, true) +
            '<div class="lh-sm min-w-0"><div class="file-name text-truncate">' + esc(f.name) + '</div>' +
            '<div class="small-xs text-muted">' + esc(showPath && f.parentId ? 'In ' + pathText(f.parentId) : folderMeta(f)) + '</div></div></div></td>' +
          '<td class="d-none d-md-table-cell small">' + (privacy(f) ? '<span class="text-maroon"><i class="bi bi-lock-fill me-1"></i>Private folder</span>' : '<span class="text-muted">Folder</span>') + '</td>' +
          '<td class="d-none d-sm-table-cell small text-muted">—</td>' +
          '<td class="d-none d-sm-table-cell small text-muted">' + App.humanSize(sizeOf(docsIn(Store.folderSubtree(f.id)))) + '</td>' +
          '<td class="text-end">' + folderMenu(f) + '</td></tr>';
      }).join('') +
      files.map(function (d) {
        const where = showPath ? '<div class="small-xs text-muted text-truncate">In ' + esc(pathText(d.folderId)) + '</div>' : '';
        return '<tr data-open-doc="' + d.id + '" draggable="true" data-drag-doc="' + d.id + '">' +
          '<td><div class="d-flex align-items-center gap-3">' + docShape(d, true) +
            '<div class="lh-sm min-w-0"><div class="file-name text-truncate">' + esc(d.name) + '</div>' + where + '</div></div></td>' +
          '<td class="d-none d-md-table-cell small">' + accessText(d) + '</td>' +
          '<td class="d-none d-sm-table-cell small text-muted">' + App.shortDate(d.updatedAt) + '</td>' +
          '<td class="d-none d-sm-table-cell small text-muted">' + App.humanSize(d.size) + '</td>' +
          '<td class="text-end"><button class="btn btn-ghost btn-sm share-quick" data-file-act="share" data-id="' + d.id + '" title="Share"><i class="bi bi-share"></i></button>' + fileMenu(d) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  // ------------------------------------------------------------
  //  File pop-up
  // ------------------------------------------------------------
  const popupEl = App.$('#docModal');
  let afterClose = null;   // something to open once the pop-up has closed (another window)

  function openPopup(docId, focus) {
    state.fileId = docId;
    state.linkEdit = undefined;
    App.setParams({ folder: state.folderId, file: docId });
    renderPopup();
    const m = App.modal('docModal');
    if (focus === 'share') {
      popupEl.addEventListener('shown.bs.modal', function once() {
        popupEl.removeEventListener('shown.bs.modal', once);
        const s = App.$('#shareSection');
        if (s) { s.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
        const sel = App.$('#addUserSelect');
        if (sel && !sel.disabled) { sel.focus(); }
      });
    }
    m.show();
  }
  let popupReady = false;   // true once the opening animation has finished
  popupEl.addEventListener('shown.bs.modal', function () { popupReady = true; });
  popupEl.addEventListener('hide.bs.modal', function () { popupReady = false; });

  function closePopup(then) {
    afterClose = then || null;
    if (!popupEl.classList.contains('show')) { popupClosed(); return; }
    if (popupReady) { App.modal('docModal').hide(); return; }
    // still opening: Bootstrap ignores hide() mid-animation, so close once it has opened
    popupEl.addEventListener('shown.bs.modal', function once() {
      popupEl.removeEventListener('shown.bs.modal', once);
      App.modal('docModal').hide();
    });
  }
  function popupClosed() {
    state.fileId = null;
    state.linkEdit = undefined;
    App.setParams({ folder: state.folderId, file: null });
    const next = afterClose;
    afterClose = null;
    if (next) { next(); }
  }
  popupEl.addEventListener('hidden.bs.modal', popupClosed);

  function renderPopup() {
    const doc = Store.find('documents', state.fileId);
    if (!doc) { return; }
    const k = App.fileKind(doc.ext);
    App.$('#docModalHead').innerHTML =
      '<div class="d-flex align-items-center gap-3 min-w-0 flex-grow-1">' + docShape(doc, true) +
        '<div class="min-w-0"><h5 class="modal-title text-break lh-sm" id="docModalTitle">' + esc(doc.name) + '</h5>' +
        '<div class="small-xs text-muted mt-1">' + k[0] + ' · ' + App.humanSize(doc.size) + ' · updated ' + esc(App.shortDate(doc.updatedAt)) + ' · in ' + esc(pathText(doc.folderId)) + '</div></div>' +
      '</div>' +
      '<button type="button" class="btn-close ms-2" data-bs-dismiss="modal" aria-label="Close"></button>';

    const body = App.$('#docModalBody');
    const scroll = body.scrollTop;
    body.innerHTML = state.linkEdit === undefined ? popupMain(doc) : popupLinkForm(doc, state.linkEdit);
    body.scrollTop = scroll;
    if (state.linkEdit !== undefined) { linkAccessNote(); }
  }

  function popupMain(doc) {
    const perms = permsFor(doc.id);
    const taken = perms.map(function (p) { return p.userId; });
    const candidates = Store.where('users', function (u) { return u.role !== 'admin' && u.active && taken.indexOf(u.id) === -1; });
    const people = perms.map(function (p) {
      const u = user(p.userId);
      if (!u) { return ''; }
      return '<div class="perm-row">' + App.avatar(u) +
        '<div class="min-w-0 flex-grow-1 lh-sm"><div class="small fw-600 text-truncate">' + esc(u.name) + '</div><div class="small-xs text-muted text-truncate">' + esc(u.email) + '</div></div>' +
        '<select class="form-select form-select-sm w-auto" data-level-select="' + p.id + '" aria-label="Access for ' + esc(u.name) + '">' +
          '<option value="view"' + (p.level === 'view' ? ' selected' : '') + '>Can view</option>' +
          '<option value="download"' + (p.level === 'download' ? ' selected' : '') + '>Can download</option>' +
        '</select>' +
        '<button class="btn btn-ghost btn-sm" data-remove-perm="' + p.id + '" title="Remove ' + esc(u.name) + '"><i class="bi bi-x-lg"></i></button></div>';
    }).join('');

    return '' +
      '<div class="pop-actions">' +
        '<button class="btn btn-light-card btn-sm" data-file-act="view" data-id="' + doc.id + '"><i class="bi bi-eye me-1"></i>Open</button>' +
        '<button class="btn btn-light-card btn-sm" data-file-act="download" data-id="' + doc.id + '"><i class="bi bi-download me-1"></i>Download</button>' +
        '<button class="btn btn-light-card btn-sm" data-file-act="edit" data-id="' + doc.id + '"><i class="bi bi-pencil me-1"></i>Rename / move</button>' +
        '<button class="btn btn-ghost btn-sm text-danger ms-auto" data-file-act="delete" data-id="' + doc.id + '"><i class="bi bi-trash me-1"></i>Delete</button>' +
      '</div>' +

      '<div class="pop-section">' +
        '<div class="pop-title">Access</div>' +
        '<label class="pop-switch"><span><span class="fw-600 d-block">Allow download</span><span class="small-xs text-muted">People and links set to "Can download" can save it.</span></span>' +
          '<span class="form-check form-switch m-0 p-0"><input class="form-check-input" type="checkbox" role="switch" data-toggle="allowDownload"' + (doc.allowDownload ? ' checked' : '') + '></span></label>' +
        '<label class="pop-switch"><span><span class="fw-600 d-block">Private</span><span class="small-xs text-muted">Only you can see it. Sharing and links pause while this is on.</span></span>' +
          '<span class="form-check form-switch m-0 p-0"><input class="form-check-input" type="checkbox" role="switch" data-toggle="private"' + (doc.private ? ' checked' : '') + '></span></label>' +
      '</div>' +

      '<div class="pop-section" id="shareSection">' +
        '<div class="pop-title"><i class="bi bi-people-fill me-2 text-maroon"></i>Share with people</div>' +
        (doc.private ? '<div class="pop-warn"><i class="bi bi-lock-fill me-1"></i>This file is private, so the people below can\'t see it until you turn Private off.</div>' : '') +
        (candidates.length
          ? '<form class="add-user" id="addUserForm">' +
              '<select class="form-select form-select-sm" name="userId" id="addUserSelect" aria-label="Person">' +
                '<option value="">Choose a person…</option>' + candidates.map(function (u) { return '<option value="' + u.id + '">' + esc(u.name) + ' (' + esc(u.email) + ')</option>'; }).join('') +
              '</select>' +
              '<select class="form-select form-select-sm w-auto" name="level" aria-label="Access"><option value="view">Can view</option><option value="download">Can download</option></select>' +
              '<button class="btn btn-maroon btn-sm">Share</button>' +
            '</form>'
          : '<div class="small text-muted">' + (Store.where('users', function (u) { return u.role !== 'admin'; }).length
              ? '<i class="bi bi-check2-circle me-1"></i>Everyone with an account already has access.'
              : 'No user accounts yet. Add people under <a href="users.html">Users and Access</a>, or use a share link below.') + '</div>') +
        '<div class="mt-2">' + (people || '<div class="small text-muted py-1">Not shared with anyone yet.</div>') + '</div>' +
        (perms.length > 1 ? '<button class="btn btn-link btn-sm p-0 text-maroon" id="revokeAll">Remove everyone</button>' : '') +
      '</div>' +

      '<div class="pop-section">' +
        '<div class="pop-title"><i class="bi bi-link-45deg me-2 text-maroon"></i>Share by link<span class="small-xs text-muted fw-normal ms-2">No account needed</span>' +
          '<button class="btn btn-light-card btn-sm ms-auto" data-new-link><i class="bi bi-plus-lg me-1"></i>Create link</button></div>' +
        (linkBlocked(doc) ? '<div class="pop-warn"><i class="bi bi-lock-fill me-1"></i>Links don\'t work while this file' + (doc.private ? ' is private.' : ' is in a private folder.') + '</div>' : '') +
        linkRows(doc) +
      '</div>';
  }

  function linkRows(doc) {
    const links = linksFor(doc.id);
    if (!links.length) { return '<div class="small text-muted py-1">No links yet. A link lets anyone you send it to open this file.</div>'; }
    return links.map(function (l) {
      const st = linkStatus(l);
      const dl = l.allowDownload && doc.allowDownload;
      const meta = [
        st === 'active' ? (dl ? 'Can download' : 'View only') : (st === 'off' ? 'Turned off' : 'Expired'),
        l.expires && st !== 'expired' ? 'until ' + App.shortDate(l.expires) : '',
        l.views ? l.views + (l.views === 1 ? ' open' : ' opens') : 'Not opened yet'
      ].filter(Boolean).join(' · ');
      return '<div class="link-row' + (st !== 'active' ? ' is-off' : '') + '">' +
        '<span class="ichip ichip-sm ' + (st === 'active' ? 'bg-gold-soft' : 'bg-subtle text-muted') + '"><i class="bi ' + (st === 'expired' ? 'bi-clock-history' : 'bi-link-45deg') + '"></i></span>' +
        '<div class="min-w-0 flex-grow-1 lh-sm">' +
          '<div class="small fw-600 text-truncate">' + esc(l.label || 'Share link') + (l.hasPassword ? ' <i class="bi bi-key text-muted" title="Password protected"></i>' : '') + '</div>' +
          '<div class="small-xs text-muted text-truncate" title="' + (l.lastViewed ? 'Last opened ' + esc(App.dateTime(l.lastViewed)) : '') + '">' + esc(meta) + '</div>' +
        '</div>' +
        (st === 'active' ? '<button class="btn btn-light-card btn-sm" data-link-act="copy" data-id="' + l.id + '"><i class="bi bi-clipboard me-1"></i>Copy</button>' : '') +
        '<div class="dropdown">' + dots('Link options') +
          '<div class="dropdown-menu dropdown-menu-end">' +
            '<button class="dropdown-item" data-link-act="copy" data-id="' + l.id + '"><i class="bi bi-clipboard me-2"></i>Copy link</button>' +
            '<a class="dropdown-item" href="' + esc(Store.shareUrl(l)) + '" target="_blank" rel="noopener"><i class="bi bi-box-arrow-up-right me-2"></i>Open as visitor</a>' +
            '<button class="dropdown-item" data-link-act="edit" data-id="' + l.id + '"><i class="bi bi-pencil me-2"></i>Edit</button>' +
            '<button class="dropdown-item" data-link-act="toggle" data-id="' + l.id + '"><i class="bi ' + (l.active ? 'bi-pause-circle' : 'bi-play-circle') + ' me-2"></i>' + (l.active ? 'Turn off' : 'Turn on') + '</button>' +
            '<div class="dropdown-divider"></div>' +
            '<button class="dropdown-item text-danger" data-link-act="delete" data-id="' + l.id + '"><i class="bi bi-trash me-2"></i>Delete link</button>' +
          '</div></div>' +
      '</div>';
    }).join('');
  }

  /** The create / edit link form, shown inside the pop-up (no second window). */
  function popupLinkForm(doc, l) {
    const access = l ? (l.allowDownload ? 'download' : 'view') : (doc.allowDownload || !previewable(doc) ? 'download' : 'view');
    return '<form id="linkForm" autocomplete="off">' +
      '<button type="button" class="btn btn-link btn-sm p-0 mb-3 text-muted text-decoration-none" data-link-back><i class="bi bi-arrow-left me-1"></i>Back to sharing</button>' +
      '<h6 class="fw-700 mb-1">' + (l ? 'Edit share link' : 'Create a share link') + '</h6>' +
      '<p class="small text-muted mb-3">Anyone who has the link can open this file. They don\'t need an account.</p>' +
      '<label class="form-label" for="lLabel">Label <span class="text-muted fw-normal">(optional)</span></label>' +
      '<input class="form-control mb-1" name="label" id="lLabel" maxlength="120" placeholder="e.g. Sent to the review panel" value="' + esc(l ? l.label : '') + '">' +
      '<div class="small-xs text-muted mb-3">Only you see this. It helps you tell links apart.</div>' +
      '<label class="form-label">Access</label>' +
      '<div class="d-flex gap-3 mb-1">' +
        '<div class="form-check"><input class="form-check-input" type="radio" name="access" value="view" id="lView"' + (access === 'view' ? ' checked' : '') + '><label class="form-check-label" for="lView">View only</label></div>' +
        '<div class="form-check"><input class="form-check-input" type="radio" name="access" value="download" id="lDl"' + (access === 'download' ? ' checked' : '') + '><label class="form-check-label" for="lDl">Can download</label></div>' +
      '</div>' +
      '<div class="small-xs mb-3" id="linkAccessNote"></div>' +
      '<div class="row g-3">' +
        '<div class="col-sm-6"><label class="form-label" for="lExpires">Expires <span class="text-muted fw-normal">(optional)</span></label>' +
          '<input class="form-control" type="date" name="expires" id="lExpires" min="' + App.ymd(new Date()) + '" value="' + esc(l ? l.expires : '') + '">' +
          '<div class="small-xs text-muted mt-1">Works until the end of that day.</div></div>' +
        '<div class="col-sm-6"><label class="form-label" for="lPassword">Password <span class="text-muted fw-normal">(optional)</span></label>' +
          '<input class="form-control" type="text" name="password" id="lPassword" maxlength="100" autocomplete="new-password" spellcheck="false" placeholder="' + (l && l.hasPassword ? 'Leave blank to keep it' : 'No password') + '">' +
          '<div class="small-xs text-muted mt-1">' + (l && l.hasPassword ? 'Type a new one to change it.' : 'Send it to them separately.') + '</div></div>' +
      '</div>' +
      (l && l.hasPassword ? '<div class="form-check mt-3"><input class="form-check-input" type="checkbox" name="removePassword" id="lRemovePw"><label class="form-check-label" for="lRemovePw">Remove the password</label></div>' : '') +
      '<div class="d-flex justify-content-end gap-2 mt-4">' +
        '<button type="button" class="btn btn-ghost" data-link-back>Cancel</button>' +
        '<button class="btn btn-maroon" id="linkSave">' + (l ? 'Save' : 'Create &amp; copy link') + '</button>' +
      '</div>' +
    '</form>';
  }

  function linkAccessNote() {
    const form = App.$('#linkForm');
    const doc = Store.find('documents', state.fileId);
    const note = App.$('#linkAccessNote');
    if (!form || !doc || !note) { return; }
    const wantsDl = form.access.value === 'download';
    if (wantsDl && !doc.allowDownload) {
      note.innerHTML = '<span class="text-maroon"><i class="bi bi-exclamation-circle me-1"></i>Downloads are off for this file, so the link stays view-only until you turn on <b>Allow download</b>.</span>';
    } else if (!wantsDl && !previewable(doc)) {
      note.innerHTML = '<span class="text-maroon"><i class="bi bi-exclamation-circle me-1"></i>Browsers can\'t show ' + esc(String(doc.ext).toUpperCase()) + ' files, so a view-only link can\'t open it. Choose <b>Can download</b>.</span>';
    } else {
      note.innerHTML = '<span class="text-muted">' + (wantsDl ? 'They can open and save the file.' : 'They can open the file in the browser but not download it.') + '</span>';
    }
  }

  // ------------------------------------------------------------
  //  Navigation
  // ------------------------------------------------------------
  function go(folderId) {
    state.folderId = folderId;
    if (folderId) { openAncestors(folderId); }
    clearSearch();
    render();
  }
  function clearSearch() {
    state.query = '';
    const s = App.$('[data-search]');
    if (s) { s.value = ''; }
  }

  // ------------------------------------------------------------
  //  Actions
  // ------------------------------------------------------------
  // The server checks access again and logs "Opened" / "Downloaded".
  function openDoc(doc, download) {
    const a = document.createElement('a');
    a.href = Store.fileUrl(doc, download);
    if (download) { a.download = doc.name; } else { a.target = '_blank'; a.rel = 'noopener'; }
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /** Runs a change with the top progress bar, then redraws. */
  function change(promise) {
    App.progressStart();
    return promise.then(function (r) { render(); return r; }).finally(App.progressDone);
  }

  function deleteDoc(doc) {
    if (!confirm('Delete "' + doc.name + '"? This cannot be undone.')) { return; }
    if (state.fileId === doc.id) { closePopup(); }
    change(Store.remove('documents', doc.id, ['Deleted file', doc.name])).then(function () { App.toast('File deleted.'); });
  }

  function deleteFolder(f) {
    const ids = Store.folderSubtree(f.id);
    const docs = docsIn(ids);
    const msg = 'Delete folder "' + f.name + '"' + (ids.length > 1 ? ', its ' + (ids.length - 1) + ' subfolder(s)' : '') +
      (docs.length ? ' and ' + docs.length + ' file(s)' : '') + '? This cannot be undone.';
    if (!confirm(msg)) { return; }
    App.progressStart();
    Store.remove('folders', f.id, ['Deleted folder', f.name]).then(function () {
      if (ids.indexOf(state.folderId) !== -1) { state.folderId = f.parentId || null; }
      ids.forEach(function (id) { state.open.delete(id); });
      saveOpen();
      App.toast('Folder deleted.');
      render();
    }).finally(App.progressDone);
  }

  function setFolderPrivate(f, on) {
    return change(Store.update('folders', f.id, { name: f.name, private: on }, [on ? 'Made folder private' : 'Made folder shareable', f.name]))
      .then(function () { App.toast(on ? 'Folder is now private.' : 'Folder is now shareable.'); });
  }

  function moveDoc(doc, folderId) {
    if ((doc.folderId || null) === folderId) { return; }
    if (!folderId) { return; }
    const to = Store.find('folders', folderId).name;
    change(Store.update('documents', doc.id, { folderId: folderId }, ['Moved file', doc.name + ' → ' + to]))
      .then(function () { App.toast('Moved "' + doc.name + '" to ' + to + '.'); });
  }

  function openFileModal(doc) {
    const form = App.$('#fileForm');
    form.id.value = doc.id;
    form.name.value = doc.name;
    App.$('#fileFolder').innerHTML = folderOptions(doc.folderId, doc.folderId ? null : 'Not in a folder');
    App.modal('fileModal').show();
  }

  // ------------------------------------------------------------
  //  Clicks
  // ------------------------------------------------------------
  document.addEventListener('click', function (e) {
    const t = e.target;
    let el;

    if ((el = t.closest('[data-toggle-folder]'))) {
      e.stopPropagation();
      const id = Number(el.dataset.toggleFolder);
      if (state.open.has(id)) { state.open.delete(id); } else { state.open.add(id); }
      saveOpen();
      renderTree();
      return;
    }
    if ((el = t.closest('[data-new-folder]'))) { e.preventDefault(); openFolderModal(null, el.dataset.newFolder === 'top' ? null : state.folderId); return; }
    if ((el = t.closest('[data-folder-act]'))) {
      const f = Store.find('folders', el.dataset.id);
      if (!f) { return; }
      const act = el.dataset.folderAct;
      if (act === 'open') { go(f.id); }
      if (act === 'upload') { openUpload(f.id, null); }
      if (act === 'sub') { openFolderModal(null, f.id); }
      if (act === 'rename') { openFolderModal(f); }
      if (act === 'privacy') { setFolderPrivate(f, !f.private); }
      if (act === 'delete') { deleteFolder(f); }
      return;
    }
    if ((el = t.closest('[data-file-act]'))) {
      const doc = Store.find('documents', el.dataset.id);
      if (!doc) { return; }
      const act = el.dataset.fileAct;
      const inPopup = !!el.closest('#docModal');
      if (act === 'share') { openPopup(doc.id, 'share'); }
      if (act === 'details') { openPopup(doc.id); }
      if (act === 'view') { openDoc(doc, false); }
      if (act === 'download') { openDoc(doc, true); }
      if (act === 'edit') { if (inPopup) { closePopup(function () { openFileModal(doc); }); } else { openFileModal(doc); } }
      if (act === 'delete') { deleteDoc(doc); }
      return;
    }
    if (t.closest('[data-new-link]')) { state.linkEdit = null; renderPopup(); App.$('#lLabel').focus(); return; }
    if (t.closest('[data-link-back]')) { state.linkEdit = undefined; renderPopup(); return; }
    if ((el = t.closest('[data-link-act]'))) {
      const l = Store.find('links', el.dataset.id);
      if (!l) { return; }
      const doc = Store.find('documents', l.docId);
      const act = el.dataset.linkAct;
      if (act === 'copy') { copyLink(l); }
      if (act === 'edit') { state.linkEdit = l; renderPopup(); }
      if (act === 'toggle') {
        change(Store.update('links', l.id, { active: !l.active }, [l.active ? 'Turned off share link' : 'Turned on share link', doc.name]))
          .then(function () { App.toast(l.active ? 'Link turned off. It no longer opens the file.' : 'Link turned on.'); });
      }
      if (act === 'delete') {
        if (!confirm('Delete this share link? Anyone who has it will no longer be able to open "' + doc.name + '".')) { return; }
        change(Store.remove('links', l.id, ['Deleted share link', doc.name])).then(function () { App.toast('Link deleted.'); });
      }
      return;
    }
    if (t.closest('.dropdown')) { return; }              // let Bootstrap handle the ⋯ menus
    if (t.closest('[data-upload]')) { openUpload(state.folderId, null); return; }
    if ((el = t.closest('[data-go]'))) { e.preventDefault(); go(Number(el.dataset.go) || null); return; }
    if ((el = t.closest('[data-open-doc]'))) { openPopup(Number(el.dataset.openDoc)); return; }
    if ((el = t.closest('[data-view]'))) {
      state.view = el.dataset.view;
      localStorage.setItem('dj-docs-view', state.view);
      renderContents();
      return;
    }
    if ((el = t.closest('[data-remove-perm]'))) {
      const p = Store.find('permissions', el.dataset.removePerm);
      change(Store.remove('permissions', p.id, ['Removed access', user(p.userId).name + ' · ' + Store.find('documents', p.docId).name]))
        .then(function () { App.toast('Access removed.'); });
      return;
    }
    if (t.closest('#revokeAll')) {
      const doc = Store.find('documents', state.fileId);
      if (!confirm('Remove everyone\'s access to "' + doc.name + '"?')) { return; }
      change(Store.revoke({ docId: doc.id }, ['Revoked all access', doc.name])).then(function () { App.toast('All access revoked.'); });
    }
  });
  // keyboard: Enter / Space on a tile opens it; the empty-folder drop zone opens the picker
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') { return; }
    const t = e.target;
    if (!t.matches) { return; }
    if (t.matches('.file-drop-lg[data-new-folder]')) { e.preventDefault(); openFolderModal(null, null); }
    else if (t.matches('.file-drop-lg[data-upload]')) { e.preventDefault(); openUpload(state.folderId, null); }
    else if (t.matches('.tile[data-go]')) { e.preventDefault(); go(Number(t.dataset.go) || null); }
    else if (t.matches('.tile[data-open-doc]')) { e.preventDefault(); openPopup(Number(t.dataset.openDoc)); }
  });

  document.addEventListener('change', function (e) {
    const lv = e.target.closest('[data-level-select]');
    if (lv) {
      const p = Store.find('permissions', lv.dataset.levelSelect);
      lv.disabled = true;
      change(Store.update('permissions', p.id, { level: lv.value }, ['Changed access to ' + lv.value, user(p.userId).name + ' · ' + Store.find('documents', p.docId).name]))
        .then(function () {
          const doc = Store.find('documents', p.docId);
          App.toast(user(p.userId).name + ' can now ' + (lv.value === 'download' ? 'download' : 'view') + ' it.');
          if (lv.value === 'download' && !doc.allowDownload) { App.toast('Tip: turn on "Allow download" so they can download it.', 'err'); }
        }).catch(function () { render(); });
      return;
    }
    if (e.target.matches && e.target.matches('#linkForm [name=access]')) { linkAccessNote(); return; }
    if (e.target.id === 'lRemovePw') { App.$('#lPassword').disabled = e.target.checked; return; }
    const tg = e.target.closest('[data-toggle]');
    if (!tg) { return; }
    const patch = {};
    patch[tg.dataset.toggle] = tg.checked;
    const doc = Store.find('documents', state.fileId);
    tg.disabled = true;
    change(Store.update('documents', doc.id, patch, [(tg.dataset.toggle === 'private' ? 'Private ' : 'Allow download ') + (tg.checked ? 'on' : 'off'), doc.name]))
      .catch(function () { render(); });   // put the switch back if it failed
  });

  // forms inside the pop-up (drawn by renderPopup, so listen on the document)
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'addUserForm') {
      e.preventDefault();
      const form = e.target;
      const userId = Number(form.userId.value);
      if (!userId) { form.userId.focus(); return; }
      const level = form.level.value;
      const doc = Store.find('documents', state.fileId);
      const who = user(userId).name;
      App.busy(form.querySelector('.btn-maroon'), Store.insert('permissions', { docId: doc.id, userId: userId, level: level }, ['Shared (' + level + ')', who + ' · ' + doc.name]), 'Sharing…')
        .then(function () {
          render();
          App.toast('Shared with ' + who + '.');
          if (level === 'download' && !doc.allowDownload) { App.toast('Tip: turn on "Allow download" so they can download it.', 'err'); }
        });
    }
    if (e.target.id === 'linkForm') {
      e.preventDefault();
      const form = e.target;
      const doc = Store.find('documents', state.fileId);
      const l = state.linkEdit;
      const pw = form.password.value;
      const removePw = form.removePassword && form.removePassword.checked;
      if (pw && pw.length < 4 && !removePw) { App.toast('The link password must be at least 4 characters.', 'err'); form.password.focus(); return; }
      const row = { label: form.label.value.trim(), allowDownload: form.access.value === 'download', expires: form.expires.value };
      if (removePw) { row.removePassword = true; } else if (pw) { row.password = pw; }
      const work = l
        ? Store.update('links', l.id, row, ['Edited share link', doc.name])
        : Store.insert('links', Object.assign({ docId: doc.id }, row), ['Created share link', doc.name + (row.label ? ' · ' + row.label : '')]);
      App.busy(App.$('#linkSave'), work, 'Saving…').then(function (savedLink) {
        state.linkEdit = undefined;
        render();
        if (l) { App.toast('Link saved.'); return; }
        copyLink(savedLink, 'Link created and copied. Paste it into an email or message.');
        if (linkBlocked(doc)) { App.toast('This file is private, so the link won\'t open until you make it shareable.', 'err'); }
      });
    }
  });

  // ------------------------------------------------------------
  //  Drag and drop
  //  - files from the computer: onto a folder (tree, tile, row, breadcrumb) or the open folder -> upload
  //  - a file: onto a folder -> move
  // ------------------------------------------------------------
  let draggingDoc = null;
  function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') !== -1; }
  function clearDrop() {
    App.$$('.drop-target').forEach(function (el) { el.classList.remove('drop-target'); });
    App.$('#dropArea').classList.remove('is-drop');
  }
  function folderTarget(e) {
    const el = e.target.closest('[data-drop-folder]');
    return el ? { el: el, id: Number(el.dataset.dropFolder) || null } : null;
  }

  document.addEventListener('dragstart', function (e) {
    const row = e.target.closest && e.target.closest('[data-drag-doc]');
    if (!row) { return; }
    draggingDoc = Number(row.dataset.dragDoc);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', Store.find('documents', draggingDoc).name);
    row.classList.add('is-dragging');
    document.body.classList.add('dragging-doc');
  });
  document.addEventListener('dragend', function () {
    App.$$('.is-dragging').forEach(function (el) { el.classList.remove('is-dragging'); });
    document.body.classList.remove('dragging-doc');
    draggingDoc = null;
    clearDrop();
  });

  document.addEventListener('dragover', function (e) {
    const files = hasFiles(e);
    if (!files && !draggingDoc) { return; }
    e.preventDefault();                                   // never let the browser open a dropped file
    if (document.querySelector('.modal.show')) { e.dataTransfer.dropEffect = 'none'; return; }
    clearDrop();
    const ft = folderTarget(e);
    if (draggingDoc) {
      const doc = Store.find('documents', draggingDoc);
      if (ft && (doc.folderId || null) !== ft.id) { ft.el.classList.add('drop-target'); e.dataTransfer.dropEffect = 'move'; }
      else { e.dataTransfer.dropEffect = 'none'; }
      return;
    }
    if (ft) { ft.el.classList.add('drop-target'); e.dataTransfer.dropEffect = 'copy'; return; }
    if (e.target.closest('#dropArea') && !state.query) { App.$('#dropArea').classList.add('is-drop'); e.dataTransfer.dropEffect = 'copy'; return; }
    e.dataTransfer.dropEffect = 'none';
  });
  document.addEventListener('dragleave', function (e) { if (!e.relatedTarget) { clearDrop(); } });
  document.addEventListener('drop', function (e) {
    const files = hasFiles(e);
    if (!files && !draggingDoc) { return; }
    e.preventDefault();
    clearDrop();
    if (document.querySelector('.modal.show')) { return; }
    const ft = folderTarget(e);
    if (draggingDoc) {
      const doc = Store.find('documents', draggingDoc);
      draggingDoc = null;
      if (ft) { moveDoc(doc, ft.id); }
      return;
    }
    if (!e.dataTransfer.files.length) { return; }
    if (ft) { openUpload(ft.id, e.dataTransfer.files); return; }
    if (e.target.closest('#dropArea') && !state.query) { openUpload(state.folderId, e.dataTransfer.files); }
  });

  // ------------------------------------------------------------
  //  Folder window (new / rename)
  // ------------------------------------------------------------
  function openFolderModal(folder, parentId) {
    const form = App.$('#folderForm');
    form.reset();
    form.id.value = folder ? folder.id : '';
    form.name.value = folder ? folder.name : '';
    form.private.checked = folder ? folder.private : false;
    App.$('#parentRow').classList.toggle('d-none', !!folder);   // the server keeps a folder where it is
    if (!folder) { App.$('#fParent').innerHTML = folderOptions(parentId || null, 'Nothing (its own folder)'); }
    App.$('#folderModalTitle').textContent = folder ? 'Rename folder' : 'New folder';
    App.modal('folderModal').show();
  }
  App.$('#folderModal').addEventListener('shown.bs.modal', function () { App.$('#folderForm').name.focus(); });

  App.$('#folderForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const form = e.target;
    const name = form.name.value.trim();
    if (!name) { return; }
    const editing = !!form.id.value;
    const parentId = editing ? (Store.find('folders', form.id.value).parentId || null) : (Number(form.parentId.value) || null);
    const clash = Store.where('folders', function (f) {
      return (f.parentId || null) === parentId && f.name.toLowerCase() === name.toLowerCase() && f.id !== Number(form.id.value);
    });
    if (clash.length) { App.toast('A folder with that name already exists there.', 'err'); return; }
    const work = editing
      ? Store.update('folders', form.id.value, { name: name, private: form.private.checked }, ['Renamed folder', name])
      : Store.insert('folders', { parentId: parentId, name: name, private: form.private.checked }, ['Created folder', name]);
    App.busy(form.querySelector('.modal-footer .btn-maroon'), work, 'Saving…').then(function (row) {
      App.modal('folderModal').hide();
      if (editing) { App.toast('Folder saved.'); render(); return; }
      App.toast('Folder created. Drop files here to fill it.');
      go(row.id);                                         // open the new folder, ready for files
    });
  });

  // ------------------------------------------------------------
  //  Upload window
  // ------------------------------------------------------------
  let pending = [];   // File objects waiting to be uploaded

  function fileProblem(file) {
    if (ALLOWED.indexOf((file.name.split('.').pop() || '').toLowerCase()) === -1) { return 'type not allowed'; }
    if (file.size > MAX_BYTES) { return 'over 40 MB'; }
    // a folder, or a cloud file (e.g. OneDrive "online-only") that isn't on this computer yet
    if (file.size === 0) { return 'empty — if it\'s in OneDrive, open it once so it downloads, then try again'; }
    return '';
  }
  function addPending(list) {
    Array.prototype.forEach.call(list || [], function (file) {
      if (!pending.some(function (p) { return p.name === file.name && p.size === file.size; })) { pending.push(file); }
    });
    renderPending();
  }
  function renderPending() {
    const ok = pending.filter(function (f) { return !fileProblem(f); });
    App.$('#pendingList').innerHTML = pending.map(function (file, i) {
      const bad = fileProblem(file);
      return '<div class="pending-row' + (bad ? ' is-bad' : '') + '">' +
        docShape({ ext: file.name.split('.').pop() }, true) +
        '<span class="min-w-0 flex-grow-1"><span class="d-block small fw-600 text-truncate">' + esc(file.name) + '</span>' +
        '<span class="small-xs ' + (bad ? 'text-maroon' : 'text-muted') + '">' + (bad ? 'Will be skipped: ' + bad : App.humanSize(file.size)) + '</span></span>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-unpend="' + i + '" aria-label="Remove ' + esc(file.name) + '"><i class="bi bi-x-lg"></i></button></div>';
    }).join('');
    const btn = App.$('#uploadBtn');
    btn.disabled = !ok.length;
    btn.innerHTML = '<i class="bi bi-upload me-2"></i>' + (ok.length ? 'Upload ' + plural(ok.length, 'file') : 'Upload');
  }
  function openUpload(folderId, files) {
    if (!Store.all('folders').length) { App.toast('Create a folder first, then add files to it.', 'err'); openFolderModal(null, null); return; }
    App.$('#uploadForm').reset();
    pending = [];
    App.$('#uploadFolder').innerHTML = folderOptions(folderId || children(null)[0].id);
    addPending(files);
    App.modal('uploadModal').show();
  }

  App.$('#uploadInput').addEventListener('change', function () { addPending(this.files); this.value = ''; });
  App.$('#pendingList').addEventListener('click', function (e) {
    const b = e.target.closest('[data-unpend]');
    if (b) { pending.splice(Number(b.dataset.unpend), 1); renderPending(); }
  });
  const zone = App.$('#dropZone');
  ['dragenter', 'dragover'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); zone.classList.add('is-over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { zone.addEventListener(ev, function () { zone.classList.remove('is-over'); }); });
  zone.addEventListener('drop', function (e) { e.preventDefault(); e.stopPropagation(); addPending(e.dataTransfer.files); });

  App.$('#uploadForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const form = e.target;
    const ok = pending.filter(function (f) { return !fileProblem(f); });
    const skipped = pending.length - ok.length;
    const folderId = Number(form.folderId.value) || null;
    if (!ok.length || !folderId) { return; }
    const fd = new FormData();
    fd.append('folderId', folderId || '');
    fd.append('private', form.private.checked ? '1' : '');
    fd.append('allowDownload', form.allowDownload.checked ? '1' : '');
    ok.forEach(function (file) { fd.append('files[]', file, file.name); });

    App.busy(App.$('#uploadBtn'), Store.uploadDocuments(fd), 'Uploading…').then(function (res) {
      App.modal('uploadModal').hide();
      pending = [];
      const where = ' to ' + Store.find('folders', folderId).name;
      if (res.added) { App.toast(plural(res.added, 'file') + ' uploaded' + where + '.'); }
      if (skipped) { App.toast(skipped + ' file(s) skipped: type not allowed or too large.', 'err'); }
      if (res.skipped && res.skipped.length) { App.toast('Not uploaded: ' + res.skipped.join(', '), 'err'); }
      state.folderId = folderId;
      if (folderId) { openAncestors(folderId); }
      clearSearch();
      render();
    }).catch(function () { renderPending(); });
  });

  // ------------------------------------------------------------
  //  Rename / move file
  // ------------------------------------------------------------
  App.$('#fileForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const form = e.target;
    const doc = Store.find('documents', form.id.value);
    let name = form.name.value.trim();
    if (!name) { return; }
    // keep the original extension
    if (name.toLowerCase().slice(-(doc.ext.length + 1)) !== '.' + doc.ext) { name += '.' + doc.ext; }
    const work = Store.update('documents', doc.id, { name: name, folderId: Number(form.folderId.value) || null }, ['Edited file', name]);
    App.busy(form.querySelector('.modal-footer .btn-maroon'), work, 'Saving…').then(function () {
      App.modal('fileModal').hide();
      App.toast('File saved.');
      render();
    });
  });

  if (state.folderId) { openAncestors(state.folderId); }
  const startFile = state.fileId;
  state.fileId = null;
  App.boot(function () {
    render();
    if (startFile && Store.find('documents', startFile)) { openPopup(startFile); }   // a ?file= link opens its pop-up
  }, {
    '#folderTree': ['rows', 4],
    '#fileArea':   ['rows', 4]
  });

  // ------------------------------------------------------------
  //  Regular user: list of files shared with them
  // ------------------------------------------------------------
  function renderUserView() {
    App.$('#userView').classList.remove('d-none');
    let query = '';
    App.$('[data-search]').addEventListener('input', function (e) { query = e.target.value.trim().toLowerCase(); draw(); });

    function draw() {
      const docs = Store.all('documents').filter(function (d) {
        return Store.documentAccess(d) && (!query || d.name.toLowerCase().indexOf(query) !== -1);
      });
      const area = App.$('#sharedArea');
      if (!docs.length) {
        area.innerHTML = '<div class="empty"><i class="bi bi-folder2-open"></i>' + (query ? 'No files match your search.' : 'Nothing has been shared with you yet.') + '</div>';
        return;
      }
      area.innerHTML = '<div class="table-responsive"><table class="table files-table align-middle"><thead><tr><th>Name</th><th>Access</th><th>Updated</th><th></th></tr></thead><tbody>' +
        docs.map(function (d) {
          const k = App.fileKind(d.ext);
          const can = Store.documentAccess(d);
          return '<tr><td><div class="d-flex align-items-center gap-3"><span class="file-type bg-' + k[1] + '-soft">' + k[0] + '</span>' +
            '<div class="lh-sm"><div class="file-name">' + esc(d.name) + '</div><div class="small-xs text-muted">' + App.humanSize(d.size) + '</div></div></div></td>' +
            '<td>' + (can === 'download' ? '<span class="pill pill-download">Can download</span>' : '<span class="pill pill-view">View only</span>') + '</td>' +
            '<td class="small text-muted">' + App.shortDate(d.updatedAt) + '</td>' +
            '<td class="text-end"><button class="btn btn-light-card btn-sm" data-u-open="' + d.id + '"><i class="bi bi-eye me-1"></i>Open</button>' +
            (can === 'download' ? ' <button class="btn btn-maroon btn-sm" data-u-dl="' + d.id + '"><i class="bi bi-download me-1"></i>Download</button>' : '') +
            '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    document.addEventListener('click', function (e) {
      const o = e.target.closest('[data-u-open]');
      const d = e.target.closest('[data-u-dl]');
      if (o) { openDoc(Store.find('documents', o.dataset.uOpen), false); }
      if (d && Store.documentAccess(Store.find('documents', d.dataset.uDl)) === 'download') { openDoc(Store.find('documents', d.dataset.uDl), true); }
    });
    App.boot(draw, { '#sharedArea': ['rows', 4] });
  }
});
