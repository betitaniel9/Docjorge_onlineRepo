/* Public portfolio (index.html): fills the "book" layout from the database. */
(function () {
  'use strict';
  const esc = App.esc;
  const EMPTY = '<p class="empty-note mb-0">Nothing added yet.</p>';
  // short label shown in the pill next to each reference
  const PUB_PILL = { research: 'Journal', article: 'Journal', chapter: 'Book', book: 'Book', conference: 'Conference', project: 'Project' };

  // ---------- theme toggle (ripple from the button) ----------
  const themeBtn = App.$('#themeBtn');
  function syncIcon() {
    themeBtn.innerHTML = App.currentTheme() === 'dark' ? '<i class="bi bi-sun"></i>' : '<i class="bi bi-moon"></i>';
  }
  themeBtn.addEventListener('click', function () {
    App.setTheme(App.currentTheme() === 'dark' ? 'light' : 'dark', themeBtn);
  });
  document.addEventListener('themechange', syncIcon);
  syncIcon();

  // close the mobile menu after picking a section
  App.$$('#pubNav .nav-link').forEach(function (a) {
    a.addEventListener('click', function () {
      const c = bootstrap.Collapse.getInstance(App.$('#pubNav'));
      if (c) { c.hide(); }
    });
  });
  App.$('#year').textContent = new Date().getFullYear();

  // "*word*" becomes an italic accent word
  function accent(text) { return esc(text).replace(/\*([^*]+)\*/g, '<em>$1</em>'); }

  // gold medal with ribbon; ribbon colour depends on the kind of honor
  function medal(type) {
    const ribbon = (type === 'license' || type === 'certificate') ? '#A8CBEA' : '#7B1E2E';
    return '<svg class="medal" viewBox="0 0 80 100" aria-hidden="true">' +
      '<path d="M26 52 L18 92 L28 84 L36 94 L42 56 Z" fill="' + ribbon + '"/>' +
      '<path d="M54 52 L62 92 L52 84 L44 94 L38 56 Z" fill="' + ribbon + '" opacity=".85"/>' +
      '<circle cx="40" cy="36" r="30" fill="#C59B3E"/>' +
      '<circle cx="40" cy="36" r="23" fill="#B0872F"/>' +
      '<circle cx="40" cy="36" r="19.5" fill="none" stroke="#F4EAD0" stroke-width="1.2" stroke-dasharray="2 2.5"/>' +
      '<path d="M40 24 l3.6 7.6 8.3 1 -6.1 5.7 1.6 8.2 -7.4 -4.1 -7.4 4.1 1.6 -8.2 -6.1 -5.7 8.3 -1z" fill="#F5EFE1"/></svg>';
  }

  // ---------- content (waits for the data, skeletons meanwhile) ----------
  App.boot(render, {
    '#pubList':   ['rows', 3],
    '#eduList':   ['text', 3],
    '#expList':   ['text', 3],
    '#honorGrid': ['text', 3]
  });

  function render() {
    if (Store.currentUser()) {   // already logged in: the button goes to the dashboard
      const b = App.$('#adminBtn');
      b.textContent = 'Dashboard';
      b.href = 'pages/documents.html';
    }
    const p = Store.getProfile();
    App.$$('[data-p]').forEach(function (el) { el.textContent = p[el.dataset.p] || ''; });
    App.$('[data-p="intro"]').classList.toggle('d-none', !p.intro);

    // ----- name: last word in italic maroon on its own line -----
    const name = (p.fullName || 'Doc Jorge').trim();
    const words = name.split(/\s+/);
    const last = words.length > 1 ? words.pop() : '';
    App.$('#heroName').innerHTML = esc(words.join(' ')) + (last ? '<br><em>' + esc(last) + '</em>' : '') +
      (p.suffix ? '<span class="suffix">, ' + esc(p.suffix) + '</span>' : '');
    ['#navName', '#footName', '#letterName', '#dearName'].forEach(function (s) { App.$(s).textContent = name; });
    App.$('#sealText').textContent = 'PROFESSIONAL PORTFOLIO • ' + name.toUpperCase() + ' • ';
    document.title = name + (p.suffix ? ', ' + p.suffix : '') + ' · Professional Portfolio';
    if (p.photo) { App.$('#profilePhoto').innerHTML = '<img src="' + p.photo + '" alt="' + esc(name) + '">'; }

    // ----- contents counts -----
    const pubs = Store.all('publications');
    const honors = Store.all('credentials');
    App.$('#tocPubs').textContent = pubs.length + (pubs.length === 1 ? ' entry' : ' entries');
    App.$('#tocHonors').textContent = honors.length + (honors.length === 1 ? ' honor' : ' honors');

    // ----- I. about: paragraphs (blank line = new paragraph), quote, facts -----
    const paras = String(p.biography || '').split(/\n\s*\n/).map(function (t) { return t.trim(); }).filter(Boolean);
    App.$('#bio').innerHTML = paras.length ? paras.map(function (t) { return '<p>' + esc(t).replace(/\n/g, '<br>') + '</p>'; }).join('') : EMPTY;
    App.$('#bio').classList.toggle('has-text', paras.length > 0);
    App.$('#quote').innerHTML = p.aboutHeadline ? '“' + accent(p.aboutHeadline) + '”' : '';
    App.$('#quote').classList.toggle('d-none', !p.aboutHeadline);
    const facts = [['Teaching', p.teaching], ['Research', p.research], ['Open to', p.openTo]].filter(function (f) { return f[1]; });
    App.$('#facts').innerHTML = facts.map(function (f) { return '<dt>' + f[0] + '</dt><dd>' + esc(f[1]) + '</dd>'; }).join('');
    App.$('.quote-box').classList.toggle('d-none', !p.aboutHeadline && !facts.length);

    // ----- II. publications, listed like references -----
    let showAll = false;
    function renderPubs() {
      const list = showAll ? pubs : pubs.slice(0, 6);
      App.$('#pubList').innerHTML = list.map(function (x) {
        const tag = x.url ? 'a href="' + esc(x.url) + '" target="_blank" rel="noopener"' : 'div';
        return '<' + tag + ' class="ref">' +
          '<span class="yr">' + esc(x.year || '') + '</span>' +
          '<div class="body"><div class="title">' + esc(x.title) + (x.url ? ' <i class="bi bi-arrow-up-right small"></i>' : '') + '</div>' +
          '<div class="cite">' + (x.authors ? esc(x.authors) + ' ' : '') + (x.venue ? '<i>' + esc(x.venue) + '</i>' : '') + '</div></div>' +
          '<span class="kind">' + (PUB_PILL[x.type] || 'Journal') + '</span>' +
          '</' + (x.url ? 'a' : 'div') + '>';
      }).join('') || EMPTY;
      const btn = App.$('#seeAllPubs');
      btn.classList.toggle('d-none', pubs.length <= 6);
      btn.textContent = showAll ? 'Show fewer' : 'See all ' + pubs.length + ' entries';
    }
    App.$('#seeAllPubs').onclick = function () { showAll = !showAll; renderPubs(); };
    renderPubs();

    // ----- III. curriculum vitae: two timelines -----
    function item(year, title, sub) {
      return '<div class="tl-item"><div class="y">' + esc(year || '') + '</div><div class="t">' + esc(title) + '</div><div class="s">' + esc(sub || '') + '</div></div>';
    }
    App.$('#eduList').innerHTML = Store.all('education').map(function (e) { return item(e.year, e.degree, e.school); }).join('') || EMPTY;
    App.$('#expList').innerHTML = Store.all('experience').map(function (x) {
      return item(x.endYear ? x.startYear + '–' + x.endYear : x.startYear + ' to present', x.position, x.institution);
    }).join('') || EMPTY;

    // ----- IV. honors: medals -----
    App.$('#honorGrid').innerHTML = honors.map(function (c) {
      return '<div class="col-sm-6 col-lg-4"><div class="honor">' + medal(c.type) +
        '<div class="t">' + esc(c.name) + '</div><div class="m">' + esc([c.issuer, c.year].filter(Boolean).join(', ')) + '</div></div></div>';
    }).join('') || '<div class="col-12">' + EMPTY + '</div>';

    // ----- V. letter: contact details -----
    const rows = [];
    if (p.email) { rows.push(['Email', p.email, p.email.indexOf('@') !== -1 ? 'mailto:' + p.email : '']); }
    if (p.phone) { rows.push(['Phone', p.phone, /\d/.test(p.phone) ? 'tel:' + p.phone.replace(/[^\d+]/g, '') : '']); }
    if (p.officeAddress) { rows.push(['Office', p.officeAddress, 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(p.officeAddress)]); }
    if (p.consultation) { rows.push(['Consultation hours', p.consultation, '']); }
    if (p.facebook) {
      // accepts "https://facebook.com/page", "facebook.com/page", "fb.com/page" or just "page"
      const fb = p.facebook.trim();
      const url = /^https?:\/\//i.test(fb) ? fb
        : /^(www\.|m\.)?(facebook|fb)\.com\//i.test(fb) ? 'https://' + fb
        : 'https://www.facebook.com/' + fb.replace(/^@/, '');
      const shown = url.replace(/^https?:\/\/(www\.|m\.)?/i, '').replace(/\/$/, '');
      rows.push(['Facebook', shown, /^https:\/\/(www\.|m\.)?(facebook|fb)\.com\//i.test(url) ? url : '']);   // only link to Facebook itself
    }
    App.$('#contactRows').innerHTML = rows.map(function (r) {
      const ext = /^https?:/.test(r[2]) ? ' target="_blank" rel="noopener"' : '';
      return '<dt>' + r[0] + '</dt><dd>' + (r[2] ? '<a href="' + esc(r[2]) + '"' + ext + '>' + esc(r[1]) + '</a>' : esc(r[1])) + '</dd>';
    }).join('');
    App.$('#cEmpty').classList.toggle('d-none', rows.length > 0);

    // ----- letter form: saved to the admin panel's Messages inbox -----
    const form = App.$('#msgForm');
    const err = App.$('#msgError');
    form.onsubmit = function (e) {
      e.preventDefault();
      err.classList.add('d-none');
      if (!form.checkValidity()) { form.classList.add('was-validated'); form.reportValidity(); return false; }
      const btn = form.querySelector('[type=submit]');
      const data = { name: form.name.value.trim(), email: form.email.value.trim(), message: form.message.value.trim(), website: form.website.value };
      App.busy(btn, Store.sendMessage(data), 'Sending…').then(function () {
        App.$('#msgSentText').textContent = 'Thank you, ' + data.name.split(' ')[0] + '. ' + name + ' will reply to ' + data.email + '.';
        form.reset();
        form.classList.remove('was-validated');
        form.classList.add('d-none');
        App.$('#msgSent').classList.remove('d-none');
      }).catch(function (ex) {
        err.textContent = ex.message || 'The letter could not be sent. Please try again.';
        err.classList.remove('d-none');
      });
      return false;
    };
    App.$('#msgAnother').onclick = function () {
      App.$('#msgSent').classList.add('d-none');
      form.classList.remove('d-none');
      form.message.focus();
    };
  }
})();
