const test=require('node:test'),assert=require('node:assert/strict');
const {selection,runtime}=require('./conversation-settings.js');
const {api}=require('./api.cjs');
const Keymaps=require('./keymaps.js');
const models=[{id:'m1',reasoningModes:['low','high'],fast:true,pro:false,ultrafast:false},{id:'m2',reasoningModes:[],fast:false,pro:true,ultrafast:false}];
test('catalog constrains selection and returns an immutable send snapshot',()=>{
  assert.equal(selection(undefined,models),undefined);
  const value={modelId:'m1',reasoningMode:'high',modes:{fast:true}},snapshot=selection(value,models);
  value.modes.fast=false;assert.equal(snapshot.modes.fast,true);
  for(const invalid of [{modelId:'gone'},{modelId:'m1',reasoningMode:'max'},{modelId:'m2',reasoningMode:'high'},{modelId:'m1',modes:{pro:true}},{modelId:'m1',modes:{daybreak:true}},{modelId:'m1',modes:{fast:'true'}}])assert.throws(()=>selection(invalid,models));
  assert.deepEqual(selection({modelId:'m2',modes:{pro:true}},models),{modelId:'m2',modes:{pro:true}});
});
test('undocumented host-looking metadata never becomes an execution claim',()=>{
  for(const fake of [{machine:'cloud'},{device:{name:'Mac'}},{machineId:'machine_1'},null])assert.match(runtime(fake),/Agent host: unknown.*API/);
});
test('model changes only travel with an explicit queued message',async()=>{
  const calls=[];const client=api('fixture',async(url,init)=>{calls.push([url.pathname,JSON.parse(init.body)]);return Response.json({});});
  const model={modelId:'m1',reasoningMode:'high',modes:{fast:true}};
  await client.send('t1','hello','same-key',model);
  assert.deepEqual(calls,[['/api/v1/threads/t1/message',{text:'hello',delivery:'queue',clientKey:'same-key',model}]]);
});
test('model command follows the leader, supports remapping/unmapping and reports conflicts',()=>{
  const config={...Keymaps.defaults(true),leader:',',mappings:{conversationModel:['<leader>ms']}};
  assert.deepEqual(Keymaps.compile(config,true).find(b=>b.id==='conversationModel').keys,[',','m','s']);
  assert.equal(Keymaps.compile({...config,mappings:{conversationModel:[]}},true).some(b=>b.id==='conversationModel'),false);
  const conflict={...Keymaps.defaults(true),mappings:{reply:['<leader>tm']}};
  assert.throws(()=>Keymaps.migrate(conflict,true),e=>e.config===conflict&&/repair/.test(e.message));
});
test('model rejection has actionable feedback without echoing private server text',async()=>{
  const client=api('fixture',async()=>Response.json({_tag:'ModelSelection.Rejected',message:'private diagnostic'},{status:400}));
  await assert.rejects(client.send('t1','hello','same-key',{modelId:'m1'}),{message:'Selected model was rejected. Reload models and choose again. Your draft and next-message choice are preserved.'});
});
test('strength is claimed only for the message that carried the choice',()=>{
  const {current,describe}=require('./conversation-settings.js');
  const choice={modelId:'x/m1',reasoningMode:'high',modes:{fast:true}},sent=new Map([['mine',choice]]);
  const mine={source:'user',clientKey:'mine'},other={source:'user'},reply={source:'assistant',model:'x/m1'};
  const show=options=>describe(current({sent,...options}),[{id:'x/m1',name:'Model One'}]);
  const text=options=>{const {name,strength}=show(options);return [name,strength].filter(Boolean).join(' · ');};
  assert.equal(text({items:[mine],lastModelId:'x/old'}),'Model One · high · fast');
  assert.equal(text({items:[mine,reply]}),'Model One · high · fast');
  assert.equal(text({items:[mine,reply,other,reply]}),'Model One · strength ?');
  assert.equal(text({items:[mine,{source:'assistant',model:'x/m2'}]}),'m2 · strength ?');
  assert.equal(text({items:[other,reply],created:{modelId:'x/m1'}}),'Model One · default');
  assert.equal(text({items:[other,reply,other],created:choice}),'model ?');
  assert.equal(text({}),'model ?');
});
test('credits show only for models billed to credits, and unknown limits stay unknown',()=>{
  const {capacity,host}=require('./conversation-settings.js');
  const capy={billing:'Capy API',route:'capy'},credit=credits=>capacity(capy,{credits}).limits[0];
  const healthy=credit({remaining:62.4,granted:100});
  assert.deepEqual([healthy.value,healthy.exact,healthy.left,healthy.low],['$62','$62.40 of $100 left',62.4,false]);
  assert.equal(credit({remaining:5,granted:100}).low,true);
  const over=credit({remaining:-3.1,granted:100});
  assert.deepEqual([over.value,over.exact,over.left,over.low],['$3.10','$3.10 over',0,true]);
  assert.equal(credit({remaining:20,granted:null}).left,null);
  assert.equal(capacity(capy,{credits:{remaining:null,unlimited:true}}).text,'unlimited');
  assert.match(capacity(capy,{credits:null,creditsError:'forbidden'}).note,/whole-organization/);
  const grok=capacity({id:'xai/grok',billing:'SuperGrok',route:'member_seat'},{credits:{remaining:62,granted:100}});
  assert.deepEqual([grok.text,grok.limits],['usage ?',[]]);
  assert.equal(host({dock:'d1'},[{id:'d1',name:'studio',online:false}]).text,'dock studio · offline');
  assert.equal(host({device:{name:'Mac'}}).text,'device ?');
});
test('an exhausted limit says when it resets without echoing private server text',async()=>{
  const client=api('fixture',async()=>Response.json({_tag:'ModelSelection.Rejected',message:'private diagnostic',health:{state:'usage_exhausted',resetsAt:'2027-01-01T00:00:00Z'}},{status:400}));
  await assert.rejects(client.send('t1','hello','same-key',{modelId:'m1'}),error=>/^Usage limit reached for this model\. Resets /.test(error.message)&&!/private/.test(error.message));
});
