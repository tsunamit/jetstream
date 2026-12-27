const test=require('node:test'),assert=require('node:assert/strict');
const {subscriptions,cloud,spend,models,devices}=require('./usage-state.js');
const {parseVmStat,parseMeminfo,read}=require('./host-stats.cjs');
const {capyProvider}=require('./provider-capy.cjs');
const Keymaps=require('./keymaps.js');

test('each connected subscription appears once and unreadable limits stay unknown',()=>{
  const seat=(id,billing,route='member_seat')=>({id,billing,route});
  const groups=subscriptions([seat('anthropic/a','Claude'),seat('anthropic/b','Claude'),seat('openai/a','Codex'),seat('openai/b','GitHub Copilot'),seat('openai/c','Capy API','capy')],{claude:{windows:[{label:'5h',left:65,scope:null},{label:'week',left:8,scope:'Fable',resets:'Dec 28'}]},codex:{windows:[],error:'missing'}});
  assert.deepEqual(groups.map(g=>g.name),['Claude','Codex','GitHub Copilot']);
  assert.deepEqual(groups[0].rows.map(r=>[r.label,r.percent,r.low]),[['5h',65,false],['Fable week',8,true]]);
  assert.match(groups[1].rows[0].note,/Install Codex CLI/);
  for(const group of groups.slice(1))assert.deepEqual([group.rows[0].percent,group.rows[0].value],[null,'unknown']);
});
test('cloud gauges cover credits and included allowances without guessing',()=>{
  const usage={credits:{remaining:62.4,granted:100},included:[{feature:'machine_minutes',granted:30000,remaining:2400,resetsAt:null}]};
  assert.deepEqual(cloud(usage).map(r=>[r.label,r.percent===null?null:Math.round(r.percent),r.value,r.low]),[['credits',62,'$62.40 of $100.00 left',false],['machine minutes',8,'2,400 of 30K left',true],['review credits',null,'none included',false]]);
  const denied=cloud({credits:null,included:null,error:'forbidden'});
  assert.ok(denied.every(r=>r.value==='unknown'&&r.percent===null&&/whole-organization/.test(r.note)));
  assert.equal(cloud({credits:{remaining:-3,granted:20},included:[]})[0].value,'$3.00 over');
  assert.equal(spend(null),'Spend this period: unknown');
});
test('top models show their share of tokens',()=>{
  const rows=models({items:[{label:'A',tokens:750},{label:'B',tokens:250},{label:'C',tokens:0}]});
  assert.deepEqual(rows.map(r=>[r.label,r.percent,r.low]),[['A',75,false],['B',25,false]]);
});
test('only the measured computer gets RAM and disk values',()=>{
  const groups=devices({name:'mac',memory:{total:16*2**30,free:4*2**30},disk:{total:1e12,free:5e10}},[{id:'d',name:'studio',online:false}]);
  assert.deepEqual(groups[0].rows.map(r=>[r.label,r.percent,r.value,r.low]),[['RAM',75,'75% used',false],['disk',95,'95% used',true]]);
  assert.equal(groups[0].rows[0].note,'12.0 GB of 16.0 GB · 4.0 GB free');
  assert.match(groups[1].name,/studio · offline/);
  for(const group of groups.slice(1))assert.ok(group.rows.every(r=>r.value==='unknown'&&r.percent===null));
});
test('host readings use reclaimable-aware memory on macOS and Linux',async()=>{
  assert.equal(parseVmStat('Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:    10.\nPages active:    100.\nPages inactive:   90.\nPages wired down:   50.\nPages occupied by compressor:   25.\n'),175*16384);
  assert.equal(parseVmStat('changed output'),null);
  assert.equal(parseMeminfo('MemTotal: 100 kB\nMemAvailable:   40 kB\n'),40960);
  const stats=await read();assert.ok(stats.disk.total>stats.disk.free);
});
test('usage parts fail on their own and drop member details',async()=>{
  const signal=()=>new AbortController().signal,tokens={inputTokens:1,outputTokens:2,cacheReadTokens:3,cacheWriteTokens:4};
  const adapter=capyProvider({key:'test-only',mock:false,signal,transcriptSignal:signal,emit:()=>{},fetcher:async url=>String(url).endsWith('/usage')?Response.json({from:'a',to:'b',totals:{billedDollars:3,llmDollars:1,vmDollars:2,imageDollars:0},members:[{principalUserId:'private'}],models:[{model:'m',label:'M',tokens}]}):Response.json({},{status:403})});
  const usage=await adapter.usage();
  assert.deepEqual(usage,{credits:null,included:null,error:'forbidden',spend:{from:'a',to:'b',total:3,models:1,machines:2,images:0,items:[{label:'M',tokens:10}]},docks:[]});
});
test('usage opens with a remappable leader key',()=>{
  assert.deepEqual(Keymaps.compile(Keymaps.defaults(true),true).find(b=>b.id==='usage').keys,[' ','v','u']);
});
