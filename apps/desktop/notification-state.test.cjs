const test = require('node:test');
const assert = require('node:assert/strict');
const {Log, excerpt} = require('./notification-state.js');

const at = minute => Date.parse('2026-12-27T09:00:00Z') + minute * 60000;
const row = (id, status, extra) => ({id, title:'Thread ' + id, status, hasUnreads:false, lastActivityAt:new Date(at(0)).toISOString(), ...extra});
const data = (...threads) => ({threads, captains:[]});
const run = (...steps) => { const log = new Log(); return steps.map((step, minute) => log.observe(data(...step), at(minute)).map(event => event.threadId + ' ' + event.kind)); };

test('the first look is a baseline, then finishing, failing and asking each notify once', () => {
  assert.deepEqual(run(
    [row('a', 'working'), row('b', 'working'), row('c', 'idle'), row('d', 'idle')],
    [row('a', 'idle'), row('b', 'failed'), row('c', 'idle', {ask:{key:'k1'}}), row('d', 'idle')],
    [row('a', 'idle'), row('b', 'failed'), row('c', 'idle', {ask:{key:'k1'}}), row('d', 'idle')]
  ), [[], ['a done', 'b failed', 'c needs'], []]);
});
test('waiting, queued and archived chats are not finished', () => {
  assert.deepEqual(run([row('a', 'working'), row('b', 'working'), row('c', 'working')], [row('a', 'waiting'), row('b', 'idle', {queuedAt:'2026-12-27T09:00:30Z'}), row('c', 'archived', {archived:true})], [row('a', 'idle'), row('b', 'idle'), row('c', 'archived', {archived:true})]), [[], [], ['a done', 'b done']]);
});
test('a turn that starts and ends between two refreshes counts, marking unread does not', () => {
  const later = new Date(at(1)).toISOString();
  assert.deepEqual(run([row('a', 'idle'), row('b', 'idle')], [row('a', 'idle', {hasUnreads:true, lastActivityAt:later}), row('b', 'idle', {hasUnreads:true})]), [[], ['a done']]);
});
test('late unread state does not repeat a finish, and an ask covers the finish after it', () => {
  const later = new Date(at(2)).toISOString();
  assert.deepEqual(run([row('a', 'working'), row('b', 'working')], [row('a', 'idle'), row('b', 'working', {needsYou:true})], [row('a', 'idle', {hasUnreads:true, lastActivityAt:later}), row('b', 'idle', {needsYou:true})]), [[], ['a done', 'b needs'], []]);
});
test('a restart reports what finished while closed and keeps seen state', () => {
  const before = new Log();
  before.observe(data(row('a', 'working'), row('b', 'working')), at(0));
  before.observe(data(row('a', 'idle'), row('b', 'working')), at(1));
  assert.equal(before.see('a'), true); assert.equal(before.see('a'), false);
  const after = new Log(); after.merge(before.serialize());
  const events = after.observe(data(row('a', 'idle'), row('b', 'idle', {lastActivityAt:new Date(at(30)).toISOString()}), row('new', 'idle')), at(90));
  assert.deepEqual(events.map(event => [event.threadId, event.at]), [['b', at(30)]]);
  assert.deepEqual(after.items.map(event => [event.threadId, event.seen]), [['b', false], ['a', true]]);
});
test('a restart does not repeat an ask that was already reported', () => {
  const before = new Log(), asking = row('a', 'working', {ask:{key:'k1'}});
  before.observe(data(row('a', 'working')), at(0)); assert.equal(before.observe(data(asking), at(1)).length, 1);
  const after = new Log(); after.merge(before.serialize());
  assert.deepEqual(after.observe(data(asking), at(90)), []);
});
test('two tabs that see the same finish share one entry', () => {
  const [one, two] = [new Log(), new Log()];
  for (const [log, offset] of [[one, 0], [two, 20000]]) { log.observe(data(row('a', 'working')), at(0) + offset); log.observe(data(row('a', 'idle')), at(1) + offset); }
  two.see('a'); one.merge(two.serialize());
  assert.deepEqual(one.items.map(event => [event.threadId, event.seen]), [['a', true]]);
});
test('a quick second finish after a restart is new, even when the first was seen', () => {
  const before = new Log();
  for (const [status, second] of [['working', 0], ['idle', 10], ['working', 20], ['idle', 30], ['working', 40]]) before.observe(data(row('a', status)), at(0) + second * 1000);
  before.see('a');
  const after = new Log(); after.merge(before.serialize());
  after.observe(data(row('a', 'idle')), at(1)); after.merge(before.serialize());
  assert.deepEqual(after.items.map(event => event.seen), [false, true, true]);
});
test('unreadable saved text is ignored and the list stays bounded', () => {
  const log = new Log();
  for (const text of [null, '', '{', 'null', '[]', '{"items":[null,{"id":1}]}']) log.merge(text);
  assert.deepEqual(log.items, []);
  log.merge(JSON.stringify({items:Array.from({length:300}, (_, i) => ({id:'e' + i, threadId:'t' + i, title:'T', kind:'done', at:i, foundAt:i}))}));
  assert.equal(log.items.length, 200); assert.equal(log.items[0].id, 'e299');
});
test('an excerpt is plain text from the start of the reply', () => {
  assert.equal(excerpt('## Fixed\n\nThe **banner** uses [the timer](https://x.y).\n\n```js\ncode()\n```\n\n| A | B |\n| --- | --- |\n- one'), 'Fixed · The banner uses the timer. A | B one');
  assert.equal(excerpt('x'.repeat(400)).length, 320); assert.equal(excerpt(undefined), '');
});
