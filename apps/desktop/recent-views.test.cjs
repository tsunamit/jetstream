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

test('a glimpse is the end of the chat plus your last message', () => {
  const item = (n, source, extra) => ({id:source + n, source, text:source + n, createdAt:at(n), ...extra});
  const mine = item(2, 'user'), items = [item(1, 'assistant'), mine, item(3, 'user', {sender:{id:'x'}}), item(4, 'tool'), item(5, 'assistant', {text:' '}), item(6, 'assistant')];
  const ids = list => list.map(entry => entry.id);
  assert.equal(R.glimpse(items).mine, mine); assert.equal(R.glimpse(items).more, false);
  assert.deepEqual(ids(R.glimpse(items).chat), ['assistant1', 'user2', 'user3', 'tool4', 'assistant6']);
  assert.deepEqual(ids(R.glimpse(items, 1).chat), ['assistant6']); assert.equal(R.glimpse(items, 1).more, true); assert.equal(R.glimpse(items, 1).mine, mine);
  assert.deepEqual(R.glimpse([]), {mine:undefined, chat:[], more:false});
});
test('a refresh keeps earlier messages already loaded, unless there is a gap', () => {
  const list = text => [...text].map(id => ({id})), key = item => item.id, join = items => items?.map(key).join('');
  assert.equal(join(R.refresh(list('abcd'), list('cdef'), key)), 'abcdef');
  assert.equal(R.refresh(list('ab'), list('ef'), key), null);
});
