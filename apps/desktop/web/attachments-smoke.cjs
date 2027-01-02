'use strict';
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const files = [
  {name:'tap.wav', mediaType:'audio/wav', bytes:fs.readFileSync(path.join(root, 'sounds/tap.wav'))},
  {name:'long.wav', mediaType:'audio/wav', bytes:(() => { const wav = Buffer.alloc(44 + 88200 * 5); fs.readFileSync(path.join(root, 'sounds/tap.wav')).copy(wav, 0, 0, 44); wav.writeUInt32LE(wav.length - 8, 4); wav.writeUInt32LE(wav.length - 44, 40); return wav; })()},
  {name:'sounds.zip', mediaType:'application/zip', bytes:Buffer.from('PK\x05\x06' + '\0'.repeat(18), 'latin1')},
  {name:'compare.html', mediaType:'text/html', bytes:process.env.HTML_FILE ? fs.readFileSync(process.env.HTML_FILE) : Buffer.from('<!doctype html><h1>Compare</h1><script>document.querySelector("h1").textContent="script ran"</script>')},
  {name:'run.exe', mediaType:'application/octet-stream', bytes:Buffer.from('MZ')},
  {name:'typing.webm', mediaType:'video/webm', bytes:Buffer.from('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', 'base64')},
  {name:'second.webm', mediaType:'video/webm', get bytes() { return files[5].bytes; }},
  {name:'broken.mp4', mediaType:'video/mp4', bytes:Buffer.from('<script>alert(1)</script>')},
  {name:'huge.mp4', mediaType:'video/mp4', size:40 * 1024 * 1024, bytes:Buffer.from('never fetched')}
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
    if (parts[2] === 'messages') return Response.json({items:[{id:'m1', source:'assistant', text:'The files are ready.', createdAt:'2026-12-26T09:00:00Z', attachments:files.map(({name, mediaType, bytes, size}, i) => ({title:name, file:{fileId:'file_' + i, name, mediaType, sizeBytes:size ?? bytes.length}}))}], cursor:null, beforeCursor:null});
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
    const clip = name => card(name).locator('.clip video'), playClip = name => card(name).getByRole('button', {name:/^Play clip/});
    assert.match(await playClip('typing.webm').innerText(), /^Play clip · 4 KB$/);
    await card('typing.webm').scrollIntoViewIfNeeded();
    const poster = card('typing.webm').locator('.clip-poster');
    await poster.waitFor();
    assert.ok(await poster.locator('canvas').evaluate(node => new Set(node.getContext('2d').getImageData(0, 0, node.width, node.height).data).size > 4), 'the first frame is drawn');
    assert.equal(await page.locator('#entries video').count(), 0, 'nothing plays by itself');
    if (shots) await page.screenshot({path:path.join(shots, shell + '-poster.png')});
    await poster.click();
    await page.waitForFunction(() => { const video = document.querySelector('.clip video'); return video && video.videoWidth === 96 && video.currentTime > 0; });
    assert.equal(await playClip('typing.webm').isHidden(), true);
    await card('typing.webm').scrollIntoViewIfNeeded();
    if (shots) await page.screenshot({path:path.join(shots, shell + '-clip.png')});
    await playClip('second.webm').click();
    await clip('second.webm').waitFor();
    assert.equal(await clip('typing.webm').count(), 0, 'only one clip stays loaded');
    await playClip('typing.webm').waitFor(); await poster.waitFor();
    await playClip('broken.mp4').click();
    await button('broken.mp4', 'Unavailable · retry').waitFor();
    await card('huge.mp4').getByText('40.0 MB · over the 12 MB limit, open it in Capy').waitFor();
    assert.equal(await playClip('huge.mp4').count(), 0);
    await assert.rejects(page.evaluate(() => desk.media('t1', 'file_8', 'video')), /12 MiB/);
    await card('typing.webm').locator('a').click();
    await page.waitForFunction(() => document.querySelector('.reference-viewer video')?.currentTime > 0);
    await page.keyboard.press('Escape');
    await page.locator('.reference-viewer').waitFor({state:'detached'});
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
    console.log('PASS: audio and clips play one at a time, broken and oversized clips are refused, audio, ZIP and HTML files save unchanged, programs stay blocked, in the Mac and web apps');
  } finally {
    await browser?.close(); await app?.close(); host?.kill();
    fs.rmSync(temp, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
