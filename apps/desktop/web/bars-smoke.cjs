'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const fixture = require('./chat-fixture.cjs');

const shots = process.argv[2];
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 5600 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-bars-'));

(async () => {
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'', JETSTREAM_WEB_TOKEN:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    for (const width of [1280, 820]) {
      const page = await browser.newPage({viewport:{width, height:900}}), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await fixture.install(page);
      await page.goto(base);
      await page.waitForFunction(() => keyReady && !messageBusy && $('entries').children.length > 5);
      const box = selector => page.locator(selector).first().evaluate(node => { const rect = node.getBoundingClientRect(); return {top:rect.top, bottom:rect.bottom, height:rect.height}; });
      const heights = async (view, expected, ...selectors) => {
        await page.waitForTimeout(150);
        for (const selector of selectors) {
          await page.locator(selector).first().waitFor();
          assert.equal((await box(selector)).height, expected, view + ' ' + selector + ' at ' + width);
        }
        if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, width + '-' + view + '.png')}); }
      };

      await heights('main', 28, '#tree-winbar', '#conversation-winbar', '#statusline', '#workspace-message', '.code-toolbar');
      assert.equal((await box('#tree-winbar')).bottom, (await box('#conversation-winbar')).bottom, 'the top bars end on one line');
      await page.locator('#toggle-tree-options').click(); await page.locator('#work-tree-button').click();
      await page.locator('#threads .tree-row').first().waitFor(); await page.locator('#toggle-tree-options').click();
      await heights('tree', 24, '#threads .tree-section', '#threads .tree-row');
      await page.evaluate(() => { workActivity.openSplit(); });
      await heights('attention', 28, ...(width > 900 ? ['#attention-list > header'] : []), '.attention-health', '#attention-list > footer');
      await page.evaluate(() => workActivity.attention.close(true));
      await page.evaluate(() => { workActivity.open(); });
      await heights('activity', 28, '#work-activity > header', '.activity-column h3', '#work-activity > footer');
      await page.evaluate(() => $('work-activity').close());
      await page.evaluate(() => { usageView.open(); });
      await heights('usage', 28, '#usage > header', '#usage > footer');
      await page.evaluate(() => localFind.open());
      if (width > 900) await heights('find', 28, '.local-find-bar');
      await page.evaluate(() => { localFind.close(false); $('usage').close(); });
      await page.evaluate(() => { changelogView.open(); });
      await heights('changelog', 28, '#changelog > header', '#changelog > footer');
      await page.evaluate(() => $('changelog').close());
      for (const id of ['app-settings', 'keymaps-settings']) {
        await page.evaluate(id => $(id).showModal(), id); await heights(id, 28, '#' + id + ' > header'); await page.evaluate(id => $(id).close(), id);
      }
      await page.evaluate(() => { newThread.open('thread'); });
      await heights('create', 28, '#create-buffer > header', '.create-actions');
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS bars: one height for title, section and status bars, one height for Tree headings and rows');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exit(1); });
