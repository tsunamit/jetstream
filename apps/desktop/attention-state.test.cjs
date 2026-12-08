const {test}=require('node:test'),assert=require('node:assert/strict');
const {State,status}=require('./activity-state.js');
const data={projects:[{id:'p',name:'Workspace'}],threads:[
  {id:'ask',code:'JET-1',projectId:'p',needsYou:true,status:'waiting',ask:{key:'a',text:'Choose'}},
  {id:'failed',status:'failed'},{id:'unknown'},{id:'idle',status:'idle'},
  {id:'working',status:'working'},{id:'queued',status:'idle',queuedAt:'now'},
  {id:'owed',owed:true,status:'waiting'},{id:'archived',status:'archived',needsYou:true}
],captains:[]};
test('attention lenses use explicit asks and actual running state, not owed/reply heuristics',()=>{
  const model=new State();model.sentReply('idle',100);
  assert.deepEqual(model.locations(data,{lens:'needs'}).map(i=>i.id),['ask']);
  assert.deepEqual(model.locations(data,{lens:'running'}).map(i=>i.id),['queued','working']);
  assert.equal(model.locations(data,{lens:'recent',now:200})[0].source,'Local reply');
  assert.equal(model.locations(data,{lens:'recent',now:86400200}).length,0);
});
test('failed, unknown, needs-me and stale are separate facts, without fabricated details',()=>{
  const rows=new State().locations(data,{lens:'all',stale:true});
  assert.equal(rows.find(i=>i.id==='failed').state,'failed');
  assert.equal(rows.find(i=>i.id==='unknown').state,'unknown');
  assert.equal(rows.find(i=>i.id==='ask').state,'needs-me');
  assert.equal(rows.find(i=>i.id==='ask').location,'Workspace / JET-1');
  assert.ok(rows.every(i=>i.stale&&!i.machine&&!i.diagnostic));
  assert.equal(status({status:'failed',needsYou:true}),'needs-me');
});
test('recent is observed session evidence, not catalog timestamps or idle completion',()=>{
  const model=new State();
  assert.deepEqual(model.locations(data,{lens:'recent'}),[]);
  model.frame('idle',{event:'turn',data:{phase:'start'}},100);
  model.frame('idle',{event:'transcript',data:{id:'m',source:'assistant',text:'Observed result'}},101);
  model.frame('idle',{event:'turn',data:{phase:'end',outcome:'settled'}},102);
  const row=model.locations(data,{lens:'recent'})[0];
  assert.equal(row.id,'idle');assert.equal(row.source,'Observed turn');assert.equal(row.completion.text,'Observed result');
  model.read('idle',102);assert.deepEqual(model.locations(data,{lens:'recent'}),[]);
});
test('lenses never leak unavailable contexts and retain actual captain identity',()=>{
  const model=new State();model.sentReply('missing',100);
  assert.equal(model.locations(data,{lens:'all'}).some(i=>i.id==='missing'),false);
  const d={threads:[{id:'same',title:'Duplicate'}],captains:[{id:'same',title:'Captain',status:'working'}]};
  assert.equal(model.locations(d,{lens:'running'})[0].title,'Captain');
  assert.equal(model.locations(d,{lens:'all'}).length,1);
});
test('lenses can overlap without hiding a working context that also needs input',()=>{
  const model=new State(),d={threads:[{id:'both',status:'working',needsYou:true},{id:'failed',status:'failed',queuedAt:'old queue'}]};
  assert.deepEqual(model.locations(d,{lens:'needs'}).map(i=>i.id),['both']);
  assert.deepEqual(model.locations(d,{lens:'running'}).map(i=>i.id),['both']);
  assert.equal(model.locations(d,{lens:'running'})[0].state,'needs-me');
});
