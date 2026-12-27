'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

if (process.env.USAGE_FIXTURE) {
  const upstream = globalThis.fetch, model = (id, name, billing, route = 'member_seat') => ({id, name, billing, route, reasoningModes:[], fast:false, pro:false, ultrafast:false});
  const tokens = total => ({inputTokens:total, outputTokens:0, cacheReadTokens:0, cacheWriteTokens:0});
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    if (url.hostname !== 'api.capy.ai') return upstream(input, init);
    const route = url.pathname.slice('/api/v1/'.length), denied = process.env.USAGE_FIXTURE === 'denied';
    if (denied && /^(usage|docks)/.test(route)) return Response.json({}, {status:403});
    const replies = {
      projects:{items:[{id:'p1', name:'Fixture'}]}, captains:{items:[], cursor:null}, folders:{items:[], cursor:null},
      threads:{items:[{id:'t1', projectId:'p1', title:'Fixture thread', status:'idle', hasUnreads:false}], cursor:null},
      models:{items:[model('anthropic/claude-opus-5-6', 'Claude Opus 5.6', 'Claude subscription'), model('openai/gpt-6.2-sol', 'GPT-6.2 Sol', 'ChatGPT subscription'), model('openai/gpt-6-luna', 'GPT-6 Luna', 'GitHub Copilot')], default:{modelId:'anthropic/claude-opus-5-6'}},
      'usage/balance':{remainingDollars:62.4, grantedDollars:100, unlimited:false, resetsAt:'2027-01-01T12:00:00Z', included:[{feature:'machine_minutes', unit:'minutes', granted:150000, used:139500, remaining:10500, resetsAt:'2027-01-01T12:00:00Z'}, {feature:'review_credits', unit:'credits', granted:1250, used:400, remaining:850, resetsAt:'2027-01-01T12:00:00Z'}]},
      usage:{from:'2026-12-01T12:00:00Z', to:'2026-12-24T12:00:00Z', totals:{billedDollars:41.7, llmDollars:37.6, vmDollars:3.1, imageDollars:1}, models:[{model:'a', label:'Claude Opus 5.6', tokens:tokens(81200000)}, {model:'b', label:'GPT-6.2 Sol', tokens:tokens(22400000)}]},
      docks:{docks:[{id:'d1', name:'studio-mac', online:true}]}
    };
    if (replies[route]) return Response.json(replies[route]);
    if (route.endsWith('/messages')) return Response.json({items:[], cursor:null, beforeCursor:null});
    if (route.endsWith('/stream')) return new Response('', {status:404});
    return Response.json({id:route.split('/').at(-1), lastModelId:null, hasUnreads:false});
  };
  return;
}

const {chromium} = require('playwright-core');
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2];
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  async function session(kind, run) {
    const port = 6000 + Math.floor(Math.random() * 400), base = 'http://127.0.0.1:' + port + '/', data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-usage-')), bin = path.join(data, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'claude'), '#!' + process.execPath + `
console.log(JSON.stringify({result:'Current session: 35% used · 3h 14m of 5h · resets Dec 24 at 6pm (UTC)\\nCurrent week (all models): 92% used · day 3 of 7 · resets Dec 28 at 9am (UTC)\\nCurrent week (Fable): 40% used · resets Dec 28 at 9am (UTC)'}));`, {mode:0o755});
    fs.writeFileSync(path.join(bin, 'codex'), '#!' + process.execPath + `
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const {id, method} = JSON.parse(line);
  if (method === 'initialize') console.log(JSON.stringify({id, result:{}}));
  if (method === 'account/rateLimits/read') console.log(JSON.stringify({id, result:{rateLimits:{primary:{usedPercent:28, windowDurationMins:300, resetsAt:1798761600}, secondary:{usedPercent:59, windowDurationMins:10080, resetsAt:1799193600}}}}));
});`, {mode:0o755});
    const demo = kind === 'demo';
    const host = spawn(process.execPath, [...(demo ? [] : ['-r', __filename]), path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, demo ? '--demo' : '--live'], {stdio:['ignore','ignore','inherit'], env:{...process.env, PATH:bin + path.delimiter + process.env.PATH, USAGE_FIXTURE:demo ? '' : kind, CAPY_API_KEY:demo ? '' : 'capy_' + 'x'.repeat(43)}});
    try {
      for (let i = 0; ; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} assert(i < 100, 'Web host did not start.'); await new Promise(resolve => setTimeout(resolve, 100)); }
      const page = await browser.newPage({viewport:{width:1280, height:800}}), errors = [];
      page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message));
      await page.goto(base);
      await page.waitForFunction(() => typeof keyReady !== 'undefined' && keyReady && document.querySelector('#threads button[data-id]') && historyIndex >= 0 && !navigating);
      const open = async () => { for (const key of ['Space', 'v', 'u']) await page.keyboard.press(key); await page.waitForFunction(() => $('usage').open && $('usage-status').textContent.startsWith('Updated')); };
      const rows = () => page.evaluate(() => [...document.querySelectorAll('.usage-line')].map(line => [line.querySelector('.usage-label').textContent, line.querySelector('.usage-amount').textContent, line.querySelector('.usage-gauge').dataset.unknown === 'true' ? null : Math.round(parseFloat(line.querySelector('.usage-gauge > i').style.width))]));
      const drawn = () => page.evaluate(() => {
        const lines = [...document.querySelectorAll('.usage-line')], boxes = [...document.querySelectorAll('#usage-board :is(h3,h4,p,.usage-label,.usage-amount,.usage-line > .usage-note)')].filter(node => node.textContent).map(node => [node.textContent, node.getBoundingClientRect()]);
        const overlaps = boxes.flatMap(([name, a], index) => boxes.slice(index + 1).filter(([, b]) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1).map(([other]) => name + ' / ' + other));
        const uneven = [...document.querySelectorAll('#usage-board section')].filter(section => new Set([...section.querySelectorAll('.usage-gauge')].map(bar => Math.round(bar.getBoundingClientRect().width))).size > 1).length;
        return {overlaps, uneven, filledUnknown:lines.filter(line => line.querySelector('[data-unknown=true] > i')?.getBoundingClientRect().width > 0).length};
      });
      const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
      await run({page, open, rows, drawn, shot});
      assert.deepEqual(errors, []);
      await page.close();
    } finally { host.kill(); fs.rmSync(data, {recursive:true, force:true}); }
  }
  try {
    await session('full', async ({page, open, rows, drawn, shot}) => {
      await page.evaluate(() => focusWindow('navigator'));
      const before = await page.evaluateHandle(() => document.activeElement);
      await open();
      const all = await rows(), seen = [...all.slice(0, 6), ...all.slice(8), ...all.slice(6, 8)];
      assert.deepEqual(seen.slice(0, 9), [['5h','65% left',65], ['week','8% left!',8], ['Fable week','60% left',60], ['5h','72% left',72], ['week','41% left',41], ['limit','unknown',null], ['credits','$62.40 of $100.00 left',62], ['machine minutes','11K of 150K left!',7], ['review credits','850 of 1,250 left',68]]);
      assert.deepEqual(seen.slice(9, 11).map(row => row[0]), ['RAM','disk']);
      assert.ok(seen.slice(9, 11).every(row => row[1].replace('!', '') === row[2] + '% used' && row[2] > 0), 'This computer is measured');
      assert.deepEqual(seen.slice(11, 15), [['RAM','unknown',null], ['disk','unknown',null], ['RAM','unknown',null], ['disk','unknown',null]]);
      assert.deepEqual(seen.slice(15), [['Claude Opus 5.6','78% · 81.2M tokens',78], ['GPT-6.2 Sol','22% · 22.4M tokens',22]]);
      assert.match(await page.locator('#usage-board').innerText(), /machines \$3\.10/);
      assert.deepEqual(await drawn(), {overlaps:[], uneven:0, filledUnknown:0});
      await shot('usage');
      await page.keyboard.press('r'); await page.waitForFunction(() => $('usage-status').textContent.startsWith('Updated'));
      for (const width of [820, 390]) {
        await page.setViewportSize({width, height:800});
        assert.ok(await page.evaluate(() => $('usage-board').scrollWidth <= $('usage-board').clientWidth), 'Fits at ' + width);
        assert.deepEqual(await drawn(), {overlaps:[], uneven:0, filledUnknown:0});
        await shot('usage-' + width);
      }
      await page.keyboard.press('G'); assert.ok(await page.evaluate(() => $('usage-board').scrollTop > 0));
      await page.evaluate(() => usageView.render()); assert.ok(await page.evaluate(() => $('usage-board').scrollTop > 0), 'Refreshing keeps the scroll position');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(node => !$('usage').open && document.activeElement === node, before), true, 'Escape returns to where you were');
      await page.waitForFunction(() => usageView.timer === null);
      await page.setViewportSize({width:1280, height:800});
      await page.locator('#workspace-actions > summary').click(); await page.locator('#open-usage').click();
      await page.waitForFunction(() => $('usage').open);
    });
    await session('denied', async ({page, open, rows}) => {
      await open();
      assert.deepEqual((await rows()).slice(6, 9), [['credits','unknown',null], ['machine minutes','unknown',null], ['review credits','unknown',null]]);
      assert.match(await page.locator('#usage-board').innerText(), /whole-organization access/);
    });
    await session('demo', async ({page, open, rows}) => {
      await open();
      assert.deepEqual((await rows()).slice(0, 3).map(row => row[1]), ['unknown','unknown','unknown']);
      assert.match(await page.locator('#usage-board').innerText(), /Connect live/);
    });
    console.log('PASS usage: shortcut and button, subscriptions, cloud, devices, models, refresh, denied key, demo, scroll, focus and narrow widths');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
