// A case only waits on the nurses when a vet sends it to them: Register completes a medication case too.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const src = fs.readFileSync(path.resolve(import.meta.dirname, '../supabase/functions/sync-completion/index.ts'), 'utf8');
const block = src.split('// flag-validate-start')[1].split('// flag-validate-end')[0];
const { registerCloseUpdates } = new Function(block + '\nreturn { registerCloseUpdates };')();
const now = '2026-11-30T10:00:00.000Z';

test('a medication case is completed outright, under the registering vet', () => {
  const ups = registerCloseUpdates([{ id: 1, needs_medication: false }, { id: 2, needs_medication: true, claimed_by: 'ZZ' }], 'jx', now);
  const plain = ups.find((u) => u.ids.includes(1)), med = ups.find((u) => u.ids.includes(2));
  assert.deepEqual(plain.patch, { done: true, completed_by_role: 'vet_nurse', completed_at: now, vet_done_at: now });
  assert.deepEqual(med.patch, { done: true, completed_by_role: 'vet_nurse', completed_at: now, vet_done_at: now, med_done_at: now, med_done_by: 'JX' });
});
test('an older phone that sends no initials: the vet who picked it up is recorded', () => {
  const [u] = registerCloseUpdates([{ id: 2, needs_medication: true, claimed_by: 'ZZ' }], undefined, now);
  assert.equal(u.patch.med_done_by, 'ZZ');
  assert.equal(registerCloseUpdates([{ id: 3, needs_medication: true }], '<b>', now)[0].patch.med_done_by, null);
  assert.deepEqual(registerCloseUpdates([], 'jx', now), []);
});
test('the Register route reads the medication flag and passes the initials through', () => {
  assert.match(src, /select\('id,title,type,done,vet_done_at,claimed_at,claimed_by,needs_medication,followup,created_at'\)/);
  assert.match(src, /closeRequestsForRegister\(supabase, title, Date\.now\(\) - body\.registered_ago_ms, body\.by\)/);
});
