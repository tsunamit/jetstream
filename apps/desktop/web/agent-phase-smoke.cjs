'use strict';
if (process.argv[2] === '--host') {
  const encoder = new TextEncoder(), streams = new Map(), committed = [];
  process.on('message', ({id, event, data, cursor, close}) => {
    if (close) return streams.get(close)?.close();
    if (event === 'transcript') committed.push(data);
    streams.get(id)?.enqueue(encoder.encode((cursor ? 'id: ' + cursor + '\n' : '') + 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'));
  });
  globalThis.fetch = async (input, init) => {
    const url = new URL(input), id = url.pathname.split('/').at(-2);
    if (url.origin !== 'https://api.capy.ai') throw Error('Wrong origin');
    if (url.pathname.endsWith('/stream')) {
      const body = new ReadableStream({start(controller) {
        streams.set(id, controller);
        init.signal.addEventListener('abort', () => { if (streams.get(id) === controller) streams.delete(id); try { controller.close(); } catch {} }, {once:true});
      }});
      return new Response(body, {headers:{'Content-Type':'text/event-stream'}});
    }
    if (url.pathname.endsWith('/projects')) return Response.json({items:[{id:'p', name:'Fixture'}]});
    if (url.pathname.endsWith('/threads')) return Response.json({items:['a', 'b'].map(name => ({id:name, projectId:'p', title:'Conversation ' + name, status:'working'})), cursor:null});
    if (url.pathname.endsWith('/messages')) return Response.json({items:[{id:'history-' + id, source:'user', text:'Please run the tests and fix what fails.', createdAt:'2026-12-24T09:00:00Z'}, ...(id === 'a' ? committed : [])], cursor:null, beforeCursor:null});
    if (url.pathname.endsWith('/captains') || url.pathname.endsWith('/models')) return Response.json({items:[], cursor:null});
    return Response.json({id:url.pathname.split('/').at(-1), hasUnreads:false});
  };
  process.argv.splice(2, 1);
  require('./server.cjs');
} else (async () => {
  const assert = require('node:assert/strict');
  const {fork} = require('node:child_process');
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const {chromium} = require('playwright-core');
  const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-phase-'));
  const port = 4800 + Math.floor(Math.random() * 400);
  const host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const base = 'http://127.0.0.1:' + port + '/';
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1180, height:820}}), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install();
    await page.goto(base);
    await page.waitForFunction(() => typeof workTree !== 'undefined' && workTree.state.data.threads.length === 2 && keyReady);
    await page.evaluate(() => openThread(workTree.state.data.threads.find(item => item.id === 'a'), {focus:'conversation'}));
    const push = (event, data, cursor) => host.send({id:'a', event, data, cursor});
    const strip = () => page.locator('#agent-phase').evaluate(node => ({tone:node.dataset.tone, text:['label', 'elapsed', 'detail', 'note'].map(part => document.getElementById('agent-phase-' + part).textContent).filter(Boolean).join(' ')}));
    const until = async pattern => { for (let i = 0; i < 100; i++) { await page.clock.runFor(100); if (pattern.test((await strip()).text)) return strip(); await new Promise(resolve => setTimeout(resolve, 20)); } throw Error('Expected ' + pattern + ', saw ' + JSON.stringify(await strip())); };
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    await page.waitForFunction(() => liveStream.state === 'streaming');
    push('status', {threadId:'a', status:'working'}); await until(/^Working/);
    await page.clock.runFor(3000);
    push('turn', {phase:'start'}); await until(/^Thinking/);
    for (let i = 0; i < 5; i++) { await page.clock.runFor(14000); push('heartbeat', {}); await until(/signal 0s/); }
    assert.match((await until(/^Thinking 1m 1\ds Live · last signal/)).tone, /active/); await shot('thinking');
    await page.clock.runFor(30000);
    assert.equal((await until(/^No signal/)).tone, 'stale');
    assert.match((await strip()).text, /Last seen: thinking for 1m 1\ds No update for [2-4]\ds/); await shot('no-signal');
    push('tool_call', {callId:'tool', name:'bash', text:'Running the test suite'}); await until(/^Running tool \d+s Running the test suite/); await shot('tool');
    push('assistant', {callId:'reply', text:'Tests pass.'}); await until(/^Writing reply/);

    await page.evaluate(() => { transcript.style.height = '60px'; transcript.style.minHeight = '0'; transcript.scrollTop = 0; ConversationBuffer.pause(); });
    const stripTop = await page.locator('#agent-phase').evaluate(node => node.getBoundingClientRect().top);
    push('assistant', {callId:'reply', text:' More while reading above.'});
    const latest = page.locator('#new-output');
    for (let i = 0; i < 50 && !await latest.isVisible(); i++) { await page.clock.runFor(100); await new Promise(resolve => setTimeout(resolve, 20)); }
    assert.equal(await latest.innerText(), 'Latest ↓'); await shot('latest');
    assert.equal(await page.locator('#agent-phase').evaluate(node => node.getBoundingClientRect().top), stripTop, 'the Latest button takes no row');
    await latest.click(); assert.equal(await latest.isVisible(), false);
    await page.evaluate(() => transcript.removeAttribute('style'));

    host.send({close:'a'}); await until(/^Reconnecting Last seen: writing reply/);
    assert.equal((await strip()).tone, 'stale'); await shot('reconnecting');
    await page.waitForFunction(() => liveStream.state === 'streaming', null, {timeout:10000});
    push('status', {threadId:'a', status:'working'}); push('turn', {phase:'start'}); await until(/^Thinking/);
    push('run', {phase:'end'}); push('status', {threadId:'a', status:'idle'}); assert.equal((await until(/^Idle/)).tone, 'rest');
    push('transcript', {id:'cmd', source:'tool', tool:'bash', text:'Running the release build', createdAt:'2026-12-24T09:01:00Z'}, '01DEMO00000000000000000001');
    push('transcript', {id:'wait', source:'tool', tool:'wait', text:'Waiting', createdAt:'2026-12-24T09:01:01Z'}, '01DEMO00000000000000000002');
    push('status', {threadId:'a', status:'waiting'}); assert.equal((await until(/^Waiting .*Last command: Running the release build/)).tone, 'waiting');
    assert.equal(await page.locator('#agent-phase .work-indicator svg').count(), 1); await shot('waiting-command');
    push('transcript', {id:'wait-2', source:'tool', tool:'wait', text:'Release build and smoke tests', createdAt:'2026-12-24T09:02:00Z'}, '01DEMO00000000000000000003');
    await until(/^Waiting .*On: Release build and smoke tests/); await shot('waiting');
    await page.evaluate(() => { const {state} = workTree; state.accept({...state.data, threads:state.data.threads.map(item => item.id === 'a' ? {...item, needsYou:true, ask:{key:'k', kind:'terminal', text:'Sign in to the registry'}} : item)}, Date.now() + 1000); workTree.render(); });
    assert.equal((await until(/^Needs you Terminal · Sign in to the registry/)).tone, 'input'); await shot('needs-you');
    await page.evaluate(() => { const {state} = workTree; state.accept({...state.data, threads:state.data.threads.map(({ask, needsYou, ...item}) => item)}, Date.now()); workTree.render(); });
    push('status', {threadId:'a', status:'idle'}); await until(/^Idle/);
    const retry = page.getByRole('button', {name:'Retry loading messages'});
    const barLayout = () => page.evaluate(() => {
      const bar = $('agent-phase').getBoundingClientRect();
      const draft = document.querySelector('#draft .cm-content').getBoundingClientRect();
      const indicator = document.querySelector('#agent-phase .work-indicator').getBoundingClientRect();
      const label = $('agent-phase-label').getBoundingClientRect();
      const end = $($('newer').hidden ? 'agent-phase-note' : 'newer').getBoundingClientRect();
      return {top:bar.top, height:bar.height, left:indicator.left - draft.left, right:end.right - draft.right,
        centered:[indicator,end].every(rect => rect.top + rect.height / 2 === label.top + label.height / 2)};
    });
    const idleLayout = await barLayout();
    assert.ok(idleLayout.centered && Math.abs(idleLayout.left) < 1 && Math.abs(idleLayout.right) < 1);
    assert.equal(await page.locator('#transcript :is(#newer,#message-health)').count(), 0);
    assert.equal(await retry.isVisible(), false);
    await shot('idle');
    await page.evaluate(async () => {
      window.restoreContent = client.content;
      client.content = async () => { throw Error('History unavailable'); };
      await loadMessages().catch(fail);
    });
    assert.match(await page.locator('#agent-phase').innerText(), /Retrying 1\/3/);
    assert.equal(await retry.isVisible(), false);
    await shot('retrying');
    await page.evaluate(async () => {
      for (let i = 0; i < 3; i++) await loadMessages().catch(fail);
      client.content = window.restoreContent;
    });
    assert.equal(await retry.isVisible(), true);
    assert.deepEqual(await barLayout(), idleLayout, 'Retry keeps the same baseline and composer edges');
    assert.equal(await page.locator('#agent-phase-label').innerText(), 'Idle');
    await shot('failure');
    await retry.focus(); await page.keyboard.press('Enter');
    await page.waitForFunction(() => !messageBusy && $('message-health').classList.contains('sr-only'));
    assert.equal(await retry.isVisible(), false);
    assert.equal(await page.locator('#notice').innerText(), '');
    await shot('recovered');
    await page.setViewportSize({width:390, height:800});
    push('turn', {phase:'start'}); push('tool_call', {callId:'long', name:'bash', text:'Running a very long command summary '.repeat(5)}); await until(/^Running tool/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); await shot('narrow');
    assert.deepEqual(errors, []);
    console.log('PASS: thinking timer, heartbeat liveness, stale signal, tool, writing, held reading position, reconnect, waiting reasons, open request, idle and narrow layout');
  } finally {
    await browser.close(); host.kill();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
