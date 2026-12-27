'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {chromium} = require('playwright-core');
const fixture = require('./chat-fixture.cjs');

const shots = process.argv[2];
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 5200 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-working-crew-'));

(async () => {
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'', JETSTREAM_WEB_TOKEN:''}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1180, height:820}}), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await fixture.install(page, [...fixture.base, ...fixture.long]);
    await page.goto(base);
    await page.waitForFunction(() => keyReady && !messageBusy && $('entries').children.length > 20);
    const captain = await page.evaluate(async () => {
      const {captains, projects} = await client.workspace();
      const item = {...captains[0], isCaptain:true};
      window.crewRows = ['Fix the login redirect', 'Trace the slow query', 'Write release notes'].map((title, index) => ({id:'crew-' + index, code:'JET-' + (index + 1), title, projectId:item.projectId, parentId:item.id, status:'working', lastActivityAt:'2026-12-26T20:0' + index + ':00Z'}));
      window.showCrew = rows => { catalog = {projects, captains:[item], threads:rows}; crewPane.render(catalog, thread?.id); };
      await openThread(item, {projectId:item.projectId, focus:'conversation'});
      return item.id;
    });
    await page.waitForFunction(() => !messageBusy && $('entries').children.length > 20);
    const keys = async (...list) => { for (const key of list) await page.keyboard.press(key); };
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const crew = page.locator('#crew-pane'), row = crew.locator('[aria-selected="true"]'), icons = crew.locator('.work-indicator');
    const pane = () => page.evaluate(() => document.body.dataset.workspaceWindow);
    const top = selector => page.locator(selector).evaluate(node => node.getBoundingClientRect().top);
    const chat = () => page.evaluate(() => ({text:chatText().text, position:chatPosition, gap:transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight}));

    assert.equal(await crew.isVisible(), false);
    await keys('Control+k'); assert.equal(await pane(), 'conversation', 'no pane to enter without subthreads');
    const boxes = await page.evaluate(() => { const box = node => { const {width, height} = node.getBoundingClientRect(); return [width, height]; }, style = getComputedStyle($('conversation'), '::after'); return {chat:box($('conversation')), outline:[parseFloat(style.width), parseFloat(style.height)], widths:[$('conversation-winbar'), transcript].map(node => box(node)[0])}; });
    assert.deepEqual(boxes.outline, boxes.chat, 'the outline covers the whole chat window'); assert.deepEqual(boxes.widths, [boxes.chat[0], boxes.chat[0]], 'the outline takes no room');
    await page.evaluate(() => { ConversationBuffer.follow(); showCrew(crewRows); }); await settle();
    assert.equal(await crew.locator('.crew-row').count(), 3, 'open by default');
    assert.ok(await top('#conversation-winbar') < await top('#crew-pane') && await top('#crew-pane') < await top('#transcript'), 'the pane sits between the title and the chat');
    const before = await chat();
    assert.ok(before.gap <= 2, 'the chat still follows its tail');
    assert.doesNotMatch(before.text, /JET-/, 'the chat text has no subthreads');

    await keys('Control+k'); assert.equal(await pane(), 'crew-pane');
    assert.match(await row.innerText(), /^JET-1/);
    await keys('j'); assert.match(await row.innerText(), /^JET-2/);
    await keys('G'); assert.match(await row.innerText(), /^JET-3/);
    await keys('j'); assert.match(await row.innerText(), /^JET-3/);
    await keys('g', 'g'); assert.match(await row.innerText(), /^JET-1/);
    await keys('Control+d'); assert.doesNotMatch(await row.innerText(), /^JET-1/);
    await keys('g', 'g', 'j');
    assert.equal(await page.locator('#mode').innerText(), 'SUBTHREADS'); assert.equal(await page.locator('#status-position').innerText(), 'Row 2/3');
    assert.equal((await chat()).position, before.position, 'the chat cursor does not move');
    assert.equal(await icons.locator('svg').count(), 3);
    const frames = () => icons.evaluateAll(nodes => nodes.map(node => node.dataset.frame));
    const first = await frames(); await page.waitForTimeout(400);
    assert.ok((await frames()).every((frame, index) => frame !== first[index]), 'the icons move');
    await shot('open');

    await page.evaluate(() => showCrew([...crewRows, {...crewRows[0], id:'extra'}])); await settle();
    assert.ok((await chat()).gap <= 2, 'the chat follows its tail when the pane grows');
    await page.evaluate(() => showCrew(crewRows)); await settle(); assert.ok((await chat()).gap <= 2);

    const outline = selector => page.evaluate(selector => { const style = getComputedStyle(document.querySelector(selector), '::after'); return style.content === 'none' ? 0 : parseFloat(style.height); }, selector);
    const outlines = async () => ({main:await outline('main') > 0, chat:await outline('#conversation') > 0, crew:await outline('#crew-pane') > 0});
    assert.deepEqual(await outlines(), {main:false, chat:false, crew:true}, 'only the active window has an outline');
    await keys('Control+h'); assert.equal(await pane(), 'navigator'); assert.deepEqual(await outlines(), {main:true, chat:false, crew:false}); await shot('outline-navigator');
    await keys('Control+l'); assert.equal(await pane(), 'conversation'); assert.deepEqual(await outlines(), {main:false, chat:true, crew:false}); await shot('outline-chat');
    assert.ok(await outline('#conversation') <= await page.evaluate(() => $('conversation').getBoundingClientRect().bottom - transcript.getBoundingClientRect().top) + 1, 'the chat outline leaves out the subthreads pane');
    await keys('Control+w', 'k'); assert.equal(await pane(), 'crew-pane');
    await keys('Control+j'); assert.equal(await pane(), 'conversation');
    await keys('Control+j'); assert.equal(await pane(), 'composer'); assert.deepEqual(await outlines(), {main:true, chat:false, crew:false}); await shot('outline-reply');
    await keys('Control+k', 'Control+k'); assert.equal(await pane(), 'crew-pane');
    await keys('g', 't'); assert.equal(await pane(), 'conversation', 'cycling goes from the pane to the chat');
    await keys('Control+k');

    await page.evaluate(() => showCrew([crewRows[1], {...crewRows[2], lastActivityAt:'2026-12-26T21:30:00Z'}]));
    assert.match(await row.innerText(), /^JET-2/, 'the selection keeps its row when another finishes'); assert.equal(await pane(), 'crew-pane');
    await page.evaluate(() => showCrew(crewRows));

    await keys('z', 'a'); assert.equal(await crew.locator('.crew-row').first().isVisible(), false);
    await page.evaluate(() => showCrew(crewRows.slice(0, 2))); assert.equal(await crew.locator('.crew-row').first().isVisible(), false, 'a fold survives an update');
    await keys('Enter'); assert.equal(await crew.locator('.crew-row').first().isVisible(), true);
    await crew.locator('#crew-winbar').click(); assert.equal(await crew.locator('.crew-row').first().isVisible(), false); assert.equal(await pane(), 'crew-pane');
    await crew.locator('#crew-winbar').click();

    assert.match(await row.innerText(), /^JET-2/);
    await keys('Enter'); await page.waitForFunction(() => thread.id === 'crew-1' && !messageBusy);
    assert.equal(await crew.isVisible(), false, 'only a Captain chat has the pane'); assert.equal(await pane(), 'conversation');
    await keys('Control+o'); await page.waitForFunction(id => thread.id === id && !messageBusy, captain); await settle();
    assert.equal(await pane(), 'crew-pane', 'Back returns to the pane'); assert.match(await row.innerText(), /^JET-2/);
    await crew.locator('.crew-row').first().click(); await page.waitForFunction(() => thread.id === 'crew-0' && !messageBusy);
    await keys('Control+o'); await page.waitForFunction(id => thread.id === id && !messageBusy, captain);

    await page.evaluate(() => showCrew([{...crewRows[0], status:'idle', hasUnreads:true}, {...crewRows[1], status:'failed'}, crewRows[2], {...crewRows[0], id:'ask', code:'JET-4', status:'waiting', needsYou:true}, {...crewRows[0], id:'old', archived:true}]));
    assert.deepEqual(await crew.locator('.crew-row').evaluateAll(nodes => nodes.map(node => node.dataset.id)), ['crew-2', 'ask', 'crew-0', 'crew-1'], 'working and needs input first, archived left out');
    assert.equal(await page.locator('#crew-count').innerText(), '4 subthreads · 1 working');
    assert.equal(await crew.locator('[data-id="crew-0"] .unread-dot').isVisible(), true);
    assert.equal(await crew.locator('[data-id="crew-1"] [data-state="failed"]').isVisible(), true);
    assert.equal(await crew.locator('[data-id="ask"] [data-state="input"]').isVisible(), true);
    await page.evaluate(() => $('crew-pane').focus()); await settle(); assert.ok((await chat()).gap <= 2, 'the chat still follows its tail'); await shot('mixed');
    await page.evaluate(() => showCrew(crewRows.map(item => ({...item, status:'idle'}))));
    assert.equal(await crew.isVisible(), true, 'the pane stays when nothing is working'); assert.equal(await page.locator('#crew-count').innerText(), '3 subthreads');
    assert.equal(await pane(), 'crew-pane');
    await page.evaluate(() => { workTree.enabled = true; workTree.lastSync = 0; showCrew(crewRows); workTree.enabled = false; });
    assert.deepEqual(await icons.allTextContents(), ['◇', '◇', '◇'], 'old data shows a still icon');
    await page.evaluate(() => showCrew(Array.from({length:40}, (_, index) => ({...crewRows[0], id:'many-' + index, code:'JET-' + (index + 1)}))));
    await keys('G'); assert.match(await row.innerText(), /^JET-40/);
    assert.ok(await row.evaluate(node => { const a = node.getBoundingClientRect(), b = $('crew-list').getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; }), 'the selected row stays in view');
    assert.ok(await page.locator('#transcript').evaluate(node => node.clientHeight) > 200, 'a long list leaves room for the chat'); await shot('many');
    await page.evaluate(() => showCrew([])); assert.equal(await crew.isVisible(), false); assert.equal(await pane(), 'conversation', 'focus goes to the chat when the pane closes');

    await page.setViewportSize({width:390, height:800}); await page.evaluate(() => showCrew(crewRows)); await settle();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || $('crew-list').scrollWidth > $('crew-list').clientWidth), false); await shot('narrow');
    assert.deepEqual(errors, []);
    console.log('PASS working subthreads pane: placement, window moves, rows, fold, live updates, open and back, long list, narrow layout');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exit(1); });
