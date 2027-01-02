const {memoryHost} = require('./code-host-memory.cjs');

const yes = {supported:true}, files = [{path:'src/main.rs', status:'modified', binary:false, additions:1, deletions:1, patch:'@@ -1 +1 @@\n-let old = 1;\n+let new = 2;'}];
const pull = (number, title, branch) => ({number, title, branch, base:'trunk', updatedAt:'2027-01-01T00:00:00Z', additions:1, deletions:1, fileCount:1});
const host = (host, name, pulls) => memoryHost({host, name, pulls:() => pulls, diff:(_repo, number) => pulls.some(item => item.number === number) ? files : null});
const forgeHost = () => host('forge.example', 'Forge', [pull(8, 'Change from the local agent', 'agent-work'), pull(9, 'Someone else’s change', 'other-work')]);
const notesHost = () => host('code.example', 'Notes', [pull(3, 'Tidy the notes', 'tidy')]);
function branchProvider() {
  const thread = {id:'codex_1', projectId:'codex', title:'Local agent thread', status:'idle', repository:{host:'forge.example', repo:'group/sub/app'}, branch:'agent-work'};
  const find = id => { if (id !== thread.id) throw Error('Conversation unavailable.'); return thread; };
  return {id:'branch', name:'Branch provider', capabilities:{repositories:yes, pullLinks:yes}, stop() {},
    async repositories(id) { return {items:[find(id).repository]}; },
    async linkPulls(id, pulls) { const {title, branch} = find(id); return {items:pulls.filter(item => !item.fork && item.branch === branch).map(item => ({pullId:item.id, threadId:id, threadTitle:title, related:true}))}; }};
}
module.exports = {branchProvider, forgeHost, notesHost};
