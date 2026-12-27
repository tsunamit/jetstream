const fs = require('node:fs/promises');
const path = require('node:path');
const maxLinks = 20000, maxBytes = 4 * 1024 * 1024;
const text = value => typeof value === 'string' && value.length > 0 && value.length <= 256;

class LinkIndex {
  constructor(file, now = Date.now) {
    this.file = file; this.now = now; this.codes = new Map(); this.syncedAt = 0; this.attemptedAt = 0; this.syncing = null; this.writing = Promise.resolve();
  }
  load() {
    return this.loading ??= (async () => {
      try {
        if ((await fs.stat(this.file)).size > maxBytes) return;
        const saved = JSON.parse(await fs.readFile(this.file, 'utf8'));
        if (saved.version !== 1 || !Array.isArray(saved.links)) return;
        for (const link of saved.links.slice(-maxLinks)) if (Array.isArray(link) && link.length === 2 && link.every(text)) this.codes.set(link[0], link[1]);
        if (Number.isFinite(saved.syncedAt) && saved.syncedAt <= this.now()) this.syncedAt = saved.syncedAt;
      } catch {}
    })();
  }
  save() {
    this.writing = this.writing.then(async () => {
      await fs.mkdir(path.dirname(this.file), {recursive:true});
      await fs.writeFile(this.file + '.tmp', JSON.stringify({version:1, syncedAt:this.syncedAt, links:[...this.codes]}), {mode:0o600});
      await fs.rename(this.file + '.tmp', this.file);
    }).catch(() => {});
    return this.writing;
  }
  async get(code) { await this.load(); return this.codes.get(code); }
  async learn(links, syncedAt) {
    await this.load();
    const found = new Map();
    for (const {code, id} of links) {
      if (!text(code) || !text(id)) continue;
      found.set(code, found.has(code) && found.get(code) !== id ? null : id);
    }
    let changed = false;
    for (const [code, id] of found) {
      if (id === (this.codes.get(code) ?? null)) continue;
      changed = true;
      this.codes.delete(code);
      if (id) this.codes.set(code, id);
    }
    while (this.codes.size > maxLinks) this.codes.delete(this.codes.keys().next().value);
    if (syncedAt) this.syncedAt = syncedAt;
    if (changed || syncedAt) await this.save();
  }
  async forget(code, id) {
    await this.load();
    if (this.codes.get(code) !== id) return;
    this.codes.delete(code);
    await this.save();
  }
  sync(read, maxAge) {
    return this.syncing ??= (async () => {
      await this.load();
      const started = this.now();
      if (started - Math.max(this.syncedAt, this.attemptedAt) < maxAge) return;
      this.attemptedAt = started;
      await this.learn(await read(), started);
    })().finally(() => { this.syncing = null; });
  }
}
module.exports = {LinkIndex};
