'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const playwright = require('playwright-core');
const fixture = require('./chat-fixture.cjs');

const shots = process.argv[2], engine = process.env.WEB_ENGINE || 'chromium';
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 4800 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-chat-'));

const read = page => page.evaluate(() => {
  const {text, pieces} = chatText(), start = text.lastIndexOf('\n', chatPosition - 1) + 1, end = text.indexOf('\n', chatPosition);
  const piece = pieces.find(p => p.start <= chatPosition && p.end > chatPosition);
  const rect = piece.object ? piece.node.getBoundingClientRect() : chatRanges({pieces, text}, chatPosition, chatPosition + 1)[0].getBoundingClientRect();
  const view = transcript.getBoundingClientRect();
  return {line:text.slice(start, end < 0 ? undefined : end), top:rect.top, scroll:transcript.scrollTop, visible:rect.height > 0 && rect.top >= view.top - 1 && rect.bottom <= view.bottom + 1, focus:document.activeElement.id};
});
const place = (page, text) => page.evaluate(text => {
  const index = chatText().text.indexOf(text);
  if (index < 0) throw Error('Not in the visible transcript: ' + text);
  $('conversation').focus(); chatPosition = index; paintChat(); ConversationBuffer.pause();
}, text);
const near = (a, b, message) => assert.ok(Math.abs(a - b) <= 1.5, message + ': ' + a + ' vs ' + b);

(async () => {
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'', JETSTREAM_WEB_TOKEN:''}});
  const browser = await playwright[engine].launch(engine === 'chromium' ? {executablePath, args:['--no-sandbox']} : {});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const open = async (items, viewport = {width:1180, height:820}) => {
      const page = await browser.newPage({viewport, deviceScaleFactor:shots ? 2 : 1});
      page.failures = []; page.on('pageerror', error => page.failures.push(error.message));
      page.fixture = await fixture.install(page, items);
      await page.goto(base);
      await page.waitForFunction(count => keyReady && !messageBusy && $('entries').children.length === count, items.length);
      return page;
    };
    const page = await open([...fixture.base, ...fixture.long]);

    let text = await page.evaluate(() => chatText().text);
    assert.match(text, /5 tools · bash ×3, read ×2/, 'a run of tools is one line');
    assert.match(text, /bash · pnpm playwright test offline-retry/, 'a single tool is its own line');
    assert.doesNotMatch(text, /31 passed \(31\)|retry-banner\.ts\n/, 'collapsed output is not in the buffer');

    assert.equal(await page.locator('#entries button.tool-run, #entries button .tool-run').count(), 0, 'Safari does not paint the cursor highlight inside a button');

    await place(page, 'I’ll trace');
    await page.keyboard.press('j');
    assert.match((await read(page)).line, /^5 tools/, 'j lands on the collapsed run');
    await page.keyboard.press('j');
    assert.match((await read(page)).line, /^Found it/, 'j crosses a collapsed run in one step');
    await page.keyboard.press('k');
    let before = await read(page);
    assert.match(before.line, /^5 tools/);

    for (const [openKeys, closeKeys] of [[['z','a'], ['z','a']], [['z','o'], ['z','c']], [['Enter'], ['Enter']]]) {
      for (const key of openKeys) await page.keyboard.press(key);
      let after = await read(page);
      assert.equal(await page.locator('[data-message-id="tool-1"] .tool-run').getAttribute('aria-expanded'), 'true');
      assert.equal(after.line, before.line, 'cursor stays on the run'); near(after.top, before.top, 'expanding does not move the line');
      for (const key of closeKeys) await page.keyboard.press(key);
      after = await read(page);
      assert.equal(after.line, before.line); near(after.top, before.top, 'collapsing does not move the line'); near(after.scroll, before.scroll, 'scroll is unchanged');
    }

    await page.keyboard.press('z'); await page.keyboard.press('o');
    await page.keyboard.press('j'); await page.keyboard.press('j'); await page.keyboard.press('j');
    assert.match((await read(page)).line, /^read · src\/threads\/retry-banner\.ts/, 'expanded runs are walked a tool at a time');
    await page.keyboard.press('z'); await page.keyboard.press('c');
    let now = await read(page);
    assert.match(now.line, /^5 tools/, 'closing from inside lands on the run'); assert.ok(now.visible);

    await place(page, '3 tools'); await page.keyboard.press('z'); await page.keyboard.press('o');
    await place(page, 'bash · pnpm vitest run src/threads ·'); await page.keyboard.press('Enter');
    assert.match(await page.evaluate(() => chatText().text), /31 passed \(31\)/, 'one tool expands to its full output');
    await place(page, '31 passed (31)'); await page.keyboard.press('z'); await page.keyboard.press('a');
    now = await read(page);
    assert.match(now.line, /^bash · pnpm vitest run src\/threads · \+\d+ lines/, 'collapsing from the body lands on its header'); assert.ok(now.visible);
    await page.keyboard.press('z'); await page.keyboard.press('M');
    assert.match((await read(page)).line, /^3 tools/, 'zM keeps the cursor on a visible line');

    await place(page, 'Follow-up 6'); before = await read(page);
    await page.keyboard.press('z'); await page.keyboard.press('R');
    now = await read(page);
    assert.match(now.line, /^Follow-up 6/, 'zR keeps the cursor'); near(now.top, before.top, 'zR above the cursor does not move it');
    await page.keyboard.press('z'); await page.keyboard.press('M');
    now = await read(page); near(now.top, before.top, 'zM above the cursor does not move it');

    for (const [key, count] of [['Control+d', 8], ['Control+u', 8], ['Control+f', 4], ['Control+b', 4], ['}', 10], ['{', 10], ['j', 60], ['k', 60]]) {
      let last = await read(page);
      for (let i = 0; i < count; i++) {
        await page.keyboard.press(key);
        const next = await read(page);
        assert.ok(next.visible, key + ' keeps the cursor on screen');
        assert.ok(!/^Follow-up 6/.test(last.line) || next.line !== last.line || i > 0, key + ' moves');
        last = next;
      }
    }

    await place(page, 'Follow-up 3'); await page.keyboard.press('j');
    before = await read(page); assert.match(before.line, /^6 tools/);
    page.fixture.items.splice(0, 0, {id:'older', source:'user', text:'Older history arrived above.', createdAt:'2026-12-08T02:00:00Z'}, fixture.tool('bash', 'echo older', 0));
    page.fixture.items.push(fixture.tool('bash', 'echo newer', 59));
    await page.evaluate(async items => { const restore = ConversationBuffer.captureUpdate(); $('entries').replaceChildren(...await messageNodes(items, thread.id)); restore({older:true}); }, page.fixture.items);
    now = await read(page);
    assert.equal(now.line, before.line, 'cursor survives a refresh'); near(now.top, before.top, 'refresh does not move the reader');

    const run = page.locator('.tool-run').filter({hasText:'5 tools'}).first();
    await run.scrollIntoViewIfNeeded(); await run.click();
    now = await read(page);
    assert.equal(now.focus, 'conversation', 'clicking a run returns keys to the conversation'); assert.match(now.line, /^5 tools/);
    await page.keyboard.press('j');
    assert.match((await read(page)).line, /^bash · rg -n 'retryBanner/, 'j works straight after a click');
    assert.deepEqual(page.failures, []);
    await page.close();

    if (shots) {
      fs.mkdirSync(shots, {recursive:true});
      const capture = async (name, viewport, prepare) => {
        const view = await open(fixture.base, viewport);
        await view.evaluate(() => { $('conversation').focus(); chatPosition = 0; paintChat(); ConversationBuffer.pause(); transcript.scrollTop = 0; keyboardMode(); });
        if (prepare) await prepare(view);
        await view.waitForTimeout(400); await view.screenshot({path:path.join(shots, name + '.png')}); await view.close();
      };
      const expand = async view => { await place(view, '5 tools'); await view.keyboard.press('z'); await view.keyboard.press('o'); await view.evaluate(() => { transcript.scrollTop = 0; }); };
      await capture('desktop-collapsed', {width:1440, height:900});
      await capture('desktop-expanded', {width:1440, height:900}, expand);
      await capture('ipad-landscape', {width:1180, height:820});
      await capture('ipad-portrait', {width:820, height:1180});
    }
    console.log('PASS chat reading · ' + engine);
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exit(1); });
