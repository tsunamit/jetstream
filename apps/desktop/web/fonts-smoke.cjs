'use strict';
const {_electron, chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..'), shots = process.argv[2];
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
const port = 6300 + Math.floor(Math.random() * 200), base = 'http://127.0.0.1:' + port + '/';

const ready = page => page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && thread && document.querySelectorAll('#entries article').length);
async function check(name, page, restart, initial) {
  const errors = [];
  const watch = () => {
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (/font|security policy/i.test(message.text()) && !/preload/.test(message.text())) errors.push(message.text()); });
  };
  const openSettings = async () => { await page.locator('#workspace-actions > summary').click(); await page.locator('#open-settings').click(); await page.locator('#app-settings[open]').waitFor(); };
  const state = () => page.evaluate(() => [document.documentElement.dataset.font, document.querySelector('#font-options :checked').value, localStorage.getItem('jetstream.font')]);
  const capture = async label => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'font-' + label + '-' + name + '.png')}); } };
  const charWidth = () => page.evaluate(() => {
    const node = document.createElement('span'); node.textContent = 'm'.repeat(100); node.style.cssText = 'position:fixed;white-space:pre';
    document.body.append(node); const width = node.getBoundingClientRect().width / 1400; node.remove(); return Math.round(width * 100) / 100;
  });
  const loaded = family => page.evaluate(family => [...document.fonts].filter(face => face.family.replace(/["']/g, '') === family && face.status === 'loaded').length > 0, family);

  watch(); await ready(page);
  assert.deepEqual(await state(), [initial, initial, null], name + ': default font');
  await page.evaluate(() => { composer.insert(); composer.view.dispatch({changes:{from:0, insert:'measure the cursor in this line'}, selection:{anchor:31}}); });
  await openSettings();
  assert.deepEqual(await page.locator('#font-options strong').allTextContents(), ['JetBrains Mono', 'Iosevka Term', 'Iosevka Roomy', 'Iosevka Roomy Classic', 'System']);
  const families = await page.locator('#font-options strong').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).fontFamily.split(',')[0].replaceAll('"', '')));
  assert.deepEqual(families, ['JetBrains Mono', 'Iosevka Term', 'Iosevka Roomy', 'Iosevka Roomy Classic', 'ui-monospace'], name + ': each choice previews its own font');

  const cursorAligned = () => page.waitForFunction(() => {
    const cursor = composer.view.dom.querySelector('.cm-cursor-primary, .cm-fat-cursor'), caret = composer.view.coordsAtPos(composer.view.state.selection.main.head);
    return cursor && caret && Math.abs(cursor.getBoundingClientRect().left - caret.left) <= 2;
  });
  for (const [id, family, width] of [['jetbrains-mono', 'JetBrains Mono', .6], ['iosevka-roomy', 'Iosevka Roomy', .55], ['iosevka-roomy-classic', 'Iosevka Roomy Classic', .55], ['iosevka-term', 'Iosevka Term', .5]]) {
    await page.locator('#font-options input[value="' + id + '"]').check();
    await page.waitForFunction(family => document.fonts.check('14px "' + family + '"') && getComputedStyle(document.body).fontFamily.replaceAll('"', '').startsWith(family), family);
    assert.equal(await loaded(family), true, name + ': bundled ' + family + ' loads');
    assert.deepEqual(await state(), [id, id, id === initial ? null : id]);
    assert.equal(await charWidth(), width, name + ': text is drawn in ' + family);
    await capture('settings-' + id);
  }
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#draft .cm-scroller')).fontFamily.replaceAll('"', '').startsWith('Iosevka Term')), true, name + ': the composer uses the font');
  await page.keyboard.press('Escape'); await capture('thread-iosevka');
  await page.evaluate(() => composer.view.focus()); await cursorAligned();

  for (const keys of ['', 'v0', 'V']) {
    const pick = id => page.evaluate(id => document.querySelector('#font-options input[value="' + id + '"]').click(), id);
    await page.evaluate(keys => { composer.normal(); for (const key of keys) composer.key(key); }, keys);
    const editor = () => page.evaluate(() => [composer.mode(), composer.view.state.selection.toJSON(), composer.view.state.doc.toString()]);
    const before = await editor();
    await pick('jetbrains-mono'); await page.waitForTimeout(200); await pick('iosevka-term'); await page.waitForTimeout(200);
    assert.deepEqual(await editor(), before, name + ': changing the font keeps the draft, mode and selection');
  }
  for (const end of [true, false]) {
    const gap = () => page.evaluate(() => transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight);
    await page.evaluate(end => { transcript.scrollTop = end ? transcript.scrollHeight : 0; }, end); await page.waitForTimeout(150);
    await page.evaluate(() => document.querySelector('#font-options input[value="jetbrains-mono"]').click()); await page.waitForTimeout(300);
    if (end) assert.ok(await gap() < 40, name + ': a wider font stays at the newest message, gap ' + await gap());
    else assert.equal(await page.evaluate(() => transcript.scrollTop), 0);
    await page.evaluate(() => document.querySelector('#font-options input[value="iosevka-term"]').click()); await page.waitForTimeout(300);
  }

  page = await restart(); watch(); await ready(page);
  assert.deepEqual(await state(), ['iosevka-term', 'iosevka-term', 'iosevka-term'], name + ': the choice survives a restart');
  await openSettings(); await page.locator('#font-options input[value="system"]').check();
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontFamily.split(',')[0]), 'ui-monospace');
  await page.evaluate(() => localStorage.setItem('jetstream.font', 'missing'));
  page = await restart(); watch(); await ready(page);
  assert.equal((await state())[0], initial, name + ': an unknown saved font falls back to the default');
  if (name === 'web') {
    const other = await page.context().newPage(); await other.goto(base); await ready(other);
    await other.evaluate(() => localStorage.setItem('jetstream.font', 'iosevka-term'));
    await page.waitForFunction(() => document.documentElement.dataset.font === 'iosevka-term' && document.querySelector('#font-options :checked').value === 'iosevka-term');
    await other.close();
    await openSettings(); await page.setViewportSize({width:390, height:760});
    assert.equal(await page.evaluate(() => $('app-settings').scrollWidth <= $('app-settings').clientWidth), true, 'settings fit a narrow window');
  }
  assert.deepEqual(errors, []);
}
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const [macData, webData, webProfile] = ['mac', 'web', 'browser'].map(name => fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-fonts-' + name + '-')));
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + webData, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:''}});
  let app, browser;
  try {
    const launchApp = async () => { app = await _electron.launch({cwd:root, args:['.', '--demo', '--disable-gpu', '--user-data-dir=' + macData]}); return app.firstWindow(); };
    await check('mac', await launchApp(), async () => { await app.close(); return launchApp(); }, 'system');
    await app.close(); app = null;

    for (let tries = 0; ; tries++) {
      try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
      assert(tries < 100, 'Web host did not start.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal((await fetch(base + 'fonts/iosevka-term-400-normal.woff2')).headers.get('content-type'), 'font/woff2');
    const launchWeb = async () => {
      browser = await chromium.launchPersistentContext(webProfile, {executablePath, args:['--no-sandbox'], viewport:{width:1180, height:820}});
      const page = browser.pages()[0]; await page.goto(base); return page;
    };
    await check('web', await launchWeb(), async () => { await browser.close(); return launchWeb(); }, 'jetbrains-mono');
    console.log('PASS fonts on Mac and web: defaults, previews, JetBrains Mono, Iosevka Term, Iosevka Roomy, Iosevka Roomy Classic, System, cursor position, restart and other tabs');
  } finally {
    await browser?.close(); await app?.close(); host.kill();
    for (const directory of [macData, webData, webProfile]) fs.rmSync(directory, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
