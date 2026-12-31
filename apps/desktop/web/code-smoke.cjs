'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const fixture = require('./chat-fixture.cjs');

const shots = process.argv[2];
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 6700 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-code-'));
const samples = {
  ts:['ts', '// Claim the event before charging\nconst claimed = await events.claim(event.id);\nif (!claimed) return ok({ status: 200 });\n\nawait charge(event.order, { source: "webhook", retries: 3 });'],
  diff:['diff', '@@ -1,2 +1,2 @@\n-await charge(order);\n+await charge(order, { idempotencyKey: id });\n return ok();'],
  sh:['sh', '# Run the tests\nfor name in api web; do\n  echo "testing $name"\ndone'],
  json:['json', '{ "theme": "orbit", "volume": 0.5, "sound": true }'],
  hostile:['html', '<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>'],
  unknown:['nonsense', 'const plain = "text";'],
  bare:['', 'const plain = "text";'],
  huge:['js', 'const value = 1;\n'.repeat(1300).trimEnd()]
};

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'', JETSTREAM_WEB_TOKEN:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1180, height:1000}}), errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    const items = Object.entries(samples).map(([id, [language, source]], index) => ({id, source:'assistant', callId:id, text:'Regular text with `inline code` before the block.\n\n```' + language + '\n' + source + '\n```', createdAt:new Date(Date.UTC(2026, 11, 8, 3, index)).toISOString()}));
    await fixture.install(page, items);
    await page.goto(base);
    await page.waitForFunction(count => keyReady && !messageBusy && $('entries').children.length === count, items.length);
    const code = id => page.locator('[data-message-id="' + id + '"] pre code');
    for (const [id, [, source]] of Object.entries(samples)) {
      assert.equal((await code(id).textContent()).trimEnd(), source, id + ' keeps its source');
      assert.ok(await page.evaluate(source => chatText().text.includes(source), source), id + ' stays one block for the chat cursor');
    }
    for (const id of ['ts', 'diff', 'sh', 'json', 'hostile']) assert.ok(await code(id).locator('span').count() > 1, id + ' is highlighted');
    for (const id of ['unknown', 'bare', 'huge']) assert.equal(await code(id).locator('span').count(), 0, id + ' stays plain');
    assert.equal(await page.locator('pre code :not(span)').count(), 0);
    assert.equal(await page.evaluate(() => window.pwned), undefined);
    for (const theme of ['deep-orbit', 'orbit', 'light-orbit', 'oled', 'tokyo-night', 'classic']) {
      const result = await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        const canvas = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
        const light = color => {
          canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1);
          const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
          return .2126 * r + .7152 * g + .0722 * b;
        };
        const block = document.querySelector('[data-message-id="ts"] pre'), back = light(getComputedStyle(block).backgroundColor);
        const colors = [...new Set([...document.querySelectorAll('pre code, pre code span')].map(node => getComputedStyle(node).color))];
        const tokens = new Set([...block.querySelectorAll('code, code span')].map(node => getComputedStyle(node).color));
        return {tokens:tokens.size, contrast:Math.min(...colors.map(color => { const front = light(color); return (Math.max(front, back) + .05) / (Math.min(front, back) + .05); }))};
      }, theme);
      assert.ok(result.tokens >= 4, theme + ' colors the tokens: ' + result.tokens);
      assert.ok(result.contrast >= 4.5, theme + ' keeps code readable: ' + result.contrast);
      console.log(theme, JSON.stringify(result));
      if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.evaluate(() => { transcript.scrollTop = 0; }); await page.waitForTimeout(100); await page.screenshot({path:path.join(shots, theme + '.png')}); }
    }
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.locator('[data-message-id="ts"]').getByRole('button', {name:'Copy code', exact:true}).click();
    await page.locator('[data-message-id="ts"]').getByRole('button', {name:'Copied', exact:true}).waitFor();
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).trimEnd(), samples.ts[1]);
    assert.deepEqual(errors, []);
    console.log('Code smoke passed.');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
