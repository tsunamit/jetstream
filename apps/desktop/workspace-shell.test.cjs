const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function shell() {
  const nodes = Object.fromEntries(['navigator','conversation','composer','draft','reply-buffer-mode','reply-buffer-state','notice','workspace-message','statusline','workspace-actions','chat-actions','toggle-sidebar'].map(id => [id, {
    id, dataset:{}, textContent:'', value:'', events:{}, classes:new Set(),
    addEventListener(name, fn) { this.events[name] = fn; },
    classList:{toggle() {}}
  }]));
  for (const node of Object.values(nodes)) node.classList.toggle = (name, on) => on ? node.classes.add(name) : node.classes.delete(name);
  const document = {activeElement:null, body:{dataset:{}}, events:{}, getElementById:id => nodes[id],
    querySelectorAll:() => [], addEventListener(name, fn) { this.events[name] = fn; }};
  nodes['chat-actions'].querySelector = () => ({setAttribute() {}, textContent:''});
  const window = {addEventListener() {}};
  vm.runInNewContext(fs.readFileSync(require.resolve('./workspace-shell.js'), 'utf8'), {
    document, window, composer:{mode:() => 'insert'}, queueMicrotask,
    MutationObserver:class { observe() {} }
  });
  const focus = (region, dialog) => {
    document.activeElement = {closest:selector => selector === 'dialog[open]' ? dialog : region};
    document.events.focusin();
  };
  return {nodes, document, api:window.WorkspaceShell, focus};
}

test('shell projects actual focus and never moves focus or editor mode', () => {
  const {nodes, document, api, focus} = shell();
  focus(nodes.composer);
  assert.equal(document.body.dataset.workspaceWindow, 'composer');
  assert.ok(nodes.composer.classes.has('workspace-active'));
  assert.equal(nodes['reply-buffer-mode'].textContent, 'INSERT');
  const receiver = document.activeElement;
  assert.equal(api.setWindow('tree'), false);
  assert.equal(document.activeElement, receiver);
  assert.equal(api.setWindow('reply'), true);
  focus(nodes.navigator);
  assert.ok(!nodes.composer.classes.has('workspace-active'));
  assert.ok(nodes.navigator.classes.has('workspace-active'));
  focus(null, {id:'picker'});
  assert.equal(document.body.dataset.workspaceWindow, 'picker');
  assert.ok(!nodes.navigator.classes.has('workspace-active'));
});

test('shell reports draft state and writes plain text announcements', () => {
  const {nodes, api, focus} = shell();
  nodes.draft.value = 'Unsent local draft';
  focus(nodes.composer);
  assert.equal(nodes['reply-buffer-state'].textContent, '[+] unsent');
  api.announce('<b>Failure</b>', 'error');
  assert.equal(nodes.notice.textContent, '<b>Failure</b>');
  assert.equal(nodes['workspace-message'].dataset.level, 'error');
  api.announce('Ready', 'unsupported');
  assert.equal(nodes['workspace-message'].dataset.level, 'info');
});

test('moving focus within an action menu does not close it before a click', () => {
  const {nodes} = shell();
  const menu = nodes['workspace-actions'], button = {};
  menu.contains = target => target === button;
  menu.open = true;
  menu.events.focusout({relatedTarget:button});
  assert.equal(menu.open, true);
  menu.events.focusout({relatedTarget:nodes.conversation});
  assert.equal(menu.open, false);
});

test('menu items return focus only when they were chosen from the open menu', () => {
  const {nodes} = shell();
  const menu = nodes['workspace-actions'], focused = [];
  nodes.navigator.focus = () => focused.push('navigator');
  const event = {target:{closest:() => ({})}};
  menu.open = false;
  menu.events.click(event);
  assert.deepEqual(focused, []);
  menu.open = true;
  menu.events.click(event);
  assert.deepEqual(focused, ['navigator']);
  assert.equal(menu.open, false);
});
