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
      window.showCrew = rows => { catalog = {projects, captains:[item], threads:rows}; renderWorkingCrew(catalog, thread?.id); };
      await openThread(item, {projectId:item.projectId, focus:'conversation'});
      return item.id;
    });
    await page.waitForFunction(() => !messageBusy && $('entries').children.length > 20);
    const line = () => page.evaluate(() => { const {text} = chatText(), start = text.lastIndexOf('\n', chatPosition - 1) + 1, end = text.indexOf('\n', chatPosition); return text.slice(start, end < 0 ? undefined : end); });
    const keys = async (...list) => { for (const key of list) await page.keyboard.press(key); };
    const gap = () => page.evaluate(() => transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight);
    const crew = page.locator('#working-crew'), fold = crew.locator('.conversation-fold');
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    await page.evaluate(() => { ConversationBuffer.follow(); showCrew(crewRows); }); await settle();
    assert.equal(await fold.evaluate(node => node.open), true, 'open by default');
    assert.ok(await gap() <= 2, 'the list stays in view while following');
    assert.ok(await page.evaluate(() => $('working-crew').getBoundingClientRect().top >= $('entries').getBoundingClientRect().bottom), 'it comes after the last message');

    await keys('g', 'g', 'G'); assert.match(await line(), /^JET-3 · Write release notes · Active /, 'G lands on the last row');
    await keys('k'); assert.match(await line(), /^JET-2/);
    await keys('k', 'k'); assert.equal(await line(), '3 subthreads working');
    await keys('k'); assert.doesNotMatch(await line(), /JET-|subthread/, 'k continues into the messages');
    await keys('j'); assert.equal(await line(), '3 subthreads working');
    await keys('0', '{'); assert.doesNotMatch(await line(), /subthread/);
    await keys('}'); assert.equal(await line(), '3 subthreads working', '} stops on the list');
    const icons = crew.locator('li > .work-indicator');
    assert.equal(await icons.locator('svg').count(), 3, 'every row has a working icon');
    const frames = () => icons.evaluateAll(nodes => nodes.map(node => node.dataset.frame));
    const first = await frames(); await page.waitForTimeout(400);
    assert.ok((await frames()).every((frame, index) => frame !== first[index]), 'the icons move');
    if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'open.png')}); }

    await keys('j', 'j'); assert.match(await line(), /^JET-2/);
    await page.evaluate(() => showCrew([crewRows[1], {...crewRows[2], lastActivityAt:'2026-12-26T21:30:00Z'}])); await settle();
    assert.match(await line(), /^JET-2/, 'the cursor keeps its row when another finishes');
    await keys('V'); await page.evaluate(() => showCrew(crewRows)); await settle();
    assert.match(await page.evaluate(() => { const projection = chatText(), {from, to} = selectedChat(projection); return projection.text.slice(from, to); }), /^JET-2[^\n]*\n?$/, 'a visual selection keeps its row');
    await keys('Escape');

    await keys('z', 'c'); assert.match(await line(), /^3 subthreads working · Fix the login redirect/);
    await page.evaluate(() => showCrew(crewRows.slice(0, 2))); await settle();
    assert.equal(await fold.evaluate(node => node.open), false, 'a fold survives an update');
    await keys('Enter'); assert.equal(await fold.evaluate(node => node.open), true);
    await keys('z', 'M'); await page.evaluate(() => showCrew(crewRows)); await settle();
    assert.equal(await fold.evaluate(node => node.open), false, 'zM folds the list too');
    await keys('z', 'R'); assert.equal(await fold.evaluate(node => node.open), true);

    await keys('g', 'g'); await settle();
    const scroll = await page.evaluate(() => transcript.scrollTop);
    await page.evaluate(() => showCrew(crewRows.slice(1))); await settle();
    assert.equal(await page.evaluate(() => transcript.scrollTop), scroll, 'an update does not move a reader');
    assert.equal(await page.locator('#new-output').isVisible(), false, 'an update is not a new message');

    await keys('G', 'k'); assert.match(await line(), /^JET-2/);
    await keys('Enter'); await page.waitForFunction(() => thread.id === 'crew-1');
    assert.equal(await crew.isVisible(), false, 'only a Captain chat shows the list');
    await page.waitForFunction(() => !messageBusy);
    await keys('Control+o'); await page.waitForFunction(id => thread.id === id && !messageBusy, captain); await settle();
    assert.match(await line(), /^JET-2/, 'Back returns to the row');
    await keys('g', 'd'); await page.waitForFunction(() => thread.id === 'crew-1');
    await keys('Control+o'); await page.waitForFunction(id => thread.id === id && !messageBusy, captain);
    await page.evaluate(() => { workTree.enabled = true; workTree.lastSync = 0; showCrew(crewRows); workTree.enabled = false; });
    assert.deepEqual(await icons.allTextContents(), ['◇', '◇', '◇'], 'old data shows a still icon');
    assert.doesNotMatch(await page.evaluate(() => chatText().text), /◇/, 'the icon is not chat text');
    if (shots) await page.screenshot({path:path.join(shots, 'stale.png')});
    await page.evaluate(() => showCrew([])); assert.equal(await crew.isVisible(), false);
    await keys('G'); assert.doesNotMatch(await line(), /JET-|subthread/);

    await page.setViewportSize({width:390, height:800}); await page.evaluate(() => showCrew(crewRows)); await settle();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || transcript.scrollWidth > transcript.clientWidth), false);
    if (shots) { await page.evaluate(() => ConversationBuffer.follow()); await page.screenshot({path:path.join(shots, 'narrow.png')}); }
    assert.deepEqual(errors, []);
    console.log('PASS working subthreads: chat tail, open by default, motions, folds, live updates, open and back, narrow layout');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exit(1); });
