'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright-core');

const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2], port = 4396, base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-task-board-'));
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--demo', '--port=' + port, '--data=' + data], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1280, height:800}}), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const load = async () => { await page.goto(base); await page.waitForFunction(() => keyReady && thread && !navigating && !messageBusy); await page.evaluate(() => $('conversation').focus()); };
    const open = async () => { await page.keyboard.type(' k'); await page.waitForFunction(() => workActivity.dialog.open && workActivity.tasks && !workActivity.loading); };
    const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
    const at = () => page.evaluate(() => ({id:workActivity.selected()?.id, column:workActivity.tasks.columns[workActivity.column].name, row:workActivity.rows[workActivity.column]}));
    const names = () => page.locator('.activity-column h3').allTextContents();
    const saved = () => page.waitForFunction(() => !workActivity.saving && !workActivity.unsaved);
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };

    await load(); await open();
    assert.deepEqual(await names(), ['Inbox', 'Next', 'Doing', 'Review', 'Done']);
    const current = await page.evaluate(() => thread.id);
    assert.equal((await at()).id, current, 'The board opens on the current thread');
    await press('g', 'g'); assert.equal((await at()).row, 0);
    await press('G'); assert.equal((await at()).row, await page.locator('.activity-column').first().locator('.activity-card').count() - 1);
    await press('g', 'g');
    const first = (await at()).id;
    await press('L', 'L'); assert.deepEqual(await at(), {id:first, column:'Doing', row:0});
    await press('h', 'h', 'L'); const next = await at(); assert.equal(next.column, 'Next');
    await press('Shift+ArrowRight'); assert.equal((await at()).column, 'Doing');
    assert.equal((await at()).row, 0); await press('J'); assert.deepEqual(await at(), {id:next.id, column:'Doing', row:1});
    await press('K'); assert.equal((await at()).row, 0);
    await press('u'); assert.deepEqual(await at(), {id:next.id, column:'Doing', row:1});
    await press('0', 'j', 'L', 'l', 'l', 'l'); assert.equal((await at()).column, 'Done');
    await press('H'); assert.equal((await at()).id, undefined);
    const heights = await page.locator('.activity-card').evaluateAll(cards => cards.map(card => card.getBoundingClientRect().height));
    assert.ok(Math.max(...heights) <= 24, 'Threads are single lines: ' + heights);
    await press('h', 'h'); await saved(); await shot('task-board');

    await press('a'); await page.locator('#tree-menu-query').fill('Blocked'); await press('Enter');
    assert.deepEqual(await names(), ['Inbox', 'Next', 'Doing', 'Blocked', 'Review', 'Done']);
    assert.equal((await at()).column, 'Blocked');
    await press('r'); await page.locator('#tree-menu-query').fill('review'); await press('Enter');
    assert.match(await page.locator('#activity-health').innerText(), /already/);
    await press('r'); await page.locator('#tree-menu-query').fill('Waiting'); await press('Enter');
    assert.equal((await at()).column, 'Waiting');
    await press('h', 'D'); assert.deepEqual(await names(), ['Inbox', 'Next', 'Waiting', 'Review', 'Done']);
    assert.ok(await page.evaluate(id => workActivity.groups[0].some(item => item.id === id), first));
    await press('u'); assert.equal((await at()).column, 'Doing');
    assert.equal(await page.locator('.activity-column').nth(2).locator('.activity-card').count(), 2);

    await page.keyboard.press('/'); await page.locator('.local-find-bar input').fill('a'); await press('Enter', 'n', 'Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'activity-board');
    await press('q'); assert.equal(await page.evaluate(() => workActivity.dialog.open), false);
    await saved(); await load(); await open();
    assert.deepEqual(await names(), ['Inbox', 'Next', 'Doing', 'Waiting', 'Review', 'Done'], 'Columns survive a reload');
    assert.equal(await page.locator('.activity-column').nth(2).locator('.activity-card').count(), 2, 'Labels survive a reload');

    await page.setViewportSize({width:800, height:700});
    const inView = () => page.evaluate(() => { const box = $('activity-board').getBoundingClientRect(), column = document.querySelector('.activity-column.active').getBoundingClientRect(); return column.left >= box.left - 1 && column.right <= box.right + 1; });
    await press('$'); assert.equal((await at()).column, 'Done');
    assert.equal(await inView(), true, 'Selecting an empty column scrolls it into view'); await shot('task-board-scrolled');
    const left = await page.evaluate(() => $('activity-board').scrollLeft); assert.ok(left > 0);
    await page.evaluate(() => workActivity.render());
    assert.equal(await page.evaluate(() => $('activity-board').scrollLeft), left, 'A background update keeps the horizontal position');
    await press('0'); assert.equal(await inView(), true);
    await page.setViewportSize({width:1280, height:800});

    await page.getByRole('button', {name:'List', exact:true}).click(); await shot('task-board-list');
    await press('g', 'g', 'L'); assert.equal((await at()).column, 'Next');
    await press('u'); await page.getByRole('button', {name:'Columns', exact:true}).click();
    await page.setViewportSize({width:390, height:760}); await shot('task-board-narrow');
    assert.equal(await page.evaluate(() => $('work-activity').scrollWidth <= $('work-activity').clientWidth), true);
    await page.setViewportSize({width:1280, height:800}); await saved();

    await page.route('**/desk/saveTaskBoard', route => route.abort());
    await press('L'); await page.waitForFunction(() => /not saved/.test($('activity-health').textContent));
    const unsaved = await at();
    await page.unroute('**/desk/saveTaskBoard');
    await page.evaluate(() => workActivity.refresh()); await saved();
    assert.deepEqual(await at(), unsaved, 'A failed save is kept and retried');

    await press('Enter'); await page.waitForFunction(id => !workActivity.dialog.open && thread.id === id && !navigating, unsaved.id);
    const file = path.join(data, fs.readdirSync(data).find(name => name.startsWith('board-')));
    fs.writeFileSync(file, '{broken');
    await open(); assert.match(await page.locator('#activity-health').innerText(), /locked/);
    await press('L', 'a'); assert.equal(await page.locator('#tree-menu[open]').count(), 0);
    assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
    assert.deepEqual(errors, []);
    console.log('PASS task board: labels, order, columns, undo, find, list, narrow layout, save retry, reload and a locked file');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
