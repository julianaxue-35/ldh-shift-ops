// Pick up tells Sick & Injured how urgent each case is.
const { open } = require('./harness');
const t = require('./check')('vets-pickup-urgency');
(async () => {
  const mk = (title, urgency) => ({ title, location: 'Pound 1', shift: 'sick_injured', type: 'shelter', urgency, done: false, created_at: new Date().toISOString() });
  const v = await open({ tasks: [mk('E-1', 'red_flag'), mk('U-1', 'soon'), mk('R-1', 'routine')] }, 'vets.html');
  try {
    // handOffItems is what both single and batch Pick up send
    await v.page.evaluate(() => { window.__opened = []; window.open = u => { window.__opened.push(u); return { location: {}, close() {} }; }; });
    await v.page.click('#select-all-btn');
    const urls = [];
    v.page.context().on('request', r => urls.push(r.url()));
    await v.page.click('#batch-pickup-btn');
    await v.page.waitForTimeout(800);
    const url = (await v.page.evaluate(() => window.__opened)).concat(urls, v.page.url()).find(u => /items=/.test(u)) || '';
    const items = url ? JSON.parse(new URLSearchParams(url.split(/[?#]/)[1]).get('items')) : [];
    const got = items.map(i => i.id + ':' + i.tier).sort().join(' ');
    t.ok(got === 'E-1:red_flag R-1:routine U-1:urgent', 'each item carries its tier: ' + got);
  } finally { await v.browser.close(); }
  t.done();
})();
