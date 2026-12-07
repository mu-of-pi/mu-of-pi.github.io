/* The ruler: the fractions k/b near π for one denominator b, the nearest one, and its distance.
   b runs from 1 to 10^6 on a logarithmic slider; the chips jump to the denominators the text talks about,
   and b can be typed. The window always shows about five gaps 1/b, so changing b zooms the number line. */
(function () {
  'use strict';
  var host = document.getElementById('ruler');
  if (!host || !window.PiMath) return;
  var svg = host.querySelector('svg'), slider = document.getElementById('ruler-b'), field = document.getElementById('ruler-n');
  var NS = 'http://www.w3.org/2000/svg';
  var PI = Math.PI, BMAX = 1000000, LOGW = 2.4;          // half-width of the window: 2.4 gaps
  var b = 7, lw = Math.log(LOGW / 7), lwTarget = lw, raf = 0;

  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    (parent || svg).appendChild(e);
    return e;
  }
  function txt(x, y, s, attrs) { var t = el('text', Object.assign({ x: x, y: y }, attrs || {})); t.textContent = s; return t; }
  // n over d, centered at x, bar at height y
  function fracW(n, d, size) { return Math.max(String(n).length, String(d).length) * size * 0.52 + 6; }
  function frac(x, y, n, d, color, size, bold) {
    var a = { 'text-anchor': 'middle', 'font-size': size, fill: color, 'font-family': 'KaTeX_Main, "Times New Roman", serif' };
    if (bold) a['font-weight'] = 700;
    txt(x, y - 3, n, a); txt(x, y + 3 + size * 0.74, d, a);
    var w = fracW(n, d, size);
    el('line', { x1: x - w / 2, x2: x + w / 2, y1: y, y2: y, stroke: color, 'stroke-width': bold ? 1.4 : 1 });
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sfrac(n, d) { return '<span class="sfrac"><span class="n">' + esc(n) + '</span><span class="d">' + esc(d) + '</span></span>'; }
  // an HTML superscript: Computer Modern has no Unicode superscript glyphs (⁻¹⁰ fell back to another font)
  function sup(n) { return '<sup>' + String(n).replace('-', '−') + '</sup>'; }
  function trunc(x, d) { var f = Math.pow(10, d); return (Math.floor(x * f + 1e-9) / f).toFixed(d); }
  function sci(x) {                                  // truncated, with … unless the value is exact; returns HTML
    if (x >= 0.001) {
      var t = trunc(x, x >= 0.1 ? 4 : 6).replace(/0+$/, '').replace(/\.$/, '');
      return t + (Math.abs(x - parseFloat(t)) < 1e-13 ? '' : '…');
    }
    var e = Math.floor(Math.log10(x)), m = x / Math.pow(10, e);
    if (m >= 9.99999999) { m = 1; e += 1; }
    var s = trunc(m, 4), exact = Math.abs(m - parseFloat(s)) < 1e-9;
    if (exact) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s + (exact ? '' : '…') + '·10' + sup(e);
  }
  function css(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function nearest(bb) {                             // a nearest to b*pi, and d = b*pi - a
    var a = Math.round(bb * PI), d = window.PiMath.bpiMinusA(bb, a);
    if (Math.abs(d) > 0.5) { a += d > 0 ? 1 : -1; d = window.PiMath.bpiMinusA(bb, a); }
    return { a: a, d: d };
  }

  function draw() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var W = svg.clientWidth || 800, H = 172, padX = 30, y0 = 78, span = W - 2 * padX;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var w = Math.exp(lw);                                         // half-width of the window around π
    var X = function (off) { return padX + (off + w) / (2 * w) * span; };   // off = value − π
    var inside = function (px) { return px >= padX - 1 && px <= W - padX + 1; };
    el('line', { x1: padX - 10, x2: W - padX + 10, y1: y0, y2: y0, stroke: css('--ink-2'), 'stroke-width': 2 });
    var nr = nearest(b), a = nr.a, offA = -nr.d / b;               // a/b − π, without cancellation
    var kLo = a + Math.ceil((-w - offA) * b), kHi = a + Math.floor((w - offA) * b);
    var gap = span / (2 * w * b);                                  // pixels between two marks
    var ink = css('--ink'), ink2 = css('--ink-2'), err = css('--err');
    if (gap < 3) {
      // marks closer than 3 px: drawn as a band (this happens only while zooming)
      el('rect', { x: padX, y: y0 - 9, width: span, height: 18, fill: ink, opacity: 0.16 });
    } else {
      var lab = gap >= fracW(kHi, b, 15) + 12;
      for (var k = kLo; k <= kHi; k++) {
        if (k === a) continue;
        var x = X((k - a) / b + offA);
        el('line', { x1: x, x2: x, y1: y0 - 9, y2: y0 + 9, stroke: ink, 'stroke-width': 1.6 });
        if (lab) frac(x, y0 + 38, k, b, ink2, 15, false);
      }
    }
    var xa = X(offA), xp = X(0);
    if (inside(xa)) {
      el('line', { x1: xa, x2: xa, y1: y0 - 13, y2: y0 + 13, stroke: err, 'stroke-width': 3 });
      frac(xa, y0 + 38, a, b, ink, 16, true);
    }
    // distance from π to the nearest mark
    if (Math.abs(xa - xp) > 1.5) {
      var l = Math.max(padX, Math.min(xa, xp)), r = Math.min(W - padX, Math.max(xa, xp));
      el('line', { x1: l, x2: r, y1: y0 - 22, y2: y0 - 22, stroke: err, 'stroke-width': 2 });
      [xa, xp].forEach(function (xx) { if (inside(xx)) el('line', { x1: xx, x2: xx, y1: y0 - 27, y2: y0 - 17, stroke: err, 'stroke-width': 2 }); });
    }
    el('circle', { cx: xp, cy: y0, r: 7, fill: css('--accent'), stroke: css('--surface'), 'stroke-width': 2 });
    txt(xp, y0 - 34, 'π', { 'text-anchor': 'middle', 'font-size': 22, 'font-style': 'italic', 'font-family': 'KaTeX_Main, Georgia, serif', fill: css('--accent-ink') });
    var dec = Math.max(4, Math.ceil(-Math.log10(w)) + 1);           // enough decimals to tell the two ends apart
    txt(padX - 6, H - 8, (PI - w).toFixed(dec), { 'font-size': 11, fill: css('--muted') });
    txt(W - padX + 6, H - 8, (PI + w).toFixed(dec), { 'font-size': 11, fill: css('--muted'), 'text-anchor': 'end' });
  }

  var rErr = document.getElementById('r-err'), rHalf = document.getElementById('r-half'), rNote = document.getElementById('r-note');
  // an invisible fraction of zero width at the start of each value and of the note: their first lines are always
  // as tall as a line with a fraction, so the text stays at the same height whether a fraction is shown or not
  var STRUT = '<span class="sfrac strut" aria-hidden="true"><span class="n">​</span><span class="d">​</span></span>';
  function noteHtml(bb, a, ratio, tiny) {
    if (bb === 1) return 'With b = 1 the marks are the whole numbers, and π is 0.1415… away from 3.';
    if (ratio >= 3) return sfrac(a, bb) + ' is ' + (ratio >= 100 ? Math.floor(ratio).toLocaleString('en-US') : ratio.toFixed(1)) + ' times closer to π than the ruler guarantees.' +
      (tiny ? ' At this scale you can’t tell the two apart.' : '');
    return 'About what the ruler guarantees.';
  }
  function readout() {
    var nr = nearest(b), a = nr.a, d = Math.abs(nr.d) / b, half = 1 / (2 * b);
    rErr.innerHTML = STRUT + sci(d);
    rHalf.innerHTML = STRUT + sfrac(1, 2 * b) + ' = ' + sci(half);
    rNote.innerHTML = STRUT + noteHtml(b, a, half / d, d < LOGW / b / 400);
  }
  // Hold the two values and the note at the height of the longest text they can show at this width, so the
  // widget and the page below do not jump as b changes. For b ≤ 10^6: a has at most 7 digits, the ratio is at
  // most 850,658 (b = 364913), the distance at least 1.14·10^-12 (b = 995207), 2b < 10^7. The digits of this
  // font are all equally wide, so 8s stand in for any digits.
  function reserve() {
    [[rErr, [sci(8.88888e-88)]],
     [rHalf, [sfrac(1, 8888888) + ' = ' + sci(8.88888e-8)]],
     [rNote, [noteHtml(2, 8888888, 888888, true), noteHtml(1)]]
    ].forEach(function (p) {
      var e = p[0], keep = e.innerHTML, h = 0;
      e.style.minHeight = '';
      p[1].forEach(function (s) { e.innerHTML = STRUT + s; h = Math.max(h, e.getBoundingClientRect().height); });
      e.innerHTML = keep;
      e.style.minHeight = Math.ceil(h) + 'px';
    });
  }

  function animate() {
    var dl = lwTarget - lw;
    if (Math.abs(dl) < 0.003) { lw = lwTarget; draw(); raf = 0; return; }
    lw += dl * 0.2; draw(); raf = requestAnimationFrame(animate);
  }
  // src: 'slider' or 'field' when the change comes from that control (it is then left as the reader set it)
  function setB(v, src) {
    v = Math.round(v);
    b = !(v >= 1) ? 1 : v > BMAX ? BMAX : v;
    if (src !== 'slider') slider.value = Math.log10(b);
    if (src !== 'field') field.value = b;
    slider.setAttribute('aria-valuetext', 'b = ' + b);
    host.querySelectorAll('[data-b]').forEach(function (c) { c.setAttribute('aria-pressed', +c.getAttribute('data-b') === b ? 'true' : 'false'); });
    lwTarget = Math.log(LOGW / b);
    readout();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { lw = lwTarget; draw(); return; }
    if (!raf) raf = requestAnimationFrame(animate);
  }
  slider.addEventListener('input', function () { setB(Math.pow(10, +slider.value), 'slider'); });
  // keys step b itself: by 1 for small b, by about 2 % above 50, by a factor 10^(1/4) with Page Up/Down
  slider.addEventListener('keydown', function (e) {
    var k = e.key, nb = null, f = Math.pow(10, 0.25);
    if (k === 'ArrowRight' || k === 'ArrowUp') nb = b < 50 ? b + 1 : Math.max(b + 1, Math.round(b * 1.02));
    else if (k === 'ArrowLeft' || k === 'ArrowDown') nb = b <= 50 ? b - 1 : Math.min(b - 1, Math.round(b / 1.02));
    else if (k === 'PageUp') nb = Math.max(b + 1, Math.round(b * f));
    else if (k === 'PageDown') nb = Math.min(b - 1, Math.round(b / f));
    else if (k === 'Home') nb = 1;
    else if (k === 'End') nb = BMAX;
    if (nb === null) return;
    e.preventDefault(); setB(nb);
  });
  field.addEventListener('input', function () { var v = parseInt(field.value, 10); if (v >= 1) setB(v, 'field'); });
  field.addEventListener('change', function () { field.value = b; });
  host.querySelectorAll('[data-b]').forEach(function (c) { c.addEventListener('click', function () { setB(+c.getAttribute('data-b')); }); });
  var lastW = 0;
  window.addEventListener('resize', function () {
    draw();
    if (host.clientWidth !== lastW) { lastW = host.clientWidth; reserve(); }
  });
  document.addEventListener('themechange', function () { draw(); reserve(); });
  if (document.fonts) {                              // the heights depend on the fonts, which may arrive later
    document.fonts.ready.then(reserve);
    document.fonts.addEventListener('loadingdone', reserve);
  }
  setB(7); lw = lwTarget; draw(); lastW = host.clientWidth; reserve();
  window.__ruler = { setB: setB, get b() { return b; } };
})();
