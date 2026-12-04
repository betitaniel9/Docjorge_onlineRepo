/* =====================================================================
   Location search (autocomplete)
   ---------------------------------------------------------------------
   Any <input data-place> gets a dropdown of matching places while you
   type. Results come from Photon (https://photon.komoot.io), a free
   search service built on OpenStreetMap data. No API key needed.

   - Starts after 3 letters, waits 300 ms after the last key press.
   - Results near the Philippines are ranked first (BIAS below), but
     places anywhere in the world can still be found.
   - If the service can't be reached, the field still works as a normal
     text box: whatever is typed is saved.
   - Keyboard: Up / Down to move, Enter to pick, Esc to close.
   ===================================================================== */
const PlaceSearch = (function () {
  'use strict';

  const API = 'https://photon.komoot.io/api/';
  const BIAS = { lat: 14.5995, lon: 120.9842 };   // Manila
  const LIMIT = 6;
  const MIN_CHARS = 3;
  const DELAY = 300;
  const cache = {};

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Turn one Photon result into { name, detail, full, icon }
  function describe(f) {
    const p = f.properties || {};
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const name = p.name || street || p.city || p.state || p.country || 'Unnamed place';
    const parts = [];
    [street, p.district, p.city, p.state, p.country].forEach(function (x) {
      if (x && x !== name && parts.indexOf(x) === -1) { parts.push(x); }
    });
    const detail = parts.join(', ');
    let icon = 'bi-geo-alt';
    if (p.osm_key === 'amenity' && /university|college|school/.test(p.osm_value)) { icon = 'bi-mortarboard'; }
    else if (p.osm_key === 'amenity' && /hospital|clinic/.test(p.osm_value)) { icon = 'bi-hospital'; }
    else if (p.osm_key === 'tourism' && /hotel/.test(p.osm_value)) { icon = 'bi-building'; }
    else if (p.osm_key === 'building' || p.osm_key === 'office') { icon = 'bi-building'; }
    else if (p.osm_key === 'place' || p.osm_key === 'boundary') { icon = 'bi-pin-map'; }
    else if (p.osm_key === 'highway') { icon = 'bi-signpost'; }
    return { name: name, detail: detail, full: detail ? name + ', ' + detail : name, icon: icon };
  }

  function search(q, signal) {
    const key = q.toLowerCase();
    if (cache[key]) { return Promise.resolve(cache[key]); }
    const url = API + '?q=' + encodeURIComponent(q) + '&limit=' + LIMIT +
      '&lang=en&lat=' + BIAS.lat + '&lon=' + BIAS.lon;
    return fetch(url, { signal: signal }).then(function (r) {
      if (!r.ok) { throw new Error('HTTP ' + r.status); }
      return r.json();
    }).then(function (data) {
      const seen = {};
      const list = (data.features || []).map(describe).filter(function (d) {
        if (seen[d.full]) { return false; }
        seen[d.full] = true;
        return true;
      });
      cache[key] = list;
      return list;
    });
  }

  function attach(input) {
    if (input.dataset.placeReady) { return; }
    input.dataset.placeReady = '1';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');

    const wrap = document.createElement('div');
    wrap.className = 'place-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const menu = document.createElement('div');
    menu.className = 'place-menu';
    menu.setAttribute('role', 'listbox');
    menu.id = 'place-menu-' + Math.random().toString(36).slice(2, 8);
    input.setAttribute('aria-controls', menu.id);
    wrap.appendChild(menu);

    let timer = null;
    let ctrl = null;
    let items = [];
    let active = -1;

    function open(html) {
      menu.innerHTML = html;
      menu.classList.add('show');
      input.setAttribute('aria-expanded', 'true');
    }
    function close() {
      menu.classList.remove('show');
      input.setAttribute('aria-expanded', 'false');
      items = [];
      active = -1;
    }
    function footer() {
      return '<div class="place-foot">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></div>';
    }
    function highlight(i) {
      const rows = menu.querySelectorAll('.place-item');
      rows.forEach(function (r, n) { r.classList.toggle('active', n === i); r.setAttribute('aria-selected', n === i ? 'true' : 'false'); });
      active = i;
      if (rows[i]) { rows[i].scrollIntoView({ block: 'nearest' }); }
    }
    function pick(i) {
      if (!items[i]) { return; }
      input.value = items[i].full.slice(0, Number(input.getAttribute('maxlength')) || 500);
      close();
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function run() {
      const q = input.value.trim();
      if (ctrl) { ctrl.abort(); ctrl = null; }
      if (q.length < MIN_CHARS) { close(); return; }
      open('<div class="place-status"><span class="spinner-border spinner-border-sm me-2"></span>Searching places…</div>');
      ctrl = ('AbortController' in window) ? new AbortController() : null;
      search(q, ctrl && ctrl.signal).then(function (list) {
        if (input.value.trim() !== q || document.activeElement !== input) { return; }
        items = list;
        active = -1;
        if (!list.length) {
          open('<div class="place-status"><i class="bi bi-search me-2"></i>No places found. You can still type it in.</div>' + footer());
          return;
        }
        open(list.map(function (d, i) {
          return '<div class="place-item" role="option" aria-selected="false" data-i="' + i + '">' +
            '<i class="bi ' + d.icon + '"></i>' +
            '<div style="min-width:0"><div class="place-name">' + esc(d.name) + '</div>' +
            (d.detail ? '<div class="place-detail">' + esc(d.detail) + '</div>' : '') + '</div></div>';
        }).join('') + footer());
      }).catch(function (err) {
        if (err && err.name === 'AbortError') { return; }
        if (input.value.trim() !== q) { return; }
        items = [];
        open('<div class="place-status"><i class="bi bi-wifi-off me-2"></i>Place search is offline. You can still type the location.</div>');
      });
    }

    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(run, DELAY);
    });
    input.addEventListener('keydown', function (e) {
      if (!menu.classList.contains('show')) { return; }
      if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); highlight((active + 1) % items.length); }
      else if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); highlight(active <= 0 ? items.length - 1 : active - 1); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(active); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }   // don't close the modal
    });
    input.addEventListener('blur', function () { setTimeout(close, 150); });
    // mousedown (not click) so the input doesn't lose the value before we pick
    menu.addEventListener('mousedown', function (e) {
      const row = e.target.closest('.place-item');
      if (row) { e.preventDefault(); pick(Number(row.dataset.i)); }
    });
  }

  function init(root) {
    (root || document).querySelectorAll('input[data-place]').forEach(attach);
  }

  // Link that opens a typed location on OpenStreetMap
  function mapUrl(text) {
    return 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(text);
  }

  init();
  return { init: init, attach: attach, search: search, mapUrl: mapUrl };
})();
