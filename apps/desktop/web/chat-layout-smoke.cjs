'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const fixture = require('./chat-fixture.cjs');

const shots = process.argv[2];
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 5200 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-chat-layout-'));

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'', JETSTREAM_WEB_TOKEN:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1280, height:900}}), errors = [], items = [...fixture.base, ...fixture.long];
    page.on('pageerror', error => errors.push(error.message));
    await fixture.install(page, items);
    const load = async () => { await page.goto(base); await page.waitForFunction(count => keyReady && !messageBusy && $('entries').children.length === count, items.length); };
    const layout = () => page.evaluate(() => document.documentElement.dataset.chatLayout);
    const place = text => page.evaluate(text => { $('conversation').focus(); chatPosition = chatText().text.indexOf(text); paintChat(); ConversationBuffer.pause(); }, text);
    const cursor = () => page.evaluate(() => {
      const projection = chatText(), rect = chatRanges(projection, chatPosition, chatPosition + 1)[0].getBoundingClientRect(), view = transcript.getBoundingClientRect();
      return {text:projection.text.slice(chatPosition, chatPosition + 12), top:rect.top, visible:rect.top >= view.top - 1 && rect.bottom <= view.bottom + 1};
    });
    await load();
    assert.equal(await layout(), 'compact', 'the current look stays the default');
    for (const width of [1280, 420]) {
      await page.setViewportSize({width, height:900}); await page.waitForTimeout(150);
      const gaps = await page.evaluate(() => {
        const text = id => { const range = document.createRange(); range.selectNodeContents(document.querySelector('#entries [data-message-id="' + id + '"]').querySelector('.markdown, .tool-run, .conversation-fold')); return range.getBoundingClientRect(); };
        const gap = (above, below) => text(below).top - text(above).bottom;
        return {turn:gap('done-1', 'ask-2'), reply:gap('ask-1', 'plan-1'), step:gap('plan-1', 'tool-1'), answer:gap('tool-6', 'done-1'), overflow:transcript.scrollWidth - transcript.clientWidth};
      });
      assert.ok(gaps.turn > gaps.reply && gaps.reply > gaps.step && gaps.step >= 10 && gaps.answer > gaps.step && gaps.overflow <= 0, 'compact at ' + width + ' spaces its sections: ' + JSON.stringify(gaps));
    }
    await page.setViewportSize({width:1280, height:900}); await page.waitForTimeout(150);
    await place('Follow-up 6');
    for (const name of ['bubbles', 'cards', 'page']) {
      const before = await cursor();
      for (const key of ['Space', 'v', 'l']) await page.keyboard.press(key);
      assert.equal(await layout(), name);
      const after = await cursor();
      assert.equal(after.text, before.text, name + ' keeps the cursor'); assert.ok(after.visible && Math.abs(after.top - before.top) <= 1.5, name + ' does not move the line you are on');
      for (const width of [1280, 420]) {
        await page.setViewportSize({width, height:900}); await page.waitForTimeout(150);
        const look = await page.evaluate(() => {
          const find = id => document.querySelector('#entries [data-message-id="' + id + '"]');
          const box = id => { const node = find(id), style = getComputedStyle(node), rect = node.getBoundingClientRect(); return {left:rect.left, right:rect.right, top:rect.top, bottom:rect.bottom, rail:style.borderLeftWidth, look:style.backgroundColor + getComputedStyle(node.querySelector('.markdown')).color}; };
          return {mine:box('ask-1'), note:box('plan-1'), tool:box('tool-1'), answer:box('done-1'), last:box('tool-6'), next:box('ask-2'), overflow:transcript.scrollWidth - transcript.clientWidth, outside:[...document.querySelectorAll('#entries > article:not([hidden])')].filter(node => node.getBoundingClientRect().right > transcript.getBoundingClientRect().right + 1).length};
        });
        const at = name + ' at ' + width;
        assert.equal(new Set([look.mine.look, look.note.look, look.answer.look]).size, 3, at + ' gives the three kinds different colors');
        assert.equal(look.note.rail, '2px', at); assert.equal(look.tool.rail, '2px', at); assert.equal(look.note.left, look.tool.left, at + ' lines up notes and tools');
        assert.ok(look.note.top - look.mine.bottom >= 14 && look.answer.top - look.last.bottom >= 14 && look.next.top - look.answer.bottom >= 28, at + ' puts space between the kinds');
        assert.ok(look.overflow <= 0 && !look.outside, at + ' fits');
      }
      await page.setViewportSize({width:1280, height:900}); await page.waitForTimeout(150);
      await place('Follow-up 6');
      for (const [key, count] of [['j', 12], ['k', 12], ['Control+d', 4], ['Control+u', 4]]) for (let i = 0; i < count; i++) { await page.keyboard.press(key); assert.ok((await cursor()).visible, name + ': ' + key + ' keeps the cursor on screen'); }
      await place('Follow-up 6');
      if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); }
    }
    await page.evaluate(() => ConversationBuffer.follow());
    for (const name of ['compact', 'bubbles', 'cards', 'page']) {
      for (const key of ['Space', 'v', 'l']) await page.keyboard.press(key);
      assert.equal(await layout(), name);
      assert.ok(await page.evaluate(() => transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight <= 2 && ConversationBuffer.canFollow()), name + ' keeps following the latest output');
    }
    await load(); assert.equal(await layout(), 'page', 'the choice survives a reload');
    await page.evaluate(() => $('conversation').focus()); for (const key of ['Space', 'v', 's']) await page.keyboard.press(key);
    assert.ok(await page.locator('#chat-layout-options input[value=page]').isChecked());
    await page.locator('#chat-layout-options label', {hasText:'Cards'}).click(); assert.equal(await layout(), 'cards');
    if (shots) await page.screenshot({path:path.join(shots, 'settings.png')});
    await page.keyboard.press('Escape'); await load(); assert.equal(await layout(), 'cards');
    assert.deepEqual(errors, []);
    console.log('PASS chat layouts: default, switching, three distinct kinds, spacing, narrow fit, motions, settings and reload');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exit(1); });
