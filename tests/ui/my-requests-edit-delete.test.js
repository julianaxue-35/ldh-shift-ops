// 2026-12-08: in My requests the sender can edit (animal, place, notes, needed within) or delete a request that is still waiting.
// Both ask to confirm; no second initials. Picked up / done / started work cannot be changed.
const { open } = require('./harness');
const t = require('./check')('my-requests-edit-delete');
const seed = () => ({
  tasks: [
    { id: 't1', title: 'M-TASK', location: 'Pound 1 / 2', shift: 'sick_injured', type: 'shelter', urgency: 'routine', red_flags: [], done: false, problem: 'Sore paw — (sent by JX)' },
    { id: 't2', title: 'M-PICKED', location: 'Pound 1', shift: 'sick_injured', type: 'shelter', urgency: 'routine', done: false, claimed_at: new Date().toISOString(), problem: 'Cough (sent by JX)' },
    { id: 't3', title: 'M-SHARED', location: 'Pound 2', shift: 'sick_injured', type: 'shelter', urgency: 'routine', done: false, problem: 'Itchy (sent by JX)', extra_reasons: [{ problem: 'Also vomiting (sent by AB)' }] }],
  nurse_requests: [{ id: 'n1', kind: 'vaccination', animal_id: 'M-NR', location: 'Cat Room 1', species: 'cat', animal_count: 2, done_count: 0, due_window: 'today', created_by: 'Shelter Staff (JX)', note: 'new litter — sent by JX' },
                   { id: 'n2', kind: 'vaccination', animal_id: 'M-HALF', location: 'Cat Room 1', species: 'cat', animal_count: 2, done_count: 1, created_by: 'Shelter Staff (JX)' }],
  noga_requests: [{ id: 'g1', task: 'microchip', animal_id: 'M-NOGA', location: 'Adoption 1', added_by: 'JX', done: false }],
  behaviour_tasks: [{ id: 'b1', kind: 'behaviour_review', animal_id: 'M-BEH', location: 'Pound 2', flagged_by: 'JX', status: 'open', lane: 'incoming', due_window: 'today', reason: 'barking', history: [] },
                    { id: 'b2', kind: 'behaviour_review', animal_id: 'M-BEHTAKEN', location: 'Pound 2', flagged_by: 'JX', status: 'open', lane: 'dog', due_window: 'today', history: [] }]
});
(async () => {
  const s = await open(seed(), 'index.html');
  try {
    const p = s.page, asked = []; let yes = true;
    p.removeAllListeners('dialog');
    p.on('dialog', d => { asked.push(d.message()); if (d.type() === 'confirm' && !yes) d.dismiss(); else d.accept(); });
    await p.evaluate(() => { document.getElementById('sr-initials').value = 'JX'; });
    await p.click('.mr-bar [data-mr="mine"]'); await p.waitForTimeout(400);
    const item = id => p.locator('.mr-item', { has: p.locator('b', { hasText: new RegExp('^' + id + '$') }) });
    for (const id of ['M-TASK', 'M-NR', 'M-NOGA', 'M-BEH']) t.ok(await item(id).locator('.req-edit-btn').count() === 1 && await item(id).locator('.req-del-btn').count() === 1, id + ': waiting, so Edit and Delete');
    for (const id of ['M-PICKED', 'M-HALF', 'M-BEHTAKEN']) t.ok(await item(id).locator('button').count() === 0, id + ': picked up / started, so no buttons');

    // edit: cancel at the confirm does nothing
    yes = false; await item('M-TASK').locator('.req-edit-btn').click(); await p.waitForTimeout(300);
    t.ok(/Edit your request for M-TASK/.test(asked.at(-1)) && await p.locator('#rq-save').count() === 0, 'Edit asks first; Cancel opens nothing');
    yes = true; await item('M-TASK').locator('.req-edit-btn').click(); await p.waitForTimeout(300);
    t.ok(await p.inputValue('#rq-f-problem') === 'Sore paw', 'the notes box holds the words only, not the "sent by"');
    await p.fill('#rq-id', 'M-FIXED'); await p.fill('#rq-f-problem', 'Sore left paw, bleeding'); await p.selectOption('#rq-f-urgency', 'urgent'); await p.fill('#rq-pen', '5');
    await p.click('#rq-save'); await p.waitForTimeout(600);
    let r = (await s.db()).tasks.find(x => x.id === 't1');
    t.ok(r.title === 'M-FIXED' && r.location === 'Pound 1 / 5' && r.urgency === 'urgent' && r.problem === 'Sore left paw, bleeding — (sent by JX)', 'saved, initials kept: ' + JSON.stringify([r.title, r.location, r.urgency, r.problem]));
    t.ok(await item('M-FIXED').count() === 1, 'the list shows the new details straight away');

    await item('M-NR').locator('.req-edit-btn').click(); await p.waitForTimeout(300);
    await p.fill('#rq-f-note', 'litter of three'); await p.selectOption('#rq-f-due_window', '2h'); await p.click('#rq-save'); await p.waitForTimeout(600);
    r = (await s.db()).nurse_requests.find(x => x.id === 'n1');
    t.ok(r.note === 'litter of three — sent by JX' && r.due_window === '2h', 'nurse request edited, "sent by" kept: ' + r.note);

    // delete
    yes = false; await item('M-NOGA').locator('.req-del-btn').click(); await p.waitForTimeout(300);
    t.ok(/Delete your request for M-NOGA/.test(asked.at(-1)) && (await s.db()).noga_requests.length === 1, 'Delete asks first; Cancel keeps it');
    yes = true;
    for (const [id, table, key] of [['M-NOGA', 'noga_requests', 'g1'], ['M-FIXED', 'tasks', 't1'], ['M-NR', 'nurse_requests', 'n1'], ['M-BEH', 'behaviour_tasks', 'b1']]) {
      await item(id).locator('.req-del-btn').click(); await p.waitForTimeout(600);
      t.ok(!(await s.db())[table].some(x => x.id === key) && await item(id).count() === 0, id + ': deleted and gone from the list');
    }
    await item('M-SHARED').locator('.req-del-btn').click(); await p.waitForTimeout(500);
    t.ok((await s.db()).tasks.some(x => x.id === 't3') && /someone else added/i.test(asked.at(-1)), 'a flag someone else added to is not deleted');

    // picked up while the list was open
    await p.evaluate(() => window.__db.noga_requests.push({ id: 'g2', task: 'microchip', animal_id: 'M-LATE', location: 'Adoption 1', added_by: 'JX', done: false, created_at: new Date().toISOString() }));
    await p.click('.mr-card [data-close]'); await p.click('.mr-bar [data-mr="mine"]'); await p.waitForTimeout(400);
    await p.evaluate(() => { window.__db.noga_requests.find(x => x.id === 'g2').done = true; });
    await item('M-LATE').locator('.req-del-btn').click(); await p.waitForTimeout(500);
    t.ok((await s.db()).noga_requests.some(x => x.id === 'g2') && /already/i.test(asked.at(-1)), 'finished in the meantime: not deleted, and says why');
    t.ok(!s.errors.length, 'no page errors ' + s.errors.join('; '));
  } finally { await s.browser.close(); }
  t.done();
})().catch(e => { console.log('FAIL ' + String(e.message).slice(0, 600)); process.exit(1); });
