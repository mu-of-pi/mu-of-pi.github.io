/* The ceiling explorer: scores of the fractions nearest to π, a draggable ceiling ν, the fractions that break it.
 *   x = log10 b (the number of digits of b), y = score (or -log10|π - a/b| = score * x, "correct decimals").
 *   b <= 10^6: the nearest fraction for every b, computed at load (PiMath.nearestCloud).
 *   Beyond: computed for the view, one 2-pixel column at a time (PiMath.lattice, see columnPlan): below a threshold
 *   the band is filled, because there the three-distance theorem guarantees fractions in every pixel row; above it
 *   every fraction is found exactly, as a dot or on a segment of evenly spaced fractions (tools/test_pi_math.js
 *   checks both against every denominator of sample columns). By Legendre every fraction that is not a
 *   convergent scores at most 2 + log 2 / log b (the shaded band), so the list of breakers above it is complete.
 *   Every fraction is drawn as a dot of the same size, through a bitmap (see rbBegin).
 */
(function () {
  'use strict';
  var host = document.getElementById('explorer');
  if (!host || !window.PiMath || !window.PI_DATA) return;
  var M = window.PiMath, PD = window.PI_DATA;
  var canvas = host.querySelector('canvas'), ctx = canvas.getContext('2d');
  var tip = host.querySelector('.tooltip');
  var nuIn = document.getElementById('nu'), nuOut = document.getElementById('nu-out');
  var statusEl = document.getElementById('status'), capEl = document.getElementById('bcap'), listEl = document.getElementById('blist');

  // ---------------------------------------------------------------- data
  var CLOUD_MAX = 1000000, X_CLOUD = 6;
  var cloud = M.nearestCloud(CLOUD_MAX);
  var conv = M.convergents(PD.cf, 40, 60);
  var N = cloud.n;
  var S22 = cloud.score[5];                       // 22/7
  var X_END = conv.log10q[conv.K - 1];
  var LEG6 = 2 + Math.log10(2) / X_CLOUD;          // 2.0501...
  var isConv = new Uint8Array(N);
  conv.exact.forEach(function (e, k) { var q = +e[1]; if (k >= 1 && q >= 2 && q <= CLOUD_MAX) isConv[q - 2] = 1; });
  var far = [];
  for (var k0 = 1; k0 < conv.K; k0++) if (conv.log10q[k0] > X_CLOUD + 1e-12) far.push(k0);
  var HISTORY = [
    { v: 7.1018, t: 'Bai 2026 (preprint), 7.1018…' },
    { v: 7.1032, t: 'Zeilberger–Zudilin 2020, 7.1032…' }, { v: 7.6063, t: 'Salikhov 2008, 7.6063…' },
    { v: 8.0160, t: 'Hata 1993, 8.0160…' }, { v: 13.398, t: 'Hata 1993, 13.398' },
    { v: 19.8899, t: 'Chudnovsky 1982, 19.8899…' }, { v: 20, t: 'Mignotte 1974, 20' }, { v: 42, t: 'Mahler 1953, 42' }
  ];
  var NOTABLE = [7, 113, 106, 33102];
  var LAT = M.lattice(PD.cf, conv), PQ = M.exactConvergents(PD.cf);
  var X_DYN = Math.log10(CLOUD_MAX + 0.5), LOG_HALF = Math.log10(0.5);
  var C_LOW = 6 / (Math.PI * Math.PI);            // share of fractions in lowest terms
  var COLW = 2;                                   // columns of 2 pixels

  // ---------------------------------------------------------------- state
  var st = {
    nu: 3, view: 'score', proved: true, history: false, all: false, yfit: false,
    x0: 0.2, x1: 6.35, cx0: 0.2, cx1: 6.35, cyMin: 0.6, cyMax: 7,
    mine: null, flash: null, flashT: 0, hover: null, preset: '0.2,6.35'
  };
  var m = { l: 54, r: 14, t: 14, b: 46 };
  var W = 0, H = 0, PW = 0, PH = 0, dpr = 1, raf = 0;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------------- helpers
  var SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  function sup(n) { return String(n).split('').map(function (c) { return SUP[c] || c; }).join(''); }   // canvas (system font)
  // in HTML, a real superscript: Computer Modern, the page's font, has no Unicode superscript glyphs
  function hsup(n) { return '<sup>' + String(n).replace('-', '−') + '</sup>'; }
  function trunc(x, d) { var f = Math.pow(10, d); return (Math.floor(x * f + 1e-9) / f).toFixed(d); }
  function fmtScore(s) { return trunc(s, 4) + '…'; }
  function fmtInt(v) { return Math.round(v).toLocaleString('en-US'); }
  function sciFromLog(l) { var e = Math.floor(l), mm = Math.pow(10, l - e); if (mm >= 9.99995) { mm = 1; e += 1; } return trunc(mm, 4) + '…·10' + hsup(e); }   // HTML
  function digitsOf(x) { return Math.floor(x + 1e-12) + 1; }
  function bLabel(v) {
    var e = Math.floor(Math.log10(v) + 1e-9);
    if (v < 10000) return fmtInt(v);
    var mant = v / Math.pow(10, e);
    return (Math.abs(mant - 1) < 1e-9 ? '' : Math.round(mant) + '·') + '10' + sup(e);
  }
  function ellipsize(s, n) { return s.length <= n ? s : s.slice(0, Math.ceil(n / 2) - 1) + '…' + s.slice(-Math.floor(n / 2) + 1); }
  function shortDigits(t, n) { t = String(t); return t.length <= (n || 12) ? t : t.slice(0, 5) + '…' + t.slice(-4); }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // a fraction set as numerator over denominator (HTML)
  function sfrac(n, d) { return '<span class="sfrac"><span class="n">' + esc(n) + '</span><span class="d">' + esc(d) + '</span></span>'; }
  var AB = sfrac('a', 'b').replace(/>a</, '><i>a</i><').replace(/>b</, '><i>b</i><');
  // the same on the canvas: bar at height y; x is the left edge (align 'left') or the right edge ('right')
  var FRAC_FONT = 'KaTeX_Main, "Times New Roman", serif';
  function fracWidth(n, d, size) { ctx.font = size + 'px ' + FRAC_FONT; return Math.max(ctx.measureText(n).width, ctx.measureText(d).width) + 6; }
  function drawFrac(n, d, x, y, color, align, size) {
    size = size || 14;
    var w = fracWidth(n, d, size), cx = align === 'right' ? x - w / 2 : x + w / 2;
    var yn = y - 3, yd = y + 3 + size * 0.74;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = COL['--surface'];
    ctx.strokeText(n, cx, yn); ctx.strokeText(d, cx, yd);
    ctx.fillStyle = COL['--surface']; ctx.fillRect(cx - w / 2 - 1, y - 2, w + 2, 4);
    ctx.fillStyle = color; ctx.fillText(n, cx, yn); ctx.fillText(d, cx, yd);
    ctx.fillRect(cx - w / 2 + 1, y - 0.6, w - 2, 1.2);
    return w;
  }
  var COL = {};
  function readColors() {
    var cs = getComputedStyle(document.documentElement);
    ['--ink', '--ink-2', '--muted', '--line', '--grid', '--accent', '--accent-ink', '--err', '--proved', '--cloud', '--band', '--surface', '--surface-2']
      .forEach(function (n) { COL[n] = cs.getPropertyValue(n).trim(); });
    COL.cloudRGB = hexRGB(COL['--cloud']); COL.errRGB = hexRGB(COL['--err']);
    COL.cloudDarkRGB = hexRGB(cs.getPropertyValue('--cloud-dense').trim() || '#2f333b');
    COL.errDarkRGB = hexRGB(cs.getPropertyValue('--err-dense').trim() || '#7c3410');
  }
  function hexRGB(h) { h = h.replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); var n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

  // ---------------------------------------------------------------- geometry
  function sx(x) { return m.l + (x - st.cx0) / (st.cx1 - st.cx0) * PW; }
  function sy(y) { return m.t + (st.cyMax - y) / (st.cyMax - st.cyMin) * PH; }
  function xAt(px) { return st.cx0 + (px - m.l) / PW * (st.cx1 - st.cx0); }
  function yAt(py) { return st.cyMax - (py - m.t) / PH * (st.cyMax - st.cyMin); }
  function yOf(score, x) { return st.view === 'score' ? score : score * x; }
  function topScore() { return Math.max(st.proved ? 7.0 : 4.2, st.nu + 0.8, st.history ? 44 : 0); }
  function yTarget() {
    if (st.yfit) return fitRange(st.x0, st.x1);
    return st.view === 'score' ? [0.6, topScore()] : [0, topScore() * Math.max(st.x1, 0.5)];
  }
  // vertical range that fits the points between x0 and x1 (the ceiling may then lie outside it)
  var fitCache = { key: '', r: null };
  function fitRange(x0, x1) {
    var key = [x0.toFixed(6), x1.toFixed(6), st.view, st.all, st.mine ? st.mine.x : ''].join('|');
    if (fitCache.key === key) return fitCache.r;
    var lo = Infinity, hi = -Infinity, y;
    var i0 = firstIndexAtLeast(x0), i1 = firstIndexAtLeast(x1 + 1e-9);
    for (var i = i0; i < i1; i++) if (st.all || cloud.reduced[i]) {
      y = yOf(cloud.score[i], cloud.log10b[i]); if (y < lo) lo = y; if (y > hi) hi = y;
    }
    for (var f = 0; f < far.length; f++) {
      var k = far[f], x = conv.log10q[k]; if (x < x0 || x > x1) continue;
      y = yOf(conv.score[k], x); if (y < lo) lo = y; if (y > hi) hi = y;
    }
    if (x1 > X_DYN) {
      // beyond the table: the floor of the band (|b pi - a| = 1/2) and its highest fractions, on 120 columns
      var xs = Math.max(x0, X_DYN), c = st.all ? 1 : C_LOW;
      y = st.view === 'score' ? 1 - LOG_HALF / x1 : xs - LOG_HALF; if (y < lo) lo = y;
      var top = function (xx, sc) { var yy = yOf(sc, xx); if (yy > hi) hi = yy; if (yy < lo) lo = yy; };
      for (var j = 0; j < 120; j++) {
        var xa = xs + (x1 - xs) * j / 120, xb = xs + (x1 - xs) * (j + 1) / 120;
        var lL = xa + Math.log10(Math.expm1((xb - xa) * Math.LN10));
        if (LAT.walk(xa, xb, Math.min(LOG_HALF, Math.log10(20 / (2 * c)) - lL), top, 200) < 0) break;
      }
    }
    if (st.mine && st.mine.x >= x0 && st.mine.x <= x1) { y = yOf(st.mine.score, st.mine.x); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    if (!isFinite(lo)) { lo = st.view === 'score' ? 1 : 0; hi = st.view === 'score' ? 3 : 3 * x1; }
    var pad = (hi - lo) * 0.1 + (st.view === 'score' ? 0.004 : 0.5);
    fitCache = { key: key, r: [Math.max(0, lo - pad), hi + pad] };
    return fitCache.r;
  }
  function firstIndexAtLeast(x) {                  // cloud.log10b is increasing
    var lo = 0, hi = N;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (cloud.log10b[mid] < x) lo = mid + 1; else hi = mid; }
    return lo;
  }

  // ---------------------------------------------------------------- fractions beyond the table, for the view
  // A pixel column is cut into pieces narrow enough that a fraction's score hardly changes across one (half a row at
  // most). For a piece with L denominators, take the largest convergent denominator q_k <= L: by the three-distance
  // theorem every interval of length G_k = |theta_{k-1}| + |theta_k| contains b pi - a for one b of every q_k
  // consecutive ones. A pixel row at distance delta = |b pi - a| spans delta * f on each side (f from the row
  // height), so every row with delta * f >= 2 G_k holds at least four fractions: those rows are filled. Every
  // fraction closer than that is listed exactly by walkRuns.
  function columnPlan(xa, xb, rowY, score) {
    var dx = xb - xa, lL = xa + Math.log10(Math.expm1(dx * Math.LN10));
    var fstar = 1 - Math.pow(10, -(score ? rowY * xa - 1.1 * dx : rowY - dx));
    var k = LAT.pick(lL);
    return { k: k, fstar: fstar, le: Math.min(LOG_HALF, Math.log10(2 / fstar) + LAT.log10Gap(k)) };
  }
  var dyn = { n: 0, x: new Float64Array(8192), s: new Float64Array(8192), u: new Float64Array(8192), v: new Float64Array(8192), k: new Int32Array(8192), low: new Uint8Array(8192) };
  // per segment or filled stretch: [x0, x1, yLow, yHigh, x, base] in plot units; the number of fractions in a device
  // pixel at distance delta = |b pi - a| is about 10^(base + log10 delta), delta read off the row (x: log10 b there)
  var dynSegs = [], dynKey = '';
  function dynPush(x, s, u, v, k, low) {
    if (dyn.n === dyn.x.length) ['x', 's', 'u', 'v', 'k', 'low'].forEach(function (f) { var a = new dyn[f].constructor(dyn[f].length * 2); a.set(dyn[f]); dyn[f] = a; });
    var j = dyn.n++;
    dyn.x[j] = x; dyn.s[j] = s; dyn.u[j] = u; dyn.v[j] = v; dyn.k[j] = k; dyn.low[j] = low ? 1 : 0;
  }
  function computeDyn() {
    var key = [st.cx0, st.cx1, st.cyMin, st.cyMax, PW, PH, st.view, st.all, dpr].join('|');
    if (key === dynKey) return;
    dynKey = key; dyn.n = 0; dynSegs.length = 0;
    if (st.cx1 <= X_DYN) return;
    var span = st.cx1 - st.cx0, rowY = (st.cyMax - st.cyMin) / PH, score = st.view === 'score', lowest = !st.all;
    var c0 = 0, c1 = 0, k = 0, xm = 0, lfd = 0, lspread = Math.log10(COLW * dpr), share = lowest ? Math.log10(C_LOW) : 0;
    var opts = {
      n: 0, W: 1, lowest: lowest,
      point: function (x, s, u, v, n) { dynPush(x, s, u, v, n, lowest || M.gcd(Math.abs(u), Math.abs(v)) === 1); },
      // a run: neighbouring fractions |theta_n| apart in delta, so about delta * f / |theta_n| of them per row
      span: function (xA, sA, xB, sB) {
        var ya = yOf(sA, xA), yb = yOf(sB, xB);
        dynSegs.push(c0, c1, Math.min(ya, yb), Math.max(ya, yb), xm, lfd + share - LAT.lth[opts.n] - lspread);
      }
    };
    outer:
    for (var j = 0, ncol = Math.ceil(PW / COLW); j < ncol; j++) {
      c0 = st.cx0 + j * COLW / PW * span; c1 = st.cx0 + Math.min(PW, (j + 1) * COLW) / PW * span;
      if (c1 <= X_DYN) continue;
      if (c0 < X_DYN) c0 = X_DYN;
      for (var xa = c0; xa < c1;) {
        var xb = Math.min(c1, xa + (score ? rowY * xa : rowY) / 2.2);
        var plan = columnPlan(xa, xb, rowY, score);
        opts.n = plan.k; opts.W = 1 / plan.fstar;
        xm = (xa + xb) / 2;
        lfd = Math.log10(1 - Math.pow(10, -(score ? xm * rowY : rowY) / dpr));   // relative height of a device row
        if (LAT.walkRuns(xa, xb, plan.le, opts) < 0) break outer;       // beyond the last partial quotient on this page
        // filled: 2 L delta f c fractions per device row, spread over the column
        if (plan.le < LOG_HALF - 1e-12)
          dynSegs.push(c0, c1, score ? 1 - LOG_HALF / xb : xa - LOG_HALF, score ? 1 - plan.le / xb : xa - plan.le, xm,
            Math.log10(2) + lfd + share + xa + Math.log10(Math.expm1((xb - xa) * Math.LN10)) - lspread);
        xa = xb;
      }
    }
    for (var q = 0; q < dyn.n; q++) if (dyn.k[q] > k) k = dyn.k[q];
    warmPQ(k + 1);
  }
  // exact convergents for the tooltips, prepared in small steps while the page is idle
  var warmK = 0, warmTarget = 0, warming = false;
  function warmPQ(k) {
    warmTarget = Math.max(warmTarget, k);
    if (warming || warmK >= warmTarget) return;
    warming = true;
    var later = window.requestIdleCallback || function (f) { return setTimeout(f, 30); };
    (function step() {
      if (warmK >= warmTarget) { warming = false; return; }
      warmK = Math.min(warmTarget, warmK + 256); PQ(warmK);
      later(step);
    })();
  }

  // ---------------------------------------------------------------- dots, through a bitmap
  // Every fraction is a dot of the same size. Each device pixel counts the fractions in it: exactly for the dots,
  // estimated for segments and filled stretches (see dynSegs). Occupied pixels get an antialiased disc (pixels whose
  // four neighbours are occupied too are covered by the neighbours' discs), shaded by log(1 + log10 count): a single
  // fraction in the usual grey (orange above the ceiling), the densest pixel in view darkest.
  var RB = { w: 0, h: 0, n: 0, cvs: document.createElement('canvas'), top: 0 };
  RB.ctx = RB.cvs.getContext('2d');
  var NONE = -99;
  var kernels = {};
  function kernel(rad) {
    var key = rad.toFixed(2); if (kernels[key]) return kernels[key];
    var R = Math.ceil(rad + 0.5), off = [], val = [];
    for (var dy = -R; dy <= R; dy++) for (var dx = -R; dx <= R; dx++) {
      var c = Math.max(0, Math.min(1, rad + 0.5 - Math.sqrt(dx * dx + dy * dy)));
      if (c > 0) { off.push(dx, dy); val.push(Math.round(c * 255)); }
    }
    return (kernels[key] = { off: off, val: val });
  }
  function rbBegin() {
    var w = Math.max(1, Math.round(PW * dpr)), h = Math.max(1, Math.round(PH * dpr)), n = w * h;
    if (w !== RB.w || h !== RB.h) {
      RB.w = w; RB.h = h;
      RB.nC = new Uint32Array(n); RB.nE = new Uint32Array(n);           // dots per pixel
      RB.lC = new Float32Array(n); RB.lE = new Float32Array(n);         // log10 of estimated fractions per pixel
      RB.cC = new Uint8Array(n); RB.cE = new Uint8Array(n);             // coverage
      RB.tC = new Float32Array(n); RB.tE = new Float32Array(n);         // shade 0..1
      RB.cvs.width = w; RB.cvs.height = h; RB.img = RB.ctx.createImageData(w, h);
    } else { RB.nC.fill(0); RB.nE.fill(0); RB.cC.fill(0); RB.cE.fill(0); RB.tC.fill(0); RB.tE.fill(0); }
    RB.lC.fill(NONE); RB.lE.fill(NONE);
    RB.kx = w / (st.cx1 - st.cx0); RB.ky = h / (st.cyMax - st.cyMin); RB.n = 0;
  }
  // a point into the bitmap and the hover grid; returns 1 if it is in view
  function rbPoint(x, s, id) {
    var fx = (x - st.cx0) * RB.kx, fy = (st.cyMax - yOf(s, x)) * RB.ky;
    if (fx < 0 || fy < 0 || fx >= RB.w || fy >= RB.h) return 0;
    var o = (fy | 0) * RB.w + (fx | 0);
    if (s > st.nu) RB.nE[o]++; else RB.nC[o]++;
    var g = ((fy / dpr / CELL) | 0) * gridW + ((fx / dpr / CELL) | 0);
    if (grid[g] === -1 || s > gridScore[g]) { grid[g] = id; gridScore[g] = s; }
    return 1;
  }
  function cloudToBitmap(i0, i1) {
    var lx = cloud.log10b, sc = cloud.score, red = cloud.reduced, all = st.all, n = 0;
    for (var i = i0; i < i1; i++) if (all || red[i]) n += rbPoint(lx[i], sc[i], i);
    return n;
  }
  function dynToBitmap() {
    var n = 0;
    for (var j = 0; j < dyn.n; j++) n += rbPoint(dyn.x[j], dyn.s[j], N + j);
    // segments and filled stretches: whole device columns, rows above the ceiling count as breakers
    var w = RB.w, h = RB.h, score = st.view === 'score';
    for (var q = 0; q < dynSegs.length; q += 6) {
      var xa = dynSegs[q], xb = dynSegs[q + 1], yLo = dynSegs[q + 2], yHi = dynSegs[q + 3], xm = dynSegs[q + 4], base = dynSegs[q + 5];
      var yNu = score ? st.nu : st.nu * (xa + xb) / 2;
      var c0 = Math.max(0, Math.floor((xa - st.cx0) * RB.kx)), c1 = Math.min(w, Math.max(c0 + 1, Math.round((xb - st.cx0) * RB.kx)));
      var r0 = Math.max(0, Math.floor((st.cyMax - yHi) * RB.ky)), r1 = Math.min(h - 1, Math.floor((st.cyMax - yLo) * RB.ky));
      if (r1 < r0 || c1 <= c0) continue;
      var rn = (st.cyMax - yNu) * RB.ky;
      for (var r = r0; r <= r1; r++) {
        var y = st.cyMax - (r + 0.5) / RB.ky, ld = score ? (1 - y) * xm : xm - y;
        var lc = Math.max(base + ld, 0), arr = r < rn ? RB.lE : RB.lC, o = r * w;
        for (var cc = c0; cc < c1; cc++) if (arr[o + cc] < lc) arr[o + cc] = lc;
      }
      RB.n++;
    }
    return n;
  }
  function rbFinish(rad) {
    if (!RB.n) { RB.top = 0; return; }
    var w = RB.w, h = RB.h, n = w * h, nC = RB.nC, nE = RB.nE, lC = RB.lC, lE = RB.lE, top = 0, p;
    // log10 of the fractions per pixel (dots counted, segments and fills estimated)
    for (p = 0; p < n; p++) {
      if (nC[p]) { var a = Math.log10(nC[p]); if (a > lC[p]) lC[p] = a; }
      if (nE[p]) { var b = Math.log10(nE[p]); if (b > lE[p]) lE[p] = b; }
      if (lC[p] > top) top = lC[p];
      if (lE[p] > top) top = lE[p];
    }
    RB.top = top;
    var den = Math.log10(1 + Math.max(top, 1));
    function stamp(lv, cov, tv, K) {
      var off = K.off, val = K.val, nk = val.length;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var q = y * w + x, l = lv[q];
        if (l === NONE) continue;
        var t = Math.log10(1 + l) / den;
        if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && lv[q - 1] !== NONE && lv[q + 1] !== NONE && lv[q - w] !== NONE && lv[q + w] !== NONE) {
          cov[q] = 255; if (tv[q] < t) tv[q] = t; continue;
        }
        for (var i = 0, j = 0; i < nk; i++, j += 2) {
          var xx = x + off[j], yy = y + off[j + 1];
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          var u = yy * w + xx; if (cov[u] < val[i]) cov[u] = val[i]; if (tv[u] < t) tv[u] = t;
        }
      }
    }
    stamp(lC, RB.cC, RB.tC, kernel(rad * dpr));
    stamp(lE, RB.cE, RB.tE, kernel((rad + 0.6) * dpr));
    var d = RB.img.data, g0 = COL.cloudRGB, g1 = COL.cloudDarkRGB, e0 = COL.errRGB, e1 = COL.errDarkRGB, cC = RB.cC, cE = RB.cE, tC = RB.tC, tE = RB.tE;
    for (p = 0; p < n; p++) {
      var qq = p * 4, ac = cC[p], ae = cE[p];
      if (!(ac | ae)) { d[qq + 3] = 0; continue; }
      var tc = tC[p], te = tE[p];
      var cr = g0[0] + (g1[0] - g0[0]) * tc, cg = g0[1] + (g1[1] - g0[1]) * tc, cb = g0[2] + (g1[2] - g0[2]) * tc;
      if (!ae) { d[qq] = cr; d[qq + 1] = cg; d[qq + 2] = cb; d[qq + 3] = ac; continue; }
      var er = e0[0] + (e1[0] - e0[0]) * te, eg = e0[1] + (e1[1] - e0[1]) * te, eb = e0[2] + (e1[2] - e0[2]) * te;
      var e = ae / 255, gg = ac / 255 * (1 - e), al = e + gg;
      d[qq] = (er * e + cr * gg) / al; d[qq + 1] = (eg * e + cg * gg) / al; d[qq + 2] = (eb * e + cb * gg) / al;
      d[qq + 3] = al * 255;
    }
    RB.ctx.putImageData(RB.img, 0, 0);
    ctx.drawImage(RB.cvs, m.l, m.t, PW, PH);
  }

  // the legend entry for the shading: fractions in one screen pixel at the darkest point of the view
  var densEl = document.getElementById('dens-key'), densText = '';
  function densityKey() {
    if (!densEl) return;
    var l = RB.top, t;
    if (l < 0.5) t = 'one dot per fraction, darker where they pile up';
    else if (l < 4) t = 'darker means more fractions per pixel, up to about ' + fmtInt(Math.pow(10, l)) + ' here';
    else t = 'darker means more fractions per pixel, up to about 10' + hsup(Math.floor(l)) + ' here';
    if (t !== densText) { densText = t; densEl.innerHTML = t; }
  }

  // ---------------------------------------------------------------- drawing
  var grid = null, gridW = 0, gridH = 0, CELL = 7, gridScore = null;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    m.l = W < 520 ? 44 : 54;
    PW = W - m.l - m.r; PH = H - m.t - m.b;
    draw();
  }

  function line(x1, y1, x2, y2, color, width, dash) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.strokeStyle = color; ctx.lineWidth = width || 1; ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]);
  }
  function label(text, x, y, color, opts) {
    opts = opts || {};
    ctx.font = (opts.weight || 400) + ' ' + (opts.size || 12) + 'px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = opts.align || 'left'; ctx.textBaseline = opts.base || 'alphabetic';
    if (opts.halo !== false) { ctx.lineWidth = 4; ctx.strokeStyle = COL['--surface']; ctx.lineJoin = 'round'; ctx.strokeText(text, x, y); }
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  }
  // a line y = c (score view) or y = c * x (digits view), clipped to the plot
  function levelLine(c, color, width, dash) {
    var xa = st.cx0, xb = st.cx1;
    line(sx(xa), sy(yOf(c, xa)), sx(xb), sy(yOf(c, xb)), color, width, dash);
  }
  var placedLevel = [];
  function levelLabel(c, text, color, opts) {
    // above the line: at the right end, else further left, else at the left end; skipped if there is no room
    var spots = [[m.l + PW - 6, 'right'], [m.l + PW * 0.62, 'right'], [m.l + 150, 'left']];
    ctx.font = ((opts && opts.weight) || 400) + ' ' + ((opts && opts.size) || 12) + 'px system-ui, sans-serif';
    var w = ctx.measureText(text).width;
    for (var i = 0; i < spots.length; i++) {
      var px = spots[i][0], al = spots[i][1], py = sy(yOf(c, xAt(px))) - 6;
      if (py < m.t + 10 || py > m.t + PH) continue;
      var a = al === 'right' ? px - w : px, b = a + w;
      var clash = placedLevel.some(function (r) { return Math.abs(r[2] - py) < 14 && a < r[1] + 8 && b > r[0] - 8; });
      if (clash) continue;
      placedLevel.push([a, b, py]);
      label(text, px, py, color, Object.assign({ align: al }, opts || {}));
      return;
    }
  }

  function xTicks() {
    var span = st.cx1 - st.cx0, ticks = [];
    function room(px) { return ticks.every(function (t) { return Math.abs(t.px - px) >= 46; }); }
    if (st.cx1 <= 7.5) {
      for (var e = 0; e <= 7; e++) {
        var x = e, px = sx(x);
        if (x >= st.cx0 - 1e-9 && x <= st.cx1 + 1e-9) ticks.push({ x: x, px: px, label: bLabel(Math.pow(10, e)), major: true });
      }
      [2, 5].forEach(function (mm) {
        for (var e2 = 0; e2 <= 6; e2++) {
          var v = mm * Math.pow(10, e2), x2 = Math.log10(v), p2 = sx(x2);
          if (x2 >= st.cx0 && x2 <= st.cx1 && room(p2)) ticks.push({ x: x2, px: p2, label: bLabel(v) });
        }
      });
      if (span < 0.9) {                             // deep zoom: 1..9 multiples
        for (var e3 = 0; e3 <= 6; e3++) for (var mm3 = 1; mm3 <= 9; mm3++) {
          var v3 = mm3 * Math.pow(10, e3), x3 = Math.log10(v3), p3 = sx(x3);
          if (x3 >= st.cx0 && x3 <= st.cx1 && room(p3)) ticks.push({ x: x3, px: p3, label: bLabel(v3) });
        }
      }
    } else {
      var raw = span / Math.max(3, PW / 110), mag = Math.pow(10, Math.floor(Math.log10(raw)));
      var step = [1, 2, 5, 10].map(function (k) { return k * mag; }).find(function (s) { return s >= raw; });
      step = Math.max(1, Math.round(step));
      for (var xk = Math.ceil(st.cx0 / step) * step; xk <= st.cx1; xk += step) ticks.push({ x: xk, px: sx(xk), label: '10' + sup(xk), major: true });
    }
    return ticks;
  }
  function yTicks() {
    var span = st.cyMax - st.cyMin, raw = span / Math.max(3, PH / 60), mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = [1, 2, 5, 10].map(function (k) { return k * mag; }).find(function (s) { return s >= raw; });
    var out = [];
    for (var y = Math.ceil(st.cyMin / step) * step; y <= st.cyMax + 1e-9; y += step) out.push(+y.toFixed(6));
    return out;
  }

  function draw() {
    if (!(PW > 0 && PH > 0) || !COL['--ink']) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var x0 = st.cx0, x1 = st.cx1;

    // grid and axes
    var xt = xTicks(), yt = yTicks();
    yt.forEach(function (y) {
      var py = sy(y);
      line(m.l, py, m.l + PW, py, COL['--grid'], 1);
      label(y >= 10000 ? fmtInt(y) : String(y), m.l - 7, py + 4, COL['--muted'], { align: 'right', halo: false });
    });
    xt.forEach(function (t) {
      line(t.px, m.t, t.px, m.t + PH, COL['--grid'], 1);
      label(t.label, t.px, m.t + PH + 17, COL['--muted'], { align: 'center', halo: false });
    });
    line(m.l, m.t + PH, m.l + PW, m.t + PH, COL['--line'], 1);
    label('denominator b, placed by its number of digits', m.l + PW / 2, H - 6, COL['--muted'], { align: 'center', halo: false, size: 12 });
    ctx.save(); ctx.translate(13, m.t + PH / 2); ctx.rotate(-Math.PI / 2);
    label(st.view === 'score' ? 'score' : 'correct decimals', 0, 0, COL['--muted'], { align: 'center', halo: false, size: 12 });
    ctx.restore();

    ctx.save();
    ctx.beginPath(); ctx.rect(m.l, m.t, PW, PH); ctx.clip();

    // Legendre band beyond 10^6
    if (x1 > X_CLOUD) {
      var xs = Math.max(x0, X_CLOUD), n = 60;
      ctx.beginPath(); ctx.moveTo(sx(xs), sy(st.cyMin));
      for (var i = 0; i <= n; i++) {
        var xx = xs + (x1 - xs) * i / n;
        ctx.lineTo(sx(xx), sy(st.view === 'score' ? 2 + Math.log10(2) / xx : 2 * xx + Math.log10(2)));
      }
      ctx.lineTo(sx(x1), sy(st.cyMin)); ctx.closePath();
      ctx.fillStyle = COL['--band']; ctx.fill();
    }
    // history
    if (st.history) HISTORY.forEach(function (h) { levelLine(h.v, COL['--muted'], 1); });
    // floor 2
    levelLine(2, COL['--muted'], 1, [2, 3]);
    // proved
    if (st.proved) levelLine(6.0446, COL['--proved'], 2);

    // the fractions: the table up to 10^6, beyond it computed for the view; every one a dot of the same size
    var i0 = firstIndexAtLeast(x0), i1 = firstIndexAtLeast(x1 + 1e-9);
    grid = new Int32Array((gridW = Math.ceil(PW / CELL) + 1) * (gridH = Math.ceil(PH / CELL) + 1)).fill(-1);
    if (!gridScore || gridScore.length !== grid.length) gridScore = new Float32Array(grid.length);
    computeDyn();
    rbBegin();
    var nPts = cloudToBitmap(i0, i1) + dynToBitmap();
    RB.n += nPts;
    var few = nPts < 400 && !dynSegs.length;
    rbFinish(few ? 3 : 2);
    densityKey();
    // the fractions that break the ceiling once more on top, ringed, when there are only a few
    var brs = [], BRMAX = 150;
    for (var q = i0; q < i1 && brs.length <= 2 * BRMAX; q++) if (cloud.score[q] > st.nu && (st.all || cloud.reduced[q])) brs.push(cloud.log10b[q], cloud.score[q]);
    for (var q1 = 0; q1 < dyn.n && brs.length <= 2 * BRMAX; q1++) if (dyn.s[q1] > st.nu) brs.push(dyn.x[q1], dyn.s[q1]);
    for (var q3 = 0; q3 < far.length && brs.length <= 2 * BRMAX; q3++) {
      var k3 = far[q3]; if (conv.score[k3] > st.nu && conv.log10q[k3] >= x0 && conv.log10q[k3] <= x1) brs.push(conv.log10q[k3], conv.score[k3]);
    }
    if (brs.length <= 2 * BRMAX) for (var q2 = 0; q2 < brs.length; q2 += 2) dot(sx(brs[q2]), sy(yOf(brs[q2 + 1], brs[q2])), few ? 3.6 : 3.2, COL['--err'], true);
    // convergents beyond the cloud
    for (var f = 0; f < far.length; f++) {
      var kk = far[f], xk = conv.log10q[kk];
      if (xk < x0 || xk > x1) continue;
      // drawn like every other fraction (they are among the computed ones too); breakers were ringed above
      var sk = conv.score[kk], pxk = sx(xk), pyk = sy(yOf(sk, xk));
      dot(pxk, pyk, 2, sk > st.nu ? COL['--err'] : COL['--cloud'], false);
      putGrid(pxk, pyk, -(kk + 2), sk + 10);   // convergents win the cell
    }
    // the reader's fraction
    if (st.mine && st.mine.x >= x0 && st.mine.x <= x1) {
      var mx = sx(st.mine.x), my = sy(yOf(st.mine.score, st.mine.x));
      ctx.beginPath(); ctx.arc(mx, my, 6.5, 0, 2 * Math.PI); ctx.strokeStyle = COL['--accent-ink']; ctx.lineWidth = 2; ctx.stroke();
      var mr = mx > m.l + PW - 140;
      drawFrac(st.mine.num, st.mine.den, mx + (mr ? -11 : 11), my, COL['--accent-ink'], mr ? 'right' : 'left', 14);
    }
    ctx.restore();

    // labels outside the clip so halos are not cut
    ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t - 2, PW, PH + 4); ctx.clip();
    placedLevel = [];
    // the ceiling's own label sits at the right end; reserve its spot first
    var hyR = sy(yOf(st.nu, xAt(m.l + PW - 14)));
    placedLevel.push([m.l + PW - 120, m.l + PW, hyR + (hyR < m.t + 26 ? 18 : -9)]);
    placedLevel.push([m.l + PW - 118, m.l + PW, m.t + 12]);          // zoom buttons
    if (st.proved) levelLabel(6.0446, PW > 520 ? 'proved 6.0446 for μ(π) and 6.0455 for every b ≥ 2' : 'proved 6.0446 and 6.0455', COL['--proved'], { weight: 600 });
    if (st.history) HISTORY.slice().reverse().forEach(function (h) { levelLabel(h.v, h.t, COL['--muted'], { size: 11.5 }); });
    if (st.view === 'score' && sy(2) < m.t + PH - 4 && sy(2) > m.t + 16 && Math.abs(sy(2) - sy(st.nu)) > 18) label('Dirichlet’s floor at 2', m.l + 8, sy(2) - 6, COL['--muted'], { size: 11.5 });
    labelNotables(i0, i1);
    // lines that lie outside the vertical range: a marker at the edge
    function offRange(c, text, color) {
      var yr = sy(yOf(c, xAt(m.l + PW - 14)));
      if (yr >= m.t && yr <= m.t + PH) return false;
      var up = yr < m.t;
      label(text + (PW < 520 ? (up ? ' ↑' : ' ↓') : (up ? ' ↑ above this range' : ' ↓ below this range')), m.l + PW - (up ? 124 : 8), up ? (c === st.nu ? m.t + 32 : m.t + 14) : m.t + PH - 22, color, { align: 'right', weight: 600, size: 12 });
      return true;
    }
    if (st.proved && st.yfit) offRange(6.0446, PW < 520 ? 'proved 6.0446' : 'proved bound 6.0446', COL['--proved']);
    if (offRange(st.nu, 'ceiling ν = ' + st.nu.toFixed(4), COL['--ink'])) { ctx.restore(); return; }
    // ceiling
    var cy0 = sy(yOf(st.nu, x0)), cy1 = sy(yOf(st.nu, x1));
    line(m.l, cy0, m.l + PW, cy1, COL['--ink'], 2, [7, 5]);
    var hx = m.l + PW - 14, hy = sy(yOf(st.nu, xAt(hx)));
    if (hy > m.t - 4 && hy < m.t + PH + 4) {
      ctx.beginPath(); ctx.arc(hx, hy, 6, 0, 2 * Math.PI); ctx.fillStyle = COL['--ink']; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = COL['--surface']; ctx.stroke();
      label('ν = ' + st.nu.toFixed(4), hx - 12, hy + (hy < m.t + 26 ? 18 : -9), COL['--ink'], { align: 'right', weight: 650, size: 13 });
    }
    // hover + flash rings
    [st.hover, st.flash && (performance.now() - st.flashT < 1600) ? st.flash : null].forEach(function (h, n2) {
      if (!h) return;
      var p = pointXY(h);
      if (!p) return;
      ctx.beginPath(); ctx.arc(sx(p.x), sy(yOf(p.s, p.x)), n2 ? 11 : 7, 0, 2 * Math.PI);
      ctx.strokeStyle = n2 ? COL['--accent'] : COL['--ink']; ctx.lineWidth = 2; ctx.stroke();
    });
    ctx.restore();
  }

  function dot(px, py, r, color, ring) {
    ctx.beginPath(); ctx.arc(px, py, r, 0, 2 * Math.PI);
    ctx.fillStyle = color; ctx.fill();
    if (ring) { ctx.lineWidth = 1.5; ctx.strokeStyle = COL['--surface']; ctx.stroke(); }
  }
  function putGrid(px, py, idx, score) {
    var gx = Math.floor((px - m.l) / CELL), gy = Math.floor((py - m.t) / CELL);
    if (gx < 0 || gy < 0 || gx >= gridW || gy >= gridH) return;
    var o = gy * gridW + gx;
    if (!gridScore || gridScore.length !== grid.length) gridScore = new Float32Array(grid.length);
    if (grid[o] === -1 || score > gridScore[o]) { grid[o] = idx; gridScore[o] = score; }
  }

  function labelNotables(i0, i1) {
    var hyR = sy(yOf(st.nu, xAt(m.l + PW - 14)));
    var yL = hyR + (hyR < m.t + 26 ? 18 : -9);
    var placed = [[m.l + PW - 130, m.l + PW, yL - 14, yL + 3]];   // the ceiling's label: [left, right, top, bottom]
    if (st.view === 'score') placed.push([m.l + 4, m.l + 130, sy(2) - 20, sy(2) - 2]);   // "Dirichlet's floor at 2"
    if (st.mine && st.mine.x >= st.cx0 && st.mine.x <= st.cx1) {   // the reader's fraction and its label
      var mx = sx(st.mine.x), my = sy(yOf(st.mine.score, st.mine.x)), mw = fracWidth(st.mine.num, st.mine.den, 14);
      var mr = mx > m.l + PW - 140;
      placed.push([mr ? mx - 11 - mw : mx - 8, mr ? mx + 8 : mx + 11 + mw, my - 18, my + 20]);
    }
    // lab: [numerator, denominator] (drawn stacked) or plain text
    function tryLabel(x, s, lab, color) {
      if (x < st.cx0 || x > st.cx1) return;
      var px = sx(x), py = sy(yOf(s, x));
      if (py < m.t + 8 || py > m.t + PH - 4) return;
      var isF = Array.isArray(lab), size = 14, w;
      if (isF) w = fracWidth(lab[0], lab[1], size);
      else { ctx.font = '600 12.5px system-ui, sans-serif'; w = ctx.measureText(lab).width; }
      var right = px < m.l + PW - w - 20, lx = px + (right ? 9 : -9);
      var top = isF ? py - size - 2 : py - 18, bot = isF ? py + size + 4 : py - 4;
      var a = right ? lx : lx - w, b = a + w;
      for (var k = 0; k < placed.length; k++) {
        var r = placed[k];
        if (a < r[1] + 6 && b > r[0] - 6 && top < r[3] + 2 && bot > r[2] - 2) return;
      }
      placed.push([a, b, top, bot]);
      if (isF) drawFrac(lab[0], lab[1], lx, py, color, right ? 'left' : 'right', size);
      else label(lab, lx, py - 7, color, { align: right ? 'left' : 'right', weight: 600, size: 12.5 });
    }
    if (st.cx1 - st.cx0 < 60) NOTABLE.forEach(function (b) {
      var i = b - 2; tryLabel(cloud.log10b[i], cloud.score[i], [String(cloud.a[i]), String(b)], cloud.score[i] > st.nu ? COL['--err'] : COL['--ink-2']);
    });
    if (st.all) tryLabel(cloud.log10b[0], cloud.score[0], ['6', '2'], cloud.score[0] > st.nu ? COL['--err'] : COL['--ink-2']);
    // breakers, when there are only a few in view
    var list = [];
    for (var i = i0; i < i1 && list.length < 9; i++) if (cloud.score[i] > st.nu && (st.all || cloud.reduced[i])) list.push(i);
    if (list.length <= 8) list.forEach(function (i2) {
      tryLabel(cloud.log10b[i2], cloud.score[i2], [String(cloud.a[i2]), String(cloud.b[i2])], COL['--err']);
    });
    var fl = [];
    for (var f = 0; f < far.length && fl.length < 7; f++) {
      var k = far[f]; if (conv.score[k] > st.nu && conv.log10q[k] >= st.cx0 && conv.log10q[k] <= st.cx1) fl.push(k);
    }
    if (fl.length <= 6) fl.forEach(function (k2) {
      var ex = convStr(k2);
      tryLabel(conv.log10q[k2], conv.score[k2], [shortDigits(ex[0]), shortDigits(ex[1])], COL['--err']);
    });
  }

  // exact numerator and denominator (strings) of convergent k, and of the computed fraction j
  var convCache = new Map();
  function convStr(k) {
    if (conv.exact[k]) return conv.exact[k];
    if (!convCache.has(k)) { var e = PQ(k); convCache.set(k, [e[0].toString(), e[1].toString()]); if (convCache.size > 400) convCache.delete(convCache.keys().next().value); }
    return convCache.get(k);
  }
  function dynFrac(j) {
    var k = dyn.k[j], e0 = PQ(k), e1 = PQ(k + 1), u = BigInt(dyn.u[j]), v = BigInt(dyn.v[j]);
    return { a: u * e0[0] + v * e1[0], b: u * e0[1] + v * e1[1] };
  }
  function isConvAt(x) {                          // b = q_k for some k (x = log10 b)
    var lo = 0, hi = conv.K - 1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (conv.log10q[mid] < x - 1e-9) lo = mid + 1; else hi = mid; }
    return Math.abs(conv.log10q[lo] - x) < 1e-9;
  }

  // a point id -> {x, s}
  function pointXY(id) {
    if (id === 'mine') return st.mine ? { x: st.mine.x, s: st.mine.score } : null;
    if (id >= N) { var j = id - N; return j < dyn.n ? { x: dyn.x[j], s: dyn.s[j] } : null; }
    if (id >= 0) return { x: cloud.log10b[id], s: cloud.score[id] };
    var k = -id - 2; return { x: conv.log10q[k], s: conv.score[k] };
  }

  // ---------------------------------------------------------------- animation
  function schedule() { if (!raf) raf = requestAnimationFrame(tick); }
  function tick() {
    raf = 0;
    var yt = yTarget(), E = reduceMotion ? 1 : 0.22, more = false;
    var sC = st.cx1 - st.cx0, sT = st.x1 - st.x0;
    var ls = Math.log(sC) + (Math.log(sT) - Math.log(sC)) * E;
    var c0 = st.cx0 + (st.x0 - st.cx0) * E;
    if (Math.abs(ls - Math.log(sT)) < 2e-3 && Math.abs(c0 - st.x0) < 1e-4 * sT) { st.cx0 = st.x0; st.cx1 = st.x1; }
    else { st.cx0 = c0; st.cx1 = c0 + Math.exp(ls); more = true; }
    var dyT = yt[1] - st.cyMax, dyB = yt[0] - st.cyMin;
    if (Math.abs(dyT) < 1e-3 * yt[1] && Math.abs(dyB) < 1e-3) { st.cyMax = yt[1]; st.cyMin = yt[0]; }
    else {
      st.cyMax = reduceMotion ? yt[1] : Math.exp(Math.log(st.cyMax) + (Math.log(yt[1]) - Math.log(st.cyMax)) * E);
      st.cyMin += dyB * E; more = true;
    }
    if (st.flash && performance.now() - st.flashT < 1700) more = true;
    draw();
    if (more) schedule();
  }
  function setView(a, b, immediate) {
    var span = Math.min(Math.max(b - a, 0.25), 10450);
    a = Math.max(-0.02 * span, Math.min(a, X_END + 0.05 * span - span));
    st.x0 = a; st.x1 = a + span;
    if (immediate) { st.cx0 = st.x0; st.cx1 = st.x1; }
    host.querySelectorAll('[data-view]').forEach(function (c) {
      var v = c.getAttribute('data-view').split(',').map(Number);
      c.setAttribute('aria-pressed', Math.abs(v[0] - st.x0) < 1e-6 && Math.abs(v[1] - st.x1) < 1e-6 ? 'true' : 'false');
    });
    schedule();
  }
  // + and − zoom about the middle; a wide view that starts near b = 1 zooms about its left edge instead, so zooming
  // in from the far range comes back to the small denominators rather than to 10^5000
  function zoomCenter() { return st.x1 - st.x0 > 20 && st.x0 <= 10 ? st.x0 : (st.x0 + st.x1) / 2; }
  var HOME = [0.2, 6.35];
  function goHome() { setFit(false); setView(HOME[0], HOME[1]); }
  function zoomAt(xc, factor, immediate) {
    var span = st.x1 - st.x0, ns = Math.min(Math.max(span * factor, 0.25), 10450);
    setView(xc - (xc - st.x0) * ns / span, xc - (xc - st.x0) * ns / span + ns, immediate);
  }

  // ---------------------------------------------------------------- ceiling, list, status
  function setNu(v, fromSlider) {
    st.nu = Math.max(1, Math.min(10, v));
    if (!fromSlider) nuIn.value = st.nu;
    nuOut.innerHTML = '';
    var i = document.createElement('i'); i.textContent = 'ν';
    nuOut.appendChild(i); nuOut.appendChild(document.createTextNode(' = ' + st.nu.toFixed(4)));
    host.querySelectorAll('[data-nu]').forEach(function (c) { c.setAttribute('aria-pressed', Math.abs(+c.getAttribute('data-nu') - st.nu) < 1e-9 ? 'true' : 'false'); });
    updatePanel();
    schedule();
  }

  var panelPending = false;
  function updatePanel() {
    if (panelPending) return; panelPending = true;
    requestAnimationFrame(function () { panelPending = false; renderPanel(); });
  }
  function renderPanel() {
    var nu = st.nu, rows = [], count = 0;
    var sc = cloud.score, red = cloud.reduced;
    for (var i = 0; i < N; i++) if (sc[i] > nu && (st.all || red[i])) { count++; if (rows.length < 300) rows.push(i); }
    var farCount = 0;
    for (var f = 0; f < far.length; f++) { var k = far[f]; if (conv.score[k] > nu) { farCount++; if (rows.length < 300) rows.push(-(k + 2)); } }
    // status
    var S = statusFor(nu);
    statusEl.innerHTML = '';
    var head = document.createElement('div'); head.className = 'head';
    var badge = document.createElement('span'); badge.className = 'badge';
    badge.style.background = S.fill ? COL[S.color] : 'transparent';
    badge.style.border = '2px solid ' + COL[S.color];
    head.appendChild(badge); head.appendChild(document.createTextNode(S.head));
    var body = document.createElement('div'); body.innerHTML = S.body;
    statusEl.appendChild(head); statusEl.appendChild(body);
    // caption
    var total = count + farCount;
    var tail, lt = st.all ? '' : ' in lowest terms', verb = total === 1 || total === 0 ? ' breaks' : ' break';
    if (nu <= 2) tail = ' on this page' + verb + ' it, and infinitely many more do.';
    else if (nu <= LEG6) tail = verb + ' it. The list has every one' + lt + ' with <i>b</i> ≤ 10' + hsup(6) + ' and the convergents beyond. Further out, other fractions in the shaded band may break it too.';
    else tail = verb + ' it. The list is complete for all fractions' + lt + ' with 2 ≤ <i>b</i> &lt; 10' + hsup(Math.floor(X_END)) +
      (st.all ? ' (fractions not in lowest terms only up to <i>b</i> = 10' + hsup(6) + ').' : '.');
    capEl.innerHTML = '<b>' + (total === 0 ? 'No fraction' : fmtInt(total) + (total === 1 ? ' fraction' : ' fractions')) + '</b>' +
      tail + (total > rows.length ? ' First ' + rows.length + ' shown.' : '');
    // rows
    listEl.innerHTML = '';
    if (!rows.length) {
      var tr0 = document.createElement('tr'), td0 = document.createElement('td');
      td0.colSpan = 3; td0.className = 'empty'; td0.textContent = 'None.'; tr0.appendChild(td0); listEl.appendChild(tr0);
    }
    rows.forEach(function (id) {
      var tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td'), s = document.createElement('td');
      a.className = 'frac';
      if (id >= 0) {
        var A = cloud.a[id], B = cloud.b[id];
        var g = M.gcd(A, B);
        a.innerHTML = sfrac(A, B) + (g > 1 ? ' = ' + sfrac(A / g, B / g) : '');
        b.textContent = fmtInt(B); s.textContent = fmtScore(cloud.score[id]);
      } else {
        var kk = -id - 2, ex = convStr(kk);
        a.innerHTML = sfrac(shortDigits(ex[0]), shortDigits(ex[1]));
        if (ex[1].length <= 200) a.title = ex[0] + '/' + ex[1];
        b.textContent = digitsOf(conv.log10q[kk]).toLocaleString('en-US') + ' digits'; s.textContent = fmtScore(conv.score[kk]);
      }
      tr.appendChild(a); tr.appendChild(b); tr.appendChild(s);
      tr.tabIndex = 0;
      tr.addEventListener('click', function () { focusOn(id); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') focusOn(id); });
      listEl.appendChild(tr);
    });
  }
  function statusFor(nu) {
    if (nu <= 2) return { color: '--err', fill: true, head: 'Broken infinitely often',
      body: 'Every irrational number has infinitely many fractions with a score above 2 (Dirichlet, 1842), so every ceiling at 2 or below is broken infinitely often.' };
    if (nu < S22) return { color: '--err', fill: false, head: 'Broken, but maybe not forever',
      body: 'The fractions listed break it. It’s believed that only finitely many do (the conjecture μ(π) = 2), and the bound proved in the paper starts at 6.0446.' };
    if (nu <= 6.0446) return { color: '--muted', fill: true, head: 'No fraction is known to break it',
      body: 'No fraction with 2 ≤ <i>b</i> &lt; 10<sup>39\u202F133\u202F898</sup> breaks it. The highest score among those is 3.4292…, from ' + sfrac('22', '7') + ' (the paper’s continued-fraction computation). It isn’t proved that none further out does.' };
    if (nu < 6.0455) return { color: '--proved', fill: false, head: 'Broken only finitely often (proved)',
      body: 'Since μ(π) ≤ 6.0446, only finitely many fractions break this ceiling, and none with <i>b</i> &lt; 10<sup>39\u202F133\u202F898</sup> does. The paper also gives an explicit <i>b</i><sub>0</sub> beyond which none can.' };
    return { color: '--proved', fill: true, head: 'Never broken (proved)',
      body: '|π − ' + AB + '| &gt; <i>b</i><sup>−6.0455</sup> for every fraction ' + AB + ' with <i>b</i> ≥ 2 (Theorem E1 of the paper), so no fraction breaks a ceiling at 6.0455 or above.' };
  }
  function focusOn(id) {
    var p = pointXY(id); if (!p) return;
    var span = st.x1 - st.x0;
    if (p.x < st.x0 + 0.05 * span || p.x > st.x1 - 0.05 * span) setView(p.x - span / 2, p.x + span / 2);
    st.flash = id; st.flashT = performance.now(); schedule();
  }

  // ---------------------------------------------------------------- tooltip
  function showTip(id, px, py) {
    tip.innerHTML = '';
    function row(text, cls, html) { var d = document.createElement('div'); if (cls) d.className = cls; if (html) d.innerHTML = text; else d.textContent = text; tip.appendChild(d); }
    if (id === 'mine') {
      row(sfrac(st.mine.num, st.mine.den), 'v', true); row('score ' + fmtScore(st.mine.score)); row(sciFromLog(st.mine.log10err) + ' from π', 'l', true);
    } else if (id >= N) {
      var j = id - N; if (j >= dyn.n) { tip.classList.remove('show'); return; }
      var fr = dynFrac(j), as = fr.a.toString(), bs = fr.b.toString(), sc = dyn.s[j], lerr = -sc * dyn.x[j];
      if (bs.length < 1900) { var r = M.scoreOf(fr.a, fr.b, PD.digits); if (r.ok) { sc = r.score; lerr = r.log10err; } }
      row(sfrac(shortDigits(as, 22), shortDigits(bs, 22)) + (dyn.low[j] ? '' : ' <span class="l">(not in lowest terms)</span>'), 'v', true);
      row('score ' + fmtScore(sc) + (sc > st.nu ? ' · breaks ν' : ''));
      row(sciFromLog(lerr) + ' from π', 'l', true);
      row((bs.length <= 15 ? 'b = ' + fmtInt(Number(bs)) : 'b has ' + bs.length.toLocaleString('en-US') + ' digits') +
        (dyn.low[j] && isConvAt(dyn.x[j]) ? ' · a convergent of π' : ''), 'l');
    } else if (id >= 0) {
      var A = cloud.a[id], B = cloud.b[id];
      var g = M.gcd(A, B);
      row(sfrac(A, B) + (g > 1 ? ' = ' + sfrac(A / g, B / g) + ' <span class="l">(not in lowest terms)</span>' : ''), 'v', true);
      row('score ' + fmtScore(cloud.score[id]) + (cloud.score[id] > st.nu ? ' · breaks ν' : ''));
      row(sciFromLog(Math.log10(cloud.err[id])) + ' from π', 'l', true);
      row('b = ' + fmtInt(B) + (isConv[id] ? ' · a convergent of π' : ''), 'l');
    } else {
      var k = -id - 2, ex = convStr(k);
      row(sfrac(shortDigits(ex[0], 22), shortDigits(ex[1], 22)), 'v', true);
      row('score ' + fmtScore(conv.score[k]) + (conv.score[k] > st.nu ? ' · breaks ν' : ''));
      row(sciFromLog(-conv.score[k] * conv.log10q[k]) + ' from π', 'l', true);
      row('b has ' + digitsOf(conv.log10q[k]).toLocaleString('en-US') + ' digits · convergent no. ' + k + ' · next partial quotient ' + conv.aNext[k], 'l');
    }
    tip.classList.add('show');
    var tw = tip.offsetWidth, th = tip.offsetHeight;
    var left = px + 14 + tw > W ? px - 14 - tw : px + 14, top = Math.max(0, py - th - 10);
    tip.style.left = Math.max(0, left) + 'px'; tip.style.top = top + 'px';
  }
  function hitTest(px, py) {
    if (!grid) return null;
    var best = null, bd = 22 * 22;
    if (st.mine) { var pm = pointXY('mine'), dxm = sx(pm.x) - px, dym = sy(yOf(pm.s, pm.x)) - py; if (dxm * dxm + dym * dym < bd) { bd = dxm * dxm + dym * dym; best = 'mine'; } }
    var gx = Math.floor((px - m.l) / CELL), gy = Math.floor((py - m.t) / CELL);
    for (var dy = -3; dy <= 3; dy++) for (var dx = -3; dx <= 3; dx++) {
      var x = gx + dx, y = gy + dy;
      if (x < 0 || y < 0 || x >= gridW || y >= gridH) continue;
      var id = grid[y * gridW + x]; if (id === -1) continue;
      var p = pointXY(id); if (!p) continue;
      var ex = sx(p.x) - px, ey = sy(yOf(p.s, p.x)) - py, d2 = ex * ex + ey * ey;
      if (d2 < bd) { bd = d2; best = id; }
    }
    return best;
  }

  // ---------------------------------------------------------------- input
  var pointers = new Map(), drag = null;
  function localXY(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function nearCeiling(px, py) { return Math.abs(sy(yOf(st.nu, xAt(px))) - py) < 10; }
  function nuFrom(px, py) {
    var y = yAt(py);
    return st.view === 'score' ? y : y / Math.max(xAt(px), 1e-6);
  }
  canvas.addEventListener('pointerdown', function (e) {
    canvas.setPointerCapture(e.pointerId);
    var p = localXY(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) { var ps = Array.from(pointers.values()); drag = { pinch: Math.abs(ps[0][0] - ps[1][0]) || 1, x0: st.x0, x1: st.x1 }; return; }
    drag = nearCeiling(p[0], p[1]) ? { ceiling: true } : { pan: p[0], x0: st.x0, x1: st.x1 };
    if (!drag.ceiling) canvas.classList.add('grabbing');
    tip.classList.remove('show');
  });
  canvas.addEventListener('pointermove', function (e) {
    var p = localXY(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    if (drag && drag.pinch && pointers.size === 2) {
      var ps = Array.from(pointers.values()), d = Math.abs(ps[0][0] - ps[1][0]) || 1, mid = (ps[0][0] + ps[1][0]) / 2;
      var span = (drag.x1 - drag.x0) * drag.pinch / d, xc = xAt(mid);
      setView(xc - (xc - st.x0) * span / (st.x1 - st.x0), xc - (xc - st.x0) * span / (st.x1 - st.x0) + span, true);
      return;
    }
    if (drag && drag.ceiling) { setNu(nuFrom(p[0], p[1])); return; }
    if (drag && drag.pan !== undefined) {
      var dxp = p[0] - drag.pan, sh = -dxp / PW * (drag.x1 - drag.x0);
      setView(drag.x0 + sh, drag.x1 + sh, true); return;
    }
    canvas.style.cursor = nearCeiling(p[0], p[1]) ? 'ns-resize' : 'crosshair';
    var id = hitTest(p[0], p[1]);
    if (id !== st.hover) { st.hover = id; schedule(); }
    if (id !== null) showTip(id, p[0], p[1]); else tip.classList.remove('show');
  });
  function endDrag(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) { drag = null; canvas.classList.remove('grabbing'); }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', function () { st.hover = null; tip.classList.remove('show'); schedule(); });
  canvas.addEventListener('wheel', function (e) {
    // zoom only with a pinch gesture (ctrlKey) or once the plot has focus, so the page still scrolls past it
    if (!e.ctrlKey && document.activeElement !== canvas) return;
    e.preventDefault();
    var dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
    zoomAt(xAt(localXY(e)[0]), Math.exp(dy * (e.ctrlKey ? 0.01 : 0.0015)), true);
  }, { passive: false });
  canvas.addEventListener('dblclick', function (e) { zoomAt(xAt(localXY(e)[0]), e.shiftKey ? 2.5 : 0.4); });
  canvas.addEventListener('keydown', function (e) {
    var span = st.x1 - st.x0, step = e.shiftKey ? 0.1 : 0.01;
    if (e.key === 'ArrowUp') setNu(st.nu + step);
    else if (e.key === 'ArrowDown') setNu(st.nu - step);
    else if (e.key === 'ArrowLeft') setView(st.x0 - span * 0.1, st.x1 - span * 0.1);
    else if (e.key === 'ArrowRight') setView(st.x0 + span * 0.1, st.x1 + span * 0.1);
    else if (e.key === '+' || e.key === '=') zoomAt(zoomCenter(), 0.6);
    else if (e.key === '-' || e.key === '_') zoomAt(zoomCenter(), 1.7);
    else if (e.key === 'Home' || e.key === '0') goHome();
    else return;
    e.preventDefault();
  });
  host.querySelectorAll('[data-zoom]').forEach(function (b) {
    b.addEventListener('click', function () {
      var z = b.getAttribute('data-zoom');
      if (z === 'home') goHome(); else zoomAt(zoomCenter(), z === 'in' ? 0.5 : 2);
    });
  });
  function setFit(on) {
    st.yfit = on;
    host.querySelectorAll('[data-yfit]').forEach(function (o) { o.setAttribute('aria-pressed', (o.getAttribute('data-yfit') === '1') === on ? 'true' : 'false'); });
    schedule();
  }
  host.querySelectorAll('[data-yfit]').forEach(function (b) { b.addEventListener('click', function () { setFit(b.getAttribute('data-yfit') === '1'); }); });
  host.querySelectorAll('[data-view]').forEach(function (c) {
    c.addEventListener('click', function () {
      var v = c.getAttribute('data-view').split(',').map(Number);
      setFit(v[1] > 50);                           // the far views fit their vertical range
      setView(v[0], v[1]);
    });
  });
  host.querySelectorAll('[data-nu]').forEach(function (c) { c.addEventListener('click', function () { setNu(+c.getAttribute('data-nu')); }); });
  host.querySelectorAll('[data-y]').forEach(function (b) {
    b.addEventListener('click', function () {
      st.view = b.getAttribute('data-y');
      host.querySelectorAll('[data-y]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      var yt = yTarget(); st.cyMin = yt[0]; st.cyMax = yt[1];
      schedule();
    });
  });
  nuIn.addEventListener('input', function () { setNu(+nuIn.value, true); });
  document.getElementById('opt-proved').addEventListener('change', function (e) { st.proved = e.target.checked; schedule(); });
  document.getElementById('opt-history').addEventListener('change', function (e) { st.history = e.target.checked; schedule(); });
  document.getElementById('opt-all').addEventListener('change', function (e) { st.all = e.target.checked; updatePanel(); schedule(); });

  // the reader's own fraction
  var mineOut = document.getElementById('mine-out');
  document.getElementById('mine').addEventListener('submit', function (e) {
    e.preventDefault();
    var raw = document.getElementById('mine-in').value, f = null;
    try { f = M.parseFraction(raw); } catch (err) { f = null; }
    if (!f) { mineOut.textContent = 'Type a fraction like 22/7 or 3141592653/1000000000.'; return; }
    var r = M.scoreOf(f.a, f.b, PD.digits);
    if (!r.ok) {
      mineOut.textContent = r.why === 'b1' ? 'The denominator must be at least 2 (with b = 1 there is no score, since log 1 = 0).'
        : 'This fraction is too close to π to measure with the 2000 decimals this page carries.';
      return;
    }
    st.mine = { x: M.log10Big(f.b), score: r.score, log10err: r.log10err, num: shortDigits(f.a.toString()), den: shortDigits(f.b.toString()) };
    mineOut.innerHTML = sfrac(st.mine.num, st.mine.den) + '&ensp;score ' + fmtScore(r.score) + ', distance to π ' + sciFromLog(r.log10err) +
      (r.lowest ? '' : ' (in lowest terms ' + sfrac(shortDigits(r.reducedA), shortDigits(r.reducedB)) + ')') +
      (r.score > st.nu ? ' · breaks ν' : ' · below ν') + '.';
    if (st.mine.x < st.x0 || st.mine.x > st.x1) { var span = st.x1 - st.x0; if (st.mine.x > st.x1) setView(Math.max(0, st.mine.x - span * 0.7), Math.max(0, st.mine.x - span * 0.7) + span); else setView(Math.max(0, st.mine.x - span * 0.3), Math.max(0, st.mine.x - span * 0.3) + span); }
    st.flash = 'mine'; st.flashT = performance.now();
    schedule();
  });

  // ---------------------------------------------------------------- start
  readColors();
  if (document.fonts && document.fonts.load) document.fonts.load('14px KaTeX_Main').then(function () { schedule(); }, function () {});
  document.addEventListener('themechange', function () { readColors(); renderPanel(); draw(); });
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas); else window.addEventListener('resize', resize);
  var yt0 = yTarget(); st.cyMin = yt0[0]; st.cyMax = yt0[1];
  resize();
  setNu(3);
  // expose for tests
  window.__explorer = { st: st, setNu: setNu, setView: setView, cloud: cloud, conv: conv, dyn: dyn, dynSegs: dynSegs, draw: draw, RB: RB };
})();
