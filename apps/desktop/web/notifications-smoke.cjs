'use strict';
if (process.argv[2] === '--host') {
  const base = {projectId:'p', archived:false, status:'working', hasUnreads:false, createdAt:'2026-12-20T09:00:00Z'};
  const thread = (id, title, extra) => ({...base, id, code:'FIX-' + id.toUpperCase(), title, lastActivityAt:new Date().toISOString(), ...extra});
  const rows = [thread('home', 'Plan the week', {status:'idle'}), thread('a', 'Fix the login redirect'), thread('b', 'Speed up the build'), thread('c', 'Migrate the settings page to the new layout'), thread('crew', 'Inspect the signed bundle', {captain:{jamId:'cap'}}), ...[1, 2, 3, 4, 5, 6].map(n => thread('m' + n, 'Batch job ' + n))];
  const captains = [thread('cap', 'Release captain', {name:'Release captain', status:'idle'})];
  const replies = {a:'## Fixed\n\nThe login page now sends you back to the **page you came from**. The old code dropped the `next` parameter when the session had expired, so everyone landed on the home page.\n\nAll 31 tests pass. The pull request is ready for you to review, and nothing else is needed before it can ship.', b:'The build failed because the cache key changed.', crew:'The bundle is signed and the checksum matches.'};
  globalThis.fetch = async (input, init) => {
    const url = new URL(input), path = url.pathname.replace('/api/v1/', ''), parts = path.split('/');
    if (url.origin !== 'https://api.capy.ai') throw Error('Wrong origin');
    if (path.endsWith('/stream')) return new Response(new ReadableStream({start(controller) { init.signal.addEventListener('abort', () => { try { controller.close(); } catch {} }); }}), {headers:{'Content-Type':'text/event-stream'}});
    if (path === 'projects') return Response.json({items:[{id:'p', name:'Fixture'}]});
    if (path === 'folders' || path === 'models') return Response.json({items:[], cursor:null});
    if (path === 'threads') return Response.json({items:rows, cursor:null});
    if (path === 'captains') return Response.json({items:captains, cursor:null});
    if (path.endsWith('/messages')) return Response.json({items:[{id:parts[1] + '1', source:'user', text:'Please take care of this.', createdAt:'2026-12-27T08:00:00Z'}, {id:parts[1] + '2', source:'assistant', text:replies[parts[1]] ?? 'Done with ' + parts[1] + '.', createdAt:'2026-12-27T08:01:00Z'}], cursor:null, beforeCursor:null});
    return Response.json([...rows, ...captains].find(item => item.id === parts[1]));
  };
  process.on('message', changes => { for (const [id, change] of Object.entries(changes)) Object.assign([...rows, ...captains].find(item => item.id === id), change, {lastActivityAt:new Date().toISOString()}); process.send('ok'); });
  process.argv.splice(2, 1);
  require('./server.cjs');
} else (async () => {
  const assert = require('node:assert/strict'), {fork} = require('node:child_process'), {once} = require('node:events');
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const {chromium} = require('playwright-core');
  const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-notifications-')), port = 6400 + Math.floor(Math.random() * 200);
  const host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43), JETSTREAM_WEB_TOKEN:''}});
  const base = 'http://127.0.0.1:' + port + '/', browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await (await browser.newContext({viewport:{width:1280, height:800}})).newPage(), errors = [];
    page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
    const load = async () => { await page.goto(base); await page.waitForFunction(() => typeof notifications !== 'undefined' && workTree.state.data.threads.length === 11 && keyReady && notifications.log.known.size); };
    const change = async changes => { host.send(changes); await once(host, 'message'); };
    const update = async changes => { await change(changes); await page.evaluate(() => workTree.refresh(true)); };
    const press = async keys => { await page.locator('#conversation').focus(); for (const key of keys.split(' ')) await page.keyboard.press(key); };
    const settle = () => page.evaluate(() => Promise.allSettled($('notifications').getAnimations({subtree:true}).map(item => item.finished)));
    const titles = () => page.locator('.notification:not(.leaving) .notification-title').allTextContents();
    const count = n => page.waitForFunction(n => notifications.toasts.length === n, n);
    const gone = () => page.waitForFunction(() => !$('notifications').matches(':popover-open') && !$('notifications').childElementCount);
    const at = id => page.waitForFunction(id => thread?.id === id && !picker.open, id);
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const list = () => page.evaluate(() => matches.map(item => item.threadId + (item.fresh ? '*' : '')).join(' '));

    await load();
    await page.evaluate(() => openThread(knownContext('home'), {projectId:'p', focus:'conversation'})); await at('home');
    assert.deepEqual(await titles(), [], 'loading shows nothing');

    await update({a:{status:'idle', hasUnreads:true}}); await count(1);
    const entering = await page.evaluate(() => { const style = getComputedStyle(document.querySelector('.notification')); return {moving:document.querySelector('.notification').getAnimations().length > 0, opacity:Number(style.opacity)}; });
    assert.ok(entering.moving && entering.opacity < 1, 'a banner slides in');
    await settle();
    assert.match(await page.locator('.notification').innerText(), /Finished[\s\S]*Fix the login redirect[\s\S]*Fixture · FIX-A[\s\S]*Fixed · The login page now sends you back to the page you came from/);
    const box = await page.locator('.notification-banner').boundingBox();
    assert.ok(box.width >= 900 && Math.abs(box.x + box.width / 2 - 640) < 2, 'banners are wide and centered');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'conversation', 'a banner does not take focus');
    await update({b:{status:'failed'}}); await count(2);
    await update({c:{ask:{key:'k', text:'Keep the old page for one more release, or remove it now?'}, needsYou:true}}); await count(3); await settle();
    assert.deepEqual(await titles(), ['Migrate the settings page to the new layout', 'Speed up the build', 'Fix the login redirect'], 'newest is on top');
    assert.match(await page.locator('.notification').first().innerText(), /Keep the old page for one more release/);
    await shot('banners');

    await page.evaluate(() => { notifications.dismiss(notifications.toasts[1]); }); await page.waitForTimeout(160); await shot('sliding-out');
    await page.waitForFunction(() => document.querySelectorAll('.notification').length === 2);
    await press('Space r x'); await gone();

    await press('Space r n'); await page.waitForFunction(() => picker.open && !pickerLoading);
    assert.equal(await list(), 'c* b* a*'); assert.equal(await page.evaluate(() => document.activeElement.id), 'picker-list', 'the list opens in Normal');
    await page.keyboard.press('j'); await page.keyboard.press('j'); await page.locator('#preview-text').getByText('All 31 tests pass').waitFor(); await shot('list');
    await page.keyboard.press('/'); await page.keyboard.type('failed'); assert.equal(await list(), 'b*');
    await page.keyboard.press('Enter'); await at('b');
    await press('Space r n'); await page.waitForFunction(() => picker.open && !pickerLoading); assert.equal(await list(), 'c* b a*', 'opening marks it seen'); await page.keyboard.press('Escape');
    await press('Space r o'); await at('c'); await press('Space r o'); await at('a');
    await press('Space r o'); assert.equal(await page.locator('#toast').innerText(), 'No new notifications');

    await update({a:{status:'working'}}); await update({a:{status:'idle'}});
    assert.deepEqual([await page.evaluate(() => notifications.log.items[0].threadId + notifications.log.items[0].seen), await titles()], ['atrue', []], 'the open chat is recorded without a banner');
    await update({crew:{status:'idle'}}); await count(1); assert.match(await page.locator('.notification').innerText(), /crew of Release captain/);
    await page.locator('.notification-banner').click(); await at('crew'); await gone();

    await update(Object.fromEntries([1, 2, 3, 4, 5, 6].map(n => ['m' + n, {status:'idle'}]))); await count(4); await settle();
    assert.equal(await page.locator('.notification[data-kind=more]').count(), 1); assert.match(await page.locator('.notification[data-kind=more]').innerText(), /3 more/); await shot('batch');
    await page.locator('.notification-banner').first().hover(); await page.waitForTimeout(9000); assert.equal((await titles()).length, 4, 'pointing at the stack holds it');
    await page.mouse.move(640, 700); await page.waitForTimeout(7000); assert.equal((await titles()).length, 4); await gone();

    await update({crew:{status:'working'}, b:{status:'working'}}); await page.evaluate(() => openThread(knownContext('home'), {projectId:'p', focus:'conversation'}));
    await page.evaluate(() => { $('notification-crew').click(); });
    await update({crew:{status:'idle'}, b:{status:'idle'}}); await count(1); assert.deepEqual(await titles(), ['Speed up the build'], 'crew threads can be skipped');
    await press('Space r x'); await gone(); await update({a:{status:'working'}});
    await page.goto('about:blank'); await change({a:{status:'idle'}}); await load();
    await count(1); assert.deepEqual(await titles(), ['Fix the login redirect'], 'a finish while closed shows on return');
    assert.equal(await page.evaluate(() => notifications.log.items.length), 14, 'the list survives a reload');
    assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('page you came from')), false, 'message text is not stored');
    await page.setViewportSize({width:390, height:760}); await settle(); await shot('narrow');
    const narrow = await page.locator('.notification-banner').boundingBox(); assert.ok(narrow.x >= 0 && narrow.x + narrow.width <= 390);
    await page.evaluate(() => notifications.clear()); await gone(); await page.setViewportSize({width:1280, height:800});
    await page.locator('#workspace-actions > summary').click(); await page.locator('#open-settings').click(); await page.locator('#notification-banners').scrollIntoViewIfNeeded();
    const checks = () => page.evaluate(() => ['notification-banners', 'notification-crew'].map(id => [$(id).checked, $(id).disabled]));
    assert.deepEqual(await checks(), [[true, false], [false, false]], 'the crew choice survives a reload'); await shot('settings');
    await page.locator('#notification-crew').check(); await page.keyboard.press('Escape');
    await update({crew:{status:'working'}}); await update({crew:{status:'idle'}}); await count(1); assert.deepEqual(await titles(), ['Inspect the signed bundle'], 'crew banners come back');
    await page.evaluate(() => $('notification-crew').click()); await gone();
    await page.evaluate(() => $('notification-banners').click()); assert.deepEqual(await checks(), [[false, false], [false, true]]);
    await update({b:{status:'working'}}); await update({b:{status:'idle'}}); await page.waitForTimeout(1700); assert.deepEqual(await titles(), []); assert.equal(await page.evaluate(() => notifications.log.items[0].threadId), 'b');
    await page.emulateMedia({reducedMotion:'reduce'}); await page.evaluate(() => $('notification-banners').click());
    await update({b:{status:'working'}}); await update({b:{status:'idle'}}); await count(1);
    assert.equal(await page.locator('.notification').evaluate(node => getComputedStyle(node).transform), 'none', 'reduced motion only fades');
    assert.deepEqual(errors, []);
    console.log('PASS notifications: banners, stacking, slide out, batches, hover, list, seen state, next, crew setting, return after closing, narrow and reduced motion');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
