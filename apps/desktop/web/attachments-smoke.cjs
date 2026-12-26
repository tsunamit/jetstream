'use strict';
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const files = [
  {name:'tap.wav', mediaType:'audio/wav', bytes:fs.readFileSync(path.join(root, 'sounds/tap.wav'))},
  {name:'long.wav', mediaType:'audio/wav', bytes:(() => { const wav = Buffer.alloc(44 + 88200 * 5); fs.readFileSync(path.join(root, 'sounds/tap.wav')).copy(wav, 0, 0, 44); wav.writeUInt32LE(wav.length - 8, 4); wav.writeUInt32LE(wav.length - 44, 40); return wav; })()},
  {name:'sounds.zip', mediaType:'application/zip', bytes:Buffer.from('PK\x05\x06' + '\0'.repeat(18), 'latin1')},
  {name:'compare.html', mediaType:'text/html', bytes:process.env.HTML_FILE ? fs.readFileSync(process.env.HTML_FILE) : Buffer.from('<!doctype html><h1>Compare</h1><script>document.querySelector("h1").textContent="script ran"</script>')},
  {name:'run.exe', mediaType:'application/octet-stream', bytes:Buffer.from('MZ')}
];
if (process.env.ATTACHMENTS_STUB) {
  const {EventEmitter} = require('node:events');
  require('node:dns/promises').lookup = async () => [{address:'93.184.216.34', family:4}];
  require('node:https').get = (url, _options, callback) => {
    const request = Object.assign(new EventEmitter(), {setTimeout() {}, destroy() {}});
    queueMicrotask(() => { const response = Object.assign(new EventEmitter(), {statusCode:200, headers:{}, destroy() {}}); callback(response); response.emit('data', files[Number(url.pathname.slice(1))].bytes); response.emit('end'); });
    return request;
  };
  const row = {id:'t1', projectId:'p1', title:'Sound files', status:'idle'};
  globalThis.fetch = async (input, init) => {
    const parts = new URL(input).pathname.split('/').slice(3);
    if (parts.at(-1) === 'stream') return new Response(new ReadableStream({start(controller) { init.signal.addEventListener('abort', () => { try { controller.close(); } catch {} }, {once:true}); }}), {headers:{'Content-Type':'text/event-stream'}});
    if (parts.at(-1) === 'download') return Response.json({url:'https://storage.example/' + parts.at(-2).slice(5), expiresAt:'2099-01-01T00:00:00Z'});
    if (parts[0] === 'projects') return Response.json({items:[{id:'p1', name:'Jetstream', code:'JETS'}]});
    if (parts[2] === 'messages') return Response.json({items:[{id:'m1', source:'assistant', text:'The files are ready.', createdAt:'2026-12-26T09:00:00Z', attachments:files.map(({name, mediaType, bytes}, i) => ({title:name, file:{fileId:'file_' + i, name, mediaType, sizeBytes:bytes.length}}))}], cursor:null, beforeCursor:null});
    if (parts[0] === 'threads') return Response.json(parts[1] ? {hasUnreads:false, ...row} : {items:[row], cursor:null});
    return Response.json({items:[], cursor:null});
  };
  if (process.argv[2] === '--host') { process.argv.splice(2, 1); require('./server.cjs'); }
} else (async () => {
  const assert = require('node:assert/strict');
  const {fork} = require('node:child_process');
  const os = require('node:os');
  const {_electron, chromium} = require('../test-support.cjs');
  const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const shots = process.argv[2], temp = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-attachments-'));
  const key = 'capy_' + 'x'.repeat(43), env = {...process.env, ATTACHMENTS_STUB:'1', CAPY_API_KEY:''};
  if (shots) fs.mkdirSync(shots, {recursive:true});
  async function check(shell, page, saved) {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(8000);
    await page.evaluate(() => { globalThis.played = []; const play = Audio.prototype.play; Audio.prototype.play = function() { played.push(this); return play.call(this); }; });
    await page.locator('#threads button').filter({hasText:'Sound files'}).click();
    const card = name => page.locator('.attachment').filter({hasText:name});
    const button = (name, label) => card(name).getByRole('button', {name:label, exact:true});
    await button('tap.wav', 'Play').click();
    await page.waitForFunction(() => played[0]?.ended);
    await button('tap.wav', 'Play').waitFor();
    await button('long.wav', 'Play').click();
    await button('long.wav', 'Stop').waitFor();
    await button('tap.wav', 'Play').click();
    await page.waitForFunction(() => played.length === 3 && played[1].paused);
    await button('long.wav', 'Play').click();
    await button('long.wav', 'Stop').click();
    await page.waitForFunction(() => played.at(-1).paused);
    await button('long.wav', 'Play').waitFor();
    if (shots) await page.screenshot({path:path.join(shots, shell + '-cards.png')});
    for (const {name, bytes} of files.slice(0, 4)) assert.deepEqual(await saved(name, () => button(name, 'Save file…').click()), bytes, shell + ' saves ' + name + ' unchanged');
    await button('run.exe', 'Save file…').click();
    await button('run.exe', 'Unavailable · retry').waitFor();
    await card('long.wav').locator('a').click();
    await page.waitForFunction(() => { const audio = document.querySelector('.reference-viewer audio'); return audio && !audio.paused && audio.currentTime > 0; });
    if (shots) await page.screenshot({path:path.join(shots, shell + '-audio.png')});
    await page.keyboard.press('Escape');
    await page.locator('.reference-viewer').waitFor({state:'detached'});
    await page.waitForFunction(() => played.at(-1).paused);
    await card('compare.html').locator('a').click();
    await page.frameLocator('.page-viewer iframe').locator('h1').waitFor();
    await page.locator('.page-viewer [role=status]').filter({hasText:'Scripts are off here'}).waitFor();
    if (shots) await page.screenshot({path:path.join(shots, shell + '-html.png')});
    assert.deepEqual(await saved('compare.html', () => page.locator('.page-viewer').getByRole('button', {name:'Save file…'}).click()), files[3].bytes);
    assert.deepEqual(errors, []);
  }
  let app, host, browser;
  try {
    app = await _electron.launch({cwd:root, args:['-r', __filename, '.', '--live', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--user-data-dir=' + path.join(temp, 'mac')], env});
    const mac = await app.firstWindow();
    await mac.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady);
    await mac.locator('#connect').evaluate(node => node.click());
    await mac.locator('#key').fill(key); await Promise.all([mac.waitForEvent('load'), mac.locator('#save-key').click()]);
    await check('mac', mac, async (name, click) => {
      const target = path.join(temp, name); fs.rmSync(target, {force:true});
      await app.evaluate(({dialog}, filePath) => { dialog.showSaveDialog = async () => ({canceled:false, filePath}); }, target);
      await click();
      for (let i = 0; i < 80 && !fs.existsSync(target); i++) await new Promise(resolve => setTimeout(resolve, 50));
      await new Promise(resolve => setTimeout(resolve, 100));
      return fs.readFileSync(target);
    });
    const port = 5600 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
    host = fork(__filename, ['--host', '--port=' + port, '--data=' + path.join(temp, 'web')], {env:{...env, CAPY_API_KEY:key}});
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    browser = await chromium.launch({executablePath, args:['--no-sandbox']});
    const page = await browser.newPage({viewport:{width:1280, height:820}});
    await page.goto(base);
    await check('web', page, async (name, click) => {
      const [download] = await Promise.all([page.waitForEvent('download'), click()]);
      assert.equal(download.suggestedFilename(), name);
      return fs.readFileSync(await download.path());
    });
    console.log('PASS: audio plays one at a time, audio, ZIP and HTML files save unchanged, programs stay blocked, in the Mac and web apps');
  } finally {
    await browser?.close(); await app?.close(); host?.kill();
    fs.rmSync(temp, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
