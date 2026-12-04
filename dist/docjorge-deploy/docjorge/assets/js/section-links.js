/* Clean address bar on the portfolio page.
 * Menu links such as <a href="#about"> scroll to their section without adding
 * "#about" to the address, and "index.html" / an old "#section" ending are
 * removed from the address once the page opens. */
(function () {
  'use strict';
  var motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function cleanAddress() {
    var path = location.pathname.replace(/index\.html$/, '');
    if (path !== location.pathname || location.hash) {
      history.replaceState(history.state, '', path + location.search);
    }
  }

  function go(id, smooth) {
    var target = document.getElementById(id);
    if (!target) return false;
    target.scrollIntoView({ behavior: smooth && !motion.matches ? 'smooth' : 'auto', block: 'start' });
    // keyboard and screen-reader users continue from the section they chose
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    return true;
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var id = a.getAttribute('href').slice(1);
    if (!id || a.hasAttribute('data-bs-toggle')) return;
    if (!go(id, true)) return;
    e.preventDefault();
    // close the phone menu after choosing a section
    var menu = a.closest('.navbar-collapse.show');
    if (menu && window.bootstrap) bootstrap.Collapse.getOrCreateInstance(menu).hide();
  });

  // Opened from an old link such as /#about: go there, then tidy the address.
  var start = decodeURIComponent(location.hash.slice(1));
  cleanAddress();
  if (start) {
    // the portfolio text loads a moment later and moves things down; aim again once it has
    go(start, false);
    window.addEventListener('load', function () { setTimeout(function () { go(start, false); }, 250); });
  }
})();
