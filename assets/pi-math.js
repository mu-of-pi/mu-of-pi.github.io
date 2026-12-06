/* Arithmetic behind the interactive figures. No DOM here, so node can test it (tools/test_pi_math.js).
 *
 *  score(a/b) = -log|pi - a/b| / log b   (the e with |pi - a/b| = b^-e)
 *
 *  nearestCloud(bMax)   the fraction nearest to pi for every denominator 2..bMax, with its score.
 *                       |b*pi - a| is computed with pi split into three doubles (26 + 26 + 53 bits):
 *                       b*P1 and b*P2 are exact for b < 2^26, so the distance has full double accuracy.
 *  convergents(cf)      log10 q_k and the score of every convergent p_k/q_k of pi, from the partial
 *                       quotients alone: score_k = 2 + ln(alpha_{k+1} + q_{k-1}/q_k) / ln q_k,
 *                       alpha_{k+1} = [a_{k+1}; a_{k+2}, ...] (checked against a direct evaluation in
 *                       make_pi_data.py, which generated pi-data.js).
 *  lattice(cf, conv)    beyond the table: every b in a range of denominators (up to 10^10247) whose nearest
 *                       fraction is closer than a given distance, from b = u q_n + v q_{n+1} (see below).
 *  scoreOf(a, b)        exact-integer score of any fraction the reader types, with pi to 2000 decimals.
 */
(function (root) {
  'use strict';
  var P1 = 3.1415926814079285;        // pi rounded to 26 bits
  var P2 = -2.781813535079891e-08;    // next 26 bits
  var P3 = 1.2246467991473532e-16;    // rest
  var LN10 = Math.LN10;

  function gcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a; }

  // signed b*pi - a for integers a, b with b < 2^26
  function bpiMinusA(b, a) { return (b * P1 - a) + b * P2 + b * P3; }

  function nearestCloud(bMax) {
    var n = bMax - 1;
    var out = {
      n: n, b: new Float64Array(n), a: new Float64Array(n), log10b: new Float64Array(n),
      score: new Float64Array(n), err: new Float64Array(n), reduced: new Uint8Array(n)
    };
    for (var i = 0; i < n; i++) {
      var b = i + 2;
      var a = Math.round(b * Math.PI);
      var d = bpiMinusA(b, a);
      // Math.round(b*Math.PI) can be off by one only when b*pi is within 1e-9 of a half-integer
      if (Math.abs(d) > 0.5) { a += d > 0 ? 1 : -1; d = bpiMinusA(b, a); }
      var lb = Math.log(b);
      var e = Math.abs(d) / b;
      out.b[i] = b; out.a[i] = a; out.log10b[i] = lb / LN10;
      out.err[i] = e;
      out.score[i] = -Math.log(e) / lb;
      out.reduced[i] = gcd(a, b) === 1 ? 1 : 0;
    }
    return out;
  }

  // Convergents p_k/q_k, k = 0..K-tail. Exact p, q (BigInt) are kept while q has at most keepDigits digits.
  function convergents(cf, tail, keepDigits) {
    tail = tail || 40; keepDigits = keepDigits || 40;
    var K = cf.length - tail;
    var log10q = new Float64Array(K), score = new Float64Array(K), aNext = new Float64Array(K);
    var exact = [];
    var lnq = 0, r = 0;                 // r = q_k / q_{k-1}
    var hasBig = typeof BigInt === 'function';
    var pm = hasBig ? BigInt(1) : 0, qm = hasBig ? BigInt(0) : 0;
    var p = hasBig ? BigInt(cf[0]) : 0, q = hasBig ? BigInt(1) : 0;
    for (var k = 0; k < K; k++) {
      if (k === 0) { lnq = 0; r = Infinity; }
      else {
        r = (k === 1) ? cf[1] : cf[k] + 1 / r;
        lnq += Math.log(r);
        if (hasBig && exact.length === k) {
          var bk = BigInt(cf[k]);
          var pn = bk * p + pm, qn = bk * q + qm;
          pm = p; qm = q; p = pn; q = qn;
        }
      }
      if (hasBig && exact.length === k && q.toString().length <= keepDigits) exact.push([p.toString(), q.toString()]);
      log10q[k] = lnq / LN10;
      aNext[k] = cf[k + 1];
      if (k === 0) { score[k] = NaN; continue; }   // q_0 = 1: log 1 = 0, no score
      var alpha = cf[k + tail];
      for (var j = k + tail - 1; j > k; j--) alpha = cf[j] + 1 / alpha;
      score[k] = 2 + Math.log(alpha + 1 / r) / lnq;
    }
    return { K: K, log10q: log10q, score: score, aNext: aNext, exact: exact };
  }

  // ---- the fractions nearest to pi beyond the table: a walk on a lattice ---------------------------
  // For consecutive convergents p_n/q_n and p_{n+1}/q_{n+1}, every pair of integers (a, b) is
  //   (a, b) = u (p_n, q_n) + v (p_{n+1}, q_{n+1})   for exactly one pair of integers (u, v),
  // because p_{n+1} q_n - p_n q_{n+1} = (-1)^n; in particular gcd(a, b) = gcd(u, v). With theta_n = q_n pi - p_n,
  //   b pi - a = u theta_n + v theta_{n+1} = theta_n (u - v / alpha_{n+2}),   since theta_{n+1} = -theta_n / alpha_{n+2},
  // and |theta_n| = 1 / (q_n (alpha_{n+1} + q_{n-1}/q_n)). So log10 b and log10 |b pi - a| follow from small numbers
  // (u, v, q_{n+1}/q_n, alpha_{n+2}) and the logarithms log10 q_n, log10 |theta_n|, for b far beyond double range.
  // walk(xa, xb, le, emit) calls emit(x, score, u, v, n, lowest, ld) for every b in [10^xa, 10^xb) whose nearest
  // fraction a/b has |b pi - a| < 10^le (le <= log10 1/2), with x = log10 b, ld = log10 |b pi - a|, score = 1 - ld/x.
  function lattice(cf, conv) {
    var K = conv.K, N = cf.length, lq = conv.log10q;
    var alpha = new Float64Array(N);                  // alpha_k = [a_k; a_{k+1}, ...]: accurate for k < N - 40
    alpha[N - 1] = cf[N - 1];
    for (var k = N - 2; k >= 0; k--) alpha[k] = cf[k] + 1 / alpha[k + 1];
    var R = new Float64Array(K);                      // R[k] = q_k / q_{k-1}
    R[0] = Infinity; R[1] = cf[1];
    for (k = 2; k < K; k++) R[k] = cf[k] + 1 / R[k - 1];
    var lth = new Float64Array(K);                    // log10 |theta_k|
    for (k = 0; k < K; k++) lth[k] = -lq[k] - Math.log10(alpha[k + 1] + (k ? 1 / R[k] : 0));
    var NMAX = K - 3;
    function pick(target) {                           // largest n <= NMAX with log10 q_n <= target
      if (target <= lq[0]) return 0;
      var lo = 0, hi = NMAX;
      while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (lq[mid] <= target) lo = mid; else hi = mid - 1; }
      return lo;
    }
    function walk(xa, xb, le, emit, maxCount) {
      maxCount = maxCount || 1e6;
      var lL = xa + Math.log10(Math.expm1((xb - xa) * LN10));          // log10 (10^xb - 10^xa)
      // the basis (q_n, q_{n+1}) with q_n near sqrt(L / 2 eps) keeps u and v small: about sqrt(count) values of v
      var target = (lL - le - Math.log10(2)) / 2;
      if (target > lq[NMAX]) return -1;                                 // beyond the partial quotients on this page
      var n = pick(target);
      var l0 = lq[n], r = R[n + 1], ia = 1 / alpha[n + 2], lt = lth[n];
      // b = t q_n in [10^xa, 10^xb): both ends moved down by 1e-12 (relative), so that a b lying exactly on an end
      // (10^2 = 100, say) lands in the upper range despite rounding
      var Blo = Math.pow(10, xa - l0) * (1 - 1e-12), Bhi = Math.pow(10, xb - l0) * (1 - 1e-12), E = Math.pow(10, le - lt);
      var den = r + ia, count = 0;
      var vLo = Math.ceil((Blo - E) / den), vHi = Math.floor((Bhi + E) / den);
      for (var v = vLo; v <= vHi; v++) {
        var uLo = Math.max(Math.ceil(Blo - v * r), Math.floor(v * ia - E) + 1);
        var uHi = Math.min(Math.ceil(Bhi - v * r) - 1, Math.ceil(v * ia + E) - 1);
        for (var u = uLo; u <= uHi; u++) {
          var t = u + v * r;                          // b / q_n
          if (t <= 0) continue;
          var w = Math.abs(u - v * ia);               // |b pi - a| / |theta_n|
          if (w >= E || w === 0) continue;
          var x = l0 + Math.log10(t);                // b in [10^xa, 10^xb) is decided by the integer bounds on u
          var ld = lt + Math.log10(w);
          emit(x, 1 - ld / x, u, v, n, gcd(Math.abs(u), Math.abs(v)) === 1, ld);
          if (++count >= maxCount) return count;
        }
      }
      return count;
    }
    // Three-distance theorem: for q_k consecutive b, the points b pi mod 1 leave no gap longer than
    // G_k = |theta_{k-1}| + |theta_k| = |theta_k| (alpha_{k+1} + 1). So any interval of that length holds one of them.
    function log10Gap(k) { return k < 1 ? 0 : lth[k] + Math.log10(alpha[k + 1] + 1); }

    // The same lattice in the basis (q_n, q_{n+1}), walked in runs: for fixed v, consecutive u step b by q_n and
    // b pi - a by theta_n. Points with |w| < W (w = (b pi - a)/theta_n) are reported one by one; the rest of a run is
    // reported as one segment: neighbouring points on it differ in |b pi - a| by a factor at most 1 + 1/W.
    // opts: n, W (for lowest terms, multiplied by 2^(number of prime factors of v), which bounds the gaps between
    // the u coprime to v), lowest (only fractions in lowest terms), point(x, s, u, v, n, ld), span(xA, sA, xB, sB, v, uA, uB).
    function omega(v) { var c = 0; for (var p = 2; p * p <= v; p++) if (v % p === 0) { c++; while (v % p === 0) v /= p; } return c + (v > 1 ? 1 : 0); }
    function walkRuns(xa, xb, le, o) {
      var n = o.n;
      if (n > NMAX) return -1;
      var l0 = lq[n], r = R[n + 1], ia = 1 / alpha[n + 2], lt = lth[n];
      var Blo = Math.pow(10, xa - l0) * (1 - 1e-12), Bhi = Math.pow(10, xb - l0) * (1 - 1e-12), E = Math.pow(10, le - lt);
      var den = r + ia, runs = 0;
      // past the last partial quotient the basis is too short for the range: no data there
      if (n === NMAX && (Bhi - Blo + 2 * E) / den > 1e6) return -1;
      var vLo = Math.ceil((Blo - E) / den), vHi = Math.floor((Bhi + E) / den);
      function at(u, v) { var t = u + v * r, w = Math.abs(u - v * ia), x = l0 + Math.log10(t), ld = lt + Math.log10(w); return [x, 1 - ld / x, ld]; }
      for (var v = vLo; v <= vHi; v++) {
        var uLo = Math.max(Math.ceil(Blo - v * r), Math.floor(v * ia - E) + 1);
        var uHi = Math.min(Math.ceil(Bhi - v * r) - 1, Math.ceil(v * ia + E) - 1);
        if (uLo > uHi) continue;
        runs++;
        if (o.lowest && v === 0) {                     // multiples of q_n: only q_n itself is in lowest terms
          if (uLo <= 1 && 1 <= uHi) { var p0 = at(1, 0); o.point(p0[0], p0[1], 1, 0, n, p0[2]); }
          continue;
        }
        var av = Math.abs(v), W = o.W * (o.lowest && av > 1 ? Math.pow(2, omega(av)) : 1);
        var mLo = Math.max(uLo, Math.floor(v * ia - W) + 1), mHi = Math.min(uHi, Math.ceil(v * ia + W) - 1);
        for (var u = mLo; u <= mHi; u++) {
          if (u === 0 && v === 0) continue;
          if (o.lowest && gcd(Math.abs(u), av) !== 1) continue;
          if (u - v * ia === 0) continue;
          var p = at(u, v); o.point(p[0], p[1], u, v, n, p[2]);
        }
        // the segments: below w = -W and above w = W (one segment if the run does not come near w = 0);
        // for lowest terms their ends are moved to the first and last u coprime to v
        var segs = mLo > mHi ? [[uLo, uHi]] : [[uLo, mLo - 1], [mHi + 1, uHi]];
        for (var g = 0; g < segs.length; g++) {
          var sA = segs[g][0], sB = segs[g][1];
          if (o.lowest) { while (sA <= sB && gcd(Math.abs(sA), av) !== 1) sA++; while (sB >= sA && gcd(Math.abs(sB), av) !== 1) sB--; }
          if (sA > sB) continue;
          var a1 = at(sA, v), b1 = at(sB, v); o.span(a1[0], a1[1], b1[0], b1[1], v, sA, sB);
        }
      }
      return runs;
    }
    return { walk: walk, walkRuns: walkRuns, pick: pick, log10Gap: log10Gap, alpha: alpha, R: R, lth: lth, xMax: lq[NMAX] };
  }

  // exact p_n, q_n (BigInt) for any n, recomputed from checkpoints every 256 steps
  function exactConvergents(cf) {
    var marks = [[BigInt(1), BigInt(0), BigInt(cf[0]), BigInt(1)]];   // [p_{k-1}, q_{k-1}, p_k, q_k] at k = 256 i
    return function (n) {
      var i = Math.min(n >> 8, marks.length - 1), s = marks[i], k = i << 8;
      var pm = s[0], qm = s[1], p = s[2], q = s[3];
      while (k < n) {
        var a = BigInt(cf[k + 1]), pn = a * p + pm, qn = a * q + qm;
        pm = p; qm = q; p = pn; q = qn; k++;
        if ((k & 255) === 0 && (k >> 8) === marks.length) marks.push([pm, qm, p, q]);
      }
      return [p, q];
    };
  }

  // ---- big-integer helpers for fractions typed by the reader ------------------------------------
  function log10Big(x) {            // x > 0 BigInt
    var s = x.toString();
    var head = s.length > 17 ? s.slice(0, 17) : s;
    return Math.log10(Number(head)) + (s.length - head.length);
  }

  function parseFraction(text) {
    var m = String(text).replace(/\s+/g, '').match(/^(-?\d+)\/(\d+)$/);
    if (!m) return null;
    return { a: BigInt(m[1]), b: BigInt(m[2]) };
  }

  // { ok, score, log10err, sign, reducedA, reducedB } or { ok:false, why }
  function scoreOf(aBig, bBig, digits) {
    if (bBig < BigInt(2)) return { ok: false, why: 'b1' };
    var D = digits.length - 2;                         // "3." + D decimals
    var P = BigInt(digits.replace('.', ''));           // floor(pi * 10^D)
    var ten = BigInt(10) ** BigInt(D);
    var diff = P * bBig - aBig * ten;                  // ~ (pi*b - a) * 10^D, error < b
    var abs = diff < 0 ? -diff : diff;
    if (abs <= BigInt(4) * bBig) return { ok: false, why: 'precision' };
    var l10 = log10Big(abs) - D - log10Big(bBig);      // log10 |pi - a/b|
    var g = bigGcd(aBig < 0 ? -aBig : aBig, bBig);
    return {
      ok: true, log10err: l10, score: -l10 / log10Big(bBig), sign: diff > 0 ? 1 : -1,
      reducedA: (aBig / g).toString(), reducedB: (bBig / g).toString(), lowest: g === BigInt(1)
    };
  }
  function bigGcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a; }

  var api = {
    gcd: gcd, bpiMinusA: bpiMinusA, nearestCloud: nearestCloud, convergents: convergents,
    parseFraction: parseFraction, scoreOf: scoreOf, log10Big: log10Big,
    lattice: lattice, exactConvergents: exactConvergents
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PiMath = api;
})(this);
