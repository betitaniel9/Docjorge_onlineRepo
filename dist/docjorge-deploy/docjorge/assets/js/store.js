/* =============================================================
   Store: talks to the MySQL database "online_repo" through the
   PHP API in api/index.php (XAMPP).

   - Store.ready() loads everything the visitor is allowed to see.
   - Reading (all, find, where ...) works on that loaded copy.
   - Every change is sent to the server, which checks permissions,
     saves it, and sends back a fresh copy. Those functions return
     Promises:  Store.save('events', row).then(function (ev) { ... })
   ============================================================= */
const Store = (function () {
  'use strict';

  const ROOT = (document.body && document.body.dataset.root) || './';

  // Opened with VS Code Live Server (port 55xx)? Then the pages come from
  // Live Server and the data comes from XAMPP (Apache, port 80) at
  // http://<same host>/docjorge/. Change XAMPP_FOLDER if you named it differently.
  const XAMPP_FOLDER = 'docjorge';
  const LIVE_SERVER = /^55\d\d$/.test(location.port);
  const API_ROOT = LIVE_SERVER ? location.protocol + '//' + location.hostname + '/' + XAMPP_FOLDER + '/' : ROOT;
  const API = API_ROOT + 'api/index.php';

  // the old browser-only data store is gone: clean up what it left behind
  ['dj-online-repo-v1', 'dj-online-repo-v2', 'dj-session'].forEach(function (k) { localStorage.removeItem(k); });

  const EMPTY = {
    me: null, users: [], folders: [], documents: [], permissions: [], links: [], messages: [], events: [], albums: [], photos: [],
    profile: {}, education: [], experience: [], credentials: [], publications: [], activity: []
  };
  let db = JSON.parse(JSON.stringify(EMPTY));

  // ---------- talking to the server ----------
  function request(action, body, form) {
    const opts = { method: body || form ? 'POST' : 'GET', credentials: LIVE_SERVER ? 'include' : 'same-origin', headers: { 'X-Requested-With': 'fetch' } };
    if (form) { opts.body = form; }
    else if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(API + '?action=' + action, opts).then(function (res) {
      return res.text().then(function (text) {
        let json = null;
        try { json = JSON.parse(text); } catch (e) { /* not JSON: PHP not running or a PHP error */ }
        if (!json) {
          const e = new Error(res.ok ? 'The server sent an unexpected reply.' : 'Server error (' + res.status + ').');
          e.noPhp = res.ok && /^\s*<\?php/.test(text);   // the PHP file came back as plain text: this server can't run PHP
          throw e;
        }
        if (!res.ok || json.error) {
          const err = new Error(json.error || 'Request failed.');
          err.status = res.status;
          throw err;
        }
        if (json.data) { apply(json.data); }
        return json;
      });
    });
  }

  /** Puts the server's copy in place; file links get the right ../ prefix. */
  function apply(data) {
    db = Object.assign(JSON.parse(JSON.stringify(EMPTY)), data);
    db.photos.forEach(function (p) { p.src = API_ROOT + p.src; });
    ['photo', 'aboutPhoto'].forEach(function (k) { if (db.profile[k]) { db.profile[k] = API_ROOT + db.profile[k]; } });
  }

  /** For changes: shows the error, sends to login if the session ended. */
  function write(action, body, form) {
    return request(action, body, form).catch(function (err) {
      if (err.status === 401) { location.replace(ROOT + 'login.html?next=' + encodeURIComponent(location.pathname + location.search)); }
      if (window.App) { App.toast(err.message, 'err'); }
      err.shown = true;
      throw err;
    });
  }
  // errors from write() were already shown as a toast
  window.addEventListener('unhandledrejection', function (e) { if (e.reason && (e.reason.shown || e.reason.redirect)) { e.preventDefault(); } });

  const readyPromise = request('bootstrap').catch(function (err) {
    showOffline(err);
    throw err;
  });
  function ready() { return readyPromise; }
  function refresh() { return request('bootstrap'); }

  /** Runs a page script once the data has loaded. */
  function page(fn) {
    return readyPromise.then(fn).catch(function (err) {
      if (!err || !err.redirect) { console.error(err); }
    });
  }

  function showOffline(err) {
    const go = function () {
      const loader = document.querySelector('.page-loader');
      if (loader) { loader.remove(); }
      const box = document.createElement('div');
      box.className = 'offline-screen';
      const wrongServer = location.protocol === 'file:' || (err && err.noPhp);
      const xamppUrl = 'http://localhost/docjorge/' + location.pathname.split('/').slice(-(ROOT === '../' ? 2 : 1)).join('/');
      box.innerHTML = '<div class="dj-card text-center" style="max-width:540px">' +
        '<span class="brand-mark mb-3">DJ</span>' +
        '<h1 class="h4 fw-700 mb-2">' + (wrongServer ? 'Open this page through XAMPP' : 'Can\'t reach the database') + '</h1>' +
        '<p class="text-muted mb-3">' + (wrongServer
          ? 'A file opened from your computer can\'t talk to the database. Use Live Server or XAMPP.'
          : LIVE_SERVER && /fetch|network/i.test(String(err && err.message))
            ? 'Live Server is showing the pages, but the database lives in XAMPP and XAMPP isn\'t answering at <b>' + API_ROOT + '</b>.'
            : String(err && err.message ? err.message : 'The server did not answer.').replace(/[<>&]/g, '')) + '</p>' +
        (wrongServer ? '<a class="btn btn-maroon mb-3" href="' + xamppUrl + '">Open ' + xamppUrl + '</a>' : '') +
        '<ol class="text-start small text-muted mb-3"><li>Open the XAMPP Control Panel and start <b>Apache</b> and <b>MySQL</b>.</li>' +
        '<li>Import <b>database/online_repo.sql</b> in phpMyAdmin (once).</li>' +
        '<li>The project folder must be reachable at <b>http://localhost/' + XAMPP_FOLDER + '/</b> (already set up on this computer).</li></ol>' +
        '<button class="btn ' + (wrongServer ? 'btn-ghost' : 'btn-maroon') + '" onclick="location.reload()">Try again</button></div>';
      document.body.appendChild(box);
    };
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', go); } else { go(); }
  }

  // ---------- reading (from the loaded copy) ----------
  function all(table) { return db[table]; }
  function find(table, id) { return db[table].find(function (r) { return r.id === Number(id); }) || null; }
  function where(table, fn) { return db[table].filter(fn); }
  function getProfile() { return db.profile; }
  function currentUser() { return db.me; }
  function isAdmin() { return !!db.me && db.me.role === 'admin'; }

  // ---------- changes (sent to the server) ----------
  /** Insert (no id) or update (with id). Resolves with the saved row. log = [action, target] */
  function save(table, row, log) {
    return write('save', { table: table, row: row, log: log }).then(function (res) { return find(table, res.id) || { id: res.id }; });
  }
  function insert(table, row, log) { const r = Object.assign({}, row); delete r.id; return save(table, r, log); }
  function update(table, id, patch, log) { return save(table, Object.assign({}, patch, { id: Number(id) }), log); }
  function remove(table, id, log) { return write('remove', { table: table, id: Number(id), log: log }); }
  /** { docId } | { userId } | { userId, albumId } */
  function revoke(what, log) { return write('revoke', Object.assign({ log: log }, what)); }
  function uploadDocuments(formData) { return write('upload_documents', null, formData); }
  function uploadPhotos(albumId, photos, log) { return write('upload_photos', { albumId: albumId, photos: photos, log: log }); }
  function setProfile(data) { return write('profile', { data: data }); }
  function replaceAll(table, rows) { return write('list', { table: table, rows: rows }); }
  function log(action, target) { if (isAdmin()) { request('log', { action: action, target: target || '' }).catch(function () {}); } }
  function clearLog() { return write('clear_log', {}); }
  function reset() { return write('reset', {}); }

  function login(email, password) {
    return request('login', { email: email, password: password })
      .then(function () { return { user: db.me }; })
      .catch(function (err) { return { error: err.message }; });
  }
  function logout() { return request('logout', {}).catch(function () {}); }
  /** Changes your own password. Errors come back to the form. */
  function changePassword(current, password) { return request('change_password', { current: current, password: password }); }

  /** Link to a document on the server (the server checks access again). */
  function fileUrl(doc, download) { return API_ROOT + 'api/file.php?doc=' + doc.id + (download ? '&download=1' : ''); }

  // ---------- share links ----------
  /** The page a share link opens (share.html next to index.html). */
  function shareUrl(link) { return new URL(ROOT + 'share.html?t=' + link.token, location.href).href; }
  function shareFileUrl(token, download) { return API_ROOT + 'api/file.php?share=' + encodeURIComponent(token) + (download ? '&download=1' : ''); }
  function shareInfo(token) { return request('share_info&t=' + encodeURIComponent(token)).then(function (r) { return r.share; }); }
  function shareUnlock(token, password) { return request('share_unlock', { t: token, password: password }); }

  // ---------- contact form messages ----------
  /** Public: sends a portfolio contact-form message. Errors come back to the form (no toast). */
  function sendMessage(data) { return request('send_message', data); }
  function readAllMessages() { return write('read_all_messages', {}); }

  function nowIso() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }

  // ---------- folders ----------
  function folderSubtree(rootId) {
    const ids = [Number(rootId)];
    for (let i = 0; i < ids.length; i++) {
      db.folders.forEach(function (f) { if (f.parentId === ids[i]) { ids.push(f.id); } });
    }
    return ids;
  }
  function folderPath(id) {
    const path = [];
    let f = find('folders', id);
    let guard = 0;
    while (f && guard++ < 50) { path.unshift(f); f = f.parentId ? find('folders', f.parentId) : null; }
    return path;
  }
  function privateFolderIds() {
    let ids = [];
    db.folders.forEach(function (f) { if (f.private) { ids = ids.concat(folderSubtree(f.id)); } });
    return ids;
  }

  // ---------- access rules (for showing the right buttons; the server enforces them) ----------
  function documentAccess(doc) {
    const u = currentUser();
    if (!u) { return null; }
    if (u.role === 'admin') { return 'download'; }
    if (doc.private || (doc.folderId && privateFolderIds().indexOf(doc.folderId) !== -1)) { return null; }
    const p = db.permissions.find(function (x) { return x.docId === doc.id && x.userId === u.id; });
    if (!p) { return null; }
    return (p.level === 'download' && doc.allowDownload) ? 'download' : 'view';
  }
  function albumVisible(album) {
    const u = currentUser();
    if (album.visibility === 'public') { return true; }
    if (!u) { return false; }
    if (u.role === 'admin') { return true; }
    return album.visibility === 'selected' && album.userIds.indexOf(u.id) !== -1;
  }
  function eventVisible(ev) { return ev.visibility === 'public' || isAdmin(); }

  return {
    ready: ready, refresh: refresh, page: page,
    all: all, find: find, where: where, getProfile: getProfile, currentUser: currentUser, isAdmin: isAdmin,
    save: save, insert: insert, update: update, remove: remove, revoke: revoke,
    uploadDocuments: uploadDocuments, uploadPhotos: uploadPhotos, setProfile: setProfile, replaceAll: replaceAll,
    log: log, clearLog: clearLog, reset: reset, login: login, logout: logout, fileUrl: fileUrl, nowIso: nowIso,
    shareUrl: shareUrl, shareFileUrl: shareFileUrl, shareInfo: shareInfo, shareUnlock: shareUnlock,
    sendMessage: sendMessage, readAllMessages: readAllMessages,
    changePassword: changePassword,
    folderSubtree: folderSubtree, folderPath: folderPath, privateFolderIds: privateFolderIds,
    documentAccess: documentAccess, albumVisible: albumVisible, eventVisible: eventVisible
  };
})();
