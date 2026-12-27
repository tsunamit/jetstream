'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const fixture = require('./chat-fixture.cjs');

const shots = process.argv[2];
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 5200 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-reader-width-'));

(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'', JETSTREAM_WEB_TOKEN:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1800, height:900}}), errors = [], items = [...fixture.base, ...fixture.long,
      {id:'wide-ask', source:'user', text:'A long question that has to wrap. '.repeat(20), createdAt:'2026-12-08T05:00:00Z'},
      {id:'wide-answer', source:'assistant', callId:'wide-answer', text:'A long answer that has to wrap. '.repeat(20), createdAt:'2026-12-08T05:01:00Z'}];
    page.on('pageerror', error => errors.push(error.message));
    await fixture.install(page, items);
    const load = async () => { await page.goto(base); await page.waitForFunction(count => keyReady && layoutView.ready && !messageBusy && $('entries').children.length === count, items.length); };
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const press = async keys => { for (const key of keys) await page.keyboard.press(key); await settle(); };
    const toggle = () => press(['Space', 'v', 'w']);
    const measure = () => page.evaluate(() => {
      const inner = node => { const rect = node.getBoundingClientRect(), style = getComputedStyle(node); return {left:rect.left + parseFloat(style.paddingLeft), right:rect.right - parseFloat(style.paddingRight)}; };
      const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;width:100ch'; $('entries').append(probe);
      const ch = probe.getBoundingClientRect().width / 100; probe.remove();
      const pane = $('conversation').getBoundingClientRect(), head = inner(document.querySelector('.thread-head')), reply = inner($('composer'));
      const content = [...document.querySelectorAll('#entries > article:not([hidden]) > .markdown')].map(node => node.getBoundingClientRect());
      const box = selector => { const {left, right} = document.querySelector(selector).getBoundingClientRect(); return {left, right}; };
      return {ch, mine:box('[data-message-id=wide-ask]'), text:box('[data-message-id=wide-answer] .markdown'), paragraph:box('[data-message-id=wide-answer] .markdown p'), pane:{left:pane.left, right:pane.right}, head, reply, left:Math.min(...content.map(rect => rect.left)), right:Math.max(...content.map(rect => rect.right)), overflow:transcript.scrollWidth - transcript.clientWidth};
    });
    const cursor = () => page.evaluate(() => {
      const projection = chatText(), rect = chatRanges(projection, chatPosition, chatPosition + 1)[0].getBoundingClientRect();
      return {text:projection.text.slice(chatPosition, chatPosition + 12), top:rect.top};
    });
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const limited = (look, columns, at) => {
      const width = columns * look.ch;
      for (const part of ['head', 'reply']) {
        assert.ok(Math.abs(look[part].right - look[part].left - width) < 2, at + ': ' + part + ' is ' + columns + ' characters wide');
        assert.ok(Math.abs(look[part].left - look.pane.left - (look.pane.right - look[part].right)) < 2, at + ': ' + part + ' is centered');
      }
      const indent = at.includes('bubbles') ? width * .15 : 0;
      assert.ok(Math.abs(look.mine.right - look.reply.right) < 2, at + ': your message ends at the right edge of the column');
      assert.ok(Math.abs(look.mine.left - look.reply.left - indent) < 2, at + ': your message starts ' + (indent ? 'in from' : 'at') + ' the left edge of the column');
      assert.deepEqual(look.paragraph, look.text, at + ': reply text uses the full column');
      assert.ok(look.left >= look.reply.left - 1 && look.right <= look.reply.right + 1, at + ': messages stay inside the column');
      assert.ok(look.overflow <= 0, at + ' fits');
    };
    await load();
    limited(await measure(), 100, 'the default, bubbles');
    await page.evaluate(() => document.querySelector('#chat-layout-options input[value="compact"]').click()); await page.waitForFunction(() => !preferences.saving); await load();
    await page.evaluate(() => $('conversation').focus()); await toggle(); await load();
    const full = await measure();
    assert.ok(full.reply.right - full.reply.left > 120 * full.ch, 'turning it off survives a reload');
    await shot('full');
    await page.evaluate(() => { $('conversation').focus(); chatPosition = chatText().text.indexOf('Follow-up 6'); paintChat(); ConversationBuffer.pause(); });
    const before = await cursor();
    await toggle(); limited(await measure(), 100, 'compact');
    const after = await cursor();
    assert.equal(after.text, before.text); assert.ok(Math.abs(after.top - before.top) <= 1.5, 'toggling does not move the line you are on');
    await shot('compact');
    for (const name of ['bubbles', 'cards', 'page', 'compact']) { await press(['Space', 'v', 'l']); limited(await measure(), 100, name); await page.evaluate(() => ConversationBuffer.follow()); await settle(); await shot(name); }
    await page.evaluate(() => ConversationBuffer.follow());
    for (let i = 0; i < 2; i++) { await toggle(); assert.ok(await page.evaluate(() => transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight <= 2 && ConversationBuffer.canFollow()), 'toggling keeps following the latest output'); }

    await press(['Space', 'v', 's']);
    assert.ok(await page.locator('#limit-reader').isChecked());
    await page.locator('#reader-width').focus(); await page.keyboard.press('Home'); await settle();
    assert.equal(await page.locator('#reader-width-level').textContent(), '60');
    await page.locator('#reader-width').scrollIntoViewIfNeeded(); await shot('settings');
    await page.keyboard.press('Escape'); limited(await measure(), 60, 'narrowest');
    await load(); limited(await measure(), 60, 'after a reload');
    await press(['Space', 'v', 'l']); limited(await measure(), 60, 'narrowest bubbles'); await shot('bubbles-60');
    for (let i = 0; i < 3; i++) await press(['Space', 'v', 'l']);
    await page.setViewportSize({width:420, height:900}); await settle();
    const narrow = await measure();
    await page.evaluate(() => toggleReaderWidth()); await settle();
    assert.deepEqual(await measure(), narrow, 'Compact in a narrow window looks the same either way');
    await page.setViewportSize({width:1800, height:900}); await settle();
    assert.deepEqual((await measure()).reply, full.reply, 'turning it off restores the full width');
    await page.evaluate(() => { localStorage.setItem('jetstream.limitReaderWidth', 'true'); localStorage.setItem('jetstream.readerWidth', '9000'); });
    await load(); assert.deepEqual((await measure()).reply, full.reply, 'the settings file wins over stale browser storage');
    await page.evaluate(() => toggleReaderWidth()); await settle(); limited(await measure(), 60, 'the width saved in the settings file');
    assert.deepEqual(errors, []);
    console.log('PASS reader width: default, toggle, alignment in every chat layout, reading place, following, settings, reload, narrow windows and stale browser storage');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exit(1); });
