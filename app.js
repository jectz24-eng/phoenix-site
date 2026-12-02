/* ============================================================
   PHOENIX · option EMBER
   One rAF loop drives Lenis, the bird drift, the ember canvas,
   the scroll temperature ramp and the counters. Reveals are
   scroll driven with timeout fallbacks so a background tab still
   paints. Market numbers are live only.
   ============================================================ */
(function () {
  'use strict';

  var CFG = (window.PHOENIX || {});
  var LINKS = CFG.links || {};
  var CA = (CFG.ca || '').trim();

  var docEl = document.documentElement;

  /* ── toast ──────────────────────────────────────────────── */
  var toastEl = document.getElementById('toast');
  var toastT = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('in');
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove('in'); }, 2300);
  }

  /* ── Lenis (never gated on prefers-reduced-motion) ──────── */
  var lenis = null;
  if (window.Lenis) {
    lenis = new window.Lenis({
      duration: 1.2,
      smoothWheel: true,
      syncTouch: false,
      respectReducedMotion: false,
      easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); }
    });
    window.__lenis = lenis;
  }

  /* ── reveals ────────────────────────────────────────────── */
  var pending = [].slice.call(document.querySelectorAll('[data-reveal]'));
  function reveal(el) {
    el.classList.add('in');
    if (el.classList.contains('num')) startCount(el);
  }
  function checkReveals() {
    if (!pending.length) return;
    var vh = window.innerHeight || 800;
    var still = [];
    for (var i = 0; i < pending.length; i++) {
      var el = pending[i];
      var r = el.getBoundingClientRect();
      if (r.top < vh * 0.93 && r.bottom > -vh * 0.6) reveal(el);
      else still.push(el);
    }
    pending = still;
  }
  function revealAllNear(mult) {
    var vh = (window.innerHeight || 800) * (mult || 1.4);
    var still = [];
    for (var i = 0; i < pending.length; i++) {
      var el = pending[i];
      var r = el.getBoundingClientRect();
      if (r.top < vh) reveal(el); else still.push(el);
    }
    pending = still;
  }
  /* safety nets: an IntersectionObserver style gate never fires in a
     hidden tab, so force anything near the viewport after load too */
  setTimeout(checkReveals, 60);
  setTimeout(function () { revealAllNear(1.4); }, 700);
  setTimeout(function () { revealAllNear(1.4); }, 1800);
  /* a hidden tab stops rAF entirely, so keep a slow timer going too */
  setInterval(function () { if (document.hidden) checkReveals(); }, 500);
  window.addEventListener('scroll', checkReveals, { passive: true });

  /* ── counters ───────────────────────────────────────────── */
  var counters = [];
  function startCount(block) {
    var el = block.querySelector('[data-count]');
    if (!el || el.dataset.done) return;
    el.dataset.done = '1';
    counters.push({
      el: el,
      to: parseFloat(el.getAttribute('data-count')) || 0,
      pre: el.getAttribute('data-prefix') || '',
      suf: el.getAttribute('data-suffix') || '',
      grp: el.getAttribute('data-group') === '1',
      t0: 0
    });
  }
  function fmt(c, v) {
    var n = Math.round(v);
    var s = c.grp ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : String(n);
    return c.pre + s + c.suf;
  }
  function runCounters(now) {
    if (!counters.length) return;
    var keep = [];
    for (var i = 0; i < counters.length; i++) {
      var c = counters[i];
      if (!c.t0) c.t0 = now;
      var p = Math.min(1, (now - c.t0) / 1250);
      var e = 1 - Math.pow(1 - p, 3);
      c.el.textContent = fmt(c, c.to * e);
      if (p < 1) keep.push(c);
    }
    counters = keep;
  }

  /* ── scroll temperature ramp (opacity only) ─────────────── */
  var f1 = document.getElementById('f1');
  var f2 = document.getElementById('f2');
  var f3 = document.getElementById('f3');
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  var lastRamp = -1;
  function ramp() {
    var max = (docEl.scrollHeight - window.innerHeight) || 1;
    var p = clamp01((window.scrollY || 0) / max);
    if (Math.abs(p - lastRamp) < 0.0015) return;
    lastRamp = p;
    f1.style.opacity = clamp01((p - 0.08) / 0.30).toFixed(3);
    f2.style.opacity = clamp01((p - 0.42) / 0.34).toFixed(3);
    f3.style.opacity = clamp01((p - 0.86) / 0.11).toFixed(3);
  }

  /* ── bird drift (cursor + scroll) ───────────────────────── */
  var bird = document.getElementById('birdFly');
  var heroEl = document.querySelector('.hero');
  var fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  var tx = 0, ty = 0, tr = 0, cx = 0, cy = 0, cr = 0;
  var pmx = 0, pmy = 0;

  if (fine) {
    window.addEventListener('pointermove', function (e) {
      var w = window.innerWidth || 1, h = window.innerHeight || 1;
      pmx = (e.clientX / w) - 0.5;
      pmy = (e.clientY / h) - 0.5;
    }, { passive: true });
  }

  function birdTargets() {
    var sy = window.scrollY || 0;
    var hh = heroEl ? heroEl.offsetHeight : 800;
    var s = clamp01(sy / Math.max(1, hh));
    tx = pmx * 30 + s * 46;
    ty = pmy * 20 - s * 78;
    tr = pmx * 1.6 - s * 3.2;
  }

  /* ── ember particles (capped, hero only) ────────────────── */
  var cv = document.getElementById('embers');
  var ctx = cv ? cv.getContext('2d', { alpha: true }) : null;
  var P = [], CW = 0, CH = 0, DPR = 1, heroOn = true;
  var TINTS = ['253,181,35', '253,83,25', '253,232,207'];

  function sizeCanvas() {
    if (!cv || !heroEl) return;
    var w = heroEl.clientWidth, h = heroEl.clientHeight;
    if (!w || !h) return;
    DPR = Math.min(1.5, window.devicePixelRatio || 1);
    CW = w; CH = h;
    cv.width = Math.round(w * DPR);
    cv.height = Math.round(h * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  function seed() {
    P.length = 0;
    var n = CW < 700 ? 20 : 36;
    for (var i = 0; i < n; i++) {
      P.push({
        x: Math.random() * CW,
        y: Math.random() * CH,
        r: 0.9 + Math.random() * 2.1,
        v: 10 + Math.random() * 26,
        d: Math.random() * Math.PI * 2,
        w: 0.4 + Math.random() * 0.9,
        a: 0.18 + Math.random() * 0.5,
        c: TINTS[(Math.random() * TINTS.length) | 0]
      });
    }
  }
  function drawEmbers(dt) {
    if (!ctx || !heroOn || !CW) return;
    ctx.clearRect(0, 0, CW, CH);
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      p.y -= p.v * dt;
      p.d += p.w * dt;
      p.x += Math.sin(p.d) * 14 * dt;
      if (p.y < -12) { p.y = CH + 10; p.x = Math.random() * CW; }
      ctx.globalAlpha = p.a;
      ctx.fillStyle = 'rgba(' + p.c + ',1)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ── one loop ───────────────────────────────────────────── */
  var running = true, prev = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!running) { prev = now; return; }
    if (lenis) lenis.raf(now);

    var dt = prev ? Math.min(0.05, (now - prev) / 1000) : 0.016;
    prev = now;

    checkReveals();
    runCounters(now);
    ramp();
    spy();

    if (bird) {
      birdTargets();
      var k = 1 - Math.pow(0.001, dt);
      cx += (tx - cx) * k;
      cy += (ty - cy) * k;
      cr += (tr - cr) * k;
      bird.style.transform = 'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0) rotate(' + cr.toFixed(3) + 'deg)';
    }
    drawEmbers(dt);
  }
  requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', function () {
    running = !document.hidden;
    prev = 0;
    if (!document.hidden) {
      if (lenis) lenis.start();
      revealAllNear(1.1);
      ramp();
      load();
    }
  });

  if (heroEl && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      heroOn = es[0].isIntersecting;
      if (!heroOn && ctx && CW) ctx.clearRect(0, 0, CW, CH);
    }, { rootMargin: '80px' }).observe(heroEl);
  }

  function onResize() {
    sizeCanvas();
    seed();
    lastRamp = -1;
    ramp();
    fitCA();
  }
  var rq = false;
  window.addEventListener('resize', function () {
    if (rq) return;
    rq = true;
    requestAnimationFrame(function () { rq = false; onResize(); });
  }, { passive: true });

  /* ── nav: real scrolling, never a hash URL ──────────────── */
  var navBtns = [].slice.call(document.querySelectorAll('.sticker button'));
  [].forEach.call(document.querySelectorAll('[data-go]'), function (btn) {
    btn.addEventListener('click', function () {
      var el = document.getElementById(btn.getAttribute('data-go'));
      if (!el) return;
      var strip = document.getElementById('strip');
      var nav = document.getElementById('sticker');
      var navH = (nav && window.innerWidth > 900) ? nav.offsetHeight + 22 : 0;
      var off = (strip ? strip.offsetHeight : 0) + navH + 14;
      var y = el.getBoundingClientRect().top + (window.scrollY || 0) - off;
      if (y < 0) y = 0;
      if (lenis) lenis.scrollTo(y, { duration: 1.4 });
      else window.scrollTo({ top: y, behavior: 'smooth' });
    });
  });

  var marks = ['top', 'story', 'ladder', 'market', 'buy'].map(function (id) {
    return { id: id, el: document.getElementById(id) };
  }).filter(function (m) { return m.el; });
  var curMark = '';
  function spy() {
    var y = (window.scrollY || 0) + 200;
    var cur = marks.length ? marks[0].id : '';
    for (var i = 0; i < marks.length; i++) {
      if (marks[i].el.getBoundingClientRect().top + (window.scrollY || 0) <= y) cur = marks[i].id;
    }
    if (cur === curMark) return;
    curMark = cur;
    for (var j = 0; j < navBtns.length; j++) {
      navBtns[j].classList.toggle('on', navBtns[j].getAttribute('data-go') === cur);
    }
  }

  /* ── contract address ───────────────────────────────────── */
  var caText = document.getElementById('caText');
  var caCopy = document.getElementById('caCopy');
  if (CA) {
    caText.textContent = CA;
    caText.classList.remove('empty');
    caCopy.disabled = false;
    caCopy.addEventListener('click', function () {
      var done = function () {
        caCopy.textContent = 'COPIED';
        toast('Contract address copied');
        setTimeout(function () { caCopy.textContent = 'COPY'; }, 1800);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(CA).then(done, done);
      } else {
        var t = document.createElement('textarea');
        t.value = CA; document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(t); done();
      }
    });
  } else {
    caText.textContent = 'not launched yet';
    caText.classList.add('empty');
    caCopy.disabled = true;
  }

  function fitCA() {
    if (!CA || !caText) return;
    /* always start from the full address at the natural size */
    caText.textContent = CA;
    caText.style.fontSize = '';
    var size = parseFloat(getComputedStyle(caText).fontSize) || 13;
    var guard = 0;
    while (caText.scrollWidth > caText.clientWidth + 1 && size > 10 && guard++ < 30) {
      size -= 0.5;
      caText.style.fontSize = size + 'px';
    }
    /* narrow screens: shorten the middle rather than clipping the end.
       Copy still puts the complete address on the clipboard. */
    var keep = CA.length;
    while (caText.scrollWidth > caText.clientWidth + 1 && keep > 12) {
      keep -= 2;
      var head = Math.ceil(keep / 2), tail = keep - head;
      caText.textContent = CA.slice(0, head) + '\u2026' + CA.slice(CA.length - tail);
    }
    caText.title = CA;
  }

  /* ── buy buttons ────────────────────────────────────────── */
  [].forEach.call(document.querySelectorAll('[data-buy]'), function (a) {
    if (LINKS.buy) {
      a.setAttribute('href', LINKS.buy);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
    } else {
      a.setAttribute('role', 'button');
      a.setAttribute('tabindex', '0');
      a.addEventListener('click', function (e) { e.preventDefault(); toast('The buy link goes live at launch'); });
    }
  });

  /* ── footer links ───────────────────────────────────────── */
  [].forEach.call(document.querySelectorAll('[data-link]'), function (a) {
    var key = a.getAttribute('data-link');
    var url = LINKS[key];
    if (key === 'dex' && !url && CA) url = 'https://dexscreener.com/solana/' + CA;
    if (url) {
      a.setAttribute('href', url);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
    } else {
      a.classList.add('off');
      a.setAttribute('role', 'button');
      a.setAttribute('tabindex', '0');
      a.setAttribute('aria-disabled', 'true');
      a.addEventListener('click', function (e) { e.preventDefault(); toast('Link goes live at launch'); });
    }
  });

  /* ── live market (Dexscreener only, nothing invented) ───── */
  var els = {
    price: document.getElementById('mPrice'),
    cap: document.getElementById('mCap'),
    chg: document.getElementById('mChg'),
    liq: document.getElementById('mLiq'),
    note: document.getElementById('mNote'),
    sCap: document.getElementById('sCap'),
    sChg: document.getElementById('sChg')
  };

  function quiet(txt) {
    ['price', 'cap', 'chg', 'liq'].forEach(function (k) {
      els[k].textContent = txt;
      els[k].className = 'cval quiet';
    });
    els.sCap.textContent = txt; els.sCap.className = 'sval quiet';
    els.sChg.textContent = txt; els.sChg.className = 'sval quiet';
  }
  function money(n) {
    n = Number(n);
    if (!isFinite(n)) return 'no data';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n.toFixed(2);
  }
  function price(p) {
    p = Number(p);
    if (!isFinite(p) || p <= 0) return 'no data';
    if (p >= 1) return '$' + p.toFixed(4);
    if (p >= 0.0001) return '$' + p.toFixed(6);
    return '$' + p.toFixed(10).replace(/0+$/, '');
  }
  function pct(ch) {
    /* a real minus sign, never an ASCII hyphen in visible copy */
    return (ch > 0 ? '+' : '') + ch.toFixed(2).replace('-', '\u2212') + '%';
  }

  function load() {
    if (!CA || document.hidden) return;
    fetch('https://api.dexscreener.com/latest/dex/tokens/' + CA)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var pairs = (d && d.pairs) || [];
        if (!pairs.length) {
          quiet('no pool yet');
          els.note.textContent = 'No liquidity pool has been found for this contract yet.';
          return;
        }
        var best = pairs.slice().sort(function (a, b) {
          return (((b.liquidity || {}).usd) || 0) - (((a.liquidity || {}).usd) || 0);
        })[0];

        els.price.className = 'cval';
        els.price.textContent = price(best.priceUsd);

        var mc = best.marketCap != null ? best.marketCap : best.fdv;
        els.cap.className = 'cval';
        els.cap.textContent = mc != null ? money(mc) : 'no data';
        els.sCap.className = 'sval';
        els.sCap.textContent = mc != null ? money(mc) : 'no data';

        var ch = Number(((best.priceChange || {}).h24));
        if (isFinite(ch)) {
          var cls = ch > 0 ? 'up' : ch < 0 ? 'down' : '';
          els.chg.className = 'cval ' + cls;
          els.chg.textContent = pct(ch);
          els.sChg.className = 'sval ' + cls;
          els.sChg.textContent = pct(ch);
        } else {
          els.chg.className = 'cval quiet'; els.chg.textContent = 'no data';
          els.sChg.className = 'sval quiet'; els.sChg.textContent = 'no data';
        }

        els.liq.className = 'cval';
        var lq = (best.liquidity || {}).usd;
        els.liq.textContent = lq != null ? money(lq) : 'no data';

        els.note.textContent = 'Live from Dexscreener, refreshed every 30 seconds.';
      })
      .catch(function () {
        els.note.textContent = 'Live data is unreachable right now. It will return on the next refresh.';
      });
  }

  if (!CA) {
    quiet('not listed yet');
    els.note.textContent = '$PHOENIX is not listed yet. These cells fill in the moment a pool exists.';
  } else {
    quiet('loading');
    els.note.textContent = 'Live from Dexscreener, refreshed every 30 seconds.';
    load();
    setInterval(load, 30000);
  }

  /* ── boot ───────────────────────────────────────────────── */
  sizeCanvas();
  seed();
  ramp();
  fitCA();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { fitCA(); onResize(); });
  }
  window.addEventListener('load', function () { onResize(); });
})();
