'use strict';
const draft = async page => {
  await page.evaluate(() => newThread.open('thread'));
  await page.waitForFunction(() => newThread.ready && newThread.agents.length === 3);
};
const write = async (page, open, {from, agent, text}) => {
  await open(from); await draft(page);
  await page.evaluate(agent => { proposal.pickAgent(agent); newThread.write(); }, agent);
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
};
const claude = {from:'claude_docs', agent:'claude', text:'Keep focus on the same row when the sidebar refreshes.'};
const capy = {from:'jet201', agent:null, text:'Test the app on Linux and fix what breaks.'};
const space = async (page, open, from, kind) => {
  await open(from); await draft(page);
  await page.evaluate(kind => { proposal.space(kind); newThread.focusOption(kind === 'capy' ? 3 : 0); }, kind);
};
module.exports = {
  '01-space':{async run(page, open) {
    await open('codex_focus');
    await page.evaluate(() => { workTree.expand('release', true); $('conversation').focus(); });
  }},
  '02-switch-space':{async run(page, open) {
    await open('codex_focus');
    await page.evaluate(() => showPicker('workspaces'));
    await page.waitForFunction(() => !pickerLoading);
    await page.evaluate(() => { selected = matches.findIndex(item => item.id === 'p2'); renderPicker(); });
  }},
  '03-space-from-capy':{async run(page, open) { await space(page, open, 'web12', 'capy'); }},
  '04-space-from-folder':{async run(page, open) { await space(page, open, 'codex_errors', 'folder'); }},
  '05-new-thread':{async run(page, open) { await write(page, open, claude); }},
  '06-environment-capy':{async run(page, open) {
    await write(page, open, capy);
    await page.evaluate(() => newThread.pick('environment'));
    await page.keyboard.press('ArrowDown');
  }},
  '07-environment-claude':{async run(page, open) {
    await write(page, open, claude);
    await page.evaluate(() => newThread.pick('environment'));
    await page.keyboard.press('ArrowDown');
  }},
  '08-agent-not-ready':{env:{CLAUDE_SIGNED_OUT:'1', GROK_MISSING:'1'}, async run(page, open) {
    await write(page, open, {...capy, from:'codex_errors', agent:'codex'});
    await page.evaluate(() => newThread.pick('agent'));
    await page.keyboard.press('ArrowDown');
  }},
  '09-needs-you':{async run(page, open) {
    await open('jet201');
    await page.evaluate(() => showPicker('needs'));
  }},
  '10-today-pull-request-118':{mock:false, async run(page, open) {
    await open('codex_focus');
    await page.evaluate(() => { Object.assign(workTree.config, {project:'all', projectRoots:true, expanded:['project:p1', 'project:codex', 'project:claude', 'project:grok']}); workTree.render(); });
  }}
};
