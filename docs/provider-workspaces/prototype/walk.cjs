'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), net = require('node:net'), path = require('node:path');
const {start} = require('./serve.cjs');
const app = path.resolve(__dirname, '../../../apps/desktop');
const {chromium} = require(path.join(app, 'node_modules/playwright-core'));
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const port = () => new Promise(resolve => { const probe = net.createServer().listen(0, '127.0.0.1', () => { const {port:value} = probe.address(); probe.close(() => resolve(value)); }); });

async function launch({scene, env, width = 1200, height = 750} = {}) {
  const at = await port(), stop = start({port:at, scene, env}), browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  const context = await browser.newContext({viewport:{width, height}, deviceScaleFactor:2, timezoneId:'America/Los_Angeles'}), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.stack));
  for (let i = 0; ; i++) { try { if ((await fetch('http://127.0.0.1:' + at + '/healthz')).ok) break; } catch {} if (i > 100) throw Error('The prototype did not start.'); await wait(100); }
  await page.goto('http://127.0.0.1:' + at + '/');
  await page.waitForFunction(plain => keyReady && workTree.state.updated && (plain || typeof proposal !== 'undefined' && thread && !messageBusy), Boolean(env?.SPACES_PLAIN));
  await page.evaluate(() => document.fonts.ready);
  let keys = [];
  return {
    page, errors,
    press:async (...list) => { for (const key of list) { await page.keyboard.press(key); keys.push(key); await wait(60); } },
    type:async text => { await page.keyboard.type(text); },
    until:(check, arg) => page.waitForFunction(check, arg, {timeout:40000}),
    count:() => { const used = keys; keys = []; return used; },
    close:async () => { await browser.close(); stop(); await wait(300); }
  };
}
module.exports = {launch, wait};

const show = {' ':'Space'};
const report = (name, keys, typed = '') => console.log(keys.length + ' keys · ' + name + ' · ' + keys.map(key => show[key] ?? key).join(' ') + (typed ? ' · plus the prompt' : ''));
const mode = () => document.getElementById('mode').textContent;

const walks = {
  async 'first launch'() {
    const ui = await launch({scene:'fresh'});
    assert.equal(await ui.page.evaluate(() => project), 'p1');
    assert.deepEqual(await ui.page.evaluate(() => [...document.querySelectorAll('.agent-tag')].length), 0);
    report('first launch: your Capy projects are already spaces', ui.count());
    return ui;
  },
  async 'first Claude thread in jetstream'() {
    const ui = await launch({scene:'fresh'});
    await ui.press(' ', 't', 'a', 'Enter');
    await ui.until(() => newThread.picker?.id === 'environment');
    await ui.press('Enter');
    await ui.until(() => !document.getElementById('create-picker').open);
    assert.match(await ui.page.evaluate(mode), /INSERT/);
    await ui.type('Where do we save the sidebar order?');
    await ui.press('Control+Enter');
    await ui.until(() => thread?.id.startsWith('claude_') && thread.title.startsWith('Where do we'));
    await ui.until(() => document.getElementById('entries').textContent.includes('just like this one'));
    assert.equal(await ui.page.evaluate(() => project), 'p1');
    report('add Claude to jetstream and start its first thread', ui.count(), true);
    return ui;
  },
  async 'harmonize and back'() {
    const ui = await launch();
    await ui.press(' ', 's', 'Enter');
    await ui.until(() => project === 'p2' && thread?.id === 'har88');
    report('jetstream to harmonize', ui.count());
    await ui.press(' ', 's', 'Enter');
    await ui.until(() => project === 'p1' && thread?.id === 'claude_focus');
    report('and back', ui.count());
    return ui;
  },
  async 'quick Claude question'() {
    const ui = await launch();
    await ui.press(' ', 't', 'n');
    await ui.until(() => newThread.active && newThread.draft.agent === 'claude');
    await ui.type('Which file saves the sidebar width?');
    await ui.press('Control+Enter');
    await ui.until(() => newThread.picker?.id === 'question');
    await ui.press('ArrowDown', 'Enter');
    await ui.until(() => thread?.title.startsWith('Which file') && document.getElementById('entries').textContent.includes('just like this one'));
    report('quick Claude question, and another agent is using the folder', ui.count(), true);
    await ui.press(' ', 's', 'Enter');
    await ui.until(() => project === 'p2');
    await ui.press(' ', 't', 'n');
    ui.count();
    return ui;
  },
  async 'Claude needs you in another space'() {
    const ui = await launch();
    const before = Date.now();
    await ui.until(() => workTree.state.data.threads.find(item => item.id === 'claude_offline')?.needsYou);
    await ui.until(() => document.getElementById('notifications').textContent.includes('Add offline mode'));
    assert.equal(await ui.page.evaluate(() => project), 'p1');
    await ui.press(' ', 'n');
    await ui.until(() => picker.open && matches[selected]?.id === 'claude_offline');
    await ui.press('Control+l', '1');
    await ui.until(() => !workTree.state.data.threads.find(item => item.id === 'claude_offline').needsYou);
    assert.equal(await ui.page.evaluate(() => thread.id), 'claude_focus');
    report('answer Claude in harmonize without leaving jetstream', ui.count());
    return ui;
  },
  async 'space from a folder'() {
    const ui = await launch();
    await ui.press(' ', 's', 's', 'y', 'n', 'Enter');
    await ui.until(() => newThread.active && project === 'space-synth');
    report('make a space from ~/code/synth', ui.count());
    return ui;
  },
  async 'add a folder to website'() {
    const ui = await launch();
    await ui.press(' ', 's'); await ui.type('web'); await ui.press('Enter');
    await ui.until(() => project === 'p3' && thread?.id === 'web12');
    ui.count();
    await ui.press(' ', 't', 'a', 'Enter');
    await ui.until(() => newThread.picker?.id === 'environment');
    await ui.press('Enter');
    await ui.type('Fix the footer links.');
    await ui.press('Control+Enter');
    await ui.until(() => thread?.id.startsWith('claude_') && approvalBar.items.length === 1);
    report('add a Claude folder to website and start a thread', ui.count(), true);
    await ui.press(' ', 'g', '1');
    await ui.until(() => document.getElementById('entries').textContent.includes('The tests pass'));
    report('answer its request in the chat', ui.count());
    assert.equal(await ui.page.evaluate(() => project + proposal.find('p3').folders), 'p3~/code/website');
    await ui.until(() => workTree.state.data.threads.every(item => item.projectId !== 'p3' || item.status !== 'working'));
    await ui.press(' ', 't', 'n'); await ui.type('Where are the footer links?'); await ui.press('Control+Enter');
    await ui.until(() => thread?.title === 'Where are the footer links?');
    report('quick Claude question, and the folder is free', ui.count(), true);
    return ui;
  },
  async 'environment stays when the agent changes'() {
    const ui = await launch();
    await ui.press(' ', 't', 'n');
    await ui.type('Try both agents.');
    await ui.press('Escape', ' ', 'o', 'e', 'ArrowDown', 'Enter', ' ', 'o', 'a');
    await ui.until(() => newThread.picker?.id === 'agent');
    await ui.type('codex'); await ui.press('Enter');
    assert.deepEqual(await ui.page.evaluate(() => [newThread.draft.agent, newThread.field('environment').value]), ['codex', '~/code/jetstream-board']);
    await ui.press('Control+Enter');
    await ui.until(() => thread?.id.startsWith('codex_') && thread.title === 'Try both agents.');
    assert.match(await ui.page.evaluate(() => document.querySelector('.where').textContent), /Codex · ~\/code\/jetstream-board/);
    console.log('ok · Claude to Codex keeps the chosen folder');
    return ui;
  },
  async 'busy folder, new worktree, and cancel'() {
    const ui = await launch();
    await ui.press(' ', 't', 'n'); await ui.type('Change the sidebar.'); await ui.press('Control+Enter');
    await ui.until(() => newThread.picker?.id === 'question');
    await ui.press('Escape');
    assert.equal(await ui.page.evaluate(() => newThread.active && newThread.draft.text), 'Change the sidebar.');
    await ui.press('Control+Enter');
    await ui.until(() => newThread.picker?.id === 'question');
    await ui.press('Enter');
    await ui.until(() => thread?.title === 'Change the sidebar.');
    await ui.until(() => document.querySelector('.where').textContent.includes('~/code/jetstream-2'));
    assert.equal(await ui.page.evaluate(() => project + ' ' + proposal.find('p1').env.local), 'p1 ~/code/jetstream');
    console.log('ok · Esc keeps the draft, Enter makes a worktree');
    return ui;
  },
  async 'same code, asked once'() {
    const ui = await launch();
    await ui.press(' ', 's'); await ui.type('machine'); await ui.press('Enter');
    await ui.until(() => newThread.picker?.id === 'question');
    await ui.press('Enter');
    await ui.until(() => project === 'dotfiles' && thread);
    await ui.until(() => workTree.state.data.threads.find(item => item.id === 'dot3').projectId === 'dotfiles');
    assert.equal(await ui.page.evaluate(() => workTree.state.data.projects.length), 4);
    console.log('ok · the Capy project joined dotfiles, and is not asked about again');
    return ui;
  },
  async 'a Capy thread, and start over'() {
    const ui = await launch();
    await ui.press(' ', 't', 'a', 'Enter'); await ui.type('Test on Linux.'); await ui.press('Control+Enter');
    await ui.until(() => thread?.title === 'Test on Linux.' && document.getElementById('entries').textContent.includes('just like this one'));
    await ui.press(' ', 'p', 'p'); await ui.type('start over');
    await Promise.all([ui.page.waitForNavigation({timeout:30000}), ui.press('Enter')]);
    await ui.until(() => typeof proposal !== 'undefined' && workTree.state.updated && thread?.id === 'claude_focus' && !workTree.state.data.threads.some(item => item.title === 'Test on Linux.'));
    console.log('ok · Capy reply streams, and start over resets');
    return ui;
  },
  async 'keys only answer the request on screen'() {
    const ui = await launch();
    await ui.press(' ', 'n');
    await ui.until(() => matches[selected]?.id === 'codex_focus');
    await ui.press('Control+l');
    await ui.page.evaluate(() => client.manage({id:'codex_focus', action:'interrupt'}));
    await ui.until(() => document.getElementById('preview-text').textContent.includes('This one is closed'));
    await ui.press('1');
    await wait(500);
    assert.equal(await ui.page.evaluate(() => workTree.state.data.threads.filter(item => item.needsYou && item.ask.options).length >= 1), true);
    console.log('ok · a key pressed after a request closes answers nothing');
    return ui;
  }
};
if (require.main === module) (async () => {
  const only = process.argv.slice(2);
  for (const [name, walk] of Object.entries(walks)) {
    if (only.length && !only.some(part => name.includes(part))) continue;
    const ui = await walk();
    if (process.env.SHOTS) await ui.page.screenshot({path:path.join(process.env.SHOTS, name.replace(/ /g, '-') + '.png')});
    assert.deepEqual(ui.errors, [], name);
    await ui.close();
  }
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
