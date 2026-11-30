// A case waiting on the nurses can always be taken back by a vet.
const { open } = require('./harness');
const t = require('./check')('vets-waiting-putback');
(async () => {
  const iso = new Date().toISOString();
  const v = await open({ tasks: [{ title: 'W-1', location: 'Pound 1', shift: 'sick_injured', type: 'shelter', urgency: 'routine', done: false, needs_medication: true,
    vet_done_at: iso, claimed_at: iso, claimed_by: 'AB', med_chart_done: true, med_label: 'old label', created_at: iso }] }, 'vets.html');
  try {
    const card = v.page.locator('#vet-cases .attn-item', { hasText: 'W-1' });
    t.ok(await card.locator('.recall-btn').count() === 1, 'a waiting case has a Put back button');
    await card.locator('.recall-btn').click();
    await v.page.waitForTimeout(600);
    const row = await v.page.evaluate(() => window.__db.tasks.find((x) => x.title === 'W-1'));
    t.ok(row.vet_done_at === null && row.claimed_at === null && row.med_label === null && row.done === false && !!row.put_back_at, 'it returns to the vet queue: ' + JSON.stringify([row.vet_done_at, row.claimed_at, row.med_label, row.done]));
    t.ok(await card.locator('.pick-up-btn').count() === 1 && await card.locator('.done-btn').count() === 1, 'and can be picked up or finished again');
    t.ok(v.errors.length === 0, 'no page errors: ' + v.errors.join('; '));
  } finally { await v.browser.close(); }
  t.done();
})();
