const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {AgentHost} = require('./agent-host.cjs');
const {ProviderSession} = require('./provider.cjs');
const {withAgents} = require('./provider-agents.cjs');
const {memoryProvider} = require('./provider-memory.cjs');

const settle = () => new Promise(resolve => setTimeout(resolve, 80));
const options = [{id:'yes', label:'Allow once', kind:'allow-once'}, {id:'no', label:'Decline', kind:'reject-once'}];
function fixture(t, state = 'ready') {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-agents-')), calls = [], batches = [], control = {state};
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const agent = {id:'codex', name:'Codex', command:'codex', login:'codex login', install:'https://example.com', create({emit}) {
    control.emit = emit;
    return {
      status:async () => ({state:control.state}), models:async () => ({items:[{id:'big', name:'Big', reasoningModes:['high']}], default:'big'}),
      async prompt(thread, input) { calls.push(['prompt', thread, input]); if (control.refuse) throw Error('Refused'); emit(thread.id, {type:'session', sessionId:'native-1'}); },
      async interrupt(thread) { calls.push(['interrupt', thread.id]); emit(thread.id, {type:'turn-end', outcome:'interrupted'}); },
      async answer(thread, approvalId, optionId) { calls.push(['answer', approvalId, optionId]); },
      dispose() { calls.push(['dispose']); }
    };
  }};
  const open = () => { const host = new AgentHost({directory, agents:[agent]}); host.attach((batch, page) => { batches.push(batch); host.ack(batch.token, batch.sequence, page); }); return host; };
  const host = open(), start = message => host.create({requestId:'r1', projectId:'codex', message, cwd:directory});
  return {host, open, start, control, calls, batches, directory, events:() => batches.flatMap(batch => batch.events)};
}

test('a turn streams, saves its messages and survives a restart', async t => {
  const {host, open, start, control, calls, events} = fixture(t);
  const {id} = await start('Say hello\nplease');
  await host.stream({id, token:'sub'}); await settle();
  control.emit(id, {type:'text', callId:'c1', text:'Hel'}); control.emit(id, {type:'text', callId:'c1', text:'lo'});
  await settle();
  control.emit(id, {type:'message', callId:'c1', source:'assistant', text:'Hello', model:'big'});
  control.emit(id, {type:'message', callId:'tool-1', source:'tool', text:'ls', tool:'Shell'});
  control.emit(id, {type:'turn-end', outcome:'settled'});
  await settle();
  assert.deepEqual(events().filter(frame => frame.event === 'assistant').map(frame => frame.data.text), ['Hello']);
  assert.deepEqual(events().filter(frame => frame.event === 'transcript').map(frame => [frame.id, frame.data.source, frame.data.text]), [['e1','user','Say hello\nplease'], ['e2','assistant','Hello'], ['e3','tool','ls']]);
  assert.equal(events().findLast(frame => frame.event === 'tool_call'), undefined);
  assert.equal((await host.page(id)).items[2].id, 'tool-1', 'A tool message keeps its call ID, which clears the live preview');
  await host.writes;
  const again = open(), [saved] = await again.conversations();
  assert.deepEqual([saved.id, saved.title, saved.status, saved.hasUnreads], [id, 'Say hello', 'idle', true]);
  assert.equal((await again.receipt(id, 'read', 'e3')).hasUnreads, false);
  await again.send(id, 'More', 'k2'); await settle();
  assert.deepEqual(calls.at(-1)[1].sessionId, 'native-1', 'The next prompt carries the saved session');
});

test('messages wait for the running turn, can be taken back, and are never sent twice', async t => {
  const {host, start, control, calls} = fixture(t);
  const {id} = await start('One');
  const second = await host.send(id, 'Two', 'k2'), third = await host.send(id, 'Three', 'k3');
  assert.equal((await host.send(id, 'Two', 'k2')).deduped, true);
  assert.deepEqual(await host.messageAction({threadId:id, id:second.id, action:'cancel'}), {outcome:'cancelled'});
  await settle(); assert.equal(calls.filter(call => call[0] === 'prompt').length, 1);
  control.emit(id, {type:'turn-end', outcome:'settled'}); await settle();
  assert.deepEqual(calls.filter(call => call[0] === 'prompt').map(call => call[2].text), ['One', 'Three']);
  assert.deepEqual(await host.messageAction({threadId:id, id:third.id, action:'cancel'}), {outcome:'tooLate'});
});

test('an approval marks the thread, takes one listed answer and can be withdrawn', async t => {
  const {host, start, control, calls} = fixture(t);
  const {id} = await start('Go'); await settle();
  control.emit(id, {type:'approval', approval:{id:'0', title:'Run a command', detail:'rm x', options}});
  assert.deepEqual((await host.conversations())[0].ask, {key:'0', text:'Run a command'});
  await assert.rejects(host.answer({id, approvalId:'0', optionId:'always'}), /listed answers/);
  await host.answer({id, approvalId:'0', optionId:'no'});
  assert.deepEqual(calls.at(-1), ['answer', '0', 'no']);
  await assert.rejects(host.answer({id, approvalId:'0', optionId:'yes'}), /already answered/);
  control.emit(id, {type:'approval', approval:{id:'1', title:'Edit', detail:'', options}});
  control.emit(id, {type:'approval-withdrawn', approvalId:'1'});
  assert.equal((await host.conversations())[0].needsYou, undefined);
  assert.throws(() => control.emit(id, {type:'approval', approval:{id:'2', title:'Edit', options:[{id:'x', label:'X', kind:'maybe'}]}}), /Invalid approval/);
});

test('a request too long to show in full is declined, never cut and offered', async t => {
  const {host, start, control, calls} = fixture(t);
  const {id} = await start('Go'); await settle();
  control.emit(id, {type:'approval', approval:{id:'0', title:'Run a command', detail:'x'.repeat(20000), options}});
  assert.equal(host.stateOf(host.threads.get(id)).data.approvals[0].detail.length, 20000, 'The longest allowed request is shown whole');
  control.emit(id, {type:'approval-withdrawn', approvalId:'0'});
  control.emit(id, {type:'approval', approval:{id:'1', title:'Run a command', detail:'x'.repeat(20001), options}});
  await settle();
  assert.deepEqual(calls.at(-1), ['answer', '1', 'no']);
  assert.equal((await host.conversations())[0].needsYou, undefined);
  assert.match((await host.page(id)).items.at(-1).text, /Declined a request that was too long/);
  assert.match(host.stateOf(host.threads.get(id)).data.error, /too long to show in full/);
  control.emit(id, {type:'approval', approval:{id:'2', title:'y'.repeat(301), options:[options[0]]}});
  await settle();
  assert.deepEqual(calls.at(-1), ['interrupt', id], 'With no way to decline, the turn stops');
});

test('only a subscription sign-in can start or continue a thread', async t => {
  const {host, start, control, calls} = fixture(t, 'signed-out');
  await assert.rejects(start('Go'), {code:'unauthorized', message:/codex login/});
  control.state = 'api-key';
  await assert.rejects(start('Go'), /paid API key/);
  assert.deepEqual(calls, []);
  assert.deepEqual((await host.conversations()), []);
});

test('a refused prompt and a closed app leave a clear failure', async t => {
  const {host, open, start, control} = fixture(t);
  control.refuse = true;
  const {id} = await start('Go'); await settle();
  assert.equal((await host.conversations())[0].status, 'failed');
  control.refuse = false; await host.send(id, 'Again', 'k2'); await settle(); await host.writes;
  const [saved] = await open().conversations();
  assert.equal(saved.status, 'failed');
});

test('agent threads sit beside the main provider without changing it', async t => {
  const {host, start} = fixture(t), session = new ProviderSession();
  const base = memoryProvider({emit:() => {}});
  session.use(withAgents(base, host, () => {}), 'account');
  const {id} = await start('Go');
  const workspace = await session.call('workspace');
  assert.deepEqual(workspace.projects.map(item => item.id), ['p1', 'codex']);
  assert.deepEqual(workspace.threads.map(item => item.id), ['t1', 't2', id]);
  assert.equal((await session.call('models', 't1')).items[0].id, 'memory/model');
  assert.equal((await session.call('models', id)).items[0].id, 'big');
  assert.equal((await session.call('send', 't1', 'Hi', 'k9')).id, 'message/1');
  assert.deepEqual(session.describe().agents.map(agent => agent.id), ['codex']);
  session.use(base, 'account');
  await assert.rejects(session.call('agentList'), {code:'unsupported'});
});
