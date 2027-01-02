'use strict';
const fs = require('node:fs'), fsp = require('node:fs/promises'), http = require('node:http'), path = require('node:path');
const {randomUUID} = require('node:crypto');
const app = path.resolve(__dirname, '../../../apps/desktop');
const fresh = process.env.SPACES_SCENE === 'fresh', home = '/Users/ryan', code = home + '/code', run = randomUUID().slice(0, 8);
const started = Date.now(), ago = minutes => new Date(started - minutes * 60000).toISOString(), now = () => new Date().toISOString();
const opus = 'anthropic/claude-opus-5-6', wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let count = 0, opened = () => {};

const readFile = fsp.readFile.bind(fsp);
const added = {'proposal-keys.js':'keys.js', 'proposal.js':'mock.js', 'proposal.css':'mock.css'};
fsp.readFile = async (file, ...rest) => {
  const name = path.dirname(String(file)) === app ? path.basename(String(file)) : '';
  if (name === 'index.html' && !process.env.SPACES_PLAIN) return String(await readFile(file, 'utf8'))
    .replace('<script defer src="local-find.js"></script>', '<script defer src="proposal-keys.js"></script>\n  <script defer src="local-find.js"></script>')
    .replace('</head>', '  <link rel="stylesheet" href="proposal.css">\n  <script defer src="proposal-scene.js"></script>\n  <script defer src="proposal.js"></script>\n</head>');
  if (added[name]) return readFile(path.join(__dirname, added[name]), ...rest);
  if (name === 'proposal-scene.js') { opened(); return Buffer.from('globalThis.proposalScene = ' + JSON.stringify({fresh, run}) + ';'); }
  if (name === 'proposal-reset.js' || name === 'proposal-first.js') { setTimeout(() => process.exit(name === 'proposal-first.js' ? 11 : 10), 150); return Buffer.from(''); }
  return readFile(file, ...rest);
};
const writeHead = http.ServerResponse.prototype.writeHead;
http.ServerResponse.prototype.writeHead = function (status, headers) {
  if (headers) { headers = {...headers}; delete headers['X-Frame-Options']; if (headers['Content-Security-Policy']) headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace("; frame-ancestors 'none'", ''); }
  return writeHead.call(this, status, headers);
};

const eventId = () => '01J' + String(++count).padStart(23, '0');
const says = (source, minutes, text, extra = {}) => ({id:eventId(), source, text, createdAt:ago(minutes), ...(source === 'assistant' ? {callId:'c' + count, model:opus} : {}), ...extra});
const row = (id, projectId, name, title, minutes, extra = {}) => ({id, projectId, code:name, title, status:'idle', hasUnreads:false, archived:false, createdAt:ago(minutes + 60), lastActivityAt:ago(minutes), lastModelId:opus, ...extra});
const projects = [{id:'p1', name:'Jetstream'}, {id:'p2', name:'Harmonize'}, {id:'p3', name:'Website'}, ...(fresh ? [] : [{id:'p4', name:'Machine setup'}])];
const threads = [
  row('jet204', 'p1', 'JETS-204', 'Speed up long chat loading', 7, {status:'working', dock:'dock_1'}),
  row('jet201', 'p1', 'JETS-201', 'Update the README clips', 64),
  row('jet198', 'p1', 'JETS-198', 'Sign the Mac build', 31, {status:'working', captain:{jamId:'release'}}),
  row('jet197', 'p1', 'JETS-197', 'Write the 0.2 notes', 90, {captain:{jamId:'release'}}),
  row('har88', 'p2', 'HAR-88', 'Rename the chord types', 12, {status:'waiting', needsYou:true, ask:{key:'names', kind:'conversation', text:'Should old saved songs keep their old chord names, or move to the new ones?\n\n- Keep them: nothing changes for people with saved songs.\n- Move them: one set of names, but it needs a migration.'}}),
  row('har81', 'p2', 'HAR-81', 'Tune the tempo detector', 150),
  row('web12', 'p3', 'WEB-12', 'Refresh the pricing page', 300),
  ...(fresh ? [] : [row('dot3', 'p4', 'MAC-3', 'Test the install script', 420)])
];
const captains = [row('release', 'p1', 'JETS-C2', 'Release', 28, {name:'Release', status:'waiting'})];
const messages = {
  jet204:[
    says('user', 26, 'Opening a chat with 2,000 messages takes about 4 seconds. Find out why.'),
    says('tool', 22, 'node web/thread-load-bench.cjs', {tool:'bash'}),
    says('assistant', 7, 'Most of the time goes to drawing messages you can’t see yet.\n\nI’m changing it to draw the newest 100 first, then load older ones as you scroll up.')],
  jet201:[says('user', 80, 'Record the README clips again with the new font.'), says('assistant', 64, 'All eight clips are updated.')],
  jet198:[says('user', 50, 'Sign the Mac build.'), says('assistant', 31, 'The build is signed. I’m waiting for Apple to check it.')],
  jet197:[says('user', 120, 'Write the 0.2 notes.'), says('assistant', 90, 'The notes are ready to read.')],
  release:[says('user', 60, 'Get 0.2 ready.'), says('assistant', 28, 'Two threads are on it. Signing is still running.')],
  har88:[says('user', 30, 'Rename the chord types so they match the docs.'), says('assistant', 12, 'The code is renamed. Should old saved songs keep their old chord names, or move to the new ones?')],
  har81:[says('user', 170, 'The tempo detector is off on slow songs.'), says('assistant', 150, 'Fixed. Slow songs are now within 1 BPM.')],
  web12:[says('user', 320, 'Update the pricing page.'), says('assistant', 300, 'The new prices are up on the preview.')],
  dot3:[says('user', 440, 'Test the install script on a clean machine.'), says('assistant', 420, 'It works on a clean machine.')]
};
const sample = 'This is a prototype, so nothing read your code. A real reply would stream in here, just like this one.';

const streams = new Map();
const push = (id, event, data, cursor) => { for (const controller of streams.get(id) ?? []) try { controller.enqueue(new TextEncoder().encode((cursor ? 'id: ' + cursor + '\n' : '') + 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')); } catch {} };
async function capyTurn(item, text, clientKey) {
  const said = {id:eventId(), source:'user', text, createdAt:now(), ...(clientKey ? {clientKey} : {})};
  (messages[item.id] ??= []).push(said);
  Object.assign(item, {status:'working', lastActivityAt:now()});
  delete item.needsYou; delete item.ask;
  (async () => {
    await wait(400);
    push(item.id, 'transcript', said, said.id); push(item.id, 'turn', {phase:'start'}); push(item.id, 'status', {threadId:item.id, status:'working'});
    const callId = 'c' + ++count;
    await wait(1200);
    for (const word of sample.split(/(?<= )/)) { push(item.id, 'assistant', {callId, text:word}); await wait(60); }
    const reply = {id:eventId(), source:'assistant', callId, text:sample, model:opus, createdAt:now()};
    messages[item.id].push(reply);
    Object.assign(item, {status:'idle', lastActivityAt:now()});
    push(item.id, 'transcript', reply, reply.id); push(item.id, 'turn', {phase:'end', outcome:'settled'}); push(item.id, 'status', {threadId:item.id, status:'idle'});
  })();
  return said;
}
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.hostname !== 'api.capy.ai') throw Error('The prototype has no network.');
  const route = url.pathname.slice('/api/v1/'.length), [, id, action] = route.split('/'), json = (value, status = 200) => Response.json(value, {status});
  const body = init.body ? JSON.parse(init.body) : null, item = [...threads, ...captains].find(entry => entry.id === id);
  if (route === 'projects') return json({items:projects});
  if (route === 'folders') return json({items:[], cursor:null});
  if (route === 'models') return json({items:[{id:opus, name:'Claude Opus 5.6', billing:'Capy API', route:'capy', reasoningModes:['medium', 'high'], fast:true}], default:{modelId:opus}});
  if (route === 'usage/balance') return json({remainingDollars:62.4, grantedDollars:100, unlimited:false, resetsAt:'2027-01-20T00:00:00Z'});
  if (route === 'docks') return json({docks:[{id:'dock_1', name:'studio', online:true}]});
  if (['threads', 'captains'].includes(route) && body) {
    const captain = route === 'captains', name = body.name ?? body.message.trim().split('\n')[0].slice(0, 80);
    const made = row('new' + ++count, body.projectId, (projects.find(project => project.id === body.projectId)?.name.slice(0, 4).toUpperCase() ?? 'NEW') + '-' + (300 + count), name, 0, {status:'working', ...(captain ? {name} : {}), ...(body.captainId ? {captain:{jamId:body.captainId}} : {})});
    (captain ? captains : threads).push(made);
    await capyTurn(made, body.message ?? body.brief ?? name);
    return json(made);
  }
  if (route === 'threads') return json({items:threads.filter(entry => entry.projectId === url.searchParams.get('projectId')), cursor:null});
  if (route === 'captains') return json({items:captains, cursor:null});
  if (action === 'messages') { const after = url.searchParams.get('after'); return json({items:(messages[id] ?? []).filter(entry => !after || entry.id > after), cursor:null, beforeCursor:null}); }
  if (action === 'message' && item) return json({id:(await capyTurn(item, body.text, body.clientKey)).id, deduped:false});
  if (action === 'stream') {
    let beat, own;
    const close = () => { clearInterval(beat); streams.get(id)?.delete(own); };
    return new Response(new ReadableStream({
      start(controller) {
        own = controller;
        if (!streams.has(id)) streams.set(id, new Set());
        streams.get(id).add(controller);
        push(id, 'status', {threadId:id, status:item?.status ?? 'idle'});
        beat = setInterval(() => push(id, 'heartbeat', {}), 4000);
        init.signal?.addEventListener('abort', () => { close(); try { controller.close(); } catch {} });
      },
      cancel:close
    }), {headers:{'Content-Type':'text/event-stream'}});
  }
  if (!item) return json({}, 404);
  if (action === 'archive') item.archived = true;
  if (action === 'unarchive') item.archived = false;
  if (action === 'read') item.hasUnreads = false;
  if (action === 'unread') item.hasUnreads = true;
  if (body?.title) item.title = body.title;
  return json(item);
};

const limits = {codex:[['5h', 71], ['week', 58]], claude:[['5h', 64], ['week', 80]]};
require(path.join(app, 'provider-limits.cjs')).limits = async service => ({windows:(limits[service] ?? []).map(([label, left]) => ({label, left, resets:null, scope:null})), error:null});

const allow = [{id:'0', label:'Allow once', kind:'allow-once'}, {id:'1', label:'Allow for this session', kind:'allow-always'}, {id:'2', label:'Decline', kind:'reject-once'}];
const turns = {
  'After I close a picker':{
    text:'The picker took focus and never gave it back. I fixed that in `picker.js` and added a test.\n\nNext I want to run the full checks.',
    tools:[['Shell', 'rg -n "focus" picker.js'], ['Edit', 'picker.js, picker.test.cjs']],
    approval:{title:'Run a command', detail:'npm test && npm run build && npm run parity-smoke\n\nIn ~/code/jetstream', options:allow}, done:'All checks pass.'
  },
  'Is picker.js the only':{text:'I looked at the same bug from the other side.\n\nFocus is lost in two places, not one:\n\n1. The picker closes without giving focus back.\n2. A refresh of the sidebar replaces the row that had focus.\n\nThe first one matches the change in `picker.js`. The second one is still open. I’m reading `sidebar.js` now.', tools:[['Read', 'picker.js'], ['Read', 'sidebar.js']], stay:true},
  'Add offline mode':{later:true, text:'I’m ready to save songs on the device.', approval:{title:'Change 2 files', detail:'edit src/storage/songs.ts\nadd src/storage/offline.ts\n\n+ export async function saveOffline(song: Song) {\n+   await store.put(song.id, song);\n+ }', options:[allow[0], allow[2]]}, done:'Done. Songs now save on the device.'},
  'Update the tools':{text:'Three tools are out of date.', approval:{title:'Run a command', detail:'brew upgrade ripgrep fd neovim\n\nIn ~/dotfiles', options:[allow[0], {id:'2', label:'Decline and end the turn', kind:'reject-once'}]}, done:'All three tools are up to date.'}
};
const local = fresh ? [] : [
  ['codex_focus', 'Fix focus after closing a picker', code + '/jetstream', 3, 'After I close a picker, my keys go nowhere. Fix the focus.', []],
  ['claude_focus', 'Review the focus fix', code + '/jetstream', 5, 'Is picker.js the only place where we lose focus?', []],
  ['codex_board', 'Move threads with the board keys', code + '/jetstream-board', 140, null, [['user', 'Let me move a thread between board columns with the keyboard.'], ['assistant', 'Done. Shift and an arrow key moves the thread.']]],
  ['claude_docs', 'Explain the settings file', code + '/jetstream', 200, null, [['user', 'Write a short guide to the settings file.'], ['assistant', 'The guide covers every setting, with one example each.']]],
  ['codex_errors', 'Shorten the error messages', code + '/jetstream', 48, null, [['user', 'Make the error messages shorter and clearer.'], ['assistant', 'I rewrote 14 messages. Each one now says what happened and what to do next.']]],
  ['claude_offline', 'Add offline mode', code + '/harmonize', 9, 'Add offline mode', []],
  ['codex_midi', 'Fix MIDI import timing', code + '/harmonize', 75, null, [['user', 'Imported MIDI files drift by a few milliseconds. Fix it.'], ['assistant', 'Fixed. The import now reads the tempo changes in the file.']]],
  ['grok_tools', 'Update the tools', home + '/dotfiles', 15, 'Update the tools', []]
];
if (process.env.SPACES_DATA) {
  const folder = path.join(process.env.SPACES_DATA, 'agents');
  fs.mkdirSync(folder, {recursive:true});
  fs.writeFileSync(path.join(folder, 'threads.json'), JSON.stringify(local.map(([id, title, cwd, minutes, , said]) => ({id, agent:id.split('_')[0], sessionId:null, cwd, title, status:'idle', createdAt:ago(minutes + 60), lastActivityAt:ago(minutes), model:null, lastModelId:{codex:'gpt-6-sol', claude:'claude-opus-5-6', grok:'grok-build'}[id.split('_')[0]], count:said.length, replies:said.length, read:said.length}))));
  for (const [id, , , minutes, , said] of local) fs.writeFileSync(path.join(folder, id + '.jsonl'), said.map(([source, text], index) => JSON.stringify({id:id + index, source, text, createdAt:ago(minutes + 2 - index)}) + '\n').join(''));
}

const {AgentHost} = require(path.join(app, 'agent-host.cjs'));
const conversation = AgentHost.prototype.conversation, attach = AgentHost.prototype.attach;
AgentHost.prototype.conversation = function (thread) {
  const [approval] = this.running(thread.id).approvals.values(), item = conversation.call(this, thread);
  return {...item, folder:thread.cwd, ...(approval ? {ask:{key:approval.id, text:approval.title, detail:approval.detail, options:approval.options, count:this.running(thread.id).approvals.size}} : {})};
};
AgentHost.prototype.folder = async value => {
  const folder = path.posix.resolve(home, String(value).replace(/^~(?=$|\/)/, home));
  if (!folder.startsWith(home)) throw Error('Folder not found on the computer running Jetstream: ' + folder);
  return folder;
};
AgentHost.prototype.attach = function (publish) {
  attach.call(this, publish);
  if (this.seeded) return;
  this.seeded = true;
  for (const [id, , , , text] of local) if (text && !(states[id.split('_')[0]].state !== 'ready')) this.send(id, text, 'seed-' + id).catch(() => {});
};

const states = {
  codex:{state:'ready', account:'you@example.com'},
  claude:process.env.CLAUDE_SIGNED_OUT ? {state:'signed-out'} : {state:'ready', account:'you@example.com'},
  grok:fresh || process.env.GROK_MISSING ? {state:'missing'} : {state:'ready', account:'you@example.com'}
};
const models = {codex:[['gpt-6-sol', 'GPT-6 Sol', ['low', 'medium', 'high']]], claude:[['claude-opus-5-6', 'Opus 5.6', ['low', 'medium', 'high']]], grok:[['grok-build', 'Grok Build', []]]};
const details = {
  codex:['Codex', 'codex login', 'https://learn.chatgpt.com/docs/codex/cli'],
  claude:['Claude', 'claude auth login', 'https://code.claude.com/docs/en/overview'],
  grok:['Grok', 'grok login', 'https://docs.grok.com/build/overview']
};
const firstOpen = new Promise(resolve => { opened = resolve; });
const plan = (text, cwd) => text.trim().endsWith('?') ? {text:sample, live:true} : {
  live:true, tools:[['Read', 'README.md']],
  text:'This is a prototype, so nothing read your code. A real reply would stream in here.\n\nNext I want to run the tests, so you can try an approval.',
  approval:{title:'Run a command', detail:'npm test\n\nIn ' + cwd.replace(home, '~'), options:allow}, done:'The tests pass. In the prototype, nothing really ran.'
};
require(path.join(app, 'agents.cjs')).splice(0, Infinity, ...Object.entries(details).map(([id, [name, login, install]]) => ({
  id, name, command:id, login, install,
  create:({emit}) => {
    const active = new Map();
    const stream = async (thread, text, live) => {
      const callId = 'm' + ++count;
      if (live) for (const word of text.split(/(?<=\s)/)) { if (!active.has(thread.id)) return; emit(thread.id, {type:'text', callId, text:word}); await wait(55); }
      if (active.has(thread.id)) emit(thread.id, {type:'message', callId, source:'assistant', text, model:models[id][0][0]});
    };
    const end = (thread, outcome) => { if (active.delete(thread.id)) emit(thread.id, {type:'turn-end', outcome}); };
    return {
      status:async () => states[id],
      models:async () => ({items:models[id].map(([model, label, reasoningModes]) => ({id:model, name:label, reasoningModes})), default:models[id][0][0]}),
      async prompt(thread, {text}) {
        const turn = turns[Object.keys(turns).find(start => text.startsWith(start))] ?? plan(text, thread.cwd);
        active.set(thread.id, turn);
        if (turn.later && !process.env.SPACES_NOW) { await firstOpen; await wait(20000); }
        if (turn.live) await wait(700);
        for (const [tool, summary] of turn.tools ?? []) { if (!active.has(thread.id)) return; emit(thread.id, {type:'message', callId:'t' + ++count, source:'tool', tool, text:summary}); if (turn.live) await wait(500); }
        await stream(thread, turn.text, turn.live);
        if (!active.has(thread.id)) return;
        if (turn.approval) emit(thread.id, {type:'approval', approval:{id:'ask' + ++count, ...turn.approval}});
        else if (!turn.stay) end(thread, 'settled');
      },
      async answer(thread, _approval, option) {
        const turn = active.get(thread.id);
        setTimeout(async () => { await stream(thread, option === '2' ? 'OK, I won’t do that. Tell me what to do instead.' : turn?.done ?? 'Done.', true); end(thread, 'settled'); }, 600);
      },
      async interrupt(thread) { end(thread, 'interrupted'); },
      dispose() { active.clear(); }
    };
  }
})));
