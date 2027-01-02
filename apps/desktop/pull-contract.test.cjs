const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DiffModel = require('./diff-model.js');
const {createDesk} = require('./desk-operations.cjs');
const {capyProvider} = require('./provider-capy.cjs');
const {memoryProvider} = require('./provider-memory.cjs');
const {demo} = require('./demo.cjs');
const {sampleHost} = require('./demo-pulls.cjs');
const {githubHost, run, environment, problem, messages} = require('./code-host-github.cjs');
const {CodeHosts, CodeHostError, problems, parsePullId, pullId} = require('./code-host.cjs');
const {branchProvider, forgeHost, notesHost} = require('./pull-fixtures.cjs');

const jam = letter => 'jam_' + letter.repeat(26), badge = id => '<!-- capy-badge:start -->\n<a href="https://capy.ai/thread/' + id + '">Open</a>\n<!-- capy-badge:end -->';
const row = (number, body, extra = {}) => ({number, title:'Change ' + number, headRefName:'branch-' + number, baseRefName:'main', isDraft:false, isCrossRepository:false, updatedAt:'2027-01-0' + number + 'T00:00:00Z', additions:1, deletions:1, changedFiles:1, url:'https://github.com/team/app/pull/' + number, body, ...extra});
const rows = [row(1, 'Mentions https://capy.ai/thread/' + jam('B') + '\n' + badge(jam('A'))), row(2, badge(jam('B')), {isDraft:true}), row(3, badge(jam('C'))), row(4, badge(jam('Z'))), row(5, 'No link'), row(6, badge('APP-9'))];
const patch = 'diff --git a/a.js b/a.js\n--- a/a.js\n+++ b/a.js\n@@ -1 +1 @@\n-a\n+b\n';
const gh = calls => async args => { calls?.push(args); return args[1] === 'list' ? JSON.stringify(rows) : patch; };
const thread = (letter, extra = {}) => ({id:jam(letter), projectId:'p1', title:'Thread ' + letter, status:'idle', ...extra});
async function capyApi(url) {
  const [, , , kind, id, part] = new URL(url).pathname.split('/'), captain = thread('C', {name:'Captain'}), threads = [thread('A'), thread('B')];
  const value = kind === 'projects' ? {items:[{id:'p1', name:'App', repos:[{repoFullName:'team/app', baseBranch:'main', mode:'primary'}]}, {id:'p2', name:'Empty', repos:[]}]} : kind === 'captains' ? id === captain.id ? part === 'crew' ? {items:threads} : captain : null : id === jam('E') ? thread('E', {projectId:'p2'}) : threads.find(item => item.id === id);
  return new Response(JSON.stringify(value ?? {}), {status:value ? 200 : 404});
}
const signal = () => new AbortController().signal, base = {signal, transcriptSignal:signal, emit() {}};
const providers = {
  'Capy':{make:() => capyProvider({...base, key:'k', mock:false, fixture:demo(), fetcher:capyApi}), id:jam('A'), linked:true},
  'Capy demo':{make:() => capyProvider({...base, key:'', mock:true, fixture:demo(), fetcher:() => assert.fail('the demo sends no request')}), id:'t1', linked:true},
  'memory':{make:() => memoryProvider({emit() {}}), id:'t1', linked:false},
  'a provider that links by branch':{make:branchProvider, id:'codex_1', linked:true}
};
const hosts = {
  'GitHub through gh':{make:() => githubHost({gh:gh()}), repo:'team/app'}, 'sample host':{make:sampleHost, repo:'sample/jetstream'},
  'notes host':{make:notesHost, repo:'team/tools/notes'}, 'a second host':{make:forgeHost, repo:'group/sub/app'}
};
function desk(t, makeProvider, codeHosts) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-pulls-')); t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const value = createDesk({directory, restart:'Restart', publish() {}, saveFile() {}, platform:() => ({}), createAdapter:makeProvider, codeHosts});
  value.useConnection({key:'', demo:true, generation:0, status() { return {}; }}); value.changed();
  return {list:(...args) => value.invoke('pullRequests', args), diff:id => value.invoke('pullRequestDiff', [id]), desk:value};
}
const everyHost = () => Object.values(hosts).map(host => host.make());

for (const [name, {make, id, linked}] of Object.entries(providers)) test('provider contract: ' + name, async t => {
  const adapter = make(), {items} = await adapter.repositories(id);
  assert.equal(adapter.capabilities.repositories.supported, true); assert.ok(items.length);
  for (const item of items) { assert.deepEqual(Object.keys(item).sort(), ['host', 'repo']); assert.equal(typeof item.host + typeof item.repo, 'stringstring'); }
  assert.equal(adapter.capabilities.pullLinks.supported, linked); if (!linked) assert.ok(adapter.capabilities.pullLinks.reason);
  await assert.rejects(async () => adapter.repositories('missing-conversation'));
  if (linked) {
    const pulls = (await new CodeHosts(everyHost()).pulls(items[0])).items, links = (await adapter.linkPulls(id, pulls)).items;
    assert.ok(links.some(link => link.related && link.threadId === id));
    for (const link of links) { assert.ok(pulls.some(pull => pull.id === link.pullId)); assert.ok(link.threadId || link.threadCode); assert.equal(typeof link.related, 'boolean'); }
  }
  const {list, diff} = desk(t, make, everyHost()), {value} = await list(id);
  assert.equal(value.linked, linked); assert.ok(value.items.length); assert.equal(value.all, !linked);
  for (const item of value.items) { assert.equal(parsePullId(item.id).number, item.number); assert.equal('body' in item, false); if (linked) assert.equal(item.threadId, id); }
  assert.equal((await list(id, {all:true})).value.items.length, value.total); assert.equal((await diff(value.items[0].id)).value.id, value.items[0].id);
});
for (const [name, {make, repo}] of Object.entries(hosts)) test('code host contract: ' + name, async () => {
  const adapter = make(), registry = new CodeHosts([adapter]), {items, more} = await registry.pulls({host:adapter.host, repo});
  assert.equal(typeof adapter.name, 'string'); assert.equal(typeof more, 'boolean'); assert.ok(items.length); assert.equal(new Set(items.map(item => item.id)).size, items.length);
  for (const item of items) {
    assert.deepEqual([item.host, item.repo, item.id], [adapter.host, repo, pullId(item)]); assert.deepEqual(['title','branch','base','body','updatedAt'].map(key => typeof item[key]), Array(5).fill('string'));
    assert.deepEqual(['draft','fork'].map(key => typeof item[key]), ['boolean','boolean']); assert.ok(['number','additions','deletions','fileCount'].every(key => Number.isSafeInteger(item[key])));
  }
  const {files} = await registry.diff(items[0].id); assert.ok(files.length); assert.ok(DiffModel.load(files).every(file => ['added','modified','deleted','renamed'].includes(file.status)));
});

test('a Captain lists its own and its crew’s pull requests, and the rest stay in the full list', async t => {
  const calls = [], {list} = desk(t, providers.Capy.make, [githubHost({gh:gh(calls)})]), numbers = value => value.items.map(item => item.number);
  const one = (await list(jam('A'))).value; assert.deepEqual(numbers(one), [1], 'a link in the text does not count when Capy’s badge names the thread');
  const crew = (await list(jam('C'))).value; assert.deepEqual(numbers(crew), [3, 2, 1]); assert.deepEqual(crew.items.map(item => item.threadTitle), ['Thread C', 'Thread B', 'Thread A']);
  const all = (await list(jam('A'), {all:true})).value; assert.deepEqual(numbers(all), [6, 5, 4, 3, 2, 1]); assert.deepEqual(all.items.slice(0, 3).map(item => [item.threadId, item.threadCode]), [[undefined, 'APP-9'], [undefined, undefined], [jam('Z'), undefined]], 'a link by code still counts as linked');
  assert.equal(calls.length, 1, 'switching lists reuses a recent answer'); await list(jam('A'), {refresh:true}); assert.equal(calls.length, 2);
  assert.match((await list(jam('E'))).error, /no repository/);
});
test('the same repository and number on two hosts stay apart, and one failing host leaves the other', async t => {
  let fail = false;
  const host = (name, text) => ({host:name, name, pulls:async () => { if (fail && name === 'one.example') throw new CodeHostError('offline', 'Could not reach One.'); return {items:[{number:7, title:text, branch:'b', base:'main', draft:false, fork:false, updatedAt:'2027-01-01T00:00:00Z', additions:1, deletions:0, fileCount:1, body:''}]}; }, diff:async () => ({files:[{path:text, status:'added', binary:false, additions:0, deletions:0, patch:''}]})});
  const provider = () => ({...branchProvider(), repositories:async () => ({items:[{host:'one.example', repo:'a/b'}, {host:'two.example', repo:'a/b'}]})});
  const {list, diff} = desk(t, provider, [host('one.example', 'one'), host('two.example', 'two')]), {items} = (await list('codex_1', {all:true})).value;
  assert.deepEqual(items.map(item => item.id).sort(), ['one.example/a/b#7', 'two.example/a/b#7']);
  for (const item of items) assert.equal((await diff(item.id)).value.files[0].path, item.title);
  fail = true; const partial = (await list('codex_1', {all:true, refresh:true})).value; assert.deepEqual([partial.items.length, partial.notes], [1, ['a/b: Could not reach One.']]);
});
test('every code host problem reaches the app with its code', async t => {
  for (const code of Object.keys(problems)) {
    const {list} = desk(t, branchProvider, [{host:'forge.example', name:'Forge', pulls:async () => { throw new CodeHostError(code, 'Message for ' + code); }}]);
    assert.deepEqual(await list('codex_1'), {error:'Message for ' + code, code});
  }
  const {list} = desk(t, branchProvider, []); assert.equal((await list('codex_1')).code, 'unsupported');
});
test('gh problems are told apart from its real messages, and none is shown raw', () => {
  const cases = [['not-installed', {code:'ENOENT'}, ''], ['signed-out', {code:4}, 'To get started with GitHub CLI, please run:  gh auth login'], ['signed-out', {code:1}, 'HTTP 401: Bad credentials (https://api.github.com/graphql)'],
    ['no-access', {code:1}, "GraphQL: Could not resolve to a Repository with the name 'a/b'. (repository)"], ['not-found', {code:1}, 'GraphQL: Could not resolve to a PullRequest with the number of 99999. (repository.pullRequest)'],
    ['too-large', {code:1}, 'could not find pull request diff: HTTP 406: Sorry, the diff exceeded the maximum number of files (300).\nPullRequest.diff too_large'], ['rate-limited', {code:1}, 'GraphQL: API rate limit already exceeded for user ID 1.'],
    ['rate-limited', {code:1}, 'HTTP 403: You have exceeded a secondary rate limit'], ['offline', {code:1}, 'Post "https://api.github.com/graphql": dial tcp: lookup api.github.com: no such host'], ['offline', {code:null, killed:true}, ''], ['failed', {code:1}, 'Unknown JSON field: "x"']];
  for (const [code, error, text] of cases) { assert.equal(problem(error, text), code, text); assert.ok(messages[code]); }
});
test('gh gets fixed arguments, checked names and no shell', async t => {
  const calls = [], host = githubHost({gh:gh(calls)}); await host.pulls('team/app'); await host.diff('team/app', 12);
  assert.deepEqual(calls.map(args => args.slice(0, 3)), [['pr','list','--repo'], ['pr','diff','12']]); assert.ok(calls.flat().every(arg => !/auth|token/i.test(arg)));
  for (const repo of ['-R/x', 'a/b/c', 'a/..', 'a', 'a/b;ls', '../x', 'a/$(ls)', '--web/x']) await assert.rejects(host.pulls(repo), undefined, repo);
  const {diff} = desk(t, providers.Capy.make, [host]);
  for (const id of ['github.com/team/app', 'github.com/team/app#0', 'github.com/team/app#1 --web', 'github.com/-x/app#1', 'github.com/../app#1', 'https://github.com/a/b#1', 'github.com/other/repo#1']) assert.ok((await diff(id)).error, id);
  assert.equal(calls.length, 2);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-gh-')); t.after(() => fs.rmSync(folder, {recursive:true, force:true}));
  fs.writeFileSync(path.join(folder, 'gh'), '#!/bin/sh\nprintf "%s|" "$@" "$GH_DEBUG" "$CAPY_API_KEY"', {mode:0o755});
  const env = environment({PATH:folder, GH_DEBUG:'api', CAPY_API_KEY:'secret', HOME:folder}, folder);
  assert.equal(await run(['$(touch x)', '; ls'], env), '$(touch x)|; ls|||');
  await assert.rejects(run(['pr'], {PATH:path.join(folder, 'none')}), {code:'not-installed'});
  const bare = environment({}, '/Users/someone').PATH.split(':'); for (const place of ['/opt/homebrew/bin', '/usr/local/bin', '/Users/someone/.local/bin']) assert.ok(bare.includes(place));
});
