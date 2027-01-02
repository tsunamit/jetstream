const {_electron} = require('./test-support.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');

(async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'jetstream-buffer-'));
  let app;
  try {
    app = await _electron.launch({args:['.', '--demo', '--no-sandbox', '--disable-gpu', '--user-data-dir=' + profile], env:{...process.env, CAPY_API_KEY:''}});
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => typeof liveStream !== 'undefined' && keyReady && thread?.id === 't1' && !messageBusy);
    await app.evaluate(() => {
      global.connections = new Map(); global.posts = 0; global.extra = []; global.answerSuffix = ''; global.toolText = 'tool needle\nactual fake-API output\n'.repeat(15);
      global.fetch = async (url, init) => {
        const u = new URL(url), id = u.pathname.split('/').at(-2);
        if (u.origin !== 'https://api.capy.ai') throw Error('Unexpected fixture origin');
        if (u.pathname.endsWith('/stream')) {
          let controller;
          const body = new ReadableStream({start(c) { controller = c; }});
          const entry = {controller}; connections.set(id, entry);
          init.signal.addEventListener('abort', () => { try { controller.close(); } catch {} if (connections.get(id) === entry) connections.delete(id); }, {once:true});
          return new Response(body, {headers:{'Content-Type':'text/event-stream'}});
        }
        if (init.method === 'POST') { posts++; return Response.json({id:'queued-fixture', deduped:false}); }
        if (u.pathname.endsWith('/projects')) return Response.json({items:[{id:'p', name:'Buffer fake API'}]});
        if (u.pathname.endsWith('/captains')) return Response.json({items:[], cursor:null});
        if (u.pathname.endsWith('/threads')) return Response.json({items:['a','b'].map(id => ({id,projectId:'p',title:'Buffer '+id,status:'idle'})),cursor:null});
        if (u.pathname.endsWith('/messages')) return Response.json({
          items:[
            {id:'question-'+id,source:'user',text:'Review the output without moving my reading cursor.',createdAt:'2026-12-08T03:00:00Z'},
            {id:'answer-'+id,source:'assistant',text:'## Reading buffer\n\n'+Array.from({length:50}, (_,i) => 'Stable reading line '+i).join('\n')+answerSuffix,createdAt:'2026-12-08T03:01:00Z'},
            {id:'tool-'+id,source:'tool',text:toolText,createdAt:'2026-12-08T03:02:00Z'},
            {id:'last-'+id,source:'assistant',text:'The output above is from the fake API, not a real build.',createdAt:'2026-12-08T03:03:00Z'}, ...extra
          ],cursor:null,beforeCursor:null
        });
        throw Error('Unimplemented fixture route '+u.pathname);
      };
    });
    await page.locator('#status-connection').click();
    await page.locator('#key').fill('capy_' + 'x'.repeat(43));
    await page.locator('#save-key').click();
    await page.waitForFunction(() => !demoMode && workTree.loaded && keyReady);
    await page.addStyleTag({path:path.join(__dirname, 'conversation-buffer.css')});
    const open = async id => {
      await page.evaluate(id => openThread(workTree.state.data.threads.find(row => row.id === id), {focus:'conversation'}), id);
      await page.waitForFunction(id => thread?.id === id && !messageBusy && liveStream.state === 'streaming', id);
    };
    const push = async (event, data) => app.evaluate((_, {event,data}) => {
      connections.get('a').controller.enqueue(new TextEncoder().encode('event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n'));
    }, {event,data});
    await open('a');
    assert.equal(await page.locator('#entries .message-role').count(), 4);
    assert.equal(await page.locator('#entries .message-role').first().evaluate(node => getComputedStyle(node).clipPath), 'none');
    const fold = page.locator('[data-message-id="tool-a"] details.conversation-fold');
    assert.equal(await fold.getAttribute('open'), '');
    await page.evaluate(() => {
      chatPosition = chatText().text.indexOf('tool needle') + 3;
      globalThis.toolLocation = chatLocation(chatPosition);
      ConversationBuffer.toggleFold();
    });
    assert.equal(await fold.getAttribute('open'), null);
    assert.match(await fold.locator('.markdown').textContent(), /tool needle/);
    assert.equal(await page.evaluate(() => chatText().text.includes('tool needle')), false);
    assert.match(await page.evaluate(() => chatText().text.slice(restoreChatLocation(toolLocation))), /^Public tool output/);
    assert.equal(await page.evaluate(() => findChat(1)), false);
    await page.evaluate(() => {
      chatQuery = 'tool needle';
      globalThis.hiddenSearch = findChat(1);
      ConversationBuffer.toggleFold();
      globalThis.expandedSearch = findChat(1);
    });
    assert.equal(await page.evaluate(() => hiddenSearch), false);
    assert.equal(await page.evaluate(() => expandedSearch), true);
    await page.evaluate(() => ConversationBuffer.toggleFold());
    await open('b'); await open('a');
    assert.equal(await fold.getAttribute('open'), null);
    await page.evaluate(() => {
      chatPosition = chatText().text.indexOf('Stable reading line 15') + 7;
      paintChat();
      const piece = chatText().pieces.find(p => p.start <= chatPosition && p.end > chatPosition);
      const range = document.createRange(); range.setStart(piece.node, 7); range.setEnd(piece.node, 18);
      getSelection().removeAllRanges(); getSelection().addRange(range);
      globalThis.pollBefore = {text:getSelection().toString(),scroll:transcript.scrollTop,location:chatLocation(chatPosition)};
    });
    await app.evaluate(() => { answerSuffix = '\nUpdated by a simulated poll.'; toolText += '\nUpdated tool output.'; });
    const poll = await page.evaluate(async () => {
      const restore = ConversationBuffer.captureUpdate();
      await loadMessages(false, false);
      restore();
      return {text:getSelection().toString(),scroll:transcript.scrollTop,location:chatLocation(chatPosition)};
    });
    assert.equal(poll.text, await page.evaluate(() => pollBefore.text));
    assert.equal(poll.scroll, await page.evaluate(() => pollBefore.scroll));
    assert.equal(poll.location.messageId, 'answer-a');
    assert.equal(await fold.getAttribute('open'), null);
    await page.evaluate(() => getSelection().removeAllRanges());
    await page.evaluate(() => {
      $('conversation').focus();
      chatPosition = chatText().text.indexOf('Stable reading line 15') + 7;
      chatAnchor = chatPosition + 8; paintChat(); transcript.scrollTop -= 20;
      globalThis.beforeVisual = {text:chatText().text.slice(selectedChat(chatText()).from,selectedChat(chatText()).to),scroll:transcript.scrollTop,mode:composer.mode()};
    });
    await push('assistant', {callId:'writing',text:'Simulated streaming output from fake API.'});
    await page.waitForFunction(() => document.querySelector('[data-preview="writing"]'));
    assert.deepEqual(await page.evaluate(() => ({text:chatText().text.slice(selectedChat(chatText()).from,selectedChat(chatText()).to),scroll:transcript.scrollTop,mode:composer.mode()})), await page.evaluate(() => beforeVisual));
    assert.equal(await page.locator('#new-output').isVisible(), true);
    await page.evaluate(() => ConversationBuffer.follow());
    assert.equal(await page.evaluate(() => transcript.scrollTop), await page.evaluate(() => beforeVisual.scroll));
    await page.evaluate(() => {
      cancelChatVisual();
      const piece = chatText().pieces.find(p => p.node.textContent?.includes('Stable reading line 15'));
      const range = document.createRange(); range.setStart(piece.node, 5); range.setEnd(piece.node, 17);
      getSelection().removeAllRanges(); getSelection().addRange(range);
      globalThis.nativeBefore = {text:getSelection().toString(),scroll:transcript.scrollTop};
    });
    await push('assistant', {callId:'writing',text:' More simulated chunks.'});
    await page.waitForFunction(() => document.querySelector('[data-preview="writing"] .markdown').textContent.includes('More simulated'));
    assert.deepEqual(await page.evaluate(() => ({text:getSelection().toString(),scroll:transcript.scrollTop})), await page.evaluate(() => nativeBefore));
    if (process.argv[2]) {
      await fs.mkdir(process.argv[2], {recursive:true});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const png = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().toString('base64'));
      await fs.writeFile(path.join(process.argv[2], 'conversation-reading-fake-api.png'), Buffer.from(png, 'base64'));
    }
    await push('tool_call', {callId:'public-stream-tool',name:'bash',text:'Simulated public tool stream.'});
    const toolPreview = page.locator('[data-preview="public-stream-tool"] .conversation-fold');
    await toolPreview.waitFor();
    await toolPreview.locator('summary').click();
    assert.equal(await toolPreview.getAttribute('open'), null);
    await push('transcript', {id:'public-stream-tool',source:'tool',text:'Simulated public tool commit.',createdAt:'2026-12-08T03:04:00Z'});
    const committedTool = page.locator('[data-message-id="public-stream-tool"] .conversation-fold');
    await committedTool.waitFor();
    assert.equal(await committedTool.getAttribute('open'), null);
    await page.evaluate(() => {
      getSelection().removeAllRanges();
      ConversationBuffer.follow();
      globalThis.followBefore = composer.mode();
    });
    assert.equal(await page.evaluate(() => ConversationBuffer.snapshot().following), true);
    assert.equal(await page.evaluate(() => composer.mode()), await page.evaluate(() => followBefore));
    assert.equal(await app.evaluate(() => posts), 0);
    await page.evaluate(() => {
      $('conversation').focus();
      chatPosition = chatText().text.indexOf('Stable reading line 15');
      paintChat(); ConversationBuffer.pause();
    });
    const restored = await page.evaluate(async () => {
      const before = chatLocation(chatPosition), scroll = transcript.scrollTop;
      const restore = ConversationBuffer.captureUpdate();
      const items = [{id:'older',source:'user',text:'An older page.'}, ...messageState.items];
      $('entries').replaceChildren(...await messageNodes(items, thread.id));
      restore({older:true});
      return {id:chatLocation(chatPosition).messageId,expected:before.messageId,scroll,now:transcript.scrollTop,pending:ConversationBuffer.snapshot().pending};
    });
    assert.equal(restored.id, restored.expected);
    assert.ok(restored.now > restored.scroll, 'older paging must preserve the visible anchor, not the raw scroll offset');
    await page.evaluate(() => {
      chatMessage(1);
      globalThis.motionId = chatLocation(chatPosition).messageId;
    });
    assert.equal(await page.evaluate(() => motionId), 'tool-a');
    assert.equal(await page.evaluate(() => LocalFind.index($('entries')).text.includes('tool needle')), false);
    if (process.argv[2]) {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const png = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().toString('base64'));
      await fs.writeFile(path.join(process.argv[2], 'conversation-fold-fake-api.png'), Buffer.from(png, 'base64'));
    }
    await page.locator('#edit-reply').click();
    await page.locator('#draft .cm-content').fill('Unsent draft stays in this buffer');
    const origin = await page.evaluate(() => ({mode:composer.mode(),text:draft.value,history:history.length,buffer:paneSnapshot()}));
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+Shift+k');
    await page.locator('#picker-search').fill('Buffer b');
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => ({mode:composer.mode(),text:draft.value,history:history.length})), {mode:origin.mode,text:origin.text,history:origin.history});
    await open('b'); await open('a');
    assert.equal(await page.evaluate(() => draft.value), origin.text);
    assert.equal(await page.evaluate(() => composer.mode()), origin.mode);
    assert.equal(await app.evaluate(() => posts), 0);
    assert.deepEqual(errors, []);
    console.log('PASS hidden Electron fake-API: real message boundaries, stable folds/hidden anchors, visible-only search, stream Visual/native selection, explicit follow, poll capture/restore API + older-page anchor restoration, picker cancel, per-thread draft/mode and zero sends. Automatic renderer poll-hook integration remains integration-owner work.');
  } finally {
    if (app) await app.close();
    await fs.rm(profile, {recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
