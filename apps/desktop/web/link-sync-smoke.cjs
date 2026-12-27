'use strict';
const jam = n => 'jam_' + String(n).padStart(26, '0');
if (process.argv[2] === '--host') {
  const fs = require('node:fs');
  const flags = () => JSON.parse(fs.readFileSync(process.env.LINK_FLAGS, 'utf8'));
  const home = {id:jam(79), projectId:'p1', title:'Thread links', status:'idle'};
  const all = [home, {id:jam(80), projectId:'p1', title:'Crew work', status:'idle', captain:{jamId:jam(70), name:'Lead'}}, {id:jam(81), projectId:'p1', title:'Replacement', status:'idle'}, {id:jam(82), projectId:'p1', title:'Looked up', status:'idle'}];
  const subagent = {id:jam(90), threadId:jam(80), parentId:jam(80), subagentPath:'1', projectId:'p1', title:'Audit helper', status:'done', archived:false};
  const text = {[jam(79)]:['Crew thread JETS-80 is done.', 'Direct JETS-82 here.', 'Subagent https://capy.ai/thread/' + jam(90) + ' reported.', 'Unknown JETS-999 stays put.'].join('\n\n')};
  globalThis.fetch = async (input, init) => {
    const url = new URL(input), parts = url.pathname.split('/').slice(3), state = flags();
    if (url.origin !== 'https://api.capy.ai') throw Error('Wrong origin');
    fs.appendFileSync(process.env.LINK_FLAGS + '.log', init.method + ' ' + parts.join('/') + '\n');
    if (parts[0] === 'threads' && parts[1] === jam(90) || parts[0] === 'subagents' && parts[1] !== jam(90)) return Response.json({}, {status:404});
    if (parts.at(-1) === 'stream') return new Response(new ReadableStream({start(controller) { init.signal.addEventListener('abort', () => { try { controller.close(); } catch {} }, {once:true}); }}), {headers:{'Content-Type':'text/event-stream'}});
    if (parts[0] === 'projects') return Response.json({items:[{id:'p1', name:'Jetstream', code:'JETS'}]});
    if (parts[0] === 'models') return Response.json({items:[]});
    if (parts[0] === 'captains') return Response.json({items:[], cursor:null});
    if (parts[0] === 'issues') return state.issues ? Response.json({items:[{assignees:[{kind:'thread', id:state.issues, code:'JETS-80'}]}], cursor:null}) : Response.json({}, {status:403});
    if (parts[2] === 'messages') return Response.json({items:[{id:'m-' + parts[1], source:parts[0] === 'subagents' ? 'user' : 'assistant', text:text[parts[1]] || 'Nothing linked here.', createdAt:'2026-12-24T09:00:00Z'}], cursor:null, beforeCursor:null});
    if (parts[0] === 'subagents') return Response.json(subagent);
    if (parts[0] !== 'threads') return Response.json({}, {status:404});
    if (!parts[1]) return Response.json({items:[home], cursor:null});
    const id = parts[1] === 'JETS-82' && state.lookup ? jam(82) : parts[1], found = !state.gone?.includes(id) && all.find(row => row.id === id);
    return found ? Response.json({hasUnreads:false, ...found}) : Response.json({_tag:'capy/ThreadNotFound'}, {status:404});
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
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-link-sync-')), flags = path.join(data, 'flags');
  const port = 5600 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
  const set = value => fs.writeFileSync(flags, JSON.stringify(value));
  const calls = () => { const file = flags + '.log', lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : []; fs.writeFileSync(file, ''); return lines; };
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  let host;
  const start = async () => {
    host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, LINK_FLAGS:flags, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) return; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    throw Error('Web host did not start.');
  };
  const stop = () => new Promise(resolve => { host.once('exit', resolve); host.kill(); });
  try {
    set({issues:jam(80), lookup:true}); await start();
    const context = await browser.newContext({viewport:{width:1180, height:820}}), page = await context.newPage(), errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await context.route('https://**', route => route.fulfill({contentType:'text/html', body:'external'}));
    const opened = title => page.waitForFunction(title => thread?.title === title && !messageBusy && $('entries').children.length, title);
    const load = async () => {
      await page.goto(base);
      await page.waitForFunction(() => typeof workTree !== 'undefined' && workTree.state.data.threads.length === 1 && keyReady);
      await page.locator('#threads button').filter({hasText:'Thread links'}).click(); await opened('Thread links');
    };
    const cursor = async text => { await page.locator('#conversation').focus(); await page.evaluate(text => { chatPosition = chatText().text.indexOf(text); paintChat(); }, text); };
    const back = async () => { await page.keyboard.press('Control+o'); await opened('Thread links'); };
    const link = text => page.locator('#entries a[data-reference]').filter({hasText:text}).first();
    await load();

    for (const go of [() => page.keyboard.type('gd'), () => page.keyboard.press('Enter'), () => link(/^JETS-80$/).click()]) {
      await cursor('JETS-80'); await go(); await opened('Crew work');
      assert.equal(await page.evaluate(() => thread.parentId), jam(70), 'A crew thread outside the list keeps its Captain');
      await back();
    }
    await cursor('JETS-82'); await page.keyboard.type('gd'); await opened('Looked up'); await back();

    await cursor('https://capy.ai'); await page.keyboard.type('gd'); await opened('Audit helper');
    await page.waitForFunction(() => liveStream.state === 'streaming');
    assert.equal(await page.evaluate(() => draft.disabled && $('send').disabled), true, 'A subagent is read only');
    assert.match(await page.locator('#send').getAttribute('title'), /Read only/);
    assert.match(await page.locator('#notice').innerText(), /read only/);
    assert.equal(await page.evaluate(() => workTree.state.data.threads.some(row => row.id === thread.id)), false, 'A subagent is not listed as a thread');
    assert.equal(await page.evaluate(() => messageMenu.editBlocked({id:'m', text:'x'})), 'this thread is read only');
    if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'subagent.png')}); }
    await back();
    assert.equal(await page.evaluate(() => draft.disabled), false);
    await page.keyboard.press('Control+i'); await opened('Audit helper');
    assert.equal(await page.evaluate(() => draft.disabled), true); await back();

    await stop(); set({}); await start(); calls(); await load();
    await cursor('JETS-80'); await page.keyboard.type('gd'); await opened('Crew work'); await back();
    await cursor('JETS-82'); await page.keyboard.type('gd'); await opened('Looked up'); await back();
    assert.deepEqual(calls().filter(line => /JETS-/.test(line)), [], 'Known codes open after a restart without a new lookup');

    await stop(); set({issues:jam(81), gone:[jam(80)]});
    for (const name of fs.readdirSync(data).filter(name => /^links-.*\.json$/.test(name))) {
      const file = path.join(data, name), saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.deepEqual(saved.links, [['JETS-80', jam(80)], ['JETS-82', jam(82)]]);
      fs.writeFileSync(file, JSON.stringify({...saved, syncedAt:Date.now() - 5 * 60000}));
    }
    await start(); await load();
    await cursor('JETS-80'); await page.keyboard.type('gd'); await opened('Replacement'); await back();

    await cursor('JETS-999');
    const [tab] = await Promise.all([context.waitForEvent('page'), page.keyboard.type('gd')]);
    await tab.waitForURL('https://capy.ai/thread/JETS-999'); await tab.close();
    assert.equal(await page.evaluate(() => thread.title), 'Thread links');
    assert.match(await page.locator('#notice').innerText(), /Capy could not find JETS-999/);
    assert.ok(calls().every(line => /^(GET|undefined) /.test(line)), 'Opening links never writes to Capy');
    assert.deepEqual(errors, []);
    console.log('PASS: synced crew code by gd, Enter and click, remembered lookup, read-only subagent, back and forward, restart, stale recovery and browser fallback');
  } finally {
    await browser.close(); host?.kill();
    fs.rmSync(data, {recursive:true, force:true, maxRetries:5});
  }
})().catch(error => { console.error(error); process.exit(1); });
