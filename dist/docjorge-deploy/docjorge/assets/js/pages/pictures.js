/* Pictures page: albums, photo upload (drag and drop), album view, lightbox. */
Store.page(function () {
  'use strict';
  const me = App.requireLogin();
  const admin = me.role === 'admin';
  const esc = App.esc;

  const state = {
    category: 'all',
    query: '',
    albumId: Number(App.param('album')) || null,
    lightboxIndex: 0
  };

  App.renderShell('pictures', {
    searchPlaceholder: 'Search pictures and albums',
    onSearch: function (q) { state.query = q.toLowerCase(); if (state.albumId) { state.albumId = null; } render(); }
  });
  if (!admin) { App.$$('.admin-only').forEach(function (el) { el.remove(); }); }

  const VIS = {
    public:   { label: 'Public',         pill: 'pill-view',     tiles: ['ph-blue', 'ph-blue-l', 'ph-gold-l'] },
    selected: { label: 'Selected users', pill: 'pill-download', tiles: ['ph-gold', 'ph-gold-l', 'ph-blue-l'] },
    private:  { label: 'Private',        pill: 'pill-private',  tiles: ['ph-rose', 'ph-rose-l', 'ph-sand'] }
  };

  function photosOf(albumId) { return Store.where('photos', function (p) { return p.albumId === albumId; }); }
  function visibleAlbums() {
    return Store.all('albums').filter(Store.albumVisible).sort(function (a, b) { return (a.date || '') < (b.date || '') ? 1 : -1; });
  }

  // ------------------------------------------------------------
  //  Render
  // ------------------------------------------------------------
  function render() {
    App.setParams({ album: state.albumId });
    const album = state.albumId ? Store.find('albums', state.albumId) : null;
    if (album && Store.albumVisible(album)) { renderAlbum(album); } else { state.albumId = null; renderList(); }
  }

  function collage(album) {
    const photos = photosOf(album.id);
    const v = VIS[album.visibility];
    const badge = '<span class="pill album-badge ' + v.pill + '">' + v.label + '</span>';
    function tile(i, cls) {
      const p = photos[i];
      return p ? '<div class="' + cls + '"><img src="' + p.src + '" alt="" loading="lazy"></div>' : '<div class="' + cls + ' ' + v.tiles[i] + '">' + (i === 0 ? '[PHOTO]' : '') + '</div>';
    }
    const extra = photos.length - 2;
    const third = photos[2]
      ? '<div class="more has-img"><img src="' + photos[2].src + '" alt="" loading="lazy">' + (extra > 1 ? '<span>+' + extra + '</span>' : '') + '</div>'
      : '<div class="more ' + v.tiles[2] + '"></div>';
    return '<div class="album-collage" data-open="' + album.id + '">' +
      '<div class="main-ph ' + (photos[0] ? '' : v.tiles[0]) + '">' + badge + (photos[0] ? '<img src="' + photos[0].src + '" alt="" loading="lazy">' : '[PHOTO]') + '</div>' +
      tile(1, '') + third + '</div>';
  }

  function albumMeta(a) {
    const bits = [];
    const where = [a.date ? App.shortDate(a.date) : '', a.location || ''].filter(Boolean).join(' · ');
    if (where) { bits.push('<div><i class="bi bi-geo-alt"></i>' + esc(where) + '</div>'); }
    const ev = a.eventId ? Store.find('events', a.eventId) : null;
    if (ev && Store.eventVisible(ev)) { bits.push('<div><a class="text-muted" href="calendar.html?event=' + ev.id + '"><i class="bi bi-calendar4"></i>Linked to calendar</a></div>'); }
    return bits.join('');
  }

  function renderList() {
    App.$('#listView').classList.remove('d-none');
    App.$('#albumView').classList.add('d-none');
    App.$$('[data-cat]').forEach(function (b) { b.classList.toggle('active', b.dataset.cat === state.category); });

    const albums = visibleAlbums().filter(function (a) {
      if (state.category !== 'all' && a.category !== state.category) { return false; }
      if (!state.query) { return true; }
      const names = photosOf(a.id).map(function (p) { return p.name; }).join(' ');
      return (a.title + ' ' + (a.location || '') + ' ' + names).toLowerCase().indexOf(state.query) !== -1;
    });

    const cards = albums.map(function (a) {
      return '<div class="col-md-6 col-xxl-4"><div class="dj-card album-card h-100">' + collage(a) +
        '<div class="px-2 pt-3 pb-1"><div class="d-flex align-items-center">' +
          '<h3 class="fs-6 fw-700 m-0 text-truncate" role="button" data-open="' + a.id + '">' + esc(a.title) + '</h3>' +
          '<span class="small-xs text-muted ms-2">' + photosOf(a.id).length + ' photos</span>' +
          (admin ? '<div class="dropdown ms-auto"><button class="btn btn-ghost btn-sm" data-bs-toggle="dropdown" aria-label="Album options"><i class="bi bi-three-dots"></i></button>' +
            '<div class="dropdown-menu dropdown-menu-end">' +
              '<button class="dropdown-item" data-open="' + a.id + '"><i class="bi bi-images me-2"></i>Open</button>' +
              '<button class="dropdown-item" data-upload="' + a.id + '"><i class="bi bi-upload me-2"></i>Upload pictures</button>' +
              '<button class="dropdown-item" data-edit-album="' + a.id + '"><i class="bi bi-pencil me-2"></i>Edit</button>' +
              '<button class="dropdown-item text-danger" data-delete-album="' + a.id + '"><i class="bi bi-trash me-2"></i>Delete</button>' +
            '</div></div>' : '') +
        '</div><div class="album-meta mt-2 d-grid gap-1">' + albumMeta(a) + '</div></div></div></div>';
    }).join('');

    const drop = admin ? '<div class="col-md-6 col-xxl-4"><div class="drop-zone" id="dropZone">' +
      '<span class="ichip ichip-lg bg-maroon-soft mb-3"><i class="bi bi-upload"></i></span>' +
      '<div class="fw-700">Drop pictures here</div><div class="small text-muted">or click to upload</div></div></div>' : '';

    App.$('#albumGrid').innerHTML = (cards || '<div class="col-md-6 col-xxl-4"><div class="dj-card empty h-100"><i class="bi bi-images"></i>' +
      (state.query ? 'No albums match your search.' : 'No albums here yet.') + '</div></div>') + drop;
    wireDropZone();
  }

  function renderAlbum(a) {
    App.$('#listView').classList.add('d-none');
    App.$('#albumView').classList.remove('d-none');
    const v = VIS[a.visibility];
    App.$('#albumCrumb').textContent = a.title;
    App.$('#albumTitle').innerHTML = esc(a.title) + ' <span class="pill ' + v.pill + ' align-middle fs-6">' + v.label + '</span>';
    const users = a.visibility === 'selected' && admin
      ? '<div><i class="bi bi-people"></i>Shared with ' + esc(a.userIds.map(function (id) { const u = Store.find('users', id); return u ? u.name : ''; }).filter(Boolean).join(', ') || 'nobody yet') + '</div>' : '';
    App.$('#albumMeta').innerHTML = '<div class="d-flex flex-wrap gap-3">' + albumMeta(a) + users + '</div>';
    document.title = a.title + ' · Pictures · Doc Jorge';

    const photos = photosOf(a.id);
    App.$('#photoGrid').innerHTML = photos.length ? photos.map(function (p, i) {
      return '<div class="col-6 col-md-4 col-xl-3"><div class="photo-thumb" data-photo="' + i + '">' +
        '<img src="' + p.src + '" alt="' + esc(p.name) + '" loading="lazy">' +
        (admin ? '<button class="btn btn-soft btn-sm del" data-delete-photo="' + p.id + '" title="Delete picture"><i class="bi bi-trash"></i></button>' : '') +
        '</div></div>';
    }).join('') : '<div class="col-12"><div class="empty"><i class="bi bi-image"></i>No pictures in this album yet.' +
      (admin ? '<div class="mt-3"><button class="btn btn-maroon btn-sm" data-upload="' + a.id + '"><i class="bi bi-upload me-1"></i>Upload Pictures</button></div>' : '') +
      '</div></div>';
  }

  // ------------------------------------------------------------
  //  Upload
  // ------------------------------------------------------------
  function openUpload(albumId, files) {
    const albums = Store.all('albums');
    if (!albums.length) { App.toast('Create an album first.', 'err'); openAlbumModal(null); return; }
    App.$('#uploadAlbum').innerHTML = albums.map(function (a) {
      return '<option value="' + a.id + '"' + (a.id === (albumId || state.albumId) ? ' selected' : '') + '>' + esc(a.title) + '</option>';
    }).join('');
    const input = App.$('#pictureInput');
    input.value = '';
    if (files && files.length) {
      const dt = new DataTransfer();
      Array.prototype.forEach.call(files, function (f) { dt.items.add(f); });
      input.files = dt.files;
    }
    showNames();
    App.modal('uploadModal').show();
  }
  function showNames() {
    const files = App.$('#pictureInput').files;
    App.$('#pictureNames').textContent = files.length
      ? files.length + ' selected: ' + Array.prototype.map.call(files, function (f) { return f.name; }).join(', ')
      : 'JPG, PNG, GIF or WebP. Pictures are resized to save space.';
  }
  App.$('#pictureInput').addEventListener('change', showNames);

  App.$('#uploadForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const albumId = Number(App.$('#uploadAlbum').value);
    const files = Array.prototype.filter.call(App.$('#pictureInput').files, function (f) { return /^image\//.test(f.type); });
    if (!files.length) { App.toast('Choose at least one picture.', 'err'); return; }
    const btn = App.$('#uploadSubmit');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Uploading…';

    App.progressStart();
    // Pictures are resized in the browser (max 1600 px), then sent 4 at a time
    Promise.all(files.map(function (f) {
      return App.resizeImage(f, 1600, 0.82).then(function (src) { return { name: f.name, src: src }; }).catch(function () { return null; });
    })).then(function (results) {
      const list = results.filter(Boolean);
      const title = Store.find('albums', albumId).title;
      let added = 0;
      let chain = Promise.resolve();
      for (let i = 0; i < list.length; i += 4) {
        const batch = list.slice(i, i + 4);
        chain = chain.then(function () {
          btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Uploading ' + Math.min(added + batch.length, list.length) + ' of ' + list.length + '…';
          return Store.uploadPhotos(albumId, batch).then(function (res) { added += res.added; });
        });
      }
      return chain.then(function () {
        if (added) { Store.log('Uploaded ' + added + ' picture(s)', title); }
        if (list.length < files.length) { App.toast((files.length - list.length) + ' picture(s) could not be read.', 'err'); }
        App.toast(added + ' picture' + (added === 1 ? '' : 's') + ' added.');
        App.modal('uploadModal').hide();
        state.albumId = albumId;
        render();
      });
    }).catch(function () { render(); }).finally(function () {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-upload me-2"></i>Upload';
      App.progressDone();
    });
  });

  function wireDropZone() {
    const zone = App.$('#dropZone');
    if (!zone) { return; }
    zone.addEventListener('click', function () { openUpload(null); });
    ['dragenter', 'dragover'].forEach(function (n) { zone.addEventListener(n, function (e) { e.preventDefault(); zone.classList.add('drag'); }); });
    ['dragleave', 'drop'].forEach(function (n) { zone.addEventListener(n, function (e) { e.preventDefault(); zone.classList.remove('drag'); }); });
    zone.addEventListener('drop', function (e) { if (e.dataTransfer.files.length) { openUpload(null, e.dataTransfer.files); } });
  }

  // ------------------------------------------------------------
  //  Album modal
  // ------------------------------------------------------------
  function openAlbumModal(a) {
    const f = App.$('#albumForm');
    f.reset();
    f.id.value = a ? a.id : '';
    f.title.value = a ? a.title : '';
    f.category.value = a ? a.category : 'meeting';
    f.date.value = a ? a.date || '' : App.ymd(new Date());
    f.location.value = a ? a.location || '' : '';
    f.visibility.value = a ? a.visibility : 'private';
    App.$('#albumEvent').innerHTML = '<option value="">Not linked</option>' +
      Store.all('events').slice().sort(function (x, y) { return x.start < y.start ? 1 : -1; }).map(function (ev) {
        return '<option value="' + ev.id + '"' + (a && a.eventId === ev.id ? ' selected' : '') + '>' + esc(ev.title) + ' · ' + App.shortDate(ev.start) + '</option>';
      }).join('');
    App.$('#albumUsers').innerHTML = Store.where('users', function (u) { return u.role !== 'admin'; }).map(function (u) {
      const on = a && a.userIds.indexOf(u.id) !== -1;
      return '<div class="form-check"><input class="form-check-input" type="checkbox" name="userIds" value="' + u.id + '" id="au' + u.id + '"' + (on ? ' checked' : '') + '>' +
        '<label class="form-check-label small" for="au' + u.id + '">' + esc(u.name) + '</label></div>';
    }).join('') || '<span class="small text-muted">No users yet. Add some in Users and Access.</span>';
    App.$('#albumModalTitle').textContent = a ? 'Edit album' : 'New album';
    App.$('#deleteAlbumBtn').classList.toggle('d-none', !a);
    syncUsersBox();
    App.modal('albumModal').show();
  }
  function syncUsersBox() { App.$('#albumUsersBox').classList.toggle('d-none', App.$('#albumVisibility').value !== 'selected'); }
  App.$('#albumVisibility').addEventListener('change', syncUsersBox);

  // filling the form from a linked event saves typing
  App.$('#albumEvent').addEventListener('change', function (e) {
    const ev = Store.find('events', e.target.value);
    const f = App.$('#albumForm');
    if (!ev) { return; }
    if (!f.title.value) { f.title.value = ev.title; }
    if (!f.location.value) { f.location.value = ev.location || ''; }
    f.date.value = ev.start.slice(0, 10);
  });

  App.$('#albumForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const f = e.target;
    const userIds = App.$$('input[name=userIds]:checked', f).map(function (c) { return Number(c.value); });
    const row = {
      title: f.title.value.trim(), category: f.category.value, date: f.date.value, location: f.location.value.trim(),
      visibility: f.visibility.value, eventId: Number(f.eventId.value) || null,
      userIds: f.visibility.value === 'selected' ? userIds : []
    };
    if (!row.title) { return; }
    if (f.id.value) { row.id = Number(f.id.value); }
    const work = Store.save('albums', row, [row.id ? 'Edited album' : 'Created album', row.title]);
    App.busy(f.querySelector('.modal-footer .btn-maroon'), work, 'Saving…').then(function (saved) {
      App.modal('albumModal').hide();
      App.toast('Album saved.');
      state.albumId = saved.id;
      render();
    });
  });

  /** Resolves true once deleted, false if cancelled. */
  function deleteAlbum(a) {
    const n = photosOf(a.id).length;
    if (!confirm('Delete album "' + a.title + '"' + (n ? ' and its ' + n + ' picture(s)' : '') + '?')) { return Promise.resolve(false); }
    App.progressStart();
    return Store.remove('albums', a.id, ['Deleted album', a.title]).then(function () {
      App.toast('Album deleted.');
      state.albumId = null;
      render();
      return true;
    }).finally(App.progressDone);
  }
  App.$('#deleteAlbumBtn').addEventListener('click', function () {
    const a = Store.find('albums', App.$('#albumForm').id.value);
    if (a) { deleteAlbum(a).then(function (done) { if (done) { App.modal('albumModal').hide(); } }); }
  });

  // ------------------------------------------------------------
  //  Lightbox
  // ------------------------------------------------------------
  function showPhoto(i) {
    const photos = photosOf(state.albumId);
    if (!photos.length) { return; }
    state.lightboxIndex = (i + photos.length) % photos.length;
    const p = photos[state.lightboxIndex];
    App.$('#lightboxImg').src = p.src;
    App.$('#lightboxImg').alt = p.name;
    App.$('#lightboxCaption').textContent = p.name + '  ·  ' + (state.lightboxIndex + 1) + ' of ' + photos.length;
  }
  App.$('#lbPrev').addEventListener('click', function () { showPhoto(state.lightboxIndex - 1); });
  App.$('#lbNext').addEventListener('click', function () { showPhoto(state.lightboxIndex + 1); });
  document.addEventListener('keydown', function (e) {
    if (!App.$('#lightbox').classList.contains('show')) { return; }
    if (e.key === 'ArrowLeft') { showPhoto(state.lightboxIndex - 1); }
    if (e.key === 'ArrowRight') { showPhoto(state.lightboxIndex + 1); }
  });

  // ------------------------------------------------------------
  //  Clicks
  // ------------------------------------------------------------
  document.addEventListener('click', function (e) {
    let el;
    if ((el = e.target.closest('[data-delete-photo]'))) {
      e.stopPropagation();
      if (!confirm('Delete this picture?')) { return; }
      App.progressStart();
      Store.remove('photos', el.dataset.deletePhoto, ['Deleted picture', Store.find('albums', state.albumId).title])
        .then(render).finally(App.progressDone);
      return;
    }
    if ((el = e.target.closest('[data-photo]'))) { showPhoto(Number(el.dataset.photo)); App.modal('lightbox').show(); return; }
    if ((el = e.target.closest('[data-open]'))) { state.albumId = Number(el.dataset.open); render(); window.scrollTo(0, 0); return; }
    if ((el = e.target.closest('[data-upload]'))) { openUpload(Number(el.dataset.upload) || null); return; }
    if ((el = e.target.closest('[data-edit-album]'))) { openAlbumModal(Store.find('albums', el.dataset.editAlbum)); return; }
    if ((el = e.target.closest('[data-delete-album]'))) { deleteAlbum(Store.find('albums', el.dataset.deleteAlbum)); return; }
    if ((el = e.target.closest('[data-back]'))) { e.preventDefault(); state.albumId = null; render(); return; }
    if ((el = e.target.closest('[data-cat]'))) { state.category = el.dataset.cat; render(); }
  });

  if (admin) {
    App.$('#newAlbumBtn').addEventListener('click', function () { openAlbumModal(null); });
    App.$('#editAlbumBtn').addEventListener('click', function () { openAlbumModal(Store.find('albums', state.albumId)); });
    App.$('#albumUploadBtn').addEventListener('click', function () { openUpload(state.albumId); });
  }

  App.boot(render, { '#albumGrid': ['albums', 3] });
});
