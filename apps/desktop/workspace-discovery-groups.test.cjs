const {test}=require('node:test');
const assert=require('node:assert/strict');
const K=require('./keymaps.js');

test('prefix help shows next-key groups rather than a wall of full sequences',()=>{
  const groups=K.continuationGroups(K.compile(K.defaults()),[' ']);
  assert.equal(groups.find(group=>group.key==='w').label,'+ Windows');
  assert.equal(groups.find(group=>group.key==='p').label,'+ Find / commands');
  assert.equal(groups.find(group=>group.key==='t').label,'+ Thread');
  assert.equal(groups.filter(group=>group.key==='w').length,1);
  const children=K.continuationGroups(K.compile(K.defaults()),[' ','p']);
  assert.equal(children.find(group=>group.key==='p').label,'Commands for current window');
});

test('prefix groups follow remaps, unmaps, and already filtered availability',()=>{
  const config={...K.defaults(),leader:',',mappings:{commands:['<leader>xf'],centralSearch:[]}};
  const bindings=K.compile(config).filter(binding=>binding.id==='commands');
  assert.deepEqual(K.continuationGroups(bindings,[',']),[{key:'x',label:'+ Find / commands',count:1}]);
  assert.deepEqual(K.continuationGroups(bindings,[',','x']),[{key:'f',label:'Commands for current window',count:1}]);
  assert.deepEqual(K.continuationGroups([],[' ']),[]);
});
