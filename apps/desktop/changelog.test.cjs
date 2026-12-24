const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const changelog = require('./changelog.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-changelog-')), directory = path.join(root, 'changelog');
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  fs.mkdirSync(directory);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', ...args], {cwd:root, encoding:'utf8', stdio:['ignore','pipe','ignore'], env:{...process.env, GIT_COMMITTER_DATE:git.date}}).trim();
  const note = (name, text) => fs.writeFileSync(path.join(directory, name), text);
  const commit = (date, subject) => { git.date = date; git('add', '-A'); git('commit', '--allow-empty', '-qm', subject); return git('rev-parse', 'HEAD'); };
  return {directory, git, note, commit};
}
test('notes point to the commit that added them, a named commit, or nothing yet', async t => {
  const {directory, git, note, commit} = fixture(t);
  git('init', '-q');
  const old = commit('2026-01-01T00:00:00Z', 'Old work');
  note('a.md', 'First change.\n');
  const first = commit('2026-01-02T00:00:00Z', 'Add first (#1)');
  note('a.md', 'First change,\nreworded.\n');
  note('b.md', 'Older change.\n\nCommit: ' + old + '\n');
  note('d.md', 'Lost commit.\n\nCommit: ' + 'a'.repeat(40) + '\n');
  commit('2026-01-03T00:00:00Z', 'Backfill');
  note('c.md', 'Not committed.\n');
  const {entries, error} = await changelog.read(directory);
  assert.equal(error, '');
  assert.deepEqual(entries.map(entry => [entry.text, entry.hash, entry.subject]), [
    ['Not committed.', null, ''],
    ['First change, reworded.', first, 'Add first (#1)'],
    ['Older change.', old, 'Old work'],
    ['Lost commit.', 'a'.repeat(40), '']
  ]);
  assert.equal(entries[1].url, 'https://github.com/tsunamit/jetstream/commit/' + first);
  assert.equal(entries[0].url, null);
});
test('first-parent history fills gaps and dates a branch note at merge', async t => {
  const {directory, git, note, commit} = fixture(t);
  git('init', '-q', '-b', 'main');
  const first = commit('2026-01-01T00:00:00Z', 'Missing note');
  git('checkout', '-qb', 'work');
  note('note.md', 'Written on a branch.');
  commit('2026-01-02T00:00:00Z', 'Branch work');
  git('checkout', 'main');
  git.date = '2026-01-03T05:04:03Z';
  git('merge', '--no-ff', '-m', 'Merge work', 'work');
  const {entries, error} = await changelog.read(directory);
  assert.equal(error, '');
  assert.deepEqual(entries.map(entry => [entry.text, entry.hash, new Date(entry.date).toISOString()]), [
    ['Written on a branch.', git('rev-parse', 'HEAD'), '2026-01-03T05:04:03.000Z'],
    ['Missing note', first, '2026-01-01T00:00:00.000Z']
  ]);
});
test('notes stay readable without git history', async t => {
  const {directory, note} = fixture(t);
  note('a.md', 'A change.\n');
  const {entries, error} = await changelog.read(directory);
  assert.match(error, /unavailable/);
  assert.deepEqual(entries.map(entry => [entry.text, entry.hash]), [['A change.', null]]);
});
test('every note in this repository is one short statement', async () => {
  const {entries} = await changelog.read();
  assert.ok(entries.length);
  for (const entry of entries) assert.ok(entry.text.length <= 120, entry.id);
});
