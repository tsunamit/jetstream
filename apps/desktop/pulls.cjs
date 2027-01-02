const {CodeHostError, parsePullId, repoKey, validHost, validRepo} = require('./code-host.cjs');

const fresh = 30000, maxRepos = 20;
class Pulls {
  constructor({provider, hosts, now = Date.now}) { Object.assign(this, {provider, hosts, now, lists:new Map()}); }
  read(repository, refresh) {
    const key = repoKey(repository), saved = this.lists.get(key);
    if (saved && !refresh && this.now() - saved.at < fresh) return saved.promise;
    const entry = {at:this.now(), promise:this.hosts.pulls(repository)};
    this.lists.delete(key); this.lists.set(key, entry);
    while (this.lists.size > maxRepos) this.lists.delete(this.lists.keys().next().value);
    entry.promise.catch(() => { if (this.lists.get(key) === entry) this.lists.delete(key); });
    return entry.promise;
  }
  async list(id, {all = false, refresh = false} = {}) {
    const {items:found} = await this.provider('repositories', id);
    const repositories = [...new Map(found.filter(item => validHost(item?.host) && validRepo(item.repo)).map(item => [repoKey(item), item])).values()].slice(0, maxRepos);
    if (!repositories.length) throw new CodeHostError('unsupported', 'This conversation’s project has no repository.');
    const results = await Promise.allSettled(repositories.map(repository => this.read(repository, refresh))), failed = results.filter(result => result.status === 'rejected');
    if (failed.length === results.length) throw failed[0].reason;
    const pulls = results.flatMap(result => result.status === 'fulfilled' ? result.value.items : []), notes = results.flatMap((result, index) => result.status === 'rejected' ? [repositories[index].repo + ': ' + result.reason.message] : result.value.more ? [repositories[index].repo + ' has more open pull requests. These are the newest ' + result.value.items.length + '.'] : []);
    let links = [], linked = true;
    try { links = (await this.provider('linkPulls', id, pulls)).items; }
    catch (error) { if (error.code !== 'unsupported') throw error; linked = false; notes.unshift(error.message + ' Showing every open pull request.'); }
    const owners = new Map(links.map(link => [link.pullId, link])), related = pulls.filter(pull => owners.get(pull.id)?.related), showAll = all || !linked;
    return {linked, all:showAll, total:pulls.length, repositories:repositories.map(({host, repo}) => ({host, repo})), notes,
      items:(showAll ? pulls : related).map(({body, ...pull}) => { const owner = owners.get(pull.id); return {...pull, ...(owner ? {threadId:owner.threadId, threadCode:owner.threadCode, threadTitle:owner.threadTitle} : {})}; }).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))};
  }
  async diff(id) {
    if (!this.lists.has(repoKey(parsePullId(id)))) throw new CodeHostError('not-found', 'Refresh the list, then open this pull request again.');
    return this.hosts.diff(id);
  }
}
module.exports = {Pulls};
