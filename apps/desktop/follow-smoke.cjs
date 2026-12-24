const {_electron} = require('./test-support.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');

(async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'jetstream-follow-'));
  let app;
  try {
    app = await _electron.launch({args:['.', '--demo', '--no-sandbox', '--disable-gpu', '--user-data-dir=' + profile], env:{...process.env, CAPY_API_KEY:''}});
    const page = await app.firstWindow(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => typeof keyReady !== 'undefined' && typeof liveStream !== 'undefined' && keyReady && !messageBusy);
    await app.evaluate(() => {
      global.connections = new Map(); global.posts = []; global.gate = null; global.delivered = [];
      global.fetch = async (url, init) => {
        const u = new URL(url), id = u.pathname.split('/').at(-2);
        if (u.origin !== 'https://api.capy.ai') throw Error('Unexpected fixture origin');
        if (u.pathname.endsWith('/stream')) {
          let controller;
          const body = new ReadableStream({start(c) { controller = c; }});
          connections.set(id, controller);
          init.signal.addEventListener('abort', () => { try { controller.close(); } catch {} if (connections.get(id) === controller) connections.delete(id); }, {once:true});
          return new Response(body, {headers:{'Content-Type':'text/event-stream'}});
        }
        if (init.method === 'POST') return new Promise((resolve, reject) => posts.push({resolve, reject, body:JSON.parse(init.body)}));
        if (u.pathname.endsWith('/projects')) return Response.json({items:[{id:'p', name:'Follow fixture'}]});
        if (u.pathname.endsWith('/captains')) return Response.json({items:[], cursor:null});
        if (u.pathname.endsWith('/threads')) return Response.json({items:['a','b'].map(id => ({id, projectId:'p', title:'Follow ' + id, status:'idle'})), cursor:null});
        if (u.pathname.endsWith('/messages')) {
          if (id === 'b') await new Promise(resolve => { gate = resolve; });
          return Response.json({items:Array.from({length:12}, (_, i) => ({id:id + '-' + i, source:i % 2 ? 'assistant' : 'user', text:Array.from({length:8}, (_, n) => 'Message ' + i + ' line ' + n).join('\n\n'), createdAt:'2026-12-08T03:00:00Z'})).concat(id === 'a' ? delivered : []), cursor:null, beforeCursor:null});
        }
        throw Error('Unimplemented fixture route ' + u.pathname);
      };
    });
    await page.evaluate(() => { $('workspace-actions').open = true; });
    await page.locator('#connect').click();
    await page.locator('#key').fill('capy_' + 'x'.repeat(43));
    await page.locator('#save-key').click();
    await page.waitForFunction(() => typeof demoMode !== 'undefined' && !demoMode && typeof workTree !== 'undefined' && workTree.loaded && keyReady);
    const gap = () => page.evaluate(() => transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight);
    const settled = () => page.evaluate(() => new Promise(resolve => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(resolve)), 250)));
    const atTail = async message => { await settled(); assert.ok(await gap() < 3, message + ' (gap ' + await gap() + ')'); };
    const push = (event, data) => app.evaluate((_, {event, data}) => connections.get('a').enqueue(new TextEncoder().encode('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')), {event, data});
    let chunk = 0;
    const write = async () => { const text = 'chunk ' + ++chunk; await push('assistant', {callId:'reply', text:text + '\n' + 'more\n'.repeat(12)}); await page.waitForFunction(text => document.querySelector('[data-preview="reply"]')?.textContent.includes(text), text); };
    const wheel = async delta => {
      const box = await page.locator('#transcript').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const before = await gap();
      await page.mouse.wheel(0, delta);
      if (delta < 0 || before > 2) await page.waitForFunction(({before, up}) => { const now = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight; return up ? now > before + 100 : now < 3; }, {before, up:delta < 0});
      await settled();
    };
    const open = id => page.evaluate(id => { openThread(workTree.state.data.threads.find(row => row.id === id), {focus:'conversation'}); }, id);
    const submit = text => page.evaluate(text => { draft.value = text; $('composer').requestSubmit($('send')); return draft.value; }, text);

    await open('b');
    await page.waitForFunction(() => thread?.id === 'b' && messageBusy);
    await page.locator('#edit-reply').click();
    await page.keyboard.type('typing while history loads');
    await app.evaluate(() => gate());
    await page.waitForFunction(() => $('entries').children.length === 12);
    await atTail('input during loading must not cancel the landing at the latest message');

    await open('a');
    await page.waitForFunction(() => thread?.id === 'a' && !messageBusy && liveStream.state === 'streaming');
    await atTail('opening lands at the latest message');
    await write(); await atTail('streamed text is followed');
    await page.locator('#entries article').last().click();
    await write(); await atTail('clicking a message keeps following');
    await wheel(200);
    await write(); await atTail('scrolling down at the bottom keeps following');
    await page.setViewportSize({width:900, height:560}); await atTail('resizing keeps the tail');

    await wheel(-500);
    const held = await page.evaluate(() => transcript.scrollTop);
    await write(); await settled();
    assert.equal(await page.evaluate(() => transcript.scrollTop), held, 'scrolling up holds the reading position');
    assert.equal(await page.locator('#new-output').isVisible(), true);
    await page.evaluate(() => { transcript.style.display = 'none'; }); await settled();
    await page.evaluate(() => { transcript.style.display = ''; }); await settled();
    assert.equal(await page.evaluate(() => transcript.scrollTop), held, 'covering the conversation keeps the reading position');
    await wheel(10000);
    assert.equal(await page.locator('#new-output').isVisible(), false, 'reaching the bottom clears the new-output notice');
    await write(); await atTail('returning to the bottom follows again');
    await page.locator('#conversation').focus();
    await page.keyboard.press('k'); await page.keyboard.press('g'); await page.keyboard.press('g');
    await write(); await settled();
    assert.ok(await gap() > 100, 'moving the chat cursor holds the reading position');
    await page.keyboard.press('Shift+G');
    await write(); await atTail('G follows again');

    await wheel(-500);
    assert.equal(await submit('First message'), '', 'the reply clears on submit, before the request settles');
    await atTail('sending returns to the latest message');
    await write(); await atTail('the response to a sent message is followed');
    assert.equal(await submit('Second message'), '', 'a message submitted during a send also clears');
    await page.evaluate(() => { draft.value = 'Newer draft'; });
    assert.equal(await app.evaluate(() => posts.length), 1, 'sends go out in order');
    await app.evaluate(() => posts[0].resolve(Response.json({id:'01J00000000000000000000001', deduped:false})));
    await page.waitForFunction(() => [...outgoing.items.values()][0].state === 'accepted');
    await settled();
    assert.deepEqual(await app.evaluate(() => posts.map(post => post.body.text)), ['First message', 'Second message']);
    await app.evaluate(() => posts[1].resolve(Response.json({id:'01J00000000000000000000002', deduped:false})));
    await page.waitForFunction(() => !pending);
    assert.equal(await page.evaluate(() => draft.value), 'Newer draft', 'text typed during a send stays');

    await submit('Rejected message'); await settled();
    await app.evaluate(() => posts[2].resolve(new Response('', {status:400})));
    await page.waitForFunction(() => !pending);
    assert.equal(await page.evaluate(() => draft.value), '', 'a failed send keeps its text in the waiting area only');
    assert.match(await page.locator('#outbox [data-outgoing="failed"]').innerText(), /Rejected message/);
    await page.locator('[data-outgoing="failed"] button').first().click();
    await settled();
    await app.evaluate(() => posts[3].reject(Error('Connection lost')));
    await page.waitForFunction(() => !pending && document.querySelector('[data-outgoing="failed"]'));
    await app.evaluate(() => { delivered = [{id:'01J00000000000000000000003', clientKey:posts[3].body.clientKey, source:'user', text:'Rejected message', createdAt:'2026-12-08T03:05:00Z'}]; });
    await page.locator('#refresh').evaluate(button => button.click());
    await page.waitForFunction(() => draft.value === '' && !document.querySelector('[data-outgoing="failed"]'));
    if (process.argv[2]) {
      await settled();
      await fs.mkdir(process.argv[2], {recursive:true});
      const png = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().toString('base64'));
      await fs.writeFile(path.join(process.argv[2], 'follow-after-send.png'), Buffer.from(png, 'base64'));
    }
    assert.deepEqual(errors, []);
    console.log('PASS follow: loading, streaming, click, wheel, resize, chat motions, send, queued sends, failure, retry and late delivery');
  } finally {
    if (app) await app.close();
    await fs.rm(profile, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
