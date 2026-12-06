/* Shared page behaviour: KaTeX, copy buttons, the episode player. */
(function () {
  'use strict';
  // ---- KaTeX ----
  function renderMath() {
    if (!window.renderMathInElement) return;
    window.renderMathInElement(document.body, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '\\[', right: '\\]', display: true },
        { left: '\\(', right: '\\)', display: false }
      ],
      ignoredClasses: ['no-math'],
      trust: function (ctx) { return ctx.command === '\\htmlClass'; },
      strict: false,
      throwOnError: false
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderMath);
  else renderMath();

  // ---- copy buttons ----
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var src = document.getElementById(btn.getAttribute('data-copy'));
      if (!src) return;
      var text = src.innerText.replace(/\n?Copy$/, '').trim();
      var done = function () { var t = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = t; }, 1400); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
    });
  });

  // ---- video player ----
  // A card plays its own file if content/videos.toml gives one, else its YouTube video (youtube-nocookie, nothing loads
  // before the click), else in the local preview the rendered video in site/media/; otherwise it stays "coming soon".
  // The player is a dialog with the browser's own controls (full screen, speed, captions), the chapters, and for an
  // episode the previous and next episode. The teaser under the series plays in the same dialog, on its own.
  var cards = Array.prototype.slice.call(document.querySelectorAll('.ep[data-label]'));
  if (cards.length) {
    var box = document.querySelector('.videos');
    var series = cards.filter(function (c) { return c.parentNode === box; });
    var wheel = series.length ? makeWheel(box, series) : null;
    var eps = cards.map(function (card) {
      var th = card.querySelector('.thumb'), n = card.getAttribute('data-ep'), label = card.getAttribute('data-label');
      return {
        card: card, n: n, label: label, title: card.getAttribute('data-title'),
        what: n ? 'episode ' + n : 'the ' + label.toLowerCase(), w: series.indexOf(card),   // w: place on the wheel, or -1
        yt: th.getAttribute('data-yt'), src: th.getAttribute('data-src'), vtt: th.getAttribute('data-vtt'), ok: false,
        chapters: Array.prototype.map.call(card.querySelectorAll('li[data-t]'), function (li) {
          return { t: +li.getAttribute('data-t'), label: li.textContent.replace(/^\s*\S+\s+/, '').trim(), stamp: li.querySelector('.t').textContent };
        })
      };
    });
    var dlg = document.createElement('dialog');
    dlg.className = 'player';
    dlg.setAttribute('aria-label', 'Video player');
    dlg.innerHTML =
      '<div class="player-head">' +
        '<button type="button" class="pbtn prev" aria-label="Previous episode">‹</button>' +
        '<div class="player-title"></div>' +
        '<a class="pyt" target="_blank" rel="noopener" hidden>YouTube</a>' +
        '<button type="button" class="pbtn next" aria-label="Next episode">›</button>' +
        '<button type="button" class="pbtn close" aria-label="Close">✕</button>' +
      '</div>' +
      '<div class="player-body"><div class="stage"></div><ol class="player-chapters"></ol></div>';
    document.body.appendChild(dlg);
    var stage = dlg.querySelector('.stage'), list = dlg.querySelector('.player-chapters'), titleEl = dlg.querySelector('.player-title');
    var cur = -1, media = null, ytLink = dlg.querySelector('.pyt');
    var prevBtn = dlg.querySelector('.prev'), nextBtn = dlg.querySelector('.next');
    function sibling(i, d) {                            // the previous (d = -1) or next (d = 1) episode, if it plays
      var a = eps[i], b = eps[i + d];
      return a && b && a.w >= 0 && b.w >= 0 && b.ok ? b : null;
    }
    ytLink.addEventListener('click', function () {      // continue on YouTube where the page's player is
      if (media && media.tagName === 'VIDEO') { ytLink.href = ytLink.href.replace(/&t=\d+s$/, '') + '&t=' + Math.floor(media.currentTime) + 's'; media.pause(); }
    });

    function markChapter(t) {
      var lis = list.children, on = 0;
      for (var i = 0; i < lis.length; i++) if (+lis[i].getAttribute('data-t') <= t + 0.5) on = i;
      for (var j = 0; j < lis.length; j++) lis[j].classList.toggle('on', j === on);
    }
    function seek(t) {
      if (!media) return;
      if (media.tagName === 'VIDEO') { media.currentTime = t; media.play().catch(function () {}); }
      else media.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [t, true] }), '*');
      markChapter(t);
    }
    function stop() {                                   // pause, and stop the download
      if (media && media.tagName === 'VIDEO') { media.pause(); media.removeAttribute('src'); media.load(); }
      stage.innerHTML = ''; media = null;
    }
    function open(i, t) {
      var ep = eps[i];
      if (!ep || !ep.ok) return;
      cur = i; t = t || 0;
      stop();
      if (wheel && ep.w >= 0) wheel.go(ep.w);           // after closing, the wheel shows the last episode played
      ytLink.hidden = !ep.yt || ep.mode === 'yt';
      if (ep.yt) ytLink.href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(ep.yt);
      if (ep.mode === 'yt') {
        media = document.createElement('iframe');
        media.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(ep.yt) + '?autoplay=1&rel=0&enablejsapi=1&start=' + Math.floor(t);
        media.title = ep.label + ', ' + ep.title;
        media.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';
        media.allowFullscreen = true;
      } else {
        var v = media = document.createElement('video');
        v.controls = true; v.playsInline = true; v.preload = 'auto'; v.src = ep.src;
        var tr = document.createElement('track');
        tr.kind = 'captions'; tr.srclang = 'en'; tr.label = 'English'; tr.src = ep.vtt;
        v.appendChild(tr);
        v.addEventListener('loadedmetadata', function () { if (t) v.currentTime = t; v.play().catch(function () {}); }, { once: true });
        v.addEventListener('timeupdate', function () { if (v === media) markChapter(v.currentTime); });
        v.addEventListener('ended', function () { if (v === media && sibling(cur, 1)) nextBtn.focus(); });
      }
      stage.appendChild(media);
      titleEl.innerHTML = '';
      var k = document.createElement('span'); k.className = 'k'; k.textContent = ep.label;
      titleEl.appendChild(k); titleEl.appendChild(document.createTextNode(ep.title));
      list.innerHTML = '';
      ep.chapters.forEach(function (c) {
        var li = document.createElement('li'), b = document.createElement('button');
        li.setAttribute('data-t', c.t);
        b.type = 'button';
        b.innerHTML = '<span class="t"></span><span class="c"></span>';
        b.querySelector('.t').textContent = c.stamp; b.querySelector('.c').textContent = c.label;
        b.addEventListener('click', function () { seek(c.t); });
        li.appendChild(b); list.appendChild(li);
      });
      markChapter(t);
      prevBtn.hidden = nextBtn.hidden = ep.w < 0;      // the teaser has no neighbours
      prevBtn.disabled = !sibling(i, -1);
      nextBtn.disabled = !sibling(i, 1);
      if (!dlg.open) dlg.showModal();
      media.focus();
    }
    prevBtn.addEventListener('click', function () { if (sibling(cur, -1)) open(cur - 1); });
    nextBtn.addEventListener('click', function () { if (sibling(cur, 1)) open(cur + 1); });
    dlg.querySelector('.close').addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });   // a click on the backdrop
    dlg.addEventListener('close', function () { stop(); cur = -1; });

    function ready(i) {
      var ep = eps[i];
      ep.ok = true;
      ep.card.classList.add('playable');
      var hit = ep.card.querySelector('.hit'), soon = ep.card.querySelector('.soon');
      if (soon) soon.remove();
      if (hit) { hit.hidden = false; hit.addEventListener('click', function () { open(i, 0); }); }
      ep.card.querySelectorAll('li[data-t]').forEach(function (li) {
        li.tabIndex = 0; li.setAttribute('role', 'button');
        li.setAttribute('aria-label', 'Play ' + ep.what + ' from ' + li.textContent.trim());
        li.addEventListener('click', function () { open(i, +li.getAttribute('data-t')); });
        li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i, +li.getAttribute('data-t')); } });
      });
    }
    // which source: an own file given in content/videos.toml (R2 or any URL) plays in this player; else the YouTube
    // video; else, only in the local preview (serve.py), the rendered video linked in site/media/
    var preview = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    eps.forEach(function (ep, i) {
      var local = ep.card.querySelector('.thumb').getAttribute('data-local') === '1';
      if (ep.src && !local) { ep.mode = 'file'; ready(i); return; }
      if (!preview || !ep.src) { if (ep.yt) { ep.mode = 'yt'; ready(i); } return; }
      fetch(ep.src, { method: 'HEAD' }).then(function (r) {
        if (r.ok && /^video\//.test(r.headers.get('content-type') || 'video/')) { ep.mode = 'file'; ready(i); }
        else if (ep.yt) { ep.mode = 'yt'; ready(i); }
      }, function () { if (ep.yt) { ep.mode = 'yt'; ready(i); } });
    });
  }

  // ---- the episodes on a wheel ----
  // One episode in front, the others on a wheel that turns about a vertical axis behind it. The arrows, the numbers,
  // the arrow keys, a click on a neighbour, a swipe and a sideways trackpad scroll all turn it. The series has an order,
  // so the wheel stops at episodes 1 and 6 rather than going round.
  function makeWheel(box, cards) {
    if (!box || !document.documentElement.classList.contains('js')) return null;
    var n = cards.length, cur = 0, pos = 0, PHI = 25, drag = null, quiet = false, wt = 0;
    var svg = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; };
    var nav = document.createElement('div');
    nav.className = 'wheel-nav';
    nav.innerHTML = '<button type="button" class="wbtn prev" aria-label="Previous episode">' + svg('M15 5l-7 7 7 7') + '</button>' +
                    '<button type="button" class="wbtn next" aria-label="Next episode">' + svg('M9 5l7 7-7 7') + '</button>';
    var pips = document.createElement('div');
    pips.className = 'wheel-pips';
    cards.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = c.getAttribute('data-ep');
      b.title = c.getAttribute('data-title');
      b.setAttribute('aria-label', 'Episode ' + c.getAttribute('data-ep') + ', ' + c.getAttribute('data-title'));
      b.addEventListener('click', function () { go(i); });
      pips.appendChild(b);
      var img = c.querySelector('img');
      if (img) img.draggable = false;
    });
    box.appendChild(nav);
    box.appendChild(pips);
    box.setAttribute('role', 'region');
    box.setAttribute('aria-roledescription', 'carousel');
    box.setAttribute('aria-label', 'Episodes');
    var prev = nav.querySelector('.prev'), next = nav.querySelector('.next');
    prev.addEventListener('click', function () { go(cur - 1); });
    next.addEventListener('click', function () { go(cur + 1); });

    function step() { return 0.55 * (cards[0].offsetWidth || 600); }       // pixels of drag per episode
    function place(p) {                                 // p, the episode in front (fractional while dragging)
      var W = cards[0].offsetWidth || 600, R = 1.6 * W;
      cards.forEach(function (c, i) {
        var d = i - p, a = Math.max(-100, Math.min(100, d * PHI)), ad = Math.abs(a);
        // on the wheel, plus a step back for the cards beside the front one, so that their near edge stays behind it
        var back = -R - 0.22 * W * Math.min(1, Math.abs(d));
        c.style.transform = 'translateZ(' + back.toFixed(1) + 'px) rotateY(' + a.toFixed(2) + 'deg) translateZ(' + R.toFixed(1) + 'px)';
        c.style.zIndex = String(100 - Math.round(Math.abs(d) * 10));
        c.style.opacity = ad <= 55 ? '' : String(Math.max(0, 1 - (ad - 55) / 20).toFixed(3));
        c.style.visibility = ad >= 75 ? 'hidden' : '';
        c.style.setProperty('--fog', Math.min(0.8, Math.abs(d) * 0.42).toFixed(3));
      });
    }
    function setCur(i) {
      cur = i;
      cards.forEach(function (c, j) {
        var on = j === i, hit = c.querySelector('.hit');
        c.classList.toggle('on', on);
        if (on) c.removeAttribute('aria-hidden'); else c.setAttribute('aria-hidden', 'true');
        if (hit) hit.tabIndex = on ? 0 : -1;
        pips.children[j].setAttribute('aria-current', on ? 'true' : 'false');
      });
      prev.disabled = i === 0;
      next.disabled = i === n - 1;
    }
    function go(i) {
      i = Math.max(0, Math.min(n - 1, i));
      var a = document.activeElement, inCard = cards.some(function (c) { return c.contains(a); });
      pos = i;
      setCur(i);
      place(i);
      if (inCard && !cards[i].contains(a)) pips.children[i].focus();   // focus never stays on a card turned away
    }
    function rubber(p) { return p < 0 ? p * 0.3 : p > n - 1 ? n - 1 + (p - n + 1) * 0.3 : p; }

    // a click on a neighbour turns it to the front (and doesn't play it); the click that ends a drag does nothing
    box.addEventListener('click', function (e) {
      var c = e.target.closest('.ep');
      if (quiet || (c && !c.classList.contains('on'))) {
        e.preventDefault(); e.stopPropagation();
        if (!quiet && c) go(cards.indexOf(c));
      }
    }, true);
    // swipe or drag
    box.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || !e.target.closest('.thumb')) return;
      drag = { x: e.clientX, y: e.clientY, p: pos, id: e.pointerId, moved: false };
    });
    box.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved) {
        if (Math.abs(dx) < 8) return;
        if (Math.abs(e.clientY - drag.y) > Math.abs(dx)) { drag = null; return; }    // vertical, so the page scrolls
        drag.moved = true;
        box.classList.add('dragging');
        try { box.setPointerCapture(e.pointerId); } catch (err) { /* not needed for the drag itself */ }
      }
      pos = rubber(drag.p - dx / step());
      place(pos);
      var r = Math.max(0, Math.min(n - 1, Math.round(pos)));
      if (r !== cur) setCur(r);
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      if (!d.moved) return;
      box.classList.remove('dragging');
      quiet = true;
      setTimeout(function () { quiet = false; }, 0);
      // a quarter of a step in one direction is enough to turn to the next episode
      go(pos > d.p ? Math.ceil(pos - 0.25) : Math.floor(pos + 0.25));
    }
    box.addEventListener('pointerup', endDrag);
    box.addEventListener('pointercancel', endDrag);
    // sideways trackpad scroll (vertical scrolling stays the page's)
    box.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || drag) return;
      e.preventDefault();
      box.classList.add('dragging');
      pos = Math.max(-0.35, Math.min(n - 0.65, pos + e.deltaX * (e.deltaMode === 1 ? 16 : 1) / step()));
      place(pos);
      var r = Math.max(0, Math.min(n - 1, Math.round(pos)));
      if (r !== cur) setCur(r);
      clearTimeout(wt);
      wt = setTimeout(function () { box.classList.remove('dragging'); go(Math.round(pos)); }, 160);
    }, { passive: false });
    box.addEventListener('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        go(cur + (e.key === 'ArrowRight' ? 1 : -1));
      }
    });
    // "More and chapters" stays open or closed for every episode, so the height doesn't jump while turning
    box.addEventListener('toggle', function (e) {
      if (e.target.tagName !== 'DETAILS') return;
      box.querySelectorAll('details').forEach(function (x) { if (x !== e.target && x.open !== e.target.open) x.open = e.target.open; });
    }, true);
    window.addEventListener('resize', function () { place(pos); });

    box.classList.add('dragging');                      // the first placement without animation
    setCur(0);
    place(0);
    box.classList.add('spun');
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.remove('dragging'); }); });
    return { go: go };
  }
})();
