'use strict';
const fs = require('node:fs'), path = require('node:path');
const {launch, wait} = require('./walk.cjs');
const out = path.resolve(__dirname, '../screens'), only = process.argv.slice(2);
const open = async (ui, id) => {
  await ui.page.evaluate(id => openThread(knownContext(id), {projectId:knownContext(id).projectId, focus:'conversation'}), id);
  await ui.until(id => thread?.id === id && !messageBusy && messageState.started, id);
};
const asked = ui => ui.until(() => workTree.state.data.threads.filter(item => item.needsYou).length >= 3);
const ready = ui => ui.until(() => newThread.ready && newThread.agents.length === 3);
const now = {SPACES_NOW:'1'};
const screens = {
  '01-space':{env:now, async run(ui) { await open(ui, 'codex_focus'); await ui.page.evaluate(() => workTree.expand('release', true)); }},
  '02-switch-space':{env:now, async run(ui) { await asked(ui); await ui.press(' ', 's'); }},
  '03-first-claude-thread':{scene:'fresh', async run(ui) { await ui.press(' ', 't', 'a', 'Enter'); await ui.until(() => newThread.picker?.id === 'environment'); }},
  '04-space-from-folder':{async run(ui) { await ui.press(' ', 's', 's', 'y', 'n'); }},
  '05-new-thread':{async run(ui) { await ui.press(' ', 't', 'n'); await ready(ui); await ui.type('Keep focus on the same row when the sidebar refreshes.'); }},
  '06-busy-folder':{async run(ui) { await ui.press(' ', 't', 'n'); await ready(ui); await ui.type('Keep focus on the same row when the sidebar refreshes.'); await ui.press('Control+Enter'); await ui.until(() => newThread.picker?.id === 'question'); await ui.press('ArrowDown'); }},
  '07-environment-claude':{async run(ui) { await ui.press(' ', 't', 'n'); await ready(ui); await ui.type('Keep focus on the same row when the sidebar refreshes.'); await ui.press('Escape', ' ', 'o', 'e', 'ArrowDown', 'ArrowDown'); }},
  '08-environment-capy':{async run(ui) { await ui.press(' ', 't', 'a', 'Enter'); await ready(ui); await ui.type('Test the app on Linux and fix what breaks.'); await ui.press('Escape', ' ', 'o', 'e'); }},
  '09-claude-asks-elsewhere':{async run(ui) { await ui.until(() => document.getElementById('notifications').textContent.includes('Add offline mode')); }},
  '10-needs-you':{async run(ui) { await ui.until(() => workTree.state.data.threads.find(item => item.id === 'claude_offline').needsYou); await ui.page.evaluate(() => notifications.clear()); await ui.press(' ', 'n', 'Control+l'); }},
  '11-same-code':{async run(ui) { await ui.press(' ', 's'); await ui.type('machine'); await ui.press('Enter'); }},
  '12-agent-not-ready':{env:{CLAUDE_SIGNED_OUT:'1', GROK_MISSING:'1'}, async run(ui) { await open(ui, 'codex_errors'); await ui.press(' ', 't', 'a'); await ready(ui); await ui.page.evaluate(() => { newThread.picker.index = 2; newThread.drawPicker(); }); }},
  '13-task-board':{async run(ui) { await ui.press(' ', 'k'); }},
  '14-today':{env:{...now, SPACES_PLAIN:'1'}, async run(ui) {
    await ui.page.evaluate(() => { Object.assign(workTree.config, {project:'all', projectRoots:true, expanded:['project:p1', 'project:codex', 'project:claude', 'project:grok']}); workTree.render(); });
    await open(ui, 'codex_focus');
  }}
};
(async () => {
  fs.mkdirSync(out, {recursive:true});
  for (const [name, {run, ...options}] of Object.entries(screens)) {
    if (only.length && !only.some(part => name.startsWith(part))) continue;
    const ui = await launch(options);
    await ui.page.evaluate(() => { globalThis.proposalQuiet = true; });
    await run(ui); await wait(1200);
    await ui.page.evaluate(() => { document.getElementById('toast').hidePopover?.(); });
    await ui.page.screenshot({path:path.join(out, name + '.png')});
    if (ui.errors.length) throw Error(name + ': ' + ui.errors.join('\n'));
    await ui.close(); console.log(name);
  }
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
