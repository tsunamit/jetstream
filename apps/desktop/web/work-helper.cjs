#!/usr/bin/env node
'use strict';
const {execFile, spawn} = require('node:child_process');
const {createHash} = require('node:crypto');
const {promisify} = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const run = promisify(execFile);

const largePatch = 400000, largeTotal = 12 * 1024 * 1024, maxFiles = 2000, maxUntracked = 500, maxBranches = 10;
const pollEvery = 10000, pullsEvery = 180000;
const environment = {PATH:process.env.PATH, HOME:process.env.HOME, LANG:'C.UTF-8', GIT_OPTIONAL_LOCKS:'0', GIT_NO_LAZY_FETCH:'1', GIT_TERMINAL_PROMPT:'0', GH_PROMPT_DISABLED:'1', GH_NO_UPDATE_NOTIFIER:'1', NO_COLOR:'1'};
const diffFlags = ['--no-color', '--no-ext-diff', '--no-textconv', '--find-renames', '--unified=3', '--submodule=short', '--ignore-submodules=dirty', '--src-prefix=a/', '--dst-prefix=b/'];
const secretName = /(^|\/)(\.env(\..*)?|\.npmrc|\.netrc|\.pgpass|id_[a-z0-9]+|credentials[^/]*|secrets?[^/]*|[^/]*\.(pem|key|p12|pfx|keystore|jks))$/i;
const digest = value => createHash('sha256').update(value).digest('hex');
const lines = text => text.split('\n').filter(Boolean);

class Checkout {
  constructor(directory) { this.root = fs.realpathSync(directory); this.pulls = []; this.pullsAt = 0; this.pullError = false; }
  async start() {
    const {stdout} = await run('git', ['-C', this.root, '-c', 'core.fsmonitor=false', 'config', '--name-only', '--get-regexp', '^filter\\..*\\.(clean|process|required)$'], {env:environment}).catch(error => { if (error.code === 1) return {stdout:''}; throw error; });
    this.overrides = ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', '-c', 'core.hooksPath=/dev/null', ...lines(stdout).flatMap(name => ['-c', name + (name.endsWith('.required') ? '=false' : '=')])];
    if (fs.realpathSync((await this.git('rev-parse', '--show-toplevel')).trim()) !== this.root) throw Error(this.root + ' is not the top folder of a git checkout.');
    return this;
  }
  async git(...args) { return (await run('git', ['-C', this.root, ...this.overrides, ...args], {env:environment, maxBuffer:128 * 1024 * 1024, timeout:60000})).stdout; }
  async read(...args) { try { return (await this.git(...args)).trim(); } catch (error) { if (error.killed) throw error; return ''; } }
  async repository() {
    const url = await this.read('config', '--get', 'remote.origin.url');
    return /[/:]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(url)?.[1] ?? path.basename(this.root);
  }
  async loadPulls(repo, refs) {
    if (this.pullRefs === refs && Date.now() - this.pullsAt < pullsEvery) return;
    this.pullRefs = refs; this.pullsAt = Date.now();
    try {
      const {stdout} = await run('gh', ['pr', 'list', '--repo', repo, '--state', 'open', '--limit', '200', '--json', 'number,title,isDraft,baseRefName,headRefName,isCrossRepository,updatedAt'], {cwd:this.root, env:environment, timeout:20000, maxBuffer:4 * 1024 * 1024});
      this.pulls = JSON.parse(stdout).filter(pull => !pull.isCrossRepository); this.pullError = false;
    } catch { this.pullError = true; }
  }
  async status() {
    const parts = (await this.git('status', '--porcelain=v2', '-z', '--untracked-files=all', '--ignore-submodules=dirty')).split('\0'), changed = [], untracked = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.startsWith('? ')) { if (!part.endsWith('/')) untracked.push(part.slice(2)); }
      else if (/^[12u] /.test(part)) { changed.push(part.split(' ').slice(part[0] === '1' ? 8 : part[0] === '2' ? 9 : 10).join(' ')); if (part[0] === '2') i++; }
    }
    return {changed, untracked};
  }
  stat(name) { try { const {mtimeMs, size} = fs.lstatSync(path.join(this.root, name)); return {mtimeMs, size}; } catch { return null; } }
  cut(text, budget, pushed = false) {
    return text.split(/^(?=diff --git )/m).filter(part => part.startsWith('diff --git ')).slice(0, maxFiles).map(part => {
      const at = part.search(/^@@ /m), head = at < 0 ? part : part.slice(0, at), body = at < 0 ? '' : part.slice(at);
      const name = /^\+\+\+ b\/(.*)$/m.exec(head)?.[1] ?? /^--- a\/(.*)$/m.exec(head)?.[1] ?? '';
      const reason = body && !pushed && secretName.test(name.replace(/["\t]+$/, '')) ? 'secret' : body.length > largePatch || budget.left < body.length ? 'large' : null;
      if (!reason) { budget.left -= body.length; return {diff:part}; }
      const count = sign => lines(body).filter(line => line[0] === sign).length;
      return {diff:head, omitted:reason, additions:count('+'), deletions:count('-')};
    });
  }
  untracked(name, budget) {
    const quoted = /[\x00-\x1f"\\]/.test(name) ? value => JSON.stringify(value) : value => value;
    const head = 'diff --git ' + quoted('a/' + name) + ' ' + quoted('b/' + name) + '\nnew file mode 100644\n', names = '--- /dev/null\n+++ ' + quoted('b/' + name) + '\n';
    let handle;
    try {
      const target = path.join(this.root, name), parent = fs.realpathSync(path.dirname(target));
      if (parent !== this.root && !parent.startsWith(this.root + path.sep)) return null;
      const info = fs.lstatSync(target);
      if (info.isSymbolicLink()) return {diff:head + names + '@@ -0,0 +1 @@\n+' + fs.readlinkSync(target) + '\n\\ No newline at end of file\n'};
      if (!info.isFile()) return null;
      if (secretName.test(name)) return {diff:head + names, omitted:'secret', additions:0, deletions:0};
      if (info.size > largePatch || info.size > budget.left) return {diff:head + names, omitted:'large', additions:0, deletions:0};
      handle = fs.openSync(target, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      const bytes = fs.readFileSync(handle);
      if (bytes.length > largePatch) return {diff:head + names, omitted:'large', additions:0, deletions:0};
      if (bytes.includes(0)) return {diff:head + 'Binary files /dev/null and ' + quoted('b/' + name) + ' differ\n'};
      budget.left -= bytes.length;
      if (!bytes.length) return {diff:head};
      const text = bytes.toString('utf8'), ended = text.endsWith('\n'), rows = (ended ? text.slice(0, -1) : text).split('\n');
      return {diff:head + names + '@@ -0,0 +1,' + rows.length + ' @@\n' + rows.map(row => '+' + row).join('\n') + '\n' + (ended ? '' : '\\ No newline at end of file\n')};
    } catch { return null; }
    finally { if (handle !== undefined) fs.closeSync(handle); }
  }
  async branch(name, tip, pull, local, budget) {
    const fallback = (await this.read('symbolic-ref', '--short', '-q', 'refs/remotes/origin/HEAD')).replace(/^origin\//, '') || 'main';
    const base = pull?.baseRefName ?? fallback, from = await this.read('merge-base', tip, 'refs/remotes/origin/' + base);
    if (!from) return {branch:name, base, problem:'This checkout has no common commit with origin/' + base + '.', committed:[], uncommitted:[], untracked:[], unpushed:{commits:0, files:[]}};
    const commits = Number(await this.git('rev-list', '--count', tip, '--not', '--remotes=origin'));
    const files = commits ? (await this.git('log', '--format=', '--name-only', '-z', '--no-merges', '--no-ext-diff', '--no-textconv', '--ignore-submodules=dirty', tip, '--not', '--remotes=origin')).split('\0').filter(Boolean).slice(0, 20000) : [];
    const committed = this.cut(await this.git('diff', ...diffFlags, from, tip), budget, true);
    const uncommitted = local ? this.cut(await this.git('diff', ...diffFlags, 'HEAD'), budget) : [];
    const untracked = local ? local.untracked.slice(0, maxUntracked).map(file => this.untracked(file, budget)).filter(Boolean) : [];
    if (!pull && !committed.length && !uncommitted.length && !untracked.length) return null;
    const times = [Date.parse(await this.read('log', '-1', '--format=%cI', tip)), ...(local ? [...local.changed, ...local.untracked].map(file => this.stat(file)?.mtimeMs ?? 0) : [])];
    return {branch:name || tip.slice(0, 10), base, subject:committed.length ? (await this.read('log', '-1', '--format=%s', tip)).slice(0, 300) : '',
      pull:pull ? {number:pull.number, title:pull.title, draft:pull.isDraft === true} : null, changedAt:new Date(Math.max(...times.filter(Number.isFinite))).toISOString(),
      unpushed:{commits, files}, committed, uncommitted, untracked};
  }
  async snapshot() {
    const local = await this.status(), refs = await this.git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads', 'refs/remotes/origin');
    const head = await this.read('rev-parse', '--verify', '-q', 'HEAD^{commit}'), name = await this.read('symbolic-ref', '--short', '-q', 'HEAD'), repo = await this.repository();
    await this.loadPulls(repo, refs);
    const state = digest(JSON.stringify([head, name, repo, refs, this.pulls, this.pullError, [...local.changed, ...local.untracked].map(file => [file, this.stat(file)])]));
    if (state === this.state) return this.last;
    const budget = {left:largeTotal}, branches = [];
    if (head) branches.push(await this.branch(name, head, this.pulls.find(pull => pull.headRefName === name), local, budget));
    const heads = new Set(lines(refs).filter(row => row.startsWith('refs/heads/')).map(row => row.slice(11, row.lastIndexOf(' '))));
    for (const pull of this.pulls.filter(pull => pull.headRefName !== name && heads.has(pull.headRefName)).slice(0, maxBranches)) branches.push(await this.branch(pull.headRefName, 'refs/heads/' + pull.headRefName, pull, null, budget));
    this.state = state;
    return this.last = {repo, pullError:this.pullError, branches:branches.filter(Boolean)};
  }
}

function destination(value) {
  const url = new URL(value), host = url.hostname.replace(/^\[|\]$/g, ''), tailnet = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) || /^fd7a:115c:a1e0:/i.test(host) || host.endsWith('.ts.net') || !host.includes('.') && !host.includes(':');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (tailnet || ['127.0.0.1', '::1'].includes(host)))) throw Error('Use https, or http to a tailnet or loopback address.');
  if (url.username || url.password || url.search || url.hash) throw Error('The address must not hold credentials or a query.');
  return new URL('/v1/snapshot', url);
}
async function send(to, token, body, fetcher = fetch) {
  const response = await fetcher(to, {method:'POST', redirect:'error', headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'}, body:JSON.stringify(body), signal:AbortSignal.timeout(60000)});
  if (!response.ok) throw Error('Jetstream answered HTTP ' + response.status + '.');
  return response.json();
}
async function push({checkouts, to, tokenFile, fetcher}) {
  let token;
  try { token = fs.readFileSync(tokenFile, 'utf8').trim(); } catch { throw Error('No token at ' + tokenFile + '. Turn on Generic OIDC for this Capy project.'); }
  const snapshot = {version:1, checkouts:await Promise.all(checkouts.map(checkout => checkout.snapshot()))}, id = digest(JSON.stringify(snapshot));
  if ((await send(to, token, {version:1, digest:id}, fetcher)).known) return 'unchanged';
  await send(to, token, {...snapshot, digest:id}, fetcher);
  return 'sent';
}

async function main(args) {
  const options = name => args.filter(arg => arg.startsWith('--' + name + '=')).map(arg => arg.slice(name.length + 3));
  const known = /^--(to|checkout|token-file)=.|^--(once|detach)$/;
  if (args.some(arg => !known.test(arg)) || options('to').length !== 1 || !options('checkout').length) throw Error('Usage: work-helper.cjs --to=http://<jetstream host>:4311 --checkout=<folder> [--checkout=<folder>] [--token-file=<file>] [--once | --detach]');
  const to = destination(options('to')[0]), checkouts = await Promise.all(options('checkout').map(folder => new Checkout(folder).start()));
  const tokenFile = options('token-file')[0] ?? process.env.CAPY_OIDC_TOKEN_FILE ?? '/etc/capy/cloud-access/oidc.jwt';
  if (args.includes('--detach')) {
    spawn(process.execPath, [__filename, ...args.filter(arg => arg !== '--detach')], {detached:true, stdio:'ignore', cwd:'/'}).unref();
    return console.log('Reporting ' + checkouts.length + (checkouts.length === 1 ? ' checkout' : ' checkouts') + ' to ' + to.origin);
  }
  for (let last; ;) {
    let message;
    try { message = await push({checkouts, to, tokenFile}); } catch (error) { if (args.includes('--once')) throw error; message = error.cause?.code ?? error.message.split('\n')[0]; }
    if (message !== last && !(last && message === 'unchanged')) console.log(new Date().toISOString() + ' ' + message);
    if (args.includes('--once')) return;
    last = message;
    await new Promise(resolve => setTimeout(resolve, pollEvery));
  }
}
if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exit(1); });
module.exports = {Checkout, destination, push};
