// A script error on the Behaviour page names its file and line, so a staff screenshot is enough to find it.
const { open } = require('./harness');
const t = require('./check')('behaviour-error-detail');
(async () => {
  const v = await open({ behaviour_tasks: [] }, 'behaviour.html');
  try {
    const f = require('path').join(require('os').tmpdir(), 'bh-fault.js'); require('fs').writeFileSync(f, 'setTimeout(function () { var x = null; x.id; }, 0);');   // a real script file, as on the live page
    await v.page.addScriptTag({ path: f });
    await v.page.waitForFunction(() => /Something went wrong/.test(document.getElementById('bh-error').textContent));
    const msg = await v.page.textContent('#bh-error');
    t.ok(/reading 'id'/.test(msg) && /\[bh-fault\.js line \d+\]/.test(msg), 'the message names the place: ' + msg.slice(0, 160));
  } finally { await v.browser.close(); }
  t.done();
})();
