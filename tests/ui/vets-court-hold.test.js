// Vets page: the court hold checks card (due today / overdue row, collapsible calendar, pick up, move, remove, open in Processing). Fictional dogs.
const { open } = require('./harness');
const t = require('./check')('vets-court-hold');
const CH = require('../../lib/court-hold.js');
(async () => {
  const L = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const now = new Date(), today = L(now), yest = L(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  let later = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 9); while (later.getDay() === 0 || later.getDay() === 6) later = new Date(later.getTime() + 86400000);
  const dog = (tag, due, o) => Object.assign({ tag, came_in: '2026-10-12', next_due: due, next_pe: '2027-10-12', force_pe: false, last_done: null, claimed_by: null, claimed_at: null, active: true }, o || {});
  const seed = { court_hold_dogs: [dog('FICT1', yest), dog('FICT2', today), dog('FICT3', today, { claimed_by: 'ZZ' }), dog('FICT4', today, { force_pe: true, next_pe: null }), dog('FICT5', L(later)),
    dog('FICT6', L(later), { last_done: yest }), dog('GONE1', today, { active: false })] };
  const v = await open(seed, 'vets.html');
  try {
    const p = v.page, db = () => p.evaluate(() => window.__db.court_hold_dogs);
    await p.waitForSelector('#court-hold .ch-row');
    t.ok(await p.isVisible('#court-hold') && /4 due or overdue/.test(await p.textContent('#ch-count')), 'the card shows, counting today and overdue (not later, not removed): ' + await p.textContent('#ch-count'));
    t.ok(await p.locator('#ch-list .ch-row').count() === 4, 'one row per dog due or overdue');
    t.ok(/overdue/.test(await p.locator('#ch-list .ch-row', { hasText: 'FICT1' }).textContent()) && /full PE under sedation/.test(await p.locator('#ch-list .ch-row', { hasText: 'FICT4' }).textContent()), 'overdue and full PE under sedation are marked');
    t.ok(await p.evaluate(() => !document.getElementById('ch-cal-wrap').open), 'the calendar is closed to start with');
    const kpiBefore = await p.evaluate(() => document.querySelector('.kpi-row').compareDocumentPosition(document.getElementById('court-hold')) & Node.DOCUMENT_POSITION_FOLLOWING);
    t.ok(kpiBefore, 'the card sits under the rings');
    await p.click('#ch-cal-wrap summary');
    t.ok(await p.locator('.ch-dow').count() === 5 && await p.locator('.ch-day').count() >= 20, 'the calendar is Monday to Friday only');
    t.ok(/Nothing done yet|FICT6/.test(await p.textContent('#ch-done')) && /FICT6/.test(await p.textContent('#ch-done')), 'recently done lists a dog with its next check');

    // pick up needs initials
    await p.evaluate(() => { document.getElementById('vet-initials').value = 'JX'; document.getElementById('vet-initials').dispatchEvent(new Event('input')); });
    await p.locator('#ch-list .ch-row', { hasText: 'FICT2' }).locator('[data-ch-pu]').click();
    await p.waitForTimeout(400);
    let rows = await db();
    t.ok(rows.find(r => r.tag === 'FICT2').claimed_by === 'JX', 'Pick up claims the dog for the vet');
    t.ok(/picked up by JX/.test(await p.locator('#ch-list .ch-row', { hasText: 'FICT2' }).textContent()) && /picked up by ZZ/.test(await p.locator('#ch-list .ch-row', { hasText: 'FICT3' }).textContent()), 'and it shows who has it');
    t.ok(await p.locator('#ch-list .ch-row', { hasText: 'FICT3' }).locator('input[type=checkbox]').isDisabled(), "another vet's dog cannot be ticked");

    // open in processing
    await p.evaluate(() => { window.__opened = []; window.open = u => { window.__opened.push(u); return null; }; });
    await p.locator('#ch-list .ch-row', { hasText: 'FICT2' }).locator('input[type=checkbox]').click();
    await p.locator('#ch-list .ch-row', { hasText: 'FICT4' }).locator('input[type=checkbox]').click();
    await p.click('#ch-open'); await p.waitForTimeout(400);
    const url = (await p.evaluate(() => window.__opened))[0] || '';
    const items = url ? JSON.parse(new URLSearchParams(url.split(/[?#]/)[1]).get('items')) : [];
    t.ok(/\/processing\.html/.test(url) && items.map(i => i.id + ':' + i.kind + ':' + i.court).sort().join() === 'FICT2:visual:true,FICT4:pe:true', 'Open in Processing carries the tags and kinds: ' + JSON.stringify(items));
    rows = await db();
    t.ok(rows.find(r => r.tag === 'FICT4').claimed_by === 'JX', 'the opened dogs are marked picked up by the vet');

    // move date: weekday only
    let dialogs = []; p.removeAllListeners('dialog');
    p.on('dialog', async d => { dialogs.push(d.message()); if (d.type() === 'prompt') await d.accept(d.message().includes('Move') ? p.__answer : ''); else await d.accept(); });
    p.__answer = L(later).split('-').reverse().join('/');
    await p.locator('#ch-list .ch-row', { hasText: 'FICT1' }).locator('[data-ch-mv]').click(); await p.waitForTimeout(500);
    rows = await db();
    t.ok(rows.find(r => r.tag === 'FICT1').next_due === L(later), 'Move date saves the new date: ' + rows.find(r => r.tag === 'FICT1').next_due);
    const sat = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((6 - now.getDay() + 7) % 7 || 7));
    p.__answer = L(sat).split('-').reverse().join('/');
    await p.locator('#ch-list .ch-row', { hasText: 'FICT2' }).locator('[data-ch-mv]').click(); await p.waitForTimeout(400);
    t.ok(dialogs.some(m => /Monday to Friday/.test(m)) && (await db()).find(r => r.tag === 'FICT2').next_due === today, 'a weekend date is refused');

    // add a new dog: asks about the initial full PE under sedation
    let ans = ['newtag1', '12/11/2026', '14/12/2026'], asked = [];
    p.removeAllListeners('dialog');
    p.on('dialog', async d => { asked.push(d.message()); if (d.type() === 'prompt') await d.accept(ans.shift()); else await d.accept(); });
    await p.click('#ch-add'); await p.waitForTimeout(600);
    const nd = (await db()).find(r => r.tag === 'NEWTAG1');
    t.ok(nd && nd.came_in === '2026-11-12' && nd.next_due === '2026-12-14' && nd.force_pe === true && nd.next_pe === '2027-11-12' && asked.some(m => /INITIAL full PE/.test(m)), 'Add a dog: tag, date in and next check, and OK on the initial PE question: ' + JSON.stringify(nd));
    t.ok(await p.locator('#ch-cal-wrap').evaluate(e => e.open) && (await p.textContent('#ch-count')).length > 0, 'the new dog is on the calendar');
    // put back, remove
    await p.locator('#ch-list .ch-row', { hasText: 'FICT2' }).locator('[data-ch-un]').click(); await p.waitForTimeout(400);
    t.ok((await db()).find(r => r.tag === 'FICT2').claimed_by === null, 'Put back releases the dog');
    await p.locator('#ch-list .ch-row', { hasText: 'FICT2' }).locator('[data-ch-rm]').click(); await p.waitForTimeout(400);
    t.ok((await db()).find(r => r.tag === 'FICT2').active === false && await p.locator('#ch-list .ch-row', { hasText: 'FICT2' }).count() === 0, 'Remove takes the dog off the calendar');
    t.ok(v.errors.length === 0, 'no page errors: ' + v.errors.join('; '));
  } finally { await v.browser.close(); }

  // no dogs yet
  const none = await open({}, 'vets.html');
  try { await none.page.waitForTimeout(800); t.ok(await none.page.isVisible('#court-hold') && /none due/.test(await none.page.textContent('#ch-count')), 'with no dogs yet the card says none due'); t.ok(none.errors.length === 0, 'no page errors without the table: ' + none.errors.join('; ')); } finally { await none.browser.close(); }
  t.done();
})();
