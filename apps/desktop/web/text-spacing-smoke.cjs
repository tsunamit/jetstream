'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {_electron, chromium} = require('../test-support.cjs');

const root = path.resolve(__dirname, '..');
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
const port = 6600 + Math.floor(Math.random() * 200), base = 'http://127.0.0.1:' + port + '/';

const ready = page => page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && thread && document.querySelectorAll('#entries article').length);
const measure = page => page.evaluate(() => {
  const css = selector => parseFloat(getComputedStyle(document.querySelector(selector)).lineHeight);
  const probe = document.createElement('span'); probe.textContent = 'm'.repeat(100); probe.style.cssText = 'position:fixed;white-space:pre';
  document.body.append(probe); const letters = probe.getBoundingClientRect().width / 100; probe.remove();
  return {composer:css('#draft .cm-line'), chat:css('#entries .markdown p'), row:document.querySelector('#threads button').getBoundingClientRect().height, bar:document.querySelector('#conversation-winbar').getBoundingClientRect().height, letters};
});
async function check(name, page, restart) {
  const errors = [];
  const watch = () => { page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message)); };
  const line = value => page.evaluate(value => { const slider = $('line-height'); slider.value = value; slider.dispatchEvent(new Event('input')); slider.dispatchEvent(new Event('change')); }, value);
  const spacing = id => page.evaluate(id => document.querySelector('#letter-spacing-options input[value="' + id + '"]').click(), id);
  const settled = () => page.waitForTimeout(250);
  const saved = () => page.evaluate(() => [localStorage.getItem('jetstream.lineHeight'), localStorage.getItem('jetstream.letterSpacing')]);

  watch(); await ready(page);
  const standard = await measure(page);
  assert.deepEqual([standard.composer, standard.row, standard.bar], [21, 24, 28], name + ': defaults keep the current sizes');
  assert.deepEqual(await saved(), [null, null]);
  await page.evaluate(() => { composer.insert(); composer.view.dispatch({changes:{from:0, insert:'measure the cursor in this line'}, selection:{anchor:31}}); composer.view.focus(); });
  const aligned = () => page.waitForFunction(() => {
    const cursor = composer.view.dom.querySelector('.cm-cursor-primary').getBoundingClientRect(), caret = composer.view.coordsAtPos(composer.view.state.selection.main.head);
    return Math.abs(cursor.left - caret.left) <= 2 && Math.abs(cursor.top - caret.top) <= 2;
  });
  for (const [value, composer, row, bar] of [[80, 17, 20, 24], [140, 29, 32, 36]]) {
    await line(value); await settled();
    const now = await measure(page);
    assert.deepEqual([now.composer, now.row, now.bar], [composer, row, bar], name + ': ' + value + '% line height');
    assert.ok(Math.abs(now.chat / standard.chat - value / 100) < .01, name + ': chat follows ' + value + '%');
    assert.equal(await page.locator('#line-height-level').textContent(), value + '%');
    await aligned();
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), true, name + ': the app still fits the window');
  }
  for (const [id, change] of [['narrow', -.7], ['wide', .7]]) {
    await spacing(id); await settled();
    assert.ok(Math.abs((await measure(page)).letters - standard.letters - change) < .02, name + ': ' + id + ' letter spacing');
    await aligned();
  }
  await page.evaluate(() => { transcript.scrollTop = transcript.scrollHeight; }); await settled();
  await line(80); await settled(); await line(140); await settled();
  assert.ok(await page.evaluate(() => transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight) < 40, name + ': the chat stays at the newest message');

  page = await restart(); watch(); await ready(page);
  assert.deepEqual(await saved(), ['140', 'wide']);
  assert.deepEqual(await page.evaluate(() => [$('line-height').value, $('line-height-level').textContent, document.querySelector('#letter-spacing-options :checked').value]), ['140', '140%', 'wide'], name + ': choices survive a restart');
  assert.equal((await measure(page)).composer, 29);
  await line(100); await spacing('standard'); await settled();
  assert.deepEqual(await measure(page), standard, name + ': 100% and Standard restore the defaults');
  await page.evaluate(() => { localStorage.setItem('jetstream.lineHeight', '900'); localStorage.setItem('jetstream.letterSpacing', 'missing'); });
  page = await restart(); watch(); await ready(page);
  assert.deepEqual(await measure(page), standard, name + ': unknown saved values fall back to the defaults');
  if (name === 'web') {
    await line(140); await spacing('wide');
    await page.setViewportSize({width:390, height:760}); await page.evaluate(() => $('app-settings').showModal());
    assert.equal(await page.evaluate(() => $('app-settings').scrollWidth <= $('app-settings').clientWidth), true, 'settings fit a narrow window');
  }
  assert.deepEqual(errors, []);
}
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const [macData, webData, webProfile] = ['mac', 'web', 'browser'].map(name => fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-spacing-' + name + '-')));
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + webData, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:''}});
  let app, browser;
  try {
    const launchApp = async () => { app = await _electron.launch({cwd:root, args:['.', '--demo', '--disable-gpu', '--user-data-dir=' + macData]}); return app.firstWindow(); };
    await check('mac', await launchApp(), async () => { await app.close(); return launchApp(); });
    await app.close(); app = null;
    for (let tries = 0; ; tries++) {
      try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
      assert(tries < 100, 'Web host did not start.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const launchWeb = async () => {
      browser = await chromium.launchPersistentContext(webProfile, {executablePath, args:['--no-sandbox'], viewport:{width:1180, height:820}});
      const page = browser.pages()[0]; await page.goto(base); return page;
    };
    await check('web', await launchWeb(), async () => { await browser.close(); return launchWeb(); });
    console.log('PASS text spacing on Mac and web: line height, letter spacing, cursor position, scroll position, restart and defaults');
  } finally {
    await browser?.close(); await app?.close(); host.kill();
    for (const directory of [macData, webData, webProfile]) fs.rmSync(directory, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
