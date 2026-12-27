const test = require('node:test'), assert = require('node:assert/strict');
const {environment, rpc} = require('./agent-process.cjs');

const server = `
const rl = require('readline').createInterface({input:process.stdin});
const send = value => process.stdout.write(JSON.stringify(value) + '\\n');
rl.on('line', line => {
  const message = JSON.parse(line);
  if (message.method === 'ask') { send({id:0, method:'approve', params:{command:'ls'}}); global.asked = message.id; }
  else if (message.id === 0) send({id:global.asked, result:{answer:message.result, header:'jsonrpc' in message}});
  else if (message.method === 'die') process.exit(3);
  else if (message.method === 'bad') send({id:message.id, error:{code:-32000, message:'Nope'}});
});`;

test('requests run both ways, including a server request with ID 0', async t => {
  const peer = rpc(process.execPath, ['-e', server], {jsonrpc:false, onRequest:async (method, params) => ({method, ...params})});
  t.after(() => peer.kill());
  assert.deepEqual(await peer.request('ask'), {answer:{method:'approve', command:'ls'}, header:false});
  await assert.rejects(peer.request('bad'), {message:'Nope', rpcCode:-32000});
});
test('a stopped process rejects its open requests', async () => {
  const peer = rpc(process.execPath, ['-e', server]);
  await assert.rejects(peer.request('die'), /stopped/);
  await assert.rejects(peer.request('ask'), /stopped/);
});
test('a missing command reports ENOENT', async () => {
  await assert.rejects(rpc('jetstream-no-such-command', []).request('ask'), {code:'ENOENT'});
});
test('agents never inherit API keys', () => {
  const names = ['CAPY_API_KEY','ANTHROPIC_API_KEY','OPENAI_API_KEY','CODEX_API_KEY','XAI_API_KEY'], saved = names.map(name => process.env[name]);
  for (const name of names) process.env[name] = 'secret';
  try { const env = environment(); assert.deepEqual(names.filter(name => name in env), []); }
  finally { names.forEach((name, index) => { if (saved[index] === undefined) delete process.env[name]; else process.env[name] = saved[index]; }); }
});
