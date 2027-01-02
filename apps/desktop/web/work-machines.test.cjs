'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {once} = require('node:events');
const DiffModel = require('../diff-model.js');
const {WorkStore} = require('../work-store.cjs');
const {WorkPulls} = require('../work-pulls.cjs');
const {Checkout, destination, push} = require('./work-helper.cjs');
const {TokenCheck, listen} = require('./work-receiver.cjs');
const {startIssuer} = require('./work-issuer-fixture.cjs');

function folder(t) { const value = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-work-'))); t.after(() => fs.rmSync(value, {recursive:true, force:true})); return value; }
function repository(t) {
  const home = folder(t), origin = path.join(home, 'origin.git'), root = path.join(home, 'work');
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {encoding:'utf8', stdio:['ignore', 'pipe', 'ignore']}).trim();
  const write = (name, text) => { fs.mkdirSync(path.dirname(path.join(root, name)), {recursive:true}); fs.writeFileSync(path.join(root, name), text); };
  const commit = message => { git('add', '-A'); git('commit', '-qm', message); };
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]); execFileSync('git', ['clone', '-q', origin, root], {stdio:'ignore'});
  git('checkout', '-q', '-B', 'main'); write('a.txt', 'one\ntwo\n'); write('keep.txt', 'same\n'); commit('first'); git('push', '-q', 'origin', 'main'); git('remote', 'set-head', 'origin', 'main');
  git('checkout', '-q', '-b', 'topic'); write('a.txt', 'one\nTWO\n'); commit('pushed change'); git('push', '-q', 'origin', 'topic');
  return {home, root, git, write, commit};
}
async function checkout(root, pulls = []) { const value = await new Checkout(root).start(); value.loadPulls = async () => { value.pulls = pulls; }; return value; }
const paths = entries => entries.map(entry => DiffModel.parse(entry.diff)[0].path);
async function pipeline(t) {
  const issuer = await startIssuer(), directory = path.join(folder(t), 'store'), store = new WorkStore(directory);
  const {server, close} = listen({host:'127.0.0.1', port:0, log() {}, store, check:new TokenCheck({issuer:issuer.issuer, audience:'jetstream'})});
  await once(server, 'listening'); t.after(() => { close(); issuer.close(); });
  const to = destination('http://127.0.0.1:' + server.address().port), tokenFile = path.join(folder(t), 'oidc.jwt'), login = claims => fs.writeFileSync(tokenFile, issuer.sign(claims));
  login({});
  return {issuer, directory, store, to, tokenFile, login};
}

test('the helper separates pushed, unpushed, uncommitted and untracked work, and writes nothing', async t => {
  const {root, git, write, commit} = repository(t);
  write('b.txt', 'local commit\n'); commit('not pushed yet');
  write('a.txt', 'one\nTWO\nthree\n'); write('new dir/ü "x".txt', 'fresh'); write('.env', 'KEY=private-value\n'); write('image.bin', Buffer.from([0, 1, 2])); write('empty.txt', '');
  fs.symlinkSync('/etc/passwd', path.join(root, 'link')); fs.symlinkSync('/etc', path.join(root, 'folder-link'));
  const before = [git('rev-parse', 'HEAD'), fs.readFileSync(path.join(root, '.git/index')).toString('hex')];
  const {branches:[branch]} = await (await checkout(root, [{number:7, title:'Topic', isDraft:true, baseRefName:'main', headRefName:'topic'}])).snapshot();
  assert.deepEqual([branch.branch, branch.base, branch.pull], ['topic', 'main', {number:7, title:'Topic', draft:true}]);
  assert.deepEqual(paths(branch.committed), ['a.txt', 'b.txt']); assert.deepEqual(branch.unpushed, {commits:1, files:['b.txt']});
  assert.deepEqual(paths(branch.uncommitted), ['a.txt']);
  assert.deepEqual(paths(branch.untracked).sort(), ['.env', 'empty.txt', 'folder-link', 'image.bin', 'link', 'new dir/ü "x".txt']);
  const sent = JSON.stringify(branch); assert.doesNotMatch(sent, /private-value|root:/); assert.match(sent, /\+\/etc\/passwd/);
  const files = branch.untracked.map(entry => DiffModel.parse(entry.diff)[0]);
  assert.equal(files.find(file => file.path === 'image.bin').binary, true); assert.equal(files.find(file => file.path.startsWith('new dir')).additions, 1);
  assert.deepEqual([git('rev-parse', 'HEAD'), fs.readFileSync(path.join(root, '.git/index')).toString('hex')], before);
});
test('merging the base in adds none of its changes, and a branch never pushed is all unpushed', async t => {
  const {root, git, write, commit} = repository(t);
  git('checkout', '-q', 'main'); write('base.txt', 'from main\n'); commit('main moves'); git('push', '-q', 'origin', 'main');
  git('checkout', '-q', 'topic'); git('merge', '-q', '--no-edit', 'main');
  const merged = (await (await checkout(root)).snapshot()).branches[0]; assert.deepEqual(paths(merged.committed), ['a.txt']);
  git('checkout', '-q', '-b', 'solo', 'main'); write('solo.txt', 'x\n'); commit('solo');
  const solo = (await (await checkout(root)).snapshot()).branches[0]; assert.deepEqual([solo.pull, solo.subject, solo.unpushed], [null, 'solo', {commits:1, files:['solo.txt']}]);
  git('push', '-q', 'origin', 'solo:another-name'); assert.equal((await (await checkout(root)).snapshot()).branches[0].unpushed.commits, 0, 'a commit on any remote branch is pushed');
});
test('a branch with a pull request is read without checking it out', async t => {
  const {root, git, write} = repository(t); git('checkout', '-q', 'main'); write('a.txt', 'main edit\n');
  const before = [git('branch', '--show-current'), git('worktree', 'list'), git('status', '--porcelain')];
  const {branches} = await (await checkout(root, [{number:7, title:'Topic', baseRefName:'main', headRefName:'topic'}])).snapshot();
  assert.deepEqual(branches.map(branch => [branch.branch, paths(branch.committed), paths(branch.uncommitted)]), [['main', [], ['a.txt']], ['topic', ['a.txt'], []]]);
  assert.deepEqual([git('branch', '--show-current'), git('worktree', 'list'), git('status', '--porcelain')], before);
});
test('saved diffs stay under the size limit, and the machine seen longest ago goes first', async t => {
  const directory = folder(t); let now = Date.now(); const store = new WorkStore(directory, () => now, 2500), patch = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+' + 'b'.repeat(500) + '\n';
  const put = machine => store.put({org:'o', project:'p', thread:'JETS-1', machine}, {version:1, digest:'d', checkouts:[{repo:'a/b', branches:[{branch:'t', base:'main', subject:'', pull:null, changedAt:'', unpushed:{commits:0, files:[]}, committed:[{diff:patch}], uncommitted:[], untracked:[]}]}]});
  const beat = async machine => { now += 1000; await store.seen({project:'p', thread:'JETS-1', machine}, 'd'); };
  await put('m1'); await beat('m1'); await put('m2'); await beat('m2'); await beat('m1'); await put('m3');
  assert.deepEqual(fs.readdirSync(directory).sort(), ['m1.json', 'm3.json']); assert.ok(fs.readdirSync(directory).reduce((sum, name) => sum + fs.statSync(path.join(directory, name)).size, 0) <= 2500);
});
test('commands set in the checkout do not run', async t => {
  const {root, home, git, write} = repository(t), mark = path.join(home, 'ran'), script = path.join(home, 'run.sh');
  fs.writeFileSync(script, '#!/bin/sh\ntouch "' + mark + '"\ncat\n', {mode:0o755});
  for (const name of ['diff.external', 'core.fsmonitor', 'core.pager', 'diff.x.textconv', 'diff.x.command', 'filter.x.clean', 'filter.x.process']) git('config', name, script);
  git('config', 'filter.x.required', 'true'); write('.gitattributes', '* diff=x filter=x\n'); fs.writeFileSync(path.join(root, 'a.txt'), 'changed\n');
  fs.rmSync(mark, {force:true});
  const {branches:[branch]} = await (await checkout(root)).snapshot();
  assert.deepEqual(paths(branch.uncommitted), ['a.txt']); assert.equal(fs.existsSync(mark), false);
});
test('large files keep their counts, and only whole checkouts and safe addresses are accepted', async t => {
  const {root, write, commit} = repository(t); write('big.txt', 'line\n'.repeat(100000)); commit('big');
  const big = (await (await checkout(root)).snapshot()).branches[0].committed[1]; assert.deepEqual([big.omitted, big.additions, /^@@/m.test(big.diff)], ['large', 100000, false]);
  fs.mkdirSync(path.join(root, 'sub')); await assert.rejects(new Checkout(path.join(root, 'sub')).start(), /top folder/);
  for (const value of ['http://example.com:4311', 'http://192.168.1.4:4311', 'ftp://mini', 'https://user:pass@mini']) assert.throws(() => destination(value), undefined, value);
  for (const value of ['http://mini:4311', 'http://100.101.1.2:4311', 'http://mini.tail1.ts.net:4311', 'https://example.com']) assert.equal(destination(value).pathname, '/v1/snapshot');
});
test('a signed machine reports, heartbeats stay small, and the saved diff is marked and private', async t => {
  const {root, write, commit} = repository(t), {directory, store, to, tokenFile, login} = await pipeline(t);
  write('b.txt', 'b\n'); commit('unpushed'); write('a.txt', 'changed\n'); write('c.txt', 'c\n');
  const checkouts = [await checkout(root, [{number:7, title:'Topic', baseRefName:'main', headRefName:'topic'}])], sizes = [];
  const options = {checkouts, to, tokenFile, fetcher:(url, init) => { sizes.push(init.body.length); return fetch(url, init); }};
  assert.equal(await push(options), 'sent'); assert.equal(await push(options), 'unchanged'); assert.ok(sizes.at(-1) < 200);
  const [machine] = await store.list(), [{item, files}] = machine.checkouts[0].branches;
  assert.deepEqual([machine.thread, machine.project, machine.machine], ['JETS-213', 'proj1', 'machine_1']);
  assert.deepEqual([item.number, item.local, item.fileCount], [7, {commits:1, files:2}, 4]);
  assert.deepEqual(files.map(file => [file.path, file.local]), [['a.txt',undefined], ['b.txt','unpushed'], ['a.txt','uncommitted'], ['c.txt','untracked']]);
  assert.equal(fs.statSync(path.join(directory, 'machine_1.json')).mode & 0o777, 0o600); assert.equal(fs.statSync(directory).mode & 0o777, 0o700);
  assert.deepEqual(fs.readdirSync(directory), ['machine_1.json']);
  login({thread:'JETS-9'}); assert.equal(await push(options), 'sent'); assert.equal((await store.list())[0].thread, 'JETS-9');
});
test('only a current token from this organization and audience is accepted', async t => {
  const {issuer, store, to} = await pipeline(t), now = Math.floor(Date.now() / 1000), other = await startIssuer(); t.after(() => other.close());
  const post = (token, body = '{"digest":"x"}', init = {}) => fetch(to, {method:'POST', headers:token ? {Authorization:'Bearer ' + token} : {}, body, ...init});
  const good = issuer.sign({}), [head, body, signature] = good.split('.'), encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const bad = {none:'', junk:'a.b.c', expired:issuer.sign({exp:now - 1}), early:issuer.sign({nbf:now + 600}), audience:issuer.sign({aud:'else'}), issuer:issuer.sign({iss:other.issuer}), org:issuer.sign({org:'org2'}), subject:issuer.sign({sub:'org/org1/project/proj1/thread/JETS-1'}),
    path:issuer.sign({machine:'../../x'}), key:other.sign({iss:issuer.issuer}), unsigned:encode({alg:'none', kid:'k1'}) + '.' + body + '.', hmac:encode({alg:'HS256', kid:'k1'}) + '.' + body + '.' + signature,
    changed:head + '.' + encode({...JSON.parse(Buffer.from(body, 'base64url')), thread:'JETS-1', sub:'org/org1/project/proj1/thread/JETS-1'}) + '.' + signature, noExpiry:issuer.sign({exp:undefined})};
  for (const [name, token] of Object.entries(bad)) assert.equal((await post(token)).status, 401, name);
  assert.equal((await post(good)).status, 200); assert.equal((await fetch(to)).status, 404); assert.equal((await fetch(new URL('/', to))).status, 404);
  for (const value of ['not json', '{"checkouts":{}}', '{"version":1,"digest":"x","checkouts":[{"repo":1}]}', '{"version":1,"digest":"x","checkouts":[{"repo":"r","branches":[{"branch":"b"}]}]}']) assert.equal((await post(good, value)).status, 400, value);
  assert.deepEqual(await store.list(), []);
  assert.throws(() => listen({host:'0.0.0.0', port:0}), /one address/); assert.throws(() => new TokenCheck({issuer:'http://api.capy.ai/oidc/orgs/o', audience:'jetstream'}), /https/);
});
test('a list follows the thread or its Captain and says when a machine is asleep or unreachable', async t => {
  const directory = folder(t); let now = Date.now(); const store = new WorkStore(directory, () => now), pulls = new WorkPulls(store, () => now);
  const branch = {branch:'topic', base:'main', subject:'Work', pull:null, changedAt:new Date(now).toISOString(), unpushed:{commits:0, files:[]}, committed:[{diff:'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n'}], uncommitted:[], untracked:[]};
  const put = (machine, thread, project = 'p1') => store.put({org:'o', project, thread, machine}, {version:1, digest:'d', checkouts:[{repo:'a/b', branches:[branch]}]});
  const rows = {'JETS-1':{id:'jam_1', projectId:'p1', status:'idle'}, 'JETS-2':{id:'jam_2', projectId:'p1', status:'working'}, 'JETS-3':{id:'jam_3', projectId:'p1', status:'idle'}}, missing = async () => { throw Object.assign(Error('no'), {code:'not-found', status:404}); };
  const client = {thread:async key => rows[key] ?? Object.values(rows).find(row => row.id === key) ?? missing(), captain:async id => id === 'jam_c' ? {id, projectId:'p1', status:'idle'} : missing(), crew:async () => ({items:Object.values(rows)})};
  assert.match((await pulls.list(client, 'jam_1')).notes[0], /No work machine/);
  await put('m1', 'JETS-1'); await put('m2', 'JETS-2'); await put('m3', 'JETS-3', 'other-org'); await put('m4', 'ELSE-1');
  await store.seen({project:'p1', thread:'JETS-1', machine:'m1'}, 'd');
  const thread = await pulls.list(client, 'jam_1'); assert.deepEqual(thread.items.map(item => [item.threadId, item.machine.state, item.title]), [['jam_1', 'live', 'Work']]);
  now += 3600000;
  const crew = await pulls.list(client, 'jam_c'); assert.deepEqual(crew.items.map(item => [item.threadCode, item.machine.state]).sort(), [['JETS-1', 'asleep'], ['JETS-2', 'unreachable']]); assert.match(crew.notes[0], /1 crew thread has not reported/);
  assert.equal((await pulls.diff(client, thread.items[0].id)).files[0].patch, '@@ -1 +1 @@\n-a\n+b');
  for (const machine of (await store.list()).filter(row => ['m3', 'm4'].includes(row.machine))) await assert.rejects(pulls.diff(client, machine.checkouts[0].branches[0].item.id), /cannot open the thread/);
  now += 15 * 86400000; assert.deepEqual(await store.list(), []);
  await put('m5', 'JETS-1'); assert.deepEqual(fs.readdirSync(directory), ['m5.json'], 'old reports are deleted');
});
