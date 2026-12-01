/* Water Joy: a small, cheerful water tracker. Plain JavaScript, no build step, data stays on the device. */
(function () {
  'use strict';

  var KEY = 'waterlog.v1';
  var OZ = 29.5735;
  // Two quick buttons, in the display unit: small bottle (Nestle Pure Life 600 ml) and large bottle (1.5 L).
  var PRESETS = { ml: [600, 1500], oz: [20, 50] };
  var PRESET_NAMES = ['Small bottle', 'Large bottle'];
  var BOTTLE_SVG = [
    '<svg viewBox="0 0 32 56" width="26" height="46" aria-hidden="true" focusable="false"><rect x="12" y="1.5" width="8" height="6" rx="1.8" fill="currentColor"/><path fill="currentColor" d="M12.5 9.5h7v4c0 2.6 2.4 4.6 4 7.2 1.1 1.8 1.5 3.4 1.5 5.8v21.5c0 3-1.8 4.5-4.5 4.5h-9c-2.7 0-4.5-1.5-4.5-4.5V26.5c0-2.4.4-4 1.5-5.8 1.6-2.6 4-4.6 4-7.2z"/><rect x="7" y="31" width="18" height="11" style="fill:var(--series)" opacity=".5"/></svg>',
    '<svg viewBox="0 0 40 72" width="34" height="60" aria-hidden="true" focusable="false"><rect x="14.5" y="1.5" width="11" height="7" rx="2" fill="currentColor"/><path fill="currentColor" d="M15 10.5h10v5c0 3 3.4 5.4 5.4 9 1.2 2.2 1.6 4 1.6 7v31.5c0 3.4-2.2 5.5-5.5 5.5h-17c-3.3 0-5.5-2.1-5.5-5.5V31.5c0-3 .4-4.8 1.6-7 2-3.6 5.4-6 5.4-9z"/><rect x="8" y="38" width="24" height="14" style="fill:var(--series)" opacity=".5"/><path d="M10 31h20M10 57h20" stroke="var(--series)" stroke-width="1.6" opacity=".35"/></svg>'
  ];
  var DEFAULTS = { unit: 'ml', goal: 2000, wake: '07:00', sleep: '23:00', remind: false, interval: 90, sound: true, presets: PRESETS.ml.slice() };
  var MIN_BOTTLE = 10;   // smallest bottle size, in ml
  // A fresh copy of the default settings (its own bottle list, so editing one never changes the defaults).
  function freshSettings() { return Object.assign({}, DEFAULTS, { presets: PRESETS.ml.slice() }); }
  var BADGES = [
    { id: 'first',  em: '💧', name: 'First sip',     test: function (c) { return c.entries >= 1; } },
    { id: 'early',  em: '🌅', name: 'Early bird',    test: function (c) { return c.early; } },
    { id: 'goal',   em: '🎯', name: 'Goal getter',   test: function (c) { return c.goalDays >= 1; } },
    { id: 'big',    em: '🏆', name: 'Overachiever',  test: function (c) { return c.big; } },
    { id: 's3',     em: '🔥', name: '3-day streak',  test: function (c) { return c.streak >= 3; } },
    { id: 's7',     em: '🚀', name: 'Week warrior',  test: function (c) { return c.streak >= 7; } },
    { id: 'g10',    em: '🌊', name: '10 goal days',  test: function (c) { return c.goalDays >= 10; } },
    { id: 'e50',    em: '🥤', name: '50 drinks',     test: function (c) { return c.entries >= 50; } }
  ];
  var BADGE_KEY = 'waterlog.badges';
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- storage ---------- */
  var state = load();

  function load() {
    var s = { settings: freshSettings(), days: {} };
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw) s = sanitize(raw);
    } catch (e) {}
    return s;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  // A real clock time: HH:MM with hours 00-23 and minutes 00-59.
  function okTime(s) { return typeof s === 'string' && /^\d{2}:\d{2}$/.test(s) && +s.slice(0, 2) < 24 && +s.slice(3) < 60; }
  // Accepts anything (including imported files) and returns a clean state object.
  // A real number: not a string, true/false, a list or Infinity.
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function sanitize(raw) {
    var out = { settings: freshSettings(), days: {} };
    var st = raw && raw.settings || {};
    if (st.unit === 'ml' || st.unit === 'oz') out.settings.unit = st.unit;
    if (isNum(st.goal) && st.goal >= 100 && st.goal <= 20000) out.settings.goal = Math.round(st.goal);
    if (okTime(st.wake)) out.settings.wake = st.wake;
    if (okTime(st.sleep)) out.settings.sleep = st.sleep;
    out.settings.remind = st.remind === true;
    out.settings.sound = st.sound !== false;
    if ([15, 30, 45, 60, 90, 120].indexOf(+st.interval) >= 0) out.settings.interval = +st.interval;
    out.settings.presets = PRESETS[out.settings.unit].slice();
    // Bottle sizes are stored in the display unit; each must be a real bottle (10 ml to 5,000 ml).
    var perUnit = out.settings.unit === 'oz' ? OZ : 1;
    if (Array.isArray(st.presets) && st.presets.length === 2 && st.presets.every(function (p) { return isNum(p) && p * perUnit >= MIN_BOTTLE && p * perUnit <= 5000; })) {
      out.settings.presets = st.presets.slice();
    }
    var days = raw && raw.days || {};
    var lastKey = keyOf(addDays(new Date(), 2));   // no days far in the future (2 days of slack covers travelling across time zones)
    var seen = {};                                 // every drink needs its own id
    Object.keys(days).forEach(function (k) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !Array.isArray(days[k])) return;
      var start = parseKey(k);
      if (keyOf(start) !== k || k > lastKey) return;   // not a real date (like 2026-02-31), or in the future
      // A drink's time must be near its day (a day either side leaves room for after-midnight drinks and time-zone changes).
      var from = addDays(start, -1).getTime(), to = addDays(start, 3).getTime();
      var list = [];
      days[k].forEach(function (e) {
        if (!e || !isNum(e.ml) || e.ml < 1 || e.ml > 10000 || !isNum(e.t) || e.t < from || e.t >= to) return;
        var id = (typeof e.id === 'string' || isNum(e.id)) ? String(e.id).slice(0, 40) : '';
        while (!id || seen[id]) id = e.t + '-' + Math.random().toString(36).slice(2, 6);
        seen[id] = true;
        list.push({ id: id, t: e.t, ml: Math.round(e.ml * 10) / 10,
          k: e.k === 0 || e.k === 1 || e.k === 2 ? e.k : undefined });   // which button: 0 small, 1 large, 2 other
      });
      if (list.length) out.days[k] = list;
    });
    return out;
  }

  /* ---------- dates & formatting ---------- */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseKey(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  // Bed time before wake time means you go to bed after midnight (e.g. wake 11:30, bed 3:00).
  // Until bed time, the "day" is still the one you woke up in.
  function overnight() { return minutes(state.settings.sleep) < minutes(state.settings.wake); }
  function logicalNow() {
    var n = new Date();
    if (overnight() && n.getHours() * 60 + n.getMinutes() < minutes(state.settings.sleep)) return addDays(n, -1);
    return n;
  }
  function todayKey() { return keyOf(logicalNow()); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; }
  // Always 12-hour, like "6:30 pm", whatever the phone's clock setting is.
  function timeStr(ts) { var d = new Date(ts), h = d.getHours(); return (h % 12 || 12) + ':' + pad(d.getMinutes()) + (h < 12 ? ' am' : ' pm'); }
  function minutes(hhmm) { var p = hhmm.split(':'); return +p[0] * 60 + +p[1]; }

  function unit() { return state.settings.unit; }
  function toDisp(ml) { return unit() === 'oz' ? ml / OZ : ml; }
  function toMl(v) { return unit() === 'oz' ? v * OZ : v; }
  function num(v, maxDec) {
    var d = unit() === 'oz' ? (maxDec == null ? 1 : maxDec) : 0;
    var f = Math.pow(10, d);
    return (Math.round(v * f) / f).toLocaleString(undefined, { maximumFractionDigits: d });
  }
  function fmt(ml) { return num(toDisp(ml)); }
  function fmtU(ml) { return fmt(ml) + ' ' + unit(); }

  function dayList(k) { return state.days[k] || []; }
  function dayTotal(k) { return dayList(k).reduce(function (a, e) { return a + e.ml; }, 0); }

  /* ---------- helpers ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var toastTimer, toastFn = null;
  // A short message; optionally with one action button (used for "Undo").
  function toast(msg, actLabel, actFn) {
    var t = $('toast'), b = $('toastAct');
    $('toastMsg').textContent = msg;
    toastFn = actFn || null;
    b.hidden = !actLabel; b.textContent = actLabel || '';
    t.classList.toggle('has-act', !!actLabel);
    t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); toastFn = null; }, actLabel ? 5000 : 2200);
  }
  $('toastAct').addEventListener('click', function () {
    var f = toastFn; toastFn = null;
    $('toast').classList.remove('show');
    if (f) f();
  });
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ---------- fun: sound, confetti, badges ---------- */
  var audio = null;
  function tone(freq, start, dur, vol) {
    if (!state.settings.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      var o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + start;
      o.type = 'sine'; o.frequency.setValueAtTime(freq, t0);
      o.frequency.exponentialRampToValueAtTime(freq * 1.5, t0 + dur * .8);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || .12, t0 + .02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(audio.destination); o.start(t0); o.stop(t0 + dur + .05);
    } catch (e) {}
  }
  function buzz(p) { if (state.settings.sound && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) {} } }
  function sfxSplash() { tone(520, 0, .12); tone(700, .09, .14); buzz(20); }
  function sfxCheer() { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * .11, .22, .13); }); buzz([30, 40, 30, 40, 80]); }

  var confettiRun = false;
  function confetti() {
    if (reduceMotion || confettiRun) return;
    var cv = document.createElement('canvas'); cv.id = 'confetti';
    var w = cv.width = window.innerWidth, h = cv.height = window.innerHeight;
    document.body.appendChild(cv);
    var ctx = cv.getContext('2d'), cols = ['#ffc83d', '#ff7a59', getComputedStyle(document.documentElement).getPropertyValue('--series').trim() || '#2a78d6', '#46c38a', '#ff6fa8', '#8f7bff'];
    var ps = [];
    for (var i = 0; i < 90; i++) ps.push({
      x: w / 2 + (Math.random() - .5) * 80, y: h * .62, vx: (Math.random() - .5) * 11, vy: -Math.random() * 14 - 6,
      r: Math.random() * 6 + 4, c: cols[i % cols.length], a: Math.random() * 6, va: (Math.random() - .5) * .4
    });
    var t0 = performance.now(); confettiRun = true;
    (function frame(now) {
      var dt = now - t0; ctx.clearRect(0, 0, w, h);
      ps.forEach(function (p) {
        p.vy += .35; p.x += p.vx; p.y += p.vy; p.a += p.va; p.vx *= .99;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c;
        ctx.globalAlpha = Math.max(0, 1 - dt / 2600);
        ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      });
      if (dt < 2600) requestAnimationFrame(frame); else { cv.remove(); confettiRun = false; }
    })(t0);
  }

  function counts() {
    var c = { entries: 0, goalDays: 0, streak: streakNow(), early: false, big: false }, goal = state.settings.goal;
    Object.keys(state.days).forEach(function (k) {
      var list = state.days[k], tot = 0;
      list.forEach(function (e) { tot += e.ml; c.entries++; if (new Date(e.t).getHours() < 9) c.early = true; });
      if (tot >= goal) c.goalDays++;
      if (tot >= goal * 1.5) c.big = true;
    });
    return c;
  }
  function earnedIds() { var c = counts(); return BADGES.filter(function (b) { return b.test(c); }).map(function (b) { return b.id; }); }
  function seenIds() {
    try {
      var a = JSON.parse(localStorage.getItem(BADGE_KEY) || '[]');
      return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string'; }) : [];
    } catch (e) { return []; }
  }
  function saveSeen(a) { try { localStorage.setItem(BADGE_KEY, JSON.stringify(a)); } catch (e) {} }
  // Undoing a drink also takes back the badges that drink had just earned (unless still earned some other way).
  function dropBadges(list) {
    if (!list || !list.length) return;
    var now = earnedIds();
    saveSeen(seenIds().filter(function (id) { return list.indexOf(id) < 0 || now.indexOf(id) >= 0; }));
    $('badgePop').classList.remove('show');
    renderBadges();
  }
  var addBadges = {};   // drink id -> badges it earned when it was added
  function undoAdd(id, k) { removeEntry(id, k); dropBadges(addBadges[id]); delete addBadges[id]; }
  function syncBadges(announce) {
    var seen = seenIds(), now = earnedIds(), fresh = now.filter(function (id) { return seen.indexOf(id) < 0; });
    if (fresh.length) saveSeen(seen.concat(fresh));
    if (announce && fresh.length) {
      var b = BADGES.filter(function (x) { return x.id === fresh[0]; })[0];
      $('bpEm').textContent = b.em; $('bpName').textContent = b.name;
      var p = $('badgePop'); p.classList.add('show');
      clearTimeout(popTimer); popTimer = setTimeout(function () { p.classList.remove('show'); }, 3600);
      setTimeout(function () { sfxCheer(); }, 250);
    }
    return fresh;
  }
  var popTimer;
  function renderBadges() {
    var have = seenIds().concat(earnedIds()), ul = $('badges'); ul.textContent = '';
    var n = 0;
    BADGES.forEach(function (b) {
      var got = have.indexOf(b.id) >= 0; if (got) n++;
      var li = el('li', got ? '' : 'locked');
      var bi = el('div', 'bi', got ? b.em : '🔒'); bi.setAttribute('aria-hidden', 'true');
      li.appendChild(bi); li.appendChild(el('div', 'bn', b.name));
      li.setAttribute('aria-label', b.name + (got ? ', earned' : ', locked')); ul.appendChild(li);
    });
    $('badgeCount').textContent = n + ' of ' + BADGES.length;
  }

  /* ---------- actions ---------- */
  var CHEERS = ['Glug glug!', 'Splash!', 'Refreshing!', 'Cheers!', 'Nice one!', 'Fresh!'];
  function addWater(ml, kind) {
    ml = Math.round(ml * 10) / 10;
    if (!isFinite(ml) || ml < 1 || ml > 5000) { toast('Enter an amount between 1 and 5,000 ml'); return; }
    var k = todayKey(), before = dayTotal(k);
    var now = Date.now(), id = now + '-' + Math.random().toString(36).slice(2, 6);
    (state.days[k] = state.days[k] || []).push({ id: id, t: now, ml: ml, k: kind });
    save();
    var after = dayTotal(k), goal = state.settings.goal;
    var reached = before < goal && after >= goal;
    // Reaching the goal shows the celebration card instead (it has its own Undo).
    if (!reached) toast(CHEERS[Math.floor(Math.random() * CHEERS.length)] + ' +' + fmtU(ml), 'Undo', function () { undoAdd(id, k); });
    lastReminder = Date.now();
    freshId = id;
    render();
    var hero = document.querySelector('.hero');
    hero.classList.remove('pulse'); void hero.offsetWidth; hero.classList.add('pulse');
    splash();
    if (reached) { sfxCheer(); confetti(); celebrate(id, k, after); } else sfxSplash();
    addBadges = {}; addBadges[id] = syncBadges(true); renderBadges();
  }
  // Remove a drink from a day (today by default).
  function removeEntry(id, k) {
    k = k || todayKey();
    state.days[k] = dayList(k).filter(function (e) { return e.id !== id; });
    if (!state.days[k].length) delete state.days[k];
    save(); render();
  }
  function undoLast() {
    var k = todayKey(), list = dayList(k);
    if (!list.length) return;
    var last = list.reduce(function (a, b) { return b.t > a.t ? b : a; });
    deleteWithUndo(last.id, k);
  }

  /* ---------- render: today ---------- */
  function expectedFraction() {
    var now = new Date(), m = now.getHours() * 60 + now.getMinutes();
    var w = minutes(state.settings.wake), s = minutes(state.settings.sleep);
    if (s === w) return null;
    if (s < w) { s += 1440; if (m < minutes(state.settings.sleep)) m += 1440; }
    return Math.max(0, Math.min(1, (m - w) / (s - w)));
  }

  /* ---------- small motion helpers ---------- */
  var booted = false; setTimeout(function () { booted = true; }, 900);
  // Replace text; if it changed after the first load, give it a little pop.
  function setTxt(node, txt) {
    if (node.textContent === txt) return;
    node.textContent = txt;
    if (booted && !reduceMotion) { node.classList.remove('bump'); void node.offsetWidth; node.classList.add('bump'); }
  }
  // Count the big number up (or down) to its new value.
  var countRaf = 0, countTimer = 0, shownMl = 0;
  function countHero(total) {
    var node = $('heroAmt'), from = shownMl, to = total;
    shownMl = to;
    if (countRaf) { cancelAnimationFrame(countRaf); countRaf = 0; }
    if (countTimer) { clearTimeout(countTimer); countTimer = 0; }
    if (reduceMotion || from === to) { node.textContent = fmt(to); return; }
    var t0 = performance.now(), dur = 750;
    // Safety net: some browsers pause rAF in background panes, so always land on the final value.
    countTimer = setTimeout(function () { countRaf = 0; countTimer = 0; node.textContent = fmt(to); }, dur + 120);
    (function step(now) {
      var p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      node.textContent = fmt(p >= 1 ? to : from + (to - from) * e);
      if (p < 1) countRaf = requestAnimationFrame(step);
      else { countRaf = 0; clearTimeout(countTimer); countTimer = 0; }
    })(t0);
  }
  // A few droplets fly out of the glass.
  function splash() {
    if (reduceMotion) return;
    var wrap = $('glassBtn');
    for (var i = 0; i < 7; i++) {
      var d = document.createElement('span'); d.className = 'drop'; d.setAttribute('aria-hidden', 'true');
      var dir = (i - 3) / 3;
      d.style.setProperty('--dx', Math.round(dir * 46 + (Math.random() * 12 - 6)) + 'px');
      d.style.setProperty('--dy', -Math.round(48 + Math.random() * 34) + 'px');
      d.style.animationDelay = (Math.random() * 90) + 'ms';
      d.style.left = (48 + Math.random() * 24) + '%';
      wrap.appendChild(d);
      (function (n) { setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 900); })(d);
    }
  }

  function renderHero() {
    var k = todayKey(), total = dayTotal(k), goal = state.settings.goal;
    var pct = Math.min(1, total / goal);
    countHero(total);
    document.querySelector('.hero-num').classList.toggle('long', fmt(total).length > 5);   // shrink 6+ characters so they fit
    $('heroUnit').textContent = unit();
    $('heroGoal').textContent = Math.round(total / goal * 100) + '% of ' + fmtU(goal);
    $('waterLevel').style.transform = 'translateY(' + (196 - pct * 193).toFixed(1) + 'px)';
    $('glass').setAttribute('aria-label', 'Water glass, ' + Math.round(pct * 100) + ' percent full');

    var pace = $('pace'), cls = 'pill', txt;
    var left = Math.max(0, goal - total);
    if (total >= goal) { txt = 'Goal reached'; cls += ' good'; }
    else {
      var ef = expectedFraction();
      if (ef == null || ef <= 0) txt = fmtU(left) + ' to go';
      else {
        var diff = goal * ef - total;
        if (ef >= 1) txt = fmtU(left) + ' to go';
        else if (diff > goal * 0.05) txt = fmtU(diff) + ' behind pace';
        else if (diff < -goal * 0.05) txt = 'Ahead of pace';
        else txt = 'Right on pace';
      }
    }
    var bl = $('bottlesLeft');
    if (total >= goal) { bl.hidden = true; }
    else {
      var small = toMl(state.settings.presets[0]);   // presets are stored in the display unit
      var n = Math.ceil(left / small);
      bl.textContent = n + (n === 1 ? ' small bottle' : ' small bottles') + ' to goal';
      bl.hidden = false;
    }
    var paceChanged = pace.textContent !== txt;
    pace.className = cls; pace.textContent = txt;
    if (paceChanged && booted && !reduceMotion) { void pace.offsetWidth; pace.classList.add('bump'); }
    renderMascot(pct, total);
    renderLastDrink();
  }

  /* ---------- mascot: the glass has a face that changes with your progress ---------- */
  var FACES = {
    // [eyes y, mouth path, extra]
    sleepy: { mouth: 'M50 86 Q60 82 70 86', msg: ['Good morning! Start with a big sip?', 'I am thirsty… fill me up!'] },
    ok:     { mouth: 'M48 84 Q60 94 72 84', msg: ['Nice start, keep sipping!', 'Glug glug, you are doing great!'] },
    happy:  { mouth: 'M46 82 Q60 100 74 82', msg: ['Over halfway, splashing along!', 'Look at you, hydration hero!'] },
    party:  { mouth: 'M46 80 Q60 104 74 80 Z', msg: ['Goal reached! Time to celebrate!', 'You did it! I am so full of joy!'] }
  };
  function renderMascot(pct, total) {
    var mood = total >= state.settings.goal ? 'party' : pct >= .5 ? 'happy' : pct > 0 ? 'ok' : 'sleepy';
    var f = FACES[mood], g = $('face'), NS = 'http://www.w3.org/2000/svg';
    g.textContent = '';
    function node(n, a) { var e = document.createElementNS(NS, n); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); g.appendChild(e); return e; }
    // keep the face above the waterline unless it is nearly empty: it sits in the middle of the glass
    if (mood === 'sleepy') { node('path', { class: 'mouth', d: 'M40 62 Q46 66 52 62' }); node('path', { class: 'mouth', d: 'M68 62 Q74 66 80 62' }); }
    else if (mood === 'party') { node('path', { class: 'mouth', d: 'M40 64 Q46 56 52 64' }); node('path', { class: 'mouth', d: 'M68 64 Q74 56 80 64' }); }
    else { node('ellipse', { class: 'eye', cx: 46, cy: 62, rx: 4.5, ry: 6 }); node('ellipse', { class: 'eye', cx: 74, cy: 62, rx: 4.5, ry: 6 }); }
    node('ellipse', { class: 'cheek', cx: 36, cy: 76, rx: 6, ry: 4 }); node('ellipse', { class: 'cheek', cx: 84, cy: 76, rx: 6, ry: 4 });
    node('path', { class: mood === 'party' ? 'mouth mouth-fill' : 'mouth', d: f.mouth });
    if (mood !== lastMood || !$('say').textContent) {
      $('say').textContent = f.msg[Math.floor(Math.random() * f.msg.length)];
      lastMood = mood;
    }
    // tiny bubbles
    var b = $('bubbles');
    if (!b.firstChild) {
      for (var i = 0; i < 6; i++) {
        var c = document.createElementNS(NS, 'circle');
        c.setAttribute('class', 'bub'); c.setAttribute('cx', 30 + i * 12); c.setAttribute('cy', 188);
        c.setAttribute('r', 2 + (i % 3)); c.style.animationDelay = (i * .8) + 's'; c.style.animationDuration = (3.6 + i * .5) + 's';
        b.appendChild(c);
      }
    }
  }
  var lastMood = null;
  $('glassBtn').addEventListener('click', function () {
    var w = $('glassBtn'); w.classList.remove('wiggle'); void w.offsetWidth; w.classList.add('wiggle');
    var f = FACES[lastMood || 'ok']; $('say').textContent = f.msg[Math.floor(Math.random() * f.msg.length)];
    tone(660, 0, .1, .08); buzz(10);
  });

  // Button order on the dock: large bottle first (left), small second (right).
  // The saved order (small, large) stays the same; only the display changes.
  var DOCK_ORDER = [1, 0];
  function renderPresets() {
    var box = $('presets'); box.textContent = '';
    DOCK_ORDER.forEach(function (i, pos) {
      var v = state.settings.presets[i];
      var b = el('button', 'preset bottle'); b.type = 'button';
      var ic = el('span', 'ico'); ic.innerHTML = BOTTLE_SVG[i];   // static markup, no user data
      b.appendChild(ic);
      b.appendChild(el('span', 'nm', PRESET_NAMES[i]));
      b.setAttribute('aria-label', 'Add ' + PRESET_NAMES[i].toLowerCase() + ', ' + num(v) + ' ' + unit());
      b.title = PRESET_NAMES[i] + ': ' + num(v) + ' ' + unit();
      b.addEventListener('click', function () {
        addWater(toMl(v), i);
        var btn = $('presets').children[pos];   // render() rebuilt the buttons, so animate the new one
        if (btn) btn.classList.add('boing');
      });
      box.appendChild(b);
    });
  }

  /* ---------- add sheet: "Other" amount with a stepper ---------- */
  var lastOther = null;   // remembered in the display unit
  var addKey = null;      // the day being added to (null = today)
  function stepSize() { return unit() === 'oz' ? 1 : 50; }
  // Read an amount box as plain digits ("1e3" style numbers don't count). NaN if it isn't a number.
  function readAmt(input) {
    var s = String(input.value).trim();
    return /^\d*[.,]?\d+$|^\d+[.,]$/.test(s) ? parseFloat(s.replace(',', '.')) : NaN;
  }
  // Check an amount in the display unit; returns ml rounded to 0.1, or null after telling the user why not.
  function checkAmt(v) {
    if (!isFinite(v) || v <= 0) { toast('Enter an amount first'); return null; }
    var ml = Math.round(toMl(v) * 10) / 10;
    if (ml < 1) { toast('That is less than 1 ml'); return null; }
    if (ml > 5000) { toast('That is more than 5,000 ml'); return null; }
    return ml;
  }
  function openAdd(k) {
    addKey = k || null;
    var past = !!addKey && addKey !== todayKey();
    $('addTitle').textContent = past ? 'Add a drink · ' + parseKey(addKey).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) : 'Add water';
    $('addTimeField').hidden = !past;
    $('addTime').value = past ? '12:00' : '';
    $('addAmt').value = lastOther != null ? lastOther : (unit() === 'oz' ? 10 : 300);
    $('addUnit').textContent = unit();
    var chips = $('chips'); chips.textContent = '';
    (unit() === 'oz' ? [2, 4, 6, 10, 24, 32] : [100, 150, 200, 300, 750, 1000]).forEach(function (v) {
      var c = el('button', 'chip', num(v) + ' ' + unit()); c.type = 'button';
      c.addEventListener('click', function () { $('addAmt').value = v; });
      chips.appendChild(c);
    });
    showSheet('addSheet');   // no auto-focus: the phone keyboard would pop up and push the sheet around
  }
  function bump(dir) {
    var v = parseFloat($('addAmt').value); if (!isFinite(v)) v = 0;
    $('addAmt').value = Math.max(stepSize(), Math.round((v + dir * stepSize()) * 10) / 10);
  }
  $('otherBtn').addEventListener('click', function () { openAdd(); });
  $('stepUp').addEventListener('click', function () { bump(1); });
  $('stepDown').addEventListener('click', function () { bump(-1); });
  $('addForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = readAmt($('addAmt')), ml = checkAmt(v);
    if (ml == null) return;
    var k = addKey, past = !!k && k !== todayKey(), when = null;
    if (past) { when = pastTime(k, $('addTime').value); if (!when) return; }
    lastOther = v;
    addKey = null;
    closeSheets();
    if (past) addPast(ml, k, when); else addWater(ml, 2);
  });
  // The time of a drink added to an earlier day. On an overnight day, a time before wake-up is on the next calendar date.
  function pastTime(k, tm) {
    if (!okTime(tm)) { toast('Pick a time'); return null; }
    var dt = addDays(parseKey(k), overnight() && minutes(tm) < minutes(state.settings.wake) ? 1 : 0);
    dt.setHours(+tm.slice(0, 2), +tm.slice(3), 0, 0);
    if (dt.getTime() > Date.now() + 60000) { toast('That time has not happened yet'); return null; }
    return dt;
  }
  function addPast(ml, k, dt) {
    var id = dt.getTime() + '-' + Math.random().toString(36).slice(2, 6);
    (state.days[k] = state.days[k] || []).push({ id: id, t: dt.getTime(), ml: ml, k: 2 });
    save(); freshId = id;
    toast('Added ' + fmtU(ml), 'Undo', function () { undoAdd(id, k); });
    addBadges = {}; addBadges[id] = syncBadges(false); render();
  }

  /* ---------- editable quick buttons (in settings) ---------- */
  function renderPresetEdit() {
    var box = $('presetEdit'); box.textContent = '';
    $('setPresetUnit').textContent = '(' + unit() + ')';
    state.settings.presets.forEach(function (v, i) {
      var wrap = el('label', 'pe'); wrap.appendChild(el('span', '', PRESET_NAMES[i]));
      var inp = el('input'); inp.type = 'number'; inp.inputMode = 'decimal'; inp.min = '1'; inp.step = 'any';
      inp.value = Math.round(v * 10) / 10;
      inp.addEventListener('change', function () {
        var n = Math.round(readAmt(inp) * 10) / 10;
        if (isFinite(n) && toMl(n) >= MIN_BOTTLE && toMl(n) <= 5000) { state.settings.presets[i] = n; inp.value = n; save(); render(); }
        else { toast(unit() === 'oz' ? 'Pick a size between 0.4 and 169 oz' : 'Pick a size between 10 and 5,000 ml'); inp.value = Math.round(state.settings.presets[i] * 10) / 10; }
      });
      wrap.appendChild(inp); box.appendChild(wrap);
    });
  }

  var freshId = null;
  var LOG_LIMIT = 5, GAP_MIN = 120, logShowAll = false;   // show 5 drinks until "Show all"; mark pauses of 2 h+
  var DROP_SVG = '<svg class="dropi" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2.5c3.3 4.3 6.2 7.9 6.2 11.6a6.2 6.2 0 0 1-12.4 0c0-3.7 2.9-7.3 6.2-11.6z"/></svg>';

  // Fill a list with the drinks of one day, newest first. Returns how many drinks the day has.
  function fillLog(ul, k, limit) {
    var all = dayList(k).slice().sort(function (a, b) { return a.t - b.t; });   // oldest first, for the running total
    var runs = {}, run = 0;
    all.forEach(function (e) { run += e.ml; runs[e.id] = run; });
    var newest = all.slice().reverse();
    var shown = limit ? newest.slice(0, limit) : newest;
    ul.textContent = '';
    shown.forEach(function (e, i) {
      ul.appendChild(logRow(e, runs[e.id], k));
      var older = shown[i + 1];
      if (older && e.t - older.t >= GAP_MIN * 60000) ul.appendChild(gapRow(e.t - older.t));
    });
    return all.length;
  }

  function renderLog() {
    var k = todayKey(), n = fillLog($('log'), k, logShowAll ? 0 : LOG_LIMIT);
    $('logEmpty').hidden = n > 0;
    $('logTip').hidden = !n;
    $('undoBtn').disabled = !n;
    var more = $('logMore');
    more.hidden = n <= LOG_LIMIT;
    more.textContent = logShowAll ? 'Show less' : 'Show all (' + n + ')';
    renderLastDrink();
  }

  // One drink: icon, amount and time, the running total with a bar, and a chevron. Tap to edit, swipe left to delete.
  function logRow(e, runTotal, k) {
    var goal = state.settings.goal;
    var li = el('li');
    if (e.id === freshId && !reduceMotion) { li.className = 'fresh'; freshId = null; }
    var del = el('span', 'del-bg', 'Delete'); del.setAttribute('aria-hidden', 'true');
    var btn = el('button', 'row-main'); btn.type = 'button';
    btn.setAttribute('aria-label', fmtU(e.ml) + ' at ' + timeStr(e.t) + '. Tap to edit.');
    var ico = el('span', 'ico'); ico.setAttribute('aria-hidden', 'true');
    ico.innerHTML = (e.k === 0 || e.k === 1) ? BOTTLE_SVG[e.k] : DROP_SVG;   // static markup, no user data
    var main = el('span', 'main');
    main.appendChild(el('span', 'a', fmtU(e.ml)));
    main.appendChild(el('span', 't', timeStr(e.t)));
    var r = el('span', 'run');
    r.appendChild(el('span', 'rt', fmt(runTotal) + ' / ' + fmtU(goal)));
    var bar = el('span', 'rb'), fill = el('i');
    fill.style.width = (Math.min(1, runTotal / goal) * 100).toFixed(1) + '%';
    bar.appendChild(fill); r.appendChild(bar);
    var chev = el('span', 'chev', '›'); chev.setAttribute('aria-hidden', 'true');
    btn.appendChild(ico); btn.appendChild(main); btn.appendChild(r); btn.appendChild(chev);
    btn.addEventListener('click', function () { openEdit(e.id, k); });
    li.appendChild(del); li.appendChild(btn);
    bindSwipe(li, btn, del, e.id, k);
    return li;
  }
  // A divider for a long pause between two drinks.
  function gapRow(ms) {
    var m = Math.round(ms / 60000), h = Math.floor(m / 60), mm = m % 60, parts = [];
    if (h) parts.push(h + ' h');
    if (mm) parts.push(mm + ' min');
    return el('li', 'gap', '⏳ ' + parts.join(' ') + ' without water');
  }
  // Swipe a row left to delete it. A short tap (no sideways move) still opens the editor.
  function bindSwipe(li, btn, del, id, k) {
    var x0 = 0, y0 = 0, dx = 0, drag = false;
    li.addEventListener('touchstart', function (ev) {
      if (ev.touches.length !== 1) return;
      x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; dx = 0; drag = false;
    }, { passive: true });
    li.addEventListener('touchmove', function (ev) {
      if (ev.touches.length !== 1) return;
      var ddx = ev.touches[0].clientX - x0, ddy = ev.touches[0].clientY - y0;
      if (!drag) {
        if (ddx > -10 || Math.abs(ddy) > Math.abs(ddx)) return;   // not a left swipe yet, or a vertical scroll
        drag = true; li.classList.add('dragging'); btn.style.transition = 'none';
      }
      if (ev.cancelable) ev.preventDefault();
      dx = Math.max(-140, Math.min(0, ddx));
      btn.style.transform = 'translateX(' + dx + 'px)';
      del.style.opacity = String(Math.min(1, -dx / 90));
    }, { passive: false });
    function end() {
      if (!drag) return;
      drag = false; li.classList.remove('dragging'); btn.style.transition = '';
      if (dx <= -100) { btn.style.transform = 'translateX(-100%)'; setTimeout(function () { deleteWithUndo(id, k); }, 160); }
      else { btn.style.transform = ''; del.style.opacity = ''; }
      dx = 0;
    }
    li.addEventListener('touchend', end);
    li.addEventListener('touchcancel', end);
  }

  // "Last drink 45 min ago", refreshed with the hero (every minute).
  function renderLastDrink() {
    var list = dayList(todayKey()), box = $('lastDrink');
    if (!list.length) { box.hidden = true; return; }
    var last = Math.max.apply(null, list.map(function (e) { return e.t; }));
    var mins = Math.floor((Date.now() - last) / 60000), txt;
    if (mins < 1) txt = 'Last drink just now';
    else if (mins < 60) txt = 'Last drink ' + mins + ' min ago';
    else txt = 'Last drink ' + Math.floor(mins / 60) + ' h' + (mins % 60 ? ' ' + (mins % 60) + ' min' : '') + ' ago';
    box.textContent = txt; box.hidden = false;
  }

  // Delete with an Undo button in the toast.
  function deleteWithUndo(id, k) {
    k = k || todayKey();
    var e = dayList(k).filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    var copy = { id: e.id, t: e.t, ml: e.ml, k: e.k, day: k };
    removeEntry(id, k);
    toast('Removed ' + fmtU(copy.ml), 'Undo', function () { restoreEntry(copy); });
  }
  function restoreEntry(en) {
    var k = en.day;
    state.days[k] = (state.days[k] || []).concat([{ id: en.id, t: en.t, ml: en.ml, k: en.k }]);
    save(); syncBadges(false); render();
  }

  /* ---------- edit a drink: amount and time ---------- */
  var editId = null, editKey = null;
  function openEdit(id, k) {
    k = k || todayKey();
    var e = dayList(k).filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    editId = id; editKey = k;
    $('editAmt').value = Math.round(toDisp(e.ml) * 10) / 10;
    $('editUnit').textContent = unit();
    var d = new Date(e.t);
    $('editTime').value = pad(d.getHours()) + ':' + pad(d.getMinutes());
    showSheet('editSheet');
  }
  function editBump(dir) {
    var v = parseFloat($('editAmt').value); if (!isFinite(v)) v = 0;
    $('editAmt').value = Math.max(stepSize(), Math.round((v + dir * stepSize()) * 10) / 10);
  }
  function saveEdit() {
    var k = editKey || todayKey(), e = dayList(k).filter(function (x) { return x.id === editId; })[0];
    if (!e) { closeSheets(); return; }
    var ml = checkAmt(readAmt($('editAmt')));
    if (ml == null) return;
    var tm = $('editTime').value;
    if (!okTime(tm)) { toast('Pick a time'); return; }
    // keep the drink on the same day; after-midnight drinks stay on the next calendar day
    var day = parseKey(k), off = Math.round((parseKey(keyOf(new Date(e.t))) - day) / 86400000);
    var nt = addDays(day, off); nt.setHours(+tm.slice(0, 2), +tm.slice(3), 0, 0);
    if (nt.getTime() > Date.now() + 60000) { toast('That time has not happened yet'); return; }
    e.t = nt.getTime(); e.ml = Math.round(ml * 10) / 10;
    save(); closeSheets(); editId = null; editKey = null;
    toast('Saved');
    syncBadges(false); render();
  }
  $('editForm').addEventListener('submit', function (ev) { ev.preventDefault(); saveEdit(); });
  $('editUp').addEventListener('click', function () { editBump(1); });
  $('editDown').addEventListener('click', function () { editBump(-1); });
  $('editDelete').addEventListener('click', function () {
    var id = editId, k = editKey; editId = null; editKey = null; closeSheets();
    if (id) deleteWithUndo(id, k);
  });
  $('logMore').addEventListener('click', function () { logShowAll = !logShowAll; renderLog(); });

  /* ---------- a day's drinks: open from History or the calendar to look at, fix or add ---------- */
  var dayKey = null;
  function openDay(k) {
    dayKey = k;
    showSheet('daySheet');
    fillDay();
  }
  function fillDay() {
    if (!dayKey) return;
    var k = dayKey, goal = state.settings.goal, tot = dayTotal(k), pct = Math.round(tot / goal * 100);
    $('dayTitle').textContent = (k === todayKey() ? 'Today, ' : '') + parseKey(k).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    $('daySum').textContent = fmtU(tot) + ' of ' + fmtU(goal) + ' · ' + pct + '%';
    $('dayFill').style.width = Math.min(100, pct) + '%';
    var n = fillLog($('dayLog'), k, 0);
    $('dayEmpty').hidden = n > 0;
  }
  $('dayAdd').addEventListener('click', function () { openAdd(dayKey); });

  /* ---------- render: stats ---------- */
  // Streak: days in a row at goal. Today only counts once reached, but never breaks the streak until the day ends.
  function streakNow() {
    var goal = state.settings.goal, streak = 0, d = logicalNow();
    if (dayTotal(keyOf(d)) >= goal) streak++;
    d = addDays(d, -1);
    while (dayTotal(keyOf(d)) >= goal && streak < 3650) { streak++; d = addDays(d, -1); }
    return streak;
  }
  function renderStats() {
    var today = logicalNow();
    var streak = streakNow();
    setTxt($('stStreak'), String(streak));
    $('stStreakS').textContent = streak === 1 ? 'day at goal' : 'days at goal';

    var sum = 0;
    for (var i = 0; i < 7; i++) sum += dayTotal(keyOf(addDays(today, -i)));
    setTxt($('stAvg'), fmt(sum / 7));
    $('stAvgS').textContent = unit() + ' per day';

    var best = 0, bestK = null;
    Object.keys(state.days).forEach(function (k) { var t = dayTotal(k); if (t > best) { best = t; bestK = k; } });
    setTxt($('stBest'), fmt(best));
    $('stBestS').textContent = bestK ? parseKey(bestK).toLocaleDateString([], { day: 'numeric', month: 'short' }) : 'no data yet';
  }

  /* ---------- render: history chart ---------- */
  var range = 7, showTable = false, CH = 160;

  function niceStep(maxV) {
    var raw = maxV / 4, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }

  function renderChart() {
    var wrap = $('chart'); wrap.textContent = '';
    var today = logicalNow(), goal = state.settings.goal;
    var days = [];
    for (var i = range - 1; i >= 0; i--) {
      var dt = addDays(today, -i), k = keyOf(dt);
      days.push({ k: k, date: dt, ml: dayTotal(k), isToday: i === 0 });
    }
    document.querySelectorAll('.seg button').forEach(function (b) {
      b.setAttribute('aria-selected', String(+b.dataset.range === range));
    });
    $('tableBtn').textContent = showTable ? 'View as chart' : 'View as table';
    $('tableBtn').setAttribute('aria-pressed', String(showTable));

    if (showTable) {
      var t = el('table', 'tbl');
      var hr = el('tr'); ['Day', 'Total (' + unit() + ')', 'Goal'].forEach(function (h) { hr.appendChild(el('th', '', h)); });
      var th = el('thead'); th.appendChild(hr); t.appendChild(th);
      var tb = el('tbody');
      days.slice().reverse().forEach(function (d) {
        var r = el('tr', 'tap');
        r.title = 'Open this day';
        r.addEventListener('click', function () { openDay(d.k); });
        r.appendChild(el('td', '', d.date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })));
        r.appendChild(el('td', '', fmt(d.ml)));
        r.appendChild(el('td', '', d.ml >= goal ? 'Reached' : Math.round(d.ml / goal * 100) + '%'));
        tb.appendChild(r);
      });
      t.appendChild(tb); wrap.appendChild(t); return;
    }

    var maxV = Math.max(toDisp(goal), toDisp(Math.max.apply(null, days.map(function (d) { return d.ml; }))));
    var step = niceStep(maxV * 1.05), top = Math.ceil(maxV * 1.05 / step) * step;

    var chart = el('div', 'chart');
    var yax = el('div', 'yax'), plot = el('div', 'plot'), area = el('div', 'area');
    for (var v = 0; v <= top + 1e-9; v += step) {
      var y = v / top * CH;
      var s = el('span', '', v.toLocaleString(undefined, { maximumFractionDigits: 1 })); s.style.bottom = y + 'px'; yax.appendChild(s);
      var g = el('div', 'gl' + (v === 0 ? ' base' : '')); g.style.bottom = y + 'px'; area.appendChild(g);
    }
    var gl = el('div', 'goal'); gl.style.bottom = (toDisp(goal) / top * CH) + 'px';
    gl.appendChild(el('i', '', 'Goal')); area.appendChild(gl);
    plot.appendChild(area);

    var cols = el('div', 'cols');
    var tip = el('div', 'tip'); tip.hidden = true;
    days.forEach(function (d, idx) {
      var c = el('div', 'col'); c.tabIndex = 0; c.setAttribute('role', 'button');
      var label = d.date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
      c.setAttribute('aria-label', label + ': ' + fmtU(d.ml) + ', ' + Math.round(d.ml / goal * 100) + ' percent of goal. Open this day.');
      var hit = el('div', 'hit'), bar = el('div', 'bar');
      var h = d.ml > 0 ? Math.max(3, toDisp(d.ml) / top * CH) : 0;
      bar.style.height = h + 'px'; hit.appendChild(bar); c.appendChild(hit);
      var xl = el('div', 'xl' + (d.isToday ? ' today' : ''));
      if (range === 7) xl.textContent = d.date.toLocaleDateString([], { weekday: 'short' });
      else xl.textContent = (d.isToday || (range - 1 - idx) % 5 === 0) ? d.date.getDate() : '';
      c.appendChild(xl);

      function show() {
        tip.textContent = '';
        tip.appendChild(el('b', '', d.date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })));
        tip.appendChild(document.createElement('br'));
        tip.appendChild(document.createTextNode(fmtU(d.ml) + ' · ' + Math.round(d.ml / goal * 100) + '% of goal'));
        tip.hidden = false;
        var pw = plot.clientWidth, cx = c.offsetLeft + c.offsetWidth / 2;
        var tw = tip.offsetWidth;
        tip.style.left = Math.max(tw / 2, Math.min(pw - tw / 2, cx)) + 'px';
        tip.style.top = Math.max(tip.offsetHeight + 4, CH - h - 6) + 'px';
      }
      function hide() { tip.hidden = true; }
      c.addEventListener('mouseenter', show); c.addEventListener('focus', show);
      c.addEventListener('mouseleave', hide); c.addEventListener('blur', hide);
      c.addEventListener('click', function () { openDay(d.k); });
      c.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDay(d.k); } });
      cols.appendChild(c);
    });
    plot.appendChild(cols); plot.appendChild(tip);
    chart.appendChild(yax); chart.appendChild(plot); wrap.appendChild(chart);
  }

  /* ---------- render: calendar (a month grid, shaded by how much was drunk) ---------- */
  var calFirst = null;   // the 1st of the month on screen
  function renderCal() {
    var today = logicalNow(), tk = keyOf(today);
    if (!calFirst) calFirst = new Date(today.getFullYear(), today.getMonth(), 1);
    var y = calFirst.getFullYear(), mo = calFirst.getMonth(), goal = state.settings.goal;
    $('calMonth').textContent = calFirst.toLocaleDateString([], { month: 'long', year: 'numeric' });
    $('calNext').disabled = y > today.getFullYear() || (y === today.getFullYear() && mo >= today.getMonth());
    var grid = $('calGrid'); grid.textContent = '';
    for (var i = 0; i < 7; i++) grid.appendChild(el('span', 'cal-dow', new Date(2024, 0, 7 + i).toLocaleDateString([], { weekday: 'short' })));
    for (var b = 0; b < new Date(y, mo, 1).getDay(); b++) grid.appendChild(el('span', 'cal-blank'));
    var n = new Date(y, mo + 1, 0).getDate(), hit = 0;
    for (var d = 1; d <= n; d++) {
      var dt = new Date(y, mo, d), k = keyOf(dt), ml = dayTotal(k), pct = ml / goal, future = k > tk;
      var lv = ml <= 0 ? 0 : pct >= 1 ? 4 : pct >= .66 ? 3 : pct >= .33 ? 2 : 1;
      if (!future && ml >= goal) hit++;
      var cell = el('button', 'cal-day' + (lv ? ' lv' + lv : '') + (k === tk ? ' today' : ''), String(d));
      cell.type = 'button'; cell.disabled = future;
      cell.setAttribute('aria-label', dt.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) +
        (ml > 0 ? ', ' + fmtU(ml) + ', ' + Math.round(pct * 100) + ' percent of goal' : ', nothing logged'));
      (function (key) { cell.addEventListener('click', function () { openDay(key); }); })(k);
      grid.appendChild(cell);
    }
    $('calSum').textContent = hit + (hit === 1 ? ' goal day' : ' goal days') + ' this month';
  }
  // The calendar card starts folded so it doesn't fill the main screen; the choice is remembered.
  function setCalOpen(open) {
    $('calBody').hidden = !open;
    $('calToggle').setAttribute('aria-expanded', String(open));
    $('calToggle').classList.toggle('open', open);
    try { localStorage.setItem('waterlog.cal', open ? '1' : '0'); } catch (e) {}
  }
  $('calToggle').addEventListener('click', function () { setCalOpen($('calBody').hidden); });
  (function () {
    var o = false;
    try { o = localStorage.getItem('waterlog.cal') === '1'; } catch (e) {}
    if (o) setCalOpen(true);
  })();
  $('calPrev').addEventListener('click', function () { calFirst = new Date(calFirst.getFullYear(), calFirst.getMonth() - 1, 1); renderCal(); });
  $('calNext').addEventListener('click', function () { calFirst = new Date(calFirst.getFullYear(), calFirst.getMonth() + 1, 1); renderCal(); });

  /* ---------- colour themes: the accent colour (light and dark both follow it) ---------- */
  var ACCENTS = [
    { id: 'ocean',  name: 'Ocean',  sw: '#2a78d6' },
    { id: 'mint',   name: 'Mint',   sw: '#13906a' },
    { id: 'sunset', name: 'Sunset', sw: '#e0583a' },
    { id: 'berry',  name: 'Berry',  sw: '#c23b7e' }
  ];
  function accentOf(id) { return ACCENTS.filter(function (a) { return a.id === id; })[0] || ACCENTS[0]; }
  function setAccent(id) {
    document.documentElement.dataset.accent = accentOf(id).id;
    try { localStorage.setItem('waterlog.accent', accentOf(id).id); } catch (e) {}
    renderAccents();
    applyThemeIcon();
  }
  function renderAccents() {
    var box = $('accentPick'), cur = accentOf(document.documentElement.dataset.accent).id;
    box.textContent = '';
    ACCENTS.forEach(function (a) {
      var b = el('button', 'swatch'); b.type = 'button';
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(a.id === cur));
      b.setAttribute('aria-label', a.name); b.title = a.name;
      b.style.setProperty('--sw', a.sw);
      b.addEventListener('click', function () { setAccent(a.id); });
      box.appendChild(b);
    });
    $('accentName').textContent = accentOf(cur).name;
  }

  /* ---------- theme ---------- */
  function applyThemeIcon() {
    $('themeBtn').textContent = document.documentElement.dataset.theme === 'dark' ? '☀' : '☾';
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue('--page').trim() ||
      (document.documentElement.dataset.theme === 'dark' ? '#0c1626' : '#eaf5ff');
  }
  $('themeBtn').addEventListener('click', function () {
    var t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('waterlog.theme', t); } catch (e) {}
    applyThemeIcon();
  });

  /* ---------- goal celebration card ---------- */
  var celId = null, celKey = null, celText = '';
  function celebrate(id, k, total) {
    var goal = state.settings.goal, s = streakNow();
    celId = id; celKey = k;
    $('celMsg').textContent = 'You reached your goal of ' + fmtU(goal) + ' today.';
    $('celStreak').textContent = s > 1 ? '🔥 ' + s + '-day streak' : '🔥 First day at goal';
    celText = 'I reached my water goal today: ' + fmtU(total) + ' of ' + fmtU(goal) + ' 💧' + (s > 1 ? ' 🔥 ' + s + '-day streak!' : '');
    var c = $('celebrate');
    c.hidden = false; void c.offsetWidth; c.classList.add('show');
    $('celDone').focus({ preventScroll: true });
  }
  function hideCelebrate() {
    var c = $('celebrate');
    if (c.hidden || !c.classList.contains('show')) return;
    c.classList.remove('show');
    setTimeout(function () { if (!c.classList.contains('show')) c.hidden = true; }, 260);
  }
  function shareGoal() {
    if (navigator.share) { navigator.share({ title: 'Water Joy', text: celText }).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(celText).then(function () { toast('Copied to clipboard'); }, function () { toast('Could not copy'); });
      return;
    }
    toast('Sharing is not supported here');
  }
  $('celDone').addEventListener('click', hideCelebrate);
  $('celShare').addEventListener('click', shareGoal);
  $('celUndo').addEventListener('click', function () {
    if (celId) undoAdd(celId, celKey);
    celId = null; hideCelebrate(); toast('Drink removed');
  });
  $('celebrate').addEventListener('click', function (e) { if (e.target === this) hideCelebrate(); });

  /* ---------- settings sheet ---------- */
  function openSheet() {
    var s = state.settings;
    $('setUnit').value = s.unit;
    $('setGoalUnit').textContent = '(' + s.unit + ')';
    $('setGoal').value = num(toDisp(s.goal), 1).replace(/,/g, '');
    $('setWake').value = s.wake; $('setSleep').value = s.sleep;
    $('setSound').checked = s.sound; $('setRemind').checked = s.remind; $('setInterval').value = String(s.interval);
    $('intervalField').hidden = !s.remind;
    renderPresetEdit();
    renderAccents();
    updateRemindNote();
    showSheet('sheet');
  }
  var openId = null, hideTimer = null, savedY = 0, retKey = null;
  function lockPage() {
    if (document.body.classList.contains('sheet-open')) return;
    savedY = window.pageYOffset || document.documentElement.scrollTop || 0;
    document.body.style.top = (-savedY) + 'px';          // pin the page where it is, so it can't move under the sheet
    document.body.classList.add('sheet-open');
  }
  function unlockPage() {
    if (!document.body.classList.contains('sheet-open')) return;
    document.body.classList.remove('sheet-open');
    document.body.style.top = '';
    window.scrollTo(0, savedY);
  }
  function showSheet(id) {
    clearTimeout(hideTimer);
    if (openId && openId !== id) {
      var o = $(openId); o.classList.remove('show'); o.hidden = true;
      // a sheet opened from a day (to edit or add a drink) returns to that day when it closes
      if (openId === 'daySheet') retKey = dayKey;
    }
    var sh = $(id), bd = $('backdrop');
    sh.style.transform = ''; sh.style.transition = ''; bd.style.opacity = ''; bd.style.transition = '';   // clear any drag leftovers
    lockPage();
    sh.scrollTop = 0;
    sh.hidden = false; bd.hidden = false; openId = id;
    void sh.offsetWidth;   // force a layout so the slide-in starts from the hidden position, without waiting for a frame
    sh.classList.add('show'); bd.classList.add('show');
  }
  function closeSheets(keepFocus) {
    if (!openId) return;
    var id = openId, sh = $(id), bd = $('backdrop');
    openId = null;
    sh.classList.remove('show'); bd.classList.remove('show');
    if (keepFocus !== true && document.activeElement && document.activeElement.blur) document.activeElement.blur();
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      sh.hidden = true; bd.hidden = true;
      sh.style.transform = ''; sh.style.transition = ''; bd.style.opacity = ''; bd.style.transition = '';
      unlockPage();
      if (retKey) { var r = retKey; retKey = null; openDay(r); }
    }, 300);
  }
  var closeSheet = closeSheets;
  $('menuBtn').addEventListener('click', openSheet);
  document.querySelectorAll('.sheet-x').forEach(function (b) { b.addEventListener('click', function () { closeSheets(); }); });
  $('backdrop').addEventListener('click', function () { closeSheets(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeSheets(); hideCelebrate(); } });

  /* swipe a sheet down to close it */
  // Only starts when the sheet is scrolled to the top, so scrolling a long sheet still works.
  // A plain tap never touches the sheet's styles (that was what made the time picker lag).
  (function () {
    var bd = $('backdrop');
    document.querySelectorAll('.sheet').forEach(function (sh) {
      var y0 = 0, dy = 0, t0 = 0, armed = false, drag = false;
      sh.addEventListener('touchstart', function (e) {
        armed = e.touches.length === 1 && sh.scrollTop <= 0;
        drag = false; dy = 0; t0 = Date.now(); y0 = e.touches[0].clientY;
      }, { passive: true });
      sh.addEventListener('touchmove', function (e) {
        if (!armed) return;
        var d = e.touches[0].clientY - y0;
        if (!drag) {
          if (Math.abs(d) < 8) return;
          if (d < 0 || sh.scrollTop > 0) { armed = false; return; }   // it's a scroll, leave it alone
          drag = true; sh.style.transition = 'none'; bd.style.transition = 'none';
        }
        if (e.cancelable) e.preventDefault();
        dy = Math.max(0, d);
        sh.style.transform = 'translateY(' + dy + 'px)';
        bd.style.opacity = String(Math.max(0, 1 - dy / 320));
      }, { passive: false });
      function end() {
        var was = drag, fast = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.5;
        armed = false; drag = false;
        if (!was) return;
        sh.style.transition = ''; bd.style.transition = '';
        if (dy > 90 || fast) { sh.style.transform = 'translateY(105%)'; bd.style.opacity = ''; closeSheets(); }
        else { sh.style.transform = ''; bd.style.opacity = ''; }   // springs back
        dy = 0;
      }
      sh.addEventListener('touchend', end);
      sh.addEventListener('touchcancel', end);
    });
  })();

  // No pinch zoom or long-press menu (iPhone sends these for a pinch / a hold).
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); }); });
  document.addEventListener('contextmenu', function (e) { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); });
  document.addEventListener('selectstart', function (e) { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); });

  function updateRemindNote() {
    var n = $('remindNote');
    if (!state.settings.remind) { n.textContent = ''; return; }
    var p = 'Notification' in window ? Notification.permission : 'unsupported';
    n.textContent = p === 'granted'
      ? 'Reminders appear while Water Joy is open or running in the background of this device. They cannot fire after the app is fully closed.'
      : 'Notifications are not allowed, so reminders will show as an in-app message while Water Joy is open.';
  }

  $('setUnit').addEventListener('change', function () {
    if (this.value === state.settings.unit) return;
    // Keep your own bottle sizes: convert them to the new unit (the defaults switch to their neat values).
    var oldMl = state.settings.presets.map(toMl);
    var wasDefault = oldMl.every(function (v, i) { return Math.abs(v - PRESETS.ml[i]) < 1; }) ||
      state.settings.presets.every(function (v, i) { return v === PRESETS[state.settings.unit][i]; });
    state.settings.unit = this.value;
    state.settings.presets = wasDefault ? PRESETS[this.value].slice()
      : oldMl.map(function (ml) { return this.value === 'oz' ? Math.round(toDisp(ml) * 10) / 10 : Math.round(ml); }, this);
    lastOther = null; save();
    renderPresetEdit();
    $('setGoalUnit').textContent = '(' + this.value + ')';
    $('setGoal').value = num(toDisp(state.settings.goal), 1).replace(/,/g, '');
    render();
  });
  $('setGoal').addEventListener('change', function () {
    var ml = toMl(parseFloat(this.value));
    if (isFinite(ml) && ml >= 100 && ml <= 20000) { state.settings.goal = Math.round(ml); save(); render(); }
    else { toast('Pick a goal between 100 and 20,000 ml'); this.value = num(toDisp(state.settings.goal), 1).replace(/,/g, ''); }
  });
  ['setWake', 'setSleep'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      var w = $('setWake').value, s = $('setSleep').value;
      if (!w || !s || minutes(s) === minutes(w)) { toast('Bed time and wake up can\'t be the same'); $('setWake').value = state.settings.wake; $('setSleep').value = state.settings.sleep; return; }
      state.settings.wake = w; state.settings.sleep = s; save(); render();
    });
  });
  $('setRemind').addEventListener('change', function () {
    state.settings.remind = this.checked; save();
    $('intervalField').hidden = !this.checked;
    if (this.checked && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then(updateRemindNote, updateRemindNote);
    }
    updateRemindNote();
  });
  $('setSound').addEventListener('change', function () { state.settings.sound = this.checked; save(); if (this.checked) { sfxSplash(); } });
  $('setInterval').addEventListener('change', function () { state.settings.interval = +this.value; save(); });

  $('exportBtn').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'water-joy-backup-' + todayKey() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  $('importBtn').addEventListener('click', function () { $('importFile').click(); });
  $('importFile').addEventListener('change', function () {
    var f = this.files && this.files[0]; this.value = '';
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var parsed = JSON.parse(r.result);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !(parsed.settings || parsed.days)) throw new Error('not a backup');
        var incoming = sanitize(parsed);
        var n = Object.keys(incoming.days).length;
        if (!confirm('Replace your current data with this backup (' + n + ' days)?')) return;
        state = incoming; save(); render(); closeSheet(); toast('Backup restored');
      } catch (e) { toast('That file is not a Water Joy backup'); }
    };
    r.readAsText(f);
  });
  $('resetBtn').addEventListener('click', function () {
    if (!confirm('Erase all your water data from this device? This cannot be undone.')) return;
    state = { settings: freshSettings(), days: {} }; lastOther = null;
    try { localStorage.removeItem(BADGE_KEY); } catch (e) {}
    save(); render(); closeSheet(); toast('All data erased');
  });

  /* ---------- wiring ---------- */
  $('undoBtn').addEventListener('click', undoLast);
  document.querySelectorAll('.seg button').forEach(function (b) {
    b.addEventListener('click', function () { range = +b.dataset.range; renderChart(); });
  });
  $('tableBtn').addEventListener('click', function () { showTable = !showTable; renderChart(); });

  /* ---------- reminders (while the app is open) ---------- */
  var lastReminder = Date.now();
  function checkReminder() {
    var s = state.settings;
    if (!s.remind) return;
    var now = new Date(), m = now.getHours() * 60 + now.getMinutes();
    var wm = minutes(s.wake), sm = minutes(s.sleep);
    var awake = sm > wm ? (m >= wm && m < sm) : (m >= wm || m < sm);
    if (!awake) return;
    var k = todayKey();
    if (dayTotal(k) >= s.goal) return;
    var list = dayList(k);
    var lastDrink = list.length ? Math.max.apply(null, list.map(function (e) { return e.t; })) : 0;
    var wakeDay = logicalNow();
    var wakeTs = new Date(wakeDay.getFullYear(), wakeDay.getMonth(), wakeDay.getDate(), 0, wm).getTime();
    var since = Math.max(lastDrink, wakeTs, lastReminder);
    if (Date.now() - since < s.interval * 60000) return;
    lastReminder = Date.now();
    var msg = 'Time for some water. ' + fmtU(Math.max(0, s.goal - dayTotal(k))) + ' to go today.';
    toast(msg);
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('Water Joy', { body: msg, icon: 'icons/icon-192.png', tag: 'water-reminder' }); } catch (e) {}
    }
  }
  setInterval(checkReminder, 60000);

  /* ---------- render all ---------- */
  var shownDay = todayKey();
  function render() {
    shownDay = todayKey();
    renderHero(); renderPresets(); renderLog(); renderStats(); renderChart(); renderCal(); renderBadges();
    if (openId === 'daySheet') fillDay();
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { render(); checkReminder(); }
  });
  setInterval(function () { if (todayKey() !== shownDay) render(); else renderHero(); }, 60000);

  /* ---------- install hint (iPhone Safari) ---------- */
  (function () {
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    var standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    var dismissed = false;
    try { dismissed = localStorage.getItem('waterlog.hint') === '1'; } catch (e) {}
    if (ios && !standalone && !dismissed) $('installHint').hidden = false;
    $('hintClose').addEventListener('click', function () {
      $('installHint').hidden = true;
      try { localStorage.setItem('waterlog.hint', '1'); } catch (e) {}
    });
  })();

  /* ---------- service worker ---------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(function () {});
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (hadController) $('updateBar').hidden = false;
    });
    $('updateBtn').addEventListener('click', function () { location.reload(); });
  }

  applyThemeIcon();
  syncBadges(false);   // badges earned before this version count silently; only new ones pop up
  render();
})();
