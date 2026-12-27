const test = require('node:test'), assert = require('node:assert/strict');
const agent = require('./agent-grok.cjs');

test('Grok names its own command and sign-in', () => {
  assert.equal(agent.id, 'grok');
  assert.equal(agent.login.split(' ')[0], agent.command);
});
