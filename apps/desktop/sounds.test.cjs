const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Sounds = require('./sounds.js');

test('every library sound ships as a file and every default is in the library', () => {
  for (const id of Object.keys(Sounds.library)) assert.equal(fs.readFileSync(path.join(__dirname, Sounds.file(id))).toString('latin1', 0, 4), 'RIFF');
  for (const {sound} of Object.values(Sounds.actions)) assert(sound === undefined || Object.hasOwn(Sounds.library, sound));
});
test('every action so far starts with a sound, and an action without one starts at None', t => {
  assert.deepEqual(Object.keys(Sounds.actions).map(id => Sounds.selected({}, id)), ['tap', 'flick', 'bump', 'lift', 'settle', 'chime']);
  Sounds.actions.later = {label:'Later'}; t.after(() => { delete Sounds.actions.later; });
  assert.equal(Sounds.selected({}, 'later'), 'none');
  assert.equal(Sounds.selected({later:'tap'}, 'later'), 'tap');
});
test('a saved choice wins, and None or a removed sound stays silent', () => {
  assert.equal(Sounds.selected({mark:'flick'}, 'mark'), 'flick');
  assert.equal(Sounds.selected({mark:'none'}, 'mark'), 'none');
  assert.equal(Sounds.selected({mark:'removed'}, 'mark'), 'none');
});
test('a saved Straight is now called Kunai', () => {
  assert.equal(Sounds.selected({mark:'straight'}, 'mark'), 'straight');
  assert.equal(Sounds.library.straight, 'Kunai');
});
test('unreadable saved choices fall back to the defaults', () => {
  for (const text of [null, '', '{', '[]', 'null', '3']) assert.deepEqual(Sounds.parse(text), {});
});
test('volume defaults to 100% and keeps a saved level from 0 to 100', () => {
  for (const text of [null, '', 'loud', '-5', '101', '50.5', '{}']) assert.equal(Sounds.parseVolume(text), 100);
  assert.deepEqual(['0', '35', '100'].map(Sounds.parseVolume), [0, 35, 100]);
});
