'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright-core');

const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2];
const port = 4400 + Math.floor(Math.random() * 400);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-web-'));
const base = 'http://127.0.0.1:' + port + '/';

async function waitForHost() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + 'healthz')).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('Web host did not start.');
}
const state = page => page.evaluate(() => ({
  cursor:[...document.querySelectorAll('#threads button')].findIndex(row => row === document.activeElement),
  open:[...document.querySelectorAll('#threads button')].findIndex(row => row.getAttribute('aria-current') === 'true'),
  title:document.getElementById('title').textContent,
  mode:document.getElementById('mode').textContent,
  picker:document.getElementById('picker').open,
  draft:typeof draft === 'undefined' ? '' : draft.value
}));
async function latency(page, key, changed) {
  await page.evaluate(source => {
    window.__latency = new Promise(resolve => {
      const check = new Function('return (' + source + ')()');
      addEventListener('keydown', () => {
        const start = performance.now();
        const frame = () => check() ? requestAnimationFrame(() => resolve(performance.now() - start)) : requestAnimationFrame(frame);
        queueMicrotask(frame);
      }, {capture:true, once:true});
    });
  }, changed.toString());
  await page.keyboard.press(key);
  return page.evaluate(() => window.__latency);
}

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'pipe', 'inherit'], env:{...process.env, CAPY_API_KEY:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  const results = {};
  try {
    await waitForHost();
    assert.equal((await fetch(base + 'main.cjs')).status, 404);
    const icons = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.webmanifest'), 'utf8')).icons.map(icon => 'web/' + icon.src);
    const linked = [...(await (await fetch(base)).text()).matchAll(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g)].map(match => match[1]);
    assert.equal(linked.length, 2);
    for (const icon of [...icons, ...linked]) {
      const response = await fetch(base + icon);
      assert.equal(response.status, 200, icon);
      assert.match(response.headers.get('content-type'), /^image\//, icon);
    }
    assert.equal((await fetch(base + 'desk/status', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{"args":[]}'})).status, 403);
    assert.equal((await fetch(base + 'desk/status', {method:'POST', headers:{'Content-Type':'application/json', 'X-Jetstream-Desk':'1', Origin:'https://evil.example'}, body:'{"args":[]}'})).status, 403);
    assert.equal((await fetch(base + 'desk/status', {method:'POST', headers:{'Content-Type':'application/json', 'X-Jetstream-Desk':'1', 'Sec-Fetch-Site':'cross-site'}, body:'{"args":[]}'})).status, 403);

    const page = await browser.newPage({viewport:{width:1180, height:820}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(base);
    await page.waitForFunction(() => document.querySelectorAll('#threads button').length >= 4 && document.getElementById('title').textContent !== 'Open a thread');
    let now = await state(page);
    assert.equal(now.open, 0);
    const firstTitle = now.title;
    assert.equal(await page.evaluate(() => document.getAnimations().filter(item => item.animationName?.startsWith('start-mark')).length), 0, 'the start mark stops once a thread is open');

    results.treeMoveMs = await latency(page, 'j', () => document.querySelectorAll('#threads button')[1] === document.activeElement);
    now = await state(page);
    assert.equal(now.cursor, 1); assert.equal(now.open, 0, 'j moves the cursor without opening'); assert.equal(now.title, firstTitle);
    const outline = await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('main'), '::after'), sidebar = document.getElementById('navigator').getBoundingClientRect();
      return {drawn:[parseFloat(style.width), parseFloat(style.height)], sidebar:[sidebar.width, sidebar.height]};
    });
    assert.deepEqual(outline.drawn, outline.sidebar, 'the active outline surrounds only the sidebar');
    await page.keyboard.press('Enter');
    await page.waitForFunction(title => document.getElementById('title').textContent !== title, firstTitle);
    now = await state(page);
    assert.equal(now.open, 1);
    const secondTitle = now.title;
    assert.equal(await page.evaluate(() => document.activeElement.id), 'conversation');
    await page.keyboard.press('Control+h');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'conversation');
    await page.keyboard.press('Control+h');

    await page.keyboard.press('Control+p');
    now = await state(page);
    assert.equal(now.cursor, 0, 'Ctrl-P moves the tree cursor up');
    await page.keyboard.press('Control+n');
    assert.equal((await state(page)).cursor, 1, 'Ctrl-N moves the tree cursor down');

    await page.keyboard.press(' '); await page.keyboard.press('p');
    results.pickerOpenMs = await latency(page, 'f', () => document.getElementById('picker').open);
    const selected = () => page.evaluate(() => document.querySelector('#picker-list [aria-selected=true]')?.textContent || '');
    const before = await selected();
    await page.evaluate(value => { window.__before = value; }, before);
    results.pickerNextMs = await latency(page, 'Control+n', () => document.querySelector('#picker-list [aria-selected=true]')?.textContent !== window.__before);
    assert.notEqual(await selected(), before, 'Ctrl-N moves picker selection');
    await page.keyboard.press('Control+p');
    assert.equal(await selected(), before, 'Ctrl-P moves picker selection back');
    await page.keyboard.press('Control+BracketLeft');
    now = await state(page);
    assert.equal(now.picker, false, 'Ctrl-[ acts as Escape in the picker');
    assert.equal(now.title, secondTitle, 'Escape keeps the open conversation');

    await page.keyboard.press('i');
    assert.match((await state(page)).mode, /INSERT/);
    results.insertCharMs = await latency(page, 'x', () => draft.value.endsWith('x'));
    const caret = await page.evaluate(async () => {
      const node = document.querySelector('#draft .cm-cursor-primary.cm-cursor'), layer = node.parentElement, seen = new Set();
      const until = performance.now() + 1500;
      while (performance.now() < until) { seen.add(Number(getComputedStyle(layer).opacity) > 0.5); await new Promise(requestAnimationFrame); }
      return {width:node.getBoundingClientRect().width, blinks:seen.size === 2};
    });
    assert.deepEqual(caret, {width:2, blinks:true}, 'Insert shows a 2px blinking caret');
    await page.keyboard.type('ello from the web');
    await page.keyboard.press('Escape');
    now = await state(page);
    assert.match(now.mode, /NORMAL/);
    assert.equal(now.draft, 'xello from the web');

    await page.keyboard.press('Control+h');
    await page.keyboard.press('k');
    await page.keyboard.press('Enter');
    await page.waitForFunction(title => document.getElementById('title').textContent === title, firstTitle);
    assert.equal((await state(page)).draft, '', 'drafts are per conversation');
    await page.keyboard.press('Control+h');
    await page.keyboard.press('j'); await page.keyboard.press('Enter');
    await page.waitForFunction(title => document.getElementById('title').textContent === title, secondTitle);
    assert.equal((await state(page)).draft, 'xello from the web', 'draft survives switching conversations');

    const printBlocked = await page.evaluate(() => {
      let prevented = null;
      addEventListener('keydown', event => { prevented = event.defaultPrevented; }, {once:true});
      document.getElementById('navigator').dispatchEvent(new KeyboardEvent('keydown', {key:'p', code:'KeyP', ctrlKey:true, bubbles:true, cancelable:true}));
      return prevented;
    });
    assert.equal(printBlocked, true, 'Ctrl-P never reaches the browser print default');

    if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'web-desktop.png')}); }
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('#threads button').length >= 4 && document.getElementById('title').textContent !== 'Open a thread');
    await page.keyboard.press('j'); await page.keyboard.press('Enter');
    await page.waitForFunction(title => document.getElementById('title').textContent === title, secondTitle);
    assert.equal((await state(page)).draft, 'xello from the web', 'draft survives a page reload');

    await page.keyboard.press('i'); await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace');
    await page.keyboard.type('queued from web smoke');
    await page.keyboard.press('Control+Enter');
    await page.waitForFunction(() => [...document.querySelectorAll('#entries *')].some(node => node.textContent === 'queued from web smoke'));
    await page.keyboard.type('queued with ctrl s');
    await page.keyboard.press('Control+s');
    await page.waitForFunction(() => [...document.querySelectorAll('#entries *')].some(node => node.textContent === 'queued with ctrl s') && draft.value === '');
    results.sent = true;

    const ipad = await browser.newPage({viewport:{width:1180, height:820}, userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', hasTouch:true, isMobile:false});
    await ipad.addInitScript(() => Object.defineProperty(navigator, 'maxTouchPoints', {get:() => 5}));
    await ipad.goto(base);
    await ipad.waitForFunction(() => document.querySelectorAll('#threads button').length >= 4);
    assert.equal(await ipad.evaluate(() => document.documentElement.classList.contains('web-ipad')), true);
    assert.equal(await ipad.evaluate(() => desk.keymaps().then(value => value.mac)), true, 'iPad uses Apple modifier semantics');
    await ipad.waitForFunction(() => document.fonts.check('14px "Iosevka Roomy"') && getComputedStyle(document.body).fontFamily.startsWith('"Iosevka Roomy"'));
    await ipad.waitForFunction(() => document.getElementById('send').dataset.webHint === 'Ctrl+Enter / ⌘+Enter / Ctrl+s / ⌘+s');
    await ipad.keyboard.press('i');
    await ipad.keyboard.type('line one');
    await ipad.keyboard.press('Enter');
    await ipad.keyboard.type('line two');
    assert.equal(await ipad.evaluate(() => draft.value), 'line one\nline two', 'Return inserts a newline and never sends');
    assert.equal(await ipad.evaluate(() => document.querySelectorAll('#entries .send-status').length), 0);
    await ipad.keyboard.press('Meta+Enter');
    await ipad.waitForFunction(() => [...document.querySelectorAll('#entries *')].some(node => node.textContent.includes('line two')) && draft.value === '');
    results.ipadCmdReturnSent = true;
    const saved = await ipad.evaluate(() => desk.saveConfig('keymaps', keyConfig, userSettings.revision).then(state => state.config.keymaps.mappings.send));
    assert.deepEqual(saved, ['<C-Enter>', '<M-Enter>', '<C-s>', '<M-s>'], 'Apple clients can save keymaps; the host keeps its portable default');
    assert.equal(require('../config-text.cjs').parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8')).keymaps.mappings.send, undefined);
    const cdp = await ipad.context().newCDPSession(ipad);
    const iosKey = async (modifiers, code, text) => {
      await ipad.keyboard.type(text);
      await cdp.send('Input.dispatchKeyEvent', {type:'rawKeyDown', modifiers, key:'Unidentified', code, windowsVirtualKeyCode:229, nativeVirtualKeyCode:229});
      await cdp.send('Input.dispatchKeyEvent', {type:'keyUp', modifiers, key:'Unidentified', code, windowsVirtualKeyCode:229, nativeVirtualKeyCode:229});
      await ipad.waitForFunction(value => [...document.querySelectorAll('#entries *')].some(node => node.textContent === value) && draft.value === '', text);
    };
    await iosKey(2, 'Enter', 'ctrl return with keyCode 229');
    await iosKey(4, 'Enter', 'cmd return with keyCode 229');
    await iosKey(4, 'KeyS', 'cmd s with keyCode 229');
    results.ios229ChordsSent = true;
    await ipad.keyboard.press('Control+h');
    await ipad.keyboard.press('Control+l');
    await ipad.keyboard.press('i');
    await ipad.keyboard.type('plain 229 stays with the editor');
    await cdp.send('Input.dispatchKeyEvent', {type:'rawKeyDown', modifiers:0, key:'Unidentified', code:'Enter', windowsVirtualKeyCode:229, nativeVirtualKeyCode:229});
    await ipad.waitForTimeout(150);
    assert.equal(await ipad.evaluate(() => draft.value.startsWith('plain 229 stays with the editor')), true, 'unmodified IME-style keys never send');
    await ipad.keyboard.press('Control+a'); await ipad.keyboard.press('Backspace'); await ipad.keyboard.press('Escape');
    if (shots) await ipad.screenshot({path:path.join(shots, 'web-ipad-landscape.png')});
    await ipad.setViewportSize({width:820, height:1180});
    if (shots) await ipad.screenshot({path:path.join(shots, 'web-ipad-portrait.png')});
    assert.deepEqual(errors.filter(text => !/favicon/.test(text)), []);
    console.log(JSON.stringify({ok:true, ...Object.fromEntries(Object.entries(results).map(([key, value]) => [key, typeof value === 'number' ? Math.round(value * 10) / 10 : value]))}));
  } finally {
    await browser.close();
    host.kill();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
