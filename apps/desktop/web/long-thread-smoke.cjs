'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), http = require('node:http'), net = require('node:net'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const {live} = require('../transcript.js');

const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-long-'));
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const history = {streamed:[], paged:[], other:[]}, streams = new Set(), requests = [];
let sequence = 0;
function commit(id, message, send = true) {
  const event = '01J' + String(++sequence).padStart(23, '0');
  const row = {event, message:{id:event, source:'assistant', createdAt:new Date(Date.UTC(2026, 11, 1) + sequence * 1000).toISOString(), ...message}};
  history[id].push(row);
  if (send) for (const stream of streams) if (stream.id === id) stream.response.write(frame(row));
  return event;
}
const frame = row => 'id: ' + row.event + '\nevent: transcript\ndata: ' + JSON.stringify(row.message) + '\n\n';
for (const id of ['streamed', 'paged']) for (let i = 0; i < 650; i++) commit(id, i % 10 === 0 ? {source:'user', text:'Question ' + i} : i % 10 === 9 ? {text:'Answer **' + i + '**'} : {source:'tool', tool:'read', text:'src/file-' + i + '.ts'});
commit('other', {text:'Other thread'});

const api = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://api'), parts = url.pathname.split('/'), id = parts.at(-2);
  const json = value => { response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(value)); };
  if (parts.at(-1) === 'projects') return json({items:[{id:'p', name:'Fixture'}]});
  if (parts.at(-1) === 'captains') return json({items:[], cursor:null});
  if (parts.at(-1) === 'threads') return json({items:Object.keys(history).map(id => ({id, projectId:'p', title:'Thread ' + id, status:'idle'})), cursor:null});
  if (parts.at(-1) === 'messages') {
    requests.push(id);
    const after = url.searchParams.get('after') || '', limit = Math.min(200, Number(url.searchParams.get('limit')));
    const rows = history[id].filter(row => row.event > after), page = rows.slice(0, limit);
    await wait(40);
    return json({items:page.map(row => row.message), cursor:rows.length > limit ? page.at(-1).event : null, beforeCursor:null});
  }
  if (parts.at(-1) === 'stream') {
    if (id === 'paged') { response.statusCode = 404; return response.end('{}'); }
    response.writeHead(200, {'Content-Type':'text/event-stream'});
    response.write('retry: 500\n\n');
    for (const row of history[id]) if (row.event > (request.headers['last-event-id'] || '')) response.write(frame(row));
    const stream = {id, response}; streams.add(stream);
    response.on('close', () => streams.delete(stream));
    return;
  }
  json({id:parts.at(-1), status:'idle', hasUnreads:false});
});

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const apiPort = await listen(api), probe = net.createServer(), port = await listen(probe);
  await new Promise(resolve => probe.close(resolve));
  const base = 'http://127.0.0.1:' + port + '/';
  const redirect = 'const real=globalThis.fetch;globalThis.fetch=(url,init)=>real(String(url).replace("https://api.capy.ai","http://127.0.0.1:' + apiPort + '"),init);';
  const host = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(redirect), path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await wait(100); }
    const page = await browser.newPage({viewport:{width:1180, height:820}});
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const ready = async () => { await page.goto(base); await page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && document.querySelectorAll('#threads [data-id]').length === 3); };
    const open = id => page.locator('#threads [data-id="' + id + '"]').click();
    const matches = async (id, name) => {
      const wanted = live(history[id].map(row => row.message)).map(message => message.id + '|' + message.text.replaceAll('*', ''));
      const shown = () => page.evaluate(() => [...$('entries').children].map(node => node.dataset.messageId + '|' + node.querySelector('.markdown').textContent.trim()));
      for (let i = 0; i < 150; i++) { if (JSON.stringify(await shown()) === JSON.stringify(wanted) && await page.evaluate(id => thread.id === id && !messageBusy && messageState.caughtUp, id)) break; await wait(100); }
      assert.deepEqual(await shown(), wanted, name);
      console.log('PASS ' + name);
    };
    const atTail = () => page.evaluate(() => transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 3);
    await ready();

    await page.evaluate(() => {
      window.moved = 0;
      new MutationObserver(records => { for (const record of records) for (const node of record.removedNodes) if (thread?.id === 'paged' && node.matches?.('article')) moved++; }).observe($('entries'), {childList:true});
    });
    requests.length = 0; await open('paged');
    await matches('paged', 'paged history is complete and in order');
    assert.equal(requests.length, 4, '650 messages take four pages');
    assert.equal(await page.evaluate(() => moved), 0, 'rows already on screen stay in place while pages load');
    assert.equal(await atTail(), true);

    await open('streamed'); await matches('streamed', 'history and stream replay merge without duplicates');
    assert.equal(await atTail(), true);
    commit('streamed', {text:'Live message'}); await matches('streamed', 'a live message is added once');

    for (const stream of [...streams]) stream.response.destroy();
    commit('streamed', {text:'Sent while disconnected'}, false);
    await matches('streamed', 'a reconnect fills the gap');

    commit('streamed', {source:'user', text:'Edited question', editOf:history.streamed[600].event});
    commit('streamed', {text:'New answer'});
    await matches('streamed', 'an edit replaces the old branch');

    await open('other'); await matches('other', 'switching threads shows only that thread');
    commit('streamed', {text:'Arrived while away'}, false);
    await open('streamed'); await matches('streamed', 'reopening adds what arrived while away');

    commit('streamed', {text:'Missed by the stream'}, false);
    await page.locator('#refresh').click(); await matches('streamed', 'Reload finds a missed message');

    await page.evaluate(() => { transcript.scrollTop = 200; }); await wait(200);
    const reading = await page.evaluate(() => transcript.scrollTop);
    commit('streamed', {text:'While reading'}); await matches('streamed', 'a live message arrives while reading older messages');
    assert.equal(await page.evaluate(() => transcript.scrollTop), reading, 'the reading position holds');

    await ready(); await open('streamed'); await matches('streamed', 'a fresh page shows the same thread');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close(); host.kill(); api.closeAllConnections(); api.close(); fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
