const test = require('node:test'), assert = require('node:assert/strict');
const agent = require('./agent-codex.cjs');

test('Codex names its own command and sign-in', () => {
  assert.equal(agent.id, 'codex');
  assert.equal(agent.login.split(' ')[0], agent.command);
});
