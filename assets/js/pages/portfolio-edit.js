/* Portfolio editor: profile details + editable lists for the public page. */
Store.page(function () {
  'use strict';
  App.requireLogin({ admin: true });
  const esc = App.esc;
  App.renderShell('portfolio', { searchPlaceholder: 'Search documents, events, pictures' });

  // ------------------------------------------------------------
  //  Profile
  // ------------------------------------------------------------
  const form = App.$('#profileForm');
  let photo = null;

  function fillProfile() {
    const profile = Store.getProfile();
    photo = profile.photo || null;
    Array.prototype.forEach.call(form.elements, function (el) {
      if (el.name) { el.value = profile[el.name] || ''; }
    });
    drawPhotos();
  }

  function drawPhotos() {
    App.$('#photoPreview').innerHTML = photo ? '<img src="' + photo + '" alt="Portrait">' : '<i class="bi bi-person" style="font-size:4rem;opacity:.45"></i>';
    App.$('#removePhoto').classList.toggle('d-none', !photo);
  }
  App.$('#photoInput').addEventListener('change', function (e) {
    const f = e.target.files[0];
    if (!f) { return; }
    App.resizeImage(f, 800, 0.82).then(function (src) { photo = src; drawPhotos(); App.toast('Photo ready. Click "Save profile" to keep it.'); });
  });
  App.$('#removePhoto').addEventListener('click', function () { photo = null; drawPhotos(); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    const patch = { photo: photo };   // the old About photo is no longer used; it is left as it was
    Array.prototype.forEach.call(form.elements, function (el) { if (el.name) { patch[el.name] = el.value.trim(); } });
    App.busy(form.querySelector('.btn-maroon'), Store.setProfile(patch), 'Saving…').then(function () {
      App.toast('Profile saved.'); fillProfile();   // reload so photos point at the saved copies
    });
  });

  // ------------------------------------------------------------
  //  List editors (education, experience, credentials, publications)
  // ------------------------------------------------------------
  const LISTS = {
    education: {
      title: 'Education', icon: 'bi-mortarboard', tone: 'blue', add: 'Add degree',
      fields: [
        { key: 'degree', label: 'Degree', col: 'col-md-5' },
        { key: 'school', label: 'University', col: 'col-md-5' },
        { key: 'year', label: 'Year', col: 'col-md-2' }
      ]
    },
    experience: {
      title: 'Experience', icon: 'bi-briefcase', tone: 'gold', add: 'Add position',
      fields: [
        { key: 'position', label: 'Position', col: 'col-md-6' },
        { key: 'institution', label: 'Institution', col: 'col-md-6' },
        { key: 'startYear', label: 'From', col: 'col-6 col-md-3' },
        { key: 'endYear', label: 'To (blank = Present)', col: 'col-6 col-md-4' }
      ]
    },
    credentials: {
      title: 'Achievements and Credentials', icon: 'bi-award', tone: 'maroon', add: 'Add credential',
      fields: [
        { key: 'type', label: 'Type', col: 'col-md-3', options: { award: 'Award', license: 'License', certificate: 'Certificate', recognition: 'Recognition' } },
        { key: 'name', label: 'Name', col: 'col-md-9' },
        { key: 'issuer', label: 'Given by / issuer', col: 'col-md-8' },
        { key: 'year', label: 'Year', col: 'col-md-4' }
      ]
    },
    publications: {
      title: 'Publications and Projects', icon: 'bi-book', tone: 'blue', add: 'Add publication',
      fields: [
        { key: 'title', label: 'Title', col: 'col-md-9' },
        { key: 'authors', label: 'Authors (e.g. Dela Cruz, J., & Santos, M.)', col: 'col-12' },
        { key: 'type', label: 'Type', col: 'col-md-3', options: { research: 'Research paper', article: 'Journal article', chapter: 'Book chapter', book: 'Book', conference: 'Conference paper', project: 'Project' } },
        { key: 'venue', label: 'Journal, publisher, conference or funding agency', col: 'col-md-8' },
        { key: 'year', label: 'Year', col: 'col-md-4' },
        { key: 'url', label: 'Link (optional)', col: 'col-12' }
      ]
    }
  };

  function fieldHtml(f, value) {
    const v = value == null ? '' : value;
    const input = f.options
      ? '<select class="form-select form-select-sm" data-k="' + f.key + '">' + Object.keys(f.options).map(function (o) {
          return '<option value="' + o + '"' + (o === v ? ' selected' : '') + '>' + f.options[o] + '</option>';
        }).join('') + '</select>'
      : '<input class="form-control form-control-sm" data-k="' + f.key + '" value="' + esc(v) + '">';
    return '<div class="' + f.col + '"><label class="form-label small-xs mb-1">' + f.label + '</label>' + input + '</div>';
  }

  function itemHtml(cfg, item) {
    return '<div class="dj-tile mb-2" data-item data-id="' + (item.id || '') + '">' +
      '<div class="row g-2">' + cfg.fields.map(function (f) { return fieldHtml(f, item[f.key]); }).join('') + '</div>' +
      '<div class="d-flex gap-1 justify-content-end mt-2">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-move="-1" title="Move up"><i class="bi bi-arrow-up"></i></button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-move="1" title="Move down"><i class="bi bi-arrow-down"></i></button>' +
        '<button type="button" class="btn btn-ghost btn-sm text-maroon" data-remove title="Remove"><i class="bi bi-trash"></i></button>' +
      '</div></div>';
  }

  function renderList(name) {
    const cfg = LISTS[name];
    const box = App.$('[data-list="' + name + '"]');
    box.innerHTML =
      '<div class="d-flex align-items-center gap-2 mb-3"><span class="ichip ichip-sm bg-' + cfg.tone + '-soft"><i class="bi ' + cfg.icon + '"></i></span>' +
        '<h2 class="card-title-lg">' + cfg.title + '</h2></div>' +
      '<div data-items>' + Store.all(name).map(function (it) { return itemHtml(cfg, it); }).join('') + '</div>' +
      '<div class="d-flex gap-2 mt-3">' +
        '<button type="button" class="btn btn-light-card btn-sm" data-add><i class="bi bi-plus-lg me-1"></i>' + cfg.add + '</button>' +
        '<button type="button" class="btn btn-maroon btn-sm ms-auto" data-save>Save ' + cfg.title.split(' ')[0].toLowerCase() + '</button>' +
      '</div>';
  }

  Object.keys(LISTS).forEach(function (name) {
    const box = App.$('[data-list="' + name + '"]');
    const cfg = LISTS[name];
    box.addEventListener('click', function (e) {
      const item = e.target.closest('[data-item]');
      if (e.target.closest('[data-add]')) {
        const blank = {};
        cfg.fields.forEach(function (f) { blank[f.key] = f.options ? Object.keys(f.options)[0] : ''; });
        App.$('[data-items]', box).insertAdjacentHTML('beforeend', itemHtml(cfg, blank));
        const inputs = App.$$('[data-item]:last-child input', box);
        if (inputs[0]) { inputs[0].focus(); }
      }
      if (e.target.closest('[data-remove]') && item) { item.remove(); }
      const mv = e.target.closest('[data-move]');
      if (mv && item) {
        if (mv.dataset.move === '-1' && item.previousElementSibling) { item.parentNode.insertBefore(item, item.previousElementSibling); }
        if (mv.dataset.move === '1' && item.nextElementSibling) { item.parentNode.insertBefore(item.nextElementSibling, item); }
      }
      const saveBtn = e.target.closest('[data-save]');
      if (saveBtn) {
        const rows = App.$$('[data-item]', box).map(function (el) {
          const row = { id: Number(el.dataset.id) || 0 };
          App.$$('[data-k]', el).forEach(function (inp) { row[inp.dataset.k] = inp.value.trim(); });
          return row;
        }).filter(function (r) { return r[cfg.fields[0].key] || r[cfg.fields[1].key]; });   // skip empty rows
        App.busy(saveBtn, Store.replaceAll(name, rows), 'Saving…').then(function () {
          App.toast(cfg.title + ' saved.');   // the server logs the change
          renderList(name);
        });
      }
    });
  });

  // ------------------------------------------------------------
  //  Load
  // ------------------------------------------------------------
  const placeholders = {};
  Object.keys(LISTS).forEach(function (name) { placeholders['[data-list="' + name + '"]'] = ['tiles', 3]; });
  App.boot(function () {
    fillProfile();
    Object.keys(LISTS).forEach(renderList);
  }, placeholders);
});
