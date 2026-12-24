'use strict';
const jam = n => 'jam_' + String(n).padStart(26, '0');
if (process.argv[2] === '--host') {
  const rows = [[75, 'Message sending'], [77, 'Tree actions'], [79, 'Thread links']].map(([n, title]) => ({id:jam(n), projectId:'p1', title, status:'idle'}));
  const archived = {id:jam(12), projectId:'p1', title:'Archived plan', status:'archived', archived:true};
  const other = {id:jam(407), projectId:'p2', title:'Captain of feedback', name:'Feedback', status:'idle'};
  const codes = {'JETS-75':rows[0], 'JETS-12':archived, 'HARM-407':other};
  const text = {
    [jam(79)]:['Plain opening line.', 'See JETS-75 for sending.', 'Web link https://capy.ai/thread/' + jam(77) + ' here.', 'Archived JETS-12 and captain HARM-407.', 'Missing JETS-999 stays put.', 'Read [the docs](https://example.com/docs).', 'Two on a line: JETS-75 then JETS-12.'].join('\n\n')
  };
  globalThis.fetch = async (input, init) => {
    const url = new URL(input), parts = url.pathname.split('/').slice(3);
    if (url.origin !== 'https://api.capy.ai') throw Error('Wrong origin');
    if (parts.at(-1) === 'stream') return new Response(new ReadableStream({start(controller) { init.signal.addEventListener('abort', () => { try { controller.close(); } catch {} }, {once:true}); }}), {headers:{'Content-Type':'text/event-stream'}});
    if (parts[0] === 'projects') return Response.json({items:[{id:'p1', name:'Jetstream', code:'JETS'}, {id:'p2', name:'Harmonize', code:'HARM'}]});
    if (parts[0] === 'models') return Response.json({items:[]});
    if (parts[0] === 'captains') return parts[1] ? parts[1] === other.id ? Response.json(other) : Response.json({}, {status:404}) : Response.json({items:[other], cursor:null});
    if (parts[2] === 'messages') return Response.json({items:[{id:'m-' + parts[1], source:'assistant', text:text[parts[1]] || 'Nothing linked here.', createdAt:'2026-12-24T09:00:00Z'}], cursor:null, beforeCursor:null});
    if (!parts[1]) return Response.json({items:url.searchParams.get('projectId') === 'p1' ? rows : [], cursor:null});
    const found = codes[parts[1]] || [...rows, archived, other].find(row => row.id === parts[1]);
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
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-links-'));
  const port = 5200 + Math.floor(Math.random() * 400);
  const host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const base = 'http://127.0.0.1:' + port + '/';
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const context = await browser.newContext({viewport:{width:1180, height:820}}), page = await context.newPage(), errors = [];
    page.setDefaultTimeout(8000);
    await context.route('https://**', route => route.fulfill({contentType:'text/html', body:'external'}));
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForFunction(() => typeof workTree !== 'undefined' && workTree.state.data.threads.length === 3 && keyReady);
    const opened = async title => { await page.waitForFunction(title => thread?.title === title && !messageBusy && $('entries').children.length, title); };
    const cursor = async text => { await page.locator('#conversation').focus(); await page.evaluate(text => { chatPosition = chatText().text.indexOf(text); paintChat(); }, text); };
    const under = () => page.evaluate(() => chatText().text.slice(chatPosition));
    const back = async () => { await page.keyboard.press('Control+o'); await opened('Thread links'); };
    const external = async action => { const [tab] = await Promise.all([context.waitForEvent('page'), action()]); await tab.waitForURL(/^https:/); const url = tab.url(); await tab.close(); return url; };
    await page.locator('#threads button').filter({hasText:'Thread links'}).click();
    await opened('Thread links');
    assert.equal(await page.locator('#entries .reference-candidate').count(), 0);
    if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'links.png')}); }

    for (const [at, keys, title] of [['JETS-75 for', 'gd', 'Message sending'], ['JETS-75 for', 'Enter', 'Message sending'], ['https://capy.ai', 'gd', 'Tree actions'], ['JETS-12 and', 'gd', 'Archived plan'], ['HARM-407', 'Enter', 'Captain of feedback'], ['See JETS', 'gd', 'Message sending'], ['then JETS-12', 'Enter', 'Archived plan']]) {
      await cursor(at);
      if (keys === 'gd') await page.keyboard.type('gd'); else await page.keyboard.press(keys);
      await opened(title);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'conversation');
      await back();
      assert.ok((await under()).startsWith(at), 'Back returns to ' + at);
    }
    assert.equal(context.pages().length, 1, 'Thread links stay in the app');

    await cursor('Plain opening'); await page.keyboard.type('gd');
    assert.match(await page.locator('#notice').innerText(), /No reference/);
    const link = page.locator('#entries a[data-reference]').filter({hasText:/^JETS-75$/}).first();
    await link.click(); await opened('Message sending'); await back();
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'JETS-75');
    await page.keyboard.press('j');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'conversation', 'Chat keys work after returning to a clicked link');
    assert.ok((await under()).startsWith('https://capy.ai') || !(await under()).startsWith('JETS-75 for'), 'j moves off the link');
    await link.focus(); await page.keyboard.type('gd'); await opened('Message sending'); await back();

    await cursor('the docs');
    assert.equal(await external(() => page.keyboard.type('gd')), 'https://example.com/docs');
    assert.doesNotMatch(await page.locator('#notice').innerText(), /blocked/);
    await cursor('JETS-999');
    assert.equal(await external(() => page.keyboard.type('gd')), 'https://capy.ai/thread/JETS-999');
    assert.equal(await page.evaluate(() => thread.title), 'Thread links');
    assert.match(await page.locator('#notice').innerText(), /could not find JETS-999/);
    assert.deepEqual(errors, []);
    console.log('PASS: live codes, capy.ai links, archived and Captain targets, same-line lookup, back, keys after click, external links and missing codes');
  } finally {
    await browser.close(); host.kill();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
