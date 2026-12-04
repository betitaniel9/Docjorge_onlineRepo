/* Users and Access: manage accounts, see and revoke what each user can access. */
Store.page(function () {
  'use strict';
  const me = App.requireLogin({ admin: true });
  const esc = App.esc;
  const state = { query: '', selected: null };

  App.renderShell('users', {
    searchPlaceholder: 'Search users',
    onSearch: function (q) { state.query = q.toLowerCase(); renderUsers(); }
  });

  function sharesOf(userId) { return Store.where('permissions', function (p) { return p.userId === userId; }); }
  function albumsOf(userId) { return Store.where('albums', function (a) { return a.visibility === 'selected' && a.userIds.indexOf(userId) !== -1; }); }

  // ------------------------------------------------------------
  //  Render
  // ------------------------------------------------------------
  function render() {
    renderStats();
    renderUsers();
    renderAccess();
    renderActivity();
  }

  function renderStats() {
    const users = Store.all('users');
    App.$('#sUsers').textContent = users.length;
    App.$('#sActive').textContent = users.filter(function (u) { return u.active; }).length;
    App.$('#sShares').textContent = Store.all('permissions').length;
    App.$('#sAlbums').textContent = Store.where('albums', function (a) { return a.visibility === 'selected'; }).length;
  }

  function renderUsers() {
    const users = Store.all('users').filter(function (u) {
      return !state.query || (u.name + ' ' + u.email).toLowerCase().indexOf(state.query) !== -1;
    });
    App.$('#userRows').innerHTML = users.length ? users.map(function (u) {
      const isMe = u.id === me.id;
      return '<tr class="' + (u.id === state.selected ? 'selected' : '') + '" data-pick="' + u.id + '">' +
        '<td><div class="d-flex align-items-center gap-3">' + App.avatar(u, 'avatar-lg') +
          '<div class="lh-sm"><div class="file-name">' + esc(u.name) + (isMe ? ' <span class="small-xs text-muted">(you)</span>' : '') + '</div>' +
          '<div class="small-xs text-muted">' + esc(u.email) + '</div></div></div></td>' +
        '<td>' + (u.role === 'admin' ? '<span class="pill pill-private no-dot">Administrator</span>' : '<span class="pill pill-view no-dot">User</span>') + '</td>' +
        '<td>' + (u.active ? '<span class="pill bg-green-soft">Active</span>' : '<span class="pill pill-download">Disabled</span>') + '</td>' +
        '<td class="small">' + (u.role === 'admin' ? '<span class="text-muted">All</span>' : sharesOf(u.id).length) + '</td>' +
        '<td class="small text-muted">' + (u.lastLogin ? App.dateTime(u.lastLogin) : 'Never') + '</td>' +
        '<td class="text-end"><div class="dropdown"><button class="btn btn-ghost btn-sm" data-bs-toggle="dropdown" aria-label="User options"><i class="bi bi-three-dots"></i></button>' +
          '<div class="dropdown-menu dropdown-menu-end">' +
            '<button class="dropdown-item" data-act="edit" data-id="' + u.id + '"><i class="bi bi-pencil me-2"></i>Edit / reset password</button>' +
            (isMe ? '' :
            '<button class="dropdown-item" data-act="toggle" data-id="' + u.id + '"><i class="bi ' + (u.active ? 'bi-person-slash' : 'bi-person-check') + ' me-2"></i>' + (u.active ? 'Disable' : 'Enable') + '</button>' +
            '<button class="dropdown-item text-danger" data-act="delete" data-id="' + u.id + '"><i class="bi bi-trash me-2"></i>Delete</button>') +
          '</div></div></td></tr>';
    }).join('') : '<tr><td colspan="6"><div class="empty">No users match your search.</div></td></tr>';
  }

  function renderAccess() {
    const panel = App.$('#accessPanel');
    const u = state.selected ? Store.find('users', state.selected) : null;
    if (!u) {
      panel.innerHTML = '<div class="empty"><i class="bi bi-person-lock"></i>Select a user to see what they can access.</div>';
      return;
    }
    if (u.role === 'admin') {
      panel.innerHTML = '<div class="d-flex align-items-center gap-3 mb-3">' + App.avatar(u, 'avatar-lg') +
        '<div class="lh-sm"><div class="eyebrow">Access</div><div class="fw-700">' + esc(u.name) + '</div></div></div>' +
        '<p class="small text-muted mb-0">Administrators can see and manage everything.</p>';
      return;
    }
    const shares = sharesOf(u.id);
    const albums = albumsOf(u.id);
    panel.innerHTML =
      '<div class="d-flex align-items-center gap-3 mb-3">' + App.avatar(u, 'avatar-lg') +
        '<div class="lh-sm"><div class="eyebrow">Access</div><div class="fw-700">' + esc(u.name) + '</div></div></div>' +
      '<div class="small fw-700 mb-2">Files (' + shares.length + ')</div>' +
      (shares.length ? shares.map(function (p) {
        const d = Store.find('documents', p.docId);
        if (!d) { return ''; }
        const k = App.fileKind(d.ext);
        return '<div class="perm-row"><span class="file-type bg-' + k[1] + '-soft" style="width:32px;height:32px">' + k[0] + '</span>' +
          '<a class="small flex-grow-1 text-truncate text-reset" href="documents.html?folder=' + (d.folderId || '') + '&file=' + d.id + '">' + esc(d.name) + '</a>' +
          (d.private ? '<span class="pill pill-private no-dot" title="File is private, so this share is paused">Paused</span>' : '') +
          '<span class="pill ' + (p.level === 'download' ? 'pill-download' : 'pill-view') + '">' + (p.level === 'download' ? 'Download' : 'View') + '</span>' +
          '<button class="btn btn-ghost btn-sm remove" data-revoke="' + p.id + '" title="Remove access"><i class="bi bi-x-lg"></i></button></div>';
      }).join('') : '<div class="small text-muted mb-2">No files shared.</div>') +
      '<div class="small fw-700 mt-3 mb-2">Albums (' + albums.length + ')</div>' +
      (albums.length ? albums.map(function (a) {
        return '<div class="perm-row"><span class="ichip ichip-sm bg-gold-soft"><i class="bi bi-images"></i></span>' +
          '<a class="small flex-grow-1 text-truncate text-reset" href="pictures.html?album=' + a.id + '">' + esc(a.title) + '</a>' +
          '<button class="btn btn-ghost btn-sm remove" data-revoke-album="' + a.id + '" title="Remove access"><i class="bi bi-x-lg"></i></button></div>';
      }).join('') : '<div class="small text-muted">No private albums shared. Public albums are visible to everyone.</div>') +
      (shares.length || albums.length ? '<button class="btn btn-soft w-100 mt-3" id="revokeEverything">Revoke all access</button>' : '');
  }

  function renderActivity() {
    const log = Store.all('activity').slice(0, 12);
    App.$('#activity').innerHTML = log.length ? log.map(function (a) {
      return '<div class="d-flex gap-3 small"><span class="text-muted flex-shrink-0" style="width:110px">' + esc(App.dateTime(a.at)) + '</span>' +
        '<span class="min-w-0"><b>' + esc(a.user) + '</b> · ' + esc(a.action) + (a.target ? ' <span class="text-muted">' + esc(a.target) + '</span>' : '') + '</span></div>';
    }).join('') : '<div class="small text-muted">No activity yet. Uploads, shares and changes will show up here.</div>';
  }

  // ------------------------------------------------------------
  //  User modal
  // ------------------------------------------------------------
  function openModal(u) {
    const f = App.$('#userForm');
    f.reset();
    f.elements.id.value = u ? u.id : '';
    f.elements.fullName.value = u ? u.name : '';
    f.elements.email.value = u ? u.email : '';
    f.elements.role.value = u ? u.role : 'user';
    f.elements.color.value = u ? u.color : 'blue';
    f.elements.password.required = !u;
    f.elements.role.disabled = !!u && u.id === me.id;   // you can't demote yourself
    App.$('#pwLabel').textContent = u ? 'New password (leave blank to keep the current one)' : 'Password (at least 6 characters)';
    App.$('#userModalTitle').textContent = u ? 'Edit user' : 'Add user';
    App.modal('userModal').show();
  }

  App.$('#userForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const f = e.target.elements;
    const id = Number(f.id.value) || null;
    const email = f.email.value.trim().toLowerCase();
    if (Store.all('users').some(function (u) { return u.email.toLowerCase() === email && u.id !== id; })) {
      App.toast('Another user already uses that email.', 'err');
      return;
    }
    const row = { name: f.fullName.value.trim(), email: email, color: f.color.value };
    if (!f.role.disabled) { row.role = f.role.value; }
    if (f.password.value) { row.password = f.password.value; }
    if (!id && row.role === undefined) { row.role = 'user'; }
    const work = id
      ? Store.update('users', id, row, ['Edited user', row.name])
      : Store.insert('users', row, ['Added user', row.name]);
    App.busy(e.target.querySelector('.modal-footer .btn-maroon'), work, 'Saving…').then(function (saved) {
      if (!id) { state.selected = saved.id; }
      App.modal('userModal').hide();
      App.toast('User saved.');
      render();
    });
  });

  /** Runs a change with the top progress bar, then redraws. */
  function change(promise) {
    App.progressStart();
    return promise.then(function (r) { render(); return r; }).finally(App.progressDone);
  }

  // ------------------------------------------------------------
  //  Clicks
  // ------------------------------------------------------------
  document.addEventListener('click', function (e) {
    let el;
    if ((el = e.target.closest('[data-act]'))) {
      const u = Store.find('users', el.dataset.id);
      const act = el.dataset.act;
      if (act === 'edit') { openModal(u); }
      if (act === 'toggle') {
        change(Store.update('users', u.id, { active: !u.active }, [u.active ? 'Disabled user' : 'Enabled user', u.name]));
      }
      if (act === 'delete') {
        if (!confirm('Delete ' + u.name + '? Their file and album access will be removed.')) { return; }
        // the database removes their shares and album access along with the account
        change(Store.remove('users', u.id, ['Deleted user', u.name])).then(function () {
          if (state.selected === u.id) { state.selected = null; render(); }
          App.toast('User deleted.');
        });
      }
      return;
    }
    if (e.target.closest('.dropdown')) { return; }
    if ((el = e.target.closest('[data-revoke]'))) {
      change(Store.remove('permissions', el.dataset.revoke, ['Removed file access', Store.find('users', state.selected).name]));
      return;
    }
    if ((el = e.target.closest('[data-revoke-album]'))) {
      const a = Store.find('albums', el.dataset.revokeAlbum);
      change(Store.revoke({ userId: state.selected, albumId: a.id }, ['Removed album access', Store.find('users', state.selected).name + ' · ' + a.title]));
      return;
    }
    if (e.target.closest('#revokeEverything')) {
      const u = Store.find('users', state.selected);
      if (!confirm('Remove all of ' + u.name + '\'s file and album access?')) { return; }
      change(Store.revoke({ userId: u.id }, ['Revoked all access', u.name])).then(function () { App.toast('All access revoked.'); });
      return;
    }
    if ((el = e.target.closest('[data-pick]'))) { state.selected = Number(el.dataset.pick); render(); }
  });

  App.$('#addUserBtn').addEventListener('click', function () { openModal(null); });
  App.$('#clearLog').addEventListener('click', function () {
    if (!confirm('Clear the whole activity log?')) { return; }
    change(Store.clearLog());
  });
  App.$('#exportBtn').addEventListener('click', function () {
    const data = {};
    ['users', 'folders', 'documents', 'permissions', 'events', 'albums', 'photos', 'profile', 'education', 'experience', 'credentials', 'publications', 'activity']
      .forEach(function (k) { data[k] = k === 'profile' ? Store.getProfile() : Store.all(k); });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'online_repo-export-' + App.ymd(new Date()) + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  });
  App.$('#resetBtn').addEventListener('click', function () {
    if (!confirm('Erase ALL data in the database (files, schedules, albums, portfolio, users)? Administrator accounts are kept. This cannot be undone.')) { return; }
    App.busy(App.$('#resetBtn'), Store.reset(), 'Erasing…').then(function () { location.reload(); });
  });

  App.boot(render, {
    '#userRows':    ['trows', 3],
    '#accessPanel': ['text', 4],
    '#activity':    ['text', 4]
  });
});
