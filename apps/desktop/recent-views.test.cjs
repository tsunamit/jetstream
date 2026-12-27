const {test} = require('node:test'), assert = require('node:assert/strict');
const R = require('./recent-views.js'), K = require('./keymaps.js');
const at = minute => new Date(Date.UTC(2026, 11, 24, 9, minute)).toISOString();
test('recent puts threads you messaged first, then falls back to activity', () => {
  const sent = new R.Sent();
  sent.observe('old', at(1)); sent.observe('cap', at(5));
  assert.equal(sent.observe('cap', at(3)), false, 'an older message never moves a thread back');
  const items = [{id:'busy', active:9}, {id:'old', active:8}, {id:'quiet', active:2}, {id:'cap', active:1, isCaptain:true}, {id:'gone', active:10, archived:true}];
  assert.deepEqual(R.recent(items, sent, item => item.active).map(item => item.id), ['cap', 'old', 'busy', 'quiet']);
});
test('only messages from a person count, not agents, replies or unsent text', () => {
  const user = {id:'u', source:'user', createdAt:at(1)};
  assert.equal(R.mine([user, {source:'user', sender:{id:'x'}, createdAt:at(2)}, {source:'user', outgoingState:'failed', createdAt:at(3)}, {source:'assistant', createdAt:at(4)}]), user);
  assert.equal(R.mine([{source:'assistant', createdAt:at(1)}]), undefined);
});
test('sent times survive storage and ignore damaged data', () => {
  const sent = new R.Sent(), next = new R.Sent();
  sent.observe('a', at(1)); next.merge(sent.serialize());
  assert.equal(next.get('a'), Date.parse(at(1)));
  for (const bad of ['{', '{}', '[1]', 'null']) next.merge(bad);
  assert.equal(next.times.size, 1);
});
test('view stack lists forward views above the current one and keeps repeats', () => {
  assert.deepEqual(R.views(['a', 'b', 'a'], 1).map(row => [row.view, row.step]), [['a', 1], ['b', 0], ['a', -1]]);
});
test('marks stay unique, keep order and clamp moves', () => {
  assert.deepEqual(R.marks('["a","b","a",3]'), ['a', 'b']); assert.deepEqual(R.marks('{'), []);
  assert.deepEqual(R.insert(['a', 'b', 'c'], 'a', 1), ['b', 'a', 'c']);
  assert.deepEqual(R.insert(['a', 'b'], 'a', -1), ['a', 'b']);
  assert.deepEqual(R.insert([], 'a', 1), ['a']);
});
test('new view and mark keys compile beside the existing defaults', () => {
  const bindings = K.compile(K.defaults());
  assert.deepEqual(bindings.find(b => b.id === 'views').keys, [' ', 'r', 'v']);
  assert.deepEqual(bindings.find(b => b.id === 'markCut').keys, ['d', 'd']);
  assert.equal(K.continuationGroups(bindings, [' ']).find(group => group.key === 'r').label, '+ Recent');
});

test('a glimpse keeps your last message, the newest replies and the newest work', () => {
  const reply = n => ({id:'r' + n, source:'assistant', text:'Reply ' + n, createdAt:at(n)}), tool = n => ({id:'t' + n, source:'tool', tool:'bash', text:'Step ' + n, createdAt:at(n)});
  const mine = {id:'u', source:'user', text:'Mine', createdAt:at(2)};
  const seen = R.glimpse([reply(1), mine, {id:'n', source:'user', sender:{id:'x'}, text:'Nudge', createdAt:at(3)}, ...[4, 5, 6].map(reply), {...reply(7), text:' '}, ...[1, 2, 3, 4, 5, 6].map(tool)]);
  assert.equal(seen.mine, mine);
  assert.deepEqual(seen.replies.map(item => item.id), ['r6', 'r5', 'r4']);
  assert.deepEqual(seen.work.map(item => item.id), ['t6', 't5', 't4', 't3', 't2']);
  assert.deepEqual(R.glimpse([]), {mine:undefined, replies:[], work:[]});
});
