// Vets page: the "Book a full PE under sedation" prompt two weeks ahead, and the shelter check requests ring (as on the staff page). Fictional data.
const { open } = require('./harness');
const t = require('./check')('vets-court-book');
(async () => {
  const L = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const now = new Date(), plus = n => L(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  const dog = (tag, o) => Object.assign({ tag, came_in: '2026-01-05', next_due: plus(30), next_pe: plus(200), force_pe: false, last_done: null, claimed_by: null, claimed_at: null, active: true }, o || {});
  const req = (title, done) => ({ title, location: 'Cat Room 1 / 3', shift: 'sick_injured', type: 'shelter', urgency: 'routine', done, created_at: new Date().toISOString(), completed_at: done ? new Date().toISOString() : null });
  const seed = { court_hold_dogs: [dog('BOOK1', { next_pe: plus(10) }), dog('FAR1', { next_pe: plus(40) }), dog('BOOKED1', { next_pe: plus(5), force_pe: true }), dog('LATE1', { next_pe: plus(-3) }), dog('GONE1', { next_pe: plus(2), active: false })],
    tasks: [req('R-1', true), req('R-2', false), req('R-3', false)] };
  const v = await open(seed, 'vets.html');
  try {
    const p = v.page, db = () => p.evaluate(() => window.__db.court_hold_dogs);
    await p.waitForSelector('#ch-book .ch-row');
    const names = await p.$$eval('#ch-book .ch-id', e => e.map(x => x.textContent).sort().join());
    t.ok(names === 'BOOK1,LATE1', 'prompts for dogs whose yearly PE is within 14 days or past (not far off, already booked, or removed): ' + names);
    t.ok(/in 10 days/.test(await p.locator('#ch-book .ch-row', { hasText: 'BOOK1' }).textContent()) && /was due/.test(await p.locator('#ch-book .ch-row', { hasText: 'LATE1' }).textContent()), 'it says how many days away, or that it was due');
    // a weekend date is refused, a weekday books it
    let answer = ''; const msgs = [];
    p.removeAllListeners('dialog');
    p.on('dialog', async d => { msgs.push(d.message()); if (d.type() === 'prompt') await d.accept(answer); else await d.accept(); });
    let wk = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 16); while (wk.getDay() === 0 || wk.getDay() === 6) wk = new Date(wk.getTime() + 86400000);
    let we = new Date(wk); while (we.getDay() !== 6) we = new Date(we.getTime() + 86400000);
    answer = L(we).split('-').reverse().join('/');
    await p.locator('#ch-book .ch-row', { hasText: 'BOOK1' }).locator('[data-ch-book]').click(); await p.waitForTimeout(400);
    t.ok(msgs.some(m => /Monday to Friday/.test(m)) && (await db()).find(r => r.tag === 'BOOK1').force_pe === false, 'a weekend date is refused');
    answer = L(wk).split('-').reverse().join('/');
    await p.locator('#ch-book .ch-row', { hasText: 'BOOK1' }).locator('[data-ch-book]').click(); await p.waitForTimeout(500);
    const b1 = (await db()).find(r => r.tag === 'BOOK1');
    t.ok(b1.next_due === L(wk) && b1.force_pe === true, 'Book sets the check to that date as a full PE: ' + b1.next_due);
    t.ok(await p.locator('#ch-book .ch-row', { hasText: 'BOOK1' }).count() === 0 && await p.locator('#ch-book .ch-row', { hasText: 'LATE1' }).count() === 1, 'a booked dog leaves the prompt');
    // the ring
    t.ok(/1 of 3/.test(await p.textContent('#request-fraction')) && /REQUESTS/.test(await p.textContent('#request-donut')), 'the request ring shows 1 of 3: ' + (await p.textContent('#request-fraction')));
    t.ok(await p.locator('.kpi-row > .card').count() >= 2, 'it sits with the other rings');
    t.ok(v.errors.length === 0, 'no page errors: ' + v.errors.join('; '));
  } finally { await v.browser.close(); }
  t.done();
})();
