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
  const history = new Map(threads.map(item => [item.id, item.lastModelId ? [{id:item.id + '-1', source:'user', text:'Start', createdAt:'2026-12-24T00:00:00Z'}, {id:item.id + '-2', source:'assistant', text:'Done.', model:item.lastModelId, createdAt:'2026-12-24T00:01:00Z'}] : []]));
  const streams = new Map();
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.hostname !== 'api.capy.ai') return upstream(input, init);
    const route = url.pathname.slice('/api/v1/'.length), json = value => Response.json(value);
    if (route === 'projects') return json({items:[{id:'p1', name:'Fixture'}]});
    if (route === 'captains' || route === 'folders') return json({items:[], cursor:null});
    if (route === 'threads') return json({items:threads, cursor:null});
    if (route === 'models') return json({items:[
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
      init.signal?.addEventListener('abort', () => { try { controller.close(); } catch {} });
    }}), {headers:{'Content-Type':'text/event-stream'}});
    if (action === 'message') {
      const body = JSON.parse(init.body), user = {id:'01JAAAAAAAAAAAAAAAAAAAAAA1', source:'user', text:body.text, clientKey:body.clientKey, createdAt:new Date().toISOString()};
      const reply = {id:'01JAAAAAAAAAAAAAAAAAAAAAA2', source:'assistant', text:'Switched.', model:body.model.modelId, createdAt:new Date().toISOString()};
      history.get(id).push(user, reply);
      setTimeout(() => { for (const item of [user, reply]) streams.get(id)?.enqueue(new TextEncoder().encode('id: ' + item.id + '\nevent: transcript\ndata: ' + JSON.stringify(item) + '\n\n')); }, 300);
      return json({id:user.id, deduped:false});
    }
    const item = threads.find(row => row.id === id);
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
  const host = spawn(process.execPath, ['-r', __filename, path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--live'], {stdio:['ignore','ignore','inherit'], env:{...process.env, PATH:bin + path.delimiter + process.env.PATH, STATUS_USAGE_FIXTURE:'1', CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    for (let i = 0; ; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} assert(i < 100, 'Web host did not start.'); await new Promise(resolve => setTimeout(resolve, 100)); }
    const page = await browser.newPage({viewport:{width:1280, height:800}}), errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && workTree.state.data.threads.length === 4 && historyIndex >= 0 && !navigating);
    const open = id => page.evaluate(value => openThread(workTree.state.data.threads.find(item => item.id === value), {focus:'conversation'}), id);
    await page.evaluate(() => { window.statusFacts = () => [...document.querySelectorAll('#status-model, #status-device')].map(node => node.innerText.replace(/\s+/g, ' ').trim()); });
    const facts = async (...expected) => {
      try { await page.waitForFunction(value => JSON.stringify(statusFacts()) === value, JSON.stringify(expected)); }
      catch { assert.deepEqual(await page.evaluate(() => statusFacts()), expected); }
    };
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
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
    await page.waitForFunction(() => !$('model-apply').disabled);
    assert.match(await page.locator('#usage-now').innerText(), /\$62\.40 of \$100 left/);
    await shot('details');
    await page.locator('#model-close').click();
    assert.equal(await page.evaluate(() => composer.focused()), true, 'Closing the details returns to the reply');
    await page.evaluate(() => $('conversation').focus());
    await page.keyboard.press('Space'); await page.keyboard.press('t'); await page.keyboard.press('m');
    await page.waitForFunction(() => $('conversation-settings').open && !$('model-apply').disabled);
    await page.locator('#reply-model').selectOption('anthropic/claude-opus-5-6');
    await page.locator('#reply-reasoning').selectOption('high');
    await page.locator('#reply-modes [data-mode="fast"]').check();
    await page.locator('#model-apply').click();
    await facts('next: Opus 5.6 · high · fast $62 left', 'dock studio-mac');
    await page.evaluate(() => { draft.value = 'Use more effort'; updateSend(); });
    await shot('credits-next');
    await page.locator('#send').click();
    await facts('Opus 5.6 · high · fast $62 left', 'dock studio-mac');
    await page.waitForFunction(() => $('entries').textContent.includes('Switched.'));
    await facts('Opus 5.6 · high · fast $62 left', 'dock studio-mac');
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
    await page.waitForFunction(() => $('conversation-settings').open && !$('model-apply').disabled);
    assert.ok(await page.evaluate(() => { const r = $('conversation-settings').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), 'Details fit at 390');
    await shot('details-390');
    assert.deepEqual(errors, []);
    console.log('PASS status usage: model, strength, meters, low limit, credits, dock, unknown states, details, next-message choice, send and narrow widths');
  } finally { await browser.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
