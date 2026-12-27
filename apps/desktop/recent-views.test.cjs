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
test('visiting a view again moves it to the newest spot, and going somewhere new drops forward views', () => {
  const view = (id, more) => ({projectId:'p', item:{id}, target:null, reference:null, ...more}), ids = list => list.map(entry => entry.item?.id ?? entry.projectId);
  const [a, b, c] = ['a', 'b', 'c'].map(id => view(id));
  assert.deepEqual(ids(R.visit([a, b], 1, view('a'))), ['b', 'a']);
  assert.deepEqual(ids(R.visit([a, b, c], 1, view('d'))), ['a', 'b', 'd']);
  assert.deepEqual(R.visit([], -1, a), [a]);
  assert.equal(R.visit([a, b], 1, view('a', {target:'m1'})).length, 3, 'an exact message is its own view');
  assert.deepEqual(ids(R.visit([{projectId:'p'}, a, {projectId:'q'}], 2, {projectId:'p'})), ['a', 'q', 'p']);
  assert.equal(R.visit(Array.from({length:100}, (_, i) => view('t' + i)), 99, a).length, 100);
});
test('a file view leaves with the view it was opened from', () => {
  const view = (id, reference = null) => ({item:{id}, target:null, reference}), file = {kind:'file', label:'Notes'};
  const seen = R.visit([view('a'), view('a', file), view('b'), view('b', file)], 3, view('a'));
  assert.deepEqual(seen, [view('b'), view('b', file), view('a')]);
  assert.deepEqual(R.visit([view('a')], 0, view('a', file)), [view('a'), view('a', file)]);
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
