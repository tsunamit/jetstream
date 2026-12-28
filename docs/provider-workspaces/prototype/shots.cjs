'use strict';
const {spawn} = require('node:child_process');
const fs = require('node:fs'), net = require('node:net'), os = require('node:os'), path = require('node:path');
const app = path.resolve(__dirname, '../../../apps/desktop'), out = path.resolve(__dirname, '../screens');
const {chromium} = require(path.join(app, 'node_modules/playwright-core'));
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
const only = process.argv.slice(2), wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const ago = minutes => new Date(Date.now() - minutes * 60000).toISOString();
const home = '/Users/ryan', code = home + '/code';
const local = [
  ['codex_focus', 'Fix focus after closing a picker', code + '/jetstream', 3, 'After I close a picker, my keys go nowhere. Fix the focus.', []],
  ['claude_focus', 'Review the focus fix', code + '/jetstream', 5, 'Is picker.js the only place where we lose focus?', []],
  ['codex_board', 'Move threads with the board keys', code + '/jetstream-board', 140, null, [['user', 'Let me move a thread between board columns with the keyboard.'], ['assistant', 'Done. Shift and an arrow key moves the thread.']]],
  ['claude_docs', 'Explain the settings file', code + '/jetstream', 200, null, [['user', 'Write a short guide to the settings file.'], ['assistant', 'The guide covers every setting, with one example each.']]],
  ['codex_errors', 'Shorten the error messages', code + '/jetstream', 48, null, [['user', 'Make the error messages shorter and clearer.'], ['assistant', 'I rewrote 14 messages. Each one now says what happened and what to do next.']]],
  ['claude_offline', 'Add offline mode', code + '/harmonize', 9, 'Add offline mode', []],
  ['codex_midi', 'Fix MIDI import timing', code + '/harmonize', 75, null, [['user', 'Imported MIDI files drift by a few milliseconds. Fix it.'], ['assistant', 'Fixed. The import now reads the tempo changes in the file.']]],
  ['grok_tools', 'Update the tools', home + '/dotfiles', 15, 'Update the tools', []]
];
const signedOut = [['user', 'Is picker.js the only place where we lose focus?'], ['assistant', 'No, there are two places:\n\n1. The picker closes without giving focus back.\n2. A refresh of the sidebar replaces the row that had focus.\n\nThe first one is fixed. The second one is still open.']];
function seed(data, env) {
  const rows = env.CLAUDE_SIGNED_OUT ? local.map(row => row[0] === 'claude_focus' ? [...row.slice(0, 4), null, signedOut] : row) : local;
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({version:1, notifications:{banners:false}}));
  const folder = path.join(data, 'agents');
  fs.mkdirSync(folder, {recursive:true});
  fs.writeFileSync(path.join(folder, 'threads.json'), JSON.stringify(rows.map(([id, title, cwd, minutes, , said]) => ({id, agent:id.split('_')[0], sessionId:null, cwd, title, status:'idle', createdAt:ago(minutes + 60), lastActivityAt:ago(minutes), model:null, lastModelId:{codex:'gpt-6-sol', claude:'claude-opus-5-6', grok:'grok-build'}[id.split('_')[0]], count:said.length, replies:said.length, read:said.length}))));
  for (const [id, , , minutes, , said] of rows) fs.writeFileSync(path.join(folder, id + '.jsonl'), said.map(([source, text], index) => JSON.stringify({id:id + index, source, text, createdAt:ago(minutes + 2 - index)}) + '\n').join(''));
}
const port = () => new Promise(resolve => { const probe = net.createServer().listen(0, '127.0.0.1', () => { const {port:value} = probe.address(); probe.close(() => resolve(value)); }); });

async function shoot(browser, name, {width = 1200, height = 750, env = {}, mock = 'single', run}) {
  if (only.length && !only.some(part => name.includes(part))) return;
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-proposal-')), at = await port();
  seed(data, env);
  const host = spawn(process.execPath, ['-r', path.join(__dirname, 'fixture.cjs'), path.join(app, 'web/server.cjs'), '--port=' + at, '--data=' + data, '--live'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, HOME:home, ...env, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  const context = await browser.newContext({viewport:{width, height}, deviceScaleFactor:2, timezoneId:'America/Los_Angeles'});
  try {
    for (let i = 0; ; i++) { try { if ((await fetch('http://127.0.0.1:' + at + '/healthz')).ok) break; } catch {} if (i > 100) throw Error('The web host did not start.'); await wait(100); }
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + at + '/');
    await page.waitForFunction(() => typeof workTree !== 'undefined' && keyReady && workTree.state.data.threads.length === 15);
    await page.evaluate(async rows => { for (const [id, , , , text] of rows) await client.send(id, text, crypto.randomUUID()); }, local.filter(([id, , , , text]) => text && !(env.CLAUDE_SIGNED_OUT && id.startsWith('claude')) && !(env.GROK_MISSING && id.startsWith('grok'))));
    await page.addStyleTag({content:fs.readFileSync(path.join(__dirname, 'mock.css'), 'utf8')});
    if (mock) await page.evaluate('globalThis.proposalMode = ' + JSON.stringify(mock) + ';' + fs.readFileSync(path.join(__dirname, 'mock.js'), 'utf8'));
    const open = async id => {
      await page.evaluate(id => openThread(knownContext(id), {projectId:knownContext(id).projectId, focus:'conversation'}), id);
      await page.waitForFunction(id => thread?.id === id && !messageBusy && messageState.started, id);
      await wait(700);
    };
    await page.evaluate(() => workTree.refresh(true));
    await run(page, open);
    await wait(600);
    await page.evaluate(() => { document.getElementById('toast').hidePopover?.(); globalThis.proposal?.paint(); });
    fs.mkdirSync(out, {recursive:true});
    await page.screenshot({path:path.join(out, name + '.png')});
    if (errors.length) throw Error(name + ': ' + errors.join('\n'));
    console.log(name);
  } finally { await context.close(); host.kill(); await wait(200); fs.rmSync(data, {recursive:true, force:true}); }
}

(async () => {
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try { for (const [name, options] of Object.entries(require('./screens.cjs'))) await shoot(browser, name, options); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
