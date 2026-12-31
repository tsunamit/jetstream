'use strict';
if (process.argv[2] === '--host') {
  const encoder = new TextEncoder(), streams = new Map();
  process.on('message', ({event, data, cursor}) => {
    for (const stream of streams.values()) stream.enqueue(encoder.encode((cursor ? 'id: ' + cursor + '\n' : '') + 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'));
  });
  const history = Array.from({length:Number(process.env.HISTORY || 6)}, (_, index) => ({id:'history-' + index, source:index % 2 ? 'assistant' : 'user', text:'Message ' + index + ' with **some** text.\n\n- one\n- two', createdAt:'2026-12-24T09:00:00Z'}));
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
    if (url.pathname.endsWith('/threads')) return Response.json({items:[{id:'a', projectId:'p', title:'Conversation a', status:'working'}], cursor:null});
    if (url.pathname.endsWith('/messages')) return Response.json({items:history, cursor:null, beforeCursor:null});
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
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-typing-'));
  const port = 5200 + Math.floor(Math.random() * 400);
  const host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const base = 'http://127.0.0.1:' + port + '/';
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const reply = 'I found the **cause of the flash**. The old request still updates the banner, see [the timer docs](https://example.com/timers) for `clearTimeout`.\n\n## What changed\n\n1. Cancel the **old timer** when you switch.\n2. Ignore *late* replies.\n   - Including the `offline` one\n\n```ts\nexport function onThreadChange() {\n  clearTimeout(bannerTimer);\n}\n```\n\n| Check | Result |\n|---|---|\n| Unit tests | **31 passed** |\n| Offline | Works |\n\n> Going offline still shows the banner.\n\nThat should be everything 👩‍👩‍👧.';
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await wait(100); }
    const context = await browser.newContext({viewport:{width:1000, height:760}});
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForFunction(() => typeof workTree !== 'undefined' && workTree.state.data.threads.length === 1 && keyReady);
    await page.evaluate(() => openThread(workTree.state.data.threads[0], {focus:'conversation'}));
    await page.waitForFunction(() => liveStream.state === 'streaming' && !messageBusy);
    let cursor = 0;
    const push = (event, value) => host.send({event, data:value, ...(event === 'transcript' ? {cursor:'01J' + String(++cursor).padStart(23, '0')} : {})});
    const body = call => page.locator('[data-preview="' + call + '"] .markdown');
    const watch = call => page.evaluate(call => {
      globalThis.frames = [];
      let last = performance.now();
      const sample = now => {
        const live = document.querySelector('[data-preview="' + call + '"] .markdown'), done = document.querySelector('[data-message-id="' + call + '-done"] .markdown');
        const node = done ?? live;
        if (node) frames.push({text:node.innerText, height:node.getBoundingClientRect().height, wrap:[...node.querySelectorAll('p')].slice(0, 1).flatMap(line => { const range = document.createRange(); range.selectNodeContents(line); return [...range.getClientRects()].map(rect => Math.round(rect.width)); }).join(), gap:transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight, ms:now - last, done:Boolean(done)});
        last = now;
        if (!done) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }, call);

    push('status', {threadId:'a', status:'working'}); push('turn', {phase:'start'});
    await watch('reply');
    for (let i = 0; i < reply.length; i += 23) {
      push('assistant', {callId:'reply', text:reply.slice(i, i + 23)}); await wait(110);
      if (shots && [6, 18, 24].includes(i / 23)) await page.screenshot({path:path.join(shots, 'typing-' + i / 23 + '.png')});
    }
    if (shots) await page.screenshot({path:path.join(shots, 'typed.png')});
    push('transcript', {id:'reply-done', source:'assistant', callId:'reply', text:reply, createdAt:'2026-12-24T09:01:00Z'});
    await page.waitForFunction(() => frames.at(-1)?.done);
    if (shots) await page.screenshot({path:path.join(shots, 'committed.png')});
    const frames = await page.evaluate(() => frames);
    const live = frames.filter(frame => !frame.done), sizes = live.map(frame => frame.text.length);
    const steps = sizes.slice(1).map((size, index) => size - sizes[index]);
    const moving = steps.filter(step => step > 0);
    console.log('frames ' + live.length + ', growing ' + moving.length + ', largest step ' + Math.max(...moving) + ', slowest frame ' + Math.round(Math.max(...live.slice(1).map(frame => frame.ms))) + 'ms, final height change ' + (frames.at(-1).height - live.at(-1).height));
    assert.ok(moving.length > 100, 'text grows over many frames, not once per chunk');
    assert.ok(Math.max(...moving) < 40, 'no chunk lands at once');
    for (const {text} of live) assert.doesNotMatch(text, /\*|`|^#|\]\(|https:|\|/m, 'no raw Markdown is ever visible: ' + text.slice(-60));
    assert.ok(live.every(frame => frame.gap < 3), 'the view stays at the latest text');
    assert.ok(frames.at(-1).text.startsWith(live.at(-1).text) && frames.at(-1).text.length - live.at(-1).text.length < 12, 'typing finishes, give or take the last frame, before the saved reply takes over');
    assert.ok(Math.abs(frames.at(-1).height - live.at(-1).height) < 2, 'the saved reply does not move the page');
    assert.equal(frames.at(-1).wrap, live.at(-1).wrap, 'the saved reply wraps the same way');

    push('assistant', {callId:'held', text:'Stable first words, then **more'});
    await page.waitForFunction(() => document.querySelector('[data-preview="held"] strong')?.textContent === 'more');
    await page.evaluate(() => { const node = document.querySelector('[data-preview="held"] p').firstChild, range = document.createRange(); range.setStart(node, 0); range.setEnd(node, 12); getSelection().removeAllRanges(); getSelection().addRange(range); });
    push('assistant', {callId:'held', text:' bold** and the rest.\n\nAnother paragraph.'});
    await page.waitForFunction(() => document.querySelector('[data-preview="held"]').textContent.includes('Another paragraph.'));
    assert.equal(await page.evaluate(() => getSelection().toString()), 'Stable first', 'a selection survives typing');
    await page.evaluate(() => getSelection().removeAllRanges());

    push('assistant', {callId:'unsafe', text:'<img src=x onerror=alert(1)> ![pic](https://example.com/a.png) [x](javascript:alert(1)) end'});
    await page.waitForFunction(() => document.querySelector('[data-preview="unsafe"]')?.textContent.endsWith('end'));
    assert.equal(await body('unsafe').locator('img,script,[href],[onerror]').count(), 0);

    push('turn', {phase:'end', outcome:'dropped'}); push('run', {phase:'end'});
    await page.waitForFunction(() => !document.querySelector('[data-preview]'));

    await page.emulateMedia({reducedMotion:'reduce'});
    push('turn', {phase:'start'}); await watch('still');
    push('assistant', {callId:'still', text:'With reduced motion each update shows up whole, without typing. '.repeat(8)});
    await page.waitForFunction(() => document.querySelector('[data-preview="still"]')?.textContent.length > 400);
    assert.equal(new Set(await page.evaluate(() => frames.map(frame => frame.text.length).filter(Boolean))).size, 1);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS typing: steady characters, no raw Markdown, follows the end, clean handover, selection, safe content, dropped turns and reduced motion');
  } finally {
    await browser.close(); host.kill();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
