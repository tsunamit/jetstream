'use strict';
const {_electron, chromium} = require('../test-support.cjs');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
const root = path.join(__dirname, '..');
const port = 4400 + Math.floor(Math.random() * 400);
const base = 'http://127.0.0.1:' + port + '/';
const parts = ['#navigator', '#tree-winbar', '#projects', '#threads', '#conversation-winbar', '#transcript', '#composer', '#statusline', '#workspace-message'];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const ready = async page => {
  await page.waitForFunction(() => document.querySelectorAll('#threads button').length >= 4 && document.getElementById('entries').innerText.length > 50);
  await page.evaluate(() => document.documentElement.style.setProperty('--ui-font', 'monospace'));
  await page.waitForTimeout(500);
};
const measure = page => page.evaluate(parts => {
  const top = document.getElementById('window-titlebar').getBoundingClientRect().height;
  const box = node => {
    const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
    return {x:rect.x, y:rect.y - top, width:rect.width, height:rect.height, text:style.fontSize + '/' + style.lineHeight};
  };
  const measured = Object.fromEntries(parts.map(selector => [selector, box(document.querySelector(selector))]));
  for (const [name, selector] of [['row', '#threads button'], ['message', '#entries article']]) [...document.querySelectorAll(selector)].forEach((node, index) => { measured[name + ' ' + (index + 1)] = box(node); });
  return measured;
}, parts);
function compare(view, mac, web) {
  assert.deepEqual(Object.keys(web), Object.keys(mac), view + ' has the same parts');
  const different = Object.keys(mac).filter(name => mac[name].text !== web[name].text || ['x','y','width','height'].some(side => Math.abs(mac[name][side] - web[name][side]) > 1));
  assert.deepEqual(different.map(name => ({name, mac:mac[name], web:web[name]})), [], view + ' lays out the same on Mac and web');
}

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const profiles = ['mac', 'web'].map(name => fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-parity-' + name + '-')));
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + profiles[1], '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:''}});
  let app, browser;
  try {
    app = await _electron.launch({cwd:root, args:['.', '--demo', '--disable-gpu', '--user-data-dir=' + profiles[0]]});
    const mac = await app.firstWindow();
    await ready(mac);
    const size = await mac.evaluate(() => ({width:innerWidth, height:innerHeight - document.getElementById('window-titlebar').getBoundingClientRect().height, scale:devicePixelRatio}));
    for (let tries = 0; ; tries++) {
      try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
      assert(tries < 100, 'Web host did not start.');
      await wait(100);
    }
    browser = await chromium.launch({executablePath, args:['--no-sandbox']});
    const web = await (await browser.newContext({viewport:{width:size.width, height:size.height}, deviceScaleFactor:size.scale})).newPage();
    await web.goto(base);
    await ready(web);
    compare('Thread list', await measure(mac), await measure(web));
    for (const page of [mac, web]) {
      await page.locator('#toggle-tree-options').click();
      await page.locator('#work-tree-button').click();
      await page.locator('#threads .tree-row').first().waitFor();
      await page.waitForTimeout(300);
    }
    compare('Tree options', await measure(mac), await measure(web));
    for (const page of [mac, web]) { await page.locator('#toggle-tree-options').click(); await page.waitForTimeout(300); }
    compare('Work tree', await measure(mac), await measure(web));
    for (const page of [mac, web]) {
      const row = page.locator('#threads button[aria-current="true"]');
      const id = await row.getAttribute('data-id');
      const visits = await page.evaluate(() => history.length);
      await row.focus();
      await page.keyboard.press('Enter');
      assert.deepEqual(await page.evaluate(() => [thread.id, document.activeElement.id, pane, history.length]),
        [id, 'conversation', 'conversation', visits]);
      await page.keyboard.press('Control+h');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.id), id);
    }
    console.log('PASS Mac and web lay out the same: thread list, tree options and work tree');
  } finally {
    await browser?.close(); await app?.close(); host.kill();
    for (const profile of profiles) fs.rmSync(profile, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
