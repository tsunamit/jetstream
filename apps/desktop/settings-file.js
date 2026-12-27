const settingsFile = {
  editor:new ComposerEngine.Controller($('settings-file-editor'), () => settingsFile.draw(), {
    inputId:'settings-file-input', label:() => 'Settings file', placeholder:() => '', lineNumbers:true, settings:true, limit:65536
  }),
  saved:'', revision:null, busy:false,
  text() { return this.editor.host.value; },
  dirty() { return this.text() !== this.saved; },
  say(text) { $('settings-file-status').textContent = text; },
  async open() {
    clearKeySequence();
    for (const id of ['app-settings', 'keymaps-settings']) if ($(id).open) $(id).close();
    if (this.busy || document.querySelector('dialog[open]')) return;
    this.busy = true;
    try {
      const state = await desk.configText();
      if (document.querySelector('dialog[open]')) return;
      this.saved = state.text; this.revision = state.revision;
      this.editor.remove('settings');
      this.editor.host.disabled = false;
      this.dialog.showModal();
      this.editor.switchTo('settings', state.text);
      this.editor.normal();
      this.editor.view.dispatch({selection:{anchor:0}});
      $('settings-file-path').textContent = state.path;
      this.say(state.error);
      if (state.error) this.jump(state.error);
      this.draw();
    } finally { this.busy = false; }
  },
  draw() {
    if (!this.dialog.open || !this.editor.view) return;
    const dirty = this.dirty();
    $('settings-file-mode').textContent = this.editor.mode().toUpperCase() + (dirty ? ' [+]' : '');
    $('settings-file-discard').hidden = !dirty;
  },
  jump(message) {
    const line = Number(/line (\d+):/.exec(message)?.[1]);
    if (!line) return;
    const doc = this.editor.view.state.doc;
    this.editor.view.dispatch({selection:{anchor:doc.line(Math.min(line, doc.lines)).from}, scrollIntoView:true});
  },
  async save({force = false, close = false} = {}) {
    if (this.busy) return;
    this.busy = true;
    const text = this.text();
    try {
      if (force) this.revision = (await desk.configText()).revision;
      const state = await desk.saveConfigText(text, this.revision);
      this.saved = text; this.revision = state.revision;
      applyUserConfig(state);
      this.say('Saved and applied.');
      if (close && !this.dirty()) this.dialog.close();
    } catch (error) {
      const stale = /changed (on disk|during save)/.test(error.message);
      this.say(stale ? 'Not saved. The file changed outside this editor. :w! overwrites it, :e! loads it.' : 'Not saved. ' + error.message);
      if (!stale) this.jump(error.message);
    } finally { this.busy = false; this.draw(); }
  },
  close(force = false) {
    if (force || !this.dirty()) { this.dialog.close(); return; }
    this.say('Unsaved changes. :w saves, :q! discards.');
    this.editor.host.focus();
  },
  async load(force = false) {
    const state = await desk.configText();
    if (!this.dialog.open) return;
    if (this.text() === state.text) { this.saved = state.text; this.revision = state.revision; }
    else if (force || !this.dirty()) {
      const {selection, scroll} = this.editor.snapshot(), anchor = Math.min(selection.ranges[selection.main].head, state.text.length);
      this.saved = state.text; this.revision = state.revision;
      this.editor.host.value = state.text;
      this.editor.view.dispatch({selection:{anchor}});
      this.editor.view.scrollDOM.scrollTop = scroll;
      this.say(state.error || 'Loaded the latest file.');
    } else this.say('The file changed outside this editor. :w! overwrites it, :e! loads it.');
    this.draw();
  },
  changed(state) { if (this.dialog.open && !this.busy && state.revision !== this.revision) this.load().catch(fail); },
  async complete() {
    try {
      const before = this.text(), text = await desk.completeConfig(before);
      if (text === before) { this.say('Every setting is already listed.'); return; }
      this.editor.edit(text);
      this.say('Added the missing defaults as comments. :w saves, u undoes.');
    } catch (error) { this.say(error.message); this.jump(error.message); }
    this.editor.host.focus();
  }
};
settingsFile.dialog = $('settings-file');
for (const name of ['editor-mode-change', 'select']) settingsFile.editor.host.addEventListener(name, () => settingsFile.draw());
settingsFile.editor.host.addEventListener('limit', () => settingsFile.say('The file can hold 64 KiB. Change canceled.'));
settingsFile.editor.host.addEventListener('editor-command', event => {
  event.preventDefault();
  const {name, bang} = event.detail;
  setTimeout(() => {
    if (name === 'write') settingsFile.save({force:bang});
    else if (name === 'quit') settingsFile.close(bang);
    else if (name === 'edit') {
      if (bang || !settingsFile.dirty()) settingsFile.load(true).catch(fail);
      else settingsFile.say('Unsaved changes. :e! discards them and loads the file.');
    } else settingsFile.save({force:bang, close:true});
  });
});
settingsFile.dialog.addEventListener('keydown', event => {
  if (event.key === 'Escape' && settingsFile.editor.host.contains(event.target)) event.preventDefault();
});
settingsFile.dialog.addEventListener('cancel', event => { event.preventDefault(); if (!settingsFile.editor.focused()) settingsFile.close(); });
settingsFile.dialog.addEventListener('close', () => { if (!settingsFile.dialog.open) settingsFile.editor.remove('settings'); });
$('settings-file-save').onclick = () => { settingsFile.save(); settingsFile.editor.host.focus(); };
$('settings-file-complete').onclick = () => settingsFile.complete();
$('settings-file-discard').onclick = () => settingsFile.close(true);
$('settings-file-close').onclick = () => settingsFile.close();
$('edit-config').onclick = () => settingsFile.open().catch(fail);
