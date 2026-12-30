const test = require('node:test');
const assert = require('node:assert/strict');
const {complete, settled, Pace, boundary} = require('./live-markdown.js');

test('closes open emphasis, code and links while they are still being written', () => {
  for (const [partial, expected] of [
    ['Some **bold te', 'Some **bold te**'],
    ['Some **bold ', 'Some **bold**'],
    ['Some **bold*', 'Some **bold**'],
    ['Some **', 'Some'],
    ['***both', '***both***'],
    ['**bold with *nested', '**bold with *nested***'],
    ['~~gone', '~~gone~~'],
    ['Run `npm te', 'Run `npm te`'],
    ['Run `', 'Run'],
    ['``a ` b', '``a ` b``'],
    ['See [the do', 'See the do'],
    ['See [the docs](https://exa', 'See [the docs](#)'],
    ['See [the docs](https://example.com) now', 'See [the docs](https://example.com) now'],
    ['Look ![alt](https://exa', 'Look'],
    ['- **item', '- **item**'],
    ['First **line\nsecond', 'First **line\nsecond**'],
    ['| a | **b', '| a | **b** |\n| --- | --- |']
  ]) assert.equal(complete(partial), expected, partial);
});

test('leaves ordinary symbols alone', () => {
  for (const text of ['2*3 is 6', 'snake_case_name here', 'a * b', 'the *.js files', '~100 lines', 'Done **now** and *here* then', 'an \\*escaped star', '- one\n- two', 'array[0] is set', '**a** b', 'a `**` b'])
    assert.equal(complete(text), text);
});

test('holds back a line until it says what it is', () => {
  for (const line of ['#', '##', '-', '- ', '1', '1.', '>', '--', '===', '``', '- [', '- [x]', '|']) assert.equal(complete('Before\n\n' + line), 'Before', line);
  assert.equal(complete('Before\n-'), 'Before', 'no accidental heading');
});

test('fences stay open and hide a half-written closing line', () => {
  assert.equal(complete('```js'), '');
  assert.equal(complete('```js\nconst a = **1'), '```js\nconst a = **1');
  assert.equal(complete('```js\na\n``'), '```js\na');
  assert.equal(complete('```js\na\n```\n**b'), '```js\na\n```\n**b**');
});

test('shows a table from its first row', () => {
  assert.equal(complete('| Name | Va'), '| Name | Va |\n| --- | --- |');
  assert.equal(complete('| Name | Value |\n|--'), '| Name | Value |\n| --- | --- |');
  assert.equal(complete('| Name | Value |\n|:--|--:|'), '| Name | Value |\n|:--|--:|');
  assert.equal(complete('| a | b |\n|---|---|\n| 1'), '| a | b |\n|---|---|\n| 1');
});

test('only blocks with something after them are settled', () => {
  assert.equal(settled([]), 0);
  assert.equal(settled([{type:'list'}, {type:'space'}]), 0);
  assert.equal(settled([{type:'paragraph'}, {type:'space'}, {type:'list'}]), 2);
});

function play(arrivals, seconds, fps = 60) {
  const pace = new Pace(), steps = [];
  let total = 0, shown = 0;
  for (let frame = 0; frame < seconds * fps; frame++) {
    total += arrivals(frame);
    const step = pace.step(total - shown, 1 / fps);
    shown += step; steps.push(step);
  }
  return {steps, total, shown};
}
test('uneven chunks come out at an even speed and never fall far behind', () => {
  const {steps, total, shown} = play(frame => frame % 12 ? 0 : 40, 5);
  const steady = steps.slice(120);
  assert.ok(Math.max(...steady) <= 6, 'no bursts: ' + Math.max(...steady));
  assert.ok(Math.min(...steady) >= 1, 'no stalls');
  assert.ok(total - shown < 120);
});
test('the pace drains fully, skips a huge backlog and meets a deadline', () => {
  const {total, shown} = play(frame => frame ? 0 : 50, 2);
  assert.equal(shown, total);
  assert.ok(new Pace().step(150000, 1 / 60) >= 148000);
  const pace = new Pace();
  let left = 500, time = 0.3;
  while (time > 0) { left -= pace.step(left, 1 / 60, time); time -= 1 / 60; }
  assert.ok(left <= 1, 'left ' + left);
});

test('a character made of several code units is never split', () => {
  const text = 'a👩‍👩‍👧b';
  assert.equal(boundary(text, 0, 1), 1);
  for (let to = 2; to < text.length - 1; to++) assert.equal(boundary(text, 1, to), text.length - 1);
});
