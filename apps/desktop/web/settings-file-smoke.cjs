'use strict';
const {_electron, chromium} = require('../test-support.cjs');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {parse} = require('../config-text.cjs');

const root = path.resolve(__dirname, '..');
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
const port = 7000 + Math.floor(Math.random() * 200), base = 'http://127.0.0.1:' + port + '/', shots = process.argv[2];
const ready = page => page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && thread && userSettings.ready && !navigating && document.querySelectorAll('#entries article').length);

async function check(name, page, file, restart) {
  const errors = [], read = () => fs.readFileSync(file, 'utf8'), config = () => parse(read());
  const watch = () => { page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message)); };
  const status = text => page.waitForFunction(text => $('settings-file-status').textContent.includes(text), text).catch(async () => assert.fail(name + ': expected "' + text + '", got "' + await page.locator('#settings-file-status').textContent() + '" at ' + await page.evaluate(() => { const view = settingsFile.editor.view; return view?.state.doc.lineAt(view.state.selection.main.head).text + ' · ' + settingsFile.editor.mode(); })));
  const theme = value => page.waitForFunction(value => document.documentElement.dataset.theme === value, value);
  const shot = async label => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'settings-file-' + label + '-' + name + '.png')}); } };
  const goTo = async text => { await page.keyboard.type('gg/' + text); await page.keyboard.press('Enter'); };
  const ex = async command => { await page.keyboard.type(':' + command); await page.keyboard.press('Enter'); };
  const focusChat = () => page.evaluate(() => { document.querySelector('dialog[open]')?.close(); $('conversation').focus(); });
  const openFile = async () => { await focusChat(); await page.keyboard.type(' vf'); await page.locator('#settings-file[open]').waitFor(); await page.waitForFunction(() => settingsFile.editor.focused()); };

  watch(); await ready(page);
  await theme('light-orbit');
  assert.equal(config().appearance.theme, 'light-orbit', name + ': the theme saved on the device moves into the file');

  await openFile();
  assert.equal(await page.evaluate(() => settingsFile.text()), read());
  assert.equal(await page.locator('#settings-file-mode').textContent(), 'NORMAL');
  await shot('open');
  await goTo('"reply":'); await page.keyboard.type('gcc'); await page.keyboard.type('f[ci[');
  assert.equal(await page.evaluate(() => settingsFile.editor.mode()), 'insert');
  await page.keyboard.type('"e", "<leader>i"'); await page.keyboard.type('jk');
  assert.equal(await page.evaluate(() => settingsFile.editor.mode()), 'normal', 'the configured Insert escape works in the file');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => $('settings-file').open), true, 'Escape belongs to Vim');
  await goTo('"usageRefresh":'); await page.keyboard.type('gccf[llci"R'); await page.keyboard.press('Escape');
  await goTo('"changelogDown":'); await page.keyboard.type('gccf[llci"zj'); await page.keyboard.press('Escape');
  await page.keyboard.press('Control+[');
  assert.match(await page.locator('#settings-file-mode').textContent(), /\[\+\]/);
  await ex('q'); await status('Unsaved changes');
  await ex('w'); await status('Saved and applied');
  await shot('saved');
  assert.deepEqual([config().keymaps.mappings.reply, config().keymaps.mappings.usageRefresh, config().keymaps.mappings.changelogDown], [['e', '<leader>i'], ['R'], ['zj', '<Down>']]);
  assert.equal(await page.evaluate(() => mappingLabel('reply')), 'e / Space i');

  await goTo('"theme":'); await page.keyboard.type('f:f"lci"neon'); await page.keyboard.press('Escape');
  const before = read();
  await ex('w'); await status('theme must be one of');
  assert.equal(read(), before, name + ': a mistake is not saved');
  await shot('error');
  await page.keyboard.type('u'); await ex('wq'); await page.waitForFunction(() => !$('settings-file').open);

  await page.evaluate(() => $('conversation').focus());
  await page.keyboard.press('e'); assert.equal(await page.evaluate(() => composer.mode()), 'insert', name + ': the new key works');
  await page.evaluate(() => normalDraft()); await focusChat();
  await page.keyboard.type(' vu'); await page.locator('#usage[open]').waitFor();
  assert.match(await page.locator('#usage footer').textContent(), /R refresh/);
  const requests = () => page.evaluate(() => usageView.request), count = await requests();
  await page.keyboard.press('r'); assert.equal(await requests(), count);
  await page.keyboard.press('R'); assert.equal(await requests(), count + 1);
  await focusChat(); await page.keyboard.type(' vc'); await page.locator('#changelog[open] .changelog-row').nth(1).waitFor();
  await page.keyboard.type('j'); assert.equal(await page.evaluate(() => changelogView.index), 0);
  await page.keyboard.type('zj'); assert.equal(await page.evaluate(() => changelogView.index), 1, 'views take key sequences');
  await page.keyboard.press('k'); assert.equal(await page.evaluate(() => changelogView.index), 0);

  await focusChat(); await page.keyboard.type(' vs'); await page.locator('#app-settings[open]').waitFor();
  await page.locator('#theme-options input[value="oled"]').check();
  await page.locator('#sound-mark').selectOption('none');
  await page.locator('#limit-reader').uncheck();
  await page.locator('#notification-crew').uncheck();
  await page.waitForFunction(() => !preferences.saving);
  assert.deepEqual([config().appearance.theme, config().appearance.limitReaderWidth, config().sounds.mark, config().notifications.crewBanners], ['oled', false, 'none', false], name + ': the Settings page writes the file');
  assert.ok(read().includes('// Theme: deep-orbit') && read().includes('"reply": ["e", "<leader>i"],  // Focus reply'), 'page edits keep comments');
  fs.writeFileSync(file, read().replace('"theme": "oled"', '"theme": "classic"').replace('// "volume": 100', '"volume": 30').replace('"crewBanners": false', '"crewBanners": true'));
  await theme('classic');
  await page.waitForFunction(() => $('sound-volume').value === '30' && $('notification-crew').checked && document.querySelector('#theme-options :checked').value === 'classic');
  await page.locator('#theme-options input[value="tokyo-night"]').check(); await page.waitForFunction(() => !preferences.saving);
  assert.equal(config().sounds.volume, 30, 'a page edit keeps outside edits');

  await page.locator('#settings-edit-file').click(); await page.locator('#settings-file[open]').waitFor();
  assert.match(await page.evaluate(() => settingsFile.text()), /"theme": "tokyo-night"/);
  fs.writeFileSync(file, read().replace('"theme": "tokyo-night"', '"theme": "orbit"'));
  await status('Loaded the latest file'); assert.match(await page.evaluate(() => settingsFile.text()), /"theme": "orbit"/);
  await page.keyboard.type('ggO// my note'); await page.keyboard.press('Escape');
  fs.writeFileSync(file, read().replace('"theme": "orbit"', '"theme": "oled"'));
  await status('changed outside'); await theme('oled');
  await ex('w'); await status('Not saved'); assert.ok(!read().includes('my note'));
  await ex('w!'); await status('Saved and applied'); assert.ok(read().startsWith('// my note')); await theme('orbit');
  fs.writeFileSync(file, '{ broken'); await status('invalid JSON');
  await ex('q!'); await page.waitForFunction(() => !$('settings-file').open);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'orbit', 'a broken file keeps the last valid settings');
  await openFile(); assert.equal(await page.evaluate(() => settingsFile.text()), '{ broken');
  await page.keyboard.type('ggVGc{ "version": 1, "appearance": {"theme": "classic"} }'); await page.keyboard.press('Escape');
  await page.locator('#settings-file-complete').click(); await status('Added the missing defaults');
  await page.locator('#settings-file-save').click(); await status('Saved and applied'); await theme('classic');
  assert.deepEqual(config().appearance, {theme:'classic'}); assert.ok(read().includes('// "reply": ["i", "o", "a"],'));
  await page.locator('#settings-file-close').click();

  page = await restart(); watch(); await ready(page); await theme('classic');
  assert.equal(await page.evaluate(() => mappingLabel('reply')), 'i / o / a');
  if (name === 'web') {
    const other = await page.context().newPage(); await other.goto(base); await ready(other);
    await other.evaluate(() => document.querySelector('#theme-options input[value="oled"]').click());
    await theme('oled'); await other.close();
    await page.setViewportSize({width:390, height:760}); await openFile();
    assert.equal(await page.evaluate(() => $('settings-file').scrollWidth <= $('settings-file').clientWidth), true, 'the editor fits a narrow window');
    await shot('narrow');
  }
  assert.deepEqual(errors, []);
}
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const [macData, webData, webProfile] = ['mac', 'web', 'browser'].map(name => fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-settings-file-' + name + '-')));
  const old = JSON.stringify({version:1, keymaps:{version:3, leader:'<Space>', timeout:900, mappings:{}}});
  for (const directory of [macData, webData]) fs.writeFileSync(path.join(directory, 'config.json'), old);
  const host = spawn(process.execPath, [path.join(root, 'web/server.cjs'), '--port=' + port, '--data=' + webData, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:''}});
  const seed = () => { if (!localStorage.getItem('jetstream.settings-in-file')) localStorage.setItem('jetstream.theme', 'light-orbit'); };
  let app, browser;
  try {
    const launchApp = async () => {
      app = await _electron.launch({cwd:root, args:['.', '--demo', '--disable-gpu', '--user-data-dir=' + macData]});
      return app.firstWindow();
    };
    const first = await launchApp(); await ready(first); await first.waitForFunction(() => localStorage.getItem('jetstream.settings-in-file'));
    await first.evaluate(() => { localStorage.clear(); localStorage.setItem('jetstream.theme', 'light-orbit'); });
    await app.close(); fs.writeFileSync(path.join(macData, 'config.json'), old);
    await check('mac', await launchApp(), path.join(macData, 'config.json'), async () => { await app.close(); return launchApp(); });
    await app.close(); app = null;
    for (let tries = 0; ; tries++) {
      try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
      assert(tries < 100, 'Web host did not start.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const launchWeb = async () => {
      browser = await chromium.launchPersistentContext(webProfile, {executablePath, args:['--no-sandbox'], viewport:{width:1180, height:820}});
      await browser.addInitScript(seed);
      const page = browser.pages()[0]; await page.goto(base); return page;
    };
    await check('web', await launchWeb(), path.join(webData, 'config.json'), async () => { await browser.close(); return launchWeb(); });
    console.log('PASS settings file on Mac and web: device choices move in, Vim editing, comment toggle, live apply, mistakes, page sync, outside edits, repair, missing defaults and restart');
  } finally {
    await browser?.close(); await app?.close(); host.kill();
    for (const directory of [macData, webData, webProfile]) fs.rmSync(directory, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
