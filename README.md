# Water Joy

A joyful water tracker for the phone: https://1811000.github.io/water-joy/
The sibling of [Daily Joy](https://github.com/1811000/Daily-Joy) and [Basket Joy](https://github.com/1811000/munchie). Plain HTML, CSS and JavaScript, no build step.

| File | What it holds |
| --- | --- |
| `index.html`, `styles.css` | The three pages (Today, Progress, Settings), the sheets and the looks |
| `core.js` | Days, goals, streaks, badges and reminder times. Never touches the screen |
| `pal.js` | The swimmer: Daily Joy's animals in a swim ring |
| `app.js` | Everything on the screen, saving, backup and reminders |
| `sw.js` | Opens the app from the phone's own copy and shows reminders while it is closed |

## Releasing
Pushing to `main` updates the installed app. **Raise `VERSION` in `sw.js` with every change**, or phones keep the old files. The app fetches the new version when it is opened and reloads by itself once nothing is going on.

## Saved data (on the phone only, never rename these)
- `waterlog.v1`: `{ settings, days: { "YYYY-MM-DD": [{ id, t, ml, k }] } }`. `k` is 0 small bottle, 1 large bottle, 2 another amount, 3 glass. `settings.goalLog` remembers which goal applied from which day.
- `waterlog.badges`, `waterlog.theme`, `waterlog.accent`, `waterlog.hint`, `waterlog.push`, `waterlog.remindAt`
- `waterlog.backup`: a daily safety copy, used when `waterlog.v1` can't be read (the damaged text goes to `waterlog.damaged`)

## Reminders
They use Daily Joy's Cloudflare Worker (`/sync`, `/due`, `/unsubscribe`). The phone sends only its push address and the next reminder times.

## Tests
`node --test tests/core.test.js` and, with Playwright installed, `node --test tests/app.test.js`.
