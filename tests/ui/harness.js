const { chromium } = require('playwright');
const path = require('path');
const pageUrl = (name) => 'file://' + path.resolve(__dirname, '../../' + (name || 'index.html'));
// Node-side mirror of the STUB's own PASSCODES (below) — open() runs outside
// the page, so it needs its own copy to auto-clear the vets/nurses entry gate.
const PASSCODES = { nurse: 'nurse', vet: 'vet2026', aa: 'aa-test', behaviour: 'behaviour-test' };

// In-memory stand-in for the Supabase client. Runs inside the page.
const STUB = `
(() => {
  const uuid = () => 'id' + Math.random().toString(36).slice(2) + Date.now();
  window.__storage = window.__storage || {};
  const db = window.__db = { resources: [], court_hold_dogs: [], nurse_vacc_log: [], tasks: [], memos: [], clinic_meeting: [], behaviour_memos: [], behaviour_meeting: [], roster: [], nurse_requests: [], nurse_treatments: [], nurse_treatment_doses: [], flag_history: [], locations: [], surveillance_snapshots: [], noga_requests: [], nurse_chart_files: [], aa_items: [], surgery_log: [], nurse_on_duty: [], vacc_list: [], aa_done_log: [], behaviour_tasks: [], fsa_cats: [], fsa_log: [] };
  const now = () => new Date().toISOString();
  const defaults = {
    // Round 3 (0010_round3.sql) columns replicated here so UI tests reflect
    // the DB's column defaults without a live Supabase project.
    tasks: () => ({
      urgency: 'routine', done: false, red_flags: [], type: 'check_recheck', origin: 'add_on', created_at: now(),
      needs_medication: false, vet_done_at: null, med_chart_done: false, med_label: null, med_done_by: null, med_done_at: null,
      sm_number: null, location_detail: null
    }),
    memos: () => ({ done: false, created_at: now() }),
    clinic_meeting: () => ({}),
    behaviour_memos: () => ({ done: false, done_at: null, created_at: now() }),
    behaviour_meeting: () => ({}),
    roster: () => ({}),
    nurse_requests: () => ({ kind: 'vaccination', done_count: 0, arrived_at: now(), created_at: now() }),
    nurse_treatments: () => ({ stopped: false, created_at: now() }),
    nurse_treatment_doses: () => ({}),
    locations: () => ({}),
    flag_history: () => ({}),
    surveillance_snapshots: () => ({}),
    noga_requests: () => ({ task: 'other', done: false, created_at: now() }),
    surgery_log: () => ({}),
    resources: () => ({}),
    court_hold_dogs: () => ({ note: null, force_pe: false, active: true, next_pe: null, last_done: null, claimed_by: null, claimed_at: null, created_at: now() }),
    nurse_vacc_log: () => ({ given_on: new Date().toLocaleDateString('en-CA') }),
    nurse_on_duty: () => ({}),
    vacc_list: () => ({}),
    aa_done_log: () => ({ completed_at: now() }),
    behaviour_tasks: () => ({ lane: 'incoming', status: 'open', courthold: false, history: [], created_at: now() }),
    fsa_log: () => ({ completed_at: now() }),
    fsa_cats: () => ({ status: 'active', data: {}, created_at: now(), updated_at: now() + '' }),
    aa_items: () => ({ payload: {}, sent_at: now(), done_ids: [], completed_at: null })
  };
  // Mirrors the tasks_hold_medication trigger (0010_round3.sql): a medication
  // case can't be marked done until the nurse sets med_done_at.
  function applyMedicationHold(row) {
    if (row.needs_medication && !row.med_done_at && row.done) {
      row.done = false;
      row.vet_done_at = row.vet_done_at || now();
      row.completed_at = null;
    }
    return row;
  }
  const listeners = [];
  function table(name) {
    let op = null, payload = null, filters = [], orders = [], limitN = null, rangeTo = null, rangeFrom = 0, asc = true, single = false, conflictCols = ['id'], selCols = null;
    const b = {
      select(cols) { if (!op) op = 'select'; selCols = String(cols); if (name === 'flag_history') (window.__fhSelects = window.__fhSelects || []).push(String(cols)); return b; },
      insert(rows) { op = 'insert'; payload = Array.isArray(rows) ? rows : [rows]; return b; },
      update(v) { op = 'update'; payload = v; return b; },
      upsert(rows, upsertOpts) { op = 'upsert'; payload = Array.isArray(rows) ? rows : [rows]; conflictCols = (upsertOpts && upsertOpts.onConflict ? upsertOpts.onConflict : 'id').split(',').map(c => c.trim()); return b; },
      delete() { op = 'delete'; return b; },
      eq(k, v) { filters.push(r => r[k] === v); return b; },
      gte(k, v) { filters.push(r => r[k] >= v); return b; },
      neq(k, v) { filters.push(r => r[k] !== v); return b; },
      or(expr) {   // 'col.op.value,col.op.value' (eq / gte / is.null), true when any part matches
        const parts = String(expr).split(',').map(p => { const m = p.match(/^([^.]+)\.(eq|gte|is)\.(.*)$/); return m && { k: m[1], op: m[2], v: m[3] }; }).filter(Boolean);
        filters.push(r => parts.some(p => { const x = (r[p.k] === undefined && p.k === 'done') ? false : r[p.k]; if (p.op === 'is') return p.v === 'null' ? x == null : String(x) === p.v; return p.op === 'eq' ? String(x) === p.v : (x != null && String(x) >= p.v); }));
        return b;
      },
      like(k, pat) { return b.ilike(k, pat); },
      range(from, to) { rangeFrom = from; rangeTo = to; return b; },
      lt(k, v) { filters.push(r => r[k] < v); return b; },
      in(k, vals) { filters.push(r => vals.indexOf(r[k]) !== -1); return b; },
      not(k, op, v) { if (op === 'is' && v === null) filters.push(r => r[k] != null); return b; },
      ilike(k, pat) { const parts = String(pat).toLowerCase().split('%').filter(Boolean); filters.push(r => { let i = 0; const v = String(r[k] == null ? '' : r[k]).toLowerCase(); return parts.every(p => { const j = v.indexOf(p, i); if (j < 0) return false; i = j + p.length; return true; }); }); return b; },  // test stub: handles the lookup's %a%b% patterns only
      is(k, v) { filters.push(r => (v === null ? r[k] == null : r[k] === v)); return b; },
      order(c, o) { orders.push({ c, asc: !(o && o.ascending === false) }); return b; },
      limit(n) { limitN = n; return b; },
      single() { single = true; return b; },
      then(res, rej) {
        if (window.__fail && window.__fail[name]) { res({ data: null, error: { message: 'boom' } }); return; }
        try {
          // Mirrors the tasks_log_done trigger + backfill (0043): the completion log is every finished task.
          const rows = name === 'stats_daily' ? (() => {   // what migration 0046 keeps: finished checks per day and shift (practice animals left out)
            const by = {};
            db.tasks.filter(t => t.done && t.completed_at && !/^TEST[ -]?\d*$/i.test(String(t.title).trim())).forEach(t => {
              const d = new Date(t.completed_at), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), k = day + '|' + t.shift;
              by[k] = by[k] || { day, shift: t.shift, n: 0 }; by[k].n++;
            });
            return Object.values(by);
          })() : name === 'task_done_log' ? db.tasks.filter(t => t.done && t.completed_at).map(t => ({ id: t.id + '|' + t.completed_at, task_id: t.id, shift: t.shift, title: t.title, completed_at: t.completed_at })) : db[name];
          const match = () => rows.filter(r => filters.every(f => f(r)));
          const hold = row => (name === 'tasks' ? applyMedicationHold(row) : row);
          let data;
          // Mirrors the log_flag() trigger (0013_shelter_board.sql): real flags are logged to flag_history.
          const logFlag = r => { if (name === 'tasks' && r.type !== 'check_recheck') db.flag_history.push({ id: uuid(), task_id: r.id, title: r.title, flagged_at: r.created_at, location: r.location, reason: (r.problem || '').trim() || null, condition: r.condition || null }); };
          if (op === 'insert') {
            // Opt-in mirror of tasks_title_location_shift_kind_idx (0044): a test sets window.__uniqueTasks = true. A request and a list entry are different kinds.
            const kindOf = x => (x.type === undefined || x.type === 'check_recheck') ? 'list' : 'request';
            if (name === 'tasks' && window.__uniqueTasks && payload.some(p => rows.some(r => r.title === p.title && r.location === p.location && r.shift === p.shift && kindOf(r) === kindOf(p) && (r.followup || 0) === (p.followup || 0)))) {
              res({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "tasks_title_location_shift_idx"' } }); return;
            }
            data = payload.map(p => hold(Object.assign({ id: uuid() }, defaults[name](), p))); data.forEach(d => { rows.push(d); logFlag(d); });
          }
          else if (op === 'update') { data = match(); data.forEach(r => { const before = r.created_at; hold(Object.assign(r, payload)); if (name === 'fsa_cats') r.updated_at = new Date(Date.now() + Math.random()).toISOString(); if (name === 'behaviour_tasks' && r.status === 'done') r.attached_note = null; if (payload && payload.created_at && payload.created_at !== before) logFlag(r); }); }
          else if (op === 'upsert') {
            data = payload.map(p => {
              const existing = rows.find(r => conflictCols.every(c => r[c] === p[c]));
              if (existing) { hold(Object.assign(existing, p)); return existing; }
              const created = hold(Object.assign({ id: uuid() }, defaults[name](), p));
              rows.push(created);
              return created;
            });
          }
          else if (op === 'delete') { data = match(); data.forEach(r => rows.splice(rows.indexOf(r), 1)); }
          else { data = match(); if (orders.length) data = data.slice().sort((x, y) => { for (const { c, asc } of orders) { if (x[c] !== y[c]) return (x[c] > y[c] ? 1 : -1) * (asc ? 1 : -1); } return 0; }); if (limitN != null) data = data.slice(0, limitN); if (rangeTo != null) data = data.slice(rangeFrom, rangeTo + 1); }
          if (op !== 'select') listeners.filter(l => l.table === name).forEach(l => setTimeout(l.cb, 0));
          let out = JSON.parse(JSON.stringify(data));
          // Mirrors PostgREST JSON-path columns ("alias:payload->key"): the row carries only the named columns, so a test proves the page never relies on the heavy ones.
          if (op === 'select' && selCols && selCols.indexOf(':payload->') > -1) {
            const parts = selCols.split(',').map(x => x.trim()).filter(Boolean);
            out = out.map(r => { const o = {}; parts.forEach(p => { const m = /^([A-Za-z0-9_]+):payload->([A-Za-z0-9_]+)$/.exec(p); if (m) o[m[1]] = (r.payload && r.payload[m[2]] !== undefined) ? r.payload[m[2]] : null; else if (p !== '*') o[p] = r[p]; }); return o; });
          }
          res({ data: single ? out[0] : out, error: null });
        } catch (e) { rej ? rej(e) : res({ data: null, error: { message: e.message } }); }
      }
    };
    return b;
  }
  // Auth session: defaults to already-signed-in (every pre-existing test relies
  // on this). A test can start logged out via open(seed, page, { loggedOut: true })
  // and/or require specific credentials via { loginCreds: { email, password } }
  // (see ops-core.test.js). Read lazily so the flags — set by an addInitScript
  // registered AFTER this stub — are in place before first use.
  let authInit = false, authSession = null;
  function ensureAuthInit() {
    if (authInit) return;
    authInit = true;
    authSession = window.__forceLoggedOut ? null : { user: { id: 'u1' } };
  }
  const PASSCODES = { nurse: 'nurse', vet: 'vet2026', aa: 'aa-test', behaviour: 'behaviour-test' };   // mirrors role_passcodes seed (0010_round3.sql)
  window.supabase = { createClient: () => ({
    auth: {
      getSession: async () => { ensureAuthInit(); return { data: { session: authSession } }; },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => { ensureAuthInit(); authSession = null; },
      signInWithPassword: async (creds) => {
        ensureAuthInit();
        const want = window.__loginCreds;
        const email = creds && creds.email, password = creds && creds.password;
        if (want && (email !== want.email || password !== want.password)) {
          return { data: { session: null }, error: { message: 'Invalid login credentials' } };
        }
        authSession = { user: { id: 'u1', email } };
        return { data: { session: authSession }, error: null };
      }
    },
    from: table,
    storage: { from: bucket => ({
      upload: async (path, blob, opts) => { if (window.__storageFail) return { data: null, error: { message: 'storage down' } }; window.__storage[bucket + '/' + path] = { size: blob && blob.size, type: opts && opts.contentType }; return { data: { path }, error: null }; },
      remove: async (paths) => { (paths || []).forEach(p => { delete window.__storage[bucket + '/' + p]; }); return { data: [], error: null }; },
      createSignedUrl: async (path) => window.__storage[bucket + '/' + path] ? { data: { signedUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==' }, error: null } : { data: null, error: { message: 'Object not found' } }
    }) },
    rpc: async (fn, args) => {
      if (fn === 'check_passcode') {
        const expected = PASSCODES[args && args.p_role];
        return { data: expected != null && expected === (args && args.p_code), error: null };
      }
      if (fn === 'aa_daily_counts') {
        const by = {};
        window.__db.aa_done_log.forEach(r => {
          const d = new Date(r.completed_at), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
          const cat = ['processing_note', 'si_note'].includes(r.kind) ? 'notes' : r.kind === 'med_chart' ? 'charts' : 'tasks';
          by[day + '|' + cat] = (by[day + '|' + cat] || 0) + Number(r.animals || 1);
        });
        return { data: Object.keys(by).map(k => ({ day: k.split('|')[0], cat: k.split('|')[1], n: by[k] })), error: null };
      }
      if (fn === 'nurse_daily_counts') return { data: window.__nurseCounts || [], error: null };
      if (fn === 'nurse_vacc_counts') return { data: (window.__db.nurse_vacc_log || []).map(r => ({ day: r.given_on || new Date().toLocaleDateString('en-CA'), n: 1 })), error: null };
      if (fn === 'behaviour_daily_counts') return { data: window.__behaviourCounts || [], error: null };
      return { data: [], error: null };
    },
    channel: () => ({ on(_e, f, cb) { listeners.push({ table: f.table, cb }); return this; }, subscribe() { return this; } })
  }) };
})();
`;

async function open(seed = {}, pageName, opts = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1300, height: 1000 } }, opts.contextOptions || {}));
  await ctx.route('**/supabase.js', r => r.abort());
  await ctx.route('https://julianaxue-35.github.io/**', r => r.abort());   // Pick up opens the shift tool in a new tab; keep tests offline
  await ctx.addInitScript(STUB);
  // The staff page asks for initials before sending (2026-11-25). Tests that are not about that answer "send without them";
  // a test of the question itself passes opts.askInitials.
  if (!opts.askInitials) await ctx.addInitScript(() => {
    const ask = window.prompt.bind(window), sure = window.confirm.bind(window);
    window.prompt = (m, d) => /^Enter your initials before sending/.test(String(m)) ? '' : ask(m, d);
    window.confirm = m => /^Send WITHOUT initials/.test(String(m)) ? true : sure(m);
  });
  await ctx.addInitScript((s) => {
    Object.keys(s).forEach(k => s[k].forEach(r => window.__db[k].push(
      Object.assign({ id: 'seed' + Math.random().toString(36).slice(2), created_at: new Date().toISOString() }, r))));
  }, seed);
  // opts.loggedOut: start with no session (default: already signed in, as before).
  // opts.loginCreds: { email, password } signInWithPassword must match to succeed.
  // the vets page keeps the day's initials in one box; tests start with JX in it unless they ask for it empty (opts.noVetInit)
  if (!opts.noVetInit) await ctx.addInitScript(() => { try { localStorage.setItem('ldh_vets_initials_v1', JSON.stringify({ d: new Date().toLocaleDateString('en-CA'), v: 'JX' })); } catch (e) {} });
  if (opts.loggedOut) await ctx.addInitScript(() => { window.__forceLoggedOut = true; });
  if (opts.loginCreds) await ctx.addInitScript((creds) => { window.__loginCreds = creds; }, opts.loginCreds);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept('JX'));   // prompt() -> initials "JX"; confirm() -> OK
  await page.goto(pageUrl(pageName));
  await page.waitForTimeout(500);
  // vets.html/nurses.html show a full-screen role-passcode gate right after
  // sign-in (2026-09-26). Auto-clear it with the matching seeded code so
  // existing tests reach the page as before; pass opts.skipRoleGate to drive
  // it manually in a test that specifically exercises the gate itself.
  if (!opts.skipRoleGate) {
    const gate = page.locator('#oc-role-gate');
    if (await gate.count()) {
      const role = await gate.getAttribute('data-role');
      await page.fill('#oc-role-gate .oc-gate-input', PASSCODES[role] || '');
      await page.click('#oc-role-gate .oc-gate-submit');
      await gate.waitFor({ state: 'detached' });
    }
  }
  return { browser, page, errors, db: () => page.evaluate(() => window.__db) };
}
module.exports = { open };
