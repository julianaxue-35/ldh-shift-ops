/* LDH Shift Ops — pure logic (no DOM, no network).
   Browser: global LDHLogic. Node: module.exports (for unit tests). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LDHLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const HOUR = 3600 * 1000, MIN = 60 * 1000;

  const TIER_LABELS = { red_flag: 'Emergency', urgent: 'Urgent', routine: 'Request checks' };
  const TIER_TARGETS = { red_flag: 'within 2–4 h', urgent: 'within 12–24 h', routine: 'within 24–48 h' };
  const EMERGENCY_SIGNS = [
    { key: 'not_eating_48h', label: 'Not eating > 48 hours' },
    { key: 'not_urinating_36h', label: 'Not urinating > 36 hours' },
    { key: 'bleeding_wound', label: "Bleeding wound (large cut / can't stop the bleeding)" },
    { key: 'not_defecated_72h', label: 'Not defecated > 72 hours' },
    { key: 'vomited_multiple', label: 'Vomited multiple piles' }
  ];
  // 2026-10-15: urgent cat-birthing flag. The chosen reason is stored in red_flags (so the case is Red flag tier,
  // like any emergency sign) but is NOT shown as a tick-box in the general emergency list.
  const BIRTHING_SIGNS = [
    { key: 'birth_neonates', label: 'Dying / non-thriving neonates' },
    { key: 'birth_discharge', label: 'Abnormal discharge from birthing' },
    { key: 'birth_mum_distress', label: 'Mum in distress — open-mouth breathing / vocalising' }
  ];
  // Miscellaneous tasks for the Welfare nurse (the old "NO-GA required" list). Keys are what noga_requests.task stores.
  const MISC_TASK_LABELS = { dispense: 'Dispense medication', blood: 'Blood test', ear_swab: 'Ear swab', fiv_test: 'FIV test', ivft: 'Cat in fluids (IVFT)',
    microchip: 'Microchip', uv: 'UV lamp check', treatment: 'Treatment check / due', tail_bandage: 'Tail bandage', urine_collection: 'Urine collection', triple_test: 'Triple test', med_label: 'Medication label to make', med_chart: 'Medication chart to print', other: 'Other' };
  // 2026-10-16: a nurse finishes a task (FIV test, bloods...) and sends the result back to the vets. It lands on the
  // vet board as an ordinary 'shelter' request: "Within 2 hours" = Emergency column, "Within 12-24 hours" = Urgent column.
  const BACK_ACTIONS = { interpret: 'Interpret results', upload: 'Upload results to ShelterMate', other: 'Other (see comment)' };
  const BACK_WINDOWS = { '2h': 'Within 2–4 hours', '12_24h': 'Within 12–24 hours' };
  function returnedResultTask(o) {
    const act = BACK_ACTIONS[o.action] || BACK_ACTIONS.other;
    return {
      title: o.animalId, location: o.location, location_detail: o.locationDetail || null,
      shift: 'sick_injured', type: 'shelter', urgency: o.window === '2h' ? 'red_flag' : 'urgent', red_flags: [],
      needs_medication: false, sm_number: null, condition: null, done: false,
      problem: 'Result back from nurse — ' + o.taskLabel + ': ' + o.result + '. Vet to: ' + act.charAt(0).toLowerCase() + act.slice(1) + '.'
    };
  }
  // A nurse asks a vet to do something (not a result coming back): lands on the vet board as an ordinary shelter request.
  function nurseAskTask(o) {
    const act = BACK_ACTIONS[o.action] || BACK_ACTIONS.other;
    return {
      title: o.animalId, location: o.location, location_detail: o.locationDetail || null,
      shift: 'sick_injured', type: 'shelter', urgency: o.window === '2h' ? 'red_flag' : 'urgent', red_flags: [],
      needs_medication: false, sm_number: null, condition: null, done: false,
      problem: 'Task for vets from nurse \u2014 ' + o.text.replace(/[.\s]+$/, '') + '.' + (o.action && o.action !== 'other' ? ' Vet to: ' + act.charAt(0).toLowerCase() + act.slice(1) + '.' : '') + (o.initials ? ' (sent by ' + o.initials + ')' : '')
    };
  }
  // How many nurse results have been added to this case (a second send-back to an already-open case appends to
  // its problem text, so the vets page uses this count — not just the id — to notice something new).
  function returnedResultCount(t) {
    return t && t.type === 'shelter' && t.problem ? (String(t.problem).match(/Result back from nurse/g) || []).length : 0;
  }
  const RED_FLAGS = EMERGENCY_SIGNS;   // alias: older callers (tierFromFlags users) keep working
  // Old records keep their old keys; they must still display.
  const LEGACY_SIGN_LABELS = { not_eating: 'Not eating', laboured_breathing: 'Laboured breathing', bleeding: 'Bleeding',
    cant_stand: "Can't stand / collapsed", repeated_vomiting: 'Repeated vomiting' };
  function signLabel(key) {
    const f = EMERGENCY_SIGNS.find(s => s.key === key) || BIRTHING_SIGNS.find(s => s.key === key);
    if (f) return f.label;
    return Object.prototype.hasOwnProperty.call(LEGACY_SIGN_LABELS, key) ? LEGACY_SIGN_LABELS[key] : key;
  }
  const LOCATIONS = ['Cat Room 1', 'Cat Room 2', 'Cat Room 3', 'Adoption 1', 'Adoption 2', 'FIR Room',
    'Cat Isolation ward', 'Pound 1', 'Pound 2', 'Pound 3', 'Pound 4', 'Dog transport', 'Cat transport', 'Rabbit Room', 'Pathway', 'Offsite', 'Vet clinic', 'Office'];   // Office: admin / paperwork requests (e.g. vet histories)
  // 'Pathway' = foster requests (default room for foster type, 2026-10-09). It has no cages, so like Offsite
  // it is never a heat-map space and never an "unmapped space" warning.
  const OFFSITE_NAMES = ['Offsite', 'Pathway', 'Vet clinic', 'Office'];   // not a heat-map space; never an "unmapped space" warning

  // Reported SIGNS staff can flag, grouped by body system (1 Nov 2026). Order is the display order (and the chart colour order).
  const SIGN_GROUPS = [
    { key: 'respiratory', label: 'Respiratory signs', examples: 'sneezing, nasal/eye discharge, coughing (incl. honking cough), retching after coughing, laboured/open-mouth/noisy breathing' },
    { key: 'gi', label: 'GI signs (incl. mouth)', examples: 'vomiting, diarrhoea, blood/mucus in stool, straining, no stool for 3 days; drooling, pawing at mouth, dropping food, mouth ulcers, bad breath' },
    { key: 'urinary', label: 'Urinary signs', examples: 'inappropriate elimination, blood spots in litter tray, frequent/infrequent urination, not urinating, straining or crying in tray, genital licking' },
    { key: 'skin', label: 'Skin signs', examples: 'lesions, itchiness, hair loss, scabs, redness, ringworm-like circles, fleas/parasites seen' },
    { key: 'msk', label: 'MSK signs', examples: 'limping, not walking normally, stiffness, reluctant to jump, swollen joints' },
    { key: 'neuro', label: 'Neurological signs', examples: 'tremors, seizures, head tilt, circling, wobbling, bumping into things, facial twitching' },
    { key: 'eyes', label: 'Eye signs', examples: 'discharge, squinting, redness, cloudy eye, third eyelid showing, swelling' },
    { key: 'ears', label: 'Ear signs', examples: 'head shaking, scratching, discharge, smell, head tilt, swelling' },
    { key: 'wounds_pain_swelling', label: 'Wounds / pain / swelling', examples: 'bite wounds, abscess, lumps, swollen limbs, painful belly, bleeding, bruising, petechiae' },
    { key: 'neonatal', label: 'Kitten / puppy (neonatal) signs', examples: 'fading, not nursing, cold, crying constantly' },
    { key: 'other', label: 'Other', examples: 'anything else, incl. lethargy, weight loss, "not right"' }
  ];
  const SIGN_KEYS = SIGN_GROUPS.map(g => g.key);
  // Old single-condition keys stay valid in stored rows (never rewritten); at READ time they fold into a group.
  const LEGACY_GROUP = { cat_flu: 'respiratory', kennel_cough: 'respiratory', vomiting: 'gi', diarrhoea: 'gi',
    eye_condition: 'eyes', skin_condition: 'skin', wounds_injury: 'wounds_pain_swelling', other: 'other' };
  const CONDITION_LABELS = {
    respiratory: 'Respiratory signs', gi: 'GI signs', urinary: 'Urinary signs', skin: 'Skin signs', msk: 'MSK signs',
    neuro: 'Neurological signs', eyes: 'Eye signs', ears: 'Ear signs', wounds_pain_swelling: 'Wounds / pain / swelling',
    neonatal: 'Kitten / puppy signs',
    cat_flu: 'Cat flu (URI)', kennel_cough: 'Kennel cough', diarrhoea: 'Diarrhoea / GI upset', vomiting: 'Vomiting',
    eye_condition: 'Eye condition', skin_condition: 'Skin condition', wounds_injury: 'Wounds / injury / trauma',
    other: 'Other', none: 'None flagged'
  };
  function groupOf(key) { return Object.prototype.hasOwnProperty.call(LEGACY_GROUP, key) ? LEGACY_GROUP[key] : key; }
  // The sign groups of a flagged row: `conditions` if a non-empty array, else the old single `condition`; folded and de-duplicated.
  function conditionsOf(row) {
    const raw = row && Array.isArray(row.conditions) && row.conditions.length ? row.conditions : (row && row.condition ? [row.condition] : []);
    return Array.from(new Set(raw.filter(Boolean).map(groupOf)));
  }
  // The key earliest in group order (unknown keys after the known ones); null when there are none.
  function primaryCondition(keys) {
    let best = null, bestRank = Infinity;
    (keys || []).forEach(k => {
      const i = SIGN_KEYS.indexOf(groupOf(k));
      const r = i < 0 ? SIGN_KEYS.length : i;
      if (r < bestRank) { best = k; bestRank = r; }
    });
    return best;
  }
  // FORM display order only (SIGN_GROUPS order stays the colour / primary-condition / SQL order). Respiratory, GI and
  // wounds/pain/swelling are always first; the rest follow how often staff reported them; Other is always last.
  const SIGN_FORM_TOP = ['respiratory', 'gi', 'wounds_pain_swelling'];
  function countSignGroups(rows) {
    const out = {};
    SIGN_KEYS.forEach(k => { out[k] = 0; });
    (rows || []).forEach(r => conditionsOf(r).forEach(k => { if (k in out) out[k]++; }));
    return out;
  }
  function orderSignGroups(counts) {
    const c = counts || {}, n = k => Number(c[k]) || 0, by = k => SIGN_GROUPS.find(g => g.key === k);
    const rest = SIGN_KEYS.filter(k => !SIGN_FORM_TOP.includes(k) && k !== 'other')
      .map((k, i) => ({ k, i })).sort((a, b) => n(b.k) - n(a.k) || a.i - b.i).map(x => x.k);
    return SIGN_FORM_TOP.concat(rest, ['other']).map(by);
  }
  const groupLabels = keys => keys.map(k => CONDITION_LABELS[k] || k).join(', ');

  function tierFromFlags(flags) { return Array.isArray(flags) && flags.length ? 'red_flag' : 'routine'; }
  // Staff can pick how urgent a case is; emergency signs can only raise it, never lower it.
  const PICK_RANK = { routine: 0, urgent: 1, red_flag: 2 };
  function pickTier(chosen, flags) {
    const a = normTier(chosen), b = tierFromFlags(flags);
    return PICK_RANK[a] >= PICK_RANK[b] ? a : b;
  }
  function normTier(t) { return t === 'soon' ? 'urgent' : (TIER_LABELS[t] ? t : 'routine'); }

  function fmtDuration(ms) {
    const m = Math.floor(Math.abs(ms) / MIN);
    const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    if (d) return d + 'd ' + h + 'h';
    if (h) return h + 'h ' + mm + 'm';
    return mm + 'm';
  }

  function statusOf(task, now) {
    const tier = normTier(task.urgency);
    if (task.done || task.claimed_at) {
      return { tier, level: 'seen', dueAt: null, label: task.claimed_at ? 'claimed' : 'done' };
    }
    const created = new Date(task.created_at).getTime();
    const elapsed = now - created;
    let dueAt, level;
    if (tier === 'red_flag') {
      dueAt = created + 2 * HOUR;
      level = now >= dueAt ? 'red' : (dueAt - now <= 30 * MIN ? 'amber' : 'ok');
    } else if (tier === 'urgent') {
      dueAt = created + 24 * HOUR;
      level = elapsed >= 24 * HOUR ? 'red' : (elapsed >= 12 * HOUR ? 'amber' : 'ok');
    } else {
      dueAt = created + 48 * HOUR;
      level = elapsed >= 48 * HOUR ? 'red' : (elapsed >= 24 * HOUR ? 'amber' : 'ok');
    }
    const label = now >= dueAt ? 'overdue ' + fmtDuration(now - dueAt) : fmtDuration(dueAt - now) + ' left';
    return { tier, level, dueAt, label };
  }

  const LEVEL_RANK = { red: 0, amber: 1, ok: 2, seen: 3 };
  const TIER_RANK = { red_flag: 0, urgent: 1, routine: 2 };
  function sortQueue(tasks, now) {
    return tasks.slice().sort((a, b) => {
      const sa = statusOf(a, now), sb = statusOf(b, now);
      // Highest tier first (Red flag, Urgent, Routine); inside a tier, overdue before amber before ok,
      // picked-up/done last; then oldest first. (Juliana's rule, 2026-09-21.)
      return TIER_RANK[sa.tier] - TIER_RANK[sb.tier]
        || LEVEL_RANK[sa.level] - LEVEL_RANK[sb.level]
        || new Date(a.created_at) - new Date(b.created_at);
    });
  }

  function stageOf(task, now) {
    if (task.done) return 'completed';
    if (task.needs_medication && task.vet_done_at) return 'waiting_medication';
    if (task.claimed_at) return 'picked_up';
    return 'flagged';
  }

  // Only tasks actually submitted through the dashboard's own flag form belong
  // in the case queue. Every animal on today's offline-tool list also lands in
  // `tasks` (so the completion donut can show "X of Y done"), but the sync
  // never sets `type` — it keeps the column default 'check_recheck' — while
  // the flag form always sends one of shelter/foster/rescue/medication. That
  // difference is what tells a real request apart from a routine list entry
  // (2026-09-26: she found synced-but-never-flagged animals piling up in the
  // "Request checks" column — they must stay out of the queue, but keep
  // counting toward the donut/progress numbers, which read TASKS directly).
  function isRequest(t) { return t.type !== 'check_recheck'; }
  // A request the shelter staff sent on the staff form: not a scheduled check, and not one of the board's own system-written tasks
  // (a nurse's task for the vets, a result sent back by a nurse, a Behaviour team request).
  const NOT_STAFF_PROBLEM = /^\s*(Task for vets from nurse|Result back from nurse|Behaviour team request)/i;
  function isStaffRequest(t) { return isRequest(t) && !NOT_STAFF_PROBLEM.test(String(t.problem || '')); }
  // The "shelter check requests" ring: requests raised by staff (not the routine list checks) that were completed today or
  // are still open and were raised today; `older` = open ones raised on earlier days (still waiting, not in today's count).
  function requestRing(tasks, now) {
    const reqs = (tasks || []).filter(isRequest);
    const today = todayTasks(reqs, now);
    return { done: today.filter(t => t.done).length, total: today.length, older: carriedOver(reqs, now).length };
  }
  function caseList(tasks, now) {
    const requests = tasks.filter(isRequest);
    const doneAt = (t) => new Date(t.completed_at || t.created_at).getTime();
    const open = sortQueue(requests.filter(t => !t.done), now);
    const completed = requests.filter(t => t.done && now - doneAt(t) <= 24 * HOUR).sort((a, b) => doneAt(b) - doneAt(a));
    return { open, completed };
  }

  /* ---------- Shelter board (2026-10-09) ----------
     The board groups flagged cases by ROOM, in the order shelter staff walk it. A case's location text can
     arrive in several spellings (the dashboard form writes "Cat Room 1 / 12"; the offline tools and booking
     sheets say "CR1-12", "CR1/12", "RR-1", "Rabbit Room - 1"), so boardRoomOf() reads all of them. */
  const BOARD_ROOMS = [
    { code: 'CR1', db: 'Cat Room 1', grp: 'Cats', aliases: ['cr1', 'catroom1'] },
    { code: 'CR2', db: 'Cat Room 2', grp: 'Cats', aliases: ['cr2', 'catroom2'] },
    { code: 'CA1', db: 'Adoption 1', grp: 'Cats', aliases: ['ca1', 'adoption1'] },
    { code: 'CA2', db: 'Adoption 2', grp: 'Cats', aliases: ['ca2', 'adoption2'] },
    { code: 'FIR', db: 'FIR Room', grp: 'Cats', aliases: ['fir', 'firroom'] },
    { code: 'CR3', db: 'Cat Room 3', grp: 'Cats', aliases: ['cr3', 'catroom3'] },
    { code: 'ISO', db: 'Cat Isolation ward', grp: 'Cats', aliases: ['iso', 'isolation', 'catisolation', 'catisolationward'] },
    { code: 'CTRANSPORT', db: 'Cat transport', grp: 'Transport & Pounds', aliases: ['cattransport', 'cattransportvan'] },
    { code: 'DTRANSPORT', db: 'Dog transport', grp: 'Transport & Pounds', aliases: ['dogtransport', 'dogtransportvan'] },
    { code: 'TRANSPORT', db: 'Transport', grp: 'Transport & Pounds', aliases: ['transport'] },   // older flags with no species; only shown when it has animals
    { code: 'P1', db: 'Pound 1', grp: 'Transport & Pounds', aliases: ['p1', 'pound1'] },
    { code: 'P2', db: 'Pound 2', grp: 'Transport & Pounds', aliases: ['p2', 'pound2'] },
    { code: 'P3', db: 'Pound 3', grp: 'Transport & Pounds', aliases: ['p3', 'pound3'] },
    { code: 'P4', db: 'Pound 4', grp: 'Transport & Pounds', aliases: ['p4', 'pound4'] },
    { code: 'RABBIT', db: 'Rabbit Room', grp: 'Other', aliases: ['rr', 'rabbitroom', 'rabbit', 'rabbits'] },
    { code: 'PATHWAY', db: 'Pathway', grp: 'Other', aliases: ['pathway', 'pathways', 'foster'] },
    { code: 'VETCLINIC', db: 'Vet clinic', grp: 'Other', aliases: ['vetclinic', 'clinic'] },
    { code: 'OFFICE', db: 'Office', grp: 'Other', aliases: ['office'] },
    { code: 'OTHER', db: null, grp: 'Other', aliases: [] }
  ];
  function boardRoomOf(location) {
    const raw = String(location || '').trim();
    if (!raw) return { code: 'OTHER', pen: '' };
    const head = raw.split('—')[0].trim();                       // "Offsite — foster name" -> "Offsite"
    const m = head.match(/^(.*?)\s*[\/–-]\s*(\d+[A-Za-z]?)\s*$/);   // "<room> / <pen>", "CR1-30", "RR-1"
    const roomText = (m ? m[1] : head).toLowerCase().replace(/[^a-z0-9]/g, '');
    const pen = m ? m[2] : '';
    const hit = BOARD_ROOMS.find(r => r.aliases.includes(roomText));
    if (hit) return { code: hit.code, pen };
    const sp = !m && head.match(/^(.*\S)\s+(\d+[A-Za-z]?)$/);                 // "rr 4", "CR1 30" (no dash)
    if (sp) {
      const h2 = BOARD_ROOMS.find(r => r.aliases.includes(sp[1].toLowerCase().replace(/[^a-z0-9]/g, '')));
      if (h2) return { code: h2.code, pen: sp[2] };
    }
    return { code: 'OTHER', pen: pen || raw };
  }
  // "Flagged before" (2026-10-09): earlier flags for the same animal ID, newest first, from the flag_history
  // log (last 3 months only). The flag being shown right now is left out — its own log line has the same time
  // as the case's created_at — so only genuinely EARLIER flags count.
  const FLAG_HISTORY_DAYS = 92;
  function flagsBefore(history, task, now) {
    const cutoff = (now || Date.now()) - FLAG_HISTORY_DAYS * 86400000;
    const here = new Date(task.created_at).getTime();
    return (history || [])
      .filter(h => h.title === task.title)
      .filter(h => { const at = new Date(h.flagged_at).getTime(); return at >= cutoff && at < here - 1000; })
      .sort((a, b) => new Date(b.flagged_at) - new Date(a.flagged_at));
  }
  // "Flagged before 2× — 28 Sep: vomiting · 14 Sep: sneezing" (newest 3 shown, rest counted)
  function flagHistoryText(entries) {
    if (!entries || !entries.length) return '';
    const day = h => new Date(h.flagged_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
    const shown = entries.slice(0, 3).map(h => day(h) + (flagReason(h) ? ': ' + flagReason(h) : '')).join(' · ');
    return 'Flagged before ' + entries.length + '× — ' + shown + (entries.length > 3 ? ' · +' + (entries.length - 3) + ' more' : '');
  }
  // 2026-10-19: every reason an animal was flagged for in this pen: the first flag, then any added later by other staff.
  function reasonText(r) {
    const parts = [];
    const groups = conditionsOf(r);
    if (groups.length) parts.push(groupLabels(groups));
    if (r.problem && String(r.problem).trim()) parts.push(String(r.problem).trim());
    if (Array.isArray(r.red_flags) && r.red_flags.length) parts.push('signs: ' + r.red_flags.map(signLabel).join(', '));
    return parts.join(' \u2014 ');
  }
  function reasonsOf(t) {
    const out = [{ text: reasonText(t), at: t.created_at, by: '', extra: false }];
    (Array.isArray(t.extra_reasons) ? t.extra_reasons : []).forEach(x => out.push({ text: reasonText(x), at: x.at, by: x.by || '', extra: true }));
    return out;
  }
  // The update that adds one more reason to an open case: signs are combined and urgency only ever goes up.
  function mergeReason(task, entry) {
    const flags = Array.from(new Set((task.red_flags || []).concat(entry.red_flags || [])));
    const rank = { routine: 0, urgent: 1, red_flag: 2 };
    const a = normTier(task.urgency), b = pickTier(entry.urgency, entry.red_flags || []);
    // Union of the RAW stored keys (old rows are never rewritten); counting folds them through groupOf.
    const rawKeys = r => Array.isArray(r.conditions) && r.conditions.length ? r.conditions : (r.condition ? [r.condition] : []);
    const union = Array.from(new Set(rawKeys(task).concat(rawKeys(entry))));
    return {
      conditions: union,
      condition: primaryCondition(union),
      extra_reasons: (Array.isArray(task.extra_reasons) ? task.extra_reasons : []).concat([entry]),
      red_flags: flags,
      urgency: rank[a] >= rank[b] ? a : b
    };
  }
  function flagReason(h) { return (h.reason && String(h.reason).trim()) || groupLabels(conditionsOf(h)); }

  // 2026-10-17: Animal history lookup. Everything flagged for an animal in the last 3 months (FLAG_HISTORY_DAYS): the
  // case rows (problem, treatment, plan, vet note) plus any flag-log line whose case row no longer exists. Routine
  // list entries (check_recheck) are not flags, so they are left out. IDs match ignoring case and spaces.
  function normId(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }
  function animalHistory(tasks, log, query, now) {
    const q = normId(query);
    if (!q) return [];
    const at = now || Date.now(), cutoff = at - FLAG_HISTORY_DAYS * 86400000;
    const inRange = iso => { const t = new Date(iso).getTime(); return t >= cutoff && t <= at + 60000; };
    const rows = (tasks || []).filter(t => isRequest(t) && normId(t.title).includes(q) && inRange(t.created_at))
      .map(t => ({ id: t.id, title: t.title, flagged_at: t.created_at, location: t.location, location_detail: t.location_detail, type: t.type,
        condition: t.condition, conditions: t.conditions, problem: t.problem, red_flags: t.red_flags || [], stage: stageOf(t, at), completed_at: t.completed_at,
        note: t.note, treatment: t.treatment, plan: t.plan, needs_medication: !!t.needs_medication, med_done_by: t.med_done_by }));
    const haveTask = new Set(rows.map(r => r.id));
    const logged = (log || []).filter(h => !haveTask.has(h.task_id) && normId(h.title).includes(q) && inRange(h.flagged_at))
      .map(h => ({ id: 'log-' + h.task_id + '-' + h.flagged_at, title: h.title, flagged_at: h.flagged_at, location: h.location, condition: h.condition, conditions: h.conditions,
        problem: flagReason(h) || null, red_flags: [], fromLogOnly: true }));
    return rows.concat(logged).sort((a, b) => new Date(b.flagged_at) - new Date(a.flagged_at));
  }

  // Staff-facing stage for the board: waiting / seen (vet has it and a plan may be written) / meds / done.
  function boardStage(task, now) {
    const st = stageOf(task, now);
    if (st === 'completed') return 'done';
    if (st === 'waiting_medication') return 'meds';
    if (st === 'picked_up') return 'seen';
    return 'wait';
  }

  function medCopyText(t) {
    const off = OFFSITE_NAMES.includes(t.location);
    const loc = off ? (t.location_detail ? t.location + ' — ' + t.location_detail : t.location) : t.location;
    return `${t.title} | SM ${t.sm_number || '—'} | ${loc}\n${t.med_label || ''}`;
  }

  function localISO(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDaysISO(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    return localISO(new Date(y, m - 1, d + n));
  }
  function doseSlots(startISO, timesPerDay, days) {
    const out = [];
    for (let day = 1; day <= days; day++) {
      for (let slot = 1; slot <= timesPerDay; slot++) {
        out.push({ day_no: day, slot_no: slot, due_date: addDaysISO(startISO, day - 1) });
      }
    }
    return out;
  }
  const SLOT_NAMES = { 1: ['Daily'], 2: ['AM', 'PM'], 3: ['Morning', 'Midday', 'Evening'], 4: ['Early AM', 'Late AM', 'Afternoon', 'Evening'] };
  function slotLabel(timesPerDay, slot) { return (SLOT_NAMES[timesPerDay] || [])[slot - 1] || ('Dose ' + slot); }
  function doseLevel(dose, todayISO) {
    if (dose.done_at) return 'done';
    if (dose.due_date < todayISO) return 'overdue';
    if (dose.due_date === todayISO) return 'due';
    return 'later';
  }
  function courseProgress(doses) {
    return { done: doses.filter(d => d.done_at).length, total: doses.length };
  }

  // 2026-09-30: nurse requests widened past vaccination-only (FIV test, blood
  // test, microchip too — see `kind`), and the old fixed "2 hours from
  // arrival" clock became a per-request choice (`due_window`). 'today' is
  // an absolute end-of-day deadline (device-local midnight), not a duration
  // from arrival, so it needs its own branch; '24_48h' mirrors the existing
  // "routine" task tier elsewhere in this file (amber at 24h, red at 48h)
  // for the same vocabulary across the dashboard. Old rows with no
  // `due_window` (or callers not yet passing one) default to '2h', the
  // original behaviour.
  function nurseRequestStatus(req, now) {
    if (req.done_count >= req.animal_count) return { level: 'done', label: 'complete' };
    const arrivedAt = new Date(req.arrived_at).getTime();
    const elapsed = now - arrivedAt;
    const win = req.due_window || '2h';
    let dueAt, level;
    if (win === 'today') {
      // Anchored on arrival, NOT on `now` — a due-by-midnight instant must
      // stay fixed once computed. Deriving it from `now` instead would keep
      // recomputing "midnight of tomorrow relative to whenever this is next
      // checked", which can never actually go overdue (caught by testing
      // the after-midnight case directly, not assumed).
      dueAt = windowStart('today', arrivedAt + 24 * HOUR).getTime();   // midnight at the end of the arrival day
      level = now >= dueAt ? 'red' : (dueAt - now <= 2 * HOUR ? 'amber' : 'ok');
    } else if (win === '24_48h') {
      dueAt = arrivedAt + 48 * HOUR;
      level = elapsed >= 48 * HOUR ? 'red' : (elapsed >= 24 * HOUR ? 'amber' : 'ok');
    } else {
      dueAt = arrivedAt + 2 * HOUR;
      level = now >= dueAt ? 'red' : (dueAt - now <= 30 * MIN ? 'amber' : 'ok');
    }
    return { level, dueAt, label: now >= dueAt ? 'overdue ' + fmtDuration(now - dueAt) : fmtDuration(dueAt - now) + ' left' };
  }

  // Scheduled arrival (2026-09-26): a request logged ahead of time
  // (arrived_at still null, expected_at in the future) shows a countdown TO
  // arrival instead of nurseRequestStatus's "time left" — that clock
  // only starts once someone marks it arrived. Past the expected time with
  // nobody confirming arrival, it goes to a red "overdue arrival" state
  // (her call: never auto-starts the vaccinate clock on its own).
  const ARRIVAL_WARNING_WINDOW = 15 * MIN;
  function arrivalStatus(req, now) {
    if (req.arrived_at) return null;
    const expAt = new Date(req.expected_at).getTime();
    if (now >= expAt) return { level: 'red', label: 'overdue arrival by ' + fmtDuration(now - expAt), overdue: true };
    const level = expAt - now <= ARRIVAL_WARNING_WINDOW ? 'amber' : 'ok';
    return { level, label: 'arriving in ' + fmtDuration(expAt - now), overdue: false };
  }
  // True exactly while a scheduled (not-yet-arrived) request is within the
  // warning window before its expected time — the moment nurses.html should
  // show the banner + ding, once per request (caller tracks "already warned").
  function needsArrivalWarning(req, now) {
    if (req.arrived_at || !req.expected_at) return false;
    const msLeft = new Date(req.expected_at).getTime() - now;
    return msLeft > 0 && msLeft <= ARRIVAL_WARNING_WINDOW;
  }

  // Counts of each reported condition for a set of flagged tasks, plus a per-space breakdown of the flagged ones.
  function summariseConditions(rows) {
    const counts = {};
    SIGN_KEYS.forEach(k => { counts[k] = 0; });
    counts.none = 0;   // last, so exports list "None flagged" after the signs
    rows.forEach(t => {
      const known = conditionsOf(t).filter(k => SIGN_KEYS.includes(k));
      if (!known.length) counts.none++; else known.forEach(k => { counts[k]++; });
    });
    const flagged = rows.filter(t => conditionsOf(t).length).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const byLocation = {};
    flagged.forEach(t => {
      const loc = t.location || '(no location)';
      byLocation[loc] = byLocation[loc] || {};
      conditionsOf(t).forEach(k => { byLocation[loc][k] = (byLocation[loc][k] || 0) + 1; });
    });
    return { counts, flagged, byLocation, flaggedTotal: flagged.length, total: rows.length };
  }

  // Cat transport and Dog transport are two choices on the flag form but ONE heat-map space ('Transport' in the locations table, 10 cages)
  const SUB_SPACES = { 'Dog transport': 'Transport', 'Cat transport': 'Transport' };
  function spaceOf(location) { const sp = String(location || '').split('/')[0].trim(); return SUB_SPACES[sp.replace(/^./, c => c.toUpperCase()).replace(/\s+TRANSPORT$/i, ' transport')] || sp; }

  // Australian seasons (a shelter's year follows them): Summer Dec-Feb, Autumn Mar-May, Winter Jun-Aug, Spring Sep-Nov.
  function seasonName(now) { const m = new Date(now).getMonth(); return m === 11 || m < 2 ? 'Summer' : m < 5 ? 'Autumn' : m < 8 ? 'Winter' : 'Spring'; }
  function windowStart(key, now) {
    const d = new Date(now);
    if (key === 'today') { d.setHours(0, 0, 0, 0); return d; }
    if (key === 'week') return weekStartMonday(now);
    if (key === 'month') return new Date(d.getFullYear(), d.getMonth(), 1);
    if (key === 'quarter') return windowStart('season', now);   // 2026-10-28: the "quarter" window is now the season (Summer Dec-Feb ...), which is what matters in a shelter
    if (key === 'year') return new Date(d.getFullYear(), 0, 1);
    if (key === 'season') { const m = d.getMonth(); return m >= 8 ? new Date(d.getFullYear(), m >= 11 ? 11 : m >= 8 ? 8 : 5, 1) : m >= 5 ? new Date(d.getFullYear(), 5, 1) : m >= 2 ? new Date(d.getFullYear(), 2, 1) : new Date(d.getFullYear() - 1, 11, 1); }
    const days = { '3d': 3, '7d': 7, '30d': 30 }[key] || 3;
    return new Date(now - days * 24 * HOUR);
  }

  // Earliest date the period totals need: the start of the year, or of the current season if that began last December.
  function statsSince(now) { return new Date(Math.min(windowStart('year', now).getTime(), windowStart('season', now).getTime())); }
  // 2026-09-29: the shift-progress rings/cards (index.html, vets.html) read
  // `tasks` directly with no date scoping at all — a row lives forever unless
  // someone deletes it (see feedback that the dashboard "never restarts").
  // Fix without touching the DB: a task still counts toward today's total
  // while it's open (an unresolved case shouldn't vanish at midnight), but a
  // COMPLETED task only counts once — on the day it was actually completed —
  // so yesterday's finished cases age out of today's ring instead of
  // inflating it forever. `now` is the caller's own Date.now()/local clock,
  // matching every other "today" in this codebase (device-local, not UTC).
  function todayTasks(tasks, now) {
    const start = windowStart('today', now).getTime();
    const by = new Map();
    tasks.forEach(t => {
      if (isTestAnimal(t.title)) return;   // TEST1, TEST 2 ... are practice animals: never counted
      // 2026-10-16: counts were ~80 for Sick & Injured because every unfinished row from EARLIER days stayed in
      // today's total forever. Now a task is "today's" only if it was completed today, or is still open AND
      // was added today. Older unfinished rows are reported separately (carriedOver) instead.
      const stamp = t.done ? new Date(t.completed_at || t.created_at).getTime() : new Date(t.created_at).getTime();
      if (!(stamp >= start)) return;
      // One animal = one check per shift per day, however many rows it has (a different location spelling on a
      // second load, extra spaces or different capitalisation in the ID). A finished row wins over an open one.
      const k = animalKey(t), prev = by.get(k);
      if (!prev || (t.done && !prev.done)) by.set(k, t);
    });
    return Array.from(by.values());
  }
  // Practice animals ("TEST1", "test 2", "TEST-3"): staff use them to try the tools, so they are never counted in any total.
  function isTestAnimal(id) { return /^\s*TEST[\s_-]*\d+\s*$/i.test(String(id == null ? '' : id)); }
  // A staff request and a list check for the same animal are two separate logs, so the kind is part of the key.
  function animalKey(t) { return String(t.shift) + '|' + (isRequest(t) ? 'r' : 'l') + '|' + coreAnimalId(t.title); }
  // 2026-11-27: "1175342" and "1175342 vc2" are one animal. The shelter number or tag is what identifies it; notes typed beside it do not.
  function coreAnimalId(title) {
    const s = String(title || '').trim(), num = s.match(/\b\d{6,7}\b/);
    if (num) return num[0];
    const tag = s.match(/\b[A-Za-z]{3}\d{3}\b/);
    return (tag ? tag[0] : s.replace(/\s+/g, '')).toUpperCase();
  }
  // one number per day -> today / week / month / season / year, with the average per day that had any
  function countStats(rows, now) {
    const today = localDayKey(now), out = { today: (rows || []).filter(r => r.day === today).reduce((a, r) => a + Number(r.n), 0) };
    const starts = { week: localDayKey(weekStartMonday(now)), month: localDayKey(windowStart('month', now)), quarter: localDayKey(windowStart('quarter', now)), year: localDayKey(windowStart('year', now)) };
    Object.keys(starts).forEach(p => {
      const inP = (rows || []).filter(r => r.day >= starts[p] && r.day <= today && Number(r.n) > 0), total = inP.reduce((a, r) => a + Number(r.n), 0), days = new Set(inP.map(r => r.day)).size;
      out[p] = { total, days, avg: days ? round1(total / days) : 0 };
    });
    return out;
  }
  // The offline-tool list entries (Processing / Sick & Injured / Surgery rechecks) — what the check rings count. Staff requests are counted by requestRing.
  function listChecks(tasks) { return (tasks || []).filter(t => !isRequest(t)); }
  // Unfinished rows added before today — not in today's count, but still open (shown as "N older still open").
  function carriedOver(tasks, now) {
    const start = windowStart('today', now).getTime();
    const today = new Set(todayTasks(tasks, now).map(animalKey));
    const by = new Map();
    tasks.forEach(t => {
      if (isTestAnimal(t.title) || t.done || !(new Date(t.created_at).getTime() < start)) return;
      const k = animalKey(t);
      if (!today.has(k)) by.set(k, t);
    });
    return Array.from(by.values());
  }

  // Monthly/quarterly/yearly completed-count totals, for shelter staff to see
  // how much has actually been done beyond just today (2026-09-29 ask).
  // `rows` = completed tasks for the year so far ({shift, completed_at}) —
  // both index.html and stats.html already fetch (or can fetch) exactly this
  // shape, so the same rows can feed both the daily-progress fix above and
  // these period totals without a second query on either page.
  function periodTotals(rows, now) {
    const bounds = { month: windowStart('month', now).getTime(), quarter: windowStart('quarter', now).getTime(), year: windowStart('year', now).getTime() };
    const blank = () => ({ processing: 0, sick_injured: 0, surgery: 0, total: 0 });
    const out = { month: blank(), quarter: blank(), year: blank() };
    rows.forEach(r => {
      if (!r.completed_at || isTestAnimal(r.title)) return;
      const t = new Date(r.completed_at).getTime();
      ['month', 'quarter', 'year'].forEach(key => {
        if (t < bounds[key]) return;
        if (Object.prototype.hasOwnProperty.call(out[key], r.shift)) out[key][r.shift]++;
        out[key].total++;
      });
    });
    return out;
  }

  // ---- Nurse activity (2026-10-19): daily average of tasks completed, per nurse role, for the week / month / quarter /
  // year so far. `rows` = [{day:'YYYY-MM-DD', role:'welfare'|'processing', n}] (one row per day and role). The average is
  // per WORKING day (a day with at least one task done), so weekends and days off don't pull it down. No targets.
  function localDayKey(d) {
    const x = new Date(d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  }
  function weekStartMonday(now) {
    const d = new Date(now); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  }
  function nurseStats(rows, now) {
    const today = localDayKey(now);
    const starts = { week: localDayKey(weekStartMonday(now)), month: localDayKey(windowStart('month', now)), quarter: localDayKey(windowStart('quarter', now)), year: localDayKey(windowStart('year', now)) };
    const out = {};
    ['welfare', 'processing'].forEach(role => {
      const mine = (rows || []).filter(r => r.role === role && r.day <= today);
      const o = { today: mine.filter(r => r.day === today).reduce((a, r) => a + Number(r.n), 0) };
      Object.keys(starts).forEach(p => {
        const inP = mine.filter(r => r.day >= starts[p] && Number(r.n) > 0);
        const total = inP.reduce((a, r) => a + Number(r.n), 0);
        const days = new Set(inP.map(r => r.day)).size;
        o[p] = { total, days, avg: days ? round1(total / days) : 0 };
      });
      out[role] = o;
    });
    return out;
  }

  // ---- Behaviour team progress (2026-10-22): rows = [{day:'YYYY-MM-DD', cat:<kind of case>, n}] from the counts-only log of finished cases.
  // `cases` = every kind together; one entry per kind as well. Today, and week / month / quarter / year so far with the average per working day.
  function behaviourStats(rows, now) {
    const today = localDayKey(now);
    const starts = { week: localDayKey(weekStartMonday(now)), month: localDayKey(windowStart('month', now)), quarter: localDayKey(windowStart('quarter', now)), year: localDayKey(windowStart('year', now)) };
    const calc = keep => {
      const mine = (rows || []).filter(r => keep(r) && r.day <= today);
      const o = { today: mine.filter(r => r.day === today).reduce((a, r) => a + Number(r.n), 0) };
      Object.keys(starts).forEach(p => {
        const inP = mine.filter(r => r.day >= starts[p] && Number(r.n) > 0);
        const total = inP.reduce((a, r) => a + Number(r.n), 0), days = new Set(inP.map(r => r.day)).size;
        o[p] = { total, days, avg: days ? round1(total / days) : 0 };
      });
      return o;
    };
    const out = { cases: calc(() => true) };
    Object.keys(BEHAVIOUR_KINDS).forEach(k => { out[k] = calc(r => r.cat === k); });
    return out;
  }
  // ---- Admission AA progress (2026-10-19): rows = [{day:'YYYY-MM-DD', cat:'notes'|'charts'|'tasks', n}]. Totals for the week / month /
  // quarter / year so far, and the average per working day (a day with something completed). No targets.
  function aaStats(rows, now) {
    const today = localDayKey(now);
    const starts = { week: localDayKey(weekStartMonday(now)), month: localDayKey(windowStart('month', now)), quarter: localDayKey(windowStart('quarter', now)), year: localDayKey(windowStart('year', now)) };
    const out = {};
    ['notes', 'charts', 'tasks'].forEach(cat => {
      const mine = (rows || []).filter(r => r.cat === cat && r.day <= today);
      const o = { today: mine.filter(r => r.day === today).reduce((a, r) => a + Number(r.n), 0) };
      Object.keys(starts).forEach(p => {
        const inP = mine.filter(r => r.day >= starts[p] && Number(r.n) > 0);
        const total = inP.reduce((a, r) => a + Number(r.n), 0), days = new Set(inP.map(r => r.day)).size;
        o[p] = { total, days, avg: days ? round1(total / days) : 0 };
      });
      out[cat] = o;
    });
    return out;
  }

  // ---- Surgery breakdown (2026-10-19): cats / dogs / rabbits, routine (spey / castrate) vs non-routine (everything
  // else: amputation, dental ...), for the week / month / quarter / year so far. `rows` = [{done_at, species, routine}].
  function surgeryBreakdown(rows, now) {
    const starts = { week: weekStartMonday(now).getTime(), month: windowStart('month', now).getTime(), quarter: windowStart('quarter', now).getTime(), year: windowStart('year', now).getTime() };
    const blank = () => ({ cat: { routine: 0, other: 0 }, dog: { routine: 0, other: 0 }, rabbit: { routine: 0, other: 0 }, other: { routine: 0, other: 0 }, routine: 0, nonRoutine: 0, total: 0 });
    const out = { week: blank(), month: blank(), quarter: blank(), year: blank() };
    (rows || []).forEach(r => {
      const t = new Date(r.done_at).getTime();
      const sp = Object.prototype.hasOwnProperty.call(out.year, r.species) && ['cat', 'dog', 'rabbit'].includes(r.species) ? r.species : 'other';
      Object.keys(starts).forEach(p => {
        if (t < starts[p] || t > now + 60000) return;
        out[p][sp][r.routine ? 'routine' : 'other']++;
        out[p][r.routine ? 'routine' : 'nonRoutine']++;
        out[p].total++;
      });
    });
    return out;
  }

  // ---- Stats line graphs (2026-10-27): counts per day (or per month for the year) for the week / month / quarter / year so far ----
  // period: 'week' (Mon to today) | 'month' | 'quarter' | 'year' (by month). Returns { unit, keys, labels } oldest first.
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function timeBuckets(period, now) {
    const end = new Date(now), start = period === 'week' ? weekStartMonday(now) : windowStart(period, now);
    const keys = [], labels = [];
    if (period === 'year') {
      for (let m = 0; m <= end.getMonth(); m++) { keys.push(end.getFullYear() + '-' + String(m + 1).padStart(2, '0')); labels.push(MONTHS_SHORT[m]); }
      return { unit: 'month', keys, labels };
    }
    for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      keys.push(localDayKey(d));
      labels.push(period === 'week' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + d.getDate() : d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()]);
    }
    return { unit: 'day', keys, labels };
  }
  // How many of these dates (ISO strings) fall in each bucket; running = a running total instead of per-bucket counts.
  function bucketCounts(dates, buckets, running) {
    const idx = {}; buckets.keys.forEach((k, i) => { idx[k] = i; });
    const out = buckets.keys.map(() => 0);
    (dates || []).forEach(dt => {
      if (!dt) return;
      const d = new Date(dt), k = buckets.unit === 'month' ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') : localDayKey(d);
      if (Object.prototype.hasOwnProperty.call(idx, k)) out[idx[k]]++;
    });
    if (running) { let t = 0; return out.map(v => (t += v)); }
    return out;
  }

  // ---- Daily averages (2026-10-27) ----
  // Sick & Injured runs every day of the week; Processing runs Monday to Friday; Surgery runs Monday to Friday and not on public holidays.
  // Victorian public holidays (the days nothing is booked): add next year's here when it is published.
  const PUBLIC_HOLIDAYS = ['2026-01-01', '2026-01-26', '2026-03-09', '2026-04-03', '2026-04-04', '2026-04-05', '2026-04-06', '2026-06-08', '2026-09-25', '2026-11-03', '2026-12-25', '2026-12-26', '2026-12-28',
    // 2027 (added 2026-10-30): New Year, Australia Day, Labour Day, Good Friday + Easter Monday, King's Birthday, Melbourne Cup,
    // Christmas Day (Sat) -> Mon 27 and Boxing Day (Sun) -> Tue 28. Anzac Day is a Sunday (no extra day in Victoria).
    // TENTATIVE: the Friday before the AFL Grand Final has not been announced for 2027; 24 Sep is the usual Friday. Check it when it is.
    '2027-01-01', '2027-01-26', '2027-03-08', '2027-03-26', '2027-03-29', '2027-06-14', '2027-09-24', '2027-11-02', '2027-12-27', '2027-12-28',
    // 2028: New Year (Sat) -> Mon 3 Jan, Australia Day, Labour Day, Good Friday + Easter Monday, Anzac Day, King's Birthday, Melbourne Cup,
    // Christmas + Boxing Day. TENTATIVE: Grand Final Friday (29 Sep is the usual Friday; confirm when announced).
    '2028-01-03', '2028-01-26', '2028-03-13', '2028-04-14', '2028-04-17', '2028-04-25', '2028-06-12', '2028-09-29', '2028-11-07', '2028-12-25', '2028-12-26'];
  const WORKING_DAYS = { sick_injured: 'every', processing: 'weekdays', surgery: 'weekdays_no_holidays' };
  function isWorkingDay(date, rule, holidays) {
    const d = new Date(date), dow = d.getDay();
    if (rule === 'every') return true;
    if (dow === 0 || dow === 6) return false;
    return rule === 'weekdays' || (holidays || PUBLIC_HOLIDAYS).indexOf(localDayKey(d)) === -1;
  }
  // The average per working day over the period so far. Today only counts as a working day once something has been done today
  // (a half-finished day would drag the average down). Returns { avg, days, total } (avg null when there are no working days yet).
  function dailyAverage(dates, period, now, rule, holidays) {
    const start = period === 'week' ? weekStartMonday(now) : windowStart(period, now), end = new Date(now);
    const todayKey = localDayKey(end), list = (dates || []).filter(Boolean);
    const total = list.filter(x => { const t = new Date(x).getTime(); return t >= start.getTime() && t <= now + 60000; }).length;
    const doneToday = list.some(x => localDayKey(new Date(x)) === todayKey);
    let days = 0;
    for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      if (!isWorkingDay(d, rule, holidays)) continue;
      if (localDayKey(d) === todayKey && !doneToday) continue;
      days++;
    }
    return { avg: days ? round1(total / days) : null, days, total };
  }

  const round1 = (x) => Math.round(x * 10) / 10;

  // Rates for the heat map. A CASE = one animal (tasks.title) with one flagged sign since `since`: an animal is counted once
  // for the same sign, but an animal with two different signs is two cases (Juliana's rule).
  function buildSurvey(tasks, locations, since) {
    const spaces = locations.slice().sort((a, b) => a.sort - b.sort)
      .map(l => ({ name: l.name, grp: l.grp, cages: l.cages, cases: new Set(), by: {} }));
    const idx = {}; spaces.forEach(s => { idx[s.name] = s; });
    const signAnimals = {}, allCases = new Set(), unmapped = new Set(), allAnimals = new Set();
    tasks.forEach(t => {
      const groups = conditionsOf(t);
      if (!groups.length || new Date(t.created_at) < since) return;
      const animal = t.title;
      const sp = idx[spaceOf(t.location)];
      const offsite = !sp && OFFSITE_NAMES.includes(spaceOf(t.location).split('—')[0].trim());   // offsite: neither a space nor a warning
      groups.forEach(g => {
        const caseKey = animal + '|' + g;   // a case = one animal with one sign group
        (signAnimals[g] = signAnimals[g] || new Set()).add(animal);
        allCases.add(caseKey); allAnimals.add(animal);
        if (offsite) return;
        if (!sp) { unmapped.add(animal); return; }
        sp.cases.add(caseKey);
        (sp.by[g] = sp.by[g] || new Set()).add(animal);
      });
    });
    const outSpaces = spaces.map(s => {
      let leading = null, max = 0;
      SIGN_KEYS.concat(Object.keys(s.by)).forEach(k => { if (s.by[k] && s.by[k].size > max) { max = s.by[k].size; leading = k; } });
      const by = {}; Object.keys(s.by).forEach(k => { by[k] = s.by[k].size; });
      // every condition reported in this space, most animals first (ties: the usual sign order), with the animals' IDs; top3 is the first three
      const conditions = Object.keys(s.by)
        .map(k => ({ key: k, animals: s.by[k].size, ids: Array.from(s.by[k]).sort() }))
        .sort((a, b) => b.animals - a.animals || SIGN_KEYS.indexOf(a.key) - SIGN_KEYS.indexOf(b.key));
      return { name: s.name, grp: s.grp, cages: s.cages, cases: s.cases.size,
        rate: s.cages ? round1(s.cases.size / s.cages * 100) : null, leading, by, conditions, top3: conditions.slice(0, 3) };
    });
    const groups = [];
    outSpaces.forEach(s => {
      let g = groups.find(x => x.name === s.grp);
      if (!g) { g = { name: s.grp, cases: 0, cages: 0, rate: null }; groups.push(g); }
      g.cases += s.cases; g.cages += s.cages;
    });
    groups.forEach(g => { g.rate = g.cages ? round1(g.cases / g.cages * 100) : null; });
    const totalCases = allCases.size;
    const ranked = Object.keys(signAnimals)
      .map(k => ({ key: k, animals: signAnimals[k].size, share: totalCases ? Math.round(signAnimals[k].size / totalCases * 100) : 0 }))
      .sort((a, b) => b.animals - a.animals || SIGN_KEYS.indexOf(a.key) - SIGN_KEYS.indexOf(b.key));
    // For each reported condition: the spaces it was reported in (most animals first), the top 3, and the space where it is most
    // prevalent (highest animals / cages). Spaces off the list are not here (they are only in the totals).
    const byCondition = ranked.map(r => {
      const sp = outSpaces.filter(s => s.by[r.key]).map(s => ({ name: s.name, grp: s.grp, animals: s.by[r.key], cages: s.cages,
        rate: s.cages ? round1(s.by[r.key] / s.cages * 100) : null }));
      const byCount = sp.slice().sort((a, b) => b.animals - a.animals || (b.rate || 0) - (a.rate || 0) || (a.name < b.name ? -1 : 1));
      const peak = sp.filter(x => x.rate != null).sort((a, b) => b.rate - a.rate || b.animals - a.animals || (a.name < b.name ? -1 : 1))[0] || null;
      return { key: r.key, animals: r.animals, spaces: byCount, top3: byCount.slice(0, 3), peak };
    });
    return { spaces: outSpaces, groups, ranked, byCondition, totalCases, animals: allAnimals.size, unmapped: unmapped.size, since };
  }

  // The surveillance board is read one species at a time (Juliana, 2026-10-27). Adoption = the adoption rooms: Adoption 1 + 2 for cats,
  // Pound 2 for dogs (rabbits have none). Transport, Pathway, Vet clinic, Office and Offsite are not in any species tab.
  const SURVEY_SPECIES = {
    cats: { label: 'Cats', spaces: ['Cat Room 1', 'Cat Room 2', 'Cat Room 3', 'FIR Room', 'Cat Isolation ward', 'Adoption 1', 'Adoption 2'], adoption: ['Adoption 1', 'Adoption 2'], adoptionLabel: 'Adoption 1 + 2' },
    dogs: { label: 'Dogs', spaces: ['Pound 1', 'Pound 2', 'Pound 3', 'Pound 4'], adoption: ['Pound 2'], adoptionLabel: 'Pound 2' },
    rabbits: { label: 'Rabbits', spaces: ['Rabbit Room'], adoption: [], adoptionLabel: '' }
  };
  function surveyBySpecies(tasks, locations, since) {
    const out = {};
    Object.keys(SURVEY_SPECIES).forEach(key => {
      const def = SURVEY_SPECIES[key];
      const locs = locations.filter(l => def.spaces.includes(l.name));
      const mine = tasks.filter(t => def.spaces.includes(spaceOf(t.location)));
      const survey = buildSurvey(mine, locs, since);
      const ad = survey.spaces.filter(s => def.adoption.includes(s.name)), rest = survey.spaces.filter(s => !def.adoption.includes(s.name));
      const sum = (a, k) => a.reduce((n, s) => n + s[k], 0);
      const rate = (c, g) => g ? round1(c / g * 100) : null;
      out[key] = { key, label: def.label, survey,
        adoption: def.adoption.length ? { label: def.adoptionLabel, spaces: ad, cases: sum(ad, 'cases'), cages: sum(ad, 'cages'), rate: rate(sum(ad, 'cases'), sum(ad, 'cages')),
          restCases: sum(rest, 'cases'), restCages: sum(rest, 'cages'), restRate: rate(sum(rest, 'cases'), sum(rest, 'cages')) } : null };
    });
    return out;
  }

  function baselineStatus(dates, target) {
    const of = target || 365, days = new Set(dates).size;   // a full year: disease varies with the season
    return { day: Math.min(days, of), of, done: days >= of, days };
  }

  function splitMemos(memos) {
    return { active: memos.filter(m => !m.done), completed: memos.filter(m => m.done) };
  }

  /* ---------- Admission AA (2026-10-17) ----------
     Items the nurses send for the Admission AA to enter in ShelterMate. Ticked = deleted, so there is no "done" state here. */
  const AA_KINDS = { fiv: 'FIV result', microchip: 'Microchip', uv: 'UV result', microchip_uv: 'Microchip + UV', vaccination: 'Vaccination update',
    processing_note: 'Processing notes', si_note: 'Sick & injured notes', surgery_note: 'Surgery notes', med_chart: 'Medication chart', other: 'Other task' };
  const AA_HOURS = 24;

  // Litters (2026-10-19): "1170123 - 1170130" is every animal from 1170123 to 1170130; "1170123,124,126 - 130" is
  // 1170123, 1170124 and 1170126 to 1170130 (a shorter number borrows the front of the one before it). Anything that is
  // not a number range (e.g. "T-100") is one ID. Returns {ids, error}; a range over MAX_LITTER animals is refused.
  const MAX_LITTER = 40;
  function expandAnimalIds(text) {
    const src = String(text == null ? '' : text).replace(/(\d)\s*[-\u2013\u2014]\s*(\d)/g, '$1-$2');
    const ids = [], seen = new Set();
    let lastFull = '';                       // the most recent complete number, whose front a short number borrows
    const add = (id) => { id = id.toUpperCase(); if (id && !seen.has(id)) { seen.add(id); ids.push(id); } };
    const tail = (id) => { const m = /^(.*?)(\d+)$/.exec(id); return m ? { pre: m[1], num: m[2] } : null; };
    // a digits-only token shorter than the last full number borrows that number's leading digits
    const resolve = (tok) => {
      if (/^\d+$/.test(tok) && lastFull) { const t = tail(lastFull); if (t && tok.length < t.num.length) return t.pre + t.num.slice(0, t.num.length - tok.length) + tok; }
      return tok;
    };
    for (const raw of src.split(/[\s,;]+/)) {
      const tok = raw.trim();
      if (!tok) continue;
      const rg = /^(.*\d)-(\d+)$/.exec(tok);
      if (rg) {
        const from = resolve(rg[1]), tf = tail(from);
        let to = rg[2];
        if (to.length < tf.num.length) to = tf.pre + tf.num.slice(0, tf.num.length - to.length) + to; else to = tf.pre + to;
        const a = BigInt(tf.num), b = BigInt(tail(to).num);
        if (b < a) return { ids: [], error: `"${tok}" counts backwards: put the lower number first.` };
        if (b - a + 1n > BigInt(MAX_LITTER)) return { ids: [], error: `"${tok}" is more than ${MAX_LITTER} animals: check the numbers.` };
        for (let n = a; n <= b; n++) add(tf.pre + String(n).padStart(tf.num.length, '0'));
        lastFull = from;
        continue;
      }
      const id = resolve(tok);
      add(id);
      if (id === tok) lastFull = tok;
    }
    return { ids, error: '' };
  }
  function parseAnimalIds(text) { return expandAnimalIds(text).ids; }

  function aaBuildItem(f) {
    if (!AA_KINDS[f.kind]) return { error: 'Choose what you are sending (the type).' };
    const expanded = expandAnimalIds(f.idsText);
    if (expanded.error) return { error: expanded.error };
    const ids = expanded.ids;
    if (!ids.length) return { error: 'Enter at least one animal ID.' };
    if (f.kind !== 'vaccination' && f.kind !== 'uv' && f.kind !== 'other' && ids.length > 1) return { error: 'Send one animal at a time for this type (only vaccination updates, UV results and other tasks can list several).' };
    const initials = String(f.initials || '').trim().toUpperCase().slice(0, 4);
    if (!initials) return { error: 'Enter your initials first.' };
    const text = v => String(v == null ? '' : v).trim();
    let payload;
    if (f.kind === 'fiv' || f.kind === 'uv') {
      if (!text(f.result)) return { error: 'Enter the result.' };
      payload = { result: text(f.result) };
    } else if (f.kind === 'microchip' || f.kind === 'microchip_uv') {
      const chip = String(f.chipNumber == null ? '' : f.chipNumber).replace(/[\s-]/g, '');
      if (!/^\d{9,15}$/.test(chip)) return { error: 'The microchip number must be 9 to 15 digits (spaces are fine).' };
      payload = { chip_number: chip, implanter: initials };
      if (f.kind === 'microchip_uv') {
        if (!text(f.uvResult)) return { error: 'Enter the UV result.' };
        payload.uv_result = text(f.uvResult);
      }
    } else if (f.kind === 'other') {
      if (!text(f.note)) return { error: 'Describe the task in the comment box.' };
      payload = {};
    } else {
      if (!text(f.vaccine)) return { error: 'Enter the vaccine given.' };
      payload = { vaccine: text(f.vaccine), date: text(f.vaccDate) };
    }
    if (text(f.note)) payload.note = text(f.note).slice(0, 500);   // the comment box: shown on the Admission AA card for every type
    return { row: { kind: f.kind, animal_ids: ids, payload, sent_by: initials } };
  }

  function aaSummary(item) {
    const p = item.payload || {};
    const n = (item.animal_ids || []).length;
    const note = p.note ? ' \u00b7 ' + p.note : '';
    switch (item.kind) {
      case 'fiv': return (p.result || '') + note;
      case 'uv': return 'UV: ' + (p.result || '') + note;
      case 'microchip': return `Chip ${p.chip_number} · implanted by ${p.implanter}` + note;
      case 'microchip_uv': return `Chip ${p.chip_number} · implanted by ${p.implanter} · UV: ${p.uv_result}` + note;
      case 'vaccination': return `${p.vaccine} given${p.date ? ' ' + p.date : ''} · ${n} animal${n === 1 ? '' : 's'}` + note;
      case 'other': return (p.note || 'Other task') + (n > 1 ? ` \u00b7 ${n} animals` : '');
      case 'processing_note':
      case 'si_note':
      case 'surgery_note': {
        const lines = String(p.text || '').split('\n').filter(l => l.trim()).length;
        return `Notes to enter in ShelterMate (${lines} line${lines === 1 ? '' : 's'})`;
      }
      case 'med_chart': {
        const m = (p.lines || []).length;
        return `Medication chart (${m} medication${m === 1 ? '' : 's'})`;
      }
      default: return '';
    }
  }

  function aaCountdown(item, nowMs) {
    const due = item.payload && item.payload.priority === true && item.payload.due_mins > 0 ? item.payload.due_mins : 0;   // a priority card (e.g. from Surgery) is due in minutes, not hours
    const total = due ? due * 60000 : AA_HOURS * 3600000;
    let sent = new Date(item.sent_at).getTime();
    if (!isFinite(sent) || sent > nowMs) sent = nowMs;           // bad/future timestamp: treat as just sent
    const left = total - (nowMs - sent);
    const hm = ms => due ? `${Math.max(0, Math.ceil(ms / 60000))} min` : `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m`;
    if (due && left > 0) return { msLeft: left, overdue: false, overdueMs: 0, level: left <= 15 * 60000 ? 'amber' : 'ok', label: hm(left) + ' left (priority)' };
    if (left <= 0) return { msLeft: 0, overdue: true, overdueMs: -left, level: 'red', label: 'Overdue by ' + hm(-left) };
    return { msLeft: left, overdue: false, overdueMs: 0, level: left <= 4 * 3600000 ? 'amber' : 'ok', label: hm(left) + ' left' };
  }

  function aaChangeKey(item) { return item.id + '|' + (item.updated_at || ''); }

  const aaIsPriority = item => !!(item && item.payload && item.payload.priority === true);
  // Litter cards (2026-11-30): notes whose shelter numbers run in a row are one litter on the Admission AA page, as long as the
  // kind, vet, day and species match. Display only: each animal keeps its own card in the database, its own note and its own tick.
  function aaSpecies(item) {
    const p = item.payload || {}, loc = String(p.location || '').toLowerCase();
    if (/\b(pound|dog|puppy|canine)\b/.test(loc)) return 'dog';
    if (/\b(cat|cats|feline|kitten|adoptions?|isolation|iso|fir)\b/.test(loc)) return 'cat';
    const text = String(p.text || '');
    if (/\b(CAT PHYSICAL EXAM|KITTEN INTAKE|QUEEN AND LITTER)/i.test(text)) return 'cat';
    return /\bDOG PHYSICAL EXAM/i.test(text) ? 'dog' : '';
  }
  function aaLitters(items) {
    const buckets = {};
    (items || []).forEach(it => {
      if (it.kind !== 'processing_note' && it.kind !== 'si_note') return;
      const ids = it.animal_ids || [], sp = aaSpecies(it);
      if (ids.length !== 1 || !/^\d{5,}$/.test(String(ids[0]).trim()) || !sp || !it.sent_by) return;
      const key = [it.kind, String(it.sent_by).toUpperCase(), new Date(it.sent_at).toLocaleDateString('en-CA'), sp].join('|');
      (buckets[key] = buckets[key] || []).push(it);
    });
    const out = [], num = it => Number(it.animal_ids[0]);
    Object.keys(buckets).forEach(k => {
      let run = [];
      const close = () => { if (run.length > 1 && num(run[0]) !== num(run[run.length - 1])) out.push(run); run = []; };
      buckets[k].sort((a, b) => num(a) - num(b)).forEach(it => {
        if (run.length && num(it) - num(run[run.length - 1]) > 1) close();
        run.push(it);
      });
      close();
    });
    return out;
  }

  function aaSortItems(items, nowMs) {
    return items.slice().sort((a, b) => {
      if (aaIsPriority(a) !== aaIsPriority(b)) return aaIsPriority(a) ? -1 : 1;          // priority first, then overdue, then oldest
      const ca = aaCountdown(a, nowMs), cb = aaCountdown(b, nowMs);
      if (ca.overdue !== cb.overdue) return ca.overdue ? -1 : 1;
      return new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime();
    });
  }

  /* Admission AA (2026-11-13): a medication chart is shown UNDER the vet's note for the same animal so the AA can check the
     two agree and print the chart at the same time. Pairing is by animal ID only (the drugs in free-text notes are never parsed).
     Only Processing and Sick & Injured notes carry charts (Surgery charts are not sent). If the animal has a note in both, the
     newest note gets the chart. A chart with no note stays on its own ("orphan") and the page warns the vet must confirm it. */
  const AA_CHART_NOTE_KINDS = ['processing_note', 'si_note'];
  function aaPairCharts(items) {
    const list = items || [];
    const notes = list.filter(i => AA_CHART_NOTE_KINDS.indexOf(i.kind) !== -1);
    const byNote = {}, orphans = [];
    list.filter(i => i.kind === 'med_chart').forEach(c => {
      const ids = (c.animal_ids || []).map(normId).filter(Boolean);
      const hits = notes.filter(n => (n.animal_ids || []).some(a => ids.indexOf(normId(a)) !== -1))
        .sort((a, b) => new Date(b.sent_at).getTime() - new Date(a.sent_at).getTime());
      if (hits.length) (byNote[hits[0].id] = byNote[hits[0].id] || []).push(c); else orphans.push(c);
    });
    return { byNote, orphans };
  }

  /* ---------- Behaviour team (2026-10-21) ---------- */
  const BEHAVIOUR_KINDS = { courthold: 'Courthold reassessment', surrender_history: 'Owner surrender history with concerns',
    incident_review: 'Aggression / incident review', behaviour_review: 'Behaviour review', other: 'Other', chip_vacc: 'Microchip / vaccination needed' };
  const BEHAVIOUR_WINDOWS = { '30_60m': 'Within 30\u201360 minutes', today: 'Within today', '48h': 'Within 48 hours' };
  const BEHAVIOUR_LANES = { tl: 'Behaviour TL', cat: 'Cat assist', dog: 'Dog assist', trainer: 'Behaviour trainer' };
  const BEHAVIOUR_VET_TYPES = { shelter_stress_med: 'Shelter stress medication', post_adoption_pack: 'Post adoption med pack', other: 'Other' };
  const BEHAVIOUR_CAT_ROOMS = ['CR1', 'CR2', 'CR3', 'CA1', 'CA2', 'FIR', 'ISO', 'CTRANSPORT'], BEHAVIOUR_DOG_ROOMS = ['P1', 'P2', 'P3', 'P4', 'DTRANSPORT'];
  // Cat rooms + cat adoptions are cats, Pound 1-4 are dogs; Cat/Dog transport follow their species, plain Transport (either species), Rabbit, Pathway, Offsite or an unknown place are 'either'.
  // Species of a location for reports: rabbits by the survey spaces (Rabbit Room), else cat / dog / either.
  function speciesOfLocation(location) {
    const sp = spaceOf(location);
    for (const [key, one] of [['cats', 'cat'], ['dogs', 'dog'], ['rabbits', 'rabbit']]) if (SURVEY_SPECIES[key].spaces.includes(sp)) return one;
    return behaviourSpecies(location);
  }
  function behaviourSpecies(location, species) {
    // The pen is free text ("Pound 2 / Run 4"), so read the room from the part before " / " first.
    const head = String(location || '').split(/\s+\/\s+|\s+\u2014\s+/)[0];
    let code = boardRoomOf(head).code;
    if (code === 'OTHER') code = boardRoomOf(location).code;
    if (BEHAVIOUR_CAT_ROOMS.includes(code)) return 'cat';
    if (BEHAVIOUR_DOG_ROOMS.includes(code)) return 'dog';
    // Not a room we know (tool locations are free text): trust the animal's own species when it is a cat or a dog.
    return species === 'cat' || species === 'dog' ? species : 'either';
  }
  function behaviourLaneChoices(location, species) {
    const sp = behaviourSpecies(location, species);
    return sp === 'cat' ? ['tl', 'cat', 'trainer'] : sp === 'dog' ? ['tl', 'dog', 'trainer'] : ['tl', 'cat', 'dog', 'trainer'];   // the trainer takes cats and dogs
  }
  function behaviourValidate(o) {
    if (!String(o.animalId || '').trim()) return 'Enter the animal ID.';
    if (!String(o.location || '').trim()) return 'Choose the space.';
    const reason = String(o.reason || '').trim();
    if ((o.kind === 'behaviour_review' || o.kind === 'incident_review') && !reason) return 'Write the reason for the ' + BEHAVIOUR_KINDS[o.kind].toLowerCase() + '.';
    if (o.kind === 'other' && !reason) return 'Describe the issue you want to flag.';
    return '';
  }
  function behaviourDue(r) {
    const t0 = new Date(r.created_at).getTime();
    if (r.due_window === '30_60m') return t0 + 60 * 60000;
    if (r.due_window === '48h') return t0 + 48 * 3600000;
    const d = new Date(t0); d.setHours(23, 59, 59, 999); return d.getTime();
  }
  function behaviourCountdown(r, now) {
    const left = behaviourDue(r) - now;
    return left < 0 ? { text: 'overdue by ' + fmtDuration(-left), overdue: true } : { text: fmtDuration(left) + ' left', overdue: false };
  }
  // A behaviour-team request to the vets, as an ordinary row for the vet board. The two medication types wait on the nurse's label like any medication request.
  function behaviourVetRequest(o) {
    const label = (BEHAVIOUR_VET_TYPES[o.type] || BEHAVIOUR_VET_TYPES.other);
    const med = o.type === 'shelter_stress_med' || o.type === 'post_adoption_pack';
    const lc = label.charAt(0).toLowerCase() + label.slice(1);
    return {
      title: o.animalId, location: o.location, location_detail: o.locationDetail || null,
      shift: 'sick_injured', type: med ? 'medication' : 'shelter', urgency: ['red_flag', 'urgent', 'routine'].includes(o.urgency) ? o.urgency : 'urgent', red_flags: [],
      needs_medication: med, sm_number: med ? o.animalId : null, condition: null, done: false,
      problem: 'Behaviour team request \u2014 ' + (o.type === 'other' ? 'other' : 'dispense ' + lc) + (o.courthold ? ' (COURTHOLD)' : '')
        + (o.note ? ': ' + String(o.note).replace(/[.\s]+$/, '') : '') + '.' + (o.initials ? ' (sent by ' + o.initials + ')' : '')
    };
  }
  // For the Shelter board: this animal's open behaviour tasks, and the latest one finished in the last 24 hours.
  function behaviourForAnimal(rows, animalId, now) {
    const id = normId(animalId), mine = (rows || []).filter(r => normId(r.animal_id) === id);
    const open = mine.filter(r => r.status === 'open');
    const done = mine.filter(r => r.status === 'done' && r.done_at && now - new Date(r.done_at).getTime() < 24 * 3600000)
      .sort((a, b) => new Date(b.done_at) - new Date(a.done_at))[0] || null;
    return { open, done };
  }
  // A medication label must say what to dispense — a bare "done" / "n/a" / "x" is a vet getting past the box, and leaves the nurse an empty-looking card.
  function isRealMedLabel(text) {
    const s = String(text || '').trim();
    if (s.replace(/[^a-z]/gi, '').length < 4) return false;
    return !/^(done|n\/?a|none|nil|ok|okay|no|yes|dispensed|completed?|cancell?ed|x+)\W*$/i.test(s);
  }
  // Finished checks since `iso` ({title, shift, completed_at}) for the month / year totals. They come from the permanent log
  // (migration 0043), which keeps a completion even after its list entry is re-listed for a later day; until that migration is run
  // this falls back to the tasks table, exactly as before.
  // 2026-10-30 (migration 0046): the totals and graphs only need the NUMBER finished per day, so they read the small daily summary
  // (about 1,000 rows a year) instead of every finished check (about 18,000 a year). Each day becomes that many rows stamped at noon
  // that day, which every consumer (period totals, daily averages, line graphs) already counts by day. If 0046 has not been run yet
  // this reads the log as before.
  async function doneRowsSince(sb, iso) {
    const daily = await fetchAll(() => sb.from('stats_daily').select('day, shift, n').gte('day', localDayKey(new Date(iso))).order('day', { ascending: true }).order('shift'));
    if (!daily.error) {
      const out = [];
      (daily.data || []).forEach(r => {
        const p = String(r.day).split('-').map(Number), at = new Date(p[0], p[1] - 1, p[2], 12).toISOString();
        for (let i = 0; i < r.n; i++) out.push({ title: '', shift: r.shift, completed_at: at });
      });
      return { data: out, error: null };
    }
    const log = await fetchAll(() => sb.from('task_done_log').select('title, shift, completed_at').gte('completed_at', iso).order('completed_at', { ascending: true }).order('id'));
    if (!log.error) return log;
    return fetchAll(() => sb.from('tasks').select('title, shift, completed_at').eq('done', true).gte('completed_at', iso).order('completed_at', { ascending: true }).order('id'));
  }
  // The database hands back at most 1000 rows per request and says nothing about the rest, so a long list would be cut short
  // (totals too low, today's finished checks missing). Reads a query a page at a time until a short page comes back.
  // `build` returns a FRESH, ordered query each call (order by something unique-ish, ending in id, so pages never overlap).
  // Resolves { data, error } like a single query does.
  async function fetchAll(build, pageSize) {
    const size = pageSize || 1000, out = [];
    for (let from = 0; ; from += size) {
      const r = await build().range(from, from + size - 1);
      if (r.error) return { data: null, error: r.error };
      out.push(...(r.data || []));
      if (!r.data || r.data.length < size) return { data: out, error: null };
    }
  }
  // Free-plan data use (2026-10-30): the boards used to download EVERY task row ever, on every change. Juliana's rule: a finished
  // task leaves the boards 24 hours after it is ticked, so they only need what is still open plus what was finished in the last
  // 24 h. The rows themselves are kept: the stats pages and the Animal history lookup (3 months) read them with their own queries.
  function loadRecentTasks(sb) {
    const iso = new Date(Date.now() - 24 * 3600000).toISOString();
    return fetchAll(() => sb.from('tasks').select('*').or('done.eq.false,completed_at.gte.' + iso).order('created_at', { ascending: false }).order('id'));
  }
  // The disease map looks 30 days back and only needs four columns of rows that carry a suspected condition.
  function surveyRows(sb) {
    const iso = new Date(Date.now() - 35 * 86400000).toISOString();
    return fetchAll(() => sb.from('tasks').select('title, location, condition, conditions, created_at').not('condition', 'is', null).gte('created_at', iso).order('created_at', { ascending: false }).order('id'));
  }
  // Egress cut (2026-11-06): every board reloaded EVERYTHING on every change in any watched table. Slow-moving data (locations, 3-month
  // flag history, disease-map rows, year totals) is now re-read at most once per ttl; pass force=true to bypass. Per page load, in memory.
  const _slow = {};
  function slowCache(key, ttlMs, fn, force) {
    const c = _slow[key];
    if (!force && c && Date.now() - c.at < ttlMs && !c.res.error) return Promise.resolve(c.res);
    return Promise.resolve(fn()).then(res => { _slow[key] = { at: Date.now(), res }; return res; });
  }
  function clearSlowCache(key) { if (key) delete _slow[key]; else Object.keys(_slow).forEach(k => delete _slow[k]); }   // used by tests that change data behind the page's back
  // The nurse/vet boards only show open items plus anything finished in the last 24 h, so only fetch those (rows are kept in the DB).
  function recentNoga(sb) {
    const iso = new Date(Date.now() - 24 * 3600000).toISOString();
    return sb.from('noga_requests').select('*').or('done.eq.false,done_at.gte.' + iso).order('created_at', { ascending: false });
  }
  function recentNurseRequests(sb) {
    const iso = new Date(Date.now() - 24 * 3600000).toISOString();
    return sb.from('nurse_requests').select('*').or('completed_at.is.null,completed_at.gte.' + iso).order('created_at', { ascending: true });
  }
  // A course is at most 30 days long and the dose window is 31 days back, so older courses have no doses on screen.
  function recentTreatments(sb) {
    return sb.from('nurse_treatments').select('*').gte('start_date', addDaysISO(localISO(new Date()), -62)).order('created_at', { ascending: true });
  }
  // Done memos leave the list after 24 h too (they were never deleted, so the list grew for ever).
  function recentMemos(sb) {
    const iso = new Date(Date.now() - 24 * 3600000).toISOString();
    return sb.from('memos').select('*').or('done.eq.false,done_at.gte.' + iso).order('created_at', { ascending: false });
  }
  // 2026-11-18: an "Admin / paperwork review" request (e.g. the office asks for a vet history review) is answered on the dashboard, not in a shift tool
  function isAdminRequest(t) { return !!t && /^Admin \/ paperwork review/i.test(String(t.problem || '')); }
  return { coreAnimalId, countStats, isAdminRequest, slowCache, clearSlowCache, recentNoga, recentNurseRequests, recentTreatments, fetchAll, loadRecentTasks, surveyRows, recentMemos, listChecks, doneRowsSince, statsSince, seasonName, isTestAnimal, isRealMedLabel, AA_KINDS, BEHAVIOUR_KINDS, BEHAVIOUR_WINDOWS, BEHAVIOUR_LANES, BEHAVIOUR_VET_TYPES, behaviourSpecies, speciesOfLocation, behaviourLaneChoices, behaviourValidate, behaviourDue, behaviourCountdown, behaviourVetRequest, behaviourForAnimal, AA_HOURS, parseAnimalIds, expandAnimalIds, aaIsPriority, aaPairCharts, aaLitters, aaBuildItem, aaSummary, aaCountdown, aaSortItems, aaChangeKey, BOARD_ROOMS, boardRoomOf, boardStage, flagsBefore, flagReason, normId, animalHistory, flagHistoryText, RED_FLAGS, EMERGENCY_SIGNS, BIRTHING_SIGNS, MISC_TASK_LABELS, BACK_ACTIONS, BACK_WINDOWS, returnedResultTask, nurseAskTask, returnedResultCount, signLabel, OFFSITE_NAMES, stageOf, caseList, isRequest, isStaffRequest, medCopyText, TIER_LABELS, TIER_TARGETS, LOCATIONS, tierFromFlags, requestRing, pickTier, nurseStats, aaStats, behaviourStats, surgeryBreakdown, normTier, reasonsOf, reasonText, mergeReason, statusOf, sortQueue,
    fmtDuration, localISO, addDaysISO, doseSlots, slotLabel, doseLevel, nurseRequestStatus, arrivalStatus, needsArrivalWarning, courseProgress,
    splitMemos, CONDITION_LABELS, summariseConditions, SIGN_GROUPS, LEGACY_GROUP, groupOf, conditionsOf, primaryCondition,
    SIGN_KEYS, SIGN_FORM_TOP, countSignGroups, orderSignGroups, SUB_SPACES, spaceOf, localDayKey, windowStart, timeBuckets, dailyAverage, isWorkingDay, WORKING_DAYS, PUBLIC_HOLIDAYS, bucketCounts, buildSurvey, surveyBySpecies, SURVEY_SPECIES, baselineStatus, todayTasks, carriedOver, periodTotals };
});
