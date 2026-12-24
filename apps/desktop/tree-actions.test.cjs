const test=require('node:test'),assert=require('node:assert/strict');
const Tree=require('./sidebar-state.js'),K=require('./keymaps.js');
const {api}=require('./api.cjs'),{capyProvider}=require('./provider-capy.cjs'),{demo}=require('./demo.cjs'),{workspace}=require('./workspace.cjs');
const items=rows=>rows.filter(row=>row.item).map(row=>row.item.id).join(' ');

test('tree keys compile beside every default on both platforms and stay out of the reply box',()=>{
  for(const mac of [false,true])for(const binding of K.compile(K.defaults(mac),mac).filter(b=>b.id.startsWith('tree')))assert.equal(binding.scope,'navigator');
});
test('shift moves one or several siblings and stops at both ends',()=>{
  assert.deepEqual(Tree.shift(['a','b','c','d'],['b'],1),['a','c','b','d']);
  assert.deepEqual(Tree.shift(['a','b','c','d'],['b','c'],1),['a','d','b','c']);
  assert.deepEqual(Tree.shift(['a','b','c','d'],['a','c'],-1),['a','c','b','d']);
  assert.deepEqual(Tree.shift(['a','b'],['b'],1),['a','b']);
  assert.deepEqual(Tree.place(['a','x','b','y','c'],['c','a','b']),['c','x','a','y','b'],'other lists keep their slots');
});
test('My order puts new threads first and pins lead with their own order',()=>{
  const state=new Tree.State(),at=n=>new Date(n*1000).toISOString();
  const data={projects:[{id:'p'}],activity:[],captains:[{id:'cap',projectId:'p',isCaptain:true,title:'Captain'}],threads:[
    {id:'a',projectId:'p',title:'a',lastActivityAt:at(1)},{id:'b',projectId:'p',title:'b',lastActivityAt:at(2)},{id:'new',projectId:'p',title:'new',lastActivityAt:at(0)},{id:'crew',projectId:'p',title:'crew',parentId:'cap'}]};
  state.accept(data);
  const c=Tree.config({sort:'manual',order:['a','b','cap'],expanded:['cap']});
  assert.equal(items(state.rows(c,'p')),'new a b cap crew');
  state.accept({...data,pinned:['b','crew']});
  assert.equal(items(state.rows(c,'p')),'b crew new a cap');
  c.pinOrder=['crew','b'];assert.equal(items(state.rows(c,'p')),'crew b new a cap');
  state.accept({...data,pinned:null});assert.equal(items(state.rows(c,'p')),'crew b new a cap','a failed pin read keeps the last known pins');
  assert.equal(items(state.rows(c,'other')),'');
  for(const bad of [{order:['a','a']},{order:[1]},{pinOrder:'a'},{hints:'yes'}])assert.throws(()=>Tree.config(bad));
});
test('the default order ignores activity, and older saved settings move to it once',()=>{
  const state=new Tree.State(),at=n=>new Date(n*1000).toISOString(),thread=(id,made,active)=>({id,projectId:'p',title:id,createdAt:at(made),lastActivityAt:at(active)});
  const accept=threads=>state.accept({projects:[{id:'p'}],activity:[],captains:[],threads});
  accept([thread('old',1,9),thread('mid',2,1),thread('new',3,5)]);
  const c=Tree.defaults();assert.equal(items(state.rows(c,'p')),'new mid old');
  accept([thread('mid',2,99),thread('new',3,5),thread('old',1,50)]);assert.equal(items(state.rows(c,'p')),'new mid old');
  c.order=['old','new','mid'];accept([thread('x',4,1),thread('mid',2,99),thread('y',5,0),thread('new',3,5),thread('old',1,50)]);
  assert.equal(items(state.rows(c,'p')),'y x old new mid');
  assert.equal(Tree.config({version:1,sort:'recent'}).sort,'manual');assert.equal(Tree.config({version:1,sort:'name'}).sort,'name');
  const chosen=Tree.config({version:2,sort:'recent'});assert.equal(chosen.sort,'recent');assert.equal(Tree.config(chosen).sort,'recent');
});
test('insert drops one or several siblings beside a target',()=>{
  assert.deepEqual(Tree.insert(['a','b','c','d'],['a'],'c',true),['b','c','a','d']);
  assert.deepEqual(Tree.insert(['a','b','c','d'],['d','b'],'a',false),['b','d','a','c']);
  assert.deepEqual(Tree.insert(['a','b'],['a'],'a',true),['a','b']);assert.deepEqual(Tree.insert(['a','b'],['a'],'z',true),['a','b']);
});
test('thread actions use the documented endpoints and check a running agent before archiving',async()=>{
  const calls=[];let status='working';
  const fetcher=async(url,init)=>{calls.push([init.method,url.pathname.replace('/api/v1/',''),init.body&&JSON.parse(init.body)]);
    if(url.pathname.endsWith('/pin'))return Response.json({outcomes:[{threadId:'t',outcome:'not_allowed'}]});
    if(url.pathname.endsWith('/crew'))return Response.json({_tag:'capy/CrewRefused',reason:'widening',message:'private text'},{status:409});
    return Response.json({id:'t',status});};
  const adapter=capyProvider({key:'k',mock:false,signal:()=>undefined,transcriptSignal:()=>undefined,emit:()=>{},fetcher});
  assert.deepEqual(await adapter.manage({id:'t',action:'archive'}),{id:'t',confirm:'working'});
  assert.deepEqual(calls.splice(0),[['GET','threads/t',undefined]]);
  await adapter.manage({id:'t',action:'archive',confirmed:true});await adapter.manage({id:'t',action:'rename',value:' New '});await adapter.manage({id:'t',action:'unassign',value:'cap'});
  assert.deepEqual(calls.splice(0),[['POST','threads/t/archive',undefined],['PATCH','threads/t',{title:'New'}],['DELETE','captains/cap/crew/t',undefined]]);
  await assert.rejects(adapter.manage({id:'t',action:'pin'}),/did not allow/);
  await assert.rejects(adapter.manage({id:'t',action:'assign',value:'cap'}),error=>/who can see/.test(error.message)&&!/private text/.test(error.message));
  calls.length=0;
  for(const bad of [{id:'../x',action:'archive'},{id:'t',action:'delete'},{id:'t',action:'rename',value:' '},{id:'t',action:'assign'},{id:'t',action:'pin',extra:1}])await assert.rejects(adapter.manage(bad));
  assert.deepEqual(calls,[]);
});
test('workspace reads only pinned folders, and a failure there never loses the tree',async()=>{
  const client={projects:async()=>({items:[]}),captains:async()=>({items:[]}),threads:async()=>({items:[]}),folders:async()=>({items:[{id:'x',kind:'custom'},{id:'y',kind:'pinned'}]}),folderThreads:async(id,cursor)=>({items:[{id:cursor?'two':'one'}],cursor:cursor?null:'0:one'})};
  assert.deepEqual((await workspace(client)).pinned,['one','two']);
  client.folders=async()=>{throw Error('down');};assert.equal((await workspace(client)).pinned,null);
});
test('sample actions stay offline and isolated per session',async()=>{
  const one=demo(),two=demo();one.archive('t1');one.pin('t2',true);
  assert.equal(one.thread('t1').archived,true);assert.notEqual(two.thread('t1').archived,true);assert.deepEqual(two.activity().pinned,[]);
  for(const item of [...two.activity().threads,...two.activity().captains])assert.ok(Array.isArray(two.messages(item.id).items));
});
