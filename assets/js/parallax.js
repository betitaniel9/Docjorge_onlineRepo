/* Scroll parallax for decorative elements.
 * Usage: <el data-parallax="0.2">  — speed is a fraction of the element's distance
 * from the viewport centre (positive = drifts slower than the page, negative = faster).
 * Uses the CSS `translate` property so it never overrides an element's own transform/animation.
 * Disabled when the visitor prefers reduced motion. */
(function () {
  var els = [].slice.call(document.querySelectorAll('[data-parallax]'));
  if (!els.length) return;

  var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var items = els.map(function (el) {
    return { el: el, speed: parseFloat(el.getAttribute('data-parallax')) || 0, y: 0 };
  });
  var ticking = false;

  function update() {
    ticking = false;
    var vh = window.innerHeight;
    var mid = vh / 2;
    // Softer movement on small screens
    var scale = window.innerWidth < 768 ? 0.5 : 1;

    items.forEach(function (it) {
      var r = it.el.getBoundingClientRect();
      var top = r.top - it.y; // position without our own offset, avoids feedback
      if (top > vh + 200 || top + r.height < -200) return; // off-screen: skip
      var offset = (top + r.height / 2 - mid) * it.speed * scale;
      it.y = Math.round(offset * 10) / 10;
      it.el.style.translate = '0 ' + it.y + 'px';
    });
  }

  function request() {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }

  function reset() {
    items.forEach(function (it) { it.y = 0; it.el.style.translate = ''; });
  }

  function enable() {
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    request();
  }

  function disable() {
    window.removeEventListener('scroll', request);
    window.removeEventListener('resize', request);
    reset();
  }

  function apply() { motion.matches ? disable() : enable(); }

  if (motion.addEventListener) motion.addEventListener('change', apply);
  // Content loads asynchronously and shifts layout — recompute once it settles
  window.addEventListener('load', request);
  apply();
})();
