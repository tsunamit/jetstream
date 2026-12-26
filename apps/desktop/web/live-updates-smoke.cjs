'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright-core');

const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-live-'));
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const history = {a:[], b:[]}, streams = {a:new Set(), b:new Set()};
let sequence = 0, unsettled = false, cycling = false, historyCalls = 0;
function commit(id, text, live = true, attachments = undefined) {
  const event = '01J' + String(++sequence).padStart(23, '0');
  const message = {id:'m' + sequence, source:'assistant', text, createdAt:new Date().toISOString(), attachments};
  history[id].push({event, message});
  if (live) for (const response of streams[id]) response.write('id: ' + event + '\nevent: transcript\ndata: ' + JSON.stringify(message) + '\n\n');
}
const api = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://api'), parts = url.pathname.split('/'), id = parts.at(-2);
  const json = value => { response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(value)); };
  if (parts.at(-1) === 'projects') return json({items:[{id:'p', name:'Fixture'}]});
  if (parts.at(-1) === 'captains') return json({items:[], cursor:null});
  if (parts.at(-1) === 'threads') return json({items:['a', 'b'].map(id => ({id, projectId:'p', title:'Thread ' + id, status:'idle'})), cursor:null});
  if (parts.at(-1) === 'messages') historyCalls++;
  if (parts.at(-1) === 'messages' && cycling) return json({items:[], cursor:url.searchParams.get('after') === 'one' ? 'two' : 'one', beforeCursor:null});
  if (parts.at(-1) === 'messages' && unsettled) return json({items:history[id].map(row => row.message), cursor:url.searchParams.get('after') || 'open', beforeCursor:null});
  if (parts.at(-1) === 'messages') return json({items:history[id].map(row => row.message), cursor:null, beforeCursor:null});
  if (parts.at(-1) === 'stream') {
    response.writeHead(200, {'Content-Type':'text/event-stream'});
    response.write('retry: 2000\n\n');
    const last = request.headers['last-event-id'] || '';
    for (const row of history[id]) if (row.event > last) response.write('id: ' + row.event + '\nevent: transcript\ndata: ' + JSON.stringify(row.message) + '\n\n');
    streams[id].add(response);
    response.on('close', () => streams[id].delete(response));
    return;
  }
  json({id:parts.at(-1), status:'idle', hasUnreads:false});
});

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  commit('a', 'First a'); commit('b', 'First b');
  const apiPort = await listen(api);
  const probe = net.createServer(), port = await listen(probe);
  await new Promise(resolve => probe.close(resolve));
  const sockets = new Set();
  let down = false;
  const proxy = net.createServer(socket => {
    if (down) return socket.destroy();
    const upstream = net.connect(port, '127.0.0.1');
    sockets.add(socket);
    socket.pipe(upstream).pipe(socket);
    for (const [one, other] of [[socket, upstream], [upstream, socket]]) { one.on('error', () => {}); one.on('close', () => { sockets.delete(one); other.destroy(); }); }
  });
  const base = 'http://127.0.0.1:' + await listen(proxy) + '/';
  const redirect = 'const real=globalThis.fetch;globalThis.fetch=(url,init)=>real(String(url).replace("https://api.capy.ai","http://127.0.0.1:' + apiPort + '"),init);';
  const host = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(redirect), path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  const failures = [];
  const check = async (name, run) => {
    try { await run(); console.log('PASS ' + name); }
    catch (error) { failures.push(name); console.log('FAIL ' + name + ': ' + error.message.split('\n')[0]); }
  };
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await wait(100); }
    const open = async id => {
      const page = await (await browser.newContext({viewport:{width:1180, height:820}})).newPage();
      await page.goto(base);
      await page.locator('#threads [data-id="' + id + '"]').click();
      await page.waitForFunction(id => thread?.id === id && !messageBusy && messageState.caughtUp && liveStream.state === 'streaming', id);
      return page;
    };
    const shows = (page, text, timeout = 12000) => page.locator('#entries').getByText(text, {exact:true}).waitFor({timeout});
    const first = await open('a');
    await check('a live message arrives', async () => { commit('a', 'Live one'); await shows(first, 'Live one'); });

    const second = await open('b');
    await check('a second page does not take over the first page stream', async () => {
      await wait(300);
      commit('a', 'While b is open'); commit('b', 'Also on b');
      await shows(first, 'While b is open'); await shows(second, 'Also on b');
    });
    await second.context().close();
    await check('closing a page ends only its stream', async () => {
      for (let i = 0; i < 50 && streams.b.size; i++) await wait(100);
      assert.equal(streams.b.size, 0); assert.equal(streams.a.size, 1);
    });

    await check('messages sent while the page connection is down arrive after it recovers', async () => {
      down = true; for (const socket of sockets) socket.destroy();
      await wait(300); commit('a', 'During the outage'); await wait(1500); down = false;
      await shows(first, 'During the outage');
    });

    await check('a failed acknowledgment does not freeze the stream', async () => {
      let dropped = false;
      await first.route('**/desk/streamAck', route => { if (dropped) return route.continue(); dropped = true; return route.abort(); });
      commit('a', 'Ack is lost'); await shows(first, 'Ack is lost'); await wait(300);
      commit('a', 'After the lost ack'); await shows(first, 'After the lost ack');
      assert.equal(dropped, true); await first.unroute('**/desk/streamAck');
    });

    await check('a healthy stream still schedules a history check', async () => {
      await first.waitForFunction(() => liveStream.state === 'streaming' && !messageBusy);
      assert.equal(await first.evaluate(() => Boolean(messageTimer)), true);
    });

    await check('an incomplete streamed message is completed from history without waiting for the backup check', async () => {
      const attachments = Array.from({length:21}, (_, i) => ({file:{fileId:'file-' + i, name:'File ' + i, mediaType:'text/plain', sizeBytes:1}}));
      commit('a', 'Many files', true, attachments);
      await first.waitForFunction(() => document.querySelectorAll('#entries .attachment').length === 21 && liveStream.record.partial.size === 0, null, {timeout:5000});
    });

    await check('Reload picks up a message the live stream never delivered', async () => {
      await first.evaluate(() => { draft.value = 'Keep this draft'; focusWindow('conversation'); });
      for (const [text, act] of [['Missed one', () => first.locator('#refresh').click()], ['Missed two', async () => { await first.evaluate(() => $('conversation').focus()); for (const key of [' ', 't', 'r']) await first.keyboard.press(key); }]]) {
        commit('a', text, false); await wait(500);
        assert.equal(await first.locator('#entries').getByText(text, {exact:true}).count(), 0);
        await act(); await shows(first, text, 4000);
      }
      await first.waitForFunction(() => liveStream.state === 'streaming' && $('notice').textContent === 'Thread reloaded.');
      assert.equal(await first.evaluate(() => draft.value), 'Keep this draft');
      assert.equal(await first.evaluate(() => new Set([...document.querySelectorAll('#entries [data-message-id]')].map(node => node.dataset.messageId)).size === document.querySelectorAll('#entries [data-message-id]').length), true);
      if (shots) {
        fs.mkdirSync(shots, {recursive:true}); await first.screenshot({path:path.join(shots, 'reload-desktop.png')});
        await first.setViewportSize({width:390, height:800}); await first.screenshot({path:path.join(shots, 'reload-phone.png')});
      }
    });
    await check('a thread with unfinished messages stays quiet and keeps checking', async () => {
      const quiet = () => first.waitForFunction(() => !messageBusy && messageState.waiting && $('newer').hidden && $('message-health').querySelector('.sr-only') && messageDue - Date.now() > 10000, null, {timeout:5000});
      unsettled = true;
      await first.locator('#refresh').click(); await quiet();
      await first.waitForFunction(() => $('notice').textContent === 'Thread reloaded.', null, {timeout:5000});
      if (shots) await first.screenshot({path:path.join(shots, 'waiting.png')});
      const calls = historyCalls;
      await first.evaluate(() => scheduleMessages(0));
      for (let i = 0; i < 50 && historyCalls === calls; i++) await wait(100);
      await quiet(); assert.equal(historyCalls, calls + 1);
      unsettled = false; commit('a', 'Settled now', false);
      await shows(first, 'Settled now', 20000);
      await first.waitForFunction(() => !messageBusy && messageState.caughtUp);
    });
    await check('a looping cursor still reports the problem and stops', async () => {
      cycling = true; await first.locator('#refresh').click();
      await first.waitForFunction(() => !messageBusy && $('message-health').textContent.includes('could not be loaded') && !messageTimer, null, {timeout:5000});
      cycling = false;
    });
    assert.deepEqual(failures, []);
  } finally {
    await browser.close(); host.kill(); proxy.close(); api.closeAllConnections(); api.close();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
