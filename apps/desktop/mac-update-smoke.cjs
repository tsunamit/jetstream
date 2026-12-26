const {_electron} = require('./test-support.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-update-'));
  const app = await _electron.launch({args:['.', '--demo', '--user-data-dir=' + profile]});
  try {
    const page = await app.firstWindow();
    await page.waitForFunction(() => document.querySelectorAll('#threads button').length >= 4);
    assert.equal(await page.evaluate(() => updateBlocker()), '');
    await app.evaluate(({BrowserWindow, ipcMain}) => {
      ipcMain.once('alpha:update', (event, action) => {
        if (action === 'build') event.sender.send('alpha:status', {phase:'busy', steps:['Fetching main…']});
      });
      BrowserWindow.getAllWindows()[0].webContents.send('alpha:status', {phase:'idle', steps:[]});
    });
    const button = page.locator('#alpha-update');
    await page.click('#workspace-actions summary');
    await button.waitFor({state:'visible', timeout:5000});
    if (process.argv[2]) await page.screenshot({path:process.argv[2]});
    await button.click({timeout:5000});
    await page.waitForSelector('#mac-update[open] [data-status=current]', {timeout:5000});
    assert.equal(await button.textContent(), 'Update progress');
    assert.match(await page.locator('#mac-update').innerText(), /Fetching main/);
    assert.match(await page.locator('#window-titlebar').innerText(), /Fetching main/);
    assert.equal(await page.evaluate(() => updateBlocker()), '');
    await page.keyboard.press('q');
    await app.evaluate(({BrowserWindow, ipcMain}) => {
      const view = BrowserWindow.getAllWindows()[0].webContents;
      ipcMain.once('alpha:update', (_event, action) => view.send('alpha:status', {phase:'busy', steps:[action]}));
      view.send('alpha:status', {phase:'ready', steps:['Fetching main…','Installing dependencies…','Building 123abcd…','Checking build…']});
    });
    await page.waitForFunction(() => document.querySelector('#alpha-update').textContent === 'Restart available');
    assert.equal(await page.locator('#mac-update').isVisible(), false);
    await page.keyboard.press('Meta+Shift+u');
    await page.waitForSelector('#update-action:visible');
    assert.equal(await page.locator('#mac-update [data-status=done]').count(), 4);
    await page.keyboard.press('Escape');
    await page.click('#workspace-actions summary');
    await button.click();
    await page.keyboard.press('r');
    await page.waitForFunction(() => document.querySelector('#window-titlebar').textContent.includes('restart'));
    assert.match(await page.evaluate(() => {drafts.set('test', 'unsent'); return updateBlocker();}), /drafts/);
    console.log('PASS Mac update button, progress and draft guard');
  } finally {
    await app.close();
    fs.rmSync(profile, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
