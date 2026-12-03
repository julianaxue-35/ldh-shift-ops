// The Behaviour team's own memo board: post, tick, completed, delete, meeting date, tick all, minutes; and it is separate from the vets / nurses board. Fictional data.
const { open } = require('./harness');
const t = require('./check')('behaviour-memos');
(async () => {
  const iso = new Date().toISOString();
  const seed = {
    memos: [{ id: 'v1', author: 'Vet team', text: 'VET-ONLY topic', done: false, created_at: iso }],
    behaviour_memos: [{ id: 'b1', author: 'Behaviour team', text: 'Behaviour topic one', done: false, created_at: iso }, { id: 'b2', author: 'Behaviour team', text: 'Behaviour topic two', done: false, created_at: iso },
      { id: 'b3', author: 'Behaviour team', text: 'Behaviour finished topic', done: true, done_at: iso, created_at: iso }]
  };
  const v = await open(seed, 'behaviour.html');
  try {
    const p = v.page, db = n => p.evaluate(x => window.__db[x], n);
    await p.waitForSelector('#bh-memo-list .memo');
    const open1 = await p.$$eval('#bh-memo-list .memo', e => e.map(x => x.textContent.trim()));
    t.ok(open1.length === 2 && open1.every(x => /Behaviour topic/.test(x)) && !/VET-ONLY/.test(await p.textContent('#bh-memo-board')), 'it shows only the Behaviour memos, never the vets\': ' + open1.join(' | '));
    // post goes to the Behaviour table only
    await p.fill('#bh-memo-text', 'Plan the new enrichment rota'); await p.click('#bh-memo-submit'); await p.waitForTimeout(500);
    const bm = await db('behaviour_memos'), vm = await db('memos');
    t.ok(bm.some(m => m.text === 'Plan the new enrichment rota' && m.author === 'Behaviour team') && vm.length === 1 && !vm.some(m => /enrichment/.test(m.text)), 'a posted memo goes to the Behaviour board and not the vets board');
    t.ok(/enrichment rota/.test(await p.textContent('#bh-memo-list')) && (await p.inputValue('#bh-memo-text')) === '', 'and appears straight away, box cleared');
    // tick, completed list, delete
    await p.locator('#bh-memo-list .memo', { hasText: 'topic one' }).locator('.bh-memo-tick').click(); await p.waitForTimeout(500);
    t.ok((await db('behaviour_memos')).find(m => m.id === 'b1').done === true && !/topic one/.test(await p.textContent('#bh-memo-list')), 'ticking a memo moves it off the open list');
    await p.click('#bh-memo-completed-toggle');
    t.ok(/topic one/.test(await p.textContent('#bh-memo-completed-list')) && /finished topic/.test(await p.textContent('#bh-memo-completed-list')), 'completed memos show under Show completed');
    await p.locator('#bh-memo-completed-list .memo', { hasText: 'finished topic' }).locator('.bh-memo-del').click(); await p.waitForTimeout(500);
    t.ok(!(await db('behaviour_memos')).some(m => m.id === 'b3'), 'a completed memo can be deleted');
    // meeting date and tick all
    await p.click('#bh-memo-extras [data-md-edit]'); await p.fill('#bh-memo-extras [data-md-input]', '2027-01-20'); await p.click('#bh-memo-extras [data-md-save]'); await p.waitForTimeout(500);
    t.ok((await db('behaviour_meeting')).some(m => m.next_date === '2027-01-20') && !(await db('clinic_meeting')).some(m => m.next_date === '2027-01-20'), 'the next meeting date is kept on the Behaviour table only');
    t.ok(/20 Jan 2027/.test(await p.textContent('#bh-memo-extras')) && /Next Behaviour team meeting/.test(await p.textContent('#bh-memo-extras')), 'and shown, labelled as the Behaviour team meeting');
    await p.click('#bh-memo-extras [data-tick-all]'); await p.waitForTimeout(500);
    const after = await db('behaviour_memos');
    t.ok(after.filter(m => !m.done).length === 0 && (await db('memos')).every(m => m.done === false), 'Tick all off ticks the Behaviour memos and leaves the vets\' alone');
    // minutes
    await p.evaluate(() => { window.__dl = []; const c = document.createElement.bind(document); document.createElement = tag => { const e = c(tag); if (tag === 'a') e.click = () => window.__dl.push(e.download); return e; }; });
    await p.click('#bh-memo-extras [data-dl-minutes]'); await p.waitForTimeout(800);
    t.ok((await p.evaluate(() => window.__dl)).some(n => /^Behaviour-meeting-minutes-\d{4}-\d{2}-\d{2}\.docx$/.test(n)), 'Download minutes saves a Behaviour meeting minutes file');
    t.ok(v.errors.length === 0, 'no page errors: ' + v.errors.join('; '));
  } finally { await v.browser.close(); }

  // the vets page does not see Behaviour memos
  const vv = await open(Object.assign({}, seed), 'vets.html');
  try {
    await vv.page.waitForSelector('#memo-list .memo');
    const txt = await vv.page.textContent('#memo-board');
    t.ok(/VET-ONLY/.test(txt) && !/Behaviour topic/.test(txt), 'the vets board shows its own memos and none of the Behaviour team\'s');
    t.ok(vv.errors.length === 0, 'vets: no page errors: ' + vv.errors.join('; '));
  } finally { await vv.browser.close(); }
  t.done();
})();
