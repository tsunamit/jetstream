'use strict';
const path = require('node:path');
const app = path.resolve(__dirname, '../../../apps/desktop');
const now = Date.now(), ago = minutes => new Date(now - minutes * 60000).toISOString();
const opus = 'anthropic/claude-opus-5-6';
let count = 0;
const eventId = () => '01J' + String(++count).padStart(23, '0');
const says = (source, minutes, text, extra = {}) => ({id:eventId(), source, text, createdAt:ago(minutes), ...(source === 'assistant' ? {callId:'c' + count, model:opus} : {}), ...extra});
const row = (id, projectId, code, title, minutes, extra = {}) => ({id, projectId, code, title, status:'idle', hasUnreads:false, archived:false, createdAt:ago(minutes + 60), lastActivityAt:ago(minutes), lastModelId:opus, ...extra});

const threads = [
  row('jet204', 'p1', 'JETS-204', 'Speed up long chat loading', 7, {status:'working', dock:'dock_1'}),
  row('jet201', 'p1', 'JETS-201', 'Update the README clips', 64),
  row('jet198', 'p1', 'JETS-198', 'Sign the Mac build', 31, {status:'working', captain:{jamId:'release'}}),
  row('jet197', 'p1', 'JETS-197', 'Write the 0.2 notes', 90, {captain:{jamId:'release'}}),
  row('har88', 'p2', 'HAR-88', 'Rename the chord types', 12, {status:'waiting', needsYou:true, ask:{key:'names', kind:'conversation', text:'Should old saved songs keep their old chord names, or move to the new ones?\n\n- **Keep them**: nothing changes for people with saved songs.\n- **Move them**: one set of names, but it needs a migration.'}}),
  row('har81', 'p2', 'HAR-81', 'Tune the tempo detector', 150),
  row('web12', 'p3', 'WEB-12', 'Refresh the pricing page', 300)
];
const captains = [row('release', 'p1', 'JETS-C2', 'Release', 28, {name:'Release', status:'waiting'})];
const messages = {
  jet204:[
    says('user', 26, 'Opening a chat with 2,000 messages takes about 4 seconds. Find out why.'),
    says('tool', 22, 'node web/thread-load-bench.cjs', {tool:'bash'}),
    says('assistant', 7, 'Most of the time goes to drawing messages you can’t see yet.\n\nI’m changing it to draw the newest 100 first, then load older ones as you scroll up.')],
  jet201:[says('user', 80, 'Record the README clips again with the new font.'), says('assistant', 64, 'All eight clips are updated.')],
  release:[says('user', 60, 'Get 0.2 ready.'), says('assistant', 28, 'Two threads are on it. Signing is still running.')],
  har88:[says('user', 30, 'Rename the chord types so they match the docs.'), says('assistant', 12, 'The code is renamed. Should old saved songs keep their old chord names, or move to the new ones?')]
};

const upstream = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.hostname !== 'api.capy.ai') return upstream(input, init);
  const route = url.pathname.slice('/api/v1/'.length), [, id, action] = route.split('/');
  const json = (value, status = 200) => Response.json(value, {status});
  if (route === 'projects') return json({items:[{id:'p1', name:'Jetstream'}, {id:'p2', name:'Harmonize'}, {id:'p3', name:'Website'}]});
  if (route === 'folders') return json({items:[], cursor:null});
  if (route === 'models') return json({items:[{id:opus, name:'Claude Opus 5.6', billing:'Capy API', route:'capy', reasoningModes:['medium','high'], fast:true}], default:{modelId:opus}});
  if (route === 'usage/balance') return json({remainingDollars:62.4, grantedDollars:100, unlimited:false, resetsAt:'2027-01-20T00:00:00Z'});
  if (route === 'docks') return json({docks:[{id:'dock_1', name:'studio', online:true}]});
  if (route === 'threads') return json({items:threads.filter(item => item.projectId === url.searchParams.get('projectId')), cursor:null});
  if (route === 'captains') return json({items:captains, cursor:null});
  if (action === 'messages') return json({items:messages[id] ?? [], cursor:null, beforeCursor:null});
  if (action === 'stream') {
    const text = 'event: status\ndata: ' + JSON.stringify({threadId:id, status:[...threads, ...captains].find(item => item.id === id)?.status ?? 'idle'}) + '\n\n';
    let beat;
    return new Response(new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode(text)); beat = setInterval(() => controller.enqueue(new TextEncoder().encode('event: heartbeat\ndata: {}\n\n')), 4000); init.signal?.addEventListener('abort', () => { clearInterval(beat); try { controller.close(); } catch {} }); },
      cancel() { clearInterval(beat); }
    }), {headers:{'Content-Type':'text/event-stream'}});
  }
  const item = [...threads, ...captains].find(entry => entry.id === id);
  return item ? json(item) : json({}, 404);
};

const limits = {codex:[['5h', 71], ['week', 58]], claude:[['5h', 64], ['week', 80]]};
require(path.join(app, 'provider-limits.cjs')).limits = async service => ({windows:(limits[service] ?? []).map(([label, left]) => ({label, left, resets:null, scope:null})), error:null});

const turns = {
  'After I close a picker':{
    text:'The picker took focus and never gave it back. I fixed that in ' + '\x60picker.js\x60' + ' and added a test.\n\nNext I want to run the full checks.',
    tools:[['Shell', 'rg -n "focus" picker.js'], ['Edit', 'picker.js, picker.test.cjs']],
    approval:{title:'Run a command', detail:'npm test && npm run build && npm run parity-smoke\n\nIn ~/code/jetstream', options:[{id:'0', label:'Allow once', kind:'allow-once'}, {id:'1', label:'Allow for this session', kind:'allow-always'}, {id:'2', label:'Decline', kind:'reject-once'}]}
  },
  'Is picker.js the only':{text:'I looked at the same bug from the other side.\n\nFocus is lost in two places, not one:\n\n1. The picker closes without giving focus back.\n2. A refresh of the sidebar replaces the row that had focus.\n\nThe first one matches the change in ' + '\x60picker.js\x60' + '. The second one is still open. I’m reading ' + '\x60sidebar.js\x60' + ' now.', tools:[['Read', 'picker.js'], ['Read', 'sidebar.js']]},
  'Add offline mode':{text:'I’m ready to save songs on the device.', approval:{title:'Change 2 files', detail:'edit src/storage/songs.ts\nadd src/storage/offline.ts\n\n+ export async function saveOffline(song: Song) {\n+   await store.put(song.id, song);\n+ }', options:[{id:'0', label:'Allow once', kind:'allow-once'}, {id:'1', label:'Decline', kind:'reject-once'}]}},
  'Update the tools':{text:'Three tools are out of date.', approval:{title:'Run a command', detail:'brew upgrade ripgrep fd neovim\n\nIn ~/dotfiles', options:[{id:'0', label:'Allow once', kind:'allow-once'}, {id:'1', label:'Decline and end the turn', kind:'reject-once'}]}}
};
const states = {
  codex:{state:'ready', account:'you@example.com'},
  claude:process.env.CLAUDE_SIGNED_OUT ? {state:'signed-out'} : {state:'ready', account:'you@example.com'},
  grok:process.env.GROK_MISSING ? {state:'missing'} : {state:'ready', account:'you@example.com'}
};
const models = {codex:[['gpt-6-sol', 'GPT-6 Sol', ['low','medium','high']]], claude:[['claude-opus-5-6', 'Opus 5.6', ['low','medium','high']]], grok:[['grok-build', 'Grok Build', []]]};
const details = {
  codex:['Codex', 'codex login', 'https://learn.chatgpt.com/docs/codex/cli'],
  claude:['Claude', 'claude auth login', 'https://code.claude.com/docs/en/overview'],
  grok:['Grok', 'grok login', 'https://docs.grok.com/build/overview']
};
require(path.join(app, 'agents.cjs')).splice(0, Infinity, ...Object.entries(details).map(([id, [name, login, install]]) => ({
  id, name, command:id, login, install,
  create:({emit}) => ({
    status:async () => states[id],
    models:async () => ({items:models[id].map(([model, label, reasoningModes]) => ({id:model, name:label, reasoningModes})), default:models[id][0][0]}),
    async prompt(thread, {text}) {
      const turn = turns[Object.keys(turns).find(start => text.startsWith(start))];
      if (!turn) return;
      for (const [tool, summary] of turn.tools ?? []) emit(thread.id, {type:'message', callId:'t' + ++count, source:'tool', tool, text:summary});
      emit(thread.id, {type:'message', callId:'m' + ++count, source:'assistant', text:turn.text, model:models[id][0][0]});
      if (turn.approval) emit(thread.id, {type:'approval', approval:{id:'0', ...turn.approval}});
    },
    async answer(thread) { emit(thread.id, {type:'turn-end', outcome:'settled'}); },
    async interrupt(thread) { emit(thread.id, {type:'turn-end', outcome:'interrupted'}); },
    dispose() {}
  })
})));
