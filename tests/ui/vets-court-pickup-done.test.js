// Court hold card: Pick up opens Processing, a Comment can be added, and Done schedules the next check. Fictional dogs.
const { open } = require('./harness');
const t = require('./check')('vets-court-pickup-done');
(async () => {
  const L = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const now = new Date(), today = L(now);
  const dog = (tag, o) => Object.assign({ tag, came_in: '2026-01-05', next_due: today, next_pe: '2027-09-01', force_pe: false, last_done: null, claimed_by: null, claimed_at: null, note: null, active: true }, o || {});
  const v = await open({ court_hold_dogs: [dog('PICK1'), dog('PICK2', { force_pe: true, next_pe: null }), dog('MINE1', { claimed_by: 'JX' })] }, 'vets.html');
  try {
    const p = v.page, db = () => p.evaluate(() => window.__db.court_hold_dogs), row = tag => p.locator('#ch-list .ch-row', { hasText: tag });
    await p.waitForSelector('#ch-list .ch-row');
    await p.evaluate(() => { window.__opened = []; window.open = u => { window.__opened.push(u); return null; }; document.getElementById('vet-initials').value = 'JX'; document.getElementById('vet-initials').dispatchEvent(new Event('input')); });
    const opened = async () => (await p.evaluate(() => window.__opened)).map(u => JSON.parse(new URLSearchParams(u.split(/[?#]/)[1]).get('items')));
    await row('PICK1').locator('[data-ch-pu]').click(); await p.waitForTimeout(500);
    let o = await opened();
    t.ok(o.length === 1 && o[0].length === 1 && o[0][0].id === 'PICK1' && o[0][0].court === true && o[0][0].kind === 'visual', 'Pick up opens Processing with that dog: ' + JSON.stringify(o));
    t.ok((await db()).find(r => r.tag === 'PICK1').claimed_by === 'JX', 'and claims it');
    await row('PICK1').locator('[data-ch-open1]').click(); await p.waitForTimeout(400);
    o = await opened(); t.ok(o.length === 2 && o[1][0].id === 'PICK1', 'a dog already picked up has Open in Processing, to open it again');
    await row('MINE1').locator('[data-ch-open1]').click(); await p.waitForTimeout(400);
    o = await opened(); t.ok(o.length === 3 && o[2][0].id === 'MINE1', 'it works for a dog picked up earlier');
    await row('PICK2').locator('[data-ch-pu]').click(); await p.waitForTimeout(400);
    o = await opened(); t.ok(o[3][0].kind === 'pe', 'a full PE dog opens as a full PE');

    // comment
    let answers = [], msgs = [];
    p.removeAllListeners('dialog');
    p.on('dialog', async d => { msgs.push(d.message()); if (d.type() === 'prompt') await d.accept(answers.shift()); else await d.accept(); });
    answers = ['sedation booked Thursday'];
    await row('PICK1').locator('[data-ch-note]').click(); await p.waitForTimeout(500);
    t.ok((await db()).find(r => r.tag === 'PICK1').note === 'sedation booked Thursday' && /sedation booked Thursday/.test(await row('PICK1').textContent()), 'Comment saves a note and shows it on the row');
    answers = [''];
    await row('PICK1').locator('[data-ch-note]').click(); await p.waitForTimeout(500);
    t.ok((await db()).find(r => r.tag === 'PICK1').note === null, 'an empty comment clears it');

    // done
    answers = [today.split('-').reverse().join('/')];
    await row('MINE1').locator('[data-ch-done]').click(); await p.waitForTimeout(600);
    const m1 = (await db()).find(r => r.tag === 'MINE1');
    const CH = require('../../lib/court-hold.js');
    t.ok(m1.last_done === today && m1.next_due === CH.monthlyAfter(today) && m1.claimed_by === null && m1.note === null, 'Done sets the next check from the day it was done and releases the dog: ' + m1.next_due);
    t.ok(msgs.some(m => /next check will be/.test(m)) && await row('MINE1').count() === 0, 'it says when the next check is and leaves today\'s list');
    answers = [L(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3)).split('-').reverse().join('/')];
    await row('PICK2').locator('[data-ch-done]').click(); await p.waitForTimeout(400);
    t.ok(msgs.some(m => /in the future/.test(m)) && (await db()).find(r => r.tag === 'PICK2').last_done === null, 'a date in the future is refused');
    answers = [today.split('-').reverse().join('/')];
    await row('PICK2').locator('[data-ch-done]').click(); await p.waitForTimeout(600);
    const m2 = (await db()).find(r => r.tag === 'PICK2');
    t.ok(m2.force_pe === false && m2.next_pe === CH.yearlyAfter(today), 'Done on a full PE also restarts the year: ' + m2.next_pe);
    t.ok(v.errors.length === 0, 'no page errors: ' + v.errors.join('; '));
  } finally { await v.browser.close(); }
  t.done();
})();
