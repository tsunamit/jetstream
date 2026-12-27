'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const fixture = require('./chat-fixture.cjs');

const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 6000 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-code-'));
const blocks = [
  ['ts', '// Stop the timer\nexport async function stop(id: string): Promise<boolean> {\n  const wait = 1500;\n  return id === "a <b> & c";\n}'],
  ['json', '{"live": true, "count": 3}'],
  ['diff', '-old line\n+new line'],
  ['dockerfile', 'FROM node:24\nRUN npm ci'],
  ['html', '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>'],
  ['made-up', 'const plain = "text";'],
  ['', 'const plain = "text";'],
  ['js', 'const value = "text";\n'.repeat(3000).trimEnd()]
];
const items = [
  {id:'ask', source:'user', text:'Show me.', createdAt:'2026-12-08T03:00:00Z'},
  {id:'code', source:'assistant', callId:'code', text:blocks.map(([language, source]) => '```' + language + '\n' + source + '\n```').join('\n\n'), createdAt:'2026-12-08T03:01:00Z'}
];

(async () => {
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'', JETSTREAM_WEB_TOKEN:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const context = await browser.newContext({viewport:{width:1280, height:900}, permissions:['clipboard-read', 'clipboard-write']});
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await fixture.install(page, items);
    await page.goto(base);
    await page.waitForFunction(count => keyReady && !messageBusy && document.querySelectorAll('.code-block').length === count, blocks.length);
    const shown = await page.evaluate(() => [...document.querySelectorAll('.code-block pre code')].map(code => ({text:code.textContent, colored:'colored' in code.dataset, spans:code.querySelectorAll('span').length})));
    shown.forEach((code, index) => assert.equal(code.text.trimEnd(), blocks[index][1], blocks[index][0] + ' keeps its text'));
    assert.deepEqual(shown.map(code => code.colored && code.spans > 0), [true, true, true, true, true, false, false, false], 'unknown, unlabelled and very long blocks stay plain');
    assert.equal(await page.evaluate(() => document.querySelectorAll('.code-block :is(img,script)').length + Number('hacked' in window)), 0, 'code stays text');
    const projected = await page.evaluate(() => chatText().text);
    for (const [, source] of blocks) assert.ok(projected.includes(source), 'the chat cursor reads the code unchanged');

    for (const theme of ['orbit', 'deep-orbit', 'light-orbit', 'tokyo-night', 'oled', 'classic']) {
      const {colors, contrast} = await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        const block = document.querySelector('.code-block'), color = node => getComputedStyle(node).color;
        const canvas = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
        const light = value => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = value; canvas.fillRect(0, 0, 1, 1); const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
        const back = light(getComputedStyle(block.querySelector('pre')).backgroundColor);
        const nodes = [block.querySelector('code'), ...['comment', 'keyword', 'string', 'number', 'title', 'built_in'].map(name => block.querySelector('.hljs-' + name))];
        const colors = nodes.map(color);
        return {colors, contrast:Math.min(...colors.map(value => (light(value) + .05) / (back + .05)))};
      }, theme);
      assert.equal(new Set(colors).size, colors.length, theme + ' gives each kind its own color: ' + colors);
      assert.ok(contrast >= 4.5, theme + ' code is readable: ' + contrast.toFixed(2));
      console.log(theme, 'lowest contrast', contrast.toFixed(1));
    }
    await page.locator('.code-toolbar button').first().click();
    await page.getByText('Copied', {exact:true}).waitFor();
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).trimEnd(), blocks[0][1]);
    await page.evaluate(() => { $('conversation').focus(); chatPosition = chatText().text.indexOf('export async'); paintChat(); });
    const at = () => page.evaluate(() => chatText().text.slice(chatPosition).split(/\s/)[0]);
    await page.keyboard.press('w');
    assert.equal(await at(), 'async');
    await page.keyboard.press('j');
    assert.equal(await page.evaluate(() => chatText().text.slice(0, chatPosition).split('\n').at(-1).length), 'export '.length, 'moving down keeps the column');
    assert.deepEqual(errors, []);
    console.log('PASS code colors: six themes, plain fallbacks, safe text, copy and cursor');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
