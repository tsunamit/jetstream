const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {createDesk} = require('./desk-operations.cjs');

const key = '11111111-1111-4111-8111-111111111111';
function fixture(t, {calls = {}, ...options} = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-desk-'));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const connection = {key:'', demo:true, generation:0, busy:false, activeWrites:0, status() { return {demo:this.demo}; }, async mode() { return {needsKey:false}; }};
  let emit;
  const supported = {supported:true};
  const adapter = {id:'test', name:'Test', capabilities:Object.fromEntries(['send','unsend','edit','models','modelSelection','create','captainCreation','read','manage','attachments','stream'].map(name => [name, supported])), stop() {}, stream(...args) { calls.stream = args; }, ack(...args) { calls.ack = args; },
    async send(...args) { (calls.send ??= []).push(args); if (calls.fail) throw Error('Rejected capy_secretvalue'); return {id:'m1', deduped:false}; },
    async create(...args) { (calls.create ??= []).push(args); return {id:'t1'}; },
    async receipt(id) { return {id, hasUnreads:false}; },
    async messages() { return {items:[{attachments:[{file:{fileId:'demo-checklist', name:'list.txt', mediaType:'text/plain', sizeBytes:20}}]}]}; }};
  const published = [];
  const desk = createDesk({directory, restart:'Restart', publish:(...args) => published.push(args), saveFile:({file}) => file.name, platform:() => ({}), createAdapter:input => { emit = input.emit; return adapter; }, ...options});
  desk.useConnection(connection); desk.changed();
  return {desk, connection, published, calls, emit:(...args) => emit(...args)};
}

test('update counts only nonblank drafts outside the current scope', async t => {
  const {desk, connection} = fixture(t);
  desk.operations.stashDrafts([['a',''],['b',' \n'],['c','private']]);
  assert.equal(desk.otherDraftCount(), 0);
  connection.demo = false;
  connection.key = 'another';
  desk.changed();
  assert.equal(desk.otherDraftCount(), 1);
  assert.deepEqual(desk.operations.status().drafts, []);
});

test('a retried send reaches the provider once and rejects a reused ID with different text', async t => {
  const {desk, calls} = fixture(t);
  const [first, second] = await Promise.all([desk.invoke('send', ['t1', 'Hello', key]), desk.invoke('send', ['t1', 'Hello', key])]);
  assert.deepEqual(first, {value:{id:'m1', deduped:false}}); assert.deepEqual(second, first);
  assert.equal(calls.send.length, 1);
  assert.match((await desk.invoke('send', ['t1', 'Other', key])).error, /different text/);
  assert.equal(calls.send.length, 1);
});
test('a failed send can be retried and its error hides keys', async t => {
  const {desk, connection, calls} = fixture(t, {calls:{fail:true}});
  assert.deepEqual(await desk.invoke('send', ['t1', 'Hello', key]), {error:'Rejected [redacted]', code:'provider'});
  calls.fail = false;
  assert.equal((await desk.invoke('send', ['t1', 'Hello', key])).value.id, 'm1');
  assert.equal(calls.send.length, 2); assert.equal(connection.activeWrites, 0);
});
test('a retried create reaches the provider once', async t => {
  const {desk, calls} = fixture(t), input = {requestId:key, message:'Start'};
  await Promise.all([desk.invoke('createThread', [input]), desk.invoke('createThread', [input])]);
  assert.equal(calls.create.length, 1);
  assert.match((await desk.invoke('createThread', [{...input, message:'Other'}])).error, /different options/);
});
test('stale views, busy connections, bad receipts and unknown names are refused', async t => {
  const {desk, connection} = fixture(t), {scope, generation} = desk.provider;
  assert.equal((await desk.invoke('send', ['t1', 'Hello', key, {providerContext:{scope, generation:generation - 1}}])).code, 'stale');
  assert.equal((await desk.invoke('threadReceipt', [{id:'t1', action:'read', eventId:'e1'}, {providerContext:{scope, generation}}])).value.hasUnreads, false);
  assert.match((await desk.invoke('threadReceipt', [{id:'t1', action:'read'}])).error, /Invalid read receipt/);
  for (const name of ['constructor', 'nothing']) assert.match((await desk.invoke(name, [])).error, /Unknown operation/);
  connection.busy = true;
  assert.match((await desk.invoke('send', ['t1', 'Hello', key])).error, /in progress/);
  assert.equal((await desk.invoke('status', [])).value.demo, true);
});
test('stream events go to the page that asked, and events from an old connection are dropped', async t => {
  const {desk, published, calls, emit} = fixture(t);
  await desk.invoke('stream', [{id:'t1', token:'k'}, 'ignored'], 'page-1');
  assert.equal(calls.stream[1], 'page-1');
  emit({id:'t1', events:[]}, 'page-1');
  assert.equal(published.length, 1); assert.equal(published[0][0].context, desk.provider.scope); assert.equal(published[0][1], 'page-1');
  desk.provider.generation++;
  emit({id:'t1', events:[]}, 'page-1');
  assert.equal(published.length, 1);
});
test('attachments open only after their message loads, and each shell saves its own way', async t => {
  const {desk} = fixture(t);
  assert.match((await desk.invoke('media', ['t1', 'demo-checklist', 'save'])).error, /Open the message/);
  await desk.invoke('messages', ['t1']);
  assert.equal((await desk.invoke('media', ['t1', 'demo-checklist', 'save'])).value, 'list.txt');
  assert.match((await desk.invoke('media', ['t1', 'demo-checklist', 'preview'])).error, /not a supported raster/);
  assert.match((await desk.attachment('t1', 'demo-checklist').load()).toString(), /Release checklist/);
});
test('a shell can extend an operation, and every connection change is reported', async t => {
  let changes = 0;
  const {desk} = fixture(t, {onChange:() => changes++, platform:shared => ({status:() => ({...shared.status(), extra:true})})});
  assert.equal((await desk.invoke('status', [])).value.extra, true);
  assert.equal(changes, 1);
  await desk.invoke('setMode', ['mock']);
  assert.equal(changes, 2);
});
test('the Mac and web bridges expose the same API', () => {
  const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
  let mac;
  vm.runInNewContext(read('preload.cjs'), {Error, Object, require:() => ({contextBridge:{exposeInMainWorld:(_name, value) => { mac = value; }}, ipcRenderer:{}})});
  const noop = () => {};
  const context = {navigator:{userAgent:'', platform:''}, document:{documentElement:{classList:{add:noop}, dataset:{}}, addEventListener:noop}, location:{hash:''}, crypto:{randomUUID:() => 'page'}, EventSource:class { addEventListener() {} }, addEventListener:noop, setInterval:noop};
  context.window = context;
  vm.runInNewContext(read('web/desk.js'), context);
  const names = value => Object.keys(value).sort();
  assert.deepEqual(names(context.desk).filter(name => name !== 'web'), names(mac));
  assert.deepEqual(names(context.desk.provider), names(mac.provider));
});
