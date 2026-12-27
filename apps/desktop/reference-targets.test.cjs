const test=require('node:test'),assert=require('node:assert/strict');
const targets=require('./reference-targets.js'),K=require('./keymaps.js');
const {links}=require('./provider-capy.cjs').capyProvider({emit(){}});
const R={...targets,resolve:(value,context)=>targets.resolve(value,{links,...context})};
test('references resolve only fixed internal routes, exact Drive copies and safe external HTTPS',()=>{
  const context={attachments:[{file:{fileId:'f1',name:'proof.png'}}],references:[{location:'captain-one',path:'renders/proof.png',version:'v1',fileId:'f1'}]};
  assert.deepEqual(R.resolve('capy://thread/jam_abc'),{kind:'thread',id:'jam_abc',label:'thread jam_abc'});
  assert.equal(R.resolve('capy://captain/c1').kind,'captain');
  assert.equal(R.resolve('capy://message/m1').kind,'message');
  assert.equal(R.resolve('drive://captain-one/renders/proof.png',context).fileId,'f1');
  assert.equal(R.resolve('drive://captain-two/renders/proof.png',context).kind,'unavailable');
  assert.equal(R.resolve('capy-file:f1',context).fileId,'f1');
  assert.equal(R.resolve('capy-file:missing',context).kind,'unavailable');
  assert.equal(R.resolve('capy://thread/../../x').kind,'unavailable');
  assert.equal(R.resolve('capy://thread/t1?command=exec').kind,'unavailable');
  for(const url of ['javascript:alert(1)','file:///etc/passwd','command:run','data:text/html,hi','https://user:token@host/path','https://host:444/path','/Users/ryan/secret','../file','http://host'])assert.equal(R.resolve(url,context),null,url);
  assert.equal(R.resolve('https://example.com/help').kind,'external');
  assert.equal(R.resolve('capy-file:missing',{attachments:{},references:null}).kind,'unavailable');
});
test('workspace mappings require exact unique identities and preserve captain types without invented codes',()=>{
  const rows=[{id:'t1',code:'JET-1'},{id:'c1',code:'JET-C1',isCaptain:true}];
  assert.equal(R.entity({kind:'code',id:'JET-1'},rows).item.id,'t1');
  assert.equal(R.entity({kind:'captain',id:'c1'},rows).item.isCaptain,true);
  assert.match(R.entity({kind:'thread',id:'c1'},rows).error,/type/);
  assert.match(R.entity({kind:'code',id:'JET-10'},rows).error,/not in/);
  assert.match(R.entity({kind:'code',id:'JET-1'},[...rows,{id:'t2',code:'JET-1'}]).error,/ambiguous/);
  assert.equal(R.entity({kind:'code',id:'JET-1'},[...rows,rows[0]]).item.id,'t1');
});
test('gd is chat scoped, configurable, unmap-able and conflicts are reported without mutating overrides',()=>{
  const config=K.defaults(true);
  assert.deepEqual(K.compile(config,true).find(row=>row.id==='chatReference').keys,['g','d']);
  config.mappings.chatReference=['go'];
  assert.deepEqual(K.compile(config,true).find(row=>row.id==='chatReference').keys,['g','o']);
  config.mappings.chatReference=[];
  assert.ok(!K.compile(config,true).some(row=>row.id==='chatReference'));
  config.mappings.chatReference=['j'];assert.throws(()=>K.compile(config,true),/conflict|already|same/i);
});
test('public live commits preserve bounded sender and Drive identities without private fields or tickets',()=>{
  const {sanitize}=require('./stream.cjs');
  const payload={id:'message',source:'assistant',text:'Delivered',sender:{id:'captain-id',relation:'captain',secret:'private'},references:[{location:'captain-one',path:'renders/proof.png',version:'v1',fileId:'f1',url:'https://signed.invalid/ticket',secret:'private'}]};
  const frame=sanitize({event:'transcript',data:JSON.stringify(payload)});
  assert.deepEqual(frame.data.sender,{id:'captain-id',relation:'captain'});
  assert.deepEqual(frame.data.references,[{location:'captain-one',path:'renders/proof.png',version:'v1',fileId:'f1'}]);
  assert.ok(!JSON.stringify(frame).includes('private'));assert.ok(!JSON.stringify(frame).includes('signed.invalid'));
  payload.references=Array.from({length:25},()=>payload.references[0]);
  const limited=sanitize({event:'transcript',data:JSON.stringify(payload)}).data;
  assert.equal(limited.references.length,20);assert.equal(limited.partial,true);
  payload.references=[{location:'ok',path:'x'.repeat(1025),version:'v1'}];
  assert.equal(sanitize({event:'transcript',data:JSON.stringify(payload)}).data.references.length,0);
});
test('capy.ai thread links resolve in the app and other capy.ai pages stay external',()=>{
  const id='jam_01MAKSQ97BT5DXV2A49JRW980H';
  for(const url of ['https://capy.ai/thread/'+id,'https://www.capy.ai/captain/'+id+'?from=slack'])assert.equal(R.resolve(url).id,id);
  assert.deepEqual(R.resolve('https://capy.ai/thread/JETS-79'),{kind:'code',id:'JETS-79',label:'JETS-79'});
  assert.equal(R.entity(R.resolve('https://capy.ai/thread/'+id),[{id,isCaptain:true}]).item.id,id);
  for(const url of ['https://capy.ai/settings/api','https://capy.ai/thread/'+id+'/x','https://capy.ai.evil.example/thread/'+id])assert.equal(R.resolve(url).kind,'external',url);
  assert.equal(R.resolve('http://capy.ai/thread/'+id),null);
});
test('code lookup accepts only a thread identity from the provider',async()=>{
  const {capyProvider}=require('./provider-capy.cjs'),signal=()=>new AbortController().signal,urls=[];
  const provider=id=>capyProvider({key:'k',mock:false,signal,transcriptSignal:signal,emit(){},fetcher:async url=>{urls.push(String(url));return Response.json({id,projectId:'p',title:'Found',status:'idle'});}});
  assert.equal((await provider('jam_01MAKSQ97BT5DXV2A49JRW980H').context('code','JETS-79')).title,'Found');
  assert.match(urls[0],/\/threads\/JETS-79$/);
  await assert.rejects(provider('JETS-79').context('code','JETS-79'),/destination changed/);
  await assert.rejects(provider('x').context('code','../JETS-79'),/Unsupported/);
});
test('link and code formats come from the provider, and a provider without them still opens web links',()=>{
  const other={id:'chat/[0-9]+',code:'#(?<prefix>[a-z]+)[.][0-9]+',urls:['https://chat\\.example/c/(?<code>#?[a-z]+-[0-9]+)','https://chat\\.example/i/(?<id>[0-9]+)'],url:'https://chat.example/c/{ref}'};
  assert.deepEqual(targets.resolve('https://chat.example/i/42?tab=1',{links:other}),{kind:'thread',id:'42',label:'thread 42',anyContext:true});
  assert.deepEqual(targets.resolve('https://chat.example/c/web-7',{links:other}),{kind:'code',id:'web-7',label:'web-7'});
  assert.equal(targets.resolve('https://capy.ai/thread/JETS-79',{links:other}).kind,'external');
  assert.deepEqual(targets.tokens('See #web.12 and JETS-79',{code:other.code,prefixes:['web','JETS']}).map(row=>row.code),['#web.12']);
  assert.equal(targets.url(other,'a b'),'https://chat.example/c/a%20b');
  assert.equal(targets.openable(other,'chat/1'),true);assert.equal(targets.openable(links,'chat/1'),false);
  assert.equal(targets.resolve('https://capy.ai/thread/JETS-79').kind,'external');
  assert.deepEqual(targets.tokens('JETS-79',{prefixes:['JETS']}),[]);
  assert.equal(targets.url(null,'x'),null);assert.equal(targets.openable(null,'x'),false);
});
