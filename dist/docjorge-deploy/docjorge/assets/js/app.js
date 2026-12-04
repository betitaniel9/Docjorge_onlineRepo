/* =============================================================
   App: shared helpers used by every page.
   - builds the sidebar + top bar (so they live in one place)
   - dark mode, toasts, formatting, small DOM helpers
   Pages set <body data-root="../"> when they live in /pages.
   ============================================================= */
const App = (function () {
  'use strict';

  const ROOT = document.body.dataset.root || './';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // ---------- formatting ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function initials(name) {
    const p = String(name || '').trim().split(/\s+/);
    return ((p[0] || '').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase() || '?';
  }
  function humanSize(bytes) {
    let b = Number(bytes) || 0;
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (b >= 1024 && i < units.length - 1) { b /= 1024; i++; }
    return i < 2 ? Math.round(b) + ' ' + units[i] : b.toFixed(1) + ' ' + units[i];
  }
  /** [label, colour] for a file extension */
  function fileKind(ext) {
    ext = String(ext || '').toLowerCase();
    if (ext === 'pdf') { return ['PDF', 'maroon']; }
    if (['ppt', 'pptx', 'odp'].indexOf(ext) !== -1) { return ['PPT', 'gold']; }
    if (['doc', 'docx', 'rtf', 'odt', 'txt'].indexOf(ext) !== -1) { return ['DOC', 'blue']; }
    if (['xls', 'xlsx', 'csv', 'ods'].indexOf(ext) !== -1) { return ['XLS', 'green']; }
    if (['jpg', 'jpeg', 'png', 'gif', 'webp'].indexOf(ext) !== -1) { return ['IMG', 'blue']; }
    return [ext.slice(0, 3).toUpperCase() || 'FILE', 'gold'];
  }
  /** Parses 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm' as LOCAL time. */
  function parseDate(s) {
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
    if (!m) { return new Date(s); }
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  }
  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function shortDate(s) {
    const d = parseDate(s);
    const opts = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) { opts.year = 'numeric'; }
    return d.toLocaleDateString('en-US', opts);
  }
  function time(s) { return parseDate(s).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function timeRange(a, b) { return time(a) + ' to ' + time(b); }
  function longDate(s) { return parseDate(s).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); }
  function dateTime(s) { return parseDate(s).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }

  // ---------- DOM helpers ----------
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function param(name) { return new URLSearchParams(location.search).get(name); }
  /** Updates the URL query string without reloading (so refresh/back keep your place). */
  function setParams(obj) {
    const u = new URL(location.href);
    Object.keys(obj).forEach(function (k) {
      if (obj[k] === null || obj[k] === undefined || obj[k] === '') { u.searchParams.delete(k); }
      else { u.searchParams.set(k, obj[k]); }
    });
    history.replaceState(null, '', u);
  }
  function formData(form) {
    const out = {};
    new FormData(form).forEach(function (v, k) {
      if (k in out) { out[k] = [].concat(out[k], v); } else { out[k] = v; }
    });
    $$('input[type=checkbox][name]', form).forEach(function (c) {
      if (!c.value || c.value === 'on') { out[c.name] = c.checked; }
    });
    return out;
  }
  function modal(id) { return bootstrap.Modal.getOrCreateInstance(document.getElementById(id)); }
  function readAsDataURL(file) {
    return new Promise(function (res, rej) {
      const r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }
  /** Shrinks an image so it fits in browser storage. Returns a JPEG data URL. */
  function resizeImage(file, max, quality) {
    max = max || 1200;
    return readAsDataURL(file).then(function (src) {
      return new Promise(function (res, rej) {
        const img = new Image();
        img.onload = function () {
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL('image/jpeg', quality || 0.8));
        };
        img.onerror = rej;
        img.src = src;
      });
    });
  }
  function avatar(user, extra) {
    return '<span class="avatar avatar-' + esc(user.color) + ' ' + (extra || '') + '" title="' + esc(user.name) + '">' + esc(initials(user.name)) + '</span>';
  }

  // ---------- toasts ----------
  function toast(msg, type) {
    let stack = $('.toast-stack');
    if (!stack) { stack = document.createElement('div'); stack.className = 'toast-stack'; document.body.appendChild(stack); }
    const t = document.createElement('div');
    t.className = 'dj-toast' + (type === 'err' ? ' err' : '');
    t.innerHTML = '<i class="bi ' + (type === 'err' ? 'bi-exclamation-circle' : 'bi-check-circle') + '"></i><span>' + esc(msg) + '</span>';
    stack.appendChild(t);
    setTimeout(function () { t.style.opacity = '0'; setTimeout(function () { t.remove(); }, 400); }, 3800);
  }

  // ---------- theme (with ripple) ----------
  function currentTheme() { return document.documentElement.getAttribute('data-bs-theme') === 'dark' ? 'dark' : 'light'; }

  /**
   * Switches light/dark. The new theme spreads out as a circle from
   * `origin` (the element that was clicked).
   */
  function setTheme(theme, origin) {
    const root = document.documentElement;
    if (theme === currentTheme()) { return; }

    function apply() {
      root.setAttribute('data-bs-theme', theme);
      localStorage.setItem('dj-theme', theme);
      $$('[data-dark-toggle]').forEach(function (o) { o.checked = theme === 'dark'; });
      document.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
    }

    // where the ripple starts: centre of the clicked control
    let x = innerWidth / 2, y = innerHeight / 2;
    if (origin && origin.getBoundingClientRect) {
      const r = origin.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    }
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(); return; }

    // Modern browsers: snapshot the page, then reveal the new theme in a growing circle
    if (document.startViewTransition) {
      const t = document.startViewTransition(apply);
      // safety net: never leave the theme unchanged if the transition is interrupted
      setTimeout(function () { if (currentTheme() !== theme) { apply(); } }, 1000);
      t.ready.then(function () {
        root.animate(
          { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)'] },
          { duration: 650, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      });
      return;
    }

    // Fallback (e.g. Firefox): a circle in the new background colour grows, then fades out
    const ripple = document.createElement('div');
    ripple.className = 'theme-ripple';
    ripple.style.left = x + 'px';
    ripple.style.top = y + 'px';
    ripple.style.width = ripple.style.height = (radius * 2) + 'px';
    ripple.style.background = theme === 'dark' ? '#18110F' : '#F5EFE1';
    document.body.appendChild(ripple);
    void ripple.offsetWidth;               // make the browser register the start size
    ripple.classList.add('grow');
    setTimeout(function () {
      apply();
      ripple.classList.add('fade');
      setTimeout(function () { ripple.remove(); }, 350);
    }, 600);
  }

  function initTheme() {
    $$('[data-dark-toggle]').forEach(function (sw) {
      sw.checked = currentTheme() === 'dark';
      sw.addEventListener('change', function () {
        setTheme(sw.checked ? 'dark' : 'light', sw);
      });
    });
  }

  // ---------- loading effects ----------
  function line(w, cls) { return '<span class="skel skel-line ' + (cls || '') + '" style="width:' + w + '"></span>'; }

  /** Returns skeleton placeholder HTML for a kind of content. */
  function skeleton(kind, count) {
    count = count || 3;
    let out = '';
    for (let i = 0; i < count; i++) {
      const w = [72, 58, 66, 50][i % 4] + '%';
      if (kind === 'rows') {            // file / list rows with an icon
        out += '<div class="d-flex align-items-center gap-3 py-2"><span class="skel skel-box" style="width:38px;height:38px"></span>' +
          '<div class="flex-grow-1">' + line(w) + line('30%', 'mb-0') + '</div><span class="skel" style="width:80px;height:22px;border-radius:99px"></span></div>';
      } else if (kind === 'trows') {    // table rows
        out += '<tr><td colspan="9"><div class="d-flex align-items-center gap-3"><span class="skel skel-circle" style="width:40px;height:40px"></span>' +
          '<div class="flex-grow-1">' + line(w) + line('35%', 'mb-0') + '</div></div></td></tr>';
      } else if (kind === 'cards') {    // folder cards (Bootstrap columns)
        out += '<div class="col-sm-6 col-xl-3"><div class="dj-card dj-card-sm"><span class="skel skel-box mb-3" style="width:40px;height:40px"></span>' + line('60%', 'lg') + line('35%', 'mb-0') + '</div></div>';
      } else if (kind === 'albums') {   // album cards (Bootstrap columns)
        out += '<div class="col-md-6 col-xxl-4"><div class="dj-card album-card"><div class="album-collage"><span class="skel main-ph"></span><span class="skel"></span><span class="skel"></span></div>' +
          '<div class="px-2 pt-3">' + line('55%', 'lg') + line('70%', 'mb-0') + '</div></div></div>';
      } else if (kind === 'tiles') {    // stacked tiles (education, list editors)
        out += '<span class="skel mb-2" style="height:54px;border-radius:14px"></span>';
      } else if (kind === 'list') {     // small list with a square on the left
        out += '<div class="d-flex align-items-center gap-3 mb-3"><span class="skel skel-box" style="width:52px;height:52px"></span><div class="flex-grow-1">' + line(w) + line('40%', 'mb-0') + '</div></div>';
      } else {                          // 'text' paragraph
        out += line(w, i === 0 ? 'lg' : '');
      }
    }
    if (kind === 'calendar') {
      out = '<div class="cal-grid">';
      for (let c = 0; c < 35; c++) { out += '<span class="skel" style="height:84px;border-radius:14px"></span>'; }
      out += '</div>';
    }
    return out;
  }

  // top progress bar
  let progressEl = null;
  function progressStart() {
    if (!progressEl) { progressEl = document.createElement('div'); progressEl.className = 'top-progress'; document.body.appendChild(progressEl); }
    progressEl.className = 'top-progress';
    void progressEl.offsetWidth;            // restart the transition
    progressEl.classList.add('run');
  }
  function progressDone() {
    if (!progressEl) { return; }
    progressEl.classList.remove('run');
    progressEl.classList.add('finish');
  }

  /** Hides the full-page preloader if the page has one. */
  function hidePageLoader() {
    const l = $('.page-loader');
    if (!l) { return; }
    l.classList.add('done');
    setTimeout(function () { l.remove(); }, 400);
  }

  /**
   * Shows skeletons + progress bar, waits for the data, then calls render().
   * placeholders: { '#selector': ['rows', 4], ... }
   */
  function boot(render, placeholders) {
    Object.keys(placeholders || {}).forEach(function (sel) {
      const el = $(sel);
      if (el) { el.innerHTML = skeleton(placeholders[sel][0], placeholders[sel][1]); }
    });
    progressStart();
    const minDelay = new Promise(function (r) { setTimeout(r, 450); });   // avoids a one-frame flicker
    return Promise.all([Store.ready(), minDelay]).then(function () {
      render();
      Object.keys(placeholders || {}).forEach(function (sel) { const el = $(sel); if (el) { el.classList.add('fade-in'); } });
      progressDone();
      hidePageLoader();
    }).catch(function (err) {
      console.error(err);
      progressDone();
      hidePageLoader();
      if (!document.querySelector('.offline-screen')) { toast('Could not load the data. Please refresh the page.', 'err'); }
    });
  }

  /** Puts a spinner on a button while `work` (a promise) runs. */
  function busy(btn, work, label) {
    if (!btn) { return Promise.resolve(work); }
    const html = btn.innerHTML;
    btn.classList.add('is-loading');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border me-2"></span>' + esc(label || 'Workingâ€¦');
    progressStart();
    return Promise.resolve(work).finally(function () {
      btn.classList.remove('is-loading');
      btn.disabled = false;
      btn.innerHTML = html;
      progressDone();
    });
  }
  /** A short pause so quick saves still show their loading state. */
  function pause(ms) { return new Promise(function (r) { setTimeout(r, ms || 350); }); }

  // ---------- auth guard ----------
  function requireLogin(opts) {
    const u = Store.currentUser();
    if (!u) {
      location.replace(ROOT + 'login.html?next=' + encodeURIComponent(location.pathname + location.search));
      throw Object.assign(new Error('redirecting to login'), { redirect: true });
    }
    // a temporary or starting password must be replaced first (the server enforces this too)
    if (u.mustChangePassword && !(opts && opts.account)) {
      location.replace(ROOT + 'pages/account.html?first=1');
      throw Object.assign(new Error('must change password'), { redirect: true });
    }
    if (opts && opts.admin && u.role !== 'admin') {
      location.replace(ROOT + 'pages/documents.html');
      throw Object.assign(new Error('admins only'), { redirect: true });
    }
    return u;
  }

  // ---------- sidebar + top bar ----------
  const NAV = [
    { key: 'documents', label: 'Documents',        icon: 'bi-folder2',  href: 'pages/documents.html' },
    { key: 'calendar',  label: 'Calendar',         icon: 'bi-calendar4', href: 'pages/calendar.html' },
    { key: 'pictures',  label: 'Pictures',         icon: 'bi-images',   href: 'pages/pictures.html' },
    { key: 'messages',  label: 'Messages',         icon: 'bi-envelope', href: 'pages/messages.html',  admin: true },
    { key: 'portfolio', label: 'Portfolio',        icon: 'bi-person',   href: 'pages/portfolio.html', admin: true },
    { key: 'users',     label: 'Users and Access', icon: 'bi-people',   href: 'pages/users.html',     admin: true }
  ];

  /**
   * opts.searchPlaceholder, opts.onSearch(query), opts.searchValue
   */
  function renderShell(active, opts) {
    opts = opts || {};
    const me = Store.currentUser();
    const admin = me.role === 'admin';

    const unread = admin ? Store.all('messages').filter(function (m) { return !m.read; }).length : 0;
    const links = NAV.filter(function (n) { return !n.admin || admin; }).map(function (n) {
      const badge = n.key === 'messages' ? '<span class="side-badge' + (unread ? '' : ' d-none') + '" data-unread-badge title="Unread messages">' + unread + '</span>' : '';
      return '<a href="' + ROOT + n.href + '" class="side-link' + (n.key === active ? ' active' : '') + '"><i class="bi ' + n.icon + '"></i>' + n.label + badge + '</a>';
    }).join('');

    $('#sidebar').innerHTML =
      '<a href="' + ROOT + 'pages/documents.html" class="d-flex align-items-center gap-2 px-2 text-reset">' +
        '<span class="brand-mark">DJ</span>' +
        '<span class="lh-sm"><span class="fw-700 d-block">Doc Jorge</span><span class="small text-muted">Digital Repository</span></span>' +
      '</a>' +
      '<div class="menu-label">MENU</div>' +
      '<nav>' + links +
        '<a href="' + ROOT + '" target="_blank" class="side-link"><i class="bi bi-box-arrow-up-right"></i>View public site</a>' +
      '</nav>' +
      '<div class="side-bottom">' +
        '<label class="dark-toggle"><span><i class="bi bi-moon me-2 text-muted"></i>Dark mode</span>' +
          '<span class="form-check form-switch m-0"><input class="form-check-input" type="checkbox" role="switch" data-dark-toggle></span></label>' +
        '<div class="side-user">' + avatar(me, 'avatar-lg') +
          '<div class="lh-sm flex-grow-1 min-w-0"><div class="fw-700 small text-truncate">' + esc(me.name) + '</div>' +
          '<div class="small-xs text-muted">' + (admin ? 'Administrator' : 'User') + '</div></div>' +
          '<button class="btn btn-ghost btn-sm" data-logout title="Log out"><i class="bi bi-box-arrow-right"></i></button>' +
        '</div>' +
      '</div>';

    // notifications = events in the next 7 days
    const now = new Date();
    const week = new Date(now.getTime() + 7 * 864e5);
    const soon = Store.all('events').filter(function (e) {
      const d = parseDate(e.start);
      return Store.eventVisible(e) && d >= now && d < week;
    }).sort(function (a, b) { return a.start < b.start ? -1 : 1; }).slice(0, 5);

    const notes = (unread
      ? '<a class="dropdown-item" href="' + ROOT + 'pages/messages.html" data-unread-note><div class="fw-600"><i class="bi bi-envelope-fill me-2 text-maroon"></i>' + unread + ' new message' + (unread === 1 ? '' : 's') + '</div>' +
          '<div class="small-xs text-muted">From the portfolio contact form</div></a><div class="dropdown-divider"></div>'
      : '') +
      '<div class="eyebrow px-2 py-1">Coming up this week</div>' +
      (soon.length ? soon.map(function (e) {
        return '<a class="dropdown-item" href="' + ROOT + 'pages/calendar.html?event=' + e.id + '"><div class="fw-600">' + esc(e.title) + '</div>' +
          '<div class="small-xs text-muted">' + esc(dateTime(e.start)) + '</div></a>';
      }).join('') : '<div class="px-2 py-2 small text-muted">Nothing scheduled in the next 7 days.</div>');

    $('#topbar').innerHTML =
      '<button class="btn btn-light-card btn-icon mobile-bar" data-sidebar-open aria-label="Menu"><i class="bi bi-list"></i></button>' +
      '<form class="search-box" role="search" onsubmit="return false">' +
        '<i class="bi bi-search text-muted"></i>' +
        '<input type="search" data-search placeholder="' + esc(opts.searchPlaceholder || 'Search') + '" value="' + esc(opts.searchValue || '') + '">' +
        '<span class="kbd d-none d-sm-inline">Ctrl K</span>' +
      '</form>' +
      '<div class="ms-auto d-flex gap-2">' +
        '<div class="dropdown"><button class="btn btn-light-card btn-icon position-relative" data-bs-toggle="dropdown" aria-label="Notifications"><i class="bi bi-bell"></i>' +
          (soon.length || unread ? '<span class="bell-dot" data-bell-dot></span>' : '') + '</button>' +
          '<div class="dropdown-menu dropdown-menu-end" style="min-width:280px">' + notes + '</div></div>' +
        '<div class="dropdown"><button class="brand-mark" style="width:42px;height:42px" data-bs-toggle="dropdown" aria-label="Account">DJ</button>' +
          '<div class="dropdown-menu dropdown-menu-end">' +
            '<div class="px-3 py-2 small"><div class="fw-700">' + esc(me.name) + '</div><div class="text-muted">' + esc(me.email) + '</div></div>' +
            '<a class="dropdown-item" href="' + ROOT + 'pages/account.html"><i class="bi bi-key me-2"></i>Change password</a>' +
            '<a class="dropdown-item" href="' + ROOT + '" target="_blank"><i class="bi bi-globe2 me-2"></i>Public portfolio</a>' +
            '<button class="dropdown-item text-danger" data-logout><i class="bi bi-box-arrow-right me-2"></i>Log out</button>' +
          '</div></div>' +
      '</div>';

    // events
    initTheme();
    $$('[data-logout]').forEach(function (b) {
      b.addEventListener('click', function () { b.disabled = true; Store.logout().then(function () { location.href = ROOT + 'login.html'; }); });
    });
    const sidebar = $('#sidebar');
    const backdrop = $('.sidebar-backdrop');
    $('[data-sidebar-open]').addEventListener('click', function () { sidebar.classList.add('open'); backdrop.classList.add('show'); });
    backdrop.addEventListener('click', function () { sidebar.classList.remove('open'); backdrop.classList.remove('show'); });

    const search = $('[data-search]');
    if (opts.onSearch) {
      search.addEventListener('input', function () { opts.onSearch(search.value.trim()); });
    }
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); search.focus(); search.select(); }
    });
  }

  /** Updates the unread-message count in the sidebar (the Messages page calls this after changes). */
  function updateUnread() {
    const n = Store.all('messages').filter(function (m) { return !m.read; }).length;
    $$('[data-unread-badge]').forEach(function (b) { b.textContent = n; b.classList.toggle('d-none', !n); });
    if (!n) { $$('[data-unread-note], [data-unread-note] + .dropdown-divider').forEach(function (el) { el.remove(); }); }
  }

  // ---------- floating "â‹¯" menus ----------
  // A menu toggle marked data-menu-portal opens its menu on top of the page
  // (moved out of its card), so scroll areas and card edges never cut it off.
  // Inside a pop-up window the menu moves to that window instead, so it stays above it.
  const portalHome = new WeakMap();   // menu -> where it came from
  document.addEventListener('show.bs.dropdown', function (e) {
    const toggle = e.target;
    if (!toggle.matches || !toggle.matches('[data-menu-portal]')) { return; }
    $$('.menu-portal').forEach(function (m) {            // tidy menus whose button was redrawn
      const home = portalHome.get(m);
      if (!home || !home.isConnected) { m.remove(); }
    });
    const menu = toggle.nextElementSibling;
    if (!menu || !menu.classList.contains('dropdown-menu')) { return; }
    portalHome.set(menu, toggle.parentElement);
    menu.classList.add('menu-portal');
    (toggle.closest('.modal') || document.body).appendChild(menu);
  });
  document.addEventListener('hidden.bs.dropdown', function (e) {
    const toggle = e.target;
    if (!toggle.matches || !toggle.matches('[data-menu-portal]')) { return; }
    const inst = window.bootstrap && bootstrap.Dropdown.getInstance(toggle);
    const menu = inst && inst._menu;
    if (!menu || !menu.classList.contains('menu-portal')) { return; }
    const home = portalHome.get(menu);
    menu.classList.remove('menu-portal');
    if (home && home.isConnected) { home.appendChild(menu); } else { menu.remove(); }
  });

  return {
    ROOT: ROOT, MONTHS: MONTHS,
    esc: esc, initials: initials, humanSize: humanSize, fileKind: fileKind,
    parseDate: parseDate, ymd: ymd, shortDate: shortDate, time: time, timeRange: timeRange, longDate: longDate, dateTime: dateTime,
    $: $, $$: $$, param: param, setParams: setParams, formData: formData, modal: modal,
    readAsDataURL: readAsDataURL, resizeImage: resizeImage, avatar: avatar,
    toast: toast, initTheme: initTheme, setTheme: setTheme, currentTheme: currentTheme,
    skeleton: skeleton, boot: boot, busy: busy, pause: pause, progressStart: progressStart, progressDone: progressDone,
    hidePageLoader: hidePageLoader,
    requireLogin: requireLogin, renderShell: renderShell, updateUnread: updateUnread
  };
})();
