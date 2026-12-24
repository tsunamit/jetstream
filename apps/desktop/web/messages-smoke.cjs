'use strict';
if (process.argv[2] === '--host') {
  const calls = [], streams = new Set(), queue = [], history = [
    {id:'01J00000000000000000000001', source:'user', text:'Find the flaky test', createdAt:'2026-12-24T09:00:00Z'},
    {id:'01J00000000000000000000002', source:'assistant', callId:'c2', text:'It is `retry.test.ts`.\n\nThe timer leaks.', createdAt:'2026-12-24T09:01:00Z'},
    {id:'01J00000000000000000000003', source:'user', text:'Fix it', createdAt:'2026-12-24T09:02:00Z'},
    {id:'01J00000000000000000000004', source:'assistant', callId:'c4', text:'Fixed.', createdAt:'2026-12-24T09:03:00Z'}
  ];
  let sequence = 10, status = 'working', hold = null, next = null, outcome = null;
  const id = () => '01J' + String(++sequence).padStart(23, '0');
  const frame = (event, data, cursor) => { for (const stream of streams) stream.enqueue(new TextEncoder().encode((cursor ? 'id: ' + cursor + '\n' : '') + 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')); };
  process.on('message', message => {
    if (message.calls) process.send({calls:calls.splice(0)});
    if (message.status) { status = message.status; frame('status', {threadId:'a', status}); }
    if (message.hold) hold = Promise.withResolvers();
    if (message.release) { hold.resolve(); hold = null; }
    if (message.next) next = message.next;
    if (message.outcome) outcome = message.outcome;
    if (message.pickup) for (const item of queue.splice(0)) {
      const at = history.findIndex(row => row.id === item.editOf);
      if (at >= 0) history.splice(at);
      history.push(item); frame('transcript', item, item.id);
    }
  });
  globalThis.fetch = async (input, init) => {
    const url = new URL(input), path = url.pathname.replace('/api/v1/', ''), parts = path.split('/'), body = init.body && JSON.parse(init.body);
    if (init.method !== 'GET' && !path.endsWith('/read')) calls.push([path, body]);
    if (path.endsWith('/stream')) return new Response(new ReadableStream({start(controller) {
      streams.add(controller); init.signal.addEventListener('abort', () => { streams.delete(controller); try { controller.close(); } catch {} });
      controller.enqueue(new TextEncoder().encode('event: status\ndata: ' + JSON.stringify({threadId:'a', status}) + '\n\n'));
    }}), {headers:{'Content-Type':'text/event-stream'}});
    if (path === 'projects') return Response.json({items:[{id:'p', name:'Fixture'}]});
    if (path === 'folders' || path === 'models' || path === 'captains') return Response.json({items:[], cursor:null});
    const thread = {id:'a', code:'FIX-1', projectId:'p', title:'Flaky test', status, archived:false, hasUnreads:false, createdAt:'2026-12-24T09:00:00Z', lastActivityAt:'2026-12-24T09:03:00Z'};
    if (path === 'threads') return Response.json(init.method === 'POST' ? {...thread, id:'forked', title:'Forked thread'} : {items:[thread], cursor:null});
    if (path.endsWith('/messages')) return Response.json({items:parts[1] === 'a' ? history : [], cursor:null, beforeCursor:null});
    if (path.endsWith('/message')) {
      await hold?.promise;
      const fail = next; next = null;
      if (fail === 'network') throw Error('Connection lost');
      if (fail) return Response.json(fail.body || {}, {status:fail.status});
      const item = {id:id(), source:'user', text:body.text, clientKey:body.clientKey, ...(body.editOf ? {editOf:body.editOf} : {}), createdAt:new Date().toISOString()};
      queue.push(item); return Response.json({id:item.id, deduped:false});
    }
    if (/\/(cancel|send-now)$/.test(path)) {
      if (outcome) { const value = outcome; outcome = null; return Response.json({outcome:value}); }
      const at = queue.findIndex(item => item.id === parts[3]);
      if (at < 0) return Response.json({outcome:'tooLate'});
      if (path.endsWith('/cancel')) queue.splice(at, 1);
      return Response.json(path.endsWith('/cancel') ? {outcome:'cancelled'} : {outcome:'sent', id:parts[3]});
    }
    return Response.json({...thread, id:parts[1]});
  };
  process.argv.splice(2, 1);
  require('./server.cjs');
} else (async () => {
  const assert = require('node:assert/strict');
  const {fork} = require('node:child_process');
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const {chromium} = require('playwright-core');
  const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-messages-')), port = 5700 + Math.floor(Math.random() * 300);
  const host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const base = 'http://127.0.0.1:' + port + '/', browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const context = await browser.newContext({viewport:{width:1180, height:760}, permissions:['clipboard-read', 'clipboard-write']});
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    const load = async () => {
      await page.goto(base); await page.waitForFunction(() => typeof workTree !== 'undefined' && keyReady && document.querySelector('#threads [data-id=a]'));
      await page.locator('#threads [data-id=a]').click();
      await page.waitForFunction(() => thread?.id === 'a' && !messageBusy && liveStream.state === 'streaming' && document.querySelectorAll('#entries article').length > 1);
    };
    const calls = () => new Promise(resolve => { host.once('message', message => resolve(message.calls)); host.send({calls:true}); });
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const row = text => page.locator('.outbox-row', {hasText:text});
    const state = async (text, label) => { await row(text).locator('.outbox-state', {hasText:label}).waitFor(); assert.doesNotMatch(await page.locator('#entries').innerText(), new RegExp(text), text + ' is not in the chat while ' + label); };
    const send = async text => { await page.evaluate(() => insertDraft()); await page.keyboard.type(text); await page.keyboard.press('Control+Enter'); };
    const reply = () => page.evaluate(() => draft.value);
    const said = async pattern => page.waitForFunction(source => new RegExp(source).test(document.getElementById('notice').textContent), pattern.source);
    const gone = text => row(text).waitFor({state:'detached'});
    const inChat = text => page.locator('#entries article[data-role=user]', {hasText:text}).waitFor();
    const menu = page.locator('#tree-menu'), choose = async text => { await menu.waitFor(); await page.keyboard.type(text); await page.keyboard.press('Enter'); };
    const chat = async text => { await page.evaluate(value => { $('conversation').focus(); chatPosition = chatText().text.indexOf(value); paintChat(); }, text); };

    await context.route('**/outbox.js', async route => { await new Promise(resolve => setTimeout(resolve, 600)); await route.continue(); });
    await load(); await context.unroute('**/outbox.js'); await calls();
    host.send({hold:true}); await send('First follow-up');
    await state('First follow-up', 'Sending'); assert.equal(await reply(), '');
    await send('Second follow-up'); await state('Second follow-up', 'Waiting'); await shot('sending');
    await row('Second follow-up').getByRole('button', {name:'Unsend'}).click(); await gone('Second follow-up');
    assert.equal(await reply(), 'Second follow-up', 'unsending an unstarted message returns its text');
    host.send({release:true}); await state('First follow-up', 'Queued');
    assert.match(await row('First follow-up').innerText(), /Waits until the current work finishes/);
    assert.equal((await calls()).length, 1, 'the withdrawn message never left');

    await page.evaluate(() => { draft.value = 'Half a thought'; });
    await row('First follow-up').getByRole('button', {name:'Unsend'}).click(); await said(/^Unsent/); await gone('First follow-up');
    assert.equal(await reply(), 'Half a thought\n\nFirst follow-up', 'unsending keeps the draft already in Reply');
    assert.match((await calls())[0][0], /^threads\/a\/messages\/\w{26}\/cancel$/);
    await page.evaluate(() => { draft.value = ''; });

    host.send({hold:true}); await send('Changed my mind'); await state('Changed my mind', 'Sending');
    await row('Changed my mind').getByRole('button', {name:'Unsend'}).click(); await state('Changed my mind', 'Unsending');
    host.send({release:true}); await gone('Changed my mind'); assert.equal(await reply(), 'Changed my mind', 'unsend during a send waits for the receipt, then cancels');
    assert.deepEqual((await calls()).map(call => call[0].split('/').at(-1)), ['message', 'cancel']);
    await page.evaluate(() => { draft.value = ''; });

    host.send({next:{status:400}}); await send('Rejected note'); await state('Rejected note', 'Not sent'); assert.equal(await reply(), '', 'a failed message lives in one place');
    host.send({next:'network'}); await send('Lost note'); await state('Lost note', 'Not confirmed');
    await send('Queued note'); await state('Queued note', 'Queued'); await shot('waiting');
    const keys = (await calls()).map(call => call[1].clientKey);
    await load(); await state('Rejected note', 'Not'); await state('Lost note', 'Not confirmed'); await state('Queued note', 'Queued');
    await row('Lost note').getByRole('button', {name:'Retry'}).click(); await state('Lost note', 'Queued');
    assert.equal((await calls())[0][1].clientKey, keys[1], 'a retry after a reload keeps its message ID');
    await row('Rejected note').getByRole('button', {name:'Edit'}).click(); await gone('Rejected note'); assert.equal(await reply(), 'Rejected note');
    await page.evaluate(() => { draft.value = ''; });
    await page.evaluate(() => $('conversation').focus()); await page.keyboard.press('Space'); await page.keyboard.press('u'); await menu.waitFor(); await shot('waiting-menu');
    await choose('Queued'); await menu.waitFor(); await page.waitForFunction(() => /Queued note/.test($('tree-menu-title').textContent)); await choose('Unsend and discard');
    await gone('Queued note'); assert.equal(await reply(), ''); await calls();

    host.send({pickup:true}); await inChat('Lost note'); await gone('Lost note');
    assert.equal(await page.locator('#outbox').isVisible(), false); assert.equal(await page.locator('#entries article', {hasText:'Lost note'}).count(), 1);
    assert.doesNotMatch(await page.locator('#entries').innerText(), /Queued|Accepted/i, 'a delivered message carries no leftover status');
    await shot('delivered');

    await send('Raced note'); await state('Raced note', 'Queued'); host.send({outcome:'tooLate'});
    await row('Raced note').getByRole('button', {name:'Unsend'}).click(); await said(/^Too late/); await state('Raced note', 'Picked up'); assert.equal(await reply(), '');
    host.send({pickup:true}); await inChat('Raced note'); await gone('Raced note');
    await send('Urgent note'); await state('Urgent note', 'Queued'); await calls();
    await row('Urgent note').getByRole('button', {name:'Send now'}).click(); await state('Urgent note', 'Picked up'); assert.match((await calls())[0][0], /send-now$/);
    host.send({pickup:true}); await inChat('Urgent note');

    await chat('retry.test.ts'); await page.keyboard.press('m'); await menu.waitFor();
    assert.match(await menu.innerText(), /RECEIVED MESSAGE/); assert.doesNotMatch(await menu.innerText(), /Edit and resend/); await shot('received-menu');
    await choose('copy'); await said(/^Copied/); assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'It is `retry.test.ts`.\n\nThe timer leaks.');
    await chat('retry.test.ts'); await page.keyboard.press('m'); await choose('quote');
    await page.waitForFunction(() => draft.value.startsWith('> It is `retry.test.ts`.\n>\n> The timer leaks.\n\n'));
    await page.evaluate(() => { draft.value = 'My other draft'; });

    await page.locator('#entries article', {hasText:'Fix it'}).locator('.message-menu').click(); await menu.waitFor();
    assert.match(await menu.innerText(), /YOUR MESSAGE[\s\S]*Edit and resend[\s\S]*Rewinds this thread/); await shot('sent-menu'); await page.keyboard.press('Enter');
    await page.locator('.outbox-row[data-editing]').waitFor(); assert.equal(await reply(), 'Fix it'); await shot('editing');
    await page.getByRole('button', {name:'Cancel edit'}).click(); assert.equal(await reply(), 'My other draft');
    await page.locator('#entries article', {hasText:'Fix it'}).click({button:'right', position:{x:200, y:10}}); await choose('edit');
    await page.locator('.outbox-row[data-editing]').waitFor(); await load(); await page.locator('.outbox-row[data-editing]').waitFor();
    assert.equal(await reply(), 'Fix it', 'an edit survives a reload'); await calls();
    host.send({next:{status:409, body:{_tag:'capy/EditNotAllowed', reason:'not_settled'}}});
    await page.evaluate(() => { draft.value = 'Fix it and add a test'; }); await page.locator('#send').click();
    await state('Fix it and add a test', 'Not sent'); assert.match(await row('Fix it and add a test').innerText(), /Wait for the agent/); assert.equal(await reply(), 'My other draft', 'the other draft returns');
    await row('Fix it and add a test').getByRole('button', {name:'Retry'}).click(); await state('Fix it and add a test', 'Queued');
    assert.equal((await calls()).at(-1)[1].editOf, '01J00000000000000000000003');
    host.send({pickup:true}); await inChat('Fix it and add a test');
    assert.deepEqual(await page.locator('#entries article .markdown').allInnerTexts().then(texts => texts.map(text => text.split('\n')[0])), ['Find the flaky test', 'It is retry.test.ts.', 'Fix it and add a test'], 'an edit replaces everything after it');

    await chat('retry.test.ts'); await page.keyboard.press('m'); await choose('fork'); await page.waitForFunction(() => newThread.active && !newThread.loading); await shot('fork');
    await page.keyboard.press('Control+Enter'); await said(/^Write what the fork/); await calls();
    await page.keyboard.type('Check the other timers'); await page.keyboard.press('Control+Enter'); await page.waitForFunction(() => !newThread.active);
    const created = (await calls()).find(call => call[0] === 'threads')[1];
    assert.match(created.message, /^Check the other timers\n\nForked from \[Flaky test\]\(https:\/\/capy\.ai\/thread\/a\) at this message \(from the agent, 2026-12-24T09:01:00Z\):\n\n> It is `retry/); assert.equal(created.projectId, 'p');
    await load(); await send('Narrow note'); await state('Narrow note', 'Queued'); await page.setViewportSize({width:520, height:700}); await shot('narrow');
    const box = await page.locator('#outbox').boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= 521, 'the waiting area fits a narrow window');
    assert.deepEqual(errors, []);
    console.log('PASS: sending, waiting, queued, unsend before and during a send, failure, reload, retry, late unsend, send now, delivery, message menus, copy, quote, edit, fork and narrow layout');
  } finally {
    await browser.close(); host.kill();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
