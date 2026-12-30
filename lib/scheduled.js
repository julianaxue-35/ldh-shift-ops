/* LDH Shift Ops: the "Scheduled for later" list (2026-12-30). Nurse tasks given a date wait here (Admission AA and Vets pages)
   and reach the Nurses page the day before. Needs LDHLogic, OpsCore and RequestEdit. */
(function (g) {
  'use strict';
  function render(el, sb, rows, reload) {
    if (!el) return;
    var L = g.LDHLogic, esc = g.OpsCore.esc;
    var later = (rows || []).filter(function (r) { return L.isScheduledLater(r); }).sort(function (a, b) { return a.due_date < b.due_date ? -1 : 1; });
    el.innerHTML = '<h3 style="margin:14px 0 4px;font-size:.95rem">Scheduled for later (' + later.length + ')</h3>'
      + (later.map(function (r) {
        return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--border,#d6d9e0)">'
          + '<div><b>' + esc(r.animal_id) + '</b> — ' + esc(r.location) + (r.location_detail ? ' — ' + esc(r.location_detail) : '')
          + '<div style="font-size:.8rem;color:var(--muted,#667)">' + esc(L.MISC_TASK_LABELS[r.task] || r.task) + (r.note ? ' · ' + esc(r.note) : '') + (r.added_by ? ' · requested by ' + esc(r.added_by) : '')
          + '<br><b>Due ' + esc(L.dueLabel(r.due_date)) + '</b> · nurses see it ' + esc(L.dueLabel(L.addDaysISO(r.due_date, -1))) + '</div></div>'
          + '<div>' + g.RequestEdit.btn('noga_requests', r.id) + ' <button type="button" class="secondary" data-sched-del="' + esc(r.id) + '">Delete</button></div></div>';
      }).join('') || '<p style="font-size:.85rem;color:var(--muted,#667)">Nothing scheduled.</p>');
    el.onclick = function (e) {
      var b = e.target.closest('[data-sched-del]'); if (!b) return;
      var r = later.filter(function (x) { return String(x.id) === b.getAttribute('data-sched-del'); })[0];
      if (!r || !g.confirm('Delete the scheduled task for ' + r.animal_id + '?')) return;
      sb.from('noga_requests').delete().eq('id', r.id).eq('done', false).then(function (res) {
        if (res.error) g.alert('Could not delete: ' + res.error.message);
        reload();
      }, function () { g.alert('Could not delete (no connection). Try again.'); });
    };
  }
  g.Scheduled = { render: render };
})(window);
