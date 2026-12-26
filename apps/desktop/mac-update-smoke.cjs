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
      ipcMain.once('alpha:update', event => event.sender.send('alpha:status', 'Fetching main…'));
      BrowserWindow.getAllWindows()[0].webContents.send('alpha:status', '');
    });
    const button = page.locator('#alpha-update');
    await page.click('#workspace-actions summary');
    await button.waitFor({state:'visible', timeout:5000});
    if (process.argv[2]) await page.screenshot({path:process.argv[2]});
    await button.click({timeout:5000});
    await page.waitForFunction(() => document.querySelector('#alpha-update').disabled, null, {timeout:5000});
    assert.equal(await button.textContent(), 'Fetching main…');
    assert.match(await page.locator('#window-titlebar').innerText(), /Fetching main/);
    assert.match(await page.evaluate(() => {drafts.set('test', 'unsent'); return updateBlocker();}), /drafts/);
    console.log('PASS Mac update button, progress and draft guard');
  } finally {
    await app.close();
    fs.rmSync(profile, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
