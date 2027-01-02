const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const TaskBoard = require('./task-board.js');
const {State} = require('./activity-state.js');
const {createDesk} = require('./desk-operations.cjs');

const rows = ids => [...ids].map(id => ({id}));
const board = (...columns) => ({version:1, columns:columns.map((items, index) => ({name:'C' + index, items:[...items]}))});
const shown = (value, ids) => TaskBoard.groups(value, rows(ids)).map(items => items.map(item => item.id).join(''));
const step = (value, ids, method, column, row, delta) => TaskBoard[method](value, TaskBoard.groups(value, rows(ids)), column, row, delta);

test('threads without a label land in the first column; closed ones are skipped but keep their label', () => {
  const value = board('', 'cx', 'd');
  assert.deepEqual(shown(value, 'abcd'), ['ab', 'c', 'd']);
  assert.deepEqual(shown(value, 'abcdx'), ['ab', 'cx', 'd']);
});
test('moving sideways changes the label, keeps the row, and stops at the edges', () => {
  let value = step(board('', 'xy', ''), 'abxy', 'relabel', 0, 1, 1);
  assert.deepEqual(shown(value, 'abxy'), ['a', 'xby', '']);
  value = step(value, 'abxy', 'relabel', 1, 1, 1);
  assert.deepEqual(shown(value, 'abxy'), ['a', 'xy', 'b']);
  assert.equal(step(value, 'abxy', 'relabel', 2, 0, 1), null);
  assert.equal(step(value, 'abxy', 'relabel', 0, 0, -1), null);
  assert.equal(step(board('', ''), '', 'relabel', 0, 0, 1), null);
  value = step(value, 'abxy', 'relabel', 1, 0, -1);
  assert.deepEqual(shown(value, 'abxy'), ['ax', 'y', 'b']);
  assert.deepEqual(value.columns[0].items, [], 'An unsorted first column stays automatic');
});
test('reordering keeps hidden threads in place and new threads on top of a sorted first column', () => {
  const value = step(board('', 'ahb'), 'ab', 'reorder', 1, 0, 1);
  assert.deepEqual(value.columns[1].items, ['b', 'h', 'a']);
  assert.equal(step(value, 'ab', 'reorder', 1, 1, 1), null);
  assert.equal(step(value, 'ab', 'reorder', 1, 0, -1), null);
  const first = step(board('', ''), 'abc', 'reorder', 0, 2, -1);
  assert.deepEqual(shown(first, 'nabc'), ['nacb', '']);
});
test('assigning puts threads at the end of a column, and the first column clears the label', () => {
  const place = (value, ids, column) => TaskBoard.assign(value, TaskBoard.groups(value, rows('abxy')), ids, column);
  const value = place(board('', 'xy', ''), ['b', 'x'], 2);
  assert.deepEqual(shown(value, 'abxy'), ['a', 'y', 'bx']);
  assert.deepEqual(shown(place(value, ['y'], 2), 'abxy'), ['a', '', 'bxy']);
  assert.deepEqual(shown(place(value, ['b'], 0), 'abxy'), ['ab', 'y', 'x']);
});
test('columns can be added, renamed and removed; removing one unlabels its threads', () => {
  let value = TaskBoard.addColumn(board('', 'a'), 0, ' Blocked ');
  assert.deepEqual(value.columns.map(column => column.name), ['C0', 'Blocked', 'C1']);
  assert.throws(() => TaskBoard.addColumn(value, 0, 'blocked'), /already/);
  assert.throws(() => TaskBoard.renameColumn(value, 0, ' '), /1–40/);
  value = TaskBoard.renameColumn(value, 2, 'Later');
  assert.throws(() => TaskBoard.removeColumn(value, 0), /first column/);
  assert.deepEqual(shown(TaskBoard.removeColumn(value, 2), 'a'), ['a', '']);
});
test('invalid boards are rejected', () => {
  assert.doesNotThrow(() => TaskBoard.config(TaskBoard.defaults()));
  for (const value of [null, {version:2, columns:[]}, {version:1, columns:[]}, board('a', 'a'), board([1]), {...board(''), extra:1}]) assert.throws(() => TaskBoard.config(value));
});
test('the board shows every open thread, with ones that need you first', () => {
  const data = {projects:[], captains:[{id:'cap', status:'idle', updatedAt:'2026-12-01'}], threads:[{id:'old', status:'idle', updatedAt:'2026-11-01'}, {id:'gone', status:'idle', archived:true}, {id:'fail', status:'failed', updatedAt:'2026-12-02'}, {id:'work', status:'working'}, {id:'ask', status:'waiting', needsYou:true}]};
  assert.deepEqual(new State().boardRows(data).map(item => item.id), ['ask', 'work', 'fail', 'cap', 'old']);
});
test('the board is saved per account, and an unreadable file is reported, not replaced', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-board-'));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const connection = {key:'', demo:true, generation:0, busy:false, activeWrites:0, status:() => ({})};
  const desk = createDesk({directory, restart:'Restart', publish() {}, platform:() => ({}), createAdapter:() => ({id:'test', name:'Test', capabilities:{}, stop() {}})});
  desk.useConnection(connection); desk.changed();
  assert.deepEqual((await desk.invoke('taskBoard', [])).value, {board:TaskBoard.defaults(), error:''});
  const value = board('', 'a');
  assert.equal((await desk.invoke('saveTaskBoard', [value])).error, undefined);
  assert.match((await desk.invoke('saveTaskBoard', [board('a', 'a')])).error, /Invalid/);
  assert.deepEqual((await desk.invoke('taskBoard', [])).value, {board:value});
  const [file] = fs.readdirSync(directory).filter(name => name.startsWith('board-'));
  connection.demo = false; connection.key = 'another'; desk.changed();
  assert.deepEqual((await desk.invoke('taskBoard', [])).value.board, TaskBoard.defaults());
  connection.demo = true; connection.key = ''; desk.changed();
  fs.writeFileSync(path.join(directory, file), '{broken');
  assert.match((await desk.invoke('taskBoard', [])).value.error, /locked/);
  assert.equal(fs.readFileSync(path.join(directory, file), 'utf8'), '{broken');
});
