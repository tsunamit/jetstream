const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {install} = require('./mac-update.cjs');

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'jetstream-test-'));
  t.after(() => fs.rm(home, {recursive:true, force:true}));
  const target = path.join(home, 'Jetstream.app');
  await fs.mkdir(target);
  const original = await fs.stat(target);
  return {home, target, original, progress() {}, ready() {}, restart() { assert.fail('Unexpected restart'); },
    async prepare(stage) {
      await fs.mkdir(path.join(stage, 'Jetstream.app'));
      const swap = path.join(stage, 'swap');
      await fs.writeFile(swap, '#!/bin/sh\nset -e\nmv "$1" "$1.tmp"\nmv "$2" "$1"\nmv "$1.tmp" "$2"\n', {mode:0o700});
      return swap;
    }
  };
}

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
