'use strict';
const assert = require('node:assert/strict');
const {fork} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2];

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  async function session(live, run) {
    const port = 4900 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/', posts = [], errors = [];
    const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-create-'));
    const host = fork(path.join(__dirname, 'server.cjs'), ['--port=' + port, '--data=' + data, live ? '--live' : '--demo'], {stdio:['ignore','ignore','inherit','ipc'], execArgv:live ? ['-r', path.join(__dirname, 'create-fixture.cjs')] : [], env:{...process.env, CAPY_API_KEY:live ? 'capy_' + 'x'.repeat(43) : ''}});
    host.on('message', message => posts.push(message));
    try {
      for (let i = 0; ; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} assert(i < 100, 'Web host did not start.'); await new Promise(resolve => setTimeout(resolve, 100)); }
      const page = await browser.newPage({viewport:{width:1280, height:800}});
      page.setDefaultTimeout(6000);
      page.on('pageerror', error => errors.push(error.message));
      const ready = async () => { await page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && document.querySelectorAll('#threads button').length >= 2 && document.readyState === 'complete'); await page.waitForTimeout(150); };
      await page.goto(base); await ready();
      const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
      const key = (...keys) => keys.reduce((last, value) => last.then(() => page.keyboard.press(value)), Promise.resolve());
      const type = text => page.keyboard.type(text);
      const state = () => page.evaluate(() => ({active:newThread.active, mode:$('mode').textContent, text:newThread.draft?.text, captain:newThread.draft?.captainId, project:newThread.draft?.projectId, model:newThread.draft?.model, kind:newThread.draft?.kind, drafts:newThread.drafts.length, notice:$('notice').textContent, thread:thread?.id, focus:document.activeElement.id || document.activeElement.dataset.id || document.activeElement.dataset.field, reply:draft.value}));
      const settled = () => page.waitForFunction(() => /^(Thread|Captain) created: /.test($('notice').textContent) && !newThread.busy && !newThread.active && !navigating && !workTree.busy);
      const row = id => page.locator('#threads [data-id="' + id + '"]').focus();
      const ex = async command => { await type(':' + command); await key('Enter'); await page.waitForTimeout(60); };
      await run({page, posts, ready, shot, key, type, state, settled, row, ex});
      assert.deepEqual(errors, []);
    } finally { host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
  }

  await session(true, async ({page, posts, ready, shot, key, type, state, settled, row, ex}) => {
    let now;
    await page.evaluate(() => { workTree.expand('cap1', true); });
    await page.locator('#threads [data-id="t4"]').click();
    await page.waitForFunction(() => thread?.id === 't4' && !messageBusy);
    await page.evaluate(() => { draft.value = 'unsent reply'; });

    await row('cap1'); await key('a');
    now = await state();
    assert.equal(now.active, true); assert.equal(now.mode, 'INSERT'); assert.equal(now.captain, 'cap1', 'tree cursor picks the Captain'); assert.equal(now.kind, 'thread');
    await type('Check the packaged app');
    assert.equal(await page.locator('#threads [data-kind=draft]').getAttribute('data-parent'), 'cap1', 'draft row sits in the crew');
    await shot('new-thread');
    await type('jk'); now = await state(); assert.equal(now.mode, 'NORMAL'); assert.equal(now.text, 'Check the packaged app');
    await key('Escape', 'Escape'); assert.equal((await state()).active, true, 'Escape never closes the draft');
    await ex('w'); now = await state(); assert.match(now.notice, /Nothing was created/); assert.equal(now.active, true); assert.equal(posts.length, 0);
    await key('Space', 'o'); await page.locator('#command-prefix:not([hidden])').waitFor();
    assert.match(await page.locator('#command-prefix').innerText(), /Captain · Release captain/);
    await shot('options');
    await key('m'); await page.locator('#create-picker[open]').waitFor(); await page.waitForFunction(() => newThread.ready && newThread.picker.rows.length);
    await type('sol hi'); assert.equal(await page.locator('#create-results [aria-selected=true] span').first().innerText(), 'Sol · high');
    await shot('model-picker');
    await key('Control+n'); assert.equal(await page.locator('#create-results [aria-selected=true] span').first().innerText(), 'Sol · high · fast');
    await key('Enter'); now = await state(); assert.deepEqual(now.model, {modelId:'m1', reasoningMode:'high', modes:{fast:true}}); assert.equal(now.mode, 'NORMAL');
    await key('Space', 'o', 'c'); await type('reliab'); await key('Escape'); assert.equal((await state()).captain, 'cap1', 'Escape keeps the option');
    await key('k'); assert.equal((await state()).focus, 'size'); await key('k', 'k'); assert.equal((await state()).focus, 'captain');
    await key('Enter'); await page.locator('#create-picker[open]').waitFor(); await type('relia'); await key('Enter');
    now = await state(); assert.equal(now.captain, 'cap2'); assert.equal(now.focus, 'captain');
    await key('i'); assert.equal((await state()).mode, 'INSERT', 'i writes the prompt, not a reply');
    await key('Control+h'); assert.notEqual((await state()).focus, 'create-input'); await key('Control+l'); assert.equal((await state()).focus, 'create-input');
    await key('Control+Enter'); await settled();
    assert.equal(posts.length, 1); assert.deepEqual({...posts[0].body, requestId:null}, {requestId:null, projectId:'p1', message:'Check the packaged app', captainId:'cap2', model:{modelId:'m1', reasoningMode:'high', modes:{fast:true}}});
    now = await state(); assert.equal(now.thread, 'made1'); assert.equal(now.drafts, 0);

    await page.locator('#threads [data-id="t4"]').click(); await page.waitForFunction(() => thread?.id === 't4');
    assert.equal((await state()).reply, 'unsent reply', 'the reply draft survives');
    await page.locator('#conversation').focus(); await key('Space', 't', 'n');
    now = await state(); assert.equal(now.captain, '', 'chat uses the open conversation'); assert.equal(now.project, 'p1');
    assert.deepEqual(now.model, {modelId:'m1', reasoningMode:'high', modes:{fast:true}}, 'remembers the last model for the project');
    await type('Background work'); await key('Escape'); await ex('wq'); await settled();
    now = await state(); assert.equal(now.thread, 't4', ':wq stays on the open conversation'); assert.match(now.notice, /running in the background/); assert.equal(posts.length, 2);

    await row('cap1'); await key('a'); await type('refuse me'); await key('Control+Enter');
    await page.locator('#create-fields [data-field=captain][aria-invalid]').waitFor();
    assert.match(await page.locator('#create-fields [data-field=captain]').innerText(), /Captain access refused/); assert.doesNotMatch(await page.locator('body').innerText(), /private payload/);
    now = await state(); assert.equal(now.text, 'refuse me'); await shot('refused');
    await page.evaluate(() => { newThread.submit(true); newThread.submit(true); }); await settled();
    assert.equal(posts.length, 4); assert.equal(posts[2].body.requestId, posts[3].body.requestId, 'an unchanged retry keeps its request ID');

    await row('cap1'); await key('a'); await type('Keep this'); await key('Escape'); await ex('q');
    now = await state(); assert.equal(now.active, false); assert.equal(now.focus, 'cap1'); assert.equal(now.drafts, 1);
    await page.waitForTimeout(100); await page.reload(); await ready();
    await page.waitForFunction(() => newThread.drafts.length === 1 && document.querySelector('#threads [data-kind=draft]'));
    await page.locator('#threads [data-kind=draft]').focus(); await key('Enter');
    now = await state(); assert.equal(now.text, 'Keep this', 'drafts survive reload'); assert.equal(now.captain, 'cap1');
    await page.evaluate(() => newThread.editor.normal()); await key('Z', 'Q'); await page.waitForTimeout(60);
    now = await state(); assert.equal(now.drafts, 0); assert.equal(now.active, false);

    await row('cap1'); await key('Shift+A');
    now = await state(); assert.equal(now.kind, 'captain'); assert.deepEqual(await page.locator('#create-fields button').evaluateAll(nodes => nodes.map(n => n.dataset.field)), ['project', 'model']);
    await type('Mobile'); await key('Enter', 'Enter'); await type('Own the iPad client.'); await shot('new-captain');
    await key('Control+Enter'); await settled();
    assert.equal(posts[4].path, '/api/v1/captains'); assert.deepEqual({...posts[4].body, requestId:null}, {requestId:null, projectId:'p1', name:'Mobile', brief:'Own the iPad client.'});
    assert.equal(await page.locator('#title').innerText(), 'Mobile'); assert.equal((await state()).thread, 'made5');
    await page.locator('#conversation').focus(); await key('Space', 't', 'c'); await type('x'.repeat(101)); await key('Control+Enter'); await page.waitForTimeout(150);
    assert.match(await page.locator('#create-error').innerText(), /limit is 100/); assert.equal(posts.length, 5);
    await key('Escape'); await ex('q!'); assert.equal((await state()).drafts, 0);

    await page.locator('#conversation').focus(); await key('Space', 't', 'n'); assert.equal((await state()).captain, 'made5', 'a thread made from an open Captain joins its crew');
    await type('go slowly'); await key('Escape', 'Space', 'o', 'p'); await type('obs'); await key('Enter');
    now = await state(); assert.equal(now.project, 'p2'); assert.equal(now.captain, '', 'changing project clears the Captain');
    await key('Control+Enter'); await page.locator('#threads [data-id="t4"]').click(); await page.waitForFunction(() => !newThread.busy);
    assert.equal((await state()).thread, 't4', 'creation never pulls you away from a conversation you opened meanwhile'); assert.equal((await state()).drafts, 0);

    await page.locator('#conversation').focus(); await key('a'); assert.equal((await state()).focus, 'draft-input', 'a still replies from chat'); assert.equal((await state()).active, false);
    await key('Escape');
    for (const width of [720, 420]) {
      await page.setViewportSize({width, height:800}); await page.locator('#conversation').focus(); await key('Space', 't', 'n'); await type('Narrow');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && ['create-close','create-submit','create-input'].every(id => { const r = $(id).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight; })), true, 'fits ' + width);
      await shot('narrow-' + width); await key('Escape'); await ex('q!');
    }
  });

  await session(false, async ({page, shot, key, type, state, settled, row}) => {
    const rows = page.locator('#threads button:not([data-kind=draft])'), at = id => page.waitForFunction(id => thread?.id === id && !navigating, id);
    await rows.nth(0).click(); await at('t1'); await rows.nth(1).click(); await at('t2');
    for (const mode of ['INSERT', 'NORMAL']) {
      await page.locator('#conversation').focus(); await key('Space', 't', 'n'); await type('Keep through history'); if (mode === 'NORMAL') await key('Escape');
      assert.equal((await state()).mode, mode); await key('Control+o'); await at('t1');
      const left = await state(); assert.equal(left.active, false); assert.equal(left.drafts, 1, 'history keeps the draft'); assert.equal(left.mode, 'NAVIGATOR', 'history restores where that view was left'); assert.doesNotMatch(left.notice, /Cannot/);
      await key('Control+i'); await at('t2');
      await page.locator('#threads [data-kind=draft]').focus(); await key('Enter'); assert.equal((await state()).text, 'Keep through history');
      await page.evaluate(() => newThread.editor.normal()); await key('Z', 'Q'); await page.waitForTimeout(60); assert.equal((await state()).drafts, 0);
    }
    await page.locator('#threads button').first().focus(); await key('a'); await page.waitForFunction(() => workTree.enabled && newThread.ready);
    await type('Try this in Mock'); await key('Control+Enter'); await settled();
    await page.waitForFunction(() => $('entries').textContent.includes('Mock mode started no agent'));
    assert.match((await state()).thread, /^demo-/);
    await page.locator('#threads [data-kind=captain]').first().focus(); await key('Shift+A'); await type('Docs'); await key('Control+Enter'); await settled();
    assert.equal(await page.locator('#title').innerText(), 'Docs'); await shot('mock-captain');
  });
  await browser.close();
  console.log('PASS create buffer: tree/chat targets, Vim modes, options, picker, :w/:wq/:q/ZQ, crew and Captain creation, refusal and retry, reload, narrow widths and local Mock creation');
})().catch(error => { console.error(error); process.exit(1); });
