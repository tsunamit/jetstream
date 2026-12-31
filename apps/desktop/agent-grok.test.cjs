const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {AgentHost} = require('./agent-host.cjs');
const agent = require('./agent-grok.cjs');

const fake = String.raw`
const fs = require('fs');
const [log, login, version] = process.argv.slice(1), env = process.env;
const note = value => fs.appendFileSync(log, JSON.stringify(value) + '\n');
const send = value => process.stdout.write(JSON.stringify({jsonrpc:'2.0', ...value}) + '\n');
const off = JSON.parse(env.GROK_CONFIG || '{}').models?.disabled_models ?? [];
const models = [
  {modelId:'own', name:'Own key'},
  {modelId:'fast', name:'Fast', _meta:{supportsReasoningEffort:true, reasoningEfforts:[{value:'low'},{value:'high'}]}}
].filter(model => !off.includes(model.modelId));
const signedIn = !env.GROK_AUTH_PATH && login === 'plan', guard = env.GROK_DISABLE_API_KEY_AUTH === '1';
const key = !guard && (models.some(model => model.modelId === 'own') || !env.GROK_AUTH_PATH && login === 'key' || env.XAI_API_KEY);
const state = {availableModels:models, currentModelId:'fast'};
const update = (value, extra) => send({method:'session/update', params:{sessionId:'s1', update:value, ...extra}});
const say = text => update({sessionUpdate:'agent_message_chunk', content:{type:'text', text}});
const options = [{optionId:'yes', name:'Yes', kind:'allow_once'}, {optionId:'no', name:'No', kind:'reject_once'}];
let turn = null;
const done = stopReason => { send({id:turn, result:{stopReason}}); turn = null; };
const tool = status => update({sessionUpdate:'tool_call_update', toolCallId:'t/1', status});
require('readline').createInterface({input:process.stdin}).on('line', line => {
  const {id, method, params, result} = JSON.parse(line);
  if (method === 'initialize') send({id, result:{authMethods:[...(signedIn ? [{id:'cached_token'}] : []), ...(key ? [{id:'xai.api_key'}] : []), {id:'grok.com'}], _meta:{agentVersion:version, modelState:state}}});
  else if (method === '_x.ai/models/list') send({id, result:{result:state}});
  else if (method === 'authenticate') { note({authenticate:params.methodId, guard, key:'XAI_API_KEY' in env}); send({id, result:{_meta:{auth_mode:'oidc'}}}); }
  else if (method === 'session/new' || method === 'session/load') {
    note({[method]:params._meta, off});
    if (method === 'session/load') update({sessionUpdate:'agent_message_chunk', content:{type:'text', text:'old reply'}}, {_meta:{isReplay:true}});
    send({id, result:{sessionId:'s1', models:state}});
  }
  else if (method === 'session/set_model') { note({model:params.modelId, effort:params._meta?.reasoningEffort}); send({id, result:{}}); }
  else if (method === 'session/cancel') { note('cancel'); if (turn !== null && global.stubborn !== true) done('cancelled'); }
  else if (method === 'session/prompt') {
    turn = id; const text = params.prompt[0].text; note({prompt:text});
    if (text === 'reply') { update({sessionUpdate:'agent_thought_chunk', content:{type:'text', text:'secret'}}); say('Hel'); say('lo'); done('end_turn'); }
    if (text === 'run' || text === 'elsewhere') {
      say('First.');
      update({sessionUpdate:'tool_call', toolCallId:'t/1', title:'Run rm', rawInput:{command:'rm -rf build'}, _meta:{'x.ai/tool':{label:'Shell'}}});
      send({id:0, method:'session/request_permission', params:{sessionId:'s1', toolCall:{toolCallId:'t/1', title:'Run rm', rawInput:{command:'rm -rf build'}}, options}});
      if (text === 'elsewhere') setTimeout(() => { send({method:'_x.ai/session_notification', params:{sessionId:'s1', update:{sessionUpdate:'interaction_resolved', tool_call_id:'t/1'}}}); tool('completed'); done('end_turn'); }, 40);
    }
    if (text === 'script') {
      const command = 'z'.repeat(600);
      send({id:0, method:'session/request_permission', params:{sessionId:'s1', toolCall:{toolCallId:'t/1', title:'Execute \x60' + command + '\x60', rawInput:{command}}, options}});
    }
    if (text.startsWith('long')) {
      const command = text === 'long detail' ? 'x'.repeat(20001) : 'ls', title = text === 'long title' ? 't'.repeat(301) : 'Run it', name = text === 'long label' ? 'y'.repeat(101) : 'Yes';
      update({sessionUpdate:'tool_call', toolCallId:'t/1', title:'Run it'});
      send({id:0, method:'session/request_permission', params:{sessionId:'s1', toolCall:{toolCallId:'t/1', title, rawInput:{command, timeout:5}}, options:[{...options[0], name}, options[1]]}});
    }
    if (text === 'ask') send({id:7, method:'x.ai/ask_user_question', params:{}});
    if (text === 'odd') send({id:7, method:'x.ai/something_new', params:{}});
    if (text === 'die') { say('Half'); setTimeout(() => process.exit(3), 40); }
    if (text === 'wait' || text === 'stubborn') { global.stubborn = text === 'stubborn'; say('Tick'); }
    if (text === 'limit') send({id, error:{code:-32003, message:'raw provider text'}});
  }
  else if (id === 0) { note({answer:result.outcome}); if (turn === null) return; const yes = result.outcome.optionId === 'yes'; if (!yes && result.outcome.outcome === 'cancelled') return; tool(yes ? 'completed' : 'failed'); done(yes ? 'end_turn' : 'cancelled'); }
  else if (id === 7) { note({reply:result ?? 'error'}); done('end_turn'); }
});`;

const until = async check => { for (let i = 0; i < 400; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 10)); } assert.fail('Timed out'); };
function fixture(t, {login = 'plan', version = '1.0.116', ...extra} = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-grok-')), file = path.join(directory, 'log'), events = [];
  const options = {command:process.execPath, args:['-e', fake, file, login, version], stopAfter:150, ...extra};
  const thread = {id:'grok_1', sessionId:null, cwd:directory}, opened = [];
  const open = () => {
    const connection = agent.create({...options, emit:(id, event) => { assert.equal(id, thread.id); events.push(event); if (event.type === 'session') thread.sessionId = event.sessionId; }});
    opened.push(connection); return connection;
  };
  t.after(() => { opened.forEach(connection => connection.dispose()); fs.rmSync(directory, {recursive:true, force:true}); });
  const log = () => fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
  const ends = () => events.filter(event => event.type === 'turn-end');
  const run = async (connection, text, model = null) => { const before = ends().length; await connection.prompt(thread, {text, model}); await until(() => ends().length > before); return ends().at(-1); };
  const approval = async () => { await until(() => events.some(event => event.type === 'approval')); return events.find(event => event.type === 'approval').approval; };
  return {directory, options, thread, open, events, log, ends, run, approval};
}

test('Grok names its own command and sign-in', () => {
  assert.equal(agent.id, 'grok');
  assert.equal(agent.login.split(' ')[0], agent.command);
  assert.ok(!agent.planned);
});
test('a reply streams once, without reasoning, in forced ask mode', async t => {
  const {open, run, events, log} = fixture(t);
  assert.deepEqual(await run(open(), 'reply', {modelId:'fast', reasoningMode:'low'}), {type:'turn-end', outcome:'settled'});
  const reply = events.find(event => event.type === 'message');
  assert.deepEqual(events.filter(event => event.type === 'text').map(event => [event.callId, event.text]), [[reply.callId,'Hel'], [reply.callId,'lo']]);
  assert.deepEqual([reply.source, reply.text, reply.model], ['assistant','Hello','fast']);
  assert.ok(!JSON.stringify(events).includes('secret'));
  assert.deepEqual(log(), [{authenticate:'cached_token', guard:true, key:false}, {'session/new':{yoloMode:false, autoMode:false}, off:['own']}, {model:'fast', effort:'low'}, {prompt:'reply'}]);
});
test('an approval shows the full command and sends back the choice', async t => {
  for (const [choice, outcome] of [['yes','Run rm'], ['no','Run rm (failed)']]) await t.test(choice, async t => {
    const {open, thread, events, ends, approval, log} = fixture(t), connection = open();
    await connection.prompt(thread, {text:'run', model:null});
    assert.deepEqual(await approval(), {id:'0', title:'Run rm', detail:'rm -rf build', options:[{id:'yes', label:'Yes', kind:'allow-once'}, {id:'no', label:'No', kind:'reject-once'}]});
    await connection.answer(thread, '0', choice);
    await until(() => ends().length);
    assert.deepEqual(log().at(-1), {answer:{outcome:'selected', optionId:choice}});
    assert.deepEqual(events.filter(event => event.type === 'message').map(event => [event.source, event.text]), [['assistant','First.'], ['tool',outcome]]);
    await assert.rejects(connection.answer(thread, '0', choice), /already answered/);
  });
});
test('an approval settled by Grok is withdrawn', async t => {
  const {open, run, events} = fixture(t);
  assert.equal((await run(open(), 'elsewhere')).outcome, 'settled');
  assert.deepEqual(events.filter(event => event.type === 'approval-withdrawn'), [{type:'approval-withdrawn', approvalId:'0'}]);
});
test('requests Jetstream cannot show are declined and named in the chat', async t => {
  const {open, run, events, log} = fixture(t), connection = open();
  await run(connection, 'ask');
  assert.deepEqual(log().at(-1), {reply:{outcome:'cancelled'}});
  assert.match(events.find(event => event.type === 'message').text, /asked a question.*declined/);
  await run(connection, 'odd');
  assert.deepEqual(log().at(-1), {reply:'error'});
  assert.match(events.findLast(event => event.type === 'message').text, /doesn't support.*declined/);
});
test('stop cancels the turn, closes an open approval and keeps the partial reply', async t => {
  const {open, thread, events, ends, approval, log} = fixture(t), connection = open();
  await connection.prompt(thread, {text:'run', model:null}); await approval();
  await connection.interrupt(thread);
  assert.deepEqual(ends(), [{type:'turn-end', outcome:'interrupted'}]);
  assert.ok(events.some(event => event.type === 'approval-withdrawn'));
  assert.ok(log().includes('cancel'));
  await connection.prompt(thread, {text:'stubborn', model:null}); await until(() => events.some(event => event.text === 'Tick'));
  await connection.interrupt(thread);
  assert.deepEqual(ends().map(event => event.outcome), ['interrupted','interrupted'], 'A Grok that ignores Stop is killed');
  assert.ok(events.some(event => event.type === 'message' && event.text === 'Tick'));
});
test('stop during startup never sends the message', async t => {
  const {open, thread, ends, log} = fixture(t), connection = open(), sending = connection.prompt(thread, {text:'reply', model:null});
  await connection.interrupt(thread); await sending;
  assert.deepEqual(ends(), [{type:'turn-end', outcome:'interrupted'}]);
  assert.ok(!log().some(entry => entry.prompt));
});
test('a chat resumes after a restart, still asking first and without replaying history', async t => {
  const {open, run, events, log} = fixture(t), first = open();
  await run(first, 'reply'); first.dispose(); events.length = 0;
  await run(open(), 'reply');
  assert.deepEqual(log().findLast(entry => entry['session/load']), {'session/load':{yoloMode:false, autoMode:false}, off:['own']});
  assert.ok(!JSON.stringify(events).includes('old reply'));
});
test('a crash or a limit fails the turn once', async t => {
  const {open, run, events, thread, ends} = fixture(t), connection = open();
  assert.match((await run(connection, 'die')).error, /stopped unexpectedly/);
  assert.equal(events.findLast(event => event.type === 'message').text, 'Half');
  assert.equal((await run(connection, 'reply')).outcome, 'settled', 'The next message starts Grok again');
  await assert.rejects(connection.prompt(thread, {text:'limit', model:null}), /usage limit/);
  assert.equal(ends().length, 2, 'A refused message has no turn end');
});
test('models with their own API key are hidden and refused', async t => {
  const {open, thread, log} = fixture(t), connection = open();
  assert.deepEqual(await connection.models(), {items:[{id:'fast', name:'Fast', reasoningModes:['low','high']}], default:'fast'});
  await assert.rejects(connection.prompt(thread, {text:'reply', model:{modelId:'own'}}), /its own API key/);
  assert.ok(!log().some(entry => entry.prompt || entry.model));
});
test('only a subscription is ready', async t => {
  const saved = process.env.XAI_API_KEY; process.env.XAI_API_KEY = 'stray';
  t.after(() => { if (saved === undefined) delete process.env.XAI_API_KEY; else process.env.XAI_API_KEY = saved; });
  for (const [login, version, state] of [['plan','1.0.121','ready'], ['none','1.0.116','signed-out'], ['key','1.0.116','api-key'], ['plan','1.0.99','outdated']]) await t.test(state, async t => {
    const {open, thread, log} = fixture(t, {login, version}), connection = open();
    assert.equal((await connection.status()).state, state);
    if (login === 'plan') return;
    await assert.rejects(connection.prompt(thread, {text:'reply', model:null}), /grok login/);
    assert.deepEqual(log(), []);
  });
  await t.test('missing', async t => { await assert.rejects(fixture(t, {command:'jetstream-no-such-command'}).open().status(), {code:'ENOENT'}); });
});
test('Grok works through the shared host', async t => {
  const {directory, options} = fixture(t), host = new AgentHost({directory:path.join(directory, 'host'), agents:[{...agent, create:({emit}) => agent.create({...options, emit})}]});
  t.after(() => host.dispose());
  host.attach((batch, page) => host.ack(batch.token, batch.sequence, page));
  assert.equal((await host.list()).items[0].state, 'ready');
  const {id} = await host.create({requestId:'r1', projectId:'grok', message:'run', cwd:directory});
  const now = async () => (await host.conversations())[0];
  let thread; await until(() => { now().then(value => { thread = value; }); return thread?.needsYou; });
  await host.answer({id, approvalId:'0', optionId:'yes'});
  await until(() => { now().then(value => { thread = value; }); return thread.status === 'idle'; });
  assert.deepEqual((await host.page(id)).items.map(item => [item.source, item.text]), [['user','run'], ['assistant','First.'], ['tool','Run rm']]);
  await host.writes;
});
test('a long command keeps its full detail under a plain title', async t => {
  const {open, thread, approval} = fixture(t);
  await open().prompt(thread, {text:'script', model:null});
  const {title, detail} = await approval();
  assert.deepEqual([title, detail], ['Run a command', 'z'.repeat(600)]);
});
test('a request too long to show in full is declined and never offered', async t => {
  for (const message of ['long title','long detail','long label']) await t.test(message, async t => {
    const {directory, options, events, log} = fixture(t), host = new AgentHost({directory:path.join(directory, 'host'), agents:[{...agent, create:({emit}) => agent.create({...options, emit:(id, event) => { events.push(event); emit(id, event); }})}]});
    t.after(() => host.dispose());
    const frames = [];
    host.attach((batch, page) => { frames.push(...batch.events); host.ack(batch.token, batch.sequence, page); });
    const {id} = await host.create({requestId:'r1', projectId:'grok', message, cwd:directory});
    await host.stream({id, token:'sub'});
    await until(() => events.some(event => event.type === 'turn-end'));
    const {approval} = events.find(event => event.type === 'approval');
    assert.deepEqual([approval.title.length, approval.detail.startsWith(message === 'long detail' ? 'x'.repeat(20001) : 'ls'), approval.options[0].label.length], [message === 'long title' ? 301 : 6, true, message === 'long label' ? 101 : 3]);
    assert.ok(approval.detail.includes('"timeout": 5'), 'Everything Grok sent is shown');
    assert.deepEqual(log().at(-1), {answer:{outcome:'selected', optionId:'no'}});
    assert.ok(frames.every(frame => !frame.data?.approvals?.length));
    await host.running(id).commits;
    assert.ok((await host.page(id)).items.some(item => /too long to show in full/.test(item.text)));
    await host.writes;
  });
});
