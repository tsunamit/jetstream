const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {LinkIndex} = require('./link-index.cjs');
const {createDesk} = require('./desk-operations.cjs');
const {capyProvider} = require('./provider-capy.cjs');

const missing = () => Object.assign(Error('Gone'), {code:'not-found'});
function folder(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-links-'));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true, maxRetries:5}));
  return directory;
}
function fake(id = 'fake', options = {}) {
  const state = {calls:[], threads:new Map(), codes:new Map(), matches:[], ...options};
  const yes = {supported:true};
  state.adapter = {
    id, name:'Fake', stop() {}, capabilities:{links:yes, ...options.capabilities}, links:{url:'https://fake.example/{ref}'},
    async context(kind, ref) {
      state.calls.push(kind + ' ' + ref);
      if (state.fail) throw state.fail;
      const item = state.threads.get(kind === 'code' ? state.codes.get(ref) : ref);
      if (!item) throw missing();
      return item;
    },
    async linkMatches() { state.calls.push('sync'); if (state.syncFail) throw Error('Down'); return state.matches; },
    async workspace() { return {projects:[], captains:[], threads:state.rows || []}; }
  };
  return state;
}
function open(directory, state, key = 'one') {
  const desk = createDesk({directory, restart:'Restart', publish() {}, saveFile() {}, platform:() => ({}), createAdapter:() => state.adapter});
  const connection = {key, demo:false, generation:0, busy:false, activeWrites:0, status:() => ({})};
  desk.useConnection(connection); desk.changed();
  return {desk, connection, resolve:async code => {
    const {scope, generation} = desk.provider, result = await desk.invoke('resolveLink', [code, {providerContext:{scope, generation}}]);
    if (result.error) throw Object.assign(Error(result.error), {code:result.code});
    return result.value;
  }};
}

test('a synced code opens its thread and survives a restart without another sync or lookup', async t => {
  const directory = folder(t), state = fake();
  state.threads.set('t1', {id:'t1', title:'First'}); state.matches = [{code:'#web/1', id:'t1'}];
  assert.equal((await open(directory, state).resolve('#web/1')).item.title, 'First');
  assert.deepEqual(state.calls, ['code #web/1', 'sync', 'thread t1']);
  state.calls.length = 0; state.syncFail = true;
  assert.equal((await open(directory, state).resolve('#web/1')).item.id, 't1');
  assert.deepEqual(state.calls, ['thread t1']);
});
test('a direct lookup is remembered', async t => {
  const directory = folder(t), state = fake();
  state.threads.set('t1', {id:'t1'}); state.codes.set('A1', 't1');
  await open(directory, state).resolve('A1');
  state.codes.clear(); state.calls.length = 0;
  assert.equal((await open(directory, state).resolve('A1')).item.id, 't1');
  assert.deepEqual(state.calls, ['thread t1']);
});
test('a stale entry is dropped and found again, or falls back to the browser', async t => {
  const directory = folder(t), state = fake();
  state.threads.set('old', {id:'old'}); state.codes.set('A1', 'old');
  const {resolve} = open(directory, state);
  await resolve('A1');
  state.threads.delete('old'); state.threads.set('new', {id:'new'}); state.codes.set('A1', 'new');
  assert.equal((await resolve('A1')).item.id, 'new');
  state.threads.set('new', {id:'new', code:'A9'}); state.codes.clear();
  assert.deepEqual(await resolve('A1'), {url:'https://fake.example/A1'}, 'a thread that reports another code is never opened');
  state.threads.clear();
  assert.deepEqual(await resolve('A1'), {url:'https://fake.example/A1'});
  assert.equal(state.calls.filter(call => call === 'sync').length, 1, 'unknown codes do not sync again right away');
});
test('conflicting matches are never used', async t => {
  const directory = folder(t), state = fake();
  state.threads.set('t1', {id:'t1'}); state.threads.set('t2', {id:'t2'});
  state.matches = [{code:'A1', id:'t1'}, {code:'A1', id:'t2'}, {code:'A1', id:'t1'}];
  assert.deepEqual(await open(directory, state).resolve('A1'), {url:'https://fake.example/A1'});
});
test('a network failure keeps the entry and does not open the browser', async t => {
  const directory = folder(t), state = fake();
  state.threads.set('t1', {id:'t1'}); state.codes.set('A1', 't1');
  const {resolve} = open(directory, state);
  await resolve('A1');
  state.codes.clear(); state.fail = Error('Offline');
  await assert.rejects(resolve('A1'), /Offline/);
  state.fail = null;
  assert.equal((await resolve('A1')).item.id, 't1');
});
test('accounts and providers keep separate entries', async t => {
  const directory = folder(t), first = fake('one'), second = fake('two');
  for (const [state, id] of [[first, 'a'], [second, 'b']]) { state.threads.set(id, {id}); state.codes.set('A1', id); }
  await open(directory, first).resolve('A1'); await open(directory, second).resolve('A1');
  first.codes.clear(); second.codes.clear();
  assert.equal((await open(directory, first).resolve('A1')).item.id, 'a');
  assert.equal((await open(directory, second).resolve('A1')).item.id, 'b');
  assert.ok((await open(directory, first, 'other account').resolve('A1')).url);
  assert.equal(fs.readdirSync(directory).filter(name => /^links-.*\.json$/.test(name)).length, 3);
});
test('a connection change stops an old answer from reaching either account', async t => {
  const directory = folder(t), state = fake();
  state.threads.set('t1', {id:'t1'}); state.codes.set('A1', 't1');
  const {desk, connection, resolve} = open(directory, state), pending = resolve('A1');
  connection.key = 'two'; desk.changed();
  await assert.rejects(pending, {code:'stale'});
  assert.deepEqual(fs.readdirSync(directory), []);
});
test('loading the workspace learns codes and syncs in the background, at most every 30 minutes', async t => {
  const directory = folder(t), state = fake();
  state.rows = [{id:'t1', code:'A1'}]; state.matches = [{code:'A2', id:'t2'}];
  const {desk} = open(directory, state), file = () => JSON.parse(fs.readFileSync(path.join(directory, fs.readdirSync(directory).find(name => name.endsWith('.json'))), 'utf8'));
  await desk.invoke('workspace', []);
  for (let i = 0; i < 100 && !(fs.readdirSync(directory).some(name => name.endsWith('.json')) && file().links.length === 2); i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(file().links, [['A1', 't1'], ['A2', 't2']]);
  await desk.invoke('workspace', []); await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(state.calls.filter(call => call === 'sync').length, 1);
});
test('a provider without links says so and keeps loading its workspace', async t => {
  const directory = folder(t), state = fake('plain', {capabilities:{links:{supported:false, reason:'No links here.'}}});
  const {desk, resolve} = open(directory, state);
  await assert.rejects(resolve('A1'), {code:'unsupported', message:'No links here.'});
  assert.ok((await desk.invoke('workspace', [])).value);
  assert.deepEqual(state.calls, []);
});
test('a damaged index is ignored and rebuilt', async t => {
  const file = path.join(folder(t), 'links.json');
  fs.writeFileSync(file, '{broken');
  const index = new LinkIndex(file);
  assert.equal(await index.get('A1'), undefined);
  await index.learn([{code:'A1', id:'t1'}]);
  assert.equal(await new LinkIndex(file).get('A1'), 't1');
});

const jam = n => 'jam_' + String(n).padStart(26, '0');
function capy(respond) {
  const urls = [], signal = () => new AbortController().signal;
  const adapter = capyProvider({key:'k', mock:false, signal, transcriptSignal:signal, emit() {}, fetcher:async url => {
    urls.push(url.pathname.replace('/api/v1/', '') + url.search);
    return respond(url) ?? Response.json({}, {status:404});
  }});
  return {adapter, urls};
}
test('Capy reads thread codes from issue assignees and skips people, hidden threads and bad IDs', async () => {
  const pages = {'':{items:[{assignees:[{kind:'thread', id:jam(1), code:'JETS-1'}, {kind:'user', id:'user_1', code:null}, {kind:'thread', id:jam(2), code:null}]}], cursor:'2:200'},
    '2:200':{items:[{assignees:[{kind:'thread', id:'nope', code:'JETS-3'}, {kind:'thread', id:jam(4), code:'HARM-4'}]}], cursor:null}};
  const {adapter, urls} = capy(url => Response.json(pages[url.searchParams.get('cursor') || '']));
  assert.deepEqual(await adapter.linkMatches(), [{code:'JETS-1', id:jam(1)}, {code:'HARM-4', id:jam(4)}]);
  assert.match(urls[0], /^issues\?status=all&order=updated&direction=desc&limit=200$/);
});
test('Capy reports an unknown code as not found and rejects a different code in the answer', async () => {
  for (const status of [400, 404, 422]) await assert.rejects(capy(() => Response.json({}, {status})).adapter.context('code', 'JETS-1'), {code:'not-found'});
  await assert.rejects(capy(() => Response.json({id:jam(1), code:'JETS-2'})).adapter.context('code', 'JETS-1'), /changed/);
});
test('Capy opens a subagent read only, including when its messages load first', async () => {
  const id = jam(9), respond = url => {
    const route = url.pathname.replace('/api/v1/', '');
    if (route === 'subagents/' + id) return Response.json({id, threadId:jam(1), subagentPath:'2', title:null, status:'done', projectId:'p1'});
    if (route === 'subagents/' + id + '/messages') return Response.json({items:[{id:'m1', source:'assistant', text:'Hi'}], cursor:null});
  };
  const first = capy(respond), item = await first.adapter.context('thread', id);
  assert.deepEqual({...item}, {id, projectId:'p1', title:'Subagent 2', isCaptain:false, readOnly:true, status:'idle'});
  assert.equal((await first.adapter.messages(id, {})).items[0].text, 'Hi');
  const second = capy(respond);
  assert.equal((await second.adapter.messages(id, {after:'e1'})).items[0].text, 'Hi');
  assert.match(second.urls.at(-1), /^subagents\/.*\/messages\?after=e1&limit=30$/);
  await assert.rejects(capy(() => null).adapter.messages(id, {}), {code:'not-found'});
});
