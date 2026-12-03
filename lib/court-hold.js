/* Court hold dogs: when each is next due a check (2026-12-03).
   A monthly 28-day VISUAL check, on the same date next month counted from the day it was actually done (a month with no such
   date uses its last day), Monday to Friday only (a weekend date moves to the Monday after). Once a year, from the day the dog
   came in, the check is a FULL PE UNDER SEDATION instead (it replaces that month's visual check).
   The Edge Function (sync-completion) carries a copy of these functions between court-hold-start / court-hold-end markers;
   tests/court-hold.test.mjs checks the two give the same answers. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CourtHold = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // court-hold-start
  function ch_parse(s) { var p = String(s).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function ch_iso(d) { return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function ch_weekdayOnOrAfter(iso) {
    var d = ch_parse(iso);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() + 86400000);
    return ch_iso(d);
  }
  function ch_lastDay(y, m) { return new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); }   // m is 0-based
  function ch_addMonths(iso, n) {
    var d = ch_parse(iso), t = d.getUTCFullYear() * 12 + d.getUTCMonth() + n, y = Math.floor(t / 12), m = t % 12;
    return ch_iso(new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), ch_lastDay(y, m)))));
  }
  function ch_monthlyAfter(doneIso) { return ch_weekdayOnOrAfter(ch_addMonths(doneIso, 1)); }
  function ch_yearlyAfter(iso) { return ch_weekdayOnOrAfter(ch_addMonths(iso, 12)); }
  // 'pe' when this dog's yearly full PE under sedation falls on or before the date (or it has been asked for now), else 'visual'
  function ch_kindOf(dog, dueIso) {
    return (dog && (dog.force_pe || (dog.next_pe && dueIso >= dog.next_pe))) ? 'pe' : 'visual';
  }
  // what to store when a check is done on doneIso: the next monthly date from that day; after a full PE, the next yearly one too
  function ch_afterDone(dog, doneIso) {
    var kind = ch_kindOf(dog, dog.next_due);
    var patch = { last_done: doneIso, next_due: ch_monthlyAfter(doneIso), claimed_by: null, claimed_at: null, note: null };
    if (kind === 'pe') { patch.next_pe = ch_yearlyAfter(doneIso); patch.force_pe = false; }
    return { kind: kind, patch: patch };
  }
  // court-hold-end
  return { parse: ch_parse, iso: ch_iso, weekdayOnOrAfter: ch_weekdayOnOrAfter, addMonths: ch_addMonths, monthlyAfter: ch_monthlyAfter, yearlyAfter: ch_yearlyAfter, kindOf: ch_kindOf, afterDone: ch_afterDone };
});
