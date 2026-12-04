/* Calendar page: month / week / day views, schedule details, add/edit/delete. */
Store.page(function () {
  'use strict';
  const me = App.requireLogin();
  const admin = me.role === 'admin';
  const esc = App.esc;
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const startEvent = Store.find('events', App.param('event'));
  const state = {
    view: ['month', 'week', 'day'].indexOf(App.param('view')) !== -1 ? App.param('view') : 'month',
    date: startEvent ? App.parseDate(startEvent.start) : (App.param('date') ? App.parseDate(App.param('date')) : new Date()),
    eventId: startEvent && Store.eventVisible(startEvent) ? startEvent.id : null,
    query: ''
  };
  state.date.setHours(0, 0, 0, 0);

  App.renderShell('calendar', {
    searchPlaceholder: 'Search schedules',
    onSearch: function (q) { state.query = q.toLowerCase(); render(); }
  });
  if (!admin) { App.$$('.admin-only').forEach(function (el) { el.remove(); }); }

  // ------------------------------------------------------------
  //  Data helpers
  // ------------------------------------------------------------
  function visibleEvents() {
    return Store.all('events').filter(function (e) {
      if (!Store.eventVisible(e)) { return false; }
      if (!state.query) { return true; }
      return (e.title + ' ' + (e.location || '') + ' ' + (e.description || '')).toLowerCase().indexOf(state.query) !== -1;
    }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
  }
  function eventsOn(day, list) {
    const key = App.ymd(day);
    return list.filter(function (e) { return e.start.slice(0, 10) === key; });
  }
  function sameDay(a, b) { return App.ymd(a) === App.ymd(b); }
  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

  // ----- photos: kept in the album(s) linked to a schedule -----
  function albumsFor(ev) { return Store.where('albums', function (a) { return a.eventId === ev.id && Store.albumVisible(a); }); }
  function photosFor(ev) {
    const ids = albumsFor(ev).map(function (a) { return a.id; });
    return Store.where('photos', function (p) { return ids.indexOf(p.albumId) !== -1; });
  }
  const camera = function (e) { return photosFor(e).length ? '<i class="bi bi-camera-fill ev-cam" title="Has photos"></i>' : ''; };

  function chip(e, extra) {
    return '<button class="cal-ev ev-' + esc(e.color) + ' ' + (extra || '') + '" data-event="' + e.id + '" title="' + esc(e.title) + '">' + camera(e) + esc(e.title) + '</button>';
  }

  // ------------------------------------------------------------
  //  Render
  // ------------------------------------------------------------
  function render() {
    App.setParams({ date: App.ymd(state.date), view: state.view === 'month' ? null : state.view, event: state.eventId });
    App.$$('[data-cal-view]').forEach(function (b) { b.classList.toggle('active', b.dataset.calView === state.view); });
    const list = visibleEvents();
    renderTitle();
    if (state.view === 'month') { renderMonth(list); }
    if (state.view === 'week') { renderWeek(list); }
    if (state.view === 'day') { renderDay(list); }
    renderDetail(list);
    renderSideList(list);
  }

  function renderTitle() {
    const d = state.date;
    let main = App.MONTHS[d.getMonth()];
    if (state.view === 'week') {
      const s = addDays(d, -d.getDay());
      const e = addDays(s, 6);
      main = App.MONTHS[s.getMonth()].slice(0, 3) + ' ' + s.getDate() + ' to ' +
        (s.getMonth() !== e.getMonth() ? App.MONTHS[e.getMonth()].slice(0, 3) + ' ' : '') + e.getDate();
    }
    if (state.view === 'day') {
      main = d.toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric' });
    }
    App.$('#calTitle').innerHTML = esc(main) + ' <span class="serif-i">' + d.getFullYear() + '</span>';
  }

  function renderMonth(list) {
    const y = state.date.getFullYear();
    const m = state.date.getMonth();
    const first = new Date(y, m, 1);
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const today = new Date();
    let html = '<div class="cal-grid">' + DAYS.map(function (d) { return '<div class="cal-head">' + d + '</div>'; }).join('');

    for (let i = 0; i < first.getDay(); i++) { html += '<div class="cal-day blank"></div>'; }
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(y, m, day);
      const evs = eventsOn(date, list);
      const cls = ['cal-day'];
      if (sameDay(date, today)) { cls.push('today'); }
      if (sameDay(date, state.date)) { cls.push('selected'); }
      html += '<div class="' + cls.join(' ') + '" data-day="' + App.ymd(date) + '">' +
        '<span class="num">' + day + '</span>' +
        evs.slice(0, 2).map(function (e) { return chip(e); }).join('') +
        (evs.length > 2 ? '<span class="small-xs text-muted">+' + (evs.length - 2) + ' more</span>' : '') +
        '</div>';
    }
    const cells = first.getDay() + daysInMonth;
    for (let i = cells; i % 7 !== 0; i++) { html += '<div class="cal-day blank"></div>'; }
    App.$('#calBody').innerHTML = html + '</div>';
  }

  function renderWeek(list) {
    const start = addDays(state.date, -state.date.getDay());
    const today = new Date();
    let html = '<div class="cal-grid">';
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      html += '<div class="cal-head">' + DAYS[i] + ' <b class="' + (sameDay(d, state.date) ? 'text-maroon' : '') + '">' + d.getDate() + '</b></div>';
    }
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      const evs = eventsOn(d, list);
      html += '<div class="week-col' + (sameDay(d, today) ? ' today' : '') + '" data-day="' + App.ymd(d) + '">' +
        evs.map(function (e) {
          return '<button class="cal-ev ev-' + esc(e.color) + '" data-event="' + e.id + '"><div>' + camera(e) + esc(e.title) + '</div>' +
            '<div class="small-xs fw-500 opacity-75">' + App.time(e.start) + '</div></button>';
        }).join('') + '</div>';
    }
    App.$('#calBody').innerHTML = html + '</div>';
  }

  function renderDay(list) {
    const evs = eventsOn(state.date, list);
    App.$('#calBody').innerHTML = evs.length ? '<div class="d-grid gap-2">' + evs.map(function (e) {
      return '<div class="dj-tile d-flex align-items-center gap-3" role="button" data-event="' + e.id + '">' +
        '<div class="text-center" style="width:80px"><div class="fw-700">' + App.time(e.start) + '</div><div class="small-xs text-muted">' + App.time(e.end) + '</div></div>' +
        '<div class="ev-accent ' + esc(e.color) + ' flex-grow-1"><div class="fw-700">' + esc(e.title) + (photosFor(e).length ? ' <i class="bi bi-camera-fill text-muted small" title="' + photosFor(e).length + ' photos"></i>' : '') + '</div>' +
        '<div class="small text-muted">' + esc(e.location || '') + '</div></div>' +
        '<span class="pill ' + (e.visibility === 'public' ? 'pill-view' : 'pill-private') + '">' + (e.visibility === 'public' ? 'Public' : 'Private') + '</span></div>';
    }).join('') + '</div>'
      : '<div class="empty"><i class="bi bi-calendar4-week"></i>Nothing scheduled on this day.' +
        (admin ? '<div class="mt-3"><button class="btn btn-maroon btn-sm" data-add-on="' + App.ymd(state.date) + '"><i class="bi bi-plus-lg me-1"></i>Add Schedule</button></div>' : '') + '</div>';
  }

  function renderDetail(list) {
    let ev = state.eventId ? list.find(function (e) { return e.id === state.eventId; }) : null;
    if (!ev) { ev = eventsOn(state.date, list)[0] || null; }
    const box = App.$('#eventDetail');
    if (!ev) {
      box.innerHTML = '<div class="eyebrow mb-2">' + esc(App.longDate(App.ymd(state.date))) + '</div>' +
        '<div class="empty py-3"><i class="bi bi-calendar4"></i>No schedule on this day.' +
        (admin ? '<div class="mt-3"><button class="btn btn-maroon btn-sm" data-add-on="' + App.ymd(state.date) + '"><i class="bi bi-plus-lg me-1"></i>Add Schedule</button></div>' : '') +
        '</div>';
      return;
    }
    const linked = albumsFor(ev);
    shownEventId = ev.id;   // the schedule whose photos the viewer steps through
    box.innerHTML =
      '<div class="eyebrow mb-2">' + esc(App.longDate(ev.start)) + '</div>' +
      '<h2 class="fs-4 fw-700 ev-accent ' + esc(ev.color) + ' mb-3">' + esc(ev.title) + '</h2>' +
      '<div class="d-grid gap-2 small mb-3">' +
        '<div><i class="bi bi-clock text-maroon me-2"></i>' + esc(App.timeRange(ev.start, ev.end)) + '</div>' +
        (ev.location ? '<div><i class="bi bi-geo-alt text-maroon me-2"></i><a href="' + esc(PlaceSearch.mapUrl(ev.location)) + '" target="_blank" rel="noopener" title="Open in map">' + esc(ev.location) + ' <i class="bi bi-box-arrow-up-right small"></i></a></div>' : '') +
        '<div><i class="bi bi-eye text-maroon me-2"></i><span class="pill no-dot ' + (ev.visibility === 'public' ? 'pill-view' : 'pill-private') + '">' + (ev.visibility === 'public' ? 'Public' : 'Private') + '</span></div>' +
      '</div>' +
      (ev.description ? '<div class="dj-tile small mb-3" style="white-space:pre-line">' + esc(ev.description) + '</div>' : '') +
      photosSection(ev, linked) +
      (admin ? '<div class="row g-2"><div class="col-6"><button class="btn btn-maroon w-100" data-edit="' + ev.id + '">Edit</button></div>' +
               '<div class="col-6"><button class="btn btn-soft w-100" data-delete="' + ev.id + '">Delete</button></div></div>' : '');
  }

  /** Thumbnails of the schedule's photos, with "Add photos" for admins (also a drop target). */
  function photosSection(ev, linked) {
    const photos = photosFor(ev);
    if (!photos.length && !admin) { return ''; }
    const MAX = admin ? 5 : 6;   // admins get the "+" tile as the 6th, so the grid stays 2 neat rows
    const shown = photos.slice(0, MAX);
    const more = photos.length - MAX;
    const albumLink = linked.length === 1
      ? '<a class="small-xs text-muted ms-auto" href="pictures.html?album=' + linked[0].id + '">Open album <i class="bi bi-arrow-right"></i></a>'
      : '';
    return '<div class="ev-photos mb-3" data-photo-drop>' +
      '<div class="d-flex align-items-center mb-2"><span class="small fw-700"><i class="bi bi-camera text-maroon me-2"></i>Photos' +
        (photos.length ? ' <span class="text-muted fw-normal">(' + photos.length + ')</span>' : '') + '</span>' + albumLink + '</div>' +
      (photos.length
        ? '<div class="ev-photo-grid">' + shown.map(function (p, i) {
            const last = i === MAX - 1 && more > 0;
            return '<button class="ev-thumb" data-ev-photo="' + i + '" aria-label="View ' + esc(p.name) + '">' +
              '<img src="' + esc(p.src) + '" alt="" loading="lazy">' + (last ? '<span class="ev-more">+' + (more + 1) + '</span>' : '') + '</button>';
          }).join('') +
          (admin ? '<button class="ev-thumb ev-add" data-add-photos="' + ev.id + '" title="Add photos"><i class="bi bi-plus-lg"></i></button>' : '') +
          '</div>'
        : '<button class="ev-photo-empty" data-add-photos="' + ev.id + '"><i class="bi bi-camera d-block mb-1"></i>Add photos<span class="d-block small-xs text-muted">or drop them here</span></button>') +
    '</div>';
  }

  function renderSideList(list) {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const items = state.query ? list : list.filter(function (e) { return App.parseDate(e.start) >= now; }).slice(0, 5);
    App.$('#sideListTitle').textContent = state.query ? 'Search results' : 'Upcoming';
    const tones = { blue: 'bg-blue-soft', gold: 'bg-gold-soft', maroon: 'bg-maroon-soft' };
    App.$('#upcomingList').innerHTML = items.length ? items.map(function (e) {
      const d = App.parseDate(e.start);
      return '<a href="#" class="d-flex align-items-center gap-3 text-reset" data-event="' + e.id + '">' +
        '<div class="date-chip ' + tones[e.color] + '"><div class="m">' + App.MONTHS[d.getMonth()].slice(0, 3).toUpperCase() + '</div><div class="d">' + d.getDate() + '</div></div>' +
        '<div class="lh-sm min-w-0"><div class="fw-700 small text-truncate">' + esc(e.title) + '</div><div class="small-xs text-muted">' + esc(App.timeRange(e.start, e.end)) + '</div></div></a>';
    }).join('') : '<div class="small text-muted">' + (state.query ? 'No schedules match your search.' : 'Nothing coming up.') + '</div>';
  }

  // ------------------------------------------------------------
  //  Photos
  // ------------------------------------------------------------
  let shownEventId = null;
  let lightboxIndex = 0;
  const IMAGE = /^image\/(jpeg|png|gif|webp)$/;

  /** The schedule's album, created the first time photos are added (same title, date, place, visibility). */
  function albumFor(ev) {
    const existing = Store.where('albums', function (a) { return a.eventId === ev.id; })[0];
    if (existing) { return Promise.resolve(existing); }
    return Store.save('albums', {
      title: ev.title, category: 'other', date: ev.start.slice(0, 10), location: ev.location || '',
      visibility: ev.visibility === 'public' ? 'public' : 'private', eventId: ev.id, userIds: []
    }, ['Created album', ev.title]);
  }

  /** Resizes and uploads pictures into the schedule's album. Resolves with how many were added. */
  function addPhotos(ev, fileList) {
    const files = Array.prototype.filter.call(fileList || [], function (f) { return IMAGE.test(f.type); });
    const skipped = (fileList ? fileList.length : 0) - files.length;
    if (!files.length) {
      if (skipped) { App.toast('Only JPG, PNG, GIF or WebP pictures can be added.', 'err'); }
      return Promise.resolve(0);
    }
    App.progressStart();
    const label = App.$('[data-add-photos="' + ev.id + '"]');
    if (label) { label.classList.add('is-loading'); label.disabled = true; }
    let added = 0;
    return albumFor(ev).then(function (album) {
      return Promise.all(files.map(function (f) {
        return App.resizeImage(f, 1600, 0.82).then(function (src) { return { name: f.name, src: src }; }).catch(function () { return null; });
      })).then(function (list) {
        list = list.filter(Boolean);
        let chain = Promise.resolve();
        for (let i = 0; i < list.length; i += 4) {
          const batch = list.slice(i, i + 4);
          chain = chain.then(function () { return Store.uploadPhotos(album.id, batch).then(function (res) { added += res.added; }); });
        }
        return chain.then(function () {
          if (added) { Store.log('Added ' + added + ' photo(s) to schedule', ev.title); }
          const bad = skipped + (files.length - list.length);
          App.toast(added + ' photo' + (added === 1 ? '' : 's') + ' added to "' + ev.title + '".');
          if (bad) { App.toast(bad + ' file(s) were not pictures and were skipped.', 'err'); }
          return added;
        });
      });
    }).catch(function () { return added; }).finally(function () {
      App.progressDone();
      render();
    });
  }

  function showPhoto(i) {
    const ev = Store.find('events', shownEventId);
    const photos = ev ? photosFor(ev) : [];
    if (!photos.length) { return; }
    lightboxIndex = (i + photos.length) % photos.length;
    const p = photos[lightboxIndex];
    App.$('#calLightboxImg').src = p.src;
    App.$('#calLightboxImg').alt = p.name;
    App.$('#calLightboxCaption').textContent = ev.title + '  ·  ' + (lightboxIndex + 1) + ' of ' + photos.length;
    App.$('#calLbPrev').disabled = App.$('#calLbNext').disabled = photos.length < 2;
  }
  App.$('#calLbPrev').addEventListener('click', function () { showPhoto(lightboxIndex - 1); });
  App.$('#calLbNext').addEventListener('click', function () { showPhoto(lightboxIndex + 1); });
  document.addEventListener('keydown', function (e) {
    if (!App.$('#calLightbox').classList.contains('show')) { return; }
    if (e.key === 'ArrowLeft') { showPhoto(lightboxIndex - 1); }
    if (e.key === 'ArrowRight') { showPhoto(lightboxIndex + 1); }
  });

  // "Add photos" opens the picker; the chosen pictures go to that schedule
  let pickFor = null;
  App.$('#addPhotosInput').addEventListener('change', function () {
    const ev = Store.find('events', pickFor);
    if (ev && this.files.length) { addPhotos(ev, this.files); }
    this.value = '';
  });

  // drop pictures from the computer onto a schedule's photo area
  if (admin) {
    document.addEventListener('dragover', function (e) {
      const zone = e.target.closest && e.target.closest('[data-photo-drop]');
      if (!zone || !e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1) { return; }
      e.preventDefault();
      zone.classList.add('is-over');
    });
    document.addEventListener('dragleave', function (e) {
      const zone = e.target.closest && e.target.closest('[data-photo-drop]');
      if (zone && !zone.contains(e.relatedTarget)) { zone.classList.remove('is-over'); }
    });
    document.addEventListener('drop', function (e) {
      const zone = e.target.closest && e.target.closest('[data-photo-drop]');
      if (!zone) { return; }
      e.preventDefault();
      zone.classList.remove('is-over');
      const ev = Store.find('events', shownEventId);
      if (ev && e.dataTransfer.files.length) { addPhotos(ev, e.dataTransfer.files); }
    });
  }

  // ------------------------------------------------------------
  //  Modal
  // ------------------------------------------------------------
  function openModal(ev, dateStr) {
    const f = App.$('#eventForm');
    f.reset();
    f.id.value = ev ? ev.id : '';
    f.title.value = ev ? ev.title : '';
    f.date.value = ev ? ev.start.slice(0, 10) : (dateStr || App.ymd(state.date));
    f.startTime.value = ev ? ev.start.slice(11, 16) : '09:00';
    f.endTime.value = ev ? ev.end.slice(11, 16) : '10:00';
    f.location.value = ev ? ev.location || '' : '';
    f.visibility.value = ev ? ev.visibility : 'public';
    f.color.value = ev ? ev.color : 'blue';
    f.description.value = ev ? ev.description || '' : '';
    App.$('#eventModalTitle').textContent = ev ? 'Edit schedule' : 'Add schedule';
    const have = ev ? photosFor(ev).length : 0;
    App.$('#eventPhotosNote').textContent = (have ? 'This schedule has ' + have + ' photo' + (have === 1 ? '' : 's') + '. New ones are added to them. ' : '') +
      'JPG, PNG, GIF or WebP. They\'re resized to save space.';
    App.modal('eventModal').show();
  }

  App.$('#eventForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const f = e.target;
    if (f.endTime.value <= f.startTime.value) { App.toast('End time must be after the start time.', 'err'); return; }
    const row = {
      title: f.title.value.trim(),
      start: f.date.value + 'T' + f.startTime.value,
      end: f.date.value + 'T' + f.endTime.value,
      location: f.location.value.trim(),
      visibility: f.visibility.value,
      color: f.color.value,
      description: f.description.value.trim()
    };
    if (f.id.value) { row.id = Number(f.id.value); }
    const work = Store.save('events', row, [row.id ? 'Edited schedule' : 'Added schedule', row.title]);
    const photos = Array.prototype.slice.call(App.$('#eventPhotos').files);
    App.busy(f.querySelector('.modal-footer .btn-maroon'), work, 'Saving…').then(function (saved) {
      App.modal('eventModal').hide();
      App.toast('Schedule saved.');
      state.eventId = saved.id;
      state.date = App.parseDate(row.start.slice(0, 10));
      render();
      if (photos.length) { addPhotos(saved, photos); }   // photos chosen in the form go to this schedule
    });
  });

  // ------------------------------------------------------------
  //  Events
  // ------------------------------------------------------------
  document.addEventListener('click', function (e) {
    let el;
    if ((el = e.target.closest('[data-ev-photo]'))) { showPhoto(Number(el.dataset.evPhoto)); App.modal('calLightbox').show(); return; }
    if ((el = e.target.closest('[data-add-photos]'))) { pickFor = Number(el.dataset.addPhotos); App.$('#addPhotosInput').click(); return; }
    if ((el = e.target.closest('[data-event]'))) {
      e.preventDefault();
      const ev = Store.find('events', el.dataset.event);
      state.eventId = ev.id;
      state.date = App.parseDate(ev.start.slice(0, 10));
      render();
      return;
    }
    if ((el = e.target.closest('[data-day]'))) {
      state.date = App.parseDate(el.dataset.day);
      state.eventId = null;
      render();
      return;
    }
    if ((el = e.target.closest('[data-edit]'))) { openModal(Store.find('events', el.dataset.edit)); return; }
    if ((el = e.target.closest('[data-add-on]'))) { openModal(null, el.dataset.addOn); return; }
    if ((el = e.target.closest('[data-delete]'))) {
      const ev = Store.find('events', el.dataset.delete);
      if (!confirm('Delete "' + ev.title + '"?')) { return; }
      // albums linked to it stay, just unlinked (the database does that)
      App.busy(el, Store.remove('events', ev.id, ['Deleted schedule', ev.title]), 'Deleting…').then(function () {
        App.toast('Schedule deleted.');
        state.eventId = null;
        render();
      });
      return;
    }
    if ((el = e.target.closest('[data-cal-view]'))) { state.view = el.dataset.calView; render(); }
  });

  function step(dir) {
    const d = state.date;
    if (state.view === 'month') { state.date = new Date(d.getFullYear(), d.getMonth() + dir, 1); }
    if (state.view === 'week') { state.date = addDays(d, 7 * dir); }
    if (state.view === 'day') { state.date = addDays(d, dir); }
    state.eventId = null;
    render();
  }
  App.$('#prevBtn').addEventListener('click', function () { step(-1); });
  App.$('#nextBtn').addEventListener('click', function () { step(1); });
  App.$('#todayBtn').addEventListener('click', function () { state.date = new Date(); state.date.setHours(0, 0, 0, 0); state.eventId = null; render(); });
  const addBtn = App.$('#addBtn');
  if (addBtn) { addBtn.addEventListener('click', function () { openModal(null); }); }

  App.boot(render, {
    '#calBody':      ['calendar'],
    '#eventDetail':  ['text', 5],
    '#upcomingList': ['list', 3]
  });
});
