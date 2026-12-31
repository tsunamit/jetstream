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
      global.updateActions = [];
      const phases = ['current','failed','available','available'];
      const latest = {hash:'123abcd', date:'2026-12-26T23:00:00Z'};
      function respond(event, action) {
        global.updateActions.push(action);
        if (action === 'check') {
          const phase = phases.shift();
          event.sender.send('alpha:status', {phase, latest, steps:[], error:phase === 'failed' ? 'Offline' : ''});
        }
        if (action === 'continue') {
          ipcMain.off('alpha:update', respond);
          event.sender.send('alpha:status', {phase:'busy', steps:['Fetching main…']});
        }
      }
      ipcMain.on('alpha:update', respond);
      BrowserWindow.getAllWindows()[0].webContents.send('alpha:status', {phase:'idle', steps:[]});
    });
    const button = page.locator('#alpha-update');
    await page.click('#workspace-actions summary');
    await button.waitFor({state:'visible', timeout:5000});
    if (process.argv[2]) await page.screenshot({path:process.argv[2]});
    await button.click({timeout:5000});
    const dialog = page.locator('#mac-update');
    await dialog.getByText(/On latest main/).waitFor();
    assert.match(await dialog.innerText(), /Committed .*2026/);
    assert.equal(await page.locator('#update-action').isVisible(), false);
    await page.keyboard.press('q');
    await page.keyboard.press('Meta+Shift+u');
    await dialog.getByText('Offline').waitFor();
    await page.keyboard.press('r');
    await dialog.getByText(/Update available/).waitFor();
    assert.match(await dialog.innerText(), /Committed .*2026/);
    if (process.argv[3]) await dialog.screenshot({path:process.argv[3]});
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(), false);
    await page.keyboard.press('Meta+Shift+u');
    await dialog.getByText(/Continue/).waitFor();
    await page.keyboard.press('c');
    await page.waitForSelector('#mac-update[open] [data-status=current]', {timeout:5000});
    assert.deepEqual(await app.evaluate(() => global.updateActions),
      ['check','check','check','cancel','check','continue']);
    assert.equal(await button.textContent(), 'Update progress');
    assert.match(await page.locator('#mac-update').innerText(), /Fetching main/);
    assert.match(await page.locator('#window-titlebar').innerText(), /Fetching main/);
    assert.equal(await page.evaluate(() => updateBlocker()), '');
    await page.keyboard.press('q');
    await app.evaluate(({BrowserWindow, ipcMain}) => {
      const view = BrowserWindow.getAllWindows()[0].webContents;
      ipcMain.on('alpha:update', (_event, action) => {
        if (action !== 'refresh') view.send('alpha:status', {phase:'busy', steps:[action]});
      });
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
    const first = await page.evaluate(() => {
      drafts.set('blank',' \n');
      draft.value = 'private reply';
      return thread.id;
    });
    await page.evaluate(() => $('mac-update').close());
    await page.locator('#threads button').nth(1).click();
    await page.waitForFunction(id => thread.id !== id, first);
    await page.keyboard.press('Meta+Shift+u');
    const labels = await page.evaluate(() => reviewUpdateDrafts());
    assert.equal(labels.length, 2);
    assert.doesNotMatch(labels.join(' '), /private reply|unsent|blank/);
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.send('alpha:status',
      {phase:'ready', steps:[], count:3, other:1}));
    await page.waitForSelector('#update-force:visible');
    assert.match(await page.locator('#update-other').innerText(), /1 in other accounts/);
    await page.click('#update-drafts button');
    assert.equal(await page.locator('#mac-update').isVisible(), false);
    assert.equal(await page.evaluate(() => thread.id), first);
    assert.equal(await page.evaluate(() => draft.value), 'private reply');
    await page.keyboard.press('Meta+Shift+u');
    await page.keyboard.press('f');
    await page.waitForFunction(() => document.querySelector('#window-titlebar').textContent.includes('force'));
    console.log('PASS Mac update button, progress and draft guard');
  } finally {
    await app.close();
    fs.rmSync(profile, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
