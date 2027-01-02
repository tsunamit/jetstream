const Shape = require('./provider-shapes.cjs');

const problems = {
  'not-installed':'is not installed', 'signed-out':'is not signed in', 'no-access':'cannot open this repository', 'rate-limited':'has reached its request limit',
  offline:'cannot be reached', 'too-large':'will not return a diff this large', unsupported:'is not supported', 'not-found':'no longer has this pull request', failed:'failed'
};
class CodeHostError extends Error {
  constructor(code, message) { super(message); this.code = Object.hasOwn(problems, code) ? code : 'failed'; }
}
const validHost = value => typeof value === 'string' && /^[a-z0-9](?:[a-z0-9.-]{0,98}[a-z0-9])?$/.test(value);
const validRepo = value => typeof value === 'string' && value.length <= 140 && /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(value) && !value.split('/').some(part => /^(?:-|\.{1,2}$)/.test(part));
const validNumber = value => Number.isSafeInteger(value) && value > 0 && value < 1e10;
const repoKey = ({host, repo}) => host + '/' + repo.toLowerCase();
function pullId({host, repo, number}) {
  if (!validHost(host) || !validRepo(repo) || !validNumber(number)) throw new CodeHostError('failed', 'The code host returned an invalid pull request.');
  return host + '/' + repo + '#' + number;
}
function parsePullId(value) {
  const match = typeof value === 'string' && value.length <= 256 ? /^([^/#]+)\/([^#]+)#([1-9]\d{0,9})$/.exec(value) : null;
  const pull = match && {host:match[1], repo:match[2], number:Number(match[3])};
  if (!pull || !validHost(pull.host) || !validRepo(pull.repo) || !validNumber(pull.number)) throw new CodeHostError('failed', 'Invalid pull request ID.');
  return pull;
}

class CodeHosts {
  constructor(adapters) { this.adapters = new Map(adapters.map(adapter => [adapter.host, adapter])); }
  adapter(host) {
    const adapter = this.adapters.get(host);
    if (!adapter) throw new CodeHostError('unsupported', 'Jetstream cannot read pull requests from ' + host + ' yet.');
    return adapter;
  }
  async pulls({host, repo}) {
    if (!validRepo(repo)) throw new CodeHostError('failed', 'Invalid repository name.');
    const {items, more = false} = await this.adapter(host).pulls(repo);
    return {items:items.map(item => Shape.pull({...item, host, repo, id:pullId({host, repo, number:item.number})})), more};
  }
  async diff(id) {
    const {host, repo, number} = parsePullId(id), {files} = await this.adapter(host).diff(repo, number);
    return {id, files:files.map(Shape.pullFile)};
  }
}
module.exports = {CodeHosts, CodeHostError, problems, pullId, parsePullId, repoKey, validHost, validRepo};
