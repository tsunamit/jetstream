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
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-yank-'));
  const port = 5200 + Math.floor(Math.random() * 400);
  const host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const base = 'http://127.0.0.1:' + port + '/';
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const context = await browser.newContext({viewport:{width:1180, height:820}, permissions:['clipboard-read', 'clipboard-write']}), page = await context.newPage(), errors = [];
    page.setDefaultTimeout(8000);
    await context.route('https://**', route => route.fulfill({contentType:'text/html', body:'external'}));
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForFunction(() => typeof workTree !== 'undefined' && workTree.state.data.threads.length === 3 && keyReady);
    const opened = async title => { await page.waitForFunction(title => thread?.title === title && !messageBusy && !draft.disabled && $('entries').children.length, title); };
    const cursor = async text => { await page.locator('#conversation').focus(); await page.evaluate(text => { chatPosition = chatText().text.indexOf(text); paintChat(); }, text); };
    const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
    const clip = () => page.evaluate(() => navigator.clipboard.readText());
    const setClip = text => page.evaluate(text => navigator.clipboard.writeText(text), text);
    const clipIs = text => page.waitForFunction(async text => await navigator.clipboard.readText() === text, text);
    const register = () => page.evaluate(() => ComposerEngine.yankedText());
    const reply = () => page.evaluate(() => draft.value);
    const clear = () => page.evaluate(() => { draft.value = ''; });
    const select = selector => page.evaluate(selector => { const node = document.querySelector(selector), range = document.createRange(); range.selectNodeContents(node); getSelection().removeAllRanges(); getSelection().addRange(range); return getSelection().toString(); }, selector);
    await page.locator('#threads button').filter({hasText:'Thread links'}).click();
    await opened('Thread links');
    await setClip('untouched');

    await cursor('Plain opening'); await press('v', 'l', 'l', 'l', 'l', 'y');
    assert.equal(await register(), 'Plain'); assert.equal(await clip(), 'untouched', 'y leaves the system clipboard alone');
    if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'yank.png')}); }
    await press('p'); assert.equal(await reply(), 'Plain', 'p in chat pastes into the reply');
    assert.equal(await page.evaluate(() => composer.focused() && composer.mode()), 'normal');
    await press('p'); assert.equal(await reply(), 'PlainPlain', 'p in the reply pastes the chat yank'); await clear();

    await cursor('See JETS-75'); await press('V', 'y');
    assert.equal(await register(), 'See JETS-75 for sending.\n');
    await page.evaluate(() => { draft.value = 'first'; }); await press('p');
    assert.equal(await reply(), 'first\nSee JETS-75 for sending.', 'V pastes on its own line'); await clear();

    await cursor('Plain opening'); await press('v', 'l', 'Space', 'y'); await clipIs('Pl'); assert.equal(await register(), 'Pl');

    await page.locator('#conversation').focus();
    const mouse = await select('#entries .markdown p'); await press('y');
    assert.equal(await register(), mouse, 'a mouse selection yanks'); assert.equal(await clip(), 'Pl');
    assert.equal(await page.evaluate(() => getSelection().isCollapsed), true);

    await page.evaluate(() => { composer.normal(); draft.value = 'alpha beta'; draft.setSelectionRange(0, 0); });
    await press('v', 'e', 'y'); assert.equal(await register(), 'alpha'); assert.equal(await clip(), 'Pl');
    await press('w', 'v', 'e', 'Space', 'y'); await clipIs('beta'); assert.equal(await register(), 'beta');
    assert.equal(await page.evaluate(() => composer.mode()), 'normal');
    await press('Space', 'y', 'y'); await clipIs('alpha beta\n'); assert.equal(await reply(), 'alpha beta');
    await press('0', 'v', 'f', 'Space', 'y'); assert.equal(await register(), 'alpha ', 'f Space in Visual still belongs to Vim');
    await press('0', 'v', 'Space', 'l', 'y'); assert.equal(await register(), 'alp', 'an unmatched Space in Visual still moves right');
    assert.equal(await clip(), 'alpha beta\n'); await clear();

    await page.evaluate(id => workTree.focus(id), jam(77)); await press('y');
    const link = 'https://capy.ai/thread/' + jam(77);
    assert.equal(await register(), link); assert.equal(await clip(), 'alpha beta\n');
    await press('Space', 'y'); await clipIs(link);
    await page.locator('#conversation').focus(); await press('p'); assert.equal(await reply(), link); await clear();

    await page.locator('#conversation').focus(); await page.evaluate(() => changelogView.open());
    await page.waitForFunction(() => changelogView.entries.some(entry => entry.hash));
    await page.evaluate(() => { changelogView.select(changelogView.entries.findIndex(entry => entry.hash)); changelogView.board.focus(); });
    const hash = await page.evaluate(() => changelogView.entries[changelogView.index].hash);
    await press('y'); assert.equal(await register(), hash); assert.equal(await clip(), link);
    await press('Space', 'y'); await clipIs(hash); await press('Escape');

    await page.locator('#conversation').focus(); await press('?'); await page.locator('#shortcuts[open]').waitFor();
    await page.locator('#shortcuts > p').click();
    const help = await select('#shortcuts > p'); await press('y');
    assert.equal(await register(), help, 'dialog text yanks'); assert.equal(await clip(), hash); await press('Escape');
    assert.deepEqual(errors, []);
    console.log('PASS: chat, mouse, reply, tree, changelog and dialog yanks share one register; leader y alone writes the system clipboard');
  } finally {
    await browser.close(); host.kill();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
