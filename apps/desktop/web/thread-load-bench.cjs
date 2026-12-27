'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), http = require('node:http'), net = require('node:net'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');

const option = (name, fallback) => Number(process.argv.find(arg => arg.startsWith('--' + name + '='))?.split('=')[1] ?? fallback);
const latency = option('latency', 150), megabits = option('mbps', 20), runs = option('runs', 3), size = option('events', 3000), shortSize = option('short', 20), limit = option('timeout', 180) * 1000;
const streaming = !process.argv.includes('--no-stream');
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

const reply = i => '## Step ' + i + '\n\nI traced the change through **module ' + i + '** and checked the callers.\n\n- The first path still returns early.\n- The second path keeps ' + '\u0060state.items\u0060' + ' in order.\n\n' + '\u0060\u0060\u0060js\nfunction step' + i + '(items) {\n  return items.filter(item => item.ready);\n}\n\u0060\u0060\u0060' + '\n\n| Check | Result |\n| --- | --- |\n| Unit | passed |\n| Smoke | passed |';
const thread = count => Array.from({length:count}, (_, i) => {
  const kind = i % 20, last = i === count - 1, event = '01J' + String(i).padStart(23, '0');
  const message = last ? {source:'assistant', callId:'call-' + i, text:'LATEST'} : kind === 0 ? {source:'user', text:'Please check part ' + i + ' and tell me what changed.'}
    : kind === 19 ? {source:'assistant', callId:'call-' + i, text:reply(i)} : kind % 6 === 5 ? {source:'assistant', callId:'call-' + i, text:'Checking part ' + i + ' next. The last result looks right.'}
    : {source:'tool', tool:kind % 2 ? 'bash' : 'read', text:'rg -n "part' + i + '" src/module-' + i + '.ts --glob "!**/*.test.ts"'};
  return {event, message:{id:message.source === 'tool' ? 'toolu_' + i : event, ...message, createdAt:new Date(Date.UTC(2026, 11, 1) + i * 20000).toISOString()}};
});
const threads = {short:thread(shortSize), long:thread(size)};
let calls = [];
const api = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://api'), parts = url.pathname.split('/'), id = parts.at(-2);
  const send = async (value, id) => {
    const body = JSON.stringify(value), started = Date.now();
    await wait(latency + body.length * 8 / (megabits * 1000));
    if (id) calls.push({id, items:value.items.length, bytes:body.length, ms:Date.now() - started});
    response.setHeader('Content-Type', 'application/json'); response.end(body);
  };
  if (parts.at(-1) === 'projects') return send({items:[{id:'p', name:'Bench'}]});
  if (parts.at(-1) === 'captains') return send({items:[], cursor:null});
  if (parts.at(-1) === 'threads') return send({items:Object.keys(threads).map(id => ({id, projectId:'p', title:id, status:'idle'})), cursor:null});
  if (parts.at(-1) === 'messages') {
    const rows = threads[id], limit = Math.min(200, Number(url.searchParams.get('limit') || 200)), after = url.searchParams.get('after'), before = url.searchParams.get('before');
    const end = before ? rows.filter(row => row.event < before).length : rows.length;
    const from = before ? Math.max(0, end - limit) : after ? rows.filter(row => row.event <= after).length : 0;
    const page = rows.slice(from, Math.min(end, from + limit));
    return send({items:page.map(row => row.message), cursor:from + page.length < rows.length ? page.at(-1)?.event ?? null : null, beforeCursor:from > 0 ? page[0]?.event ?? null : null}, id);
  }
  if (parts.at(-1) === 'stream') {
    if (!streaming) { response.statusCode = 404; return response.end('{}'); }
    await wait(latency);
    response.writeHead(200, {'Content-Type':'text/event-stream'});
    const last = request.headers['last-event-id'] || '';
    for (const row of threads[id].filter(row => row.event > last)) {
      const frame = 'id: ' + row.event + '\nevent: transcript\ndata: ' + JSON.stringify(row.message) + '\n\n';
      if (response.destroyed) return;
      response.write(frame); streamed += frame.length;
      owed += frame.length * 8 / (megabits * 1000);
      if (owed > 5) { await wait(owed); owed = 0; }
    }
    response.write('event: status\ndata: {"threadId":"' + id + '","status":"idle"}\n\n');
    return;
  }
  send({id:parts.at(-1), status:'idle', hasUnreads:false});
});
let streamed = 0, owed = 0;

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const apiPort = await listen(api);
  const inject = 'const real=globalThis.fetch;const parse=Response.prototype.json;Response.prototype.json=async function(){const text=await this.text();const start=performance.now();const value=JSON.parse(text);if(/\\/messages/.test(this.url))console.log("PARSE "+(performance.now()-start));return value;};globalThis.fetch=(url,init)=>real(String(url).replace("https://api.capy.ai","http://127.0.0.1:' + apiPort + '"),init);';
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  const samples = [];
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-bench-'));
  let parsed = 0;
  async function session(measure) {
    const probe = net.createServer(), port = await listen(probe);
    await new Promise(resolve => probe.close(resolve));
    const base = 'http://127.0.0.1:' + port + '/';
    const host = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(inject), path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data], {stdio:['ignore', 'pipe', 'inherit'], env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
    host.stdout.on('data', chunk => { for (const match of String(chunk).matchAll(/PARSE ([\d.]+)/g)) parsed += Number(match[1]); });
    const context = await browser.newContext({viewport:{width:1180, height:820}});
    try {
      for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await wait(100); }
      const page = await context.newPage();
      await page.goto(base);
      await page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && workTree.state.updated > 0 && document.querySelectorAll('#threads [data-id]').length >= 2);
      await page.evaluate(() => {
        window.bench = {blocked:0, nodes:0};
        new PerformanceObserver(list => { for (const entry of list.getEntries()) bench.blocked += entry.duration; }).observe({entryTypes:['longtask']});
      });
      await measure(page);
    } finally { await context.close(); host.kill(); }
  }
  async function open(page, id, scenario) {
    calls = []; parsed = 0; streamed = 0;
    const result = await page.evaluate(async ({id, limit}) => {
      bench.blocked = 0;
      const start = performance.now(), frame = () => new Promise(requestAnimationFrame);
      openThread(workTree.state.data.threads.find(row => row.id === id), {focus:'conversation'}).catch(() => {});
      let latest = 0;
      for (;;) {
        await frame();
        if (!latest) {
          const node = $('entries').lastElementChild, box = node?.textContent.includes('LATEST') && node.getBoundingClientRect(), view = transcript.getBoundingClientRect();
          if (box && box.bottom <= view.bottom + 2 && box.top >= view.top) { await frame(); latest = performance.now() - start; }
        }
        if (latest && !messageBusy && messageState.caughtUp && !messageState.next) break;
        if (performance.now() - start > limit) throw Error('Never caught up.');
      }
      return {latest, caughtUp:performance.now() - start};
    }, {id, limit});
    const network = calls.reduce((sum, call) => sum + call.ms, 0), requests = calls.length, bytes = calls.reduce((sum, call) => sum + call.bytes, 0), parse = parsed;
    await wait(1500);
    const after = await page.evaluate(() => ({blocked:bench.blocked, rows:$('entries').children.length}));
    samples.push({thread:id, scenario, latest:result.latest, caughtUp:result.caughtUp, requests, network, parse, blocked:after.blocked, historyKB:bytes / 1024, streamKB:streamed / 1024, rows:after.rows});
  }
  try {
    for (let run = 0; run < runs; run++) for (const [id, other] of [['short', 'long'], ['long', 'short']]) {
      fs.rmSync(data, {recursive:true, force:true}); fs.mkdirSync(data);
      await session(async page => {
        await open(page, id, 'first open');
        await page.evaluate(() => openThread(null)); await wait(300);
        await open(page, id, 'reopen');
      });
      await session(page => open(page, id, 'after restart'));
    }
  } finally {
    await browser.close(); api.closeAllConnections(); api.close(); fs.rmSync(data, {recursive:true, force:true});
  }
  const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const fields = ['latest', 'caughtUp', 'requests', 'network', 'parse', 'blocked', 'historyKB', 'streamKB', 'rows'];
  console.log('SIMULATED API · ' + latency + ' ms per request · ' + megabits + ' Mbit/s · short ' + shortSize + ', long ' + size + ' events · stream ' + (streaming ? 'on' : 'off') + ' · median of ' + runs);
  console.table(['short', 'long'].flatMap(id => ['first open', 'reopen', 'after restart'].map(scenario => {
    const rows = samples.filter(sample => sample.thread === id && sample.scenario === scenario);
    return {thread:id, scenario, ...Object.fromEntries(fields.map(field => [field, Math.round(median(rows.map(row => row[field])) * 10) / 10]))};
  })));
})().catch(error => { console.error(error); process.exitCode = 1; });
