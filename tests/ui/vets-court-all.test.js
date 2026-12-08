// Court hold card: a list of ALL dogs on the calendar, searchable, with the same buttons (so a dog that has left can be removed). Fictional dogs.
const { open } = require('./harness');
const t = require('./check')('vets-court-all');
(async () => {
  const L = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const now = new Date(), plus = n => L(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  const dog = (tag, due, o) => Object.assign({ tag, came_in: '2026-10-12', next_due: due, next_pe: '2027-10-12', force_pe: false, last_done: null, claimed_by: null, claimed_at: null, note: null, active: true }, o || {});
  const v = await open({ court_hold_dogs: [dog('ALPHA1', plus(0)), dog('BRAVO2', plus(20)), dog('CHARL3', plus(40)), dog('DELTA4', plus(10), { active: false })] }, 'vets.html');
  try {
    const p = v.page, db = () => p.evaluate(() => window.__db.court_hold_dogs);
    await p.waitForSelector('#court-hold .ch-row');
    t.ok(await p.textContent('#ch-all-count') === '3', 'the heading counts every dog on the calendar (not removed ones): ' + await p.textContent('#ch-all-count'));
    t.ok(await p.evaluate(() => !document.getElementById('ch-all-wrap').open), 'the list is closed to start with');
    await p.click('#ch-all-wrap summary');
    const tags = await p.$$eval('#ch-all-list .ch-id', e => e.map(x => x.textContent));
    t.ok(tags.join() === 'ALPHA1,BRAVO2,CHARL3', 'it lists dogs not due yet too, soonest first: ' + tags.join());
    await p.fill('#ch-all-q', 'brav');
    t.ok((await p.$$eval('#ch-all-list .ch-id', e => e.map(x => x.textContent))).join() === 'BRAVO2' && await p.evaluate(() => document.getElementById('ch-all-wrap').open), 'the search narrows it and the list stays open');
    await p.locator('#ch-all-list .ch-row', { hasText: 'BRAVO2' }).locator('[data-ch-rm]').click(); await p.waitForTimeout(500);
    t.ok((await db()).find(r => r.tag === 'BRAVO2').active === false, 'a dog that has left can be removed from here');
    await p.fill('#ch-all-q', '');
    t.ok((await p.$$eval('#ch-all-list .ch-id', e => e.map(x => x.textContent))).join() === 'ALPHA1,CHARL3' && await p.textContent('#ch-all-count') === '2', 'and it is gone from the list');
    t.ok(v.errors.length === 0, 'no page errors: ' + v.errors.join('; '));
  } finally { await v.browser.close(); }
  t.done();
})();
