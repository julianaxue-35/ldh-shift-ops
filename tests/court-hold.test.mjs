// Court hold schedule rules. Fictional data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const CH = createRequire(import.meta.url)('../lib/court-hold.js');

test('next check: same date next month from the day it was done', () => {
  assert.equal(CH.monthlyAfter('2026-12-09'), '2027-01-11');      // 9 Jan 2027 is a Saturday: Monday the 11th
  assert.equal(CH.monthlyAfter('2026-11-03'), '2026-12-03');
  assert.equal(CH.monthlyAfter('2026-12-28'), '2027-01-28');
});
test('a month without that date uses its last day, then the weekend rule', () => {
  assert.equal(CH.monthlyAfter('2026-10-31'), '2026-11-30');      // 30 Nov 2026 is a Monday
  assert.equal(CH.monthlyAfter('2027-01-31'), '2027-03-01');      // 28 Feb 2027 is a Sunday: Monday 1 March
  assert.equal(CH.monthlyAfter('2028-01-31'), '2028-02-29');      // leap year, a Tuesday
});
test('weekends move to the Monday after, weekdays stay', () => {
  assert.equal(CH.weekdayOnOrAfter('2026-12-06'), '2026-12-07');
  assert.equal(CH.weekdayOnOrAfter('2026-12-26'), '2026-12-28');
  assert.equal(CH.weekdayOnOrAfter('2026-12-27'), '2026-12-28');
  assert.equal(CH.weekdayOnOrAfter('2026-12-30'), '2026-12-30');
});
test('the yearly full PE under sedation is one year after the intake date, on a weekday', () => {
  assert.equal(CH.yearlyAfter('2026-11-06'), '2027-11-08');        // a Saturday
  assert.equal(CH.yearlyAfter('2026-05-06'), '2027-05-06');
  assert.equal(CH.yearlyAfter('2028-02-29'), '2029-02-28');
});
test('a check is a full PE from the yearly date on, or when asked for now', () => {
  const dog = { next_pe: '2027-05-06', force_pe: false };
  assert.equal(CH.kindOf(dog, '2027-04-06'), 'visual');
  assert.equal(CH.kindOf(dog, '2027-05-06'), 'pe');
  assert.equal(CH.kindOf(dog, '2027-06-07'), 'pe');
  assert.equal(CH.kindOf({ next_pe: null, force_pe: true }, '2026-12-07'), 'pe');
  assert.equal(CH.kindOf({ next_pe: null, force_pe: false }, '2030-01-01'), 'visual');
});
test('done: the next check counts from the day it was actually done; a full PE also restarts the year', () => {
  const v = CH.afterDone({ next_due: '2026-12-28', next_pe: '2027-05-06', force_pe: false }, '2026-12-30');
  assert.equal(v.kind, 'visual');
  assert.deepEqual(v.patch, { last_done: '2026-12-30', next_due: '2027-02-01', claimed_by: null, claimed_at: null, note: null });   // 30 Jan 2027 is a Saturday
  const p = CH.afterDone({ next_due: '2026-12-07', next_pe: null, force_pe: true }, '2026-12-08');
  assert.equal(p.kind, 'pe');
  assert.deepEqual(p.patch, { last_done: '2026-12-08', next_due: '2027-01-08', claimed_by: null, claimed_at: null, note: null, next_pe: '2027-12-08', force_pe: false });
});
test('the Edge Function carries the same rules', () => {
  const src = fs.readFileSync(path.resolve(import.meta.dirname, '../supabase/functions/sync-completion/index.ts'), 'utf8');
  const block = src.split('// court-hold-start')[1].split('// court-hold-end')[0];
  const E = new Function(block + '\nreturn { parse: ch_parse, iso: ch_iso, weekdayOnOrAfter: ch_weekdayOnOrAfter, addMonths: ch_addMonths, monthlyAfter: ch_monthlyAfter, yearlyAfter: ch_yearlyAfter, kindOf: ch_kindOf, afterDone: ch_afterDone };')();
  let d = Date.UTC(2026, 0, 1), n = 0;
  for (let i = 0; i < 1500; i++, d += 86400000) {
    const iso = CH.iso(new Date(d)), dog = { next_due: iso, next_pe: i % 3 ? iso : null, force_pe: i % 7 === 0 };
    assert.equal(E.monthlyAfter(iso), CH.monthlyAfter(iso)); assert.equal(E.yearlyAfter(iso), CH.yearlyAfter(iso));
    assert.equal(E.weekdayOnOrAfter(iso), CH.weekdayOnOrAfter(iso)); assert.deepEqual(E.afterDone(dog, iso), CH.afterDone(dog, iso)); n++;
  }
  assert.equal(n, 1500);
});
