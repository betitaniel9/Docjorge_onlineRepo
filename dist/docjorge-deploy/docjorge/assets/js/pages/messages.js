/* Messages: letters sent from the public portfolio's contact form (admins only).
   Opening a message marks it as read. Replies open your own email app for now. */
Store.page(function () {
  'use strict';
  App.requireLogin({ admin: true });
  const esc = App.esc;
  const state = {
    selected: Number(App.param('m')) || null,
    filter: 'all',          // 'all' | 'unread'
    query: ''
  };

  App.renderShell('messages', {
    searchPlaceholder: 'Search messages',
    onSearch: function (q) { state.query = q.toLowerCase(); render(); }
  });

  function messages() {
    return Store.all('messages').filter(function (m) {
      if (state.filter === 'unread' && m.read) { return false; }
      return !state.query || (m.name + ' ' + m.email + ' ' + m.body).toLowerCase().indexOf(state.query) !== -1;
    });
  }
  const initials = App.initials;
  /** "10:42 AM" today, "Nov 27" this year, "Nov 27, 2025" otherwise */
  function when(s) {
    const d = App.parseDate(s);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) { return App.time(s); }
    return App.shortDate(s);
  }
  const COLORS = ['blue', 'gold', 'maroon', 'green'];
  function colorFor(email) { let h = 0; for (let i = 0; i < email.length; i++) { h = (h * 31 + email.charCodeAt(i)) >>> 0; } return COLORS[h % COLORS.length]; }

  // ------------------------------------------------------------
  //  Render
  // ------------------------------------------------------------
  function render() {
    if (state.selected && !Store.find('messages', state.selected)) { state.selected = null; }
    App.setParams({ m: state.selected });
    const unread = Store.all('messages').filter(function (m) { return !m.read; }).length;
    App.$('#unreadCount').textContent = unread ? '(' + unread + ')' : '';
    App.$('#readAll').disabled = !unread;
    App.$$('[data-filter]').forEach(function (b) { b.classList.toggle('active', b.dataset.filter === state.filter); });
    App.updateUnread();
    renderList();
    renderReader();
  }

  function renderList() {
    const list = messages();
    const total = Store.all('messages').length;
    App.$('#listTitle').textContent = state.query ? 'Search results' : (state.filter === 'unread' ? 'Unread' : 'Inbox');
    if (!list.length) {
      App.$('#msgList').innerHTML = '<div class="empty"><i class="bi bi-envelope-open"></i>' +
        (state.query ? 'No messages match your search.' : state.filter === 'unread' && total ? 'You\'re all caught up.' : 'No messages yet. Letters from your portfolio\'s contact form will appear here.') + '</div>';
      return;
    }
    App.$('#msgList').innerHTML = list.map(function (m) {
      return '<button class="inbox-item' + (m.read ? '' : ' is-unread') + (m.id === state.selected ? ' active' : '') + '" data-open="' + m.id + '">' +
        '<span class="avatar avatar-' + colorFor(m.email) + '">' + esc(initials(m.name)) + '</span>' +
        '<span class="min-w-0 flex-grow-1">' +
          '<span class="d-flex align-items-baseline gap-2"><span class="inbox-name text-truncate">' + esc(m.name) + '</span>' +
            '<span class="inbox-date ms-auto">' + esc(when(m.createdAt)) + '</span></span>' +
          '<span class="inbox-preview">' + esc(m.body.replace(/\s+/g, ' ').slice(0, 140)) + '</span>' +
        '</span>' +
        (m.read ? '' : '<span class="unread-dot" title="Unread"></span>') +
      '</button>';
    }).join('');
  }

  function replyLink(m) {
    const quoted = m.body.split('\n').map(function (l) { return '> ' + l; }).join('\n');
    const body = 'Dear ' + m.name + ',\n\n\n\n---\nOn ' + App.dateTime(m.createdAt) + ', ' + m.name + ' wrote:\n' + quoted;
    return 'mailto:' + encodeURIComponent(m.email).replace('%40', '@') + '?subject=' + encodeURIComponent('Re: Your letter') + '&body=' + encodeURIComponent(body);
  }

  function renderReader() {
    const box = App.$('#reader');
    const m = state.selected ? Store.find('messages', state.selected) : null;
    if (!m) {
      const n = Store.all('messages').length;
      box.innerHTML = '<div class="empty py-5"><i class="bi bi-envelope-paper"></i>' +
        (n ? 'Select a message to read it.' : 'When someone writes to you from the portfolio, the letter shows up here.') + '</div>';
      return;
    }
    box.innerHTML =
      '<div class="d-flex align-items-start gap-3 mb-3">' +
        '<span class="avatar avatar-lg avatar-' + colorFor(m.email) + '">' + esc(initials(m.name)) + '</span>' +
        '<div class="min-w-0 flex-grow-1 lh-sm">' +
          '<div class="fw-700 fs-5 text-break">' + esc(m.name) + '</div>' +
          '<a class="small text-break" href="mailto:' + esc(m.email) + '">' + esc(m.email) + '</a>' +
          '<div class="small-xs text-muted mt-1">' + esc(App.longDate(m.createdAt)) + ' at ' + esc(App.time(m.createdAt)) + '</div>' +
        '</div>' +
        '<button class="btn btn-ghost btn-sm d-lg-none" data-close title="Back to inbox"><i class="bi bi-x-lg"></i></button>' +
      '</div>' +
      '<div class="letter-body">' + esc(m.body) + '</div>' +
      '<div class="d-flex flex-wrap gap-2 mt-4">' +
        '<a class="btn btn-maroon" href="' + esc(replyLink(m)) + '"><i class="bi bi-reply me-2"></i>Reply by email</a>' +
        '<button class="btn btn-light-card" data-copy-email><i class="bi bi-clipboard me-1"></i>Copy email</button>' +
        '<button class="btn btn-light-card" data-unread><i class="bi bi-envelope me-1"></i>Mark as unread</button>' +
        '<button class="btn btn-ghost text-danger ms-auto" data-delete><i class="bi bi-trash me-1"></i>Delete</button>' +
      '</div>' +
      '<p class="small-xs text-muted mt-3 mb-0"><i class="bi bi-info-circle me-1"></i>"Reply by email" opens your own email app with the reply started.</p>';
  }

  // ------------------------------------------------------------
  //  Actions
  // ------------------------------------------------------------
  function open(id) {
    state.selected = id;
    const m = Store.find('messages', id);
    render();
    if (m && !m.read) {                                     // opening a message marks it as read
      Store.update('messages', id, { read: true }).then(render).catch(function () {});
    }
    if (window.innerWidth < 992) { App.$('#reader').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }

  document.addEventListener('click', function (e) {
    const t = e.target;
    let el;
    if ((el = t.closest('[data-open]'))) { open(Number(el.dataset.open)); return; }
    if ((el = t.closest('[data-filter]'))) { state.filter = el.dataset.filter; render(); return; }
    if (t.closest('[data-close]')) { state.selected = null; render(); App.$('#msgList').scrollIntoView({ behavior: 'smooth' }); return; }
    const m = state.selected ? Store.find('messages', state.selected) : null;
    if (!m) { return; }
    if (t.closest('[data-copy-email]')) {
      const done = function () { App.toast('Email address copied.'); };
      if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(m.email).then(done, function () { window.prompt('Copy this address:', m.email); }); }
      else { window.prompt('Copy this address:', m.email); }
      return;
    }
    if (t.closest('[data-unread]')) {
      App.progressStart();
      Store.update('messages', m.id, { read: false }).then(function () {
        state.selected = null;
        App.toast('Marked as unread.');
        render();
      }).finally(App.progressDone);
      return;
    }
    if (t.closest('[data-delete]')) {
      if (!confirm('Delete the message from ' + m.name + '? This cannot be undone.')) { return; }
      App.progressStart();
      Store.remove('messages', m.id, ['Deleted message', m.name + ' <' + m.email + '>']).then(function () {
        state.selected = null;
        App.toast('Message deleted.');
        render();
      }).finally(App.progressDone);
    }
  });

  App.$('#readAll').addEventListener('click', function () {
    App.busy(App.$('#readAll'), Store.readAllMessages(), 'Marking…').then(function () {
      App.toast('All messages marked as read.');
      render();
    });
  });

  // keyboard: ↑ / ↓ move through the list
  document.addEventListener('keydown', function (e) {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { return; }
    const ids = messages().map(function (m) { return m.id; });
    if (!ids.length) { return; }
    e.preventDefault();
    const i = ids.indexOf(state.selected);
    open(ids[Math.max(0, Math.min(ids.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))] || ids[0]);
  });

  App.boot(function () {
    render();
    const m = state.selected ? Store.find('messages', state.selected) : null;
    if (m && !m.read) { open(m.id); }
  }, { '#msgList': ['rows', 4], '#reader': ['text', 5] });
});
