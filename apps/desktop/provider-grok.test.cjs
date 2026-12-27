const test = require('node:test'), assert = require('node:assert/strict');
const Grok = require('./provider-grok.cjs');
const {Record} = require('./stream-state.js');

const sid = '01a2b947-b8f0-7180-8224-553af04182db';
const update = (body, event, replay) => ({method:'session/update', params:{sessionId:sid, update:body, _meta:event ? {eventId:sid + '-' + event, agentTimestampMs:1798404815157 + event, ...(replay ? {isReplay:true} : {})} : undefined}});
const text = value => ({type:'text', text:value});
const label = {'x.ai/tool':{name:'run_terminal_command', kind:'execute', label:'Run Command'}};
const secret = {rawInput:{command:'printf hi', description:'private argument'}, rawOutput:{output_for_prompt:'private output'}, content:[{type:'content', content:text('private output')}]};
// Shapes recorded from grok 1.0.116 against a fake model server.
const live = [
  update({sessionUpdate:'session_info_update', title:'Say hi'}),
  update({sessionUpdate:'agent_thought_chunk', content:text('secret thought')}, 4),
  update({sessionUpdate:'agent_message_chunk', content:text('Let me check. ')}, 5),
  update({sessionUpdate:'tool_call', toolCallId:'call_1', title:'run_terminal_command', rawInput:secret.rawInput, _meta:label}, 7),
  update({sessionUpdate:'tool_call_update', toolCallId:'call_1', kind:'execute', title:'Execute `printf hi`', ...secret, _meta:label}, 8),
  update({sessionUpdate:'tool_call_update', toolCallId:'call_1', status:'in_progress', ...secret}),
  update({sessionUpdate:'tool_call_update', toolCallId:'call_1', status:'completed', ...secret}, 9),
  update({sessionUpdate:'agent_thought_chunk', content:text('secret thought')}, 11),
  ...['Hello ','from ','Grok.'].map((word, index) => update({sessionUpdate:'agent_message_chunk', content:text(word)}, 12 + index))
];
const replay = [
  update({sessionUpdate:'user_message_chunk', content:text('Say hi')}, 2, true),
  update({sessionUpdate:'agent_thought_chunk', content:text('secret thought')}, 4, true),
  update({sessionUpdate:'agent_message_chunk', content:text('Let me check. ')}, 5, true),
  update({sessionUpdate:'tool_call', toolCallId:'call_1', title:'Execute `printf hi`', status:'completed', ...secret, _meta:label}, 9, true),
  update({sessionUpdate:'agent_thought_chunk', content:text('secret thought')}, 11, true),
  update({sessionUpdate:'agent_message_chunk', content:text('Hello from Grok.')}, 14, true),
  update({sessionUpdate:'turn_completed', stop_reason:'end_turn'}, 18, true)
];

test('Grok starts with every API key removed and API-key sign-in off', () => {
  const source = {PATH:'/bin', HOME:'/home/tester', XAI_API_KEY:'k', GROK_CODE_XAI_API_KEY:'k', GROK_DEPLOYMENT_KEY:'k', OPENAI_API_KEY:'k', CAPY_API_KEY:'k', GROK_DISABLE_API_KEY_AUTH:'0'};
  assert.deepEqual(Grok.environment(source), {PATH:'/bin', HOME:'/home/tester', GROK_DISABLE_API_KEY_AUTH:'1'});
  assert.equal(source.XAI_API_KEY, 'k');
  assert.ok(Grok.launch.args.includes('--no-leader'));
  assert.ok(!Grok.launch.args.some(arg => /approve|yolo/.test(arg)));
});

test('Grok counts only its own saved login as signed in', () => {
  assert.equal(Grok.signInState({authMethods:[{id:'cached_token'},{id:'grok.com'}]}).state, 'signed-in');
  for (const authMethods of [[{id:'grok.com'}], [{id:'xai.api_key'},{id:'grok.com'}], undefined]) {
    const result = Grok.signInState({authMethods});
    assert.equal(result.state, 'signed-out');
    assert.match(result.message, /grok login/);
  }
});

test('Grok errors give a next step and never repeat the raw body', () => {
  const raw = 'Unauthorized from https://private.example/v1: token abc';
  const cases = [
    [{code:'ENOENT', message:'spawn grok ENOENT'}, 'unauthorized', /Install Grok/],
    [{code:-32000, message:'Authentication required', data:raw}, 'unauthorized', /grok login/],
    [{code:-32603, message:'Internal error', data:{message:raw, http_status:401}}, 'unauthorized', /grok login/],
    [{code:-32003, message:'Rate limited', data:raw}, 'rate-limited', /usage limit/],
    [{code:-32603, message:'Internal error', data:{message:raw, http_status:402}}, 'rate-limited', /no usage left/],
    [{code:-32603, message:'Path not found.', data:{code:'FS_NOT_FOUND', detail:raw}}, 'not-found', /could not find/],
    [{code:-32603, message:raw}, 'provider', /Try again/]
  ];
  for (const [error, code, message] of cases) {
    const result = Grok.failure(error);
    assert.equal(result.code, code); assert.match(result.message, message); assert.ok(!result.message.includes('private'));
  }
});

test('a live Grok turn streams, then commits the same messages a resume replays', () => {
  const transcript = new Grok.Transcript(), record = new Record(), frames = [];
  const push = list => { for (const frame of list) { frames.push(frame); record.accept(frame); } };
  push(transcript.user('sent-1', 'Say hi', 'client-key'));
  for (const message of live) push(transcript.accept(message));
  assert.equal([...record.live.values()].at(-1).text, 'Hello from Grok.');
  push(transcript.end('end_turn'));
  assert.equal(record.live.size, 0);
  assert.equal(transcript.title, 'Say hi');
  const resumed = new Grok.Transcript();
  for (const message of replay) resumed.accept(message);
  const shape = items => [...items.values()].map(({id, source, text, tool}) => ({id, source, text, tool}));
  assert.deepEqual(shape(transcript.items).slice(1), shape(resumed.items).slice(1));
  assert.deepEqual(shape(resumed.items).map(item => item.text), ['Say hi','Let me check. ','Execute `printf hi`','Hello from Grok.']);
  assert.equal(resumed.items.get('call_1').tool, 'Run Command');
  assert.doesNotMatch(JSON.stringify([frames, [...resumed.items.values()]]), /secret thought|private/);
});

test('stopping keeps the partial reply and settles running tools', () => {
  const transcript = new Grok.Transcript();
  for (const message of live.slice(0, 5)) transcript.accept(message);
  const frames = transcript.end('cancelled');
  assert.equal(transcript.items.get('call_1').text, 'Execute `printf hi` (stopped)');
  assert.equal(frames.find(frame => frame.event === 'turn').data.outcome, 'aborted');
  assert.equal(transcript.tools.size, 0);
  transcript.accept(live[2]);
  assert.match(transcript.end('cancelled')[0].data.text, /Let me check/);
});

test('an approval shows the command and only answers with an option Grok offered', () => {
  const request = Grok.approval({sessionId:sid, toolCall:{toolCallId:'call_1', title:'Execute `curl x`', rawInput:{command:'curl x'}}, options:[{optionId:'always-allow', name:'Always', kind:'allow_always'},{optionId:'allow-once', name:'Yes, proceed', kind:'allow_once'},{optionId:'reject-once', name:'No', kind:'reject_once'}]});
  assert.equal(request.detail, 'curl x');
  assert.deepEqual(request.options.map(option => option.kind), ['allow_always','allow_once','reject_once']);
  assert.deepEqual(Grok.approvalReply(request, 'allow-once'), {outcome:{outcome:'selected', optionId:'allow-once'}});
  for (const id of [undefined, 'made-up']) assert.deepEqual(Grok.approvalReply(request, id), {outcome:{outcome:'cancelled'}});
  assert.deepEqual(Grok.askFirst, {yoloMode:false, autoMode:false});
});

test('Grok models map to the picker and carry the chosen reasoning level', () => {
  const catalog = Grok.models({currentModelId:'grok-4.6', availableModels:[{modelId:'grok-4.6', name:'Grok 4.6', _meta:{supportsReasoningEffort:true, reasoningEfforts:[{id:'low', value:'low'},{id:'high', value:'high'}]}},{modelId:'grok-4.5', name:'Grok 4.5'}]});
  assert.deepEqual(catalog.items.map(model => model.reasoningModes), [['low','high'],[]]);
  assert.equal(catalog.default.modelId, 'grok-4.6');
  assert.deepEqual(Grok.modelChange(sid, {modelId:'grok-4.6', reasoningMode:'low'}), {sessionId:sid, modelId:'grok-4.6', _meta:{reasoningEffort:'low'}});
  assert.deepEqual(Grok.models(null), {items:[], default:{modelId:null}});
});
