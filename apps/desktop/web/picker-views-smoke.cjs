'use strict';
if (process.argv[2] === '--host') {
  const base = {projectId:'p', archived:false, status:'idle', hasUnreads:false, createdAt:'2026-12-20T09:00:00Z'};
  const thread = (id, title, active, extra) => ({...base, id, code:'FIX-' + id.toUpperCase(), title, lastActivityAt:'2026-12-24T' + active + ':00Z', ...extra});
  const rows = [thread('a', 'Fix the login redirect', '09:00'), thread('b', 'Speed up the build', '08:00', {status:'working'}), thread('c', 'Tidy the settings page', '07:00'), thread('crew', 'Inspect the signed bundle', '06:00', {captain:{jamId:'cap'}}), thread('old', 'Archived work', '09:30', {archived:true, status:'archived'})];
  const captains = [thread('cap', 'Release captain', '05:00', {name:'Release captain'}), thread('cap2', 'Docs captain', '05:30', {name:'Docs captain'})];
  const messages = {c:[{id:'c1', source:'user', text:'Please tidy the spacing', createdAt:'2026-12-23T10:00:00Z'}, {id:'c2', source:'user', sender:{id:'cap', relation:'captain'}, text:'Agent nudge', createdAt:'2026-12-24T07:00:00Z'}], cap:[{id:'p1', source:'user', text:'Ship on Friday', createdAt:'2026-12-23T12:00:00Z'}]};
  const event = n => '01J' + String(n).padStart(23, '0'), step = (n, item) => ({id:event(n), createdAt:'2026-12-24T05:' + String(n).padStart(2, '0') + ':00Z', ...item});
  const long = [step(1, {source:'user', text:'Oldest request'}), ...[2, 3, 4, 5, 6, 7, 8].map(n => step(n, {source:'assistant', text:'Old note ' + n})), step(9, {source:'user', text:'Check the signature\nThen the checksum\nThen notarization\nThen the ticket\nThen the staple\nThen tell me'}),
    ...[10, 11, 12].map(n => step(n, {source:'assistant', text:'Bundle update ' + n})), ...[20, 21, 22, 23, 24, 25].map(n => step(n, {source:'tool', tool:'bash', text:'Verify part ' + n})),
    step(30, {source:'assistant', text:'## Bundle is signed\n\n' + Array.from({length:14}, (_, i) => '- Part **' + (i + 1) + '** matches').join('\n') + '\n\n```sh\ncodesign --verify Jetstream.app\n```\n\nFinal line of the reply.'})];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input), path = url.pathname.replace('/api/v1/', ''), parts = path.split('/');
    if (url.origin !== 'https://api.capy.ai') throw Error('Wrong origin');
    if (path.endsWith('/stream')) return new Response(new ReadableStream({start(controller) { init.signal.addEventListener('abort', () => { try { controller.close(); } catch {} }); }}), {headers:{'Content-Type':'text/event-stream'}});
    if (path.endsWith('/message')) return Response.json({id:'0'.repeat(26), deduped:false});
    if (path === 'projects') return Response.json({items:[{id:'p', name:'Fixture'}]});
    if (path === 'folders' || path === 'models') return Response.json({items:[], cursor:null});
    if (path === 'threads') return Response.json({items:rows, cursor:null});
    if (path === 'captains') return Response.json({items:captains, cursor:null});
    if (path === 'threads/crew/messages') {
      const before = url.searchParams.get('before');
      if (!before) return Response.json({items:long.slice(0, 1), cursor:long[0].id, beforeCursor:null});
      const older = long.filter(item => item.id < before), items = older.slice(-9);
      return Response.json({items, cursor:null, beforeCursor:older.length > 9 ? items[0].id : null});
    }
    if (path === 'threads/a/messages' && url.searchParams.get('before')) return Response.json({_tag:'capy/Unavailable'}, {status:500});
    if (path.endsWith('/messages')) return Response.json({items:messages[parts[1]] ?? [], cursor:null, beforeCursor:null});
    return Response.json([...rows, ...captains].find(item => item.id === parts[1]));
  };
  process.argv.splice(2, 1);
  require('./server.cjs');
} else (async () => {
  const assert = require('node:assert/strict'), {fork} = require('node:child_process');
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const {chromium} = require('playwright-core');
  const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const shots = process.argv[2], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-views-')), port = 5700 + Math.floor(Math.random() * 200);
  const host = fork(__filename, ['--host', '--port=' + port, '--data=' + data], {env:{...process.env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const base = 'http://127.0.0.1:' + port + '/', browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await (await browser.newContext({viewport:{width:1180, height:760}})).newPage(), errors = [];
    page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
    const load = async () => { await page.goto(base); await page.waitForFunction(() => typeof workTree !== 'undefined' && workTree.state.data.threads.length === 5 && keyReady && document.querySelector('#threads button')); };
    const press = async keys => { for (const key of keys.split(' ')) await page.keyboard.press(key); };
    const visit = async id => { await page.evaluate(id => openThread(knownContext(id), {projectId:'p', focus:'conversation'}), id); await page.waitForFunction(id => thread?.id === id && !messageBusy && messageState.started, id); };
    const open = async keys => { await page.locator('#conversation').focus(); await press('Space ' + keys); await page.locator('#picker[open]').waitFor(); await page.waitForFunction(() => !pickerLoading); };
    const ids = () => page.evaluate(() => matches.map(item => item.threadId).join(' '));
    const checkAges = async () => {
      const ages = page.locator('#picker-list .picker-age');
      assert.match(await ages.first().innerText(), /^(now|\d+[mhd])$/);
      assert.match(await ages.last().innerText(), /^active (now|\d+[mhd])$/);
    };
    const slots = () => page.locator('#picker-list .picker-slot').allTextContents();
    const kinds = () => page.locator('#picker-list .kind-icon').evaluateAll(nodes => nodes.map(node => node.dataset.kind).join(' '));
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const at = id => page.waitForFunction(id => thread?.id === id && !picker.open, id);

    await load();
    await open('r t'); assert.equal(await ids(), 'a b c crew cap2 cap', 'unknown messages fall back to activity'); await press('Escape');
    await visit('c'); await visit('cap'); await visit('a');
    await open('r t'); assert.equal(await ids(), 'cap c a b crew cap2', 'your messages lead and agent messages do not count');
    assert.equal(await kinds(), 'captain thread thread thread thread captain');
    await checkAges(); await page.locator('#preview-text').getByText('Ship on Friday').waitFor();
    await press('G k'); await page.waitForFunction(() => matches[selected].threadId === 'crew' && !$('preview-mine').hidden && document.querySelector('#preview-text .turn-answer'));
    assert.match(await page.locator('#preview-mine').innerText(), /Check the signature/, 'pages back to a message older than the newest page');
    assert.equal(await page.evaluate(() => { const box = document.querySelector('#preview-mine .markdown'); return box.scrollHeight > box.clientHeight && box.clientHeight < 130; }), true, 'your message is cut to a few lines');
    const chat = () => page.locator('#preview-text').innerText();
    assert.match(await chat(), /Bundle update 11/); assert.match(await chat(), /6 tools · bash ×6/); assert.match(await chat(), /Final line of the reply/);
    const tail = () => page.evaluate(() => { const host = $('picker-preview'), box = host.getBoundingClientRect(), end = document.querySelector('#preview-text .turn-answer').getBoundingClientRect(), head = $('preview-mine').getBoundingClientRect(); return {scrolls:host.scrollHeight > host.clientHeight, end:end.bottom <= box.bottom + 1, pinned:head.top >= box.top && head.bottom < box.bottom}; });
    assert.deepEqual(await tail(), {scrolls:true, end:true, pinned:true}, 'the preview ends at the last line with your message above it');
    assert.equal(await page.evaluate(() => thread.id), 'a', 'previewing does not open the thread'); await shot('recent-glimpse');
    await press('Control+l'); assert.equal(await page.evaluate(() => effectiveScope().scope), 'pickerPreview'); assert.match(await page.locator('#mode').innerText(), /PICKER PREVIEW/);
    const top = () => page.evaluate(() => $('picker-preview').scrollTop), end = await top();
    await press('k k'); const up = await top(); assert.ok(up < end); await press('j'); assert.ok(await top() > up); await press('Control+u'); assert.ok(await top() < up); await shot('preview-focused');
    const reading = await top(); await page.evaluate(() => renderPicker()); assert.equal(await top(), reading, 'a refresh keeps your reading position'); assert.equal(await page.evaluate(() => matches[selected].threadId), 'crew');
    assert.equal(await page.locator('#preview-text').getByText('Oldest request').count(), 0);
    await press('g g'); await page.locator('#preview-text').getByText('Oldest request').waitFor(); await press('Shift+G'); assert.ok(await page.evaluate(() => glimpseAtTail || $('picker-preview').scrollTop > 0));
    await press('Escape'); assert.equal(await page.evaluate(() => picker.open && document.activeElement.id), 'picker-list', 'Escape returns to the list');
    await press('/'); await page.keyboard.type('bundle'); await press('Control+l Control+h'); assert.equal(await page.locator('#picker-search').inputValue(), 'bundle'); assert.equal(await page.evaluate(() => document.activeElement.id), 'picker-list');
    await press('Escape');
    await visit('b'); await page.evaluate(() => { draft.value = 'Try the cache'; updateSend(); $('composer').requestSubmit($('send')); });
    await page.waitForFunction(() => sent.get('b'));
    await open('r t'); assert.equal(await ids(), 'b cap c a crew cap2', 'sending moves a thread to the top'); await shot('recent');
    await page.locator('#preview-text').getByText('Try the cache').waitFor();
    const layout = () => page.evaluate(() => {
      const bounds = id => $(id).getBoundingClientRect();
      const list = bounds('picker-results'), prompt = bounds('picker-prompt'), detail = bounds('picker-detail');
      return {promptBelow:list.bottom < prompt.top, side:list.right < detail.left && detail.top === list.top && detail.bottom === prompt.bottom,
        stacked:list.bottom < detail.top && detail.bottom < prompt.top, fits:$('picker').scrollHeight <= $('picker').clientHeight};
    });
    assert.deepEqual(await layout(), {promptBelow:true, side:true, stacked:false, fits:true});
    assert.equal(await page.locator('#picker-tabs').isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'picker-list', 'Recent opens in Normal');
    await press('j'); assert.equal(await page.evaluate(() => selected), 1); await press('k'); assert.equal(await page.evaluate(() => selected), 0);
    assert.equal(await page.locator('#picker-search').inputValue(), '');
    await press('/'); await page.keyboard.type('rls');
    assert.equal(await ids(), 'cap', 'placeholder text does not produce false matches');
    assert.equal(await page.locator('#picker-list mark').allTextContents().then(chars => chars.join('')), 'Rls');
    await page.locator('#preview-text').getByText('Ship on Friday').waitFor();
    await shot('filtered');
    await press('Control+/'); await page.locator('#picker-help').waitFor(); await shot('help');
    await press('Escape'); assert.equal(await page.evaluate(() => document.activeElement === search), true);
    await press('Control+g ? j Enter'); await page.waitForFunction(() => collection === 'captains' && !pickerLoading);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'picker-list');
    await press('Control+PageUp'); await page.waitForFunction(() => !pickerLoading);
    assert.equal(await page.locator('#picker-search').inputValue(), 'rls');
    await press('i'); await page.keyboard.type('?'); assert.equal(await page.locator('#picker-search').inputValue(), '?');
    await press('Escape Escape');
    await open('r c'); assert.equal(await ids(), 'cap cap2'); assert.equal(await page.evaluate(() => document.activeElement.id), 'picker-list', 'Captains opens in Normal'); await press('j'); assert.equal(await page.evaluate(() => selected), 1); await press('k'); await checkAges(); await shot('captains'); await press('Escape');

    await page.evaluate(() => traverseHistory(-2)); await at('cap');
    await open('r v'); assert.equal(await ids(), 'b a cap c ', 'the stack ends at the empty start view'); assert.deepEqual((await slots()).slice(0, 4), ['+2', '+1', '●', '−1']);
    assert.equal(await page.evaluate(() => matches[selected].threadId), 'cap'); await shot('view-stack');
    const depth = await page.evaluate(() => history.length);
    await press('ArrowDown Enter'); await at('c'); assert.equal(await page.evaluate(() => history.length), depth);
    await open('r v'); await press('ArrowUp ArrowUp ArrowUp Enter'); await at('b'); assert.equal(await page.evaluate(() => history.length), depth, 'jumping keeps the stack');
    await open('r v'); await press('Enter'); await at('b'); assert.equal(await page.evaluate(() => document.activeElement.id), 'conversation');

    await open('h'); assert.match(await page.locator('#preview-title').innerText(), /No marks yet/); await press('Escape');
    for (const id of ['a', 'b', 'cap', 'c']) { await visit(id); await press('Space a'); }
    await press('Space a'); assert.equal(await page.evaluate(() => pins.join(' ')), 'a b cap c', 'marking twice adds nothing');
    await open('h'); assert.equal(await page.evaluate(() => document.activeElement.id), 'picker-list'); assert.deepEqual(await slots(), ['1', '2', '3', '4']); await shot('marks');
    await press('Shift+J'); assert.equal(await ids(), 'b a cap c');
    await press('d d'); assert.equal(await ids(), 'b cap c');
    await press('j p'); assert.equal(await ids(), 'b cap c a');
    await press('g g d d Shift+P'); assert.equal(await ids(), 'b cap c a');
    await press('d d u'); assert.equal(await ids(), 'b cap c a');
    await press('G Shift+K'); assert.equal(await ids(), 'b cap a c');
    await page.locator('#mark-actions [data-mark=cut]').click(); assert.equal(await ids(), 'b cap c'); await press('u');
    await press('i'); await page.keyboard.type('build'); assert.equal(await ids(), 'b'); await press('Control+g Shift+J'); assert.equal(await page.evaluate(() => pins.join(' ')), 'b cap a c', 'a filtered list does not reorder');
    await press('Escape'); await load();
    assert.equal(await page.evaluate(() => pins.join(' ')), 'b cap a c', 'marks survive a reload');
    await page.locator('#navigator').focus(); await press('Space 2'); await at('cap');
    await open('r t'); assert.equal((await ids()).split(' ').slice(0, 3).join(' '), 'b cap c', 'sent times survive a reload'); await press('Escape');
    await page.evaluate(() => { pins = [...pins, 'missing']; }); await open('h'); await press('G Enter');
    assert.match(await page.locator('#preview-text').innerText(), /no longer available/); assert.equal(await page.evaluate(() => picker.open), true); await press('Escape');
    await page.setViewportSize({width:390, height:760}); await open('h'); await shot('marks-narrow');
    assert.deepEqual(await layout(), {promptBelow:true, side:false, stacked:true, fits:true});
    assert.equal(await page.evaluate(() => $('picker').scrollWidth <= $('picker').clientWidth), true); await press('Escape');
    assert.deepEqual(errors, []);
    console.log('PASS picker views: recent by your message, Captain filter and icons, view stack position and jumps, marks edit, undo, reload, missing threads and narrow layout');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
