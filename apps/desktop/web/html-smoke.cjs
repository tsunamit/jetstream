'use strict';
const fs = require('node:fs');
if (process.argv[2] === '--host') {
  const {EventEmitter} = require('node:events');
  const html = process.env.HTML_FILE ? fs.readFileSync(process.env.HTML_FILE) : Buffer.from('<!doctype html><title>Report</title><style>h1{color:rgb(1,2,3)}</style><h1>Résumé report</h1><img src="https://tracker.example/pixel"><a id="out" href="https://example.com/docs">Docs</a><a id="jump" href="#end">Jump</a><script>document.querySelector("h1").textContent="script ran"</script><p style="margin-top:3000px" id="end">End</p>');
  require('node:dns/promises').lookup = async () => [{address:'93.184.216.34', family:4}];
  require('node:https').get = (_url, _options, callback) => {
    const request = Object.assign(new EventEmitter(), {setTimeout() {}, destroy() {}});
    queueMicrotask(() => { const response = Object.assign(new EventEmitter(), {statusCode:200, headers:{}, destroy() {}}); callback(response); response.emit('data', html); response.emit('end'); });
    return request;
  };
  const row = {id:'t1', projectId:'p1', title:'HTML report', status:'idle'};
  globalThis.fetch = async (input, init) => {
    const parts = new URL(input).pathname.split('/').slice(3);
    if (parts.at(-1) === 'stream') return new Response(new ReadableStream({start(controller) { init.signal.addEventListener('abort', () => { try { controller.close(); } catch {} }, {once:true}); }}), {headers:{'Content-Type':'text/event-stream'}});
    if (parts.at(-1) === 'download') return Response.json({url:'https://storage.example/report', expiresAt:'2099-01-01T00:00:00Z'});
    if (parts[0] === 'projects') return Response.json({items:[{id:'p1', name:'Jetstream', code:'JETS'}]});
    if (parts[2] === 'messages') return Response.json({items:[{id:'m1', source:'assistant', text:'The report is ready.', createdAt:'2026-12-26T09:00:00Z', attachments:[{title:'Review', file:{fileId:'file_1', name:'review.html', mediaType:'text/html; charset=utf-8', sizeBytes:html.length}}]}], cursor:null, beforeCursor:null});
    if (parts[0] === 'threads') return Response.json(parts[1] ? {hasUnreads:false, ...row} : {items:[row], cursor:null});
    return Response.json({items:[], cursor:null});
  };
  process.argv.splice(2, 1);
  require('./server.cjs');
} else (async () => {
  const assert = require('node:assert/strict');
  const {fork} = require('node:child_process');
  const os = require('node:os'), path = require('node:path');
  const {chromium} = require('playwright-core');
  const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-html-')), port = 5200 + Math.floor(Math.random() * 400);
  const host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const base = 'http://127.0.0.1:' + port + '/', browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const context = await browser.newContext({viewport:{width:1280, height:820}}), page = await context.newPage(), outside = [], errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await context.route('https://**', route => { outside.push(route.request().url()); return route.fulfill({contentType:'text/html', body:'external'}); });
    await page.goto(base);
    await page.waitForFunction(() => typeof workTree !== 'undefined' && workTree.state.data.threads.length === 1 && keyReady);
    await page.locator('#threads button').filter({hasText:'HTML report'}).click();
    const name = page.locator('.attachment a');
    await name.click();
    const frame = page.frameLocator('.page-viewer iframe');
    await frame.locator('h1').waitFor();
    await page.waitForFunction(() => document.activeElement.matches('.page-viewer iframe'));
    if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'html-page.png')}); }
    if (!process.env.HTML_FILE) {
      assert.equal(await frame.locator('h1').innerText(), 'Résumé report', 'UTF-8 page renders without running scripts');
      assert.equal(await frame.locator('h1').evaluate(node => getComputedStyle(node).color), 'rgb(1, 2, 3)');
      assert.deepEqual(outside, [], 'The page cannot load remote files');
      await frame.locator('#jump').click();
      assert.ok(await frame.locator('#end').evaluate(node => node.getBoundingClientRect().top < innerHeight));
      const [tab] = await Promise.all([context.waitForEvent('page'), frame.locator('#out').click()]);
      await tab.waitForURL('https://example.com/docs'); await tab.close();
      await frame.locator('h1').waitFor();
    }
    await page.locator('.page-viewer iframe').focus();
    await page.keyboard.press('Escape');
    await page.locator('.page-viewer').waitFor({state:'detached'});
    await name.click(); await frame.locator('h1').waitFor();
    await page.waitForFunction(() => document.activeElement.matches('.page-viewer iframe'));
    await page.keyboard.press('Control+o');
    await page.locator('.page-viewer').waitFor({state:'detached'});
    assert.deepEqual(errors, []);
    console.log('PASS: HTML attachment opens in the app, scripts and remote files blocked, links, Esc and Back');
  } finally {
    await browser.close(); host.kill();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
