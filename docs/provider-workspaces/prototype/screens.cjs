'use strict';
const draft = async page => {
  await page.evaluate(() => newThread.open('thread'));
  await page.waitForFunction(() => newThread.ready && newThread.agents.length === 3);
};
const newWorkspace = async (page, agent) => { await draft(page); await page.evaluate(agent => proposal.newWorkspace(agent), agent); };
const newClaudeThread = async (page, open) => {
  await open('claude_docs'); await draft(page);
  await page.evaluate(() => newThread.write());
  await page.keyboard.type('Keep focus on the same row when the sidebar refreshes.');
  await page.keyboard.press('Escape');
};
module.exports = {
  '01-workspace-codex':{async run(page, open) { await open('codex_focus'); }},
  '02-workspace-capy':{async run(page, open) {
    await open('jet204');
    await page.evaluate(() => { workTree.expand('release', true); $('conversation').focus(); });
  }},
  '03-switch-workspace':{async run(page, open) {
    await open('codex_focus');
    await page.evaluate(() => showPicker('workspaces'));
    await page.waitForFunction(() => !pickerLoading);
    await page.evaluate(() => { selected = matches.findIndex(item => item.id === 'claude:harmonize'); renderPicker(); });
  }},
  '04-new-workspace':{async run(page, open) { await open('codex_focus'); await newWorkspace(page, 'grok'); await page.evaluate(() => newThread.focusOption(0)); }},
  '05-new-thread':{async run(page, open) { await newClaudeThread(page, open); }},
  '06-same-folder':{async run(page, open) {
    await newClaudeThread(page, open);
    await page.evaluate(() => newThread.pick('folder'));
    await page.keyboard.press('ArrowDown');
  }},
  '07-needs-you':{async run(page, open) {
    await open('jet201');
    await page.evaluate(() => showPicker('needs'));
  }},
  '08-agent-not-ready':{env:{CLAUDE_SIGNED_OUT:'1', GROK_MISSING:'1'}, async run(page, open) {
    await open('codex_errors'); await newWorkspace(page, 'codex');
    await page.evaluate(() => newThread.pick('agent'));
    await page.keyboard.press('ArrowDown');
  }},
  '09-signed-out-workspace':{env:{CLAUDE_SIGNED_OUT:'1', GROK_MISSING:'1'}, async run(page, open) {
    await open('claude_focus');
    await page.evaluate(() => proposal.signedOut());
  }},
  '10-later-side-by-side':{width:1440, height:800, async run(page, open) {
    await page.evaluate(() => proposal.split());
    await open('codex_focus');
    await page.evaluate(() => proposal.copyPane());
    await open('claude_focus');
  }},
  '11-alternative-mixed-agents':{mock:'mixed', async run(page, open) { await open('codex_focus'); }},
  '12-today-pull-request-118':{mock:false, async run(page, open) {
    await open('codex_focus');
    await page.evaluate(() => { Object.assign(workTree.config, {project:'all', projectRoots:true, expanded:['project:p1', 'project:codex', 'project:claude', 'project:grok']}); workTree.render(); });
  }}
};
