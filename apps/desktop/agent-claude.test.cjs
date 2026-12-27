const test = require('node:test'), assert = require('node:assert/strict');
const agent = require('./agent-claude.cjs');

test('Claude names its own command and sign-in', () => {
  assert.equal(agent.id, 'claude');
  assert.equal(agent.login.split(' ')[0], agent.command);
});
