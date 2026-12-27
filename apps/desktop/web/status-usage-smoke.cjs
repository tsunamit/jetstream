'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

if (process.env.STATUS_USAGE_FIXTURE) {
  const upstream = globalThis.fetch;
  const threads = [
    {id:'credits', title:'Billed to credits', lastModelId:'anthropic/claude-opus-5-6', dock:'dock_1'},
    {id:'seat', title:'Billed to a subscription', lastModelId:'openai/gpt-6.2-sol'},
    {id:'claude', title:'Billed to Claude', lastModelId:'anthropic/claude-sonnet-5-6'},
    {id:'blank', title:'No model yet', lastModelId:null}
  ].map(item => ({...item, projectId:'p1', status:'idle', hasUnreads:false}));
  const captain = {id:'lead', name:'Release Captain', projectId:'p1', status:'idle', lastModelId:'openai/gpt-6.2-sol'};
  const history = new Map([...threads, captain].map(item => [item.id, item.lastModelId ? [{id:item.id + '-1', source:'user', text:'Start', createdAt:'2026-12-24T00:00:00Z'}, {id:item.id + '-2', source:'assistant', text:'Done.', model:item.lastModelId, createdAt:'2026-12-24T00:01:00Z'}] : []]));
  const streams = new Map();
  globalThis.modelsDown = () => require('node:fs').existsSync(process.env.STATUS_USAGE_FIXTURE);
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.hostname !== 'api.capy.ai') return upstream(input, init);
    const route = url.pathname.slice('/api/v1/'.length), json = value => Response.json(value);
    if (route === 'projects') return json({items:[{id:'p1', name:'Fixture'}]});
    if (route === 'captains') return json({items:[captain], cursor:null});
    if (route === 'folders') return json({items:[], cursor:null});
    if (route === 'threads') return json({items:threads, cursor:null});
    if (route === 'models') return globalThis.modelsDown?.() ? Response.json({}, {status:503}) : json({items:[
      {id:'anthropic/claude-opus-5-6', name:'Claude Opus 5.6', billing:'Capy API', route:'capy', reasoningModes:['medium','high'], fast:true, pro:false, ultrafast:false},
      {id:'anthropic/claude-sonnet-5-6', name:'Claude Sonnet 5.6', billing:'Claude subscription', route:'member_seat', reasoningModes:['high'], fast:false, pro:false, ultrafast:false},
      {id:'openai/gpt-6.2-sol', name:'GPT-6.2 Sol', billing:'ChatGPT subscription', route:'member_seat', reasoningModes:['low','high'], fast:false, pro:false, ultrafast:false}
    ], default:{modelId:'anthropic/claude-opus-5-6'}});
    if (route === 'usage/balance') return json({remainingDollars:62.4, grantedDollars:100, unlimited:false, resetsAt:'2027-01-01T00:00:00Z'});
    if (route === 'docks') return json({docks:[{id:'dock_1', name:'studio-mac', online:true}]});
    const [, id, action] = route.split('/');
    if (action === 'messages') return json({items:history.get(id), cursor:null, beforeCursor:null});
    if (action === 'stream') return new Response(new ReadableStream({start(controller) {
      streams.set(id, controller);
      init.signal?.addEventListener('abort', () => { streams.delete(id); try { controller.close(); } catch {} });
    }}), {headers:{'Content-Type':'text/event-stream'}});
    if (action === 'message') {
      const body = JSON.parse(init.body), user = {id:'01JAAAAAAAAAAAAAAAAAAAAAA1', source:'user', text:body.text, clientKey:body.clientKey, createdAt:new Date().toISOString()};
      const reply = {id:'01JAAAAAAAAAAAAAAAAAAAAAA2', source:'assistant', text:'Switched.', model:body.model.modelId, createdAt:new Date().toISOString()};
      history.get(id).push(user, reply);
      setTimeout(() => { for (const item of [user, reply]) streams.get(id)?.enqueue(new TextEncoder().encode('id: ' + item.id + '\nevent: transcript\ndata: ' + JSON.stringify(item) + '\n\n')); }, 300);
      return json({id:user.id, deduped:false});
    }
    const item = [...threads, captain].find(row => row.id === id);
    return item ? json(item) : Response.json({}, {status:404});
  };
  return;
}

const {chromium} = require('playwright-core');
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2];
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const port = 5500 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/';
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-facts-'));
  const bin = path.join(data, 'bin'); fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'codex'), '#!' + process.execPath + `
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const {id, method} = JSON.parse(line);
  if (method === 'initialize') console.log(JSON.stringify({id, result:{}}));
  if (method === 'account/rateLimits/read') console.log(JSON.stringify({id, result:{rateLimits:{primary:{usedPercent:28, windowDurationMins:300, resetsAt:1798761600}, secondary:{usedPercent:59, windowDurationMins:10080, resetsAt:1799193600}}}}));
});`, {mode:0o755});
  fs.writeFileSync(path.join(bin, 'claude'), '#!' + process.execPath + `
console.log(JSON.stringify({result:'Current session: 35% used · 3h 14m of 5h · resets Dec 24 at 6pm (UTC)\\nCurrent week (all models): 92% used · day 3 of 7 · resets Dec 28 at 9am (UTC)'}));`, {mode:0o755});
  const host = spawn(process.execPath, ['-r', __filename, path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--live'], {stdio:['ignore','ignore','inherit'], env:{...process.env, PATH:bin + path.delimiter + process.env.PATH, STATUS_USAGE_FIXTURE:path.join(data, 'models-down'), CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; ; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} assert(i < 100, 'Web host did not start.'); await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1280, height:800}}), errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && workTree.state.data.threads.length === 4 && historyIndex >= 0 && !navigating);
    const open = id => page.evaluate(value => openThread([...workTree.state.data.threads, ...workTree.state.data.captains].find(item => item.id === value), {focus:'conversation'}), id);
    await page.evaluate(() => { window.statusFacts = () => [...document.querySelectorAll('#status-model, #status-device')].map(node => node.innerText.replace(/\s+/g, ' ').trim()); });
    const facts = async (...expected) => {
      try { await page.waitForFunction(value => JSON.stringify(statusFacts()) === value, JSON.stringify(expected)); }
      catch { assert.deepEqual(await page.evaluate(() => statusFacts()), expected); }
    };
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const picker = () => page.waitForFunction(() => $('create-picker').open && !newThread.picker.status().loading && newThread.picker.rows.length);
    const keys = async (...names) => { for (const name of names) await page.keyboard.press(name); };
    const selected = () => page.locator('#create-results [aria-selected=true] span').first().innerText();
    await open('seat');
    await facts('GPT-6.2 Sol · strength ? 5h 72% wk 41% left', 'device ?');
    await shot('codex');
    await open('claude');
    await facts('Sonnet 5.6 · strength ? 5h 65% wk 8% left!', 'device ?');
    assert.deepEqual(await page.locator('.usage-meter').evaluateAll(nodes => nodes.map(node => [node.dataset.low, node.querySelector('.usage-bar > i').style.width])), [['false','65%'], ['true','8%']]);
    assert.match(await page.locator('#status-model').getAttribute('aria-label'), /Claude Sonnet 5\.6, strength unknown\. Claude subscription: 5h 65% left, week 8% left/);
    await shot('claude');
    await open('blank');
    await facts('model ? usage ?', 'device ?');
    await open('credits');
    await facts('Opus 5.6 · strength ? $62 left', 'dock studio-mac');
    await page.evaluate(() => insertDraft());
    await page.locator('#status-model').click();
    await picker();
    assert.match(await page.locator('#create-picker-title').innerText(), /next message to this thread/);
    assert.match(await page.locator('#create-preview').innerText(), /Keep current model[\s\S]*Last used: Claude Opus 5\.6/);
    assert.match(await page.locator('#usage-now').innerText(), /\$62\.40 of \$100 left/);
    await shot('details');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => composer.focused()), true, 'Closing the details returns to the reply');
    await page.evaluate(() => $('conversation').focus());
    await keys('Space', 't', 'm'); await picker();
    await page.keyboard.type('gpt low'); await keys('Escape');
    assert.equal(await page.evaluate(() => conversationControls.choices.size), 0, 'Esc changes nothing');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'conversation', 'Esc returns to the chat');
    await keys('Space', 't', 'm'); await picker();
    await page.keyboard.type('opus hi'); await keys('Control+n');
    assert.equal(await selected(), 'Claude Opus 5.6 · high · fast');
    await shot('picked');
    await keys('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'conversation', 'A pick returns to the chat');
    await facts('next: Opus 5.6 · high · fast $62 left', 'dock studio-mac');
    await page.evaluate(() => { draft.value = 'Use more effort'; updateSend(); });
    await shot('credits-next');
    await page.locator('#send').click();
    await facts('Opus 5.6 · high · fast $62 left', 'dock studio-mac');
    await page.waitForFunction(() => $('entries').textContent.includes('Switched.'));
    await facts('Opus 5.6 · high · fast $62 left', 'dock studio-mac');
    await open('lead');
    await page.evaluate(() => { insertDraft(); normalDraft(); });
    await keys('Space', 't', 'm'); await picker();
    assert.match(await page.locator('#create-picker-title').innerText(), /this Captain/);
    await page.keyboard.type('sonnet high'); await keys('Enter');
    assert.deepEqual(await page.evaluate(() => conversationControls.choices.get('lead')), {modelId:'anthropic/claude-sonnet-5-6', reasoningMode:'high'});
    assert.equal(await page.evaluate(() => composer.focused()), true, 'A pick returns to the reply');
    await keys('Space', 't', 'm'); await picker();
    assert.equal(await selected(), 'Claude Sonnet 5.6 · high', 'The picker opens on the saved choice');
    await page.keyboard.type('keep'); await keys('Enter');
    assert.equal(await page.evaluate(() => conversationControls.choices.has('lead')), false, 'Keep current model clears the choice');
    await page.evaluate(() => { conversationControls.choices.set('lead', {modelId:'retired'}); void conversationControls.open(); }); await picker();
    assert.match(await page.locator('#create-preview').innerText(), /retired, is no longer available/);
    await open('seat');
    assert.equal(await page.evaluate(() => $('create-picker').open), false, 'Opening another thread closes the picker');
    await page.evaluate(() => { conversationControls.choices.delete('lead'); });
    fs.writeFileSync(path.join(data, 'models-down'), '');
    await page.evaluate(() => { conversationControls.catalog = []; void conversationControls.open(); });
    await page.waitForFunction(() => $('create-picker-count').textContent === 'Unavailable');
    assert.match(await page.locator('#create-preview').innerText(), /503[\s\S]*Your choice is unchanged/);
    await keys('Enter');
    assert.equal(await page.evaluate(() => $('create-picker').open), true, 'Nothing can be picked without a model list');
    await keys('Escape');
    fs.rmSync(path.join(data, 'models-down'));
    await page.evaluate(() => conversationControls.open()); await keys('Escape');
    await keys('Space', 't', 'n'); await keys('Escape'); await keys('Space', 't', 'm');
    await page.waitForFunction(() => $('create-picker').open && newThread.ready);
    assert.equal(await page.locator('#usage-now').isVisible(), false, 'Usage stays out of the new-thread picker');
    await keys('Escape'); await page.evaluate(() => newThread.close());
    const narrow = {credits:'Opus 5.6 $62 left', claude:'Sonnet 5.6 wk 8% left!'};
    for (const id of ['credits', 'claude']) for (const width of [1600, 1280, 820, 390]) {
      await open(id);
      await page.setViewportSize({width, height:800});
      await page.waitForTimeout(300);
      const layout = await page.evaluate(() => {
        const line = $('statusline').getBoundingClientRect(), visible = [...$('statusline').children].filter(node => node.getClientRects().length && node.textContent);
        return {fits:visible.every(node => { const r = node.getBoundingClientRect(); return r.left >= line.left && r.right <= line.right + 1 && r.top >= line.top && r.bottom <= line.bottom + 1 && (node.id === 'status-context' || node.scrollWidth <= node.clientWidth + 1); }), height:line.height, context:$('status-context').getBoundingClientRect().width, device:$('status-device').getClientRects().length > 0};
      });
      console.log(id, width, JSON.stringify(layout));
      assert.ok(layout.fits, id + ' status line fits at ' + width);
      assert.equal(layout.device, width > 600);
      if (width >= 1280) assert.ok(layout.height < 30, id + ' status line stays on one row at ' + width);
      if (width === 390) assert.equal(await page.evaluate(() => $('status-model').innerText.replace(/\s+/g, ' ').trim()), narrow[id]);
      await shot(id + '-' + width);
    }
    await page.locator('#status-model').click();
    await picker();
    assert.ok(await page.evaluate(() => { const r = $('create-picker').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && $('create-picker').scrollHeight <= $('create-picker').clientHeight; }), 'Details fit at 390x800');
    await page.setViewportSize({width:640, height:600});
    assert.ok(await page.evaluate(() => { const r = $('create-picker').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && $('create-picker').scrollHeight <= $('create-picker').clientHeight; }), 'Details fit at the smallest window size');
    await shot('details-640');
    await page.setViewportSize({width:390, height:800});
    await shot('details-390');
    assert.deepEqual(errors, []);
    console.log('PASS status usage: model, strength, meters, low limit, credits, dock, unknown states, details, existing thread and Captain model picks, send and narrow widths');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
