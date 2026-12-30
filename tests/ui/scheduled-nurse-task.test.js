// A nurse task with a scheduled date: sent from the Admission AA or Vets page, waits, and reaches the nurses on the day.
// Fictional animals only.
const { open } = require('./harness');
const t = require('./check')('scheduled-nurse-task');
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

(async () => {
  for (const [page, initials] of [['admission-aa.html', '#aa-my-initials'], ['vets.html', '#vet-initials']]) {
    const L = page + ': ', s = await open({}, page);
    try {
      const p = s.page, P = '#send-request .sc-panel[data-to="nurses"] ';
      if (page === 'vets.html') await p.click('#send-request .sc-tab[data-sc="nurses"]');
      else t.ok(await p.locator('#send-request .sc-tab').count() === 1, L + 'the card is for nurses only');
      await p.fill(initials, 'jx');
      const send = async (id, date) => {
        await p.fill(P + '[data-f="animal"]', id);
        await p.selectOption(P + '[data-f="kind"]', 'fiv_test');
        await p.fill(P + '[data-f="due"]', date);
        await p.click(P + '.sc-send');
        await p.waitForTimeout(400);
      };
      await send('NOW-1', '');
      await send('SOON-1', day(1));
      await send('LATER-1', day(5));
      await send('PAST-1', day(-1));
      const rows = (await s.db()).noga_requests;
      t.ok(rows.map(r => r.animal_id).join() === 'NOW-1,SOON-1,LATER-1', L + 'a past date is refused: ' + rows.map(r => r.animal_id));
      t.ok(!('due_date' in rows[0]) && rows[2].due_date === day(5) && rows[2].added_by === 'JX', L + 'the date is saved only when given');
      const waiting = await p.innerText('#scheduled-list');
      t.ok(/LATER-1/.test(waiting) && /SOON-1/.test(waiting) && !/NOW-1/.test(waiting), L + 'those not yet with the nurses are listed as scheduled');
      if (page === 'vets.html') t.ok(!/LATER-1/.test(await p.innerText('#misc-list')), L + 'and it is not in the list of tasks already with the nurses');
      await p.click('#scheduled-list [data-redit="noga_requests"]');
      await p.fill('#rq-f-due_date', day(9)); await p.click('#rq-save'); await p.waitForTimeout(400);
      t.ok((await s.db()).noga_requests[1].due_date === day(9), L + 'the date can be edited');
      await p.click('#scheduled-list [data-sched-del]'); await p.waitForTimeout(400);
      t.ok((await s.db()).noga_requests.length === 2, L + 'and the task can be deleted');
      t.ok(s.errors.length === 0, L + 'no page errors: ' + s.errors.join('; '));
    } finally { await s.browser.close(); }
  }
  const n = await open({ noga_requests: [
    { animal_id: 'NOW-1', location: 'Pound 1', task: 'blood' },
    { animal_id: 'SOON-1', location: 'Pound 1', task: 'fiv_test', due_date: day(1) },
    { animal_id: 'LATER-1', location: 'Pound 1', task: 'fiv_test', due_date: day(2) },
    { animal_id: 'MED-1', location: 'Pound 1', task: 'dispense', note: 'x', due_date: day(3) }] }, 'nurses.html');
  try {
    const body = await n.page.innerText('main');
    t.ok(/NOW-1/.test(body), 'nurses see unscheduled tasks');
    const lists = await n.page.innerText('.nurse-cols');
    t.ok(!/SOON-1|LATER-1|MED-1/.test(lists), 'but nothing dated after today is in the lists');
    const tm = await n.page.innerText('[data-sd-tomorrow]');
    t.ok(/SOON-1/.test(tm) && !/NOW-1|LATER-1|MED-1/.test(tm), 'the Tomorrow row shows only tomorrow: ' + tm);
    t.ok(n.errors.length === 0, 'no page errors: ' + n.errors.join('; '));
  } finally { await n.browser.close(); }
  const c = await open({ noga_requests: [
    { animal_id: 'UVLATER', location: 'Pound 1', task: 'uv', due_date: day(3), done: false },
    { animal_id: 'WELTODAY', location: 'Pound 1', task: 'blood', due_date: day(0), done: false },
    { animal_id: 'PROTODAY', location: 'Pound 1', task: 'microchip', due_date: day(0), done: false }] }, 'nurses.html');
  try {
    const p = c.page;
    t.ok(/WELTODAY/.test(await p.innerText('#noga-list')), 'a welfare task due today is in the Welfare list');
    t.ok(/PROTODAY/.test(await p.innerText('#proc-misc-list')), 'a microchip task due today is in the Processing list');
    t.ok(/3 scheduled/.test(await p.innerText('#sched-cal h2')), 'the calendar counts the dated tasks');
    t.ok(await p.locator('#sched-cal [data-sd-grid]').isVisible(), 'the calendar is open without a tap');
    await p.click('#sched-cal [data-sd-day="' + day(0) + '"]');
    const today = await p.innerText('#sched-cal [data-sd-list]');
    t.ok(/WELTODAY/.test(today) && /PROTODAY/.test(today) && /in the list now/.test(today), 'picking a day lists its tasks');
    if (day(3).slice(0, 7) !== day(0).slice(0, 7)) await p.click('#sched-cal [data-sd-nav="1"]');
    await p.click('#sched-cal [data-sd-day="' + day(3) + '"]');
    t.ok(/UVLATER[\s\S]*Processing nurse[\s\S]*goes into the list/.test(await p.innerText('#sched-cal [data-sd-list]')), 'a later task says which nurse and when');
    await p.click('#sched-cal [data-sd-del]'); await p.waitForTimeout(400);
    t.ok((await c.db()).noga_requests.length === 2, 'it can be deleted from the calendar');
    t.ok(c.errors.length === 0, 'no page errors: ' + c.errors.join('; '));
  } finally { await c.browser.close(); }
  t.done();
})();
