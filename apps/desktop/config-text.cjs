const {createScanner, findNodeAtLocation, modify, applyEdits, parseTree, printParseErrorCode, SyntaxKind, visit} = require('jsonc-parser');
const Keymaps = require('./keymaps.js');
const Layout = require('./layout-state.js');
const Preferences = require('./preferences.js');
const Sounds = require('./sounds.js');

const sounds = {
  volume:{label:'Volume for all sound effects', min:0, max:100, fallback:100},
  ...Object.fromEntries(Object.entries(Sounds.actions).map(([id, {label, sound}]) => [id, {label, values:['none', ...Object.keys(Sounds.library)], fallback:sound}]))
};
const sections = {appearance:Preferences.appearance, notifications:Preferences.notifications, sounds};
const layoutNotes = {sidebarWidth:'Sidebar width in pixels, 95 to 640', replyHeight:'Smallest reply height in pixels, 72 to 1200', centeredReading:'Add side gutters on wide panes: true, false'};
const scopes = {
  navigation:'Normal mode in the tree, chat, subthreads and reply', windows:'Move between windows', global:'Anywhere in the main window, including while typing',
  navigator:'Thread tree', chat:'Chat', crew:'Subthreads', composer:'Reply, Insert mode', composerNormal:'Reply, Normal mode (Vim owns these keys until you map them)',
  createNormal:'New draft, Normal mode', createFields:'New draft, options row',
  picker:'Picker', pickerBrowse:'Picker, browsing results', pickerPreview:'Picker, preview',
  taskBoard:'Task board', attentionList:'Attention list', usage:'Usage', changelog:'Changelog', pullList:'Pull requests, list', pullDiff:'Pull requests, diff views',
  localWindow:'Find in this window', localMatch:'Find in this window, after a search'
};
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const format = (value, indent = '') => Array.isArray(value) && value.every(item => typeof item !== 'object') ? '[' + value.map(item => JSON.stringify(item)).join(', ') + ']' : JSON.stringify(value, null, 2).replaceAll('\n', '\n' + indent);
const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;

function fallbacks(mac) {
  const fields = (section, source) => Object.entries(source).map(([key, field]) => [section + '.' + key, field.fallback]);
  const keymaps = Keymaps.defaults(mac);
  return new Map([
    ['version', 1], ...fields('appearance', Preferences.appearance), ...fields('notifications', Preferences.notifications), ...fields('sounds', sounds), ['showToolActivity', true],
    ...Object.entries(Layout.defaults()).map(([key, value]) => ['layout.' + key, value]),
    ['keymaps.version', keymaps.version], ['keymaps.leader', keymaps.leader], ['keymaps.timeout', keymaps.timeout],
    ...Object.keys(Keymaps.actions).map(id => ['keymaps.mappings.' + id, Keymaps.fallback(id, mac)])
  ]);
}

function tree(text) {
  const errors = [], root = parseTree(text, errors, {allowTrailingComma:true});
  if (errors.length || !root) {
    const error = errors[0] ?? {offset:0};
    throw Error('line ' + lineAt(text, error.offset) + ': invalid JSON' + (errors.length ? ' (' + printParseErrorCode(error.error) + ')' : '') + '. Fix the syntax, then save or Reload config.');
  }
  (function check(node) {
    if (node.type === 'object') {
      const seen = new Map();
      for (const {children:[key]} of node.children) {
        if (key.value === '__proto__') throw Error('line ' + lineAt(text, key.offset) + ': private or unsafe fields are not allowed.');
        if (seen.has(key.value)) throw Error('line ' + lineAt(text, key.offset) + ': "' + key.value + '" is already set on line ' + seen.get(key.value) + '. Keep one.');
        seen.set(key.value, lineAt(text, key.offset));
      }
    }
    for (const child of node.children ?? []) check(child);
  })(root);
  return root;
}
function valueOf(node) {
  if (node.type === 'object') return Object.fromEntries(node.children.map(({children:[key, value]}) => [key.value, valueOf(value)]));
  return node.type === 'array' ? node.children.map(valueOf) : node.value;
}
const parse = text => valueOf(tree(text));
function hasComments(text) {
  let found = false;
  visit(text, {onComment:() => { found = true; }}, {allowTrailingComma:true});
  return found;
}

function render(document, mac) {
  const defaults = fallbacks(mac), lines = [], line = (indent, text = '') => lines.push(text && ' '.repeat(indent) + text);
  const setting = (indent, path, note = '') => {
    const keys = path.split('.'), value = keys.reduce((object, key) => object?.[key], document), fallback = defaults.get(path);
    const active = value !== undefined && !same(value, fallback);
    line(indent, (active ? '' : '// ') + JSON.stringify(keys.at(-1)) + ': ' + format(active ? value : fallback) + ',' + (note && '  // ' + note));
  };
  const fields = (section, source) => {
    line(2, JSON.stringify(section) + ': {');
    Object.entries(source).forEach(([key, field], index) => {
      if (index) line(0);
      line(4, '// ' + field.label + ': ' + Preferences.choices(field));
      setting(4, section + '.' + key);
    });
    line(2, '},');
  };
  line(0, '// Jetstream settings');
  line(0, '//');
  line(0, '// Lines that start with // are defaults. To change one, delete the // and edit the value.');
  line(0, '// In the Jetstream editor, gcc does that for a line. In Visual mode, gc does it for a block.');
  line(0, '// Save to apply. The Settings and Keymaps pages read and write this same file.');
  line(0, '{');
  line(2, '"version": 1,');
  line(0); line(2, '// ---- Appearance ----'); fields('appearance', Preferences.appearance);
  line(0); line(2, '// ---- Notifications ----'); fields('notifications', Preferences.notifications);
  line(0); line(2, '// ---- Sound effects ----'); fields('sounds', sounds);
  line(0); line(2, '// Show tool activity in the chat: true, false'); setting(2, 'showToolActivity');
  line(0); line(2, '// ---- Pane sizes ----'); line(2, '"layout": {');
  for (const [key, note] of Object.entries(layoutNotes)) { line(4, '// ' + note); setting(4, 'layout.' + key); }
  line(2, '},');
  line(0); line(2, '// ---- Keymaps ----');
  for (const note of ['Each action takes a list of key sequences, such as ["i", "<leader>i"]. An empty list [] turns it off.', 'Keys: <leader>, <C-x> Ctrl, <A-x> Alt, <S-Left> Shift, <M-x> Command (Mac), <D-x> Command or Ctrl,', '<Space> <Enter> <Esc> <Up> <Down> <Left> <Right> <Home> <End> <PageUp> <PageDown> <F1>', 'A sequence cannot repeat or start another one in the same place. Saving names the conflict.', 'Fixed keys: Esc cancels, Tab moves focus, and system shortcuts such as Ctrl+C stay as they are.']) line(2, '// ' + note);
  line(2, '"keymaps": {');
  line(4, '"version": ' + defaults.get('keymaps.version') + ',');
  line(4, '// The key that <leader> stands for'); setting(4, 'keymaps.leader');
  line(4, '// How long to wait for the next key, in milliseconds: 250 to 3000'); setting(4, 'keymaps.timeout');
  line(0); line(4, '"mappings": {');
  const groups = Map.groupBy(Object.entries(Keymaps.actions), ([, [, scope]]) => scope);
  let first = true;
  for (const scope of new Set([...Object.keys(scopes), ...groups.keys()])) {
    if (!groups.has(scope)) continue;
    if (!first) line(0);
    first = false;
    line(6, '// -- ' + (scopes[scope] ?? scope) + ' --');
    for (const [id, [label]] of groups.get(scope)) setting(6, 'keymaps.mappings.' + id, label);
  }
  line(4, '},'); line(2, '},');
  for (const [key, value] of Object.entries(document)) if (!['version', ...Object.keys(sections), 'showToolActivity', 'layout', 'keymaps'].includes(key)) { line(0); line(2, JSON.stringify(key) + ': ' + format(value, '  ') + ','); }
  line(0, '}');
  return lines.join('\n') + '\n';
}

class Editor {
  constructor(text, defaults) { this.text = text; this.defaults = defaults; this.commented = hasComments(text); }
  get root() { return this.cache?.text === this.text ? this.cache.root : (this.cache = {text:this.text, root:tree(this.text)}).root; }
  find(path) { return findNodeAtLocation(this.root, path); }
  splice(from, to, value) { this.text = this.text.slice(0, from) + value + this.text.slice(to); }
  comma(from, to) {
    const scanner = createScanner(this.text, true);
    scanner.setPosition(from);
    for (let token = scanner.scan(); token !== SyntaxKind.EOF && scanner.getTokenOffset() < to; token = scanner.scan()) if (token === SyntaxKind.CommaToken) return scanner.getTokenOffset();
    return -1;
  }
  separate(parent, before) {
    const last = parent.children.filter(child => child.offset < before).at(-1);
    if (last && this.comma(last.offset + last.length, before) < 0) this.splice(last.offset + last.length, last.offset + last.length, ',');
  }
  commentedLine(parent, key) {
    const scanner = createScanner(this.text, false), end = parent.offset + parent.length - 1;
    scanner.setPosition(parent.offset + 1);
    for (let token = scanner.scan(), depth = 0; token !== SyntaxKind.EOF && scanner.getTokenOffset() < end; token = scanner.scan()) {
      if ([SyntaxKind.OpenBraceToken, SyntaxKind.OpenBracketToken].includes(token)) depth++;
      else if ([SyntaxKind.CloseBraceToken, SyntaxKind.CloseBracketToken].includes(token)) depth--;
      else if (token === SyntaxKind.LineCommentTrivia && !depth) {
        const start = scanner.getTokenOffset(), body = /^.*/.exec(this.text.slice(start, start + scanner.getTokenLength()))[0];
        const match = /^\/\/\s*("(?:[^"\\]|\\.)*")\s*:/.exec(body);
        if (match && match[1] === JSON.stringify(key) && !this.text.slice(this.text.lastIndexOf('\n', start - 1) + 1, start).trim()) return {start, end:start + body.length, note:/,(\s*\/\/ .*)$/.exec(body.slice(match[0].length))?.[1] ?? ''};
      }
    }
    return null;
  }
  indent(offset) { return /^[ \t]*/.exec(this.text.slice(this.text.lastIndexOf('\n', offset - 1) + 1))[0]; }
  append(path, source, setting = true) {
    let parent = this.find(path);
    const last = parent.children.at(-1), end = () => parent.offset + parent.length - 1;
    const trailing = last ? this.comma(last.offset + last.length, end()) >= 0 : this.commented;
    this.separate(parent, end());
    parent = this.find(path);
    const close = end(), start = this.text.lastIndexOf('\n', close - 1) + 1, outer = this.indent(parent.offset);
    const indent = last && this.text.slice(this.text.lastIndexOf('\n', last.offset - 1) + 1, last.offset).trim() === '' ? this.indent(last.offset) : outer + '  ';
    const property = source(indent) + (setting && trailing ? ',' : '');
    if (start > parent.offset && !this.text.slice(start, close).trim()) this.splice(start, start, indent + property + '\n');
    else if (last && setting) this.splice(close, close, ' ' + property);
    else this.splice(close, close, '\n' + indent + property + '\n' + outer);
  }
  set(path, value) {
    const node = this.find(path), key = path.at(-1), name = path.join('.');
    if (node) {
      if (!same(valueOf(node), value)) this.splice(node.offset, node.offset + node.length, format(value, this.indent(node.offset)));
      return;
    }
    if (this.defaults.has(name) && same(this.defaults.get(name), value)) return;
    const parentPath = path.slice(0, -1);
    if (path.length > 1 && this.find(parentPath)?.type !== 'object') this.set(parentPath, {});
    const parent = this.find(parentPath), line = this.commentedLine(parent, key);
    if (!line) return this.append(parentPath, indent => JSON.stringify(key) + ': ' + format(value, indent));
    this.splice(line.start, line.end, JSON.stringify(key) + ': ' + format(value, this.indent(line.start)) + ',' + line.note);
    this.separate(parent, line.start);
  }
  remove(path) {
    const property = this.find(path).parent, key = path.at(-1), name = path.join('.');
    const start = this.text.lastIndexOf('\n', property.offset - 1) + 1, end = property.offset + property.length;
    const comma = this.comma(end, property.parent.offset + property.parent.length - 1), close = comma < 0 ? end : comma + 1;
    const next = this.text.indexOf('\n', close), rest = this.text.slice(close, next < 0 ? undefined : next);
    if (!this.commented || this.text.slice(start, property.offset).trim() || next < 0 || !/^\s*(\/\/.*)?$/.test(rest)) this.text = applyEdits(this.text, modify(this.text, path, undefined, {}));
    else if (this.defaults.has(name) && !this.commentedLine(property.parent, key)) this.splice(property.offset, close, '// ' + JSON.stringify(key) + ': ' + format(this.defaults.get(name)) + ',');
    else this.splice(start, next + 1, '');
  }
  assign(path, value) {
    if (!plain(value)) return this.set(path, value);
    const node = this.find(path);
    if (node?.type !== 'object') this.set(path, {});
    for (const key of Object.keys(valueOf(this.find(path)))) if (!Object.hasOwn(value, key)) this.remove([...path, key]);
    for (const [key, item] of Object.entries(value)) this.assign([...path, key], item);
  }
}
function update(text, section, value, mac) {
  const editor = new Editor(text, fallbacks(mac));
  editor.assign([section], value);
  return editor.text;
}
function complete(text, mac) {
  const editor = new Editor(text, fallbacks(mac));
  editor.commented = true;
  if (editor.root.type !== 'object') throw Error('Expected settings inside { }.');
  for (const [name, value] of editor.defaults) {
    const path = name.split('.'), parentPath = path.slice(0, -1);
    if (path.at(-1) === 'version' || editor.find(path)) continue;
    for (let depth = 1; depth < path.length; depth++) if (!editor.find(path.slice(0, depth))) editor.append(path.slice(0, depth - 1), () => JSON.stringify(path[depth - 1]) + ': {}');
    const parent = editor.find(parentPath) ?? editor.root;
    if (parent.type !== 'object' || editor.commentedLine(parent, path.at(-1))) continue;
    const label = path[1] === 'mappings' ? '  // ' + Keymaps.actions[path[2]][0] : '';
    editor.append(parentPath, () => '// ' + JSON.stringify(path.at(-1)) + ': ' + format(value) + ',' + label, false);
  }
  return editor.text;
}
module.exports = {sections, parse, hasComments, render, update, complete};
