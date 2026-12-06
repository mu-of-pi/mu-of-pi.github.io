/* Proved upper bounds for μ(π) over time (paper, Table 1), as an SVG step chart, and in blue the bounds that hold
   for every fraction with b ≥ 2 (paper, section "An effective version": Mahler 42, Mignotte 20.6, Theorem E1 6.0455;
   Chudnovsky's 19.9 for all b ≥ 2 was stated without proof and is left out). Labels: name, year in light grey,
   bound in bold (blue for the bounds that hold for every b ≥ 2). */
(function () {
  'use strict';
  var host = document.getElementById('history');
  if (!host) return;

  // e: the exponent proved for every b >= 2 by the same work (|pi - a/b| > b^-e)
  var DATA = [
    { y: 1953, v: 42, s: '42', who: 'Mahler', how: 'Hermite’s approximations to <i>e</i><sup><i>z</i></sup>', kind: 'pub', e: 42, es: '42' },
    { y: 1974, v: 20, s: '20', who: 'Mignotte', how: 'refinement of Mahler’s method', kind: 'pub', e: 20.6, es: '20.6' },
    { y: 1982, v: 19.8899, s: '19.8899…', who: 'G. Chudnovsky', how: 'Hermite–Padé approximations', kind: 'pub' },
    { y: 1993, v: 13.398, s: '13.398', who: 'Hata', how: 'Hermite-type approximations to log<sup><i>j</i></sup>(1 − <i>x</i>)', kind: 'pub' },
    { y: 1993, v: 8.0160, s: '8.0160…', who: 'Hata', how: 'complex integrals with zeros at 1, 2 and 1 + <i>i</i>', kind: 'pub' },
    { y: 2008, v: 7.6063, s: '7.6063…', who: 'Salikhov', how: 'symmetrised complex integral', kind: 'pub' },
    { y: 2020, v: 7.1032, s: '7.1032…', who: 'Zeilberger–Zudilin', how: 'another member of Salikhov’s family', kind: 'pub' },
    { y: 2026, v: 7.1018, s: '7.1018…', who: 'Bai', how: 'deformation inside the same family', kind: 'pre' },
    { y: 2026, v: 6.0446, s: '6.0446', who: 'Moor–Rieck', how: 'integrals with the symmetry <i>z</i> ↦ 2/<i>z</i>', kind: 'ours', e: 6.0455, es: '6.0455' }
  ];
  var EFF = DATA.filter(function (d) { return d.e; });
  var YEAR = '#8c8c8c';                                // years: light grey, set apart from the bounds (bold)
  var NS = 'http://www.w3.org/2000/svg';
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  // a label from parts [text, colour, bold]; the parts are set 4px apart
  function label(svg, x, y, anchor, size, parts) {
    var t = el('text', { x: x, y: y, 'text-anchor': anchor, 'font-size': size }, svg);
    parts.forEach(function (p, i) {
      var s = el('tspan', { fill: p[1] }, t);
      if (i) s.setAttribute('dx', 4);
      if (p[2]) s.setAttribute('font-weight', 700);
      s.textContent = p[0];
    });
    return t;
  }
  var tip = document.createElement('div');
  tip.className = 'tooltip';
  host.appendChild(tip);

  function draw() {
    var old = host.querySelector('svg');
    if (old) old.remove();
    var W = host.clientWidth || 800, H = Math.max(260, Math.min(340, W * 0.42));
    var narrow = W < 600, years = W >= 700;
    var m = { l: 44, r: narrow ? 150 : 245, t: 22, b: 34 };
    var x0 = 1948, x1 = 2027, yLo = 1.75, yHi = 52;
    var X = function (yr) { return m.l + (yr - x0) / (x1 - x0) * (W - m.l - m.r); };
    var Y = function (v) { return m.t + (Math.log(yHi) - Math.log(v)) / (Math.log(yHi) - Math.log(yLo)) * (H - m.t - m.b); };
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img',
      'aria-label': 'Step chart of proved upper bounds for the irrationality exponent of pi, from 42 in 1953 to 6.0446 in 2026, ' +
        'and of the bounds for every fraction with b at least 2, from 42 in 1953 to 20.6 in 1974 and 6.0455 in 2026' });
    host.insertBefore(svg, tip);
    var css = getComputedStyle(document.documentElement);
    var C = function (n) { return css.getPropertyValue(n).trim(); };
    var INK = C('--ink-2'), BLUE = C('--proved');

    // band where μ(π) lies
    el('rect', { x: m.l, y: Y(6.0446), width: W - m.l - m.r, height: Y(2) - Y(6.0446), fill: C('--band') }, svg);
    var bandLabel = el('text', { x: m.l + 10, y: (Y(6.0446) + Y(2)) / 2 + 4, 'font-size': 12.5, fill: C('--muted') }, svg);
    bandLabel.textContent = 'μ(π) is somewhere in here';

    // grid + ticks: bounds on the left in the ink of the bounds, years below in the grey of the years
    [2, 5, 10, 20, 40].forEach(function (v) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: C('--grid'), 'stroke-width': 1 }, svg);
      var t = el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 12, fill: INK }, svg);
      t.textContent = v;
    });
    [1960, 1980, 2000, 2020].forEach(function (yr) {
      var t = el('text', { x: X(yr), y: H - 10, 'text-anchor': 'middle', 'font-size': 12, fill: YEAR }, svg);
      t.textContent = yr;
    });
    el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: C('--line') }, svg);
    // floor 2
    el('line', { x1: m.l, x2: W - m.r, y1: Y(2), y2: Y(2), stroke: C('--muted'), 'stroke-dasharray': '5 4', 'stroke-width': 1.2 }, svg);

    // step line through every bound, published or preprint (Bai's 7.1018 and ours)
    var steps = DATA;
    var dpath = 'M' + X(steps[0].y) + ',' + Y(steps[0].v);
    for (var i = 1; i < steps.length; i++) dpath += 'H' + X(steps[i].y) + 'V' + Y(steps[i].v);
    dpath += 'H' + X(x1);
    el('path', { d: dpath, fill: 'none', stroke: INK, 'stroke-width': 2, 'stroke-linejoin': 'round', opacity: 0.85 }, svg);
    // step line through the bounds for every b >= 2 (on top: from 1953 to 1974 the two lines coincide)
    var epath = 'M' + X(EFF[0].y) + ',' + Y(EFF[0].e);
    for (var j = 1; j < EFF.length; j++) epath += 'H' + X(EFF[j].y) + 'V' + Y(EFF[j].e);
    epath += 'H' + X(x1);
    el('path', { d: epath, fill: 'none', stroke: BLUE, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, svg);

    function who(d) {
      if (d.kind === 'ours') return 'this paper';
      if (narrow && d.who === 'Zeilberger–Zudilin') return 'Z–Z';
      if (narrow && d.who === 'G. Chudnovsky') return 'Chudnovsky';
      return d.who;
    }
    function parts(d, value, valueColor) {
      var p = [[who(d), INK]];
      if (years) p.push([String(d.y), YEAR]);
      p.push([value, valueColor, true]);
      return p;
    }
    // the first five points are labelled next to the step line; the crowded last four in a column on the right,
    // with leader lines. Mahler's 42 holds for every b >= 2, so its value is blue.
    var INLINE = { 0: [0, -11, 'start'], 1: [4, 15, 'start'], 2: [4, -10, 'start'], 3: [9, 4, 'start'], 4: [9, -8, 'start'] };
    var colX = X(x1) + (narrow ? 12 : 18), col = [];
    DATA.forEach(function (d, i) {
      var cx = X(d.y), cy = Y(d.v), ours = d.kind === 'ours', pre = d.kind === 'pre';
      if (INLINE[i]) {
        var p = INLINE[i], lp = parts(d, d.s, i === 0 ? BLUE : INK);
        if (narrow && i === 1) lp.push([d.es, BLUE, true]);    // Mignotte: on a phone his 20.6 joins this label (see below)
        label(svg, cx + p[0], cy + p[1], p[2], 12, lp);
        return;
      }
      var ps = parts(d, d.s, INK);
      if (ours) { if (!narrow) ps.push(['and', INK]); ps.push([d.es, BLUE, true]); }
      if (pre) ps.push([narrow ? '(pre.)' : '(preprint)', INK]);
      col.push({ cx: cx, cy: cy, y: cy, parts: ps, ours: ours });
    });
    // Mignotte's 20.6 for every b >= 2: under the right end of the blue plateau, which it labels (on a narrow chart
    // that spot is where his 20 is labelled, so the 20.6 goes into that label instead)
    var mig = DATA[1];
    if (!narrow) label(svg, X(2026) - 6, Y(mig.e) + 16, 'end', 12, parts(mig, mig.es, BLUE));
    // spread the column labels so that they are at least 17px apart, keeping their order
    col.sort(function (a, b) { return a.cy - b.cy; });
    for (var it = 0; it < 30; it++) for (var k = 1; k < col.length; k++) {
      var gap = col[k].y - col[k - 1].y;
      if (gap < 17) { col[k].y += (17 - gap) / 2; col[k - 1].y -= (17 - gap) / 2; }
    }
    col.forEach(function (c) {
      el('path', { d: 'M' + (c.cx + 7) + ',' + c.cy + ' L' + (colX - 12) + ',' + c.cy + ' L' + (colX - 4) + ',' + (c.y - 4),
        fill: 'none', stroke: C('--line'), 'stroke-width': 1 }, svg);
      label(svg, colX, c.y, 'start', (c.ours ? 13 : 12) - (narrow ? 1 : 0), c.parts);
    });
    // dots on top: black for the bounds for μ(π), blue where the bound holds for every b >= 2, ours yellow in a blue ring
    DATA.forEach(function (d) {
      var ours = d.kind === 'ours', pre = d.kind === 'pre';
      el('circle', { cx: X(d.y), cy: Y(d.v), r: ours ? 6.5 : 5, fill: pre ? C('--surface') : (ours ? C('--accent') : INK),
        stroke: pre ? INK : (ours ? BLUE : C('--surface')), 'stroke-width': ours ? 2.4 : 2 }, svg);
    });
    EFF.forEach(function (d) {
      if (d.kind !== 'ours') el('circle', { cx: X(d.y), cy: Y(d.e), r: 5, fill: BLUE, stroke: C('--surface'), 'stroke-width': 2 }, svg);
    });

    // hover: nearest point
    svg.addEventListener('pointermove', function (ev) {
      var r = svg.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
      var best = null, bd = 900;
      DATA.forEach(function (d) {
        var dx = X(d.y) - px, dy = Y(d.v) - py, dd = dx * dx + dy * dy;
        if (dd < bd) { bd = dd; best = d; }
      });
      if (!best) { tip.classList.remove('show'); return; }
      tip.innerHTML = '';
      var v = document.createElement('div'); v.className = 'v'; v.textContent = 'μ(π) ≤ ' + best.s;
      tip.appendChild(v);
      if (best.e) {
        var e = document.createElement('div'); e.className = 'v'; e.style.color = BLUE;
        e.innerHTML = '|π − a/b| &gt; b<sup>−' + best.es + '</sup> for every b ≥ 2';
        tip.appendChild(e);
      }
      var w = document.createElement('div'); w.textContent = best.who + ', ' + best.y + (best.kind === 'pre' ? ' (preprint)' : '');
      var h = document.createElement('div'); h.className = 'l'; h.innerHTML = best.how;   // the texts above, with <i> and <sup>
      tip.appendChild(w); tip.appendChild(h);
      var tx = X(best.y) + 12, ty = Y(best.v) - 10;
      tip.style.left = Math.min(tx, W - tip.offsetWidth - 4) + 'px';
      tip.style.top = Math.max(0, ty - tip.offsetHeight) + 'px';
      tip.classList.add('show');
    });
    svg.addEventListener('pointerleave', function () { tip.classList.remove('show'); });
  }

  draw();
  var to;
  window.addEventListener('resize', function () { clearTimeout(to); to = setTimeout(draw, 120); });
  document.addEventListener('themechange', draw);
})();
