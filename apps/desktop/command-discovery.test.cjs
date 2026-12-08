const {test}=require('node:test');
const assert=require('node:assert/strict');
const K=require('./keymaps.js');
test('prefix discovery uses effective compiled overrides, including unmaps and leader',()=>{
  const config={...K.defaults(),leader:',',mappings:{centralSearch:['<leader>sf'],commands:[],chatFold:[]}};
  const bindings=K.compile(config);
  assert.ok(!K.continuations(bindings,[' ']).length);
  const candidates=K.continuations(bindings,[',','s']);
  assert.deepEqual(candidates.map(b=>[b.id,b.keys.slice(2)]),[['centralSearch',['f']]]);
  assert.ok(!K.continuations(bindings,[',']).some(b=>['commands','chatFold'].includes(b.id)));
  assert.deepEqual(K.continuations(bindings,[',','s','f']),[]);
});
test('discovery actions preserve IDs, native ownership, and history page mappings',()=>{
  const bindings=K.compile(K.defaults());
  for(const [id,key] of [['chatLoadOlder','[m'],['chatLoadNewer',']m'],['chatPreviousMessage','[n'],['chatNextMessage',']n']])
    assert.ok(bindings.some(b=>b.id===id&&b.notation===key));
  for(const scope of ['text','composer','picker','pickerBrowse'])
    assert.ok(!K.activeScopes(scope).includes('navigation'));
  assert.deepEqual(K.activeScopes('attention'),['attention','windows','global']);
  assert.throws(()=>K.compile({...K.defaults(),mappings:{commands:['<C-c>']}}),/Reserved/);
  assert.throws(()=>K.migrate({...K.defaults(),mappings:{help:['<leader>p']}}),error=>Boolean(error.config)&&/repair/.test(error.message));
});
