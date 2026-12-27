const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {macStorage} = require('./mac-storage.cjs');
const {Connection} = require('./connection.cjs');

const secret = 'capy_' + 's'.repeat(43);
const never = {decryptString: () => assert.fail('Must not touch Electron safeStorage')};

function keychain() {
  const items = new Map(), calls = [];
  const state = {items, calls, failure:0};
  state.run = (file, args, {input}) => {
    assert.equal(file, '/usr/bin/security');
    calls.push({args, input});
    if (state.failure) return {status:state.failure, stdout:''};
    if (args[0] === '-i') {
      const [, account, service, value] = /^add-generic-password -a "([^"]+)" -s "([^"]+)" -w ([a-f0-9]{64})\n$/.exec(input);
      if (!items.has(account + service)) items.set(account + service, value);
      return {status:0, stdout:''};
    }
    const value = items.get(args[2] + args[4]);
    return value ? {status:0, stdout:value + '\n'} : {status:44, stdout:''};
  };
  return state;
}
async function profile(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'jetstream-storage-'));
  t.after(() => fs.rm(directory, {recursive:true, force:true}));
  return directory;
}

test('a new build reads the saved key without Electron safeStorage', async t => {
  const directory = await profile(t), mac = keychain();
  const open = () => new Connection({directory, storage:macStorage({account:'Stable', legacy:never, run:mac.run}), validate:async () => {}});
  const first = open();
  await first.start();
  await first.connect(secret);
  const next = open();
  await next.start();
  assert.equal(next.key, secret);
  assert.equal(next.status().source, 'saved');
  assert.equal((await fs.readFile(path.join(directory, 'credential.bin'))).includes(secret), false);
  const [stored] = mac.items.values();
  assert.ok(mac.calls.every(({args}) => !args.includes(stored)));
});

test('a key saved by an older build moves over after one read', async t => {
  const directory = await profile(t), mac = keychain(), file = path.join(directory, 'credential.bin');
  await fs.writeFile(file, 'v10 old');
  await fs.writeFile(path.join(directory, 'connection.json'), '{"mode":"live"}');
  let reads = 0;
  const legacy = {decryptString(bytes) { assert.equal(bytes.toString(), 'v10 old'); reads++; return secret; }};
  const open = () => new Connection({directory, storage:macStorage({account:'Stable', legacy, run:mac.run}), validate:async () => {}});

  mac.failure = 36;
  const blocked = open();
  await blocked.start();
  assert.equal(blocked.key, secret);
  assert.equal(await fs.readFile(file, 'utf8'), 'v10 old');

  mac.failure = 0;
  for (let launch = 0; launch < 3; launch++) {
    const connection = open();
    await connection.start();
    assert.equal(connection.key, secret);
  }
  assert.equal(reads, 2);
});

test('Keychain errors never replace the storage key, and damaged data is rejected', () => {
  const mac = keychain(), storage = macStorage({account:'Stable', legacy:never, run:mac.run});
  const bytes = storage.encryptString(secret);
  mac.failure = 36;
  const before = mac.calls.length;
  assert.throws(() => storage.encryptString(secret), /Could not read/);
  assert.throws(() => storage.decryptString(bytes), /Could not read/);
  assert.ok(mac.calls.slice(before).every(({args}) => args[0] === 'find-generic-password'));
  mac.failure = 0;
  assert.equal(storage.decryptString(bytes), secret);
  const damaged = Buffer.from(bytes);
  damaged[damaged.length - 1] ^= 1;
  assert.throws(() => storage.decryptString(damaged));
  assert.throws(() => macStorage({account:'Dev', legacy:never, run:mac.run}).decryptString(bytes), /missing/);
});
