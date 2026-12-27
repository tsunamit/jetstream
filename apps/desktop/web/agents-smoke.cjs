'use strict';
const assert = require('node:assert/strict');
const {fork} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2];

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const port = 5300 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/', posts = [], errors = [];
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-agents-')), work = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-folder-'));
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  const host = fork(path.join(__dirname, 'server.cjs'), ['--port=' + port, '--data=' + data, '--live'], {stdio:['ignore','ignore','inherit','ipc'], execArgv:['-r', path.join(__dirname, 'agents-fixture.cjs')], env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  host.on('message', message => posts.push(message));
  try {
    for (let i = 0; ; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} assert(i < 100, 'Web host did not start.'); await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1280, height:800}});
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    const ready = () => page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && document.querySelectorAll('#threads button').length >= 1 && document.readyState === 'complete');
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const field = id => page.locator('#create-fields [data-field="' + id + '"]');
    const pick = async (id, text) => { await field(id).click(); await page.locator('#create-query').fill(text); await page.waitForTimeout(60); await page.keyboard.press('Enter'); };
    await page.goto(base); await ready();
    await page.locator('#threads [data-id="t4"]').click();
    await page.waitForFunction(() => thread?.id === 't4' && !messageBusy);
    await page.evaluate(() => newThread.open('thread'));
    await page.waitForFunction(() => newThread.ready && newThread.agents.length === 2);
    assert.match(await field('agent').innerText(), /Capy/, 'Capy stays the default');
    assert.equal(await field('folder').count(), 0);

    await pick('agent', 'claude');
    assert.match(await field('agent').innerText(), /Not signed in\. Run claude login/);
    await page.evaluate(() => newThread.write());
    await page.keyboard.type('ask first please');
    await page.evaluate(() => newThread.submit(true)); await page.waitForTimeout(100);
    assert.deepEqual(posts, [], 'A signed-out agent never starts');

    await pick('agent', 'codex');
    assert.equal(await field('project').count(), 0);
    await field('agent').click(); await shot('agent-picker'); await page.keyboard.press('Escape');
    await pick('folder', work); await pick('model', 'big high');
    assert.match(await field('folder').innerText(), new RegExp(path.basename(work)));
    await shot('new-codex-thread');
    await page.evaluate(() => newThread.submit(true));
    await page.waitForFunction(() => thread?.id.startsWith('codex_') && !$('approval').hidden);
    assert.deepEqual(posts, [{agent:'codex', cwd:work, sessionId:null, text:'ask first please', model:{modelId:'big', reasoningMode:'high'}}]);
    assert.match(await page.locator('#approval').innerText(), /Codex asks: Run a command[\s\S]*rm -rf build[\s\S]*1\s+Allow once[\s\S]*2\s+Decline/);
    await page.waitForFunction(() => $('entries').innerText.includes('I will check the folder.'));
    assert.equal(await page.evaluate(() => WorkTree.status(workTree.state.data.threads.find(item => item.id === thread.id))), 'needs-you');
    assert.match(await page.locator('#status-device').innerText(), /this computer/);
    await page.locator('#transcript').click();
    await shot('approval');

    await page.locator('#conversation').focus(); await page.keyboard.press('Space'); await page.keyboard.press('g');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'approval');
    await page.keyboard.press('Enter'); await page.waitForTimeout(60);
    assert.equal(await page.locator('#approval').isHidden(), false, 'Enter alone never answers');
    await page.keyboard.press('2');
    await page.waitForFunction(() => $('approval').hidden && $('entries').innerText.includes('You chose no.'));
    await page.waitForFunction(() => thread.status === 'idle' && !outgoing.items.size);

    await page.evaluate(() => { draft.value = 'and again'; updateSend(); }); await page.locator('#send').click();
    await page.waitForFunction(() => thread.status === 'working' && $('entries').innerText.includes('and again'));
    assert.equal(posts.at(-1).sessionId, 'native-codex');
    await page.evaluate(() => client.manage({id:thread.id, action:'interrupt'}));
    await page.waitForFunction(() => thread.status === 'idle');

    await page.reload(); await ready();
    await page.evaluate(() => { projectPicker.value = 'codex'; return selectProject(); });
    await page.locator('#threads [data-id^="codex_"]').click();
    await page.waitForFunction(() => $('entries').innerText.includes('You chose no.'));
    await page.evaluate(() => { projectPicker.value = 'p1'; return selectProject(); });
    await page.locator('#threads [data-id="t4"]').click();
    await page.waitForFunction(() => thread?.id === 't4' && $('approval').hidden);
    assert.deepEqual(errors, []);
    console.log('PASS agents: sign-in gate, folder, model, streamed reply, approval by key, stop, reload, Capy unchanged');
  } finally { host.kill(); await browser.close(); for (const directory of [data, work]) fs.rmSync(directory, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
