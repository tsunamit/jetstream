'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright-core');
const {createDesk} = require('../desk-operations.cjs');
const {branchProvider, forgeHost, notesHost} = require('../pull-fixtures.cjs');
const {memoryProvider} = require('../provider-memory.cjs');

const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2], port = 4398, base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-pulls-'));
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--demo', '--port=' + port, '--data=' + data], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const context = await browser.newContext({viewport:{width:1440, height:900}, permissions:['clipboard-read', 'clipboard-write']});
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(base);
    await page.waitForFunction(() => keyReady && document.querySelector('#threads button[data-id]') && thread && !messageBusy);
    const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const at = () => page.evaluate(() => { const diff = pullView.opened, place = pullView.place(), row = document.querySelector('#pulls-board [aria-selected=true]');
      const box = row?.getBoundingClientRect(), board = pullView.board.getBoundingClientRect();
      return {...place, path:diff.files[place.f].path, view:pullView.view, pane:pullView.pane, focus:document.activeElement.id, newer:diff.newer, cursor:diff.cursor, rows:diff.rows.length, visible:Boolean(box && box.top >= board.top - 1 && box.bottom <= board.bottom + 1)}; });
    const goTo = name => page.evaluate(name => { pullView.pane = 'files'; pullView.file(pullView.opened.files.findIndex(file => file.path.endsWith(name)), true); }, name);

    await page.evaluate(() => $('conversation').focus());
    await press('Space', 'v', 'p'); await page.locator('.pulls-row').first().waitFor();
    assert.equal(await page.locator('.pulls-row').count(), 2);
    await shot('list-thread');
    await press('j'); assert.equal(await page.evaluate(() => pullView.index), 1);
    await press('g', 'g'); assert.equal(await page.evaluate(() => pullView.index), 0);
    await press('/'); await page.keyboard.type('notif'); await press('Enter');
    assert.deepEqual(await page.evaluate(() => [pullView.index, document.activeElement.id]), [1, 'pulls-list']);
    await press('q'); assert.equal(await page.locator('#pulls').isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'conversation');

    await page.evaluate(() => { pullView.known.threads.find(item => item.id === 't1').parentId = 'c1'; });
    await press('Space', 'v', 'p'); await page.locator('.pulls-row').first().waitFor();
    await press('c'); await page.waitForFunction(() => pullView.scope.id === 'c1' && pullView.items.length === 1);
    await press('c'); await page.waitForFunction(() => pullView.scope.id === 't1' && pullView.items.length === 2);
    await press('a'); await page.waitForFunction(() => pullView.all && pullView.items.length === 6); assert.match(await page.locator('#pulls').innerText(), /All open pull requests · sample\/jetstream[\s\S]*No linked thread/); await shot('list-all');
    await press('a'); await page.waitForFunction(() => !pullView.all && pullView.items.length === 2);

    await press('Enter'); await page.waitForFunction(() => pullView.mode === 'diff');
    let now = await at(); assert.deepEqual([now.view, now.pane, now.focus, now.f], ['panes', 'files', 'pulls-files', 0]);
    await press('j', 'j'); assert.equal((await at()).f, 2);
    await press('Control+l'); assert.equal((await at()).focus, 'pulls-board');
    await press('Control+h'); assert.equal((await at()).focus, 'pulls-files');
    await press('Enter'); now = await at(); assert.equal(now.focus, 'pulls-board');
    await press('5', 'j'); assert.equal((await at()).cursor, now.cursor + 5);
    await press(']', 'f'); assert.equal((await at()).f, 3); await press('[', 'f'); assert.equal((await at()).f, 2);

    await goTo('appearance.js'); await press('g', 'g', ']', 'c'); const first = await at(); assert.notEqual(first.l, null);
    await press(']', 'c', 'j', 'j'); const place = await at();
    for (const view of ['scroll', 'split', 'panes']) {
      await press('v'); now = await at();
      assert.deepEqual([now.view, now.f, now.h, now.l, now.visible], [view, place.f, place.h, place.l, true], view + ' keeps the line');
    }
    await shot('a-two-panes');
    await press('z', 'c'); now = await at(); assert.equal(now.l, null); assert.ok(now.rows < place.rows);
    await press('z', 'a'); assert.equal((await at()).rows, place.rows);
    await press('z', 'M'); assert.ok((await at()).rows < 20); await press('z', 'R'); assert.equal((await at()).rows, place.rows);
    await press('/'); await page.keyboard.type('zzzz'); assert.match(await page.locator('#pulls-message').innerText(), /No match/);
    await press('Escape'); now = await at(); assert.equal(now.view, 'panes'); assert.equal(now.focus, 'pulls-board');
    await press('/'); await page.keyboard.type('font'); await press('Enter'); const hit = await at();
    assert.ok(hit.visible); await press('n'); assert.notEqual((await at()).cursor, hit.cursor); await press('N'); assert.equal((await at()).cursor, hit.cursor);
    await press('Escape'); assert.equal((await at()).focus, 'pulls-board');
    await press('V', 'j', 'j', 'Space', 'y'); await page.waitForFunction(() => pullView.message.startsWith('Copied 3 lines'));
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).split('\n').length, 3);

    await press('g', '2'); now = await at(); assert.equal(now.view, 'scroll');
    const lock = await page.evaluate(() => pullView.opened.files.findIndex(file => file.path.endsWith('package-lock.json')));
    assert.equal(await page.evaluate(lock => pullView.opened.folds.files.has(lock), lock), true, 'the large file starts folded');
    await press('g', 'g'); await page.evaluate(() => { pullView.board.scrollTop = 1200; }); await page.waitForTimeout(100);
    now = await at(); assert.ok(now.visible, 'the cursor follows the wheel');
    await shot('b-one-scroll');
    await press('z', 'M'); assert.equal((await at()).rows, await page.evaluate(() => pullView.opened.files.length)); await shot('b-folded');
    await press('g', 'g'); for (let i = 0; i < lock; i++) await press('j');
    await press('Enter'); now = await at(); assert.equal(now.f, lock); assert.ok(now.rows > 2500);
    await press('G'); await press('z', 'R', 'G'); assert.ok((await at()).visible);
    await press('/'); await page.keyboard.type('node_modules/electron"'); await press('Enter'); now = await at(); assert.match(now.path, /package-lock/); assert.ok(now.visible);
    assert.ok(await page.locator('.pulls-line').count() < 90, 'only lines near the view are drawn');
    const speed = await page.evaluate(() => { const start = performance.now(); for (let i = 0; i < 100; i++) pullView.diffActions.diffDown.call(pullView, 1); return (performance.now() - start) / 100; });
    assert.ok(speed < 16, 'moving a line takes ' + speed.toFixed(1) + ' ms');

    await press('Escape', 'g', '3'); await goTo('appearance.js'); await press(']', 'c');
    now = await at(); assert.equal(now.view, 'split'); assert.ok(now.visible);
    await press('Control+h'); assert.equal((await at()).newer, false); await press('Control+h'); assert.equal((await at()).pane, 'files');
    await press('Control+l', 'Control+l'); now = await at(); assert.deepEqual([now.pane, now.newer], ['diff', true]);
    await press('z', 'l'); assert.ok(await page.evaluate(() => pullView.opened.x) > 0); await press('0'); assert.equal(await page.evaluate(() => pullView.opened.x), 0);
    await goTo('appearance.js'); await press('g', 'g', '2', ']', 'c'); await shot('c-side-by-side');
    for (const name of ['iosevka-term-400-normal.woff2', 'jetbrains-mono-OFL.txt', 'icon.svg', 'package-lock.json']) for (const view of ['1', '2', '3']) { await press('g', view); await goTo(name); assert.match((await at()).path, new RegExp(name.replaceAll('.', '\\.') + '$')); }
    await press('?'); assert.equal(await page.locator('#pulls-help').isVisible(), true); await shot('keys');
    await press('Escape'); assert.equal(await page.locator('#pulls-help').isVisible(), false);
    const before = await at(); await press('q'); assert.equal(await page.evaluate(() => pullView.mode), 'list');
    await press('Enter'); now = await at(); assert.equal(now.f, before.f, 'reopening keeps the place');
    await press('q', 'Escape'); assert.equal(await page.locator('#pulls').isVisible(), false);

    await page.locator('#toggle-tree-options').click(); await page.locator('#work-tree-button').click();
    await page.locator('#threads .tree-row').first().waitFor();
    await page.evaluate(() => { workTree.config.project = 'all'; workTree.render(); });
    await page.locator('#threads .tree-row[data-id="c2"]').waitFor();
    for (const [id, text] of [['t4', /No open pull requests/], ['c2', /Captain and crew/]]) {
      await page.locator('#threads .tree-row[data-id="' + id + '"]').focus();
      await press('Space', 'v', 'p'); await page.waitForFunction(id => pullView.dialog.open && pullView.scope.id === id && !pullView.message, id);
      assert.match(await page.locator('#pulls').innerText(), text);
      if (id === 'c2') { assert.equal(await page.locator('.pulls-row').count(), 3); await shot('list-captain'); }
      await press('q'); assert.equal(await page.evaluate(() => document.activeElement.dataset.id), id, 'focus returns to the tree');
    }
    for (const [name, createAdapter, id, expected] of [['a provider that links by branch', branchProvider, 'codex_1', /Pull requests[\s\S]*1 open[\s\S]*Change from the local agent/], ['a provider without links', () => memoryProvider({emit() {}}), 't1', /All open pull requests · team\/tools\/notes[\s\S]*Tidy the notes[\s\S]*does not link pull requests/]]) {
      const other = createDesk({directory:data, restart:'Restart', publish() {}, saveFile() {}, platform:() => ({}), createAdapter, codeHosts:[forgeHost(), notesHost()]});
      other.useConnection({key:'', demo:true, generation:0, status() { return {}; }}); other.changed();
      await page.route('**/desk/pullRequest*', async route => { const args = route.request().postDataJSON().args.slice(0, -1), operation = route.request().url().split('/').at(-1); if (operation === 'pullRequests') args[0] = id; await route.fulfill({json:await other.invoke(operation, args)}); });
      await page.evaluate(() => pullView.open()); await page.waitForFunction(() => !pullView.message); assert.match(await page.locator('#pulls').innerText(), expected, name); await shot(name.replaceAll(' ', '-'));
      await press('Enter'); await page.waitForFunction(() => pullView.mode === 'diff'); assert.match(await page.locator('#pulls-board').innerText(), /let new = 2/); await press('q', 'q');
      await page.unroute('**/desk/pullRequest*');
    }
    await page.route('**/desk/pullRequests', route => route.fulfill({json:{error:'GitHub CLI is not signed in.', code:'signed-out'}}));
    await page.evaluate(() => pullView.open()); await page.waitForFunction(() => pullView.failure); assert.match(await page.locator('.pulls-empty').innerText(), /not signed in/); await shot('signed-out');
    await page.unroute('**/desk/pullRequests'); await press('r'); await page.waitForFunction(() => pullView.items.length === 3);
    await page.setViewportSize({width:390, height:760}); await page.locator('.pulls-row').first().waitFor(); await shot('narrow-list');
    await press('Enter'); await page.waitForFunction(() => pullView.mode === 'diff');
    for (const view of ['1', '2', '3']) { await press('g', view); assert.equal(await page.evaluate(() => $('pulls').scrollWidth <= $('pulls').clientWidth && $('pulls-board').scrollWidth <= $('pulls-board').clientWidth), true); await shot('narrow-' + view); }
    assert.deepEqual(errors, []);
    console.log('PASS pull requests: list, three views, same line across views, folds, hunks, files, find, yank, large, binary, renamed and deleted files, other providers and hosts, errors, narrow screens · ' + speed.toFixed(1) + ' ms a line');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
