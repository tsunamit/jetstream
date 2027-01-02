const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createHash, randomUUID} = require('node:crypto');
const DiffModel = require('./diff-model.js');

const keepFor = 14 * 86400000, maxMachines = 500, maxBytes = 200 * 1024 * 1024;
const notes = {large:'Too large to send from the work machine. Open it there.', secret:'Not sent, because the file name looks like it holds secrets.', unreadable:'Jetstream could not read this file’s diff.'};
const text = (value, limit) => { if (typeof value !== 'string' || value.length > limit) throw Error('Invalid snapshot.'); return value; };
const list = (value, limit) => { if (!Array.isArray(value) || value.length > limit) throw Error('Invalid snapshot.'); return value; };
const count = value => { if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid snapshot.'); return value; };
const id = (machine, repo, branch) => machine + '.' + createHash('sha256').update(JSON.stringify([repo, branch])).digest('hex').slice(0, 16);

function file(entry, local) {
  const source = text(entry?.diff, 2000000);
  let parsed;
  try { [parsed] = DiffModel.parse(source); } catch {}
  if (!parsed?.path) return {path:(/^diff --git (.*)$/m.exec(source)?.[1] ?? 'Unknown file').slice(0, 500), status:'modified', binary:false, additions:0, deletions:0, patch:'', note:notes.unreadable, ...(local ? {local} : {})};
  return {...parsed, ...(entry.omitted ? {patch:'', additions:count(entry.additions), deletions:count(entry.deletions), note:notes[entry.omitted === 'secret' ? 'secret' : 'large']} : {}), ...(local ? {local} : {})};
}
function branch(machine, repo, value) {
  const unpushed = new Set(list(value?.unpushed?.files, 20000).map(name => text(name, 4096)));
  const committed = list(value.committed, 2000).map(entry => file(entry)).map(entry => unpushed.has(entry.path) ? {...entry, local:'unpushed'} : entry);
  const loose = [...list(value.uncommitted, 2000).map(entry => file(entry, 'uncommitted')), ...list(value.untracked, 2000).map(entry => file(entry, 'untracked'))];
  const files = [...committed, ...loose], name = text(value.branch, 1000), pull = value.pull, changedAt = Date.parse(value.changedAt), sum = key => files.reduce((total, entry) => total + entry[key], 0);
  return {files, item:{id:id(machine, repo, name), repo, branch:name, base:text(value.base, 1000), ...(pull ? {number:count(pull.number), draft:pull.draft === true} : {}), title:text(pull?.title ?? (value.subject || name), 1000),
    updatedAt:new Date(Number.isFinite(changedAt) ? changedAt : Date.now()).toISOString(), fileCount:files.length, additions:sum('additions'), deletions:sum('deletions'),
    local:{commits:count(value.unpushed.commits), files:loose.length}, ...(value.problem ? {problem:text(value.problem, 2000)} : {})}};
}

class WorkStore {
  constructor(directory = process.env.JETSTREAM_WORK_DIR || path.join(os.homedir(), '.config', 'jetstream', 'work-machines'), now = Date.now, limit = maxBytes) { this.directory = directory; this.limit = limit; this.now = now; this.cache = new Map(); this.digests = new Map(); }
  file(machine) { if (!/^[A-Za-z0-9_-]{1,128}$/.test(machine)) throw Error('Invalid machine.'); return path.join(this.directory, machine + '.json'); }
  async put({org, project, thread, machine}, body) {
    if (body?.version !== 1) throw Error('Invalid snapshot.');
    const digest = text(body.digest, 64), checkouts = list(body.checkouts, 20).map(checkout => {
      const repo = text(checkout?.repo, 300);
      return {repo, pullError:checkout.pullError === true, branches:list(checkout.branches, 20).map(value => branch(machine, repo, value))};
    });
    const target = this.file(machine), temporary = target + '.' + randomUUID() + '.tmp';
    await fs.mkdir(this.directory, {recursive:true, mode:0o700});
    const bytes = Buffer.from(JSON.stringify({version:1, org, project, thread, machine, checkouts}));
    await this.prune(machine, bytes.length);
    try {
      await fs.writeFile(temporary, bytes, {mode:0o600, flag:'wx'});
      await fs.rename(temporary, target);
    } finally { await fs.rm(temporary, {force:true}); }
    this.digests.set(machine, [project, thread, digest].join(' '));
  }
  async seen({project, thread, machine}, digest) {
    if (this.digests.get(machine) !== [project, thread, digest].join(' ')) return false;
    const time = new Date(this.now());
    try { await fs.utimes(this.file(machine), time, time); return true; } catch { this.digests.delete(machine); return false; }
  }
  async names() { try { return (await fs.readdir(this.directory)).filter(name => /^[A-Za-z0-9_-]+\.json$/.test(name)); } catch (error) { if (error.code === 'ENOENT') return []; throw error; } }
  async prune(adding, bytes) {
    const rows = [];
    for (const name of await this.names()) if (name !== adding + '.json') try { const {mtimeMs, size} = await fs.stat(path.join(this.directory, name)); rows.push({name, size, seen:mtimeMs}); } catch {}
    rows.sort((a, b) => b.seen - a.seen);
    for (const [index, row] of rows.entries()) if ((bytes += row.size) > this.limit || this.now() - row.seen > keepFor || index >= maxMachines - 1) { await fs.rm(path.join(this.directory, row.name), {force:true}); this.digests.delete(row.name.slice(0, -5)); }
  }
  async list() {
    const machines = [], current = new Set();
    for (const name of await this.names()) {
      try {
        const target = path.join(this.directory, name), {mtimeMs, ino, size} = await fs.stat(target), version = ino + ':' + size;
        if (this.now() - mtimeMs > keepFor) continue;
        let saved = this.cache.get(name);
        if (saved?.version !== version) saved = {version, value:JSON.parse(await fs.readFile(target, 'utf8'))};
        if (saved.value.version !== 1) continue;
        this.cache.set(name, saved); current.add(name); machines.push({...saved.value, seenAt:mtimeMs});
      } catch {}
    }
    for (const name of this.cache.keys()) if (!current.has(name)) this.cache.delete(name);
    return machines;
  }
  async diff(wanted) {
    for (const {project, thread, checkouts} of await this.list()) for (const {branches} of checkouts) for (const {item, files} of branches) if (item.id === wanted) return {project, thread, id:wanted, files};
    return null;
  }
}
module.exports = {WorkStore};
