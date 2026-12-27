const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Text = require('./config-text.cjs');
const Keymaps = require('./keymaps.js');
const Preferences = require('./preferences.js');
const {UserConfig, defaults, validate} = require('./user-config.cjs');

const guide = (mac = false, document = defaults(mac)) => Text.render(document, mac);
const line = (text, key) => text.split('\n').find(row => new RegExp('^\\s*(// )?"' + key + '":').test(row));
function store(t, contents, options = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-config-text-')), file = path.join(directory, 'config.json');
  if (contents !== undefined) fs.writeFileSync(file, contents);
  const config = new UserConfig({file, legacyDirectory:directory, mac:false, ...options});
  t.after(() => { config.close(); fs.rmSync(directory, {recursive:true, force:true}); });
  config.start();
  return {config, file, read:() => fs.readFileSync(file, 'utf8')};
}

test('the guide lists every setting and action, and means the defaults', () => {
  for (const mac of [true, false]) {
    const text = guide(mac);
    assert.deepEqual(validate(Text.parse(text), mac), defaults(mac));
    for (const id of [...Object.keys(Keymaps.actions), ...Object.values(Text.sections).flatMap(fields => Object.keys(fields)), 'showToolActivity', 'leader', 'timeout', 'sidebarWidth', 'replyHeight', 'centeredReading']) assert.ok(line(text, id), id + ' is listed');
  }
});
test('deleting // in front of every default still gives a valid file with the same keys', () => {
  for (const mac of [true, false]) {
    const text = guide(mac).replace(/^(\s*)\/\/ (?="\w+": )/gm, '$1'), config = validate(Text.parse(text), mac);
    const keys = value => Keymaps.compile(value, mac).map(binding => binding.id + ' ' + binding.notation).sort();
    assert.deepEqual(keys(config.keymaps), keys(Keymaps.defaults(mac)));
    assert.equal(Object.keys(config.appearance).length, Object.keys(Preferences.appearance).length);
  }
});
test('a page edit uncomments the line in place, and removing it puts the default back', () => {
  const text = guide(), base = Keymaps.defaults(false);
  const mapped = Text.update(text, 'keymaps', {...base, mappings:{reply:['e', '<leader>i']}}, false);
  assert.equal(line(mapped, 'reply'), '      "reply": ["e", "<leader>i"],  // Focus reply (Insert)');
  assert.equal(mapped.split('\n').length, text.split('\n').length);
  assert.equal(Text.update(mapped, 'keymaps', base, false), text);
  const themed = Text.update(text, 'appearance', {theme:'oled', lineHeight:120}, false);
  assert.deepEqual(Text.parse(themed).appearance, {theme:'oled', lineHeight:120});
  assert.equal(Text.update(themed, 'appearance', {}, false), text);
});
test('page edits keep hand-written comments, spacing and missing commas intact', () => {
  const text = '{\n  // mine\n  "version": 1,\n  "appearance": {\n    "theme": "oled" // at night\n    // "font": "system"\n  },\n  "notes": "keep" // last\n}\n';
  const fonts = Text.update(text, 'appearance', {theme:'oled', font:'iosevka-term'}, false);
  assert.match(fonts, /"theme": "oled", \/\/ at night\n    "font": "iosevka-term",\n/);
  const next = Text.update(fonts, 'sounds', {volume:40}, false);
  assert.deepEqual(Text.parse(next), {version:1, appearance:{theme:'oled', font:'iosevka-term'}, notes:'keep', sounds:{volume:40}});
  for (const comment of ['// mine', '// at night', '// last']) assert.ok(next.includes(comment));
  assert.deepEqual(Text.parse(Text.update('{"version":1} // end\n', 'appearance', {theme:'oled'}, false)).appearance, {theme:'oled'});
  assert.deepEqual(Text.parse(Text.update('{\n  // empty\n}\n', 'layout', {version:1, sidebarWidth:300}, false)), {layout:{sidebarWidth:300}});
});
test('a file without comments stays plain JSON through page edits', () => {
  const text = JSON.stringify({version:1, keymaps:{version:3, leader:' ', timeout:900, mappings:{reply:['e'], up:[]}}}, null, 2);
  const next = Text.update(Text.update(text, 'keymaps', {version:3, leader:' ', timeout:500, mappings:{up:[], down:['x']}}, false), 'appearance', {theme:'classic'}, false);
  assert.deepEqual(JSON.parse(next), {version:1, keymaps:{version:3, leader:' ', timeout:500, mappings:{up:[], down:['x']}}, appearance:{theme:'classic'}});
});
test('missing defaults come back as comments without changing any value', () => {
  const text = '{"version":1,"keymaps":{"mappings":{"reply":["e"]}}}', full = Text.complete(text, false);
  assert.deepEqual(validate(Text.parse(full), false), validate(Text.parse(text), false));
  for (const id of ['theme', 'volume', 'sidebarWidth', 'down', 'showToolActivity']) assert.match(line(full, id), /^\s*\/\/ "/);
  assert.equal(Text.complete(full, false), full);
  assert.equal(Text.complete(guide(), false), guide());
});
test('mistakes name the line or the setting and never change the file', t => {
  const {config, read} = store(t), good = read();
  for (const [text, message] of [
    [good.replace('// "theme": "orbit"', '"theme": "neon"'), /appearance: theme must be one of/],
    [good.replace('// "theme": "orbit"', '"thme": "orbit"'), /thme is not a setting/],
    [good.replace('// "lineHeight": 100', '"lineHeight": 20'), /lineHeight must be 80 to 140/],
    [good.replace('// "mark": "tap"', '"mark": "gong"'), /sounds: mark must be/],
    [good.replace('// "theme": "orbit",', '"theme": "oled",\n    "theme": "orbit",'), /line 13: "theme" is already set on line 12/],
    [good.replace('// "theme": "orbit",', '"theme" "oled",'), /line 12: invalid JSON/],
    [good.replace('// "up": ["k"', '"up": ["j"'), /conflicts with/],
    [good.replace('"version": 1,', '"version": 1, "__proto__": {},'), /unsafe/]
  ]) {
    assert.notEqual(text, good);
    assert.throws(() => config.saveText(text, config.revision), message);
    assert.equal(read(), good);
  }
});
test('the editor saves exact text, refuses stale text and can repair an invalid file', t => {
  const {config, file, read} = store(t), {text, revision} = config.text();
  const edited = text.replace('// "theme": "orbit"', '"theme": "oled"') + '\n// my note\n';
  assert.equal(config.saveText(edited, revision).config.appearance.theme, 'oled');
  assert.equal(read(), edited);
  assert.throws(() => config.saveText(text, revision), /changed on disk/);
  fs.writeFileSync(file, '{ broken');
  const broken = config.text();
  assert.equal(broken.text, '{ broken'); assert.match(broken.error, /line 1/); assert.equal(broken.config.appearance.theme, 'oled');
  assert.equal(config.saveText(edited, broken.revision).error, '');
});
test('device choices move into an older file once, with the guide and a backup', t => {
  const old = JSON.stringify({version:1, keymaps:{version:3, leader:',', timeout:900, mappings:{reply:['e'], down:['j', '<Down>', '<C-n>']}}, layout:{version:1, sidebarWidth:333}, showToolActivity:false, notes:{mine:true}});
  const {config, file, read} = store(t, old);
  assert.equal(config.snapshot().unmigrated, true); assert.equal(read(), old);
  const state = config.migratePreferences({appearance:{theme:'oled', font:'missing', lineHeight:900}, sounds:{volume:50, mark:'none', other:'tap'}, notifications:{crewBanners:false}});
  assert.equal(state.unmigrated, false);
  assert.deepEqual(state.config.appearance, {theme:'oled'}); assert.deepEqual(state.config.sounds, {volume:50, mark:'none'}); assert.deepEqual(state.config.notifications, {crewBanners:false});
  assert.deepEqual([state.config.keymaps.leader, state.config.keymaps.mappings, state.config.layout.sidebarWidth, state.config.showToolActivity, state.config.notes], [',', {reply:['e']}, 333, false, {mine:true}]);
  assert.match(line(read(), 'down'), /^\s*\/\/ /);
  assert.equal(fs.readFileSync(file + '.bak', 'utf8'), old);
  assert.deepEqual(config.migratePreferences({appearance:{theme:'classic'}}).config.appearance, {theme:'oled'});
});
test('a new file takes device choices without losing its guide', t => {
  const {config, read} = store(t);
  config.migratePreferences({appearance:{theme:'tokyo-night'}});
  assert.match(line(read(), 'theme'), /^ {4}"theme": "tokyo-night",$/);
  assert.ok(line(read(), 'font').includes('// "font"'));
});
test('the schema lists the same settings', () => {
  const {properties} = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.schema.json')));
  for (const [section, fields] of Object.entries(Text.sections)) {
    assert.deepEqual(Object.keys(properties[section].properties), Object.keys(fields));
    for (const [key, field] of Object.entries(fields)) {
      const {enum:values, minimum, maximum, type} = properties[section].properties[key];
      if (type === 'boolean') continue;
      assert.deepEqual([values, minimum, maximum], [field.values, field.min, field.max], section + '.' + key);
    }
  }
});
