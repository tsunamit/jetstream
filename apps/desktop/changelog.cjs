const {execFile} = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const {promisify} = require('node:util');
const run = promisify(execFile);
const repository = 'https://github.com/' + require('./package.json').repository.replace(/^github:/, '');
const snapshot = path.join(__dirname, 'changelog.json');

function parse(source) {
  const commit = /^Commit: ([a-f0-9]{40})$/m.exec(source);
  return {text:source.replace(commit?.[0] ?? '', '').trim().replace(/\s+/g, ' '), hash:commit?.[1] ?? null};
}
async function log(directory, args) {
  const {stdout} = await run('git', ['-c', 'core.quotePath=false', 'log', '--format=%x00%H%x1f%cI%x1f%s', ...args], {cwd:directory, maxBuffer:16 * 1024 * 1024});
  return stdout.split('\0').slice(1).map(record => {
    const [head, ...files] = record.trim().split('\n');
    const [hash, date, subject] = head.split('\x1f');
    return {hash, date, subject, files:files.filter(Boolean).map(file => path.posix.basename(file))};
  });
}
async function read(directory = path.resolve(__dirname, '../../changelog')) {
  let names;
  try { names = (await fs.readdir(directory)).filter(name => name.endsWith('.md')).sort().reverse(); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return JSON.parse(await fs.readFile(snapshot, 'utf8').catch(() => { throw Error('This build has no changelog.'); }));
  }
  const notes = await Promise.all(names.map(async name => ({name, ...parse(await fs.readFile(path.join(directory, name), 'utf8'))})));
  const added = new Map(), commits = new Map();
  let history = [];
  let error = '';
  try {
    for (const commit of await log(directory, ['--first-parent', '--diff-merges=first-parent', '--diff-filter=A', '--name-only', '--', '.'])) for (const file of commit.files) if (!added.has(file)) added.set(file, commit);
    history = await log(directory, ['--first-parent', '--']);
    for (const commit of history) commits.set(commit.hash, commit);
    const hashes = notes.flatMap(note => note.hash && !commits.has(note.hash) ? [note.hash] : []);
    if (hashes.length) for (const commit of await log(directory, ['--no-walk', '--ignore-missing', ...hashes, '--'])) commits.set(commit.hash, commit);
  } catch { error = 'Git history is unavailable, so some commits are missing.'; }
  const entries = notes.filter(note => note.text).map(note => {
    const commit = note.hash ? commits.get(note.hash) : added.get(note.name);
    const hash = note.hash ?? commit?.hash ?? null;
    return {id:note.name, text:note.text, hash, date:commit?.date ?? null, subject:commit?.subject ?? '', url:hash && repository + '/commit/' + hash};
  });
  const covered = new Set(entries.map(entry => entry.hash));
  for (const note of notes) if (note.hash) covered.add(added.get(note.name)?.hash);
  for (const {hash, date, subject} of history) {
    if (covered.has(hash)) continue;
    const text = subject.length > 119 ? subject.slice(0, 118) + '…' : subject || 'Untitled commit';
    entries.push({id:hash, text, hash, date, subject, url:repository + '/commit/' + hash});
  }
  const time = entry => entry.date ? Date.parse(entry.date) : entry.hash ? 0 : Infinity;
  entries.sort((a, b) => time(a) === time(b) ? 0 : time(b) - time(a));
  return {entries, error, head:history[0]?.hash ?? null};
}
async function write() {
  await fs.writeFile(snapshot, JSON.stringify(await read()));
}
module.exports = {parse, read, write};
