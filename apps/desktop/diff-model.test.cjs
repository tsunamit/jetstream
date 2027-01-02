const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('./diff-model.js');

const source = `diff --git a/a.js b/a.js
index 1..2 100644
--- a/a.js
+++ b/a.js
@@ -1,4 +1,3 @@ function one()
 keep
-const old = 1;
--- a/looks-like-a-header
+const fresh = 1;
 tail
@@ -20 +20,2 @@
 end
+more
\\ No newline at end of file
diff --git a/old name.js b/new name.js
similarity index 100%
rename from old name.js
rename to new name.js
diff --git a/gone.txt b/gone.txt
deleted file mode 100644
--- a/gone.txt
+++ /dev/null
@@ -1 +0,0 @@
-bye
diff --git a/icon.png b/icon.png
new file mode 100644
Binary files /dev/null and b/icon.png differ
`;
const files = D.load(D.parse(source)), open = () => ({files:new Set(), hunks:new Set()});

test('a git diff splits into files with status, counts and numbered lines', () => {
  assert.deepEqual(files.map(file => [file.status, file.path, file.oldPath, file.binary, file.additions, file.deletions]), [
    ['modified','a.js',undefined,false,2,2], ['renamed','new name.js','old name.js',false,0,0], ['deleted','gone.txt',undefined,false,0,1], ['added','icon.png',undefined,true,0,0]]);
  const [first, second] = files[0].hunks;
  assert.equal(first.section, 'function one()');
  assert.deepEqual(first.lines.map(line => [line.type, line.old, line.new]), [[' ',1,1],['-',2,undefined],['-',3,undefined],['+',undefined,2],[' ',4,3]]);
  assert.equal(first.lines[2].text, '-- a/looks-like-a-header');
  assert.equal(second.lines[1].noEnd, true); assert.equal(second.change, 1);
  const {text, change} = first.lines[3]; assert.equal(text.slice(...change), 'fresh');
});
test('a place survives every change of view', () => {
  const place = {f:0, h:0, l:3};
  for (const view of ['panes','scroll','split']) {
    const rows = D.rows(files, view, 0, open()), row = rows[D.locate(rows, place)];
    assert.deepEqual(D.position(row), place, view);
  }
  const rows = D.rows(files, 'split', 0, open());
  assert.deepEqual(rows.filter(row => row.type === 'pair').slice(0, 4).map(row => [row.left, row.right]), [[0,0],[1,3],[2,null],[4,4]]);
  assert.deepEqual(D.position(rows[2], false), {f:0, h:0, l:1});
});
test('folds hide rows, and hunk movement crosses files and stops on closed folds', () => {
  const folds = open(); folds.files.add(0);
  assert.deepEqual(D.rows(files, 'scroll', 0, folds).map(row => row.type), ['file','file','note','file','hunk','line','file','note']);
  const walk = (view, folds) => { const seen = []; for (let at = {f:0, h:-1, l:null}; (at = D.nextChange(files, view, folds, at, 1));) seen.push([at.f, at.h, at.l]); return seen; };
  assert.deepEqual(walk('panes', open()), [[0,0,1],[0,1,1],[2,0,0]]);
  assert.deepEqual(D.nextChange(files, 'scroll', folds, {f:2, h:0, l:0}, -1), {f:0, h:null, l:null});
  const closed = open(); closed.hunks.add('0:0');
  assert.deepEqual(D.nextChange(files, 'panes', closed, {f:0, h:1, l:1}, -1), {f:0, h:0, l:null});
});
test('quoted names, including letters git writes as octal, are read back', () => {
  const quoted = 'diff --git "a/caf\\303\\251 \\"x\\".md" "b/caf\\303\\251 \\"x\\".md"\n';
  assert.equal(D.parse(quoted + 'index 1..2 100644\n--- "a/caf\\303\\251 \\"x\\".md"\n+++ "b/caf\\303\\251 \\"x\\".md"\n@@ -1 +1 @@\n-a\n+b\n')[0].path, 'café "x".md');
  assert.equal(D.parse(quoted + 'new file mode 100644\nindex 0..0\n')[0].path, 'café "x".md');
});
