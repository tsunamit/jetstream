const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const agent = require('./agent-codex.cjs');
const {AgentHost} = require('./agent-host.cjs');

const fake = String.raw`
const fs = require('node:fs'), log = process.argv[1], mode = process.argv[2];
const send = value => process.stdout.write(JSON.stringify(value) + '\n');
const note = (method, params) => send({method, params:{threadId:'native-1', turnId:turn, ...params}});
let turn = '', turns = 0, asked = 0, signedIn = mode;
const done = (status = 'completed', error = null) => note('turn/completed', {turn:{id:turn, status, error}});
const item = (phase, value) => note('item/' + phase, {item:value});
const say = text => { item('started', {type:'agentMessage', id:'msg.1', text:''}); for (const delta of text.match(/.{1,4}/gs)) note('item/agentMessage/delta', {itemId:'msg.1', delta}); item('completed', {type:'agentMessage', id:'msg.1', text}); };
const command = status => ({type:'commandExecution', id:'call_1', command:'touch /etc/x', status, aggregatedOutput:'private output'});
const change = {type:'fileChange', id:'call_2', status:'inProgress', changes:[{path:'/work/a.txt', kind:{type:'add'}, diff:'+hello'}]};
const accounts = {'signed-out':{account:null, requiresOpenaiAuth:true}, 'api-key':{account:{type:'apiKey'}, requiresOpenaiAuth:true}, other:{account:null, requiresOpenaiAuth:false}};
const plays = {
  hello() { item('completed', {type:'reasoning', id:'r1', summary:['private thought']}); say('Hello there'); done(); },
  run() { item('started', command('inProgress')); send({id:asked++, method:'item/commandExecution/requestApproval', params:{threadId:'native-1', turnId:turn, itemId:'call_1', command:'touch /etc/x', cwd:'/work', reason:'Need it', availableDecisions:['accept', {acceptWithExecpolicyAmendment:{execpolicy_amendment:['touch']}}, 'cancel']}}); },
  edit() { item('started', change); send({id:asked++, method:'item/fileChange/requestApproval', params:{threadId:'native-1', turnId:turn, itemId:'call_2'}}); },
  child() { note('thread/started', {thread:{id:'child', parentThreadId:'native-1'}}); send({id:asked++, method:'item/commandExecution/requestApproval', params:{threadId:'child', turnId:'x', itemId:'c', command:'ls'}}); },
  withdraw() { plays.run(); setTimeout(() => { note('serverRequest/resolved', {requestId:0}); say('Moved on'); done(); }, 30); },
  ask() { send({id:asked++, method:'item/tool/requestUserInput', params:{threadId:'native-1', turnId:turn, itemId:'q', questions:[{id:'a', question:'Which?'}]}}); },
  long() { send({id:asked++, method:'item/commandExecution/requestApproval', params:{threadId:'native-1', turnId:turn, itemId:'c', command:'x'.repeat(30000)}}); },
  strange() { send({id:asked++, method:'account/chatgptAuthTokens/refresh', params:{}}); },
  slow() { note('item/agentMessage/delta', {itemId:'msg.1', delta:'Partial'}); }, stuck() {},
  die() { note('item/agentMessage/delta', {itemId:'msg.1', delta:'Partial'}); setTimeout(() => process.exit(1), 20); },
  fail() { done('failed', {message:'unexpected status 401, url: https://api.example', codexErrorInfo:{httpConnectionFailed:{httpStatusCode:401}}}); }
};
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const message = JSON.parse(line), {id, method, params} = message, reply = result => send({id, result});
  fs.appendFileSync(log, line + '\n');
  if (!method) { if (message.result?.decision === 'cancel') { item('completed', command('declined')); done('interrupted'); } else { item('completed', command('completed')); say(JSON.stringify(message.result ?? message.error.code)); done(); } return; }
  if (method === 'initialize') reply({userAgent:'jetstream/' + (mode === 'old' ? '0.99.0' : '0.180.0') + ' (test)'});
  else if (method === 'account/read') reply(accounts[mode] ?? {account:{type:'chatgpt', email:'person@example.test', planType:'plus'}, requiresOpenaiAuth:true});
  else if (method === 'model/list') reply({data:[{model:'gpt-6-sol', displayName:'GPT-6-Sol', isDefault:true, supportedReasoningEfforts:[{reasoningEffort:'high'}]}, {model:'secret', displayName:'Hidden', hidden:true, supportedReasoningEfforts:[]}]});
  else if (method === 'thread/start') reply({thread:{id:'native-1'}, model:'gpt-6-sol'});
  else if (method === 'thread/resume') mode === 'busy' ? send({id, error:{code:-32600, message:'thread native-1 already has an active writer'}}) : reply({thread:{id:params.threadId}, model:'gpt-6-sol'});
  else if (method === 'turn/start') { turn = 'turn-' + process.pid + '-' + ++turns; reply({turn:{id:turn}}); note('turn/started', {turn:{id:turn}}); plays[params.input[0].text](); }
  else if (method === 'turn/interrupt') { reply({}); if (params.turnId === turn && !process.argv.includes('ignore-stop')) done('interrupted'); }
});`;

const wait = async check => { for (let i = 0; i < 200; i++) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 10)); } throw Error('Timed out.'); };
function fixture(t, mode = 'ready', extra = []) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-codex-')), log = path.join(directory, 'log'), hosts = [];
  const open = () => {
    const events = [], host = new AgentHost({directory, agents:[{...agent, create:({emit}) => agent.create({emit:(id, event) => { events.push(event); emit(id, event); }, command:process.execPath, args:['-e', fake, log, mode, ...extra], stopTimeout:100})}]});
    hosts.push(host);
    return Object.assign(host, {events});
  };
  t.after(async () => { for (const host of hosts) { host.dispose(); await host.writes; } await new Promise(resolve => setTimeout(resolve, 50)); fs.rmSync(directory, {recursive:true, force:true}); });
  const host = open(), start = (message, model) => host.create({requestId:'r1', projectId:'codex', message, cwd:directory, model});
  const sent = method => fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)).filter(message => message.method === method);
  const ended = (from = host, count = 1) => wait(() => from.events.filter(event => event.type === 'turn-end').length >= count && from.events.findLast(event => event.type === 'turn-end'));
  const asked = () => wait(() => [...host.running([...host.threads.keys()][0]).approvals.values()][0]);
  return {host, open, start, sent, ended, asked, directory};
}

test('a reply streams, is saved, and hides reasoning', async t => {
  const {host, start, ended, sent, directory} = fixture(t);
  const {id} = await start('hello', {modelId:'gpt-6-sol', reasoningMode:'high'});
  assert.deepEqual(await ended(), {type:'turn-end', outcome:'settled'});
  assert.equal(host.events.filter(event => event.type === 'text').map(event => event.text).join(''), 'Hello there');
  assert.deepEqual((await wait(async () => { const {items} = await host.page(id); return items.length === 2 && items; })).map(item => item.text), ['hello', 'Hello there']);
  assert.doesNotMatch(JSON.stringify(host.events), /private/);
  const {params} = sent('thread/start')[0];
  assert.deepEqual(params, {cwd:directory, modelProvider:'openai', approvalPolicy:'on-request', approvalsReviewer:'user', sandbox:'workspace-write', model:'gpt-6-sol'});
  assert.equal(sent('turn/start')[0].params.effort, 'high');
});
test('a command waits for an answer and runs once allowed', async t => {
  const {host, start, ended, asked} = fixture(t);
  const {id} = await start('run'), request = await asked();
  assert.equal(request.id, '0'); assert.match(request.detail, /^touch \/etc\/x\n\nIn \/work\n\nReason: Need it/);
  assert.deepEqual(request.options.map(option => [option.label, option.kind]), [['Allow once','allow-once'], ['Always allow this command prefix','allow-always'], ['Decline and stop','reject-once']]);
  await host.answer({id, approvalId:'0', optionId:'0'}); await ended();
  assert.equal(host.events.findLast(event => event.type === 'message').text, '{"decision":"accept"}');
  assert.deepEqual(host.events.filter(event => event.callId?.endsWith('_call_1')).map(event => [event.type, event.text]), [['tool','touch /etc/x'], ['message','touch /etc/x']]);
  assert.doesNotMatch(JSON.stringify(host.events), /private output/);
});
test('declining sends the matching decision', async t => {
  const {host, start, ended, asked} = fixture(t);
  const {id} = await start('run'); await asked();
  await host.answer({id, approvalId:'0', optionId:'2'});
  assert.equal((await ended()).outcome, 'interrupted');
  assert.ok(host.events.some(event => event.type === 'message' && event.text === 'Declined: touch /etc/x'));
});
test('a file change shows its path and diff', async t => {
  const {start, asked} = fixture(t);
  await start('edit');
  assert.equal((await asked()).detail, 'add /work/a.txt\n+hello');
});
test('a subagent asks through the thread that started it', async t => {
  const {host, start, ended, asked} = fixture(t);
  const {id} = await start('child');
  assert.equal((await asked()).detail, 'ls');
  await host.answer({id, approvalId:'0', optionId:'1'}); await ended();
  assert.equal(host.events.findLast(event => event.type === 'message').text, '{"decision":"decline"}');
});
test('a request Codex settles itself is withdrawn', async t => {
  const {host, start, ended} = fixture(t);
  await start('withdraw'); await ended();
  assert.ok(host.events.some(event => event.type === 'approval-withdrawn' && event.approvalId === '0'));
});
test('requests that cannot be shown in full are declined, never approved', async t => {
  for (const [message, result] of [['ask','{"answers":{}}'], ['long','{"decision":"decline"}'], ['strange','-32601']]) {
    const {host, start, ended} = fixture(t);
    await start(message); await ended();
    assert.equal(host.events.findLast(event => event.type === 'message').text, result);
    assert.equal(host.events.some(event => event.type === 'approval'), false);
    assert.equal(host.events.some(event => event.tool === 'Declined'), message !== 'strange');
  }
});
test('stop interrupts the turn, and kills Codex when it does not listen', async t => {
  for (const extra of [[], ['ignore-stop']]) {
    const {host, start, ended} = fixture(t, 'ready', extra);
    const {id} = await start('slow');
    await wait(() => host.events.some(event => event.type === 'text'));
    await host.manage({id, action:'interrupt'});
    assert.deepEqual(await ended(), {type:'turn-end', outcome:'interrupted'});
    await host.send(id, 'hello', 'k2');
    assert.equal((await ended(host, 2)).outcome, 'settled');
  }
});
test('stopping before Codex starts the turn still ends it once', async t => {
  const {host, start, ended} = fixture(t);
  const {id} = await start('stuck');
  await host.manage({id, action:'interrupt'});
  assert.equal((await ended()).outcome, 'interrupted');
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(host.events.filter(event => event.type === 'turn-end').length, 1);
});
test('a thread resumes after a restart with the same safety settings', async t => {
  const {host, open, start, ended, sent} = fixture(t);
  const {id} = await start('hello'); await ended(); await host.writes; host.dispose();
  const again = open();
  await again.send(id, 'hello', 'k2'); await ended(again);
  await again.send(id, 'hello', 'k3'); await ended(again, 2);
  assert.equal(sent('thread/start').length, 1); assert.equal(sent('thread/resume').length, 1);
  const {params} = sent('thread/resume')[0];
  assert.deepEqual([params.threadId, params.approvalPolicy, params.approvalsReviewer, params.sandbox], ['native-1', 'on-request', 'user', 'workspace-write']);
  const calls = (await wait(async () => { const {items} = await again.page(id); return items.length === 6 && items; })).filter(item => item.callId).map(item => item.callId);
  assert.equal(new Set(calls).size, 3, 'Call IDs stay unique when Codex reuses an item ID');
});
test('a crash ends the turn once and the next message starts a new process', async t => {
  const {host, start, ended} = fixture(t);
  const {id} = await start('die'), end = await ended();
  assert.equal(end.outcome, 'failed'); assert.match(end.error, /Codex stopped/);
  await host.send(id, 'hello', 'k2');
  assert.equal((await ended(host, 2)).outcome, 'settled');
  assert.equal(host.events.filter(event => event.type === 'turn-end').length, 2);
});
test('a rejected sign-in says what to run', async t => {
  const {start, ended} = fixture(t);
  await start('fail');
  assert.match((await ended()).error, /codex login/);
});
test('a thread open in another Codex window is explained', async t => {
  const {host, start, ended, open} = fixture(t, 'busy');
  const {id} = await start('hello'); await ended(); await host.writes; host.dispose();
  const again = open(); await again.send(id, 'hello', 'k2');
  await wait(async () => /another Codex window/.test((await again.thread(id)).error));
});
test('only a ChatGPT sign-in is ready, and nothing else starts a turn', async t => {
  for (const [mode, state] of [['ready','ready'], ['signed-out','signed-out'], ['api-key','api-key'], ['other','error'], ['old','outdated']]) {
    const {host, start, sent} = fixture(t, mode), status = await host.status('codex');
    assert.equal(status.state, state);
    if (state === 'ready') { assert.equal(status.account, 'ChatGPT plus'); assert.equal(status.version, '0.180.0'); assert.deepEqual((await host.models('codex')).items.map(item => item.id), ['gpt-6-sol']); continue; }
    await assert.rejects(start('hello'), {code:'unauthorized'});
    assert.equal(sent('turn/start').length, 0);
  }
  const missing = agent.create({emit:() => {}, command:'jetstream-no-such-command'});
  await assert.rejects(missing.status(), {code:'ENOENT'});
});
