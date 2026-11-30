// Admission AA: numbers that run in a row (same species, vet, day, kind) show as one litter card, each kitten with its own note and tick.
const { open } = require('./harness');
const t = require('./check')('aa-litter-card');
const L = require('../../lib/ldh-logic.js');
(async () => {
  const iso = new Date().toISOString(), yesterday = new Date(Date.now() - 26 * 3600e3).toISOString();
  const note = (id, o) => Object.assign({ id: 'i' + id, kind: 'processing_note', animal_ids: [String(id)], sent_by: 'JX', sent_at: iso, done_ids: [], completed_at: null,
    payload: { text: 'NOTE FOR ' + id, location: 'Cat Room 1' } }, o || {});

  // ---- the rule ----
  const groups = (items) => L.aaLitters(items).map((g) => g.map((i) => i.animal_ids[0]).join('+')).sort();
  t.ok(JSON.stringify(groups([note(1178125), note(1178123), note(1178124), note(1178130)])) === '["1178123+1178124+1178125"]', 'a run of numbers is one litter; a number apart is not: ' + JSON.stringify(groups([note(1178125), note(1178123), note(1178124), note(1178130)])));
  const apart = (o, what) => t.ok(groups([note(1178123), note(1178124, o)]).length === 0, 'not grouped: ' + what);
  apart({ sent_by: 'AB' }, 'different vet');
  apart({ sent_at: yesterday }, 'different day');
  apart({ kind: 'si_note' }, 'Processing and Sick & Injured stay in their own columns');
  apart({ payload: { text: 'DOG PHYSICAL EXAM', location: 'Pound 1' } }, 'different species');
  apart({ payload: { text: 'x', location: 'Offsite' } }, 'species unknown');
  apart({ kind: 'surgery_note' }, 'surgery notes');
  t.ok(groups([note(1178123), note(1178124, { payload: { text: 'KITTEN INTAKE', location: '' } })]).length === 1, 'species is read from the note when the room does not say');

  // ---- the page ----
  const v = await open({ aa_items: [note(1178123), note(1178124), note(1178125), note(1178200)] }, 'admission-aa.html');
  try {
    const p = v.page;
    await p.waitForSelector('.aa-litter');
    const card = p.locator('.aa-litter');
    t.ok(await card.count() === 1 && /LITTER of 3: 1178123 – 1178125/.test(await card.textContent()), 'one litter card with a heading');
    t.ok(await card.locator('.aa-litter-row').count() === 3 && await p.locator('.aa-card').count() === 2, 'three rows inside it; the other animal keeps its own card');
    t.ok(await card.locator('.aa-view').count() === 3 && await card.locator('.aa-copy').count() === 3, 'each kitten has its own View notes and Copy');
    await card.locator('.aa-view').nth(1).click();
    t.ok(/NOTE FOR 1178124/.test(await card.locator('.aa-notes.open').textContent()), 'and its own note');
    await card.locator('.aa-litter-tick').first().click();     // the harness accepts the question
    await p.waitForTimeout(600);
    const rows = await p.evaluate(() => window.__db.aa_items.map((i) => i.animal_ids[0] + ':' + !!i.completed_at).join());
    t.ok(/1178123:true,1178124:false,1178125:false/.test(rows), 'ticking one completes only that one: ' + rows);
    t.ok(await card.count() === 1 && await card.locator('.aa-litter-tick:checked').count() === 1 && /1 of 3 done/.test(await card.textContent()), 'it stays on the card, ticked');
    await card.locator('.aa-litter-tick:not(:checked)').first().click(); await p.waitForTimeout(500);
    await card.locator('.aa-litter-tick:not(:checked)').first().click(); await p.waitForTimeout(600);
    t.ok(await p.locator('.aa-litter').count() === 0 && await p.locator('.aa-card').count() === 1, 'the card goes when all are ticked');
    t.ok(v.errors.length === 0, 'no page errors: ' + v.errors.join('; '));
  } finally { await v.browser.close(); }
  t.done();
})();
