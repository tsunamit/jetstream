'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const playwright = require('playwright-core');
const fixture = require('./chat-fixture.cjs');

const engine = process.env.WEB_ENGINE || 'chromium';
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 5200 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-reconnect-'));
const start = async () => {
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'', JETSTREAM_WEB_TOKEN:''}});
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) return host; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
  throw Error('Host did not start.');
};

(async () => {
  let host = await start();
  const browser = await playwright[engine].launch(engine === 'chromium' ? {executablePath, args:['--no-sandbox']} : {});
  try {
    const page = await browser.newPage(), requests = [];
    const chat = await fixture.install(page);
    await page.route('**/desk/cancelMessages', async route => { requests.push('cancel sent'); await new Promise(resolve => setTimeout(resolve, 300)); await route.fulfill({json:{value:null}}); requests.push('cancel done'); });
    page.on('request', request => { const name = request.url().match(/desk\/(messages|stream)$/)?.[1]; if (name) requests.push(name); });
    await page.goto(base);
    await page.waitForFunction(count => keyReady && !messageBusy && $('entries').children.length === count, fixture.base.length);

    await page.waitForTimeout(1500);
    requests.length = 0;
    await page.evaluate(() => { client.cancelContent().catch(() => {}); return client.content(thread.id, {}); });
    assert.deepEqual(requests.slice(0, 3), ['cancel sent', 'cancel done', 'messages'], 'a read waits for the cancel sent before it');

    await page.evaluate(() => { clearTimeout(messageTimer); messageTimer = null; liveStream.state = 'streaming'; messageState.caughtUp = true; });
    host.kill(); await new Promise(resolve => host.once('exit', resolve));
    chat.items.push({id:'after-restart', source:'assistant', callId:'after-restart', text:'Arrived while the host was down.', createdAt:'2026-12-08T04:00:00Z'});
    requests.length = 0;
    host = await start();
    await page.locator('[data-message-id="after-restart"]').waitFor({timeout:15000});
    assert.ok(requests.includes('stream'), 'the open thread subscribes again after a host restart');
    console.log('PASS reconnect · ' + engine);
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error.message); process.exit(1); });
