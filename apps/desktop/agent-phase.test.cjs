const test = require('node:test');
const assert = require('node:assert/strict');
const {AgentPhase,duration,waitingOn} = require('./agent-phase.js');
const open = () => {
  const phase = new AgentPhase();
  const send = (at,event,data = {}) => phase.accept({event,data},at);
  send(0,'connection',{state:'streaming'}); send(0,'status',{status:'working'});
  return {phase,send,see:(at,state = 'streaming') => phase.view(state,at)};
};

test('durations stay short and readable',() => {
  assert.deepEqual([0,12900,72000,3720000].map(duration),['0s','12s','1m 12s','1h 02m']);
});
test('turn frames drive thinking, tool, writing and idle with their own timers',() => {
  const {send,see} = open();
  send(10000,'turn',{phase:'start'}); send(20000,'heartbeat');
  assert.deepEqual(see(24000),{tone:'active',label:'Thinking',elapsed:'14s',detail:'',note:'Live · last signal 4s ago'});
  send(25000,'tool_call',{callId:'a',name:'bash',text:'Running the test suite'});
  send(26000,'turn',{phase:'end',outcome:'settled'}); send(27000,'transcript',{id:'a',source:'tool'});
  assert.equal(see(30000).label,'Running tool'); assert.equal(see(30000).elapsed,'5s'); assert.equal(see(30000).detail,'Running the test suite');
  send(31000,'turn',{phase:'start'}); assert.equal(see(33000).label,'Thinking'); assert.equal(see(33000).elapsed,'2s'); assert.equal(see(33000).detail,'');
  send(34000,'assistant',{callId:'b',text:'Done'}); send(35000,'assistant',{callId:'b',text:'.'});
  assert.equal(see(36000).label,'Writing reply'); assert.equal(see(36000).elapsed,'2s');
  send(37000,'transcript',{id:'c',source:'assistant'}); assert.equal(see(37000).label,'Working');
  send(38000,'run',{phase:'end'}); assert.equal(see(39000).label,'Idle'); assert.equal(see(39000).tone,'rest');
  send(40000,'status',{status:'waiting'}); assert.equal(see(40000).label,'Waiting');
});
test('heartbeats keep a long think live; silence freezes the last known phase',() => {
  const {send,see} = open();
  send(10000,'turn',{phase:'start'});
  for (let at = 25000; at <= 310000; at += 15000) send(at,'heartbeat');
  assert.equal(see(310000).tone,'active'); assert.equal(see(310000).elapsed,'5m 00s');
  assert.equal(see(335000).tone,'active');
  assert.deepEqual(see(350000),{tone:'stale',label:'No signal',elapsed:'',detail:'Last seen: thinking for 5m 00s',note:'No update for 40s'});
  send(351000,'heartbeat'); assert.equal(see(351000).label,'Thinking'); assert.equal(see(351000).elapsed,'5m 41s');
});
test('a lost connection never claims current activity, and local frames are not signals',() => {
  const {send,see} = open();
  send(10000,'turn',{phase:'start'}); send(15000,'heartbeat');
  send(20000,'connection',{state:'reconnecting'}); send(20000,'reset'); send(20000,'boundary',{messageId:'x'});
  assert.deepEqual(see(21000,'reconnecting'),{tone:'stale',label:'Reconnecting',elapsed:'',detail:'Last seen: thinking for 5s',note:'No update for 6s'});
  assert.equal(new AgentPhase().view('offline',5000).note,'No live updates yet');
  assert.equal(new AgentPhase().view('mock',5000),null);
});
test('joining mid-turn marks a lower bound; resuming the same turn keeps its timer',() => {
  const {send,see} = open();
  send(100,'turn',{phase:'start'}); assert.equal(see(5000).elapsed,'4s+');
  send(10000,'turn',{phase:'start'}); assert.equal(see(15000).elapsed,'5s');
  send(20000,'connection',{state:'streaming'}); assert.equal(see(20000).label,'Connecting');
  send(20100,'status',{status:'working'}); send(20100,'turn',{phase:'start'});
  assert.equal(see(21000).elapsed,'11s');
  send(30000,'connection',{state:'streaming'}); send(30000,'status',{status:'working'});
  send(31500,'transcript',{id:'new',source:'tool'}); send(33000,'turn',{phase:'start'});
  assert.equal(see(35000).elapsed,'2s+');
});
test('waiting names the best public clue and never reuses an older wait',() => {
  const tool = (name,text,second) => ({source:'tool',tool:name,text,createdAt:new Date(second * 1000).toISOString()});
  const bash = tool('bash','Running the test suite',1), detail = (...args) => waitingOn(...args).detail;
  assert.deepEqual(waitingOn([bash,tool('wait','Waiting on api#212 checks',2)]),{at:2000,detail:'On: api#212 checks'});
  assert.equal(detail([tool('wait','Release checks',2),{source:'assistant',text:'Checking now.',createdAt:new Date(2000).toISOString()}]),'On: Release checks');
  assert.equal(detail([bash,tool('wait','Waiting',2)]),'Last command: Running the test suite');
  assert.equal(detail([bash,tool('wait','Waiting',2)],[{status:'working'},{status:'done'}]),'On: 1 subagent');
  assert.equal(detail([tool('wait','Release checks',2),{source:'assistant',text:'Done.',createdAt:new Date(3000).toISOString()}]),'Resumes on its own');
  assert.deepEqual(waitingOn([]),{at:null,detail:'Resumes on its own'});
});
test('a waiting thread shows its reason, and an answered request does not linger',() => {
  const {phase,send} = open();
  const item = {needsYou:true,ask:{key:'k',kind:'terminal',text:'Sign in to the registry'}};
  const context = {item,polledAt:5000,items:() => [{source:'tool',tool:'wait',text:'CI on the PR',createdAt:new Date(10000).toISOString()}],subagents:[]};
  assert.equal(phase.view('streaming',5000,context).tone,'active');
  send(10000,'turn',{phase:'start'}); send(11000,'run',{phase:'end'}); send(11000,'status',{status:'waiting'});
  assert.deepEqual(phase.view('streaming',20000,context),{tone:'waiting',label:'Waiting',elapsed:'10s',detail:'On: CI on the PR',note:'Live · last signal 9s ago'});
  const asked = phase.view('streaming',20000,{...context,polledAt:15000});
  assert.equal(asked.label,'Needs you'); assert.equal(asked.detail,'Terminal · Sign in to the registry');
  send(21000,'status',{status:'working'}); assert.equal(phase.view('streaming',21000,{...context,polledAt:15000}).tone,'active');
});
