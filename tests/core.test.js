// Run with: node --test tests/core.test.js
process.env.TZ = 'Africa/Cairo';
const test = require('node:test'), assert = require('node:assert/strict'), W = require('../core.js');
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const now = at(2026, 12, 28, 15);
function make(days, settings) {   // { '2026-12-28': [[9, 600]] }
  const raw = { settings: { goal: 2000, ...settings }, days: {} };
  for (const k in days) raw.days[k] = days[k].map(([h, ml], i) => { const d = W.parseKey(k); d.setHours(h); return { id: k + i, t: +d, ml, k: 0 }; });
  return W.sanitize(raw, now);
}

test('data saved by the old version is read unchanged', () => {
  const s = W.sanitize({ settings: { unit: 'ml', goal: 2500, wake: '11:30', sleep: '03:00', remind: true, interval: 60, sound: false, presets: [500, 1000] },
    days: { '2026-12-27': [{ id: 'a', t: at(2026, 12, 27), ml: 500, k: 0 }, { id: 'b', t: at(2026, 12, 28, 1), ml: 1000, k: 1 }, { id: 'c', t: at(2026, 12, 27, 14), ml: 333 }] } }, now);
  assert.equal(s.settings.goal, 2500); assert.deepEqual(s.settings.presets, [500, 1000]); assert.equal(s.settings.sound, false); assert.equal(s.settings.interval, 60);
  assert.equal(s.settings.glass, 250); assert.equal(s.days['2026-12-27'].length, 3); assert.equal(W.total(s, '2026-12-27'), 1833);
});
test('damaged data never crashes and never gets in', () => {
  for (const x of [null, 1, 'x', [], {}, { days: [] }, { settings: null, days: { '2026-02-31': [{ t: 1, ml: 5 }], x: 3 } }, { settings: { goal: 'a', presets: [1], goalLog: [null, 3, { from: 'x' }], pal: 4 }, days: { '2026-12-27': [null, { ml: 'a' }, { ml: 5, t: Infinity }] } }]) {
    const s = W.sanitize(x, now); assert.deepEqual(s.days, {}); assert.equal(s.settings.goal, 2000); assert.deepEqual(s.settings.goalLog, []);
  }
});
test('a new goal leaves the days before it alone', () => {
  const s = make({ '2026-12-25': [[9, 2000]], '2026-12-26': [[9, 2000]], '2026-12-27': [[9, 2100]], '2026-12-28': [[9, 600]] });
  assert.equal(W.streak(s, now), 3);
  W.setGoal(s.settings, 3000, '2026-12-28'); assert.equal(W.streak(s, now), 3); assert.equal(W.goalFor(s.settings, '2026-12-28'), 3000); assert.equal(W.goalFor(s.settings, '2026-12-20'), 2000);
  W.setGoal(s.settings, 500, '2026-12-28'); assert.equal(W.streak(s, now), 4); assert.equal(s.settings.goalLog.length, 2);
  assert.equal(W.goalFor(W.sanitize(JSON.parse(JSON.stringify(s)), now).settings, '2026-12-27'), 2000);
});
test('streaks, average and best day', () => {
  const c = W.stats(make({ '2026-12-20': [[9, 2000]], '2026-12-21': [[9, 2000]], '2026-12-22': [[9, 3100]], '2026-12-27': [[2, 1000]], '2026-12-28': [[8, 100]] }), now);
  assert.equal(c.streak, 0); assert.equal(c.bestStreak, 3); assert.equal(c.best, 3100); assert.equal(c.bestKey, '2026-12-22'); assert.equal(c.big, true);
  assert.equal(c.early, true); assert.equal(Math.round(c.avg), Math.round((2000 + 3100 + 1000) / 7));
  assert.equal(W.stats(make({ '2026-12-28': [[2, 100]] }), now).avg, null); assert.equal(W.stats(make({ '2026-12-28': [[2, 100]] }), now).early, false);
});
test('a bed time after midnight keeps the day going', () => {
  const s = { wake: '11:30', sleep: '03:00' };
  assert.equal(W.dayKeyOf(s, at(2026, 12, 28, 2, 59)), '2026-12-27'); assert.equal(W.dayKeyOf(s, at(2026, 12, 28, 3)), '2026-12-28');
  assert.equal(W.momentOn(s, '2026-12-27', '01:00'), at(2026, 12, 28, 1)); assert.equal(W.momentOn(s, '2026-12-27', '09:00'), at(2026, 12, 27, 9));
  for (const h of [0, 2, 4, 9, 13, 23]) { const t = at(2026, 12, 28, h); assert.equal(W.momentOn(s, W.dayKeyOf(s, t), W.hhmm(t)), t); }
  assert.equal(W.dayFraction(s, at(2026, 12, 28, 3) - 1).toFixed(2), '1.00');
});
test('reminders: a pause after each drink, only while awake, not once the goal is reached', () => {
  const s = make({ '2026-12-28': [[14, 600]] }, { interval: 60 }), t = W.reminderTimes(s, now, 0, 100);
  assert.equal(t[0], at(2026, 12, 28, 16)); assert.equal(t.length, 97); assert.equal(W.reminderTimes(s, now, 0, 20).length, 20); assert.ok(t.every((x, i) => x > now && (!i || x > t[i - 1])));
  t.forEach((x) => { const h = new Date(x).getHours(); assert.ok(h >= 8 && h < 23); });
  assert.equal(W.reminderTimes(make({ '2026-12-28': [[14, 2000]] }, { interval: 60 }), now, 0, 1)[0], at(2026, 12, 29, 8));
  assert.equal(W.reminderTimes(make({}, { interval: 60 }), now, now, 1)[0], at(2026, 12, 28, 16));
});
