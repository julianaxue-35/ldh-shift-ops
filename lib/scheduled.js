/* LDH Shift Ops: the "Scheduled for later" list (2026-12-30). Nurse tasks given a date wait here (Admission AA and Vets pages)
   and reach the Nurses page on that day (its Tomorrow row shows them the day before). Needs LDHLogic, OpsCore and RequestEdit. */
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
          + '<br><b>Due ' + esc(L.dueLabel(r.due_date)) + '</b> · goes into the nurses\u2019 list that day</div></div>'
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
  // Nurses page: a small month calendar of the dated nurse tasks still open (2026-12-30). Read from the rows the page already has.
  var view = null, sel = '';
  function calendar(card, sb, rows, processingKinds, reload) {
    if (!card) return;
    var L = g.LDHLogic, esc = g.OpsCore.esc, today = L.localISO(new Date());
    var dated = (rows || []).filter(function (r) { return r.due_date && !r.done; });
    if (!view) view = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    if (!sel) { var next = dated.map(function (r) { return r.due_date; }).filter(function (d) { return d >= today; }).sort()[0]; sel = next || today; view = new Date(+sel.slice(0, 4), +sel.slice(5, 7) - 1, 1); }
    var col = function (r) { return processingKinds.indexOf(r.task) > -1 ? 'processing' : 'welfare'; };
    var first = new Date(view.getFullYear(), view.getMonth(), 1), off = (first.getDay() + 6) % 7;
    var h = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (x) { return '<div class="sd-dow">' + x + '</div>'; }).join('');
    var weeks = Math.ceil((off + new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate()) / 7);
    for (var i = 0; i < weeks * 7; i++) {
      var dt = new Date(view.getFullYear(), view.getMonth(), 1 - off + i), iso = L.localISO(dt);
      var here = dated.filter(function (r) { return r.due_date === iso; });
      h += '<button type="button" class="sd-day' + (dt.getMonth() !== view.getMonth() ? ' out' : '') + (iso === today ? ' today' : '') + (iso === sel ? ' sel' : '') + '" data-sd-day="' + iso + '"><span class="n">' + dt.getDate() + '</span>'
        + here.slice(0, 2).map(function (r) { return '<span class="sd-chip ' + (iso < today ? 'late' : col(r)) + '">' + esc(r.animal_id) + '</span>'; }).join('')
        + (here.length > 2 ? '<span class="sd-chip more">+' + (here.length - 2) + ' more</span>' : '') + '</button>';
    }
    var list = dated.filter(function (r) { return r.due_date === sel; });
    card.querySelector('[data-sd-count]').textContent = dated.length ? dated.length + ' scheduled' : 'nothing scheduled';
    card.querySelector('[data-sd-month]').textContent = first.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
    card.querySelector('[data-sd-grid]').innerHTML = h;
    card.querySelector('[data-sd-list]').innerHTML = '<b>' + esc(L.dueLabel(sel)) + (list.length ? '' : ': nothing scheduled') + '</b>'
      + list.map(function (r) {
        return '<div class="sd-row"><div><b>' + esc(r.animal_id) + '</b> — ' + esc(r.location) + (r.location_detail ? ' — ' + esc(r.location_detail) : '')
          + '<div class="sd-sub">' + esc(L.MISC_TASK_LABELS[r.task] || r.task) + (r.note ? ' · ' + esc(r.note) : '') + (r.added_by ? ' · requested by ' + esc(r.added_by) : '')
          + '<br><span class="sd-chip ' + col(r) + '">' + (col(r) === 'processing' ? 'Processing' : 'Welfare') + ' nurse</span> '
          + (L.isScheduledLater(r) ? 'goes into the list ' + esc(L.dueLabel(r.due_date)) : 'in the list now') + '</div></div>'
          + '<div class="sd-btns">' + g.RequestEdit.btn('noga_requests', r.id) + ' <button type="button" class="secondary" data-sd-del="' + esc(r.id) + '">Delete</button></div></div>';
      }).join('');
    card.onclick = function (e) {
      var nav = e.target.closest('[data-sd-nav]'), day = e.target.closest('[data-sd-day]'), del = e.target.closest('[data-sd-del]');
      if (nav) { view = new Date(view.getFullYear(), view.getMonth() + Number(nav.getAttribute('data-sd-nav')), 1); calendar(card, sb, rows, processingKinds, reload); }
      else if (day) { sel = day.getAttribute('data-sd-day'); calendar(card, sb, rows, processingKinds, reload); }
      else if (del) {
        var r = dated.filter(function (x) { return String(x.id) === del.getAttribute('data-sd-del'); })[0];
        if (!r || !g.confirm('Delete the scheduled task for ' + r.animal_id + '?')) return;
        sb.from('noga_requests').delete().eq('id', r.id).eq('done', false).then(function (res) {
          if (res.error) g.alert('Could not delete: ' + res.error.message);
          reload();
        }, function () { g.alert('Could not delete (no connection). Try again.'); });
      }
    };
  }
  // The row above the calendar: what is coming tomorrow, so it can be prepared. Treatment course doses are included (Welfare list).
  function tomorrow(el, rows, doses, processingKinds) {
    if (!el) return;
    var L = g.LDHLogic, esc = g.OpsCore.esc, iso = L.addDaysISO(L.localISO(new Date()), 1);
    var items = (rows || []).filter(function (r) { return r.due_date === iso && !r.done; }).map(function (r) {
      return { col: processingKinds.indexOf(r.task) > -1 ? 'processing' : 'welfare', id: r.animal_id, what: L.MISC_TASK_LABELS[r.task] || r.task, where: r.location };
    }).concat((doses || []).filter(function (d) { return d.due_date === iso && !d.done_at; }).map(function (d) {
      return { col: 'welfare', id: d.animal_id, what: d.treatment + (d.slot_label ? ' (' + d.slot_label + ')' : ''), where: d.location };
    }));
    el.innerHTML = '<b>Tomorrow, ' + esc(L.dueLabel(iso)) + '</b>' + (items.length ? ['welfare', 'processing'].map(function (col) {
      var mine = items.filter(function (i) { return i.col === col; });
      return mine.length ? '<div class="sd-tm"><span class="sd-chip ' + col + '">' + (col === 'welfare' ? 'Welfare' : 'Processing') + ' nurse</span>'
        + mine.map(function (i) { return '<span class="sd-item"><b>' + esc(i.id) + '</b> ' + esc(i.what) + (i.where ? ' · ' + esc(i.where) : '') + '</span>'; }).join('') + '</div>' : '';
    }).join('') : ' <span class="sd-sub">nothing scheduled</span>');
  }
  g.Scheduled = { render: render, calendar: calendar, tomorrow: tomorrow };
})(window);
