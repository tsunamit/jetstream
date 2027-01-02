'use strict';
if (process.argv[2] === '--host') {
  const calls = [], order = ['a', 'b', 'c', 'd', 'e'];
  const base = {projectId:'p', archived:false, createdAt:'2026-12-24T09:00:00Z'};
  const rows = new Map(order.map((id, index) => [id, {...base, id, code:'FIX-' + (index + 1), title:'Thread ' + id, status:id === 'e' ? 'working' : 'idle', lastActivityAt:'2026-12-24T09:0' + (9 - index) + ':00Z'}]));
  rows.set('crew', {...base, id:'crew', code:'FIX-9', title:'Crew thread', status:'idle', captain:{jamId:'cap'}, lastActivityAt:'2026-12-24T08:00:00Z'});
  const captain = {...base, id:'cap', code:'FIX-C', name:'Captain', title:'Captain', status:'idle', lastActivityAt:'2026-12-24T08:30:00Z'};
  const pinned = new Set(['b']);
  let failNext = '';
  process.on('message', message => {
    if (message.calls) process.send({calls:calls.splice(0)});
    if (message.active) rows.get(message.id).lastActivityAt = message.active;
    if (message.status) Object.assign(rows.get(message.id), {status:message.status});
    if (message.fail) failNext = message.fail;
  });
  globalThis.fetch = async (input, init) => {
    const url = new URL(input), path = url.pathname.replace('/api/v1/', ''), method = init.method, body = init.body && JSON.parse(init.body), parts = path.split('/');
    if (url.origin !== 'https://api.capy.ai') throw Error('Wrong origin');
    if (method !== 'GET') calls.push([method, path, body]);
    if (failNext && path.endsWith(failNext)) { failNext = ''; return Response.json({}, {status:403}); }
    if (path.endsWith('/stream')) return new Response(new ReadableStream({start(controller) { init.signal.addEventListener('abort', () => { try { controller.close(); } catch {} }); }}), {headers:{'Content-Type':'text/event-stream'}});
    if (path === 'projects') return Response.json({items:[{id:'p', name:'Fixture'}]});
    if (path === 'folders') return Response.json({items:[{id:'pins', kind:'pinned'}, {id:'other', kind:'custom'}]});
    if (path === 'folders/pins/threads') return Response.json({items:[...pinned].map(id => ({id})), cursor:null});
    if (path === 'threads/pin' || path === 'threads/unpin') { for (const id of body.threadIds) path === 'threads/pin' ? pinned.add(id) : pinned.delete(id); return Response.json({outcomes:body.threadIds.map(threadId => ({threadId, outcome:'ok'}))}); }
    if (path === 'threads') return Response.json({items:[...rows.values()], cursor:null});
    if (path === 'captains') return Response.json({items:[captain], cursor:null});
    if (path === 'models') return Response.json({items:[], cursor:null});
    if (path.endsWith('/messages')) return Response.json({items:[{id:'m-' + parts[1], source:'user', text:'Fixture message', createdAt:'2026-12-24T09:00:00Z'}], cursor:null, beforeCursor:null});
    if (parts[0] === 'captains' && parts[2] === 'crew') { const item = rows.get(body?.threadId || parts[3]); if (method === 'POST') item.captain = {jamId:parts[1]}; else delete item.captain; return Response.json(item); }
    const item = parts[1] === 'cap' ? captain : rows.get(parts[1]);
    if (path.endsWith('/archive')) Object.assign(item, {archived:true, status:'archived'});
    if (path.endsWith('/unarchive')) Object.assign(item, {archived:false, status:'idle'});
    if (path.endsWith('/interrupt')) { item.status = 'idle'; return Response.json({id:'0'.repeat(26), deduped:false}); }
    if (method === 'PATCH') item.title = body.title;
    return Response.json({hasUnreads:false, ...item});
  };
  process.argv.splice(2, 1);
  require('./server.cjs');
} else (async () => {
  const assert = require('node:assert/strict');
  const {fork} = require('node:child_process');
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const {chromium} = require('playwright-core');
  const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-tree-')), port = 5300 + Math.floor(Math.random() * 400);
  const host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const base = 'http://127.0.0.1:' + port + '/', browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const context = await browser.newContext({viewport:{width:1180, height:760}, permissions:['clipboard-read', 'clipboard-write']});
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const load = async () => { await page.goto(base); await page.waitForFunction(() => typeof workTree !== 'undefined' && workTree.state.data.threads.length === 6 && keyReady && document.querySelector('#threads button')); };
    const ids = () => page.evaluate(() => navigatorRows().map(row => row.dataset.id).join(' '));
    const focus = id => page.evaluate(value => workTree.focus(value), id);
    const focused = () => page.evaluate(() => document.activeElement.dataset.id);
    const notice = () => page.locator('#notice').innerText();
    const said = async pattern => { try { await page.waitForFunction(source => new RegExp(source).test(document.getElementById('notice').textContent), pattern.source, {timeout:5000}); } catch { throw Error('Expected ' + pattern + ', saw ' + await notice()); } };
    const calls = () => new Promise(resolve => { host.once('message', message => resolve(message.calls)); host.send({calls:true}); });
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
    const menu = page.locator('#tree-menu');

    await load();
    assert.equal(await ids(), 'b a c d e cap', 'Capy pins lead the tree');
    assert.deepEqual(await page.locator('.tree-section').allTextContents(), ['PINNED', 'THREADS · MY ORDER', 'CAPTAINS · MY ORDER']);
    await page.evaluate(() => {
      const data = workTree.state.data;
      const queuedAt = new Date().toISOString();
      data.pinned = ['b', 'cap'];
      workTree.config.expanded = ['cap'];
      Object.assign(data.captains[0], {title:'Release checklist', status:'working', needsYou:true, queuedAt});
      for (const [id, title, status] of [
        ['b', 'Publish release notes', 'failed'], ['a', 'Refresh dependencies', 'idle'],
        ['c', 'Update the browser integration tests', 'working'], ['d', 'Review copy', 'idle'],
        ['e', 'Build the Mac app', 'working'], ['crew', 'Verify installer', 'working']
      ]) Object.assign(data.threads.find(item => item.id === id), {title, status, needsYou:id === 'b' || id === 'c', queuedAt:['b','c'].includes(id) ? queuedAt : null});
      for (const id of ['b','cap','c','e']) readState.model.get(id).value = true;
      workTree.render();
      const stale = data.threads.find(item => item.id === 'c');
      workIndicator(document.querySelector('#threads [data-id=c]'), stale, false);
      $('threads').style.width = '220px';
    });
    await focus('e');
    const row = id => page.locator(`#threads [data-id="${id}"]`);
    const signals = id => row(id).evaluate(button => [...button.querySelectorAll('.tree-pin,.work-indicator:not([hidden]),.attention-indicator,.unread-dot')]
      .filter(node => node.getClientRects().length)
      .sort((a,b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map(node => node.title || node.parentNode.title));
    assert.deepEqual(await signals('b'), ['Unread','Pinned','Queued (last poll)','Failed','Needs input']);
    assert.deepEqual(await signals('cap'), ['Working','Unread','Pinned','Queued (last poll)','Needs input']);
    assert.deepEqual(await signals('c'), ['Unread','Last known working · not live','Queued (last poll)','Needs input']);
    assert.equal(await row('cap').locator('.thread-meta').getAttribute('data-count'), '1');
    assert.equal(await row('cap').locator('.tree-work-slot .working').count(), 1);
    assert.match(await row('b').ariaSnapshot(), /Unread.*Publish release notes.*Pinned.*Queued.*Failed.*Needs input/);
    assert.match(await row('cap').ariaSnapshot(), /Unread.*Release checklist.*Working/);
    const titleX = async id => (await row(id).locator('.thread-name').boundingBox()).x;
    assert.equal(await titleX('e'), await titleX('d'));
    assert.equal(await titleX('c'), await titleX('d'));
    for (const id of ['b','cap','c']) {
      assert.equal(await row(id).evaluate(button => button.scrollWidth <= button.clientWidth && button.querySelector('.tree-work-slot .unread-dot').getBoundingClientRect().right < button.querySelector('.thread-name').getBoundingClientRect().left), true);
      assert.equal(await row(id).locator('.thread-meta .unread-dot').count(), 0);
    }
    await shot('narrow');
    await page.evaluate(() => $('threads').style.removeProperty('width'));
    await shot('crowded');
    const update = status => row('c').evaluate((button,status) => workIndicator(button,{id:'c',status}),status);
    await update('working');
    assert.deepEqual(await signals('c'), ['Working','Unread']);
    const spinner = await row('c').locator('.working').boundingBox();
    assert.deepEqual(await row('c').locator('.unread-dot').boundingBox(), {x:spinner.x+12, y:spinner.y-2, width:5, height:5});
    assert.equal(await row('c').locator('.thread-name').evaluate(node => getComputedStyle(node).fontWeight), '800');
    await update('idle');
    assert.deepEqual(await signals('c'), ['Unread']);
    assert.equal((await row('c').locator('.unread-dot').boundingBox()).width, 8);
    await page.evaluate(() => { readState.model.get('e').value=false; readState.paint(); });
    assert.deepEqual(await signals('e'), ['Working']);
    assert.equal(await titleX('e'), await titleX('d'));
    await page.evaluate(() => { readState.model.get('c').value=false; readState.paint(); });
    await update('idle');
    assert.deepEqual(await signals('c'), []);
    assert.equal(await titleX('c'), await titleX('d'));
    await load();
    host.send({id:'e', active:'2026-12-24T09:30:00Z'}); await page.evaluate(() => workTree.refresh(true));
    assert.equal(await ids(), 'b a c d e cap', 'activity never moves a row by default');
    host.send({id:'e', active:'2026-12-24T09:05:00Z'}); await page.evaluate(() => workTree.refresh(true));
    await focus('c'); await shot('tree');

    await press('p'); await said(/^Pinned FIX-3 · u undo$/);
    assert.equal(await ids(), 'b c a d e cap'); assert.equal(await focused(), 'c');
    await press('K'); assert.equal(await ids(), 'c b a d e cap', 'pinned rows keep their own order');
    await press('u'); await said(/^Undid move/); assert.equal(await ids(), 'b c a d e cap');
    await press('u'); await said(/^Undid pin/); assert.equal(await ids(), 'b a c d e cap');
    assert.deepEqual((await calls()).map(call => call[1]), ['threads/pin', 'threads/unpin']);

    await press('J', 'J'); await said(/^Moved FIX-3 down/);
    assert.equal(await ids(), 'b a d e c cap'); assert.match(await page.locator('.tree-moved').innerText(), /4 of 4/); await shot('reorder');
    await press('J'); await said(/^Already at the bottom/);
    await page.waitForTimeout(400); await load(); assert.equal(await ids(), 'b a d e c cap', 'My order survives a reload');
    assert.deepEqual(await calls(), [], 'ordering never writes to Capy');
    await focus('a'); await press('S', 'ArrowDown', 'Enter');
    await page.waitForFunction(() => workTree.config.sort === 'recent'); assert.equal(await ids(), 'b a c d e cap');

    await focus('c'); await press('m'); await menu.waitFor(); await shot('menu');
    assert.match(await page.locator('#tree-menu-learn').innerText(), /press p in the tree/);
    await page.keyboard.type('ar'); assert.match(await page.locator('#tree-menu [aria-selected=true]').innerText(), /^Archive\s+d$/); await shot('menu-search');
    await press('Escape'); assert.equal(await menu.isVisible(), false); assert.equal(await focused(), 'c');
    await press('m'); await page.keyboard.type('archive'); await press('Enter'); await said(/^Archived FIX-3/);
    assert.equal(await ids(), 'b a d e cap'); assert.equal(await focused(), 'd', 'the cursor moves to the next row'); await shot('archive');
    await press('u'); await said(/^Undid archive/); assert.equal(await ids(), 'b a c d e cap'); assert.equal(await focused(), 'c');
    assert.deepEqual((await calls()).map(call => call.slice(0, 2)), [['POST', 'threads/c/archive'], ['POST', 'threads/c/unarchive']]);

    await focus('e'); await press('d'); await menu.waitFor(); assert.match(await menu.innerText(), /Archive and stop 1 agent/); await shot('confirm');
    await press('Escape'); assert.deepEqual(await calls(), [], 'a working thread is never archived without a yes');
    host.send({id:'d', status:'working'}); await focus('d'); await press('d'); await menu.waitFor();
    assert.match(await menu.innerText(), /started working since/); await press('Escape'); assert.deepEqual(await calls(), []);
    host.send({id:'d', status:'idle'});
    await page.waitForFunction(() => !treeActions.busy);
    await focus('cap'); await press('d'); await menu.waitFor(); assert.match(await menu.innerText(), /crew is archived too/); await press('Enter'); await said(/^Archived FIX-C/);
    assert.equal(await ids(), 'b a c d e'); await press('u'); await said(/^Undid archive/); assert.equal(await ids(), 'b a c d e cap'); await calls();

    host.send({fail:'/archive'}); await focus('c'); await press('d'); await said(/FIX-3: Capy API returned HTTP 403/); assert.equal(await ids(), 'b a c d e cap', 'a failed write changes nothing'); await calls();

    await focus('a'); await press('r'); await menu.waitFor(); await page.keyboard.type('Renamed thread'); await press('Enter'); await said(/^Renamed to/);
    assert.deepEqual(await calls(), [['PATCH', 'threads/a', {title:'Renamed thread'}]]);
    await press('u'); await said(/^Undid rename/); assert.deepEqual(await calls(), [['PATCH', 'threads/a', {title:'Thread a'}]]);

    await press('c'); await menu.waitFor(); await press('Enter'); await said(/^Assigned FIX-1/); assert.equal(await ids(), 'b c d e cap a crew');
    await press('u'); await said(/^Undid captain change/); assert.equal(await ids(), 'b a c d e cap crew');
    assert.deepEqual((await calls()).map(call => call.slice(0, 2)), [['POST', 'captains/cap/crew'], ['DELETE', 'captains/cap/crew/a']]);

    await press('W'); assert.equal(await ids(), 'b a c d e cap'); await press('E'); assert.equal(await ids(), 'b a c d e cap crew'); await press('W');
    await focus('a'); await press('y'); await said(/^Yanked link/); await press('Space', 'y'); await said(/^Copied link/); assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'https://capy.ai/thread/a');
    await focus('e'); await press('s'); await menu.waitFor(); await press('Enter'); await said(/^Stop sent/); assert.deepEqual((await calls()).map(call => call[1]), ['threads/e/interrupt']);

    await focus('a'); await press('v', 'v'); assert.equal(await page.locator('.tree-selected').count(), 2); await press('J'); await said(/^Moved 2 threads down/); assert.equal(await ids(), 'b d a c e cap');
    await press('m'); await menu.waitFor(); assert.match(await menu.innerText(), /2 threads selected/); await shot('multi'); await press('Escape');
    await press('Escape'); assert.equal(await page.locator('.tree-selected').count(), 0, 'Escape clears the selection');
    await focus('a'); await press('v', 'v', 'd'); await said(/^Archived 2 threads/); assert.equal(await ids(), 'b d e cap');
    await press('H'); assert.equal(await ids(), 'b d a c e cap', 'archived rows return in place'); await press('H');
    await press('u'); await said(/^Undid archive/); assert.equal(await ids(), 'b d a c e cap');

    const drag = async (from, to, edge, during) => {
      const start = await page.locator('#threads [data-id="' + from + '"]').boundingBox();
      await page.mouse.move(start.x + 60, start.y + start.height / 2); await page.mouse.down();
      await page.mouse.move(start.x + 60, start.y + start.height / 2 + 8, {steps:3});
      const end = await page.locator('#threads [data-id="' + to + '"]').boundingBox();
      const x = end.x + 60, y = end.y + (edge === 'after' ? end.height - 3 : 3);
      await page.mouse.move(x, y, {steps:6}); await page.waitForTimeout(100); await page.mouse.move(x + 1, y);
      await during?.(); await page.mouse.up();
    };
    await drag('d', 'e', 'after', async () => {
      assert.equal(await page.locator('.tree-drop-after').getAttribute('data-id'), 'e'); await shot('drag');
      await page.evaluate(() => workTree.refresh(true)); assert.equal(await page.locator('.tree-drop-after').count(), 1, 'a refresh waits for the drop');
    });
    await said(/^Moved FIX-4 · /); assert.equal(await ids(), 'b a c e d cap'); assert.equal(await page.evaluate(() => treeActions.drag), null);
    await focus('d'); await press('u'); await said(/^Undid move/); assert.equal(await ids(), 'b d a c e cap');
    await drag('d', 'cap', 'before'); assert.equal(await ids(), 'b d a c e cap', 'a row only drops inside its own list');
    assert.equal(await page.evaluate(() => treeActions.drag), null);
    await focus('d'); await press('v', 'v'); await drag('a', 'e', 'after'); await said(/^Moved 2 threads · /); assert.equal(await ids(), 'b c e d a cap');
    await press('u'); await said(/^Undid move/); assert.equal(await ids(), 'b d a c e cap'); await calls();

    const labels = () => page.evaluate(() => Object.fromEntries(workActivity.tasks.columns.map(column => [column.name, column.items.join(' ')]).filter(([, items]) => items)));
    await focus('a'); await press('b'); await menu.waitFor(); assert.match(await page.locator('#tree-menu [aria-selected=true]').innerText(), /^Next/); await shot('board-column');
    await press('1'); assert.match(await page.locator('#tree-menu-learn').innerText(), /already here/); await press('Escape'); assert.equal(await focused(), 'a');
    await press('b', '3'); await said(/^Moved FIX-1 · to Doing · u undo$/); assert.deepEqual(await labels(), {Doing:'a'}); assert.equal(await focused(), 'a');
    await focus('cap'); await press('m'); await menu.waitFor(); await page.keyboard.type('board'); await press('Enter');
    await page.locator('#tree-menu-title', {hasText:'Move FIX-C to'}).waitFor(); await page.keyboard.type('doi'); await press('Enter'); await said(/^Moved FIX-C · to Doing/);
    assert.deepEqual(await labels(), {Doing:'a cap'});
    await focus('d'); await press('v', 'v', 'b'); await menu.waitFor(); await press('2'); await said(/^Moved 2 threads · to Next/);
    assert.deepEqual(await labels(), {Next:'d a', Doing:'cap'}); assert.equal(await page.locator('.tree-selected').count(), 0);
    await press('u'); await said(/^Undid column move/); assert.deepEqual(await labels(), {Doing:'a cap'});
    await press('Space', 'k'); await page.waitForFunction(() => workActivity.dialog.open && !workActivity.loading); await press('u');
    assert.deepEqual(await labels(), {Doing:'a'}, 'undo on the board also undoes a tree move'); await press('q');
    await focus('a'); await press('u'); await said(/^Undid column move/); await press('u'); await said(/^Undid column move/); assert.deepEqual(await labels(), {});
    await context.route('**/desk/saveTaskBoard', route => route.abort()); await press('b', '5'); await said(/^Board not saved/);
    await context.unroute('**/desk/saveTaskBoard'); await press('u'); await said(/^Undid column move/); assert.deepEqual(await labels(), {});
    assert.deepEqual(await calls(), [], 'board columns never write to Capy');

    await calls();
    await focus('a'); await press('C'); await said(/^Not under a captain/);
    await press('E'); await focus('crew'); await press('m'); await menu.waitFor();
    assert.match(await menu.innerText(), /Move out of Captain/); assert.match(await menu.innerText(), /Open thread in Capy/); await shot('crew-menu'); await press('Escape');
    await press('C'); await said(/^Moved out FIX-9 · from Captain · u undo$/); assert.equal(await focused(), 'crew'); await shot('moved-out');
    await page.evaluate(() => workTree.refresh(true)); assert.equal(await page.evaluate(() => treeActions.item('crew').parentId ?? null), null, 'the server moved it too');
    await press('u'); await said(/^Undid captain change/); assert.equal(await page.evaluate(() => treeActions.item('crew').parentId), 'cap');
    assert.deepEqual((await calls()).map(call => call.slice(0, 2)), [['DELETE', 'captains/cap/crew/crew'], ['POST', 'captains/cap/crew']]);
    await press('W'); await context.route('https://capy.ai/**', route => route.fulfill({contentType:'text/html', body:'Capy'}));
    await focus('d'); const opened = context.waitForEvent('page'); await press('g', 'x'); const capy = await opened; await capy.waitForURL('https://capy.ai/thread/d');
    await said(/^Opened FIX-4 in Capy/); await capy.close(); assert.deepEqual(await calls(), [], 'opening the source writes nothing');
    await page.bringToFront(); await focus('d'); await press('g', 'g'); assert.equal(await focused(), 'b', 'gg still jumps to the top');
    await page.evaluate(() => workTree.refresh(true)); assert.equal(await ids(), 'b d a c e cap', 'server state agrees after a refresh');
    await page.setViewportSize({width:1000, height:300}); await focus('b'); await press('G');
    const clear = await page.evaluate(() => document.activeElement.getBoundingClientRect().bottom <= document.getElementById('tree-hints').getBoundingClientRect().top + 1);
    assert.equal(clear, true, 'key hints never cover the cursor');
    await press('m'); await menu.waitFor(); const box = await menu.boundingBox(); assert.ok(box.y >= 0 && box.y + box.height <= 300); await shot('short'); await press('Escape');
    assert.deepEqual(errors, []);
    console.log('PASS: pins, static order, drag, menu, archive and undo, confirmations, failures, rename, captains, moving out, source and copied links, stop, selection, archived rows and short layout');
  } finally {
    await browser.close(); host.kill();
    fs.rmSync(data, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
