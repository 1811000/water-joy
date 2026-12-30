// The app in a phone-size browser. Run with: node --test tests/app.test.js   (needs Playwright)
process.env.TZ = 'Africa/Cairo';
const test = require('node:test'), assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium, devices } = require('playwright');
const root = path.join(__dirname, '..'), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
let browser, server, url;
test.before(async () => {
  server = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'text/plain' }); r.end(d); }); });
  await new Promise((go) => server.listen(0, go)); url = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
test.after(async () => { await browser.close(); server.close(); });

const NOW = '2026-12-28T15:20:00+02:00';
const drink = (day, time, ml, k = 0) => ({ id: day + time, t: Date.parse(`${day}T${time}:00+02:00`), ml, k });
async function open({ saved, now = NOW, viewport, before, raw } = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 15'], ...(viewport ? { viewport } : {}), timezoneId: 'Africa/Cairo', serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage(); page.errors = []; page.setDefaultTimeout(4000);
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.clock.install({ time: new Date(now) });
  await page.addInitScript(([s, r]) => { if (!localStorage.length) { localStorage.setItem('waterlog.hint', '1'); if (s || r) localStorage.setItem('waterlog.v1', r || JSON.stringify(s)); } }, [saved, raw]);
  if (before) await before(page);
  await page.goto(url);
  page.saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('waterlog.v1')));
  page.close2 = async () => { assert.deepEqual(page.errors, []); await ctx.close(); };
  return page;
}
const text = (p, s) => p.locator(s).innerText();
// A finger, one step at a time.
const finger = (p, sel, from, to, ms = 30) => p.evaluate(async ([sel, a, b, ms]) => {
  const el = document.querySelector(sel), r = el.getBoundingClientRect(), n = 6;
  const fire = (type, x, y) => { const t = new Touch({ identifier: 1, target: el, clientX: r.left + x, clientY: r.top + y }); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] })); };
  fire('touchstart', ...a); for (let i = 1; i <= n; i++) fire('touchmove', a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); fire('touchend', ...b);
}, [sel, from, to, ms]);

test('one tap adds a drink, Undo takes it back', async () => {
  const p = await open();
  await p.click('#quick .add:nth-child(1)'); await p.click('#quick .add:nth-child(2)');
  assert.equal(await text(p, '#heroAmt'), '850'); assert.equal(await p.locator('#log .drink').count(), 2);
  await p.click('#toastAct'); assert.equal(await text(p, '#heroAmt'), '250');
  await p.reload(); assert.equal(await text(p, '#heroAmt'), '250'); assert.equal((await p.saved()).days['2026-12-28'][0].k, 3);
  await p.close2();
});
test('part of a bottle, an earlier time, then changing it', async () => {
  const p = await open();
  await p.click('.other'); await p.click('#cupSeg button:nth-child(3)'); await p.click('#parts button:nth-child(4)'); assert.equal(await text(p, '#drinkSave'), 'Add 375 ml');
  await p.click('[data-amt="1"]'); assert.equal(await p.inputValue('#drinkAmt'), '400');
  await p.click('#whenSeg button:nth-child(3)'); assert.equal(await p.inputValue('#drinkTime'), '14:20'); await p.click('#drinkSave');
  assert.match(await text(p, '#log'), /400 ml\s+Large bottle\s+2:20 pm/);
  await p.click('#log .drink-main'); await p.fill('#drinkAmt', '٣٣٣'); await p.fill('#drinkTime', '09:05'); await p.click('#drinkSave');
  assert.match(await text(p, '#log'), /333 ml[\s\S]*9:05 am/);
  await p.click('#log .drink-main'); await p.fill('#drinkTime', '18:00'); await p.click('#drinkSave'); assert.match(await text(p, '#toast'), /not come yet/);
  await p.fill('#drinkAmt', 'abc'); await p.click('#drinkSave'); assert.match(await text(p, '#toast'), /how much/);
  await p.fill('#drinkAmt', '9000'); await p.click('#drinkSave'); assert.match(await text(p, '#toast'), /more than/);
  await p.click('#drinkDelete'); assert.equal(await p.locator('#log .drink').count(), 0); await p.click('#toastAct'); assert.match(await text(p, '#log'), /333 ml/);
  await p.close2();
});
test('pouring with a finger', async () => {
  const p = await open(); await p.click('.other'); await p.click('#cupSeg button:nth-child(2)'); await p.clock.runFor(500);
  const r = await p.locator('#vessel svg').boundingBox();
  await p.mouse.move(r.x + r.width / 2, r.y + 20); await p.mouse.down(); await p.mouse.move(r.x + r.width / 2, r.y + r.height * .6, { steps: 4 });
  const ml = +await p.inputValue('#drinkAmt'); assert.ok(ml % 50 === 0 && ml > 200 && ml < 350, 'poured ' + ml); 
  await p.mouse.move(r.x, r.y - 50); assert.equal(await p.inputValue('#drinkAmt'), '600'); await p.mouse.move(r.x, r.y + 500); assert.equal(await p.inputValue('#drinkAmt'), '50'); await p.mouse.up();
  await p.close2();
});
test('swipe left deletes, a small slide does not; sheets drag closed', async () => {
  const p = await open({ saved: { settings: {}, days: { '2026-12-28': [drink('2026-12-28', '09:00', 600)] } } });
  await p.evaluate(() => { const f = Date.now; window.slow = () => { let n = f(); Date.now = () => (n += 100); }; window.normal = () => { Date.now = f; }; });
  await p.evaluate(() => window.slow()); await finger(p, '#log .drink', [250, 20], [215, 22]); await p.evaluate(() => window.normal()); await p.clock.runFor(600); assert.equal(await p.locator('#log .drink').count(), 1);
  await finger(p, '#log .drink', [250, 20], [60, 25]); await p.clock.runFor(600); assert.equal(await p.locator('#log .drink').count(), 0); assert.deepEqual((await p.saved()).days, {});
  await p.click('.other'); await p.clock.runFor(500); await finger(p, '#drinkSheet', [150, 20], [150, 260]); await p.clock.runFor(500); assert.equal(await p.locator('#drinkSheet').isHidden(), true); assert.equal(await p.locator('#backdrop').isHidden(), true);
  await p.close2();
});
test('reaching the goal: the party once, the streak, the badge', async () => {
  const p = await open({ saved: { settings: {}, days: { '2026-12-27': [drink('2026-12-27', '09:00', 2000)] } } });
  await p.click('#quick .add:nth-child(3)'); await p.click('#quick .add:nth-child(2)'); assert.match(await text(p, '#miniSheet'), /Goal reached!\s+You drank 2,100 ml today[\s\S]*2 days in a row/);
  await p.click('#miniBtns .primary'); await p.clock.runFor(500); assert.equal(await text(p, '#pace'), 'Goal reached 🎉'); assert.equal(await text(p, '#streakChip'), '🔥 2');
  await p.click('#quick .add:nth-child(1)'); assert.equal(await p.locator('#miniSheet').isHidden(), true);
  await p.close2();
});
test('an earlier day: open it from the calendar, add to it, come back to it', async () => {
  const p = await open(); await p.click('[data-tab=progress]'); await p.click('.day:text-is("20")'); assert.match(await text(p, '#dayTitle'), /20 December/);
  await p.click('#dayAdd'); await p.click('#drinkSave'); assert.equal((await p.saved()).days['2026-12-20'].length, 1);
  await p.clock.runFor(500); assert.match(await text(p, '#daySheet'), /250 ml of 2,000 ml/); assert.equal(await p.locator('.day:text-is("29")').isDisabled(), true);
  await p.click('#daySheet [data-close]'); await p.clock.runFor(500); assert.equal(await p.locator('.sheet.show').count(), 0);
  await p.click('#calPrev'); assert.equal(await text(p, '#calMonth'), 'November 2026');
  await p.click('.badge:nth-child(5)'); assert.match(await text(p, '#miniSheet'), /3-day streak[\s\S]*0 of 3/);
  await p.close2();
});
test('settings: goal, sizes, units, bed time', async () => {
  const p = await open({ saved: { settings: {}, days: { '2026-12-27': [drink('2026-12-27', '09:00', 2000)] } } }); await p.click('[data-tab=settings]');
  for (let i = 0; i < 5; i++) await p.click('[data-goal="1"]'); assert.equal((await p.saved()).settings.goal, 2500);
  await p.click('.size:nth-child(1)'); await p.fill('#miniBody input', '5'); await p.click('#miniBtns .primary'); assert.match(await text(p, '#toast'), /Pick a size/);
  await p.fill('#miniBody input', '300'); await p.click('#miniBtns .primary'); await p.clock.runFor(500); assert.match(await text(p, '#sizes'), /300 ml/);
  await p.click('#unitSeg [data-v=oz]'); assert.match(await text(p, '#sizes'), /10\.1 oz[\s\S]*20 oz[\s\S]*50 oz/); await p.click('#unitSeg [data-v=ml]'); assert.match(await text(p, '#sizes'), /299 ml|300 ml/); assert.match(await text(p, '#sizes'), /600 ml[\s\S]*1,500 ml/);
  await p.fill('#setSleep', '07:00'); assert.match(await text(p, '#toast'), /same/); assert.equal(await p.inputValue('#setSleep'), '23:00');
  await p.click('#palPick button:nth-child(4)'); assert.equal((await p.saved()).settings.pal, '🦊');
  await p.click('[data-tab=today]'); assert.equal(await text(p, '#streakChip'), '🔥 1');
  await p.close2();
});
test('backup and restore, and a wrong file', async () => {
  const p = await open(); await p.click('[data-tab=settings]');
  const up = (o) => p.setInputFiles('#importFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)) });
  for (const bad of ['nope', [], { hello: 1 }]) { await up(bad); await p.waitForFunction(() => /not a Water Joy/.test(document.querySelector('#toastMsg').textContent)); await p.evaluate(() => { document.querySelector('#toastMsg').textContent = ''; }); }
  await up({ settings: { goal: 1800 }, days: { '2026-12-28': [drink('2026-12-28', '09:00', 700)] }, badges: ['s7'] });
  await p.click('#miniBtns .primary'); await p.clock.runFor(500); await p.click('[data-tab=today]'); assert.match(await text(p, '#heroGoal'), /1,800/); assert.equal(await text(p, '#heroAmt'), '700');
  await p.click('[data-tab=settings]'); await p.click('#resetBtn'); await p.click('#miniBtns .danger'); assert.deepEqual((await p.saved()).days, {});
  await p.close2();
});
test('damaged data falls back to the safety copy', async () => {
  const p = await open({ saved: { settings: {}, days: { '2026-12-28': [drink('2026-12-28', '09:00', 700)] } } });
  await p.evaluate(() => localStorage.setItem('waterlog.v1', '{"settings":{"go')); await p.reload(); assert.equal(await text(p, '#heroAmt'), '700');
  assert.equal(await p.evaluate(() => localStorage.getItem('waterlog.damaged')), '{"settings":{"go'); await p.close2();
});
test('midnight starts a new day while the app is open', async () => {
  const p = await open({ now: '2026-12-28T23:59:00+02:00', saved: { settings: {}, days: { '2026-12-28': [drink('2026-12-28', '09:00', 700)] } } });
  assert.equal(await text(p, '#heroAmt'), '700'); await p.clock.runFor(120000); assert.equal(await text(p, '#heroAmt'), '0');
  await p.click('.other'); await p.click('#whenSeg button:nth-child(2)'); await p.click('#drinkSave'); assert.equal((await p.saved()).days['2026-12-28'].length, 2); assert.equal(await text(p, '#heroAmt'), '0');
  await p.close2();
});
test('closed-app reminders: the times follow the drinks, and stop when switched off', async () => {
  const calls = [];
  const p = await open({ saved: { settings: { interval: 60 }, days: {} }, before: async (page) => {
    await page.route('https://dailyjoy-push.asser1811.workers.dev/**', (r) => { calls.push([new URL(r.request().url()).pathname, r.request().postDataJSON()]); r.fulfill({ json: { ok: true } }); });
    await page.addInitScript(() => {
      const sub = { endpoint: 'https://web.push.apple.com/x', unsubscribe: async () => { window.sub = null; } }, reg = { update: async () => {}, getNotifications: async () => [], pushManager: { getSubscription: async () => window.sub || (localStorage.sub ? sub : null), subscribe: async () => { localStorage.sub = 1; return sub; } } };
      Object.defineProperty(navigator, 'standalone', { value: true }); window.PushManager = function () {}; window.Notification = { permission: 'default', requestPermission: async () => (window.Notification.permission = 'granted') };
      Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg), register: async () => reg, addEventListener() {}, controller: {} } });
    });
  } });
  await p.click('[data-tab=settings]'); await p.click('#setRemind'); await p.waitForFunction(() => /Reminders are on/.test(document.querySelector('#toastMsg').textContent));
  assert.equal(calls[0][0], '/sync'); const first = Date.parse(calls[0][1].reminders[0].at) - Date.parse(NOW); assert.ok(first >= 60 * 60000 && first < 61 * 60000);
  assert.ok(calls[0][1].reminders.every((r) => r.title === 'Water'));
  calls.length = 0; await p.clock.runFor(600000); await p.click('[data-tab=today]'); await p.click('#quick .add:nth-child(1)'); await p.click('#quick .add:nth-child(1)'); await p.clock.runFor(2000); await p.waitForTimeout(100);
  assert.equal(calls.length, 1); const gap = Date.parse(calls[0][1].reminders[0].at) - Date.parse(NOW); assert.ok(gap >= 70 * 60000 && gap < 71 * 60000, String(gap / 60000));
  await p.click('#quick .add:nth-child(3)'); await p.clock.runFor(2000); await p.waitForTimeout(100); assert.match(calls.at(-1)[1].reminders[0].at, /^2026-12-29/);
  await p.click('#miniBtns .primary'); await p.clock.runFor(500); await p.click('[data-tab=settings]'); await p.click('#setRemind'); await p.waitForTimeout(100); assert.equal(calls.at(-1)[0], '/unsubscribe');
  await p.close2();
});
test('nothing sticks out sideways, on small and big phones, with long numbers', async () => {
  const days = { '2026-12-28': [drink('2026-12-28', '09:00', 9999.9, 1), drink('2026-12-28', '14:00', 9999.9, 2)] };
  for (const [width, height] of [[320, 568], [375, 667], [393, 852], [440, 956]]) for (const unit of ['ml', 'oz']) {
    const p = await open({ viewport: { width, height }, saved: { settings: { unit, goal: 20000, presets: unit === 'oz' ? [20.5, 169] : [1850, 5000] }, days } });
    const check = async (where) => {
      const bad = await p.evaluate(() => [...document.querySelectorAll('body *:not(svg *)')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.water') && (r.right > innerWidth + 1 || r.left < -1 || (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline' && !e.matches('input, select, .col, .col span, .hero, .plot'))); }).map((e) => e.tagName + '#' + e.id + '.' + e.className));
      assert.deepEqual(bad, [], `${where} ${width} ${unit}`);
    };
    await check('today'); await p.click('.other'); await p.clock.runFor(500); await check('add'); 
    assert.ok(await p.evaluate(() => { const r = document.querySelector('#drinkSave').getBoundingClientRect(); return r.bottom <= innerHeight; }) || height < 600, 'Add button in view at ' + height);
    await p.click('#drinkSheet [data-close]'); await p.clock.runFor(500); await p.click('[data-tab=progress]'); await check('progress'); await p.click('#rangeSeg [data-v="30"]'); await check('month'); await p.click('[data-tab=settings]'); await check('settings'); await p.close2();
  }
});
test('on the Home Screen the page is as tall as the screen, so iPhone leaves no black bar, and it still never scrolls', async () => {
  const p = await open({ viewport: { width: 393, height: 852 }, before: async (page) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await page.route('**/styles.css', async (r) => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace('env(safe-area-inset-top, 0px)', '59px').replace('env(safe-area-inset-bottom, 0px)', '34px') }); });
  } });
  for (const tab of ['today', 'progress', 'settings']) {
    await p.click(`[data-tab=${tab}]`);
    const r = await p.evaluate(() => { scrollTo(0, 500); const h = document.documentElement; return [h.getBoundingClientRect().height, h.scrollHeight, h.scrollWidth, scrollY, document.querySelector('.tabs').getBoundingClientRect().bottom]; });
    assert.deepEqual(r, [852, 852, 393, 0, 852], tab);
  }
  await p.close2();
});
test('a new version loads by itself on opening, but never over an open sheet or an Undo', async () => {
  let v = 1; const extra = { '/sw.js': () => `\n// ${v}`, '/app.js': () => `\nwindow.v = ${v};` };
  const s = http.createServer((q, r) => { const u = q.url.split('?')[0], f = path.join(root, u.replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'text/plain' }); r.end(e ? '' : extra[u] ? (u === '/sw.js' ? String(d).replace(/water-v\d+/, 'water-v' + (900 + v)) : d + extra[u]()) : d); }); });
  await new Promise((go) => s.listen(0, go));
  const ctx = await browser.newContext({ ...devices['iPhone 15'] }), p = await ctx.newPage(); let loads = 0; p.on('load', () => loads++);
  const at = (n) => p.waitForFunction((n) => window.v === n, n, { timeout: 8000 });
  await p.goto(`http://localhost:${s.address().port}/`); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.waitForTimeout(700); assert.equal(loads, 1, 'the first visit does not reload');
  v = 2; await p.reload(); await at(2); await p.waitForTimeout(1200); assert.equal(loads, 3, 'one reload, no loop');
  // While the app is open: a drink with its Undo, then an open sheet, hold the update back.
  await p.click('#quick .add:nth-child(1)'); await p.click('.other'); v = 3; await p.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update()));
  await p.waitForFunction(() => caches.has('water-v903')); await p.waitForTimeout(2500); assert.equal(await p.evaluate(() => window.v), 2);
  await p.click('#drinkSheet [data-close]'); await at(3); assert.equal(await p.locator('#log .drink').count(), 1);
  // On Settings it comes back to Settings.
  await p.click('[data-tab=settings]'); v = 4; await p.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update())); await at(4); assert.equal(await p.locator('#page-settings').isVisible(), true);
  await ctx.close(); s.close();
});
