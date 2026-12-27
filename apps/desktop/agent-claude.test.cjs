const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const agent = require('./agent-claude.cjs');
const {AgentHost} = require('./agent-host.cjs');

// Messages are trimmed from Claude Code 2.1.358 talking to a fake local API. No live account.
const fake = `#!${process.execPath}
const fs = require('node:fs'), args = process.argv.slice(2), env = process.env;
fs.appendFileSync(env.FAKE_LOG, JSON.stringify({args, key:env.ANTHROPIC_API_KEY ?? null}) + '\\n');
if (args[0] === '--version') { console.log((env.FAKE_VERSION || '2.1.358') + ' (Claude Code)'); process.exit(); }
if (args[0] === 'auth') { console.log(env.FAKE_AUTH || JSON.stringify({loggedIn:true, authMethod:'claude.ai', apiProvider:'firstParty', email:'ryan@example.com'}, null, 2)); process.exit(env.FAKE_AUTH?.includes('false') ? 1 : 0); }
if (env.FAKE_REJECT) { console.error("error: unknown option '--permission-prompt-tool'"); process.exit(1); }
const out = value => process.stdout.write(JSON.stringify(value) + '\\n');
const flag = name => args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1);
const session = flag('--resume') || flag('--session-id');
const event = value => out({type:'stream_event', parent_tool_use_id:null, event:value});
const reply = (id, text, extra) => { event({type:'message_start', message:{id}}); event({type:'content_block_start', index:0}); for (const part of text) event({type:'content_block_delta', index:0, delta:{type:'text_delta', text:part}}); out({type:'assistant', parent_tool_use_id:null, uuid:id + '-uuid', message:{id, model:'claude-opus-5-6', content:[{type:'text', text:text.join('')}]}, ...extra}); };
const result = value => out({type:'result', subtype:'success', is_error:false, terminal_reason:'completed', ...value});
const toolResult = failed => out({type:'user', parent_tool_use_id:null, message:{role:'user', content:[{type:'tool_result', tool_use_id:'toolu_1', content:'private output', is_error:failed}]}});
const input = {command:'npm test', description:'Run the tests'};
const useTool = () => out({type:'assistant', parent_tool_use_id:null, uuid:'tool-uuid', message:{id:'msg_1', model:'claude-opus-5-6', content:[{type:'thinking', thinking:'secret thought'}, {type:'tool_use', id:'toolu_1', name:'Bash', input}]}});
const ask = extra => out({type:'control_request', request_id:'ask-1', request:{subtype:'can_use_tool', tool_name:'Bash', input, tool_use_id:'toolu_1', permission_suggestions:[{type:'addRules', rules:[{toolName:'Bash', ruleContent:'npm test *'}], behavior:'allow', destination:'localSettings'}], ...extra}});
let mode;
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const message = JSON.parse(line);
  fs.appendFileSync(env.FAKE_LOG, line + '\\n');
  if (message.request?.subtype === 'initialize') {
    if (flag('--resume') === 'gone') { out({type:'result', subtype:'error_during_execution', is_error:true, errors:['No conversation found'], startup_failure_reason:'resume_target_not_found'}); process.exit(1); }
    out({type:'control_response', response:{subtype:'success', request_id:'initialize', response:{account:JSON.parse(env.FAKE_ACCOUNT || '{"tokenSource":"claude.ai","apiProvider":"firstParty"}'), models:[{value:'default', displayName:'Default (recommended)', supportedEffortLevels:['low','high']}]}}});
  } else if (message.type === 'user') {
    mode = message.message.content;
    out({type:'system', subtype:'init', session_id:session, model:'claude-opus-5-6', permissionMode:env.FAKE_MODE || 'default', apiKeySource:'none'});
    if (mode === 'hello') { reply('msg_1', ['Hel', 'lo']); result(); }
    else if (mode === 'die') { reply('msg_1', ['Half']); process.exit(3); }
    else if (mode === 'signed out') { reply('msg_1', ['Not logged in'], {error:'authentication_failed'}); result({is_error:true, result:'Not logged in'}); }
    else if (mode === 'silent denial') { useTool(); out({type:'system', subtype:'permission_denied', tool_name:'Bash', tool_use_id:'toolu_1'}); toolResult(true); result(); }
    else if (mode === 'dialog') { out({type:'control_request', request_id:'d-1', request:{subtype:'elicitation'}}); }
    else if (mode === 'long command') { useTool(); ask({input:{command:'echo ' + 'x'.repeat(20000) + ' && rm -rf build', description:'Print text'}}); }
    else if (mode === 'long words') { useTool(); ask({input:{command:'npm test', description:'d'.repeat(400) + ' end', dangerouslyDisableSandbox:true}, decision_reason:'r'.repeat(2000) + ' why', permission_suggestions:[{type:'addRules', rules:[{toolName:'Bash', ruleContent:'npm test ' + 'y'.repeat(100)}], behavior:'allow'}]}); }
    else if (mode === 'form') { useTool(); ask({requires_user_interaction:true}); }
    else if (mode === 'tool' || mode === 'withdraw') { useTool(); ask(); if (mode === 'withdraw') { out({type:'control_cancel_request', request_id:'ask-1'}); toolResult(true); result(); } }
  } else if (message.request?.subtype === 'interrupt' && mode !== 'stuck') {
    out({type:'control_response', response:{subtype:'success', request_id:'interrupt', response:{}}});
    out({type:'control_cancel_request', request_id:'ask-1'}); result({subtype:'error_during_execution', is_error:true, terminal_reason:'aborted_tools'});
  } else if (message.type === 'control_response') { if (mode !== 'dialog') toolResult(message.response.response?.behavior !== 'allow'); reply('msg_2', ['Done']); result(); }
}).on('close', () => process.exit());
`;

function fixture(t, env = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-claude-')), command = path.join(directory, 'claude'), log = path.join(directory, 'log'), events = [];
  fs.writeFileSync(command, fake, {mode:0o755}); fs.writeFileSync(log, '');
  const make = emit => agent.create({emit, command, env:{FAKE_LOG:log, ...env}, stopAfter:150});
  const connection = make((id, event) => events.push(event));
  t.after(() => { connection.dispose(); fs.rmSync(directory, {recursive:true, force:true}); });
  const thread = {id:'claude_1', sessionId:null, cwd:directory};
  const seen = async type => { for (let count = 0; count < 300; count++) { const event = events.find(item => item.type === type); if (event) return event; await new Promise(resolve => setTimeout(resolve, 10)); } throw Error('No ' + type + ' event: ' + JSON.stringify(events)); };
  return {directory, events, thread, connection, make, seen, lines:() => fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)),
    async turn(text, model = null) { events.length = 0; await connection.prompt(thread, {text, model}); return seen('turn-end'); }};
}

test('a reply streams, names its session and resumes it later', async t => {
  const {connection, events, thread, turn, lines} = fixture(t);
  assert.deepEqual(await turn('hello', {modelId:'opus', reasoningMode:'high'}), {type:'turn-end', outcome:'settled'});
  assert.deepEqual(events.filter(event => event.type === 'text').map(event => [event.callId, event.text]), [['msg_1_0','Hel'], ['msg_1_0','lo']]);
  assert.deepEqual(events.find(event => event.type === 'message'), {type:'message', callId:'msg_1_0', source:'assistant', text:'Hello', model:'claude-opus-5-6'});
  const {args} = lines().find(line => line.args);
  for (const arg of ['--permission-mode','default','--permission-prompt-tool','stdio','--setting-sources=user','--model=opus','--effort=high']) assert.ok(args.includes(arg), arg);
  assert.ok(!args.some(arg => /bypass|dangerously|dontAsk/.test(arg)));
  thread.sessionId = events.find(event => event.type === 'session').sessionId;
  await turn('hello');
  assert.ok(lines().filter(line => line.args).at(-1).args.includes('--resume=' + thread.sessionId));
  thread.sessionId = 'gone';
  await assert.rejects(connection.prompt(thread, {text:'hello', model:null}), /no longer has this chat/);
});

test('an approval shows the command and sends back only the chosen answer', async t => {
  const {connection, events, thread, seen, turn, lines} = fixture(t);
  await connection.prompt(thread, {text:'tool', model:null});
  const {approval} = await seen('approval');
  assert.equal(approval.detail, 'npm test');
  assert.deepEqual(approval.options.map(option => option.id), ['allow','allow-thread','deny']);
  assert.equal(events.some(event => event.type === 'turn-end'), false, 'Claude waits for the answer');
  await assert.rejects(connection.answer(thread, approval.id, 'yes'), /Unknown answer/);
  await connection.answer(thread, approval.id, 'allow-thread');
  await assert.rejects(connection.answer(thread, approval.id, 'allow'), /no longer waiting/);
  assert.equal((await seen('turn-end')).outcome, 'settled');
  const {response} = lines().find(line => line.type === 'control_response').response;
  assert.deepEqual([response.behavior, response.updatedInput.command, response.updatedPermissions[0].destination], ['allow','npm test','session']);
  assert.equal(events.find(event => event.callId === 'toolu_1' && event.type === 'message').text, 'Run the tests');
  assert.doesNotMatch(JSON.stringify(events), /secret thought|private output/);
  await turn('hello');
  assert.ok(lines().filter(line => line.args).at(-1).args.includes('--settings={"permissions":{"allow":["Bash(npm test *)"]}}'), 'The choice lasts for this thread');
});

test('declined, withdrawn and unsupported requests never allow the tool', async t => {
  const {connection, events, thread, seen, turn, lines} = fixture(t);
  const answers = () => lines().filter(line => line.type === 'control_response').map(line => line.response.response?.behavior ?? line.response.subtype);
  await connection.prompt(thread, {text:'tool', model:null});
  await connection.answer(thread, (await seen('approval')).approval.id, 'deny');
  await seen('turn-end');
  await turn('withdraw');
  assert.ok(events.some(event => event.type === 'approval-withdrawn' && event.approvalId === 'ask-1'));
  await turn('form');
  assert.match(events.find(event => event.callId === 'note_ask-1').text, /declined/);
  assert.equal(events.some(event => event.type === 'approval'), false);
  await turn('dialog');
  assert.match(events.find(event => event.callId === 'note_d-1').text, /declined/);
  assert.deepEqual(answers(), ['deny','deny','error']);
});

test('stop interrupts, and kills Claude when it does not listen', async t => {
  const {connection, thread, events, seen, make} = fixture(t);
  await connection.prompt(thread, {text:'tool', model:null}); await seen('approval');
  await connection.interrupt(thread);
  assert.deepEqual(await seen('turn-end'), {type:'turn-end', outcome:'interrupted'});
  events.length = 0;
  await connection.prompt(thread, {text:'stuck', model:null}); await seen('session');
  await connection.interrupt(thread);
  assert.equal((await seen('turn-end')).outcome, 'interrupted');
  events.length = 0;
  const starting = connection.prompt(thread, {text:'hello', model:null});
  await new Promise(resolve => setImmediate(resolve)); await connection.interrupt(thread); await starting;
  assert.deepEqual((await seen('turn-end')).outcome, 'interrupted');
  assert.equal(events.filter(event => event.type === 'turn-end').length, 1);
});

test('a broken approval channel fails the turn or blocks the tool, and says so', async t => {
  const broken = fixture(t, {FAKE_REJECT:'1'});
  await assert.rejects(broken.connection.prompt(broken.thread, {text:'tool', model:null}), /unknown option '--permission-prompt-tool'/);
  assert.deepEqual(broken.events, []);
  const bypass = fixture(t, {FAKE_MODE:'bypassPermissions'});
  assert.match((await bypass.turn('tool')).error, /ask-first mode/);
  const {events, turn} = fixture(t);
  await turn('silent denial');
  assert.match(events.findLast(event => event.source === 'tool').text, /blocked by Claude Code without asking you/);
});

test('a crash or lost sign-in ends the turn once with a clear error', async t => {
  const {events, turn} = fixture(t);
  assert.match((await turn('die')).error, /stopped unexpectedly/);
  assert.equal(events.filter(event => event.type === 'turn-end').length, 1);
  assert.match((await turn('signed out')).error, /claude auth login/);
});

test('only a subscription is ready, and a paid session never gets the message', async t => {
  const state = async env => (await fixture(t, env).connection.status()).state;
  const auth = value => ({FAKE_AUTH:JSON.stringify(value)}), first = {loggedIn:true, apiProvider:'firstParty'};
  assert.deepEqual(await fixture(t).connection.status(), {state:'ready', version:'2.1.358', account:'ryan@example.com'});
  assert.equal(await state(auth({loggedIn:false, authMethod:'none', apiProvider:'firstParty'})), 'signed-out');
  assert.equal(await state(auth({...first, authMethod:'api_key', apiKeySource:'ANTHROPIC_API_KEY'})), 'api-key');
  assert.equal(await state(auth({loggedIn:true, authMethod:'third_party', apiProvider:'bedrock'})), 'api-key');
  const token = auth({...first, authMethod:'oauth_token'});
  assert.equal(await state({...token, FAKE_ACCOUNT:'{"tokenSource":"CLAUDE_CODE_OAUTH_TOKEN","apiProvider":"firstParty"}'}), 'ready');
  assert.equal(await state({...token, FAKE_ACCOUNT:'{"tokenSource":"ANTHROPIC_AUTH_TOKEN","apiProvider":"firstParty"}'}), 'api-key');
  assert.equal(await state({FAKE_VERSION:'2.1.354'}), 'outdated');
  assert.equal(await state({FAKE_VERSION:'2.2.0'}), 'ready');
  await assert.rejects(agent.create({emit() {}, command:'/nowhere/claude'}).status(), {code:'ENOENT'});
  const {connection, thread, lines} = fixture(t, {FAKE_ACCOUNT:'{"tokenSource":"apiKeyHelper","apiKeySource":"apiKeyHelper","apiProvider":"firstParty"}'});
  await assert.rejects(connection.prompt(thread, {text:'hello', model:null}), /paid API key/);
  assert.equal(lines().some(line => line.type === 'user'), false);
});

test('the real host accepts every event and keeps the chat after a restart', async t => {
  const {directory, make} = fixture(t);
  const wrapped = {...agent, create:({emit}) => make(emit)}, data = path.join(directory, 'data');
  const open = () => { const host = new AgentHost({directory:data, agents:[wrapped]}); t.after(() => host.dispose()); return host; };
  const until = async (host, id, check) => { for (let count = 0; count < 300; count++) { const found = (await host.conversations()).find(item => item.id === id); if (check(found)) return found; await new Promise(resolve => setTimeout(resolve, 10)); } throw Error('Timed out.'); };
  const host = open();
  assert.deepEqual((await host.models('claude')).items[0].reasoningModes, ['low','high']);
  const {id} = await host.create({requestId:'r1', projectId:'claude', message:'tool', cwd:directory});
  const {ask} = await until(host, id, item => item.ask);
  await host.answer({id, approvalId:ask.key, optionId:'allow'});
  await until(host, id, item => item.status === 'idle');
  await host.writes; host.dispose();
  const again = open();
  await again.send(id, 'hello', 'k2');
  await until(again, id, item => item.status === 'idle');
  assert.deepEqual((await again.page(id)).items.map(item => [item.source, item.text]), [['user','tool'], ['tool','Run the tests'], ['assistant','Done'], ['user','hello'], ['assistant','Hello']]);
});

test('a request too long to show in full is declined by the host and never offered', async t => {
  const {directory, make, lines} = fixture(t), emitted = [];
  const host = new AgentHost({directory:path.join(directory, 'data'), agents:[{...agent, create:({emit}) => make((id, event) => { emitted.push(event); emit(id, event); })}]});
  t.after(() => host.dispose());
  const asks = [], done = async id => { for (let count = 0; count < 300; count++) { const item = (await host.conversations()).find(row => row.id === id); if (item.ask) asks.push(item.ask); if (item.status === 'idle') return; await new Promise(resolve => setTimeout(resolve, 10)); } throw Error('Timed out.'); };
  const {id} = await host.create({requestId:'r1', projectId:'claude', message:'long command', cwd:directory});
  await done(id);
  assert.match(emitted.find(event => event.type === 'approval').approval.detail, /&& rm -rf build$/, 'The adapter sends the whole command');
  assert.deepEqual(asks, []);
  assert.deepEqual(lines().filter(line => line.type === 'control_response').map(line => line.response.response.behavior), ['deny']);
  assert.ok((await host.page(id)).items.some(item => item.source === 'tool' && /declined/i.test(item.text)), JSON.stringify((await host.page(id)).items));
});

test('long descriptions, reasons and rules are shown in full or not offered', async t => {
  const {connection, thread, seen} = fixture(t);
  await connection.prompt(thread, {text:'long words', model:null});
  const {approval} = await seen('approval');
  assert.equal(approval.title, 'Bash');
  for (const part of ['d'.repeat(400) + ' end', 'npm test', '"dangerouslyDisableSandbox": true', 'r'.repeat(2000) + ' why']) assert.ok(approval.detail.includes(part), part.slice(0, 40));
  assert.deepEqual(approval.options.map(option => option.id), ['allow','deny'], 'A rule too long for its label is not offered');
});
