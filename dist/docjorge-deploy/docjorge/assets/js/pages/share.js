/* Share page: opens a document from a share link. No account needed. */
(function () {
  'use strict';
  const $ = function (s) { return document.querySelector(s); };
  const token = new URLSearchParams(location.search).get('t') || '';

  const PROBLEMS = {
    missing:     ['bi-link-45deg',     'Link not found',        'This link doesn\'t exist. Check that you copied all of it, or ask the sender for a new one.'],
    off:         ['bi-pause-circle',   'Link turned off',       'The owner has turned this link off. Ask them for a new one if you still need the file.'],
    expired:     ['bi-clock-history',  'Link expired',          'This link has expired. Ask the sender for a new one.'],
    unavailable: ['bi-lock',           'File not available',    'This file isn\'t available through a link right now.']
  };

  function show(id) {
    ['#vLoading', '#vProblem', '#vLocked', '#vFile'].forEach(function (v) { $(v).classList.toggle('d-none', v !== id); });
  }
  function problem(key, text) {
    const p = PROBLEMS[key] || PROBLEMS.missing;
    $('#problemIcon').className = 'bi ' + p[0];
    $('#problemTitle').textContent = p[1];
    $('#problemText').textContent = text || p[2];
    show('#vProblem');
  }

  // the owner's name from the portfolio (loaded by store.js anyway)
  Store.ready().then(function () {
    const name = (Store.getProfile().fullName || '').trim();
    if (name) { $('#ownerName').textContent = name; $('#sharedBy').textContent = 'Shared by ' + name; }
  }).catch(function () {});

  function load() {
    if (!/^[a-f0-9]{32}$/.test(token)) { problem('missing'); return; }
    show('#vLoading');
    Store.shareInfo(token).then(function (s) {
      if (s.problem) { problem(s.problem); return; }
      if (s.locked) { show('#vLocked'); $('#sharePw').focus(); return; }
      renderFile(s);
    }).catch(function (err) {
      problem('missing', err.message || 'The link could not be opened. Please try again later.');
    });
  }

  function renderFile(s) {
    const k = App.fileKind(s.ext);
    document.title = s.name + ' · Shared file';
    $('#fileType').textContent = k[0];
    $('#fileType').className = 'file-type file-type-lg bg-' + k[1] + '-soft';
    $('#fileName').textContent = s.name;
    $('#fileMeta').textContent = [App.humanSize(s.size), s.updatedAt ? 'updated ' + App.shortDate(s.updatedAt) : ''].filter(Boolean).join(' · ');

    const viewUrl = Store.shareFileUrl(token, false);
    const dlUrl = Store.shareFileUrl(token, true);
    let actions = '';
    if (s.canPreview) {
      actions += '<a class="btn btn-maroon" href="' + App.esc(viewUrl) + '" target="_blank" rel="noopener noreferrer"><i class="bi bi-eye me-2"></i>Open file</a>';
    }
    if (s.canDownload) {
      actions += '<a class="btn ' + (s.canPreview ? 'btn-light-card' : 'btn-maroon') + '" href="' + App.esc(dlUrl) + '" download><i class="bi bi-download me-2"></i>Download</a>';
    }
    $('#fileActions').innerHTML = actions;

    if (s.isImage) {
      $('#previewImg').src = viewUrl;
      $('#previewImg').alt = s.name;
      $('#previewBox').classList.remove('d-none');
    }

    const notes = [];
    if (!s.canPreview && !s.canDownload) { notes.push('This type of file can\'t be shown in the browser and this link is view-only. Ask the sender for download access.'); }
    else if (!s.canDownload) { notes.push('View only: the owner hasn\'t allowed downloads.'); }
    if (s.expires) { notes.push('This link works until ' + App.parseDate(s.expires).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + '.'); }
    $('#fileNote').textContent = notes.join(' ');
    show('#vFile');
  }

  // ----- password -----
  $('#togglePw').addEventListener('click', function () {
    const pw = $('#sharePw');
    pw.type = pw.type === 'password' ? 'text' : 'password';
    this.innerHTML = pw.type === 'password' ? '<i class="bi bi-eye"></i>' : '<i class="bi bi-eye-slash"></i>';
  });
  $('#vLocked').addEventListener('submit', function (e) {
    e.preventDefault();
    const pw = $('#sharePw');
    const err = $('#pwError');
    if (!pw.value) { pw.focus(); return; }
    err.classList.add('d-none');
    App.busy(this.querySelector('.btn-maroon'), Store.shareUnlock(token, pw.value), 'Checking…').then(load).catch(function (ex) {
      err.querySelector('span').textContent = ex.message || 'That password is not correct.';
      err.classList.remove('d-none');
      pw.value = '';
      pw.focus();
    });
  });

  load();
})();
