// Admission AA: notes are listed in shelter-number order (priority first), each on its own card. Numbers in a row are NOT grouped.
const { open } = require('./harness');
const t = require('./check')('aa-note-order');
const L = require('../../lib/ldh-logic.js');
(async () => {
  const at = (min) => new Date(Date.now() - min * 60000).toISOString();
  const note = (id, o) => Object.assign({ id: 'i' + id, kind: 'processing_note', animal_ids: [String(id)], sent_by: 'JX', sent_at: at(10), done_ids: [], completed_at: null, payload: { text: 'NOTE ' + id, location: 'Cat Room 1' } }, o || {});
  const order = (items, kind) => L.aaSortItems(items, Date.now()).filter((i) => i.kind === (kind || 'processing_note')).map((i) => i.animal_ids[0]).join();

  t.ok(order([note(1178125, { sent_at: at(30) }), note(1178123, { sent_at: at(5) }), note(1178124, { sent_at: at(20) })]) === '1178123,1178124,1178125', 'by shelter number, not by the time sent');
  t.ok(order([note(1178130), note(1178099), note(1178125, { sent_at: at(1) })]) === '1178099,1178125,1178130', 'numbers compare as numbers');
  t.ok(order([note(1178123), note(1178124, { payload: { text: 'x', location: 'Cat Room 1', priority: true } }), note(1178100)]) === '1178124,1178100,1178123', 'a priority note stays on top, the rest in number order');
  t.ok(order([note('T-100', { sent_at: at(50) }), note(1178123), note('A-5', { sent_at: at(40) })]) === '1178123,T-100,A-5', 'IDs that are not numbers go after, oldest first');
  t.ok(order([note(1178123, { sent_at: at(60 * 25) }), note(1178100)]) === '1178123,1178100', 'a card waiting over 24 hours still comes first');
  const tasks = [{ id: 't1', kind: 'fiv', animal_ids: ['1178200'], sent_at: at(5), payload: {} }, { id: 't2', kind: 'fiv', animal_ids: ['1178100'], sent_at: at(1), payload: {} }];
  t.ok(order(tasks, 'fiv') === '1178200,1178100', 'nurse tasks keep their oldest-first order');
  t.ok(typeof L.aaLitters === 'undefined', 'the litter grouping is gone');

  const v = await open({ aa_items: [note(1178125, { sent_at: at(30) }), note(1178123, { sent_at: at(5) }), note(1178124, { sent_at: at(20) })] }, 'admission-aa.html');
  try {
    await v.page.waitForSelector('.aa-card');
    const ids = await v.page.$$eval('.aa-col[data-col="processing"] .aa-card .aname', (e) => e.map((x) => x.textContent.trim().split(/\s/)[0]));
    t.ok(ids.join() === '1178123,1178124,1178125' && await v.page.locator('.aa-litter').count() === 0, 'on the page: three separate cards in number order: ' + ids.join());
    t.ok(!/LITTER/.test(await v.page.textContent('body')), 'no mention of litters on the page');
    t.ok(v.errors.length === 0, 'no page errors: ' + v.errors.join('; '));
  } finally { await v.browser.close(); }
  t.done();
})();
