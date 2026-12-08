const test = require('node:test');
const assert = require('node:assert/strict');
const buffer = require('./conversation-buffer.js');

test('fold/follow state is isolated by provider scope, thread, and message', () => {
  const state = new buffer.State();
  state.thread('account-a', 'thread').folds.set('tool', false);
  state.thread('account-a', 'thread').following = false;
  assert.equal(state.thread('account-b', 'thread').folds.size, 0);
  assert.equal(state.thread('account-a', 'other').folds.size, 0);
  const snapshot = state.snapshot('account-a', 'thread');
  state.restore('account-a', 'thread', snapshot);
  assert.equal(state.thread('account-a', 'thread').folds.get('tool'), false);
  assert.equal(state.thread('account-a', 'thread').following, false);
});

function harness() {
  let id = 'a', scope = 'mock', selected = false, restores = 0, invalidations = 0, notices = [];
  const viewport = {scrollTop:100, scrollHeight:200, clientHeight:100};
  const entries = {children:[], querySelectorAll:() => []};
  buffer.configure({
    id:() => id, scope:() => scope, entries, viewport,
    selected:() => selected,
    capture:() => () => { restores++; viewport.scrollTop = 100; },
    invalidate:() => invalidations++,
    announce:text => notices.push(text)
  });
  buffer.restore({folds:[], following:true, pending:[]});
  return {viewport, entries, select:value => selected = value, id:value => id = value,
    scope:value => scope = value, result:() => ({restores,invalidations,notices})};
}
test('tail output follows only without a native/Visual selection', () => {
  const h = harness();
  const follow = buffer.captureUpdate();
  h.viewport.scrollHeight = 300;
  follow();
  assert.equal(h.viewport.scrollTop, 300);
  h.viewport.scrollTop = 100; h.viewport.scrollHeight = 200;
  h.select(true);
  const read = buffer.captureUpdate();
  h.entries.children.push({dataset:{messageId:'m'}, textContent:'actual output'});
  h.viewport.scrollHeight = 300;
  read();
  assert.equal(h.viewport.scrollTop, 100);
  assert.deepEqual(buffer.snapshot().pending, ['m']);
  buffer.follow();
  assert.equal(h.viewport.scrollTop, 100);
  assert.equal(h.result().notices.length, 1);
  h.select(false); buffer.follow();
  assert.equal(h.viewport.scrollTop, 300);
  assert.deepEqual(buffer.snapshot().pending, []);
});
test('explicit paused follow survives thread snapshots; updated message count deduplicates stream chunks', () => {
  const h = harness();
  buffer.pause();
  const update = text => {
    const restore = buffer.captureUpdate();
    h.entries.children = [{dataset:{messageId:'same'}, textContent:text}];
    restore();
  };
  update('one'); update('one two'); update('one two three');
  assert.deepEqual(buffer.snapshot().pending, ['same']);
  const saved = buffer.snapshot();
  h.id('b'); buffer.restore({following:true, folds:[], pending:[]});
  assert.equal(buffer.snapshot().following, true);
  h.id('a'); buffer.restore(saved);
  assert.equal(buffer.snapshot().following, false);
});
test('older paging restores anchor without counting older history as new output', () => {
  const h = harness();
  const restore = buffer.captureUpdate();
  h.entries.children = [{dataset:{messageId:'older'}, textContent:'older history'}];
  restore({older:true});
  assert.equal(h.result().restores, 1);
  assert.deepEqual(buffer.snapshot().pending, []);
});
test('stale thread/scope captures and empty transcript cannot mutate the active reader', () => {
  const h = harness();
  const restore = buffer.captureUpdate();
  h.id('b'); restore();
  assert.equal(h.result().invalidations, 0);
  h.id('a'); h.scope('other'); restore();
  assert.equal(h.result().invalidations, 0);
  h.id(undefined);
  assert.doesNotThrow(() => buffer.captureUpdate()());
});
test('initial load, explicit reference targets and pending history restoration keep priority', () => {
  const h = harness();
  for (const options of [{initial:true}, {target:true}, {pendingRestore:true}]) {
    const restore = buffer.captureUpdate(options);
    h.viewport.scrollTop = 42;
    restore();
    assert.equal(h.viewport.scrollTop, 42);
  }
  assert.equal(h.result().restores, 0);
  assert.equal(h.result().invalidations, 0);
});
