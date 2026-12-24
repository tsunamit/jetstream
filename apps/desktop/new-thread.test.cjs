const test=require('node:test'),assert=require('node:assert/strict');
const {ProviderSession}=require('./provider.cjs');
const {capyProvider}=require('./provider-capy.cjs');
const {selection}=require('./workspace.cjs');
const input={requestId:'12345678-1234-1234-1234-123456789012',projectId:'p1',message:'Start this explicitly'};
const captains=[{id:'captain-entity',projectId:'p1',name:'Delivery'},{id:'other',projectId:'p2'},{id:'archived',projectId:'p1',archived:true}];
test('Captain assignment uses the exact permitted same-project catalog ID, never parent or jam inference',()=>{
  assert.equal(selection({...input,captainId:'captain-entity'},[{id:'p1'}],[],captains).captainId,'captain-entity');
  for(const captainId of ['other','archived','jam_inferred','missing'])assert.throws(()=>selection({...input,captainId},[{id:'p1'}],[],captains),/Captain/);
  assert.equal('captainId' in selection(input,[{id:'p1'}],[],captains),false);
});
test('creation catalog exhausts Captains, excludes inaccessible projects and archives, then creates atomically',async()=>{
  const calls=[],controller=new AbortController();
  const provider=capyProvider({key:'fixture',mock:false,signal:()=>controller.signal,transcriptSignal:()=>controller.signal,emit:()=>{},fetcher:async(url,init)=>{
    const u=new URL(url);calls.push({path:u.pathname,method:init.method,body:init.body&&JSON.parse(init.body)});
    if(u.pathname.endsWith('/projects'))return Response.json({items:[{id:'p1',name:'One',privateField:'not exposed'}]});
    if(u.pathname.endsWith('/models'))return Response.json({items:[{id:'m',name:'Model',reasoningModes:['high'],fast:true}],default:{modelId:'m'}});
    if(u.pathname.endsWith('/captains'))return Response.json({items:u.searchParams.has('cursor')?captains.slice(1):captains.slice(0,1),cursor:u.searchParams.has('cursor')?null:'next'});
    if(u.pathname.endsWith('/threads'))return Response.json({_tag:'capy/CrewRefused',message:'private reason'}, {status:409});
    assert.fail('Unexpected mutation '+url);
  }});
  const catalog=await provider.creationOptions();
  assert.deepEqual(catalog.projects,[{id:'p1',name:'One'}]);
  assert.deepEqual(catalog.captains,[{id:'captain-entity',projectId:'p1',name:'Delivery'}]);
  await assert.rejects(provider.create({...input,captainId:'captain-entity'}),e=>e.message==='Captain access refused.');
  assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>c.body),[{...input,captainId:'captain-entity'}]);
  assert.equal(calls.some(c=>c.path.includes('/crew')),false);
  const posts=calls.filter(c=>c.method==='POST').length;
  await assert.rejects(provider.create({...input,captainId:'other'}),/Captain/);
  assert.equal(calls.filter(c=>c.method==='POST').length,posts);
});
test('supported creation does not imply optional model, Captain or machine-size support',async()=>{
  const session=new ProviderSession();let mutations=0;
  session.use({id:'minimal',capabilities:{create:{supported:true},hierarchy:{supported:true}},create:async()=>{mutations++;return {id:'opaque'};},creationOptions:async()=>({projects:[{id:'workspace',name:'Workspace'}],models:[],captains:[]})},'fixture');
  for(const field of [{model:{modelId:'m'}},{captainId:'captain'},{machineSize:'large'}])await assert.rejects(session.call('create',{...input,...field}),{code:'unsupported'});
  assert.equal(mutations,0);assert.equal((await session.call('create',input)).id,'opaque');
});
test('Captain creation sends a trimmed name and brief, checks the model and reuses the documented endpoint',async()=>{
  const {captainSelection}=require('./workspace.cjs'),base={requestId:input.requestId,projectId:'p1',name:' Mobile '};
  assert.deepEqual(captainSelection({...base,brief:' Own the iPad client. '},[{id:'p1'}],[]),{requestId:input.requestId,projectId:'p1',name:'Mobile',brief:'Own the iPad client.'});
  assert.equal('brief' in captainSelection({...base,brief:'  '},[{id:'p1'}],[]),false);
  for(const bad of [{name:' '},{name:'x'.repeat(101)},{projectId:'p2'},{machineSize:'large'},{model:{modelId:'missing'}}])assert.throws(()=>captainSelection({...base,...bad},[{id:'p1'}],[]));
});
test('Mock creation stays local and repeats of one request return one conversation',async()=>{
  const {demo}=require('./demo.cjs'),fixture=demo(),signal=new AbortController().signal;
  const provider=capyProvider({key:'',mock:true,fixture,signal:()=>signal,transcriptSignal:()=>signal,emit(){},fetcher:()=>assert.fail('Mock creation touched HTTP')});
  const body={requestId:input.requestId,projectId:'p1',message:'Try it',captainId:'c1'};
  const first=await provider.create(body),again=await provider.create(body);
  assert.equal(first.id,again.id);assert.equal(first.parentId,'c1');
  const captain=await provider.createCaptain({requestId:'22222222-2222-4222-8222-222222222222',projectId:'p1',name:'Docs'});
  assert.equal(captain.isCaptain,true);assert.equal((await provider.workspace()).captains.filter(c=>c.id===captain.id).length,1);
  assert.equal(demo().captains().items.some(c=>c.id===captain.id),false);
});
test('tree a and A create while a still replies elsewhere, and other conflicts stay rejected',()=>{
  const K=require('./keymaps.js'),bindings=K.compile(K.defaults(false));
  const first=scope=>bindings.find(b=>K.activeScopes(scope).includes(b.scope)&&b.keys.join()==='a')?.id;
  assert.equal(first('navigator'),'newThreadHere');assert.equal(first('chat'),'reply');
  assert.throws(()=>K.compile({...K.defaults(false),mappings:{newThreadHere:['j']}}),/conflicts/);
});
