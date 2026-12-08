const {_electron} = require('./test-support.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');

(async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'jetstream-shell-'));
  const out = process.argv[2] || path.join(os.tmpdir(), 'jetstream-shell-evidence');
  await fs.mkdir(out, {recursive:true});
  let app;
  try {
    app = await _electron.launch({args:['.', '--demo', '--disable-gpu', '--user-data-dir=' + profile], env:{...process.env, CAPY_API_KEY:''}});
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && !navigating && thread?.id === 't1');
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setSize(1280,900));
    await page.evaluate(() => { composer.setText('A local unsent reply.\nKeep the reading position.'); composer.normal(); });
    await page.locator('#conversation').focus();
    await active('conversation');
    await metrics();
    await capture('01-production-mock-desktop.png');
    await page.keyboard.press('Control+j');
    await active('composer');
    assert.equal(await page.evaluate(() => composer.mode()), 'normal');
    await page.keyboard.type('i');
    assert.equal(await page.evaluate(() => composer.mode()), 'insert');
    await page.waitForFunction(() => $('reply-buffer-mode').textContent === 'INSERT');
    await capture('02-production-mock-reply.png');
    await page.keyboard.press('Control+k');
    await active('conversation');
    assert.equal(await page.evaluate(() => composer.mode()), 'insert');
    await page.keyboard.press('Control+h');
    await active('navigator');
    await page.keyboard.press('Control+l');
    await active('conversation');
    await page.keyboard.press('Control+j');
    await active('composer');
    const before = await page.evaluate(() => ({text:draft.value, mode:composer.mode(), selection:[draft.selectionStart,draft.selectionEnd]}));
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+Shift+k');
    await page.locator('#picker[open]').waitFor();
    assert.equal(await page.locator('.workspace-active').count(), 0);
    await page.keyboard.press('Escape');
    await active('composer');
    assert.deepEqual(await page.evaluate(() => ({text:draft.value, mode:composer.mode(), selection:[draft.selectionStart,draft.selectionEnd]})), before);
    assert.equal(await page.evaluate(() => WorkspaceShell.setWindow('tree')), false);
    await active('composer');
    await page.locator('#workspace-actions>summary').click();
    await page.locator('#help').click();
    await page.locator('#shortcuts[open]').waitFor();
    assert.equal(await page.locator('.workspace-active').count(), 0);
    await page.keyboard.press('Escape');
    await page.locator('#conversation').focus();
    await page.locator('#chat-actions>summary').click();
    assert.equal(await page.locator('#refresh').isVisible(), true);
    assert.equal(await page.locator('#conversation-model').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#chat-actions').getAttribute('open'), null);
    await page.evaluate(() => WorkspaceShell.announce('Mock validation: nothing sent.', 'warn'));
    assert.equal(await page.locator('#notice').innerText(), 'Mock validation: nothing sent.');
    for (const [width, height, zoom] of [[720,800,1], [720,800,2]]) {
      await app.evaluate(({BrowserWindow}, {width,height,zoom}) => {
        const win = BrowserWindow.getAllWindows()[0]; win.setSize(width,height); win.webContents.setZoomFactor(zoom);
      }, {width,height,zoom});
      await page.evaluate(() => layoutView.apply());
      await page.locator('#draft .cm-content').focus();
      await active('composer');
      await metrics();
      const box = await page.evaluate(() => {
        const b = $('send').getBoundingClientRect();
        return {overflow:document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
          send:b.width > 0 && b.right <= innerWidth && b.bottom <= innerHeight};
      });
      assert.deepEqual(box, {overflow:false,send:true});
      if (zoom === 2) {
        await page.locator('#toggle-sidebar').click();
        await active('navigator');
        assert.ok(await page.locator('#navigator').evaluate(n => n.getBoundingClientRect().left >= 0));
        await page.keyboard.press('Control+l');
        await active('conversation');
        await page.keyboard.press('Control+j');
        await active('composer');
      }
      await capture(`03-production-mock-720-${zoom * 100}.png`);
    }
    assert.deepEqual(errors, []);
    console.log('PASS: production Mock shell, 14px/21px metrics, actual focus/winbars, spatial moves preserve mode, picker cancel preserves draft/selection/mode, reachable action menus, message area, 720px at 100/200% zoom');
    async function active(name) {
      await page.waitForFunction(name => document.body.dataset.workspaceWindow === name, name);
      assert.deepEqual(await page.locator('.workspace-active').evaluateAll(nodes => nodes.map(n => n.id)), [name]);
    }
    async function metrics() {
      const values = await page.locator('body, h1, h2, button, input, select, .markdown, .markdown p, .markdown code, .cm-editor, .cm-scroller, .cm-content, .workspace-winbar, #statusline, #workspace-message').evaluateAll(nodes => nodes.map(n => ({
        node:n.id || n.className || n.tagName, size:getComputedStyle(n).fontSize, line:getComputedStyle(n).lineHeight,
        font:getComputedStyle(n).fontFamily
      })));
      for (const v of values) {
        assert.equal(v.size, '14px', v.node);
        assert.equal(v.line, '21px', v.node);
        assert.match(v.font, /monospace/, v.node);
      }
    }
    async function capture(name) {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const png = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().toString('base64'));
      await fs.writeFile(path.join(out,name), Buffer.from(png,'base64'));
    }
  } finally {
    await app?.close();
    await fs.rm(profile, {recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
