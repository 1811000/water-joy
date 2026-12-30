/* Water Joy, the screens. Plain JavaScript, no build step. Everything stays on the phone;
   only when alerts are on do the reminder times (nothing else) go to the push server. */
(function () {
  'use strict';

  var W = Water;
  var KEY = 'waterlog.v1', BADGE_KEY = 'waterlog.badges', SAFE_KEY = 'waterlog.backup', PUSH_KEY = 'waterlog.push';
  var PUSH_SERVER = 'https://dailyjoy-push.asser1811.workers.dev';   // shared with Daily Joy; the same address is in sw.js
  var VAPID_PUBLIC = 'BPUNVuOyD3rhnzWltsrevil4lK-XCImho4chO5_s5x09Hoa6nQ912ocNqgDUwv-nq02kIBVKrMMW9muxHi-Z-yI';
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (id) { return document.getElementById(id); };
  function each(sel, fn, root) { Array.prototype.forEach.call((root || document).querySelectorAll(sel), fn); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }

  /* ---------- saved data ---------- */
  function read(k) { try { var o = JSON.parse(get(k)); return o && typeof o === 'object' ? W.sanitize(o) : null; } catch (e) { return null; } }
  // If the saved data can't be read, fall back to the daily safety copy, and keep the damaged text aside.
  function load() {
    var s = read(KEY);
    if (!s && get(KEY)) { put('waterlog.damaged', get(KEY)); s = read(SAFE_KEY); }
    return s || W.fresh();
  }
  var state = load();
  function save() {
    if (!put(KEY, JSON.stringify(state))) toast('Your phone is out of space, so this was not saved');
    planPush();
  }
  function safetyCopy() {
    if (!Object.keys(state.days).length || get('waterlog.backupDay') === today()) return;
    if (put(SAFE_KEY, JSON.stringify(state))) put('waterlog.backupDay', today());
  }

  /* ---------- words and numbers ---------- */
  function set() { return state.settings; }
  function today() { return W.dayKeyOf(set(), Date.now()); }
  function goal() { return W.goalFor(set(), today()); }
  function unit() { return set().unit; }
  function toDisp(ml) { return unit() === 'oz' ? ml / W.OZ : ml; }
  function toMl(v) { return unit() === 'oz' ? v * W.OZ : v; }
  function num(v) { var d = unit() === 'oz' ? 1 : 0; return v.toLocaleString('en-US', { maximumFractionDigits: d }); }
  function fmt(ml) { return num(toDisp(ml)); }
  function fmtU(ml) { return fmt(ml) + ' ' + unit(); }
  // Bottle style: 1,500 ml is "1.5 L".
  function short(ml) { return unit() === 'ml' && ml >= 1000 ? (Math.round(ml / 10) / 100) + ' L' : fmtU(ml); }
  function timeStr(ts) { var d = new Date(ts), h = d.getHours(); return (h % 12 || 12) + ':' + W.pad(d.getMinutes()) + (h < 12 ? ' am' : ' pm'); }
  function span(ms) { var m = Math.floor(ms / 60000), h = Math.floor(m / 60); return (h ? h + ' h' + (m % 60 ? ' ' : '') : '') + (m % 60 || !h ? m % 60 + ' min' : ''); }
  function dateStr(k, o) { return W.parseKey(k).toLocaleDateString('en-GB', o); }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  /* ---------- the glass and the two bottles ---------- */
  // k is how a drink remembers what it was: 3 glass, 0 small bottle, 1 large bottle, 2 another amount.
  // path: the outline. from/to: where the water can be, bottom and top.
  var CUPS = [
    { k: 3, name: 'Glass', w: 84, h: 110, from: 105, to: 16, path: 'M6 5 H78 L70 98 Q69 105 62 105 H22 Q15 105 14 98 Z' },
    { k: 0, name: 'Small bottle', w: 70, h: 150, from: 145, to: 26, path: 'M27 14 H43 V26 C43 36 60 42 60 60 V134 Q60 145 49 145 H21 Q10 145 10 134 V60 C10 42 27 36 27 26 Z', cap: [25, 3, 20, 10] },
    { k: 1, name: 'Large bottle', w: 90, h: 180, from: 175, to: 28, path: 'M34 15 H56 V28 C56 42 80 48 80 72 V160 Q80 175 65 175 H25 Q10 175 10 160 V72 C10 48 34 42 34 28 Z', cap: [32, 3, 26, 11] }
  ];
  function cupOf(k) { return CUPS.filter(function (c) { return c.k === k; })[0]; }
  function sizeOf(cup) { return cup.k === 3 ? set().glass : set().presets[cup.k]; }   // in the unit on screen
  function cupMl(cup) { return Math.round(toMl(sizeOf(cup)) * 10) / 10; }
  var cupIds = 0;
  function cupSvg(cup, f) {
    var id = 'cup' + (++cupIds), y = cup.from - (cup.from - cup.to) * f;
    return '<svg viewBox="0 0 ' + cup.w + ' ' + cup.h + '" aria-hidden="true"><clipPath id="' + id + '"><path d="' + cup.path + '"/></clipPath><path class="c-glass" d="' + cup.path + '"/>' +
      '<g clip-path="url(#' + id + ')"><g class="c-water" style="transform:translateY(' + y.toFixed(1) + 'px)"><rect class="c-body" width="' + cup.w + '" height="' + cup.h + '"/><rect class="c-top" width="' + cup.w + '" height="3"/></g></g>' +
      '<path class="c-line" d="' + cup.path + '"/>' + (cup.cap ? '<rect class="c-cap" x="' + cup.cap[0] + '" y="' + cup.cap[1] + '" width="' + cup.cap[2] + '" height="' + cup.cap[3] + '" rx="3"/>' : '') + '</svg>';
  }

  /* ---------- small messages ---------- */
  var toastTimer, toastFn = null;
  function toast(msg, act, fn) {
    var b = $('toastAct');
    $('toastMsg').textContent = msg;
    toastFn = fn || null; b.hidden = !act; b.textContent = act || '';
    $('toast').classList.toggle('high', !!openId); $('toast').classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, act ? 6000 : 2800);
  }
  function hideToast() { $('toast').classList.remove('show'); toastFn = null; }
  $('toastAct').addEventListener('click', function () { var f = toastFn; hideToast(); if (f) f(); });

  /* ---------- sound and confetti ---------- */
  var audio = null;
  function tone(freq, start, dur, vol) {
    if (!set().sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state !== 'running') audio.resume();   // iPhone pauses sound when the app goes to the background
      var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + start;
      o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 1.5, t + dur * .8);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol || .12, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + dur + .05);
    } catch (e) {}
  }
  function splashSound() { tone(520, 0, .12); tone(700, .09, .14); }
  function cheerSound() { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * .11, .22, .13); }); }
  function confetti() {
    if (calm || $('confetti')) return;
    var cv = el('canvas'), w = cv.width = innerWidth, h = cv.height = innerHeight, ctx = cv.getContext('2d'), t0 = performance.now(), ps = [];
    cv.id = 'confetti'; document.body.appendChild(cv);
    for (var i = 0; i < 90; i++) ps.push({ x: w / 2 + (Math.random() - .5) * 80, y: h * .62, vx: (Math.random() - .5) * 11, vy: -Math.random() * 14 - 6,
      r: Math.random() * 6 + 5, c: ['#ffc83d', '#ff7a59', '#5aa9ff', '#46c38a', '#ff6fa8', '#8f7bff'][i % 6], a: Math.random() * 6, va: (Math.random() - .5) * .4 });
    requestAnimationFrame(function frame(now) {
      ctx.clearRect(0, 0, w, h); ctx.globalAlpha = Math.max(0, Math.min(1, 1.6 - (now - t0) / 1600));
      ps.forEach(function (p) {
        p.vy += .35; p.x += p.vx; p.y += p.vy; p.a += p.va; p.vx *= .99;
        ctx.setTransform(Math.cos(p.a), Math.sin(p.a), -Math.sin(p.a), Math.cos(p.a), p.x, p.y);
        ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (now - t0 < 2600) requestAnimationFrame(frame); else cv.remove();
    });
  }

  /* ---------- adding, changing and deleting drinks ---------- */
  var freshId = null, newBadges = {};   // drink id -> the badges it earned
  function addDrink(ml, k, ts, day) {
    day = day || W.dayKeyOf(set(), ts);
    var isToday = day === today(), before = W.hit(state, day), id = W.newId(ts);
    (state.days[day] = state.days[day] || []).push({ id: id, t: ts, ml: ml, k: k });
    save(); clearAlerts(); freshId = id;
    var fresh = syncBadges(); newBadges = {}; newBadges[id] = fresh;
    render();
    var undo = function () { removeDrink(id, day); toast('Taken back'); };
    if (isToday) { palDo('jump'); drops(); }
    if (isToday && !before && W.hit(state, day)) { hideToast(); cheerSound(); confetti(); party(undo, fresh); return; }
    splashSound();
    var badge = fresh.length && W.BADGES.filter(function (b) { return b.id === fresh[0]; })[0];
    if (badge) { cheerSound(); toast(badge.em + ' New badge: ' + badge.name, 'Undo', undo); }
    else toast('+' + fmtU(ml) + (isToday ? '' : ' on ' + dateStr(day, { weekday: 'long' })), 'Undo', undo);
  }
  function findDrink(id, day) { return W.list(state, day).filter(function (e) { return e.id === id; })[0]; }
  function removeDrink(id, day) {
    state.days[day] = W.list(state, day).filter(function (e) { return e.id !== id; });
    if (!state.days[day].length) delete state.days[day];
    // Badges that only this drink had earned go back too.
    var gone = newBadges[id] || [], still = W.earned(state, Date.now());
    if (gone.length) put(BADGE_KEY, JSON.stringify(seenBadges().filter(function (b) { return gone.indexOf(b) < 0 || still.indexOf(b) >= 0; })));
    delete newBadges[id];
    save(); render();
  }
  function deleteDrink(id, day) {
    var e = findDrink(id, day);
    if (!e) return;
    var gone = newBadges[id];
    removeDrink(id, day);
    toast('Deleted ' + fmtU(e.ml), 'Undo', function () {
      (state.days[day] = state.days[day] || []).push(e);
      freshId = id; save(); if (gone) newBadges[id] = gone; syncBadges(); render();
    });
  }

  /* ---------- badges ---------- */
  function seenBadges() { try { var a = JSON.parse(get(BADGE_KEY)); return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string'; }) : []; } catch (e) { return []; } }
  function syncBadges() {
    var seen = seenBadges(), fresh = W.earned(state, Date.now()).filter(function (id) { return seen.indexOf(id) < 0; });
    if (fresh.length) put(BADGE_KEY, JSON.stringify(seen.concat(fresh)));
    return fresh;
  }

  /* ---------- Today ---------- */
  var SAY = {
    sleepy: ['Good morning! A big sip to start?', 'My ring is dry. Fill me up!'],
    ok: ['Nice start, keep sipping!', 'The water is lovely today!', 'Splash! A little more?'],
    happy: ['Over halfway. Wheee!', 'Look how high we are!', 'You are so good at this!'],
    party: ['We made it to the top!', 'Best swim ever!', 'Goal reached. So proud of you!']
  };
  function mood() {
    var t = W.total(state, today()), g = goal();
    return t >= g ? 'party' : t >= g / 2 ? 'happy' : t > 0 ? 'ok' : 'sleepy';
  }
  var palShown = '', sayTimer;
  function renderHero() {
    var k = today(), t = W.total(state, k), g = goal(), left = g - t, m = mood();
    $('heroDay').textContent = dateStr(k, { weekday: 'long', day: 'numeric', month: 'long' });
    countTo(t);
    $('heroUnit').textContent = unit();
    $('heroGoal').textContent = 'of ' + fmtU(g) + ' · ' + Math.floor(t / g * 100) + '%';
    $('water').style.setProperty('--p', Math.min(1, t / g).toFixed(3));
    var gap = g * W.dayFraction(set(), Date.now()) - t, p = $('pace');
    // Behind by a lot, it never asks to gulp it all down at once.
    p.textContent = left <= 0 ? 'Goal reached 🎉' : gap > 500 ? 'A bit behind. ' + fmtU(left) + ' to go'
      : gap > g * .05 && gap < left - 1 ? 'Drink ' + fmtU(unit() === 'ml' ? Math.ceil(gap / 50) * 50 : gap) + ' to catch up'
      : gap < -g * .05 ? 'Ahead. ' + fmtU(left) + ' to go' : gap >= left - 1 ? fmtU(left) + ' to go' : 'On track. ' + fmtU(left) + ' to go';
    p.classList.toggle('good', left <= 0);
    var s = W.streak(state, Date.now());
    $('streakChip').textContent = '🔥 ' + s;
    $('streakChip').setAttribute('aria-label', 'Streak: ' + plural(s, 'day') + '. See your progress.');
    if (palShown !== set().pal + m) {
      palShown = set().pal + m;
      $('pal').innerHTML = Swimmer.draw({ kind: set().pal, mood: m });
    }
    var l = W.list(state, k), last = l.reduce(function (a, e) { return Math.max(a, e.t); }, 0);
    $('lastDrink').textContent = !last ? '' : Date.now() - last < 60000 ? 'just now' : 'last one ' + span(Date.now() - last) + ' ago';
  }
  // The big number counts up to its new value.
  var countRaf = 0, shown = 0;
  function countTo(to) {
    var from = shown, t0 = performance.now(), node = $('heroAmt');
    if (from === to && countRaf) return;
    shown = to; cancelAnimationFrame(countRaf); countRaf = 0;
    if (calm || from === to || document.hidden) { node.textContent = fmt(to); return; }
    countRaf = requestAnimationFrame(function step(now) {
      var p = Math.max(0, Math.min(1, (now - t0) / 700));
      node.textContent = fmt(p < 1 ? from + (to - from) * (1 - Math.pow(1 - p, 3)) : to);
      countRaf = p < 1 ? requestAnimationFrame(step) : 0;
    });
  }
  function palDo(move) {
    var p = $('pal'); p.classList.remove('jump', 'wiggle'); void p.offsetWidth; p.classList.add(move);
  }
  function palSay() {
    var list = SAY[mood()], s = $('say'), txt = list[Math.floor(Math.random() * list.length)];
    if (txt === s.textContent) txt = list[(list.indexOf(txt) + 1) % list.length];
    s.textContent = txt; s.classList.add('show');
    clearTimeout(sayTimer); sayTimer = setTimeout(function () { s.classList.remove('show'); }, 3500);
  }
  $('pal').addEventListener('click', function () { palDo('wiggle'); palSay(); tone(660, 0, .1, .08); });
  function drops() {
    if (calm) return;
    for (var i = 0; i < 9; i++) {
      var d = el('i', 'drop'); d.style.setProperty('--dx', Math.round((i - 4) * 17 + Math.random() * 10 - 5) + 'px');
      d.style.setProperty('--dy', -Math.round(50 + Math.random() * 45) + 'px'); d.style.animationDelay = 180 + Math.random() * 90 + 'ms';
      $('water').appendChild(d); setTimeout(function (n) { n.remove(); }, 1200, d);
    }
  }

  function renderQuick() {
    var box = $('quick'); box.textContent = '';
    CUPS.forEach(function (c) {
      var b = button('add', null, function () {
        addDrink(cupMl(c), c.k, Date.now());
        b.classList.remove('boing'); void b.offsetWidth; b.classList.add('boing');
      });
      b.innerHTML = '<span class="cup">' + cupSvg(c, .8) + '</span>';
      b.appendChild(el('b', '', short(cupMl(c))));
      b.setAttribute('aria-label', 'Add a ' + c.name.toLowerCase() + ', ' + fmtU(cupMl(c)));
      box.appendChild(b);
    });
    var o = button('add other', null, function () { openAdd(); });
    o.innerHTML = '<span class="cup"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span><b>Other</b>';
    o.setAttribute('aria-label', 'Add another amount or an earlier drink');
    box.appendChild(o);
  }

  // The drinks of one day, newest first. Long pauses get a small line of their own.
  function fillLog(ul, day) {
    var l = W.list(state, day).slice().sort(function (a, b) { return b.t - a.t; });
    ul.textContent = ''; ul.hidden = !l.length;
    l.forEach(function (e, i) {
      ul.appendChild(drinkRow(e, day));
      if (l[i + 1] && e.t - l[i + 1].t >= 3 * 3600000) ul.appendChild(el('li', 'gap', span(e.t - l[i + 1].t) + ' without water'));
    });
    return l.length;
  }
  function drinkRow(e, day) {
    var li = el('li', e.id === freshId ? 'drink fresh' : 'drink'), b = button('drink-main', null, function () { openEdit(e.id, day); });
    var c = cupOf(e.k), pic = el('span', 'cup'), t = el('span', 'drink-t');
    if (e.id === freshId) freshId = null;
    pic.innerHTML = cupSvg(c || CUPS[0], Math.max(.12, Math.min(1, c ? e.ml / cupMl(c) : .5)));
    t.appendChild(el('b', '', fmtU(e.ml))); t.appendChild(el('small', '', c ? c.name : 'Drink'));
    b.appendChild(pic); b.appendChild(t); b.appendChild(el('span', 'drink-at', timeStr(e.t)));
    b.setAttribute('aria-label', fmtU(e.ml) + ' at ' + timeStr(e.t) + '. Tap to change.');
    li.appendChild(el('span', 'del', 'Delete')); li.appendChild(b);
    li.firstChild.setAttribute('aria-hidden', 'true');
    swipe(li, b, function () { deleteDrink(e.id, day); });
    return li;
  }
  // Swipe left to delete. A quick flick is enough.
  function swipe(li, b, gone) {
    var x0, y0, t0, dx = 0, on = false, w;
    li.addEventListener('touchstart', function (ev) {
      var t = ev.touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); dx = 0; on = false; w = li.offsetWidth;
    }, { passive: true });
    li.addEventListener('touchmove', function (ev) {
      var t = ev.touches[0], x = t.clientX - x0, y = t.clientY - y0;
      if (!on) {
        if (x > -10 || Math.abs(y) > Math.abs(x)) return;
        on = true; x0 = t.clientX; x = 0; li.classList.add('swiping');
      }
      if (ev.cancelable) ev.preventDefault();
      dx = Math.min(0, x); b.style.transform = 'translateX(' + dx + 'px)';
      li.classList.toggle('ready', dx < -w * .3);
    }, { passive: false });
    function end(ev) {
      if (!on) return;
      on = false; li.classList.remove('swiping');
      if (ev.type === 'touchend' && (dx < -w * .3 || (dx < -30 && -dx / (Date.now() - t0) > .5))) {
        b.style.transform = 'translateX(-100%)'; li.classList.add('ready');
        setTimeout(function () { li.style.height = li.offsetHeight + 'px'; void li.offsetWidth; li.classList.add('shut'); li.style.height = 0; }, 140);
        setTimeout(gone, calm ? 0 : 330);
      } else { b.style.transform = ''; li.classList.remove('ready'); }
    }
    li.addEventListener('touchend', end); li.addEventListener('touchcancel', end);
  }
  function renderToday() {
    renderHero();
    var n = fillLog($('log'), today());
    $('logEmpty').hidden = n > 0; $('logTip').hidden = !n;
  }

  /* ---------- Progress ---------- */
  var range = 7, calFirst = null;
  function renderStats() {
    var c = W.stats(state, Date.now()), box = $('stats'); box.textContent = '';
    [['🔥', 'Streak', c.streak, c.streak === 1 ? 'day in a row' : 'days in a row'],
      ['🏅', 'Longest streak', c.bestStreak, c.bestStreak === 1 ? 'day' : 'days'],
      ['💧', 'Average', c.avg == null ? '–' : fmt(c.avg), c.avg == null ? 'from tomorrow on' : unit() + ' a day, last week'],
      ['⭐', 'Best day', c.best ? fmt(c.best) : '–', c.best ? unit() + ' on ' + dateStr(c.bestKey, { day: 'numeric', month: 'short' }) : 'yours to set']
    ].forEach(function (s) {
      var d = el('div', 'card stat'); d.appendChild(el('span', 'stat-l', s[0] + ' ' + s[1])); d.appendChild(el('b', '', String(s[2]))); d.appendChild(el('small', '', s[3])); box.appendChild(d);
    });
  }
  function niceStep(v) { var p = Math.pow(10, Math.floor(Math.log(v / 3) / Math.LN10)), n = v / 3 / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
  function renderChart() {
    var H = 150, d0 = W.dayOf(set(), Date.now()), days = [], i;
    for (i = range - 1; i >= 0; i--) { var k = W.keyOf(W.addDays(d0, -i)); days.push({ k: k, ml: W.total(state, k), hit: W.hit(state, k) }); }
    var g = goal(), max = Math.max.apply(null, days.map(function (d) { return d.ml; }).concat(g)), step = niceStep(toDisp(max)), top = Math.ceil(toDisp(max) * 1.02 / step) * step;
    var box = $('chart'), chart = el('div', 'chart' + (range > 7 ? ' many' : '')), axis = el('div', 'axis'), plot = el('div', 'plot');
    for (i = 0; i <= top + 1e-9; i += step) {
      var y = i / top * H, lab = el('span', '', num(i)), ln = el('i', 'grid');
      lab.style.bottom = y + 'px'; ln.style.bottom = y + 'px'; axis.appendChild(lab); plot.appendChild(ln);
    }
    var gl = el('i', 'goal-line'); gl.style.bottom = toDisp(g) / top * H + 'px'; gl.appendChild(el('span', '', 'Goal')); plot.appendChild(gl);
    days.forEach(function (d, n) {
      var c = button('col' + (d.hit ? ' hit' : '') + (n === range - 1 ? ' now' : ''), null, function () { openDay(d.k); }), bar = el('i');
      bar.style.height = d.ml ? Math.max(4, toDisp(d.ml) / top * H) + 'px' : 0; c.appendChild(bar);
      c.appendChild(el('span', '', range === 7 ? dateStr(d.k, { weekday: 'short' }) : (range - 1 - n) % 7 === 0 ? dateStr(d.k, { day: 'numeric', month: 'short' }) : ''));
      c.setAttribute('aria-label', dateStr(d.k, { weekday: 'long', day: 'numeric', month: 'long' }) + ': ' + fmtU(d.ml) + (d.hit ? ', goal reached' : ''));
      plot.appendChild(c);
    });
    // The numbers beside the chart keep their place: an unseen copy of the longest one gives the column its width.
    axis.appendChild(el('b', '', num(top)));
    chart.appendChild(axis); chart.appendChild(plot); box.textContent = ''; box.appendChild(chart);
    pick('rangeSeg', range);
  }
  function renderCal() {
    var d0 = W.dayOf(set(), Date.now()), tk = W.keyOf(d0);
    if (!calFirst) calFirst = new Date(d0.getFullYear(), d0.getMonth(), 1);
    var y = calFirst.getFullYear(), m = calFirst.getMonth(), grid = $('calGrid'), n = new Date(y, m + 1, 0).getDate(), hits = 0;
    $('calMonth').textContent = calFirst.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    $('calNext').disabled = W.keyOf(new Date(y, m + 1, 1)) > tk;
    grid.textContent = '';
    ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(function (d) { grid.appendChild(el('span', '', d)); });
    for (var d = 1; d <= n; d++) {
      var k = W.keyOf(new Date(y, m, d)), t = W.total(state, k), ok = W.hit(state, k), c = button('day' + (ok ? ' hit' : '') + (k === tk ? ' now' : ''), String(d));
      if (ok) hits++;
      if (d === 1) c.style.gridColumnStart = calFirst.getDay() + 1;
      c.style.setProperty('--f', Math.round(Math.min(1, t / W.goalFor(set(), k)) * 100) + '%');
      c.disabled = k > tk;
      c.setAttribute('aria-label', dateStr(k, { weekday: 'long', day: 'numeric', month: 'long' }) + ', ' + (t ? fmtU(t) : 'nothing logged') + (ok ? ', goal reached' : ''));
      c.addEventListener('click', openDay.bind(null, k));
      grid.appendChild(c);
    }
    $('calSum').textContent = hits ? plural(hits, 'goal day') + ' this month' : 'Each day fills up like a glass. Tap one to see or fix it.';
  }
  function moveCal(n) { calFirst = new Date(calFirst.getFullYear(), calFirst.getMonth() + n, 1); renderCal(); }
  $('calPrev').addEventListener('click', function () { moveCal(-1); });
  $('calNext').addEventListener('click', function () { moveCal(1); });
  function renderBadges() {
    var c = W.stats(state, Date.now()), seen = seenBadges(), box = $('badges'), n = 0; box.textContent = '';
    W.BADGES.forEach(function (b) {
      var at = Math.min(b.of, b.at(c)), got = seen.indexOf(b.id) >= 0 || at >= b.of, d = button('badge' + (got ? ' got' : ''));
      if (got) n++;
      d.appendChild(el('span', 'badge-em', b.em)); d.appendChild(el('small', '', b.name));
      d.setAttribute('aria-label', b.name + (got ? ', earned' : ', not yet'));
      d.addEventListener('click', function () { mini({ pic: b.em, title: b.name, text: b.how + '.' + (got ? ' You did it!' : b.of > 1 ? ' You are at ' + at + ' of ' + b.of + '.' : ''), buttons: [['Nice', 'primary']] }); });
      box.appendChild(d);
    });
    $('badgeCount').textContent = n + ' of ' + W.BADGES.length;
  }
  function renderProgress() { renderStats(); renderChart(); renderCal(); renderBadges(); }

  /* ---------- pages ---------- */
  var tab = 'today';
  function openTab(t) {
    if (t === tab) { $('page-' + t).scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); return; }
    tab = t; render(); showTab();
  }
  function showTab() {
    ['today', 'progress', 'settings'].forEach(function (x) { $('page-' + x).hidden = x !== tab; });
    each('.tabs button', function (b) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $('quick').hidden = tab !== 'today';
    document.body.dataset.tab = tab;
  }
  each('.tabs button', function (b) { b.addEventListener('click', function () { openTab(b.dataset.tab); }); });
  $('streakChip').addEventListener('click', function () { openTab('progress'); });
  var shownDay = '';
  function render() {
    if (shownDay !== today()) { shownDay = today(); calFirst = null; }
    if (tab === 'today') renderToday(); else if (tab === 'progress') renderProgress(); else renderSettings();
    if (openId === 'daySheet') fillDay();
  }

  /* ---------- sheets: slide up from the bottom, drag down to close ---------- */
  var openId = null, hideTimer, backTo = null;
  function showSheet(id) {
    clearTimeout(hideTimer);
    if (openId && openId !== id) { $(openId).classList.remove('show'); $(openId).hidden = true; if (openId === 'daySheet') backTo = dayKey; }
    var s = $(id); hideToast();
    s.style.transform = ''; $('backdrop').style.opacity = '';
    s.hidden = $('backdrop').hidden = false; s.scrollTop = 0; openId = id;
    void s.offsetWidth; s.classList.add('show'); $('backdrop').classList.add('show');
  }
  function closeSheet(stay) {
    if (!openId) return;
    var s = $(openId), back = stay === true ? null : backTo; openId = null; backTo = null;
    if (document.activeElement) document.activeElement.blur();
    s.classList.remove('show'); s.style.transform = '';
    if (back) { s.hidden = true; openDay(back); return; }   // a drink opened from a day goes back to that day
    $('backdrop').classList.remove('show'); $('backdrop').style.opacity = '';
    hideTimer = setTimeout(function () { s.hidden = $('backdrop').hidden = true; }, 300);
  }
  $('backdrop').addEventListener('click', closeSheet);
  each('[data-close]', function (b) { b.addEventListener('click', closeSheet); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
  each('.sheet', function (s) {
    var y0, x0, t0, dy = 0, armed = false, on = false;
    s.addEventListener('touchstart', function (e) {
      armed = e.touches.length === 1 && s.scrollTop <= 0 && !e.target.closest('.vessel'); on = false; dy = 0;
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t0 = Date.now();
    }, { passive: true });
    s.addEventListener('touchmove', function (e) {
      if (!armed) return;
      var d = e.touches[0].clientY - y0, x = e.touches[0].clientX - x0;
      if (!on) {
        if (Math.abs(d) < 8 && Math.abs(x) < 8) return;
        if (d < 0 || Math.abs(x) > d) { armed = false; return; }   // scrolling, or swiping a drink
        on = true; y0 += d; d = 0; s.classList.add('dragging');
      }
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, d); s.style.transform = 'translateY(' + dy + 'px)'; $('backdrop').style.opacity = Math.max(0, 1 - dy / 400);
    }, { passive: false });
    function end(e) {
      if (!on) return;
      on = armed = false; s.classList.remove('dragging');
      if (e.type === 'touchend' && (dy > 100 || (dy > 30 && dy / (Date.now() - t0) > .5))) closeSheet();
      else { s.style.transform = ''; $('backdrop').style.opacity = ''; }
    }
    s.addEventListener('touchend', end); s.addEventListener('touchcancel', end);
  });
  // A small sheet. buttons: [label, class, what it does]; every button closes the sheet first.
  function mini(o) {
    $('miniPic').textContent = ''; if (o.svg) $('miniPic').innerHTML = o.svg; else $('miniPic').textContent = o.pic || '';
    $('miniTitle').textContent = o.title; $('miniText').textContent = o.text || ''; $('miniText').hidden = !o.text;
    $('miniBody').textContent = ''; if (o.body) $('miniBody').appendChild(o.body);
    var box = $('miniBtns'); box.textContent = ''; box.classList.toggle('one', o.buttons.length === 1);
    o.buttons.forEach(function (b) { box.appendChild(button('btn ' + (b[1] || ''), b[0], function () { if (b[3]) { b[2](); return; } closeSheet(); if (b[2]) b[2](); })); });
    showSheet('miniSheet');
  }
  function party(undo, fresh) {
    var s = W.streak(state, Date.now()), t = W.total(state, today()), badge = W.BADGES.filter(function (b) { return b.id === fresh[0]; })[0];
    var body = el('div', 'party-chips'); body.appendChild(el('span', 'pill good', '🔥 ' + (s > 1 ? s + ' days in a row' : 'First day of a new streak')));
    if (badge) body.appendChild(el('span', 'pill good', badge.em + ' New badge: ' + badge.name));
    var words = 'I reached my water goal today: ' + fmtU(t) + ' 💧' + (s > 1 ? ' That is ' + s + ' days in a row 🔥' : '');
    var btns = [['Undo', '', undo], ['Hooray!', 'primary']];
    if (navigator.share) btns.splice(1, 0, ['Share', '', function () { navigator.share({ text: words }).catch(function () {}); }, true]);
    mini({ svg: Swimmer.draw({ kind: set().pal, mood: 'party' }), title: 'Goal reached!', text: 'You drank ' + fmtU(t) + ' today.', body: body, buttons: btns });
  }

  /* ---------- the drink sheet: add any amount, or change a drink ---------- */
  var D = null, lastCup = 3;   // the drink on the sheet: { id, day, cup, ml, ago, time }
  function stepMl() { return unit() === 'oz' ? W.OZ : 50; }
  function openAdd(day) {
    var past = !!day && day !== today(), cup = cupOf(lastCup);
    D = { id: null, day: day || today(), past: past, cup: cup, ml: cupMl(cup), ago: past ? null : 0, time: past ? '12:00' : W.hhmm(Date.now()) };
    $('drinkTitle').textContent = past ? 'Add to ' + dateStr(day, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Add a drink';
    openDrink();
  }
  function openEdit(id, day) {
    var e = findDrink(id, day);
    if (!e) return;
    var fits = CUPS.filter(function (c) { return cupMl(c) >= e.ml; }).sort(function (a, b) { return cupMl(a) - cupMl(b); })[0];
    D = { id: id, day: day, past: true, cup: cupOf(e.k) || fits || CUPS[2], ml: e.ml, k: e.k, ago: null, time: W.hhmm(e.t), was: W.hhmm(e.t) };
    $('drinkTitle').textContent = 'Change this drink';
    openDrink();
  }
  function openDrink() {
    $('whenSeg').hidden = D.past; $('drinkDelete').hidden = !D.id; $('drinkBtns').classList.toggle('one', !D.id);
    drawVessel(); drawDrink(); showSheet('drinkSheet');   // the keyboard stays away until the number is tapped
  }
  function drawVessel() {
    $('vessel').innerHTML = cupSvg(D.cup, 0);
    pick('cupSeg', D.cup.k);
  }
  function drawDrink(typing) {
    var f = Math.max(0, Math.min(1, (D.ml || 0) / cupMl(D.cup))), w = $('vessel').querySelector('.c-water');
    w.style.transform = 'translateY(' + (D.cup.from - (D.cup.from - D.cup.to) * f).toFixed(1) + 'px)';
    if (!typing) $('drinkAmt').value = fmt(D.ml).replace(/,/g, '');
    $('drinkUnit').textContent = unit();
    each('#parts button', function (b) { b.setAttribute('aria-pressed', String(Math.abs(D.ml - cupMl(D.cup) * b.dataset.f) < 1)); });
    each('#whenSeg button', function (b) { b.setAttribute('aria-pressed', String(D.ago === +b.dataset.v)); });
    $('drinkTime').value = D.ago == null ? D.time : W.hhmm(Date.now() - D.ago * 60000);
    $('drinkSave').textContent = D.id ? 'Save' : D.ml ? 'Add ' + fmtU(D.ml) : 'Add';
  }
  CUPS.forEach(function (c) {
    var b = button('', c.name, function () { if (!D.id) lastCup = c.k; D.cup = c; D.ml = cupMl(c); drawVessel(); drawDrink(); }); b.dataset.v = c.k; $('cupSeg').appendChild(b);
  });
  [[1, 'Full'], [.75, '¾'], [.5, 'Half'], [.25, '¼']].forEach(function (p) {
    var b = button('chip', p[1], function () { D.ml = Math.round(cupMl(D.cup) * p[0] * 10) / 10; drawDrink(); }); b.dataset.f = p[0]; $('parts').appendChild(b);
  });
  each('[data-amt]', function (b) {
    b.addEventListener('click', function () {
      var s = stepMl(), dir = +b.dataset.amt, n = (D.ml || 0) / s;
      n = dir > 0 ? Math.floor(n + 1.001) : Math.ceil(n - 1.001);   // lands on round numbers
      D.ml = Math.round(Math.max(s, Math.min(W.MAX_ML, n * s)) * 10) / 10; drawDrink();
    });
  });
  // Slide a finger up and down the glass to pour.
  (function () {
    var v = $('vessel'), on = false;
    function pour(e) {
      var r = v.querySelector('svg').getBoundingClientRect(), c = D.cup, y = (e.clientY - r.top) / r.height * c.h, f = Math.max(0, Math.min(1, (c.from - y) / (c.from - c.to)));
      var s = stepMl(), full = cupMl(c), ml = f > .97 ? full : Math.max(Math.min(s, full), Math.round(f * full / s) * s);
      D.ml = Math.round(Math.min(full, ml) * 10) / 10; drawDrink();
    }
    v.addEventListener('pointerdown', function (e) { on = true; v.classList.add('pouring'); try { v.setPointerCapture(e.pointerId); } catch (x) {} pour(e); });
    v.addEventListener('pointermove', function (e) { if (on) pour(e); });
    ['pointerup', 'pointercancel'].forEach(function (n) { v.addEventListener(n, function () { on = false; v.classList.remove('pouring'); }); });
  })();
  // Reads an amount as plain digits, in Arabic numerals too. NaN if it isn't a number.
  function readNum(s) {
    s = String(s).trim().replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/[,٫]/, '.');
    return /^(\d+\.?\d*|\.\d+)$/.test(s) ? parseFloat(s) : NaN;
  }
  $('drinkAmt').addEventListener('input', function () { var v = readNum(this.value); D.ml = isNaN(v) ? 0 : Math.round(toMl(v) * 10) / 10; drawDrink(true); });
  $('drinkAmt').addEventListener('focus', function () { var i = this; setTimeout(function () { i.setSelectionRange(0, 99); }, 0); });
  each('#whenSeg button', function (b) { b.addEventListener('click', function () { D.ago = +b.dataset.v; drawDrink(); }); });
  $('drinkTime').addEventListener('input', function () { D.ago = null; D.time = this.value; each('#whenSeg button', function (b) { b.setAttribute('aria-pressed', 'false'); }); });
  $('drinkSheet').addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!(D.ml >= 1)) { toast('Type how much you drank'); return; }
    if (D.ml > W.MAX_ML) { toast('That is more than ' + fmtU(W.MAX_ML)); return; }
    var e = D.id && findDrink(D.id, D.day), now = Date.now(), ts, day = D.day;
    if (D.id && !e) { closeSheet(); return; }
    if (D.ago != null) { ts = now - D.ago * 60000; day = null; }   // "1 h ago" can still belong to yesterday
    else if (e && D.time === D.was) ts = e.t;
    else {
      if (!W.okTime(D.time)) { toast('Pick a time'); return; }
      ts = W.momentOn(set(), D.day, D.time);
      if (ts > now + 60000) { toast('That time has not come yet'); return; }
    }
    var d = D, k = d.cup.k;
    if (e) {
      var before = W.hit(state, d.day);
      if (e.ml !== d.ml || d.k != null) e.k = k;
      e.ml = d.ml; e.t = ts; save(); clearAlerts(); syncBadges(); closeSheet(); render(); toast('Saved');
      if (d.day === today() && !before && W.hit(state, d.day)) confetti();
    } else { closeSheet(); addDrink(d.ml, k, ts, day); }
  });
  $('drinkDelete').addEventListener('click', function () { var d = D; closeSheet(); deleteDrink(d.id, d.day); });

  /* ---------- one day ---------- */
  var dayKey = null;
  function openDay(k) { dayKey = k; fillDay(); showSheet('daySheet'); }
  function fillDay() {
    var t = W.total(state, dayKey), g = W.goalFor(set(), dayKey);
    $('dayTitle').textContent = dayKey === today() ? 'Today' : dateStr(dayKey, { weekday: 'long', day: 'numeric', month: 'long' });
    $('daySum').textContent = fmtU(t) + ' of ' + fmtU(g) + (t >= g ? ' · Goal reached 🎉' : '');
    $('dayFill').style.width = Math.min(100, t / g * 100) + '%';
    $('dayEmpty').hidden = fillLog($('dayLog'), dayKey) > 0;
  }
  $('dayAdd').addEventListener('click', function () { openAdd(dayKey); });

  /* ---------- Settings ---------- */
  function pick(id, v) { each('#' + id + ' button', function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); }); }
  function onPick(id, fn) { each('#' + id + ' button', function (b) { b.addEventListener('click', function () { fn(b.dataset.v); }); }); }
  var ACCENTS = [['ocean', 'Ocean', '#2a78d6'], ['mint', 'Mint', '#13906a'], ['sunset', 'Sunset', '#d9573a'], ['berry', 'Berry', '#c23b7e']];
  function renderSettings() {
    var s = set(), g = goal();
    $('goalVal').textContent = fmt(g); $('goalUnit').textContent = unit();
    $('goalNote').textContent = 'That is about ' + plural(Math.max(1, Math.ceil(g / cupMl(CUPS[0]) - .1)), 'glass').replace('glasss', 'glasses') + ' or ' + plural(Math.max(1, Math.ceil(g / cupMl(CUPS[1]) - .1)), 'small bottle') + ' a day. Days that are over keep their old goal.';
    var box = $('sizes'); box.textContent = '';
    CUPS.forEach(function (c) {
      var b = button('size', null, function () { editSize(c); });
      b.innerHTML = '<span class="cup">' + cupSvg(c, .8) + '</span>'; b.appendChild(el('b', '', fmtU(cupMl(c)))); b.appendChild(el('small', '', c.name));
      b.setAttribute('aria-label', c.name + ', ' + fmtU(cupMl(c)) + '. Tap to change.'); box.appendChild(b);
    });
    $('setWake').value = s.wake; $('setSleep').value = s.sleep; $('setSound').checked = s.sound; $('setInterval').value = String(s.interval);
    renderRemind();
    box = $('palPick'); box.textContent = '';
    W.PALS.forEach(function (p) {
      var b = button('', null, function () { s.pal = p; save(); renderSettings(); tone(660, 0, .1, .08); });
      b.innerHTML = Swimmer.head(p); b.appendChild(el('small', '', Swimmer.names[p])); radio(b, s.pal === p); box.appendChild(b);
    });
    box = $('accentPick'); box.textContent = '';
    ACCENTS.forEach(function (a) {
      var b = button('', null, function () { document.documentElement.dataset.accent = a[0]; put('waterlog.accent', a[0]); renderSettings(); });
      b.style.setProperty('--sw', a[2]); b.setAttribute('aria-label', a[1]); radio(b, a[0] === (document.documentElement.dataset.accent || 'ocean')); box.appendChild(b);
    });
    pick('themeSeg', get('waterlog.theme') || 'auto'); pick('unitSeg', s.unit);
  }
  function radio(b, on) { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(on)); }
  each('[data-goal]', function (b) {
    b.addEventListener('click', function () {
      var s = unit() === 'oz' ? 4 * W.OZ : 100, dir = +b.dataset.goal, n = goal() / s;
      n = dir > 0 ? Math.floor(n + 1.01) : Math.ceil(n - 1.01);
      W.setGoal(set(), Math.round(Math.max(W.MIN_GOAL, Math.min(W.MAX_GOAL, n * s))), today()); save(); renderSettings();
    });
  });
  function editSize(c) {
    var lab = el('label', 'step-val solo'), i = el('input');
    i.type = 'text'; i.inputMode = 'decimal'; i.value = Math.round(sizeOf(c) * 10) / 10; i.setAttribute('aria-label', 'Size'); i.enterKeyHint = 'done';
    lab.appendChild(i); lab.appendChild(el('span', '', unit()));
    function done() {
      var v = Math.round(readNum(i.value) * 10) / 10;
      if (!(toMl(v) >= W.MIN_SIZE && toMl(v) <= W.MAX_ML)) { toast('Pick a size from ' + fmtU(W.MIN_SIZE) + ' to ' + fmtU(W.MAX_ML)); return; }
      if (c.k === 3) set().glass = v; else set().presets[c.k] = v;
      closeSheet(); save(); renderQuick(); render();
    }
    i.addEventListener('keydown', function (e) { if (e.key === 'Enter') done(); });
    mini({ svg: cupSvg(c, .8), title: c.name, text: 'How much does yours hold?', body: lab, buttons: [['Cancel'], ['Save', 'primary', done, true]] });
  }
  onPick('unitSeg', function (u) {
    var s = set(), from = s.unit;
    if (u === from) return;
    // Your own sizes are converted; sizes that were never changed switch to the neat ones.
    function turn(v, was, neat) { return v === was ? neat : u === 'oz' ? Math.round(v / W.OZ * 10) / 10 : Math.round(v * W.OZ); }
    s.presets = s.presets.map(function (v, i) { return turn(v, W.PRESETS[from][i], W.PRESETS[u][i]); });
    s.glass = turn(s.glass, W.GLASS[from], W.GLASS[u]);
    s.unit = u; save(); renderQuick(); render();
  });
  onPick('themeSeg', function (t) {
    if (t === 'auto') { try { localStorage.removeItem('waterlog.theme'); } catch (e) {} } else put('waterlog.theme', t);
    applyTheme(); pick('themeSeg', t);
  });
  onPick('rangeSeg', function (v) { range = +v; renderChart(); });
  var darkMode = matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() { document.documentElement.dataset.theme = get('waterlog.theme') || (darkMode.matches ? 'dark' : 'light'); }
  if (darkMode.addEventListener) darkMode.addEventListener('change', applyTheme);
  ['setWake', 'setSleep'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      var w = $('setWake').value, b = $('setSleep').value;
      if (!W.okTime(w) || !W.okTime(b) || w === b) { toast('Wake up and bed time can’t be the same'); renderSettings(); return; }
      set().wake = w; set().sleep = b; save(); render();
    });
  });
  $('setSound').addEventListener('change', function () { set().sound = this.checked; save(); splashSound(); });

  /* ---------- backup ---------- */
  $('exportBtn').addEventListener('click', function () {
    var name = 'water-joy-backup-' + W.keyOf(new Date()) + '.json', text = JSON.stringify({ settings: state.settings, days: state.days, badges: seenBadges() });
    var file = new File([text], name, { type: 'application/json' });
    // On a phone the share menu can save to Files; a plain download can get stuck on a blank page there.
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file] }).catch(function (e) { if (e.name !== 'AbortError') toast('The backup could not be saved. Try again.'); }); return;
    }
    var a = el('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  });
  $('importBtn').addEventListener('click', function () { $('importFile').click(); });
  $('importFile').addEventListener('change', function () {
    var f = this.files[0], input = this;
    if (!f) return;
    f.text().then(function (txt) {
      input.value = '';
      var raw = JSON.parse(txt);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !(raw.settings && raw.days)) throw new Error('not a backup');
      var next = W.sanitize(raw), n = Object.keys(next.days).length, have = Object.keys(state.days).length;
      mini({ pic: '📦', title: 'Restore this backup?', text: 'It holds ' + plural(n, 'day') + ' and replaces the ' + plural(have, 'day') + ' on this phone.', buttons: [['Cancel'], ['Restore', 'primary', function () {
        next.settings.remind = set().remind;   // alerts belong to this phone, not to the backup
        state = next; if (Array.isArray(raw.badges)) put(BADGE_KEY, JSON.stringify(raw.badges));
        save(); syncBadges(); renderQuick(); render(); toast('Backup restored');
      }]] });
    }).catch(function () { input.value = ''; toast('That file is not a Water Joy backup'); });
  });
  $('resetBtn').addEventListener('click', function () {
    mini({ pic: '🗑️', title: 'Erase everything?', text: 'All your drinks, badges and settings go away for good. Save a backup first if you might want them.', buttons: [['Keep it all', 'primary'], ['Erase', 'danger', function () {
      stopPush(); state = W.fresh();
      [BADGE_KEY, SAFE_KEY, 'waterlog.backupDay', 'waterlog.damaged'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      save(); renderQuick(); render(); toast('Everything is erased');
    }]] });
  });

  /* ---------- reminders ---------- */
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent), installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  var canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && (!ios || installed);
  function pushOn() { return set().remind && get(PUSH_KEY) === '1'; }
  function renderRemind() {
    var on = set().remind, blocked = canPush && Notification.permission === 'denied';
    $('setRemind').checked = on; $('remindMore').hidden = !on;
    $('allowBtn').hidden = !on || pushOn() || !canPush || blocked;
    $('remindNote').textContent = !on ? 'From wake up to bed time, until you reach your goal.'
      : pushOn() ? 'Works when the app is closed. Only the reminder times leave your phone, never what you drink.'
      : blocked ? 'Alerts are blocked. Allow them for Water Joy in your phone’s Settings, under Notifications.'
      : canPush ? 'Right now they only show inside the app.' : 'They only show inside the app. Add Water Joy to your Home Screen to get them when it is closed.';
  }
  $('setRemind').addEventListener('change', function () {
    set().remind = this.checked;
    if (this.checked) { put('waterlog.remindAt', Date.now()); allowAlerts(); } else stopPush();
    save(); renderRemind();
  });
  $('setInterval').addEventListener('change', function () { set().interval = +this.value; save(); });
  $('allowBtn').addEventListener('click', allowAlerts);
  function keyBytes(s) { var b = atob(s.replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; }
  function subscription() { return navigator.serviceWorker.ready.then(function (r) { return r.pushManager.getSubscription(); }); }
  function post(path, body) {
    return fetch(PUSH_SERVER + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { if (!r.ok) throw new Error(path + ' ' + r.status); });
  }
  // Runs straight from a tap: iPhone only asks for permission inside one.
  var asking = false;   // the phone's own question is on screen
  function allowAlerts() {
    if (!canPush) return;
    asking = true;
    Promise.resolve(Notification.requestPermission()).then(function (p) {
      if (p !== 'granted') { renderRemind(); return; }
      return navigator.serviceWorker.ready.then(function (r) {
        return r.pushManager.getSubscription().then(function (s) { return s || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) }); });
      }).then(sendTimes).then(function () {
        if (!set().remind) { stopPush(); return; }   // switched off while waiting
        put(PUSH_KEY, '1'); renderRemind(); toast('Reminders are on 🔔');
      });
    }).catch(function () { renderRemind(); toast('Alerts could not be turned on. Check your internet and try again.'); }).then(function () { asking = false; });
  }
  function sendTimes() {
    return subscription().then(function (sub) {
      if (!sub) { put(PUSH_KEY, '0'); if (tab === 'settings') renderRemind(); return; }
      var times = W.reminderTimes(state, Date.now(), +get('waterlog.remindAt') || 0, 100);
      return post('/sync', { subscription: { endpoint: sub.endpoint }, reminders: times.map(function (t) { return { k: 'water-' + t, title: 'Water', at: new Date(t).toISOString() }; }) });
    });
  }
  // Every change moves the next reminders. A short wait gathers quick taps into one message to the server.
  var pushTimer = 0, pushDue = false;
  function planPush() { if (!pushOn()) return; pushDue = true; clearTimeout(pushTimer); pushTimer = setTimeout(flushPush, 1500); }
  function flushPush() {
    clearTimeout(pushTimer);
    if (!pushDue || !pushOn()) return;
    pushDue = false; sendTimes().catch(function () { pushDue = true; });   // offline: tried again when the app opens or gets internet
  }
  function stopPush() {
    if (get(PUSH_KEY) !== '1') return;
    put(PUSH_KEY, '0');
    subscription().then(function (s) { return s && Promise.all([post('/unsubscribe', { endpoint: s.endpoint }).catch(function () {}), s.unsubscribe()]); }).catch(function () {});
  }
  function clearAlerts() {
    if (canPush) navigator.serviceWorker.ready.then(function (r) { return r.getNotifications && r.getNotifications(); }).then(function (l) { (l || []).forEach(function (n) { n.close(); }); }).catch(function () {});
  }
  window.addEventListener('online', flushPush);
  // Without alerts, a reminder shows as a message while the app is open.
  var lastNudge = Date.now();
  function nudge() {
    if (!set().remind || pushOn() || document.hidden || openId) return;
    var next = W.reminderTimes(state, lastNudge, lastNudge, 1)[0];
    if (next && next <= Date.now()) { lastNudge = Date.now(); toast('Time for some water 💧'); }
  }

  /* ---------- keeping up with the clock, other windows and new versions ---------- */
  setInterval(function () { if (shownDay !== today()) render(); else if (tab === 'today') renderHero(); nudge(); }, 30000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { flushPush(); renew(); return; }
    render(); flushPush(); clearAlerts();
    if (reg) reg.update().catch(function () {});
  });
  window.addEventListener('storage', function (e) { if (e.key === KEY && e.newValue) { state = load(); renderQuick(); render(); } });
  // The page itself never moves, so put it back if the keyboard pushed it.
  document.addEventListener('focusout', function () { setTimeout(function () { if (!/^(INPUT|SELECT)$/.test((document.activeElement || {}).tagName)) window.scrollTo(0, 0); }, 60); });
  ['gesturestart', 'contextmenu'].forEach(function (n) { document.addEventListener(n, function (e) { if (e.target.tagName !== 'INPUT') e.preventDefault(); }); });
  $('installHint').hidden = !ios || installed || get('waterlog.hint') === '1';
  $('hintClose').addEventListener('click', function () { $('installHint').hidden = true; put('waterlog.hint', '1'); });

  // A new version loads by itself as soon as nothing is going on: no open sheet, no Undo on screen, no typing, no finger on the page.
  var reg = null, newVersion = 0, lastTouch = 0;
  ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'scroll'].forEach(function (n) { document.addEventListener(n, function () { lastTouch = Date.now(); }, { passive: true, capture: true }); });
  function busy() {
    var a = document.activeElement;
    return !!openId || asking || $('toast').classList.contains('show') || (a && a.matches('input:not([type="checkbox"]), select')) || (!document.hidden && Date.now() - lastTouch < 1500);
  }
  function renew() {
    if (!newVersion || busy()) return;
    clearInterval(newVersion); newVersion = 0;
    try { sessionStorage.setItem('waterlog.tab', tab); } catch (e) {}   // come back to the same page
    location.reload();
  }
  if ('serviceWorker' in navigator) {
    var had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(function (r) { reg = r; }).catch(function () {});
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (had && !newVersion) { newVersion = setInterval(renew, 500); renew(); } had = true; });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  syncBadges();   // badges earned before this version count quietly
  try { if ($('page-' + sessionStorage.getItem('waterlog.tab'))) tab = sessionStorage.getItem('waterlog.tab'); sessionStorage.removeItem('waterlog.tab'); } catch (e) {}
  renderQuick(); showTab(); render(); safetyCopy();
  pushDue = pushOn(); flushPush(); clearAlerts();
  requestAnimationFrame(function () { requestAnimationFrame(function () { document.body.classList.add('ready'); }); });
})();
