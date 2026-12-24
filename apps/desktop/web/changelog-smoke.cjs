'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright-core');

const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2], port = 4397, base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-changelog-'));
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--demo', '--port=' + port, '--data=' + data], {stdio:['ignore', 'ignore', 'inherit']});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const context = await browser.newContext({viewport:{width:1180, height:820}, permissions:['clipboard-read', 'clipboard-write']});
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForFunction(() => keyReady && document.querySelector('#threads button[data-id]'));
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const open = async () => { for (const key of ['Space', 'v', 'c']) await page.keyboard.press(key); await page.locator('.changelog-row').first().waitFor(); };
    const selected = () => page.evaluate(() => changelogView.index);

    await page.locator('#threads button[data-id]').first().click();
    await page.waitForFunction(() => thread && !messageBusy);
    for (const origin of ['navigator', 'conversation', 'composer']) {
      await page.evaluate(origin => focusWindow(origin), origin);
      if (origin === 'composer') await page.evaluate(() => normalDraft());
      const before = await page.evaluateHandle(() => document.activeElement);
      await open();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'changelog-list');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#changelog').isVisible(), false);
      assert.equal(await page.evaluate(node => document.activeElement === node, before), true, 'Escape returns to ' + origin);
    }

    await open(); await page.waitForFunction(() => /changes?$/.test($('changelog-status').textContent)); await shot('changelog');
    const count = await page.locator('.changelog-row').count();
    assert.ok(count > 1);
    const time = page.locator('.changelog-row time[datetime]').first();
    assert.match(await time.innerText(), /\d+:\d+:\d+/);
    assert.equal(await time.getAttribute('title'), 'Commit time · ' + await time.getAttribute('datetime'));
    await page.keyboard.press('j'); assert.equal(await selected(), 1);
    await page.keyboard.press('k'); assert.equal(await selected(), 0);
    await page.keyboard.press('G'); assert.equal(await selected(), count - 1);
    const entry = await page.evaluate(() => changelogView.entries.at(-1));
    await page.keyboard.press('Space'); await page.keyboard.press('y');
    await page.waitForFunction(() => $('changelog-status').textContent.startsWith('Copied'));
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), entry.hash);
    await context.route('https://github.com/**', route => route.fulfill({body:'commit'}));
    for (const act of [() => page.keyboard.press('Enter'), () => page.locator('.changelog-row').last().locator('button').click()]) {
      const [popup] = await Promise.all([context.waitForEvent('page'), act()]);
      assert.equal(await popup.evaluate(() => window.opener), null);
      await popup.waitForURL('https://github.com/tsunamit/jetstream/commit/' + entry.hash);
      await popup.close();
      assert.doesNotMatch(await page.locator('#changelog-status').innerText(), /blocked/);
      assert.equal(await page.evaluate(() => changelogView.dialog.open), true);
    }
    await page.setViewportSize({width:390, height:760});
    assert.equal(await page.evaluate(() => $('changelog-list').scrollWidth <= $('changelog-list').clientWidth), true);
    await shot('changelog-narrow');
    assert.deepEqual(errors, []);
    console.log('PASS changelog: opens from tree, chat and reply Normal, restores focus, moves, copies and opens commits, fits narrow screens');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
