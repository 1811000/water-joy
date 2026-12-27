/* Water Joy, the thinking part: days, amounts, goals, streaks, badges and reminder times.
   Nothing here touches the screen, so tests/core.test.js can run it in Node. */
var Water = (function () {
  'use strict';

  var OZ = 29.5735;
  // Bottle sizes are kept in the unit on screen, as [small, large]; the glass is kept next to them.
  var PRESETS = { ml: [600, 1500], oz: [20, 50] }, GLASS = { ml: 250, oz: 8 };
  var MIN_SIZE = 10, MAX_ML = 5000, MIN_GOAL = 100, MAX_GOAL = 20000;
  var INTERVALS = [15, 30, 45, 60, 90, 120];
  var PALS = ['🐱', '🐶', '🐰', '🦊', '🐼', '🐥', '🦄', '🐢'];
  var FIRST_DAY = '0000-00-00';

  function freshSettings() {
    return { unit: 'ml', goal: 2000, wake: '07:00', sleep: '23:00', remind: false, interval: 90, sound: true,
      presets: PRESETS.ml.slice(), glass: GLASS.ml, pal: PALS[0], goalLog: [] };
  }
  function fresh() { return { settings: freshSettings(), days: {} }; }

  /* ---------- dates ---------- */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseKey(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function minutes(hhmm) { var p = hhmm.split(':'); return +p[0] * 60 + +p[1]; }
  function okTime(s) { return typeof s === 'string' && /^\d{2}:\d{2}$/.test(s) && +s.slice(0, 2) < 24 && +s.slice(3) < 60; }
  function hhmm(ts) { var d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  // A bed time before the wake time means going to bed after midnight. Until then it is still the day you woke up in.
  function overnight(s) { return minutes(s.sleep) < minutes(s.wake); }
  function dayOf(s, ts) {
    var d = new Date(ts);
    return overnight(s) && d.getHours() * 60 + d.getMinutes() < minutes(s.sleep) ? addDays(d, -1) : addDays(d, 0);
  }
  function dayKeyOf(s, ts) { return keyOf(dayOf(s, ts)); }
  // The moment a clock time means on a given day.
  function momentOn(s, k, tm) {
    var d = addDays(parseKey(k), overnight(s) && minutes(tm) < minutes(s.sleep) ? 1 : 0);
    d.setHours(+tm.slice(0, 2), +tm.slice(3), 0, 0);
    return d.getTime();
  }
  // When a day starts (wake) and ends (bed).
  function dayStart(s, k) { var d = parseKey(k); d.setHours(0, minutes(s.wake), 0, 0); return d.getTime(); }
  function dayEnd(s, k) { var d = addDays(parseKey(k), overnight(s) ? 1 : 0); d.setHours(0, minutes(s.sleep), 0, 0); return d.getTime(); }

  /* ---------- reading saved data or a backup: anything in, a clean state out ---------- */
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function okGoal(v) { return isNum(v) && v >= MIN_GOAL && v <= MAX_GOAL; }
  function sanitize(raw, now) {
    var out = fresh(), o = out.settings, st = raw && raw.settings || {};
    if (st.unit === 'oz') o.unit = 'oz';
    if (okGoal(st.goal)) o.goal = Math.round(st.goal);
    if (okTime(st.wake)) o.wake = st.wake;
    if (okTime(st.sleep)) o.sleep = st.sleep;
    if (o.wake === o.sleep) { o.wake = '07:00'; o.sleep = '23:00'; }
    o.remind = st.remind === true;
    o.sound = st.sound !== false;
    if (INTERVALS.indexOf(+st.interval) >= 0) o.interval = +st.interval;
    if (PALS.indexOf(st.pal) >= 0) o.pal = st.pal;
    var per = o.unit === 'oz' ? OZ : 1;
    function okSize(p) { return isNum(p) && p * per >= MIN_SIZE && p * per <= MAX_ML; }
    o.presets = Array.isArray(st.presets) && st.presets.length === 2 && st.presets.every(okSize) ? st.presets.slice() : PRESETS[o.unit].slice();
    o.glass = okSize(st.glass) ? st.glass : GLASS[o.unit];
    if (Array.isArray(st.goalLog)) {
      o.goalLog = st.goalLog.filter(function (g) { return g && /^\d{4}-\d{2}-\d{2}$/.test(g.from) && okGoal(g.goal); })
        .map(function (g) { return { from: g.from, goal: Math.round(g.goal) }; })
        .sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
    }
    var days = raw && raw.days || {}, seen = {};
    var lastKey = keyOf(addDays(new Date(now || Date.now()), 2));   // two days of slack covers travelling across time zones
    Object.keys(days).forEach(function (k) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !Array.isArray(days[k])) return;
      var start = parseKey(k);
      if (keyOf(start) !== k || k > lastKey) return;                // not a real date, or in the future
      var from = addDays(start, -1).getTime(), to = addDays(start, 3).getTime(), list = [];
      days[k].forEach(function (e) {
        if (!e || !isNum(e.ml) || e.ml < 1 || e.ml > 10000 || !isNum(e.t) || e.t < from || e.t >= to) return;
        var id = typeof e.id === 'string' || isNum(e.id) ? String(e.id).slice(0, 40) : '';
        while (!id || seen[id]) id = newId(e.t);
        seen[id] = true;
        // k: 0 small bottle, 1 large bottle, 2 another amount, 3 glass
        list.push({ id: id, t: e.t, ml: Math.round(e.ml * 10) / 10, k: [0, 1, 2, 3].indexOf(e.k) >= 0 ? e.k : undefined });
      });
      if (list.length) out.days[k] = list;
    });
    return out;
  }
  function newId(t) { return t + '-' + Math.random().toString(36).slice(2, 6); }

  /* ---------- totals, goals and streaks ---------- */
  function list(state, k) { return state.days[k] || []; }
  function total(state, k) { return Math.round(list(state, k).reduce(function (a, e) { return a + e.ml; }, 0) * 10) / 10; }
  // Every day keeps the goal it had, so a new goal never rewrites old days or breaks a streak.
  function goalFor(s, k) {
    var g = s.goal;
    for (var i = s.goalLog.length - 1; i >= 0; i--) if (s.goalLog[i].from <= k) { g = s.goalLog[i].goal; break; }
    return g;
  }
  function setGoal(s, ml, today) {
    if (!s.goalLog.length) s.goalLog.push({ from: FIRST_DAY, goal: s.goal });
    s.goalLog = s.goalLog.filter(function (g) { return g.from < today; });
    s.goalLog.push({ from: today, goal: ml });
    s.goal = ml;
  }
  function hit(state, k) { return total(state, k) >= goalFor(state.settings, k); }
  // Days in a row at goal. Today counts once it is reached, and never breaks the streak before it ends.
  function streak(state, now) {
    var d = dayOf(state.settings, now), n = hit(state, keyOf(d)) ? 1 : 0;
    for (d = addDays(d, -1); hit(state, keyOf(d)); d = addDays(d, -1)) n++;
    return n;
  }
  function stats(state, now) {
    var keys = Object.keys(state.days).sort(), today = dayOf(state.settings, now), tk = keyOf(today);
    var r = { streak: streak(state, now), bestStreak: 0, best: 0, bestKey: null, avg: null, goalDays: 0, entries: 0, litres: 0, early: false, big: false };
    var run = 0, prev = null;
    keys.forEach(function (k) {
      var t = total(state, k), ok = hit(state, k);
      r.entries += list(state, k).length; r.litres += t / 1000;
      if (t > r.best) { r.best = t; r.bestKey = k; }
      if (ok) { r.goalDays++; run = prev && keyOf(addDays(parseKey(prev), 1)) === k ? run + 1 : 1; prev = k; }
      r.bestStreak = Math.max(r.bestStreak, ok ? run : 0);
      if (t >= goalFor(state.settings, k) * 1.5) r.big = true;
      if (list(state, k).some(function (e) { var h = new Date(e.t).getHours(); return h >= 4 && h < 9; })) r.early = true;
    });
    // The average of the last 7 finished days, counting only from the first day ever logged.
    var sum = 0, n = 0;
    for (var i = 1; i <= 7; i++) { var k = keyOf(addDays(today, -i)); if (keys.length && k >= keys[0] && k < tk) { sum += total(state, k); n++; } }
    if (n) r.avg = sum / n;
    return r;
  }
  // How far the day is, from 0 (just woke up) to 1 (bed time).
  function dayFraction(s, now) {
    var k = dayKeyOf(s, now), a = dayStart(s, k), b = dayEnd(s, k);
    return Math.max(0, Math.min(1, (now - a) / (b - a)));
  }

  /* ---------- badges ---------- */
  var BADGES = [
    { id: 'first', em: '💧', name: 'First sip', how: 'Log your first drink', of: 1, at: function (c) { return c.entries; } },
    { id: 'early', em: '🌅', name: 'Early bird', how: 'Drink something before 9 in the morning', of: 1, at: function (c) { return +c.early; } },
    { id: 'goal', em: '🎯', name: 'Goal getter', how: 'Reach your goal once', of: 1, at: function (c) { return c.goalDays; } },
    { id: 'big', em: '🏆', name: 'Overachiever', how: 'Drink one and a half times your goal in a day', of: 1, at: function (c) { return +c.big; } },
    { id: 's3', em: '🔥', name: '3-day streak', how: 'Reach your goal 3 days in a row', of: 3, at: function (c) { return c.bestStreak; } },
    { id: 's7', em: '🚀', name: 'Week warrior', how: 'Reach your goal 7 days in a row', of: 7, at: function (c) { return c.bestStreak; } },
    { id: 'g10', em: '🌊', name: '10 goal days', how: 'Reach your goal on 10 days', of: 10, at: function (c) { return c.goalDays; } },
    { id: 'e50', em: '🥤', name: '50 drinks', how: 'Log 50 drinks', of: 50, at: function (c) { return c.entries; } },
    { id: 's14', em: '⚡', name: 'Two weeks', how: 'Reach your goal 14 days in a row', of: 14, at: function (c) { return c.bestStreak; } },
    { id: 's30', em: '👑', name: 'Water royalty', how: 'Reach your goal 30 days in a row', of: 30, at: function (c) { return c.bestStreak; } },
    { id: 'l100', em: '🐳', name: '100 litres', how: 'Drink 100 litres in all', of: 100, at: function (c) { return Math.floor(c.litres); } },
    { id: 'g100', em: '💎', name: '100 goal days', how: 'Reach your goal on 100 days', of: 100, at: function (c) { return c.goalDays; } }
  ];
  function earned(state, now) { var c = stats(state, now); return BADGES.filter(function (b) { return b.at(c) >= b.of; }).map(function (b) { return b.id; }); }

  /* ---------- reminders ---------- */
  // The next times to nudge: every `interval` minutes without a drink, from wake up to bed time, never after the goal is reached.
  // since: when the person last drank or turned the reminders on.
  function reminderTimes(state, now, since, max) {
    var s = state.settings, out = [], gap = s.interval * 60000, today = dayOf(s, now);
    for (var i = 0; i < 7 && out.length < max; i++) {
      var k = keyOf(addDays(today, i));
      if (hit(state, k)) continue;
      var last = list(state, k).reduce(function (a, e) { return Math.max(a, e.t); }, 0);
      var end = dayEnd(s, k), t = Math.max(dayStart(s, k), last, i ? 0 : since || 0) + gap;
      if (t <= now) t += Math.ceil((now - t + 1) / gap) * gap;
      for (; t < end && out.length < max; t += gap) out.push(t);
    }
    return out;
  }

  return { OZ: OZ, PRESETS: PRESETS, GLASS: GLASS, MIN_SIZE: MIN_SIZE, MAX_ML: MAX_ML, MIN_GOAL: MIN_GOAL, MAX_GOAL: MAX_GOAL,
    INTERVALS: INTERVALS, PALS: PALS, BADGES: BADGES, fresh: fresh, sanitize: sanitize, newId: newId, pad: pad, keyOf: keyOf, parseKey: parseKey,
    addDays: addDays, minutes: minutes, okTime: okTime, hhmm: hhmm, overnight: overnight, dayOf: dayOf, dayKeyOf: dayKeyOf, momentOn: momentOn,
    list: list, total: total, goalFor: goalFor, setGoal: setGoal, hit: hit, streak: streak, stats: stats, dayFraction: dayFraction,
    earned: earned, reminderTimes: reminderTimes };
})();
if (typeof module !== 'undefined') module.exports = Water;
