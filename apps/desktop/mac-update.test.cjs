const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {install, handoff, approveRestart} = require('./mac-update.cjs');
const {execFile} = require('node:child_process');
const exec = require('node:util').promisify(execFile);

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'jetstream-test-'));
  t.after(() => fs.rm(home, {recursive:true, force:true}));
  const target = path.join(home, 'Jetstream.app');
  await fs.mkdir(target);
  const original = await fs.stat(target);
  return {home, target, original, running:'a'.repeat(40), lookup:async () => ({hash:'b'.repeat(40)}),
    approve:async () => true,
    progress() {}, ready() {}, restart() { assert.fail('Unexpected restart'); },
    async prepare(stage) {
      await fs.mkdir(path.join(stage, 'Jetstream.app'));
      const swap = path.join(stage, 'swap');
      await fs.writeFile(swap, '#!/bin/sh\nset -e\nmv "$1" "$1.tmp"\nmv "$2" "$1"\nmv "$1.tmp" "$2"\n', {mode:0o700});
      return swap;
    }
  };
}

test('only explicit confirmation allows a restart with session drafts', async () => {
  const drafts = {labels:['Reply · JET-123'], other:2};
  assert.equal(await approveRestart('restart', {labels:[], other:0}), true);
  await assert.rejects(approveRestart('restart', drafts), /Review your drafts/);
  for (const response of [0,1,-1]) {
    assert.equal(await approveRestart('force', drafts, options => {
      assert.equal(options.buttons[options.defaultId], 'Cancel');
      assert.equal(options.buttons[options.cancelId], 'Cancel');
      assert.match(options.message, /3 session items/);
      assert.match(options.detail, /JET-123\n2 in other accounts/);
      return {response};
    }), response === 1);
  }
});

test('matching main skips restart guards, staging and build; lookup errors never trigger a build', async t => {
  const options = await fixture(t);
  const unexpected = () => assert.fail('Unexpected update work');
  const guarded = {...options, approve:unexpected, ready:unexpected, progress:unexpected, prepare:unexpected};
  const latest = {hash:options.running, date:'2026-12-26T23:00:00Z'};
  assert.deepEqual(await install({...guarded, lookup:async () => latest}), {phase:'current', latest});
  await assert.rejects(install({...guarded, lookup:async () => { throw Error('offline'); }}), /offline/);
  assert.deepEqual(await fs.readdir(options.home), ['Jetstream.app']);
  assert.equal((await fs.stat(options.target)).ino, options.original.ino);
});

test('a replacement during lookup is not reported as current', async t => {
  const options = await fixture(t);
  await assert.rejects(install({...options, async lookup() {
    await fs.rename(options.target, options.target + '.old');
    await fs.mkdir(options.target);
    return {hash:options.running};
  }}), /installed app changed/);
});

test('declining an available commit never stages or builds it', async t => {
  const options = await fixture(t);
  const latest = {hash:'b'.repeat(40), date:'2026-12-26T23:00:00Z'};
  const unexpected = () => assert.fail('Unexpected update work');
  const result = await install({...options, lookup:async () => latest, approve:head => {
    assert.deepEqual(head, latest);
    return false;
  }, ready:unexpected, prepare:unexpected});
  assert.equal(result.phase, 'idle');
  assert.deepEqual(await fs.readdir(options.home), ['Jetstream.app']);
});

test('update keeps the old bundle and restarts only after replacement', async t => {
  const options = await fixture(t);
  let restarted = false;
  await install({...options, async restart(target, backup) {
    assert.notEqual((await fs.stat(target)).ino, options.original.ino);
    assert.equal((await fs.stat(backup)).ino, options.original.ino);
    restarted = true;
  }});
  assert.ok(restarted);
});

test('failed build, new draft or failed launch helper leaves the running bundle in place', async t => {
  const options = await fixture(t);
  const fail = () => { throw Error('blocked'); };
  for (const override of [{prepare:fail}, {ready:freeze => freeze && fail()}, {restart:fail}]) {
    await assert.rejects(install({...options, ...override}), /blocked/);
    assert.equal((await fs.stat(options.target)).ino, options.original.ino);
    assert.deepEqual(await fs.readdir(options.home), ['Jetstream.app']);
  }
});

test('update refuses to overwrite an app replaced during the build', async t => {
  const options = await fixture(t);
  await assert.rejects(install({...options, async prepare(stage) {
    await fs.rename(options.target, options.target + '.old');
    await fs.mkdir(options.target);
    return options.prepare(stage);
  }}), /installed app changed/);
  assert.deepEqual(await fs.readdir(options.home), ['Jetstream.app', 'Jetstream.app.old']);
});

test('an app replaced while waiting for Restart is not overwritten', async t => {
  const options = await fixture(t);
  await assert.rejects(install({...options, async ready(freeze) {
    if (!freeze) return;
    await fs.rename(options.target, options.target + '.old');
    await fs.mkdir(options.target);
  }}), /installed app changed/);
  assert.deepEqual(await fs.readdir(options.home), ['Jetstream.app', 'Jetstream.app.old']);
});

for (const scenario of ['success', 'launch failure', 'rollback failure', 'busy bundle', 'changed backup']) {
  test(`detached Mac handoff: ${scenario}`, {skip:process.platform !== 'darwin'}, async t => {
    const options = await fixture(t);
    const {home, target, original} = options;
    const id = stat => `${stat.dev}:${stat.ino}`;
    let previous, swap, candidate;
    await install({...options, restart(_, backup, helper, built) {
      previous = backup;
      swap = helper;
      candidate = built;
    }});
    await fs.writeFile(path.join(previous,'old'), 'original');
    if (scenario === 'rollback failure') await fs.unlink(swap);
    if (scenario === 'changed backup') {
      await fs.rename(previous, previous + '.old');
      await fs.mkdir(previous);
    }
    const reject = scenario.includes('failure');
    const script = `
      open() { echo "$2" >> "$HOME/launches"; ${reject ? 'return 1' : 'return 0'}; }
      osascript() { :; }
      ${scenario === 'busy bundle' ? 'lsof() { echo 42; }; sleep() { :; }' : ''}
      ${handoff}`;
    const run = exec('/bin/bash', ['-c', script, 'relaunch', '999999', target, previous, swap, id(candidate), id(original)],
      {env:{HOME:home, PATH:'/usr/bin:/bin:/usr/sbin:/sbin'}, timeout:10000});
    if (['success','launch failure'].includes(scenario)) {
      await run;
      assert.deepEqual(await fs.readdir(home), ['Jetstream.app','launches']);
      assert.equal(await fs.readFile(path.join(home,'launches'),'utf8'), (target + '\n').repeat(reject ? 2 : 1));
    } else {
      await assert.rejects(run, {code:1});
      assert.ok((await fs.stat(previous)).isDirectory());
      const saved = scenario === 'changed backup' ? previous + '.old' : previous;
      assert.equal((await fs.stat(saved)).ino, original.ino);
    }
    assert.equal((await fs.stat(target)).ino, scenario === 'launch failure' ? original.ino : candidate.ino);
  });
}
