const pullView = {
  request:0, mode:'list', scope:null, home:null, items:[], notes:[], index:0, diffs:new Map(), opened:null, view:'panes', pane:'diff',
  query:'', search:null, help:false, count:'', message:'',
  views:{panes:'Two panes', scroll:'One scroll', split:'Side by side'},
  async open() {
    clearKeySequence();
    if (document.querySelector('dialog[open]')) return;
    const row = document.activeElement.closest('#threads button[data-id]'), id = row && row.dataset.kind !== 'project' ? row.dataset.id : thread?.id;
    if (!id) { say('Choose a thread or Captain first.'); return; }
    let item = this.conversation(id);
    if (!item) {
      this.known = await client.workspace();
      item = this.conversation(id);
      if (!item || document.querySelector('dialog[open]')) return;
    }
    this.home = this.scope = item; this.mode = 'list'; this.help = false; this.search = null; this.query = ''; this.count = '';
    this.dialog.showModal();
    await this.load();
  },
  conversation(id) {
    const data = workTree.state.data.threads.length ? workTree.state.data : this.known ?? workTree.state.data;
    return [...data.captains, ...data.threads].find(item => item.id === id) ?? null;
  },
  async load() {
    const request = ++this.request, scope = this.scope;
    this.items = []; this.notes = []; this.index = 0; this.diffs.clear(); this.failure = '';
    this.say('Loading…'); this.render(); this.focus();
    const support = capability('pullRequests');
    try {
      if (!support.supported) throw Error(support.reason);
      const {items, notes = []} = await client.pulls(scope.id);
      if (request !== this.request || !this.dialog.open) return;
      this.items = items; this.notes = notes; this.say('');
    } catch (error) {
      if (request !== this.request) return;
      this.failure = error.message; this.say('');
    }
    this.render();
  },
  async openDiff() {
    const item = this.items[this.index];
    if (!item) return;
    const request = ++this.request;
    if (!this.diffs.has(item.id)) {
      this.say('Loading diff…'); this.render();
      try {
        const {files} = await client.pullDiff(item.id);
        if (request !== this.request || !this.dialog.open) return;
        if (!files.length) { this.say(item.problem ?? 'This pull request changes no files.'); return this.render(); }
        const loaded = DiffModel.load(files);
        this.diffs.set(item.id, {item, files:loaded, folds:DiffModel.folds(loaded), places:new Map(), f:0, x:0, rows:[], cursor:0, anchor:null, newer:true, version:0});
      } catch (error) { if (request === this.request) { this.say(error.message); this.render(); } return; }
    }
    this.opened = this.diffs.get(item.id); this.mode = 'diff'; this.query = ''; this.pane = this.view === 'scroll' ? 'diff' : 'files';
    this.say(''); this.render();
    this.arrange(this.opened.place ?? {f:0, h:null, l:null}, 0);
    this.focus();
  },
  back() {
    this.opened.place = this.place(); this.opened.anchor = null;
    this.mode = 'list'; this.query = ''; this.say(''); this.render(); this.focus();
  },
  say(text) { this.message = text; $('pulls-message').textContent = text; },
  focus() {
    (this.mode === 'list' ? this.list : this.pane === 'files' && this.view !== 'scroll' ? this.fileList : this.board).focus({preventScroll:true});
  },
  place() { const diff = this.opened; return DiffModel.position(diff.rows[diff.cursor], diff.newer); },
  line(row, newer = this.opened.newer) {
    const lines = this.opened.files[row.f].hunks[row.h]?.lines;
    return row.type === 'pair' ? lines[newer ? row.right : row.left] ?? null : row.type === 'line' ? lines[row.l] : null;
  },
  lineHeight() { return parseFloat(getComputedStyle(this.board).lineHeight) || 21; },
  arrange(place, offset) {
    const diff = this.opened, height = this.lineHeight();
    const keep = offset ?? Math.max(0, diff.cursor * height - this.board.scrollTop);
    if (diff.f !== place.f) diff.x = 0;
    diff.f = place.f;
    diff.rows = DiffModel.rows(diff.files, this.view, diff.f, diff.folds);
    diff.cursor = DiffModel.locate(diff.rows, place); diff.anchor = null; diff.version++;
    if (this.view === 'split') {
      const row = diff.rows[diff.cursor];
      if (row.type === 'pair' && place.l !== null) diff.newer = row.right === place.l;
    }
    this.width = Math.max(0, ...diff.files.flatMap((file, f) => this.view === 'scroll' || f === diff.f ? file.hunks.flatMap(hunk => hunk.lines.map(line => Math.min(line.text.length, this.longest))) : []));
    this.canvas.style.height = diff.rows.length * height + 'px';
    this.board.scrollTop = diff.cursor * height - keep;
    this.reveal(); this.render();
  },
  longest:2000,
  reveal(where) {
    const diff = this.opened, height = this.lineHeight(), view = this.board.clientHeight, top = diff.cursor * height;
    const margin = Math.min(3, Math.floor(view / height / 4)) * height;
    if (where) this.board.scrollTop = where === 'top' ? top : where === 'bottom' ? top + height - view : top - (view - height) / 2;
    else if (top - margin < this.board.scrollTop) this.board.scrollTop = top - margin;
    else if (top + height + margin > this.board.scrollTop + view) this.board.scrollTop = top + height + margin - view;
  },
  move(index) {
    const diff = this.opened;
    diff.cursor = Math.max(0, Math.min(index, diff.rows.length - 1));
    if (this.view === 'scroll') diff.f = diff.rows[diff.cursor].f;
    this.reveal(); this.render();
  },
  scrolled() {
    const diff = this.opened;
    if (this.mode !== 'diff' || !diff?.rows.length || !this.board.clientHeight) return;
    const height = this.lineHeight(), first = Math.ceil(this.board.scrollTop / height - .01), last = Math.max(first, Math.floor((this.board.scrollTop + this.board.clientHeight) / height + .01) - 1);
    const cursor = Math.max(first, Math.min(diff.cursor, last, diff.rows.length - 1));
    if (cursor !== diff.cursor) { diff.cursor = Math.min(cursor, diff.rows.length - 1); if (this.view === 'scroll') diff.f = diff.rows[diff.cursor].f; }
    this.render();
  },
  goTo(place) {
    const {files, hunks} = this.opened.folds;
    if (this.view === 'scroll' && place.h !== null) files.delete(place.f);
    if (place.l !== null) hunks.delete(DiffModel.hunkKey(place.f, place.h));
    this.arrange(place);
  },
  file(f, focus) {
    const diff = this.opened, next = Math.max(0, Math.min(f, diff.files.length - 1));
    if (focus) this.pane = 'diff';
    if (this.view === 'scroll') this.arrange({f:next, h:null, l:null}, 0);
    else if (next !== diff.f) {
      diff.places.set(diff.f, this.place());
      this.arrange(diff.places.get(next) ?? {f:next, h:null, l:null}, diff.places.has(next) ? undefined : 0);
    }
    this.focus(); this.render();
  },
  change(direction) {
    const diff = this.opened;
    const here = this.place(), from = this.view !== 'scroll' && here.h === null ? {f:diff.f, h:-1, l:null} : here;
    const next = DiffModel.nextChange(diff.files, this.view, diff.folds, from, direction);
    this.pane = 'diff';
    if (!next) this.say(direction > 0 ? 'No more hunks.' : 'No earlier hunks.');
    else if (this.view === 'scroll' || next.f === diff.f) this.move(DiffModel.locate(diff.rows, next));
    else { diff.places.set(diff.f, here); this.arrange(next, 3 * this.lineHeight()); }
    this.focus(); this.render();
  },
  setView(name) {
    if (this.view === name) return;
    const place = this.mode === 'diff' ? this.place() : null, files = this.pane === 'files';
    this.view = name;
    if (!place) return;
    this.pane = files && name !== 'scroll' ? 'files' : 'diff';
    this.render();
    this.goTo(place); this.focus();
  },
  fold(action) {
    const diff = this.opened, row = diff.rows[diff.cursor], {files, hunks} = diff.folds, scroll = this.view === 'scroll';
    let place = this.place();
    const inView = (_hunk, h, f) => scroll || f === diff.f ? [DiffModel.hunkKey(f, h)] : [];
    const keys = () => diff.files.flatMap((file, f) => file.hunks.flatMap((hunk, h) => inView(hunk, h, f)));
    if (action === 'closeAll') {
      if (scroll) { diff.files.forEach((_file, f) => files.add(f)); place = {f:place.f, h:null, l:null}; }
      else { for (const key of keys()) hunks.add(key); place = {...place, l:null}; }
    } else if (action === 'openAll') {
      if (scroll) files.clear();
      for (const key of keys()) hunks.delete(key);
    } else {
      const key = row.h === null ? null : DiffModel.hunkKey(row.f, row.h), closed = key === null ? files.has(row.f) : hunks.has(key);
      const open = action === 'toggle' ? closed : action === 'open';
      if (key !== null && (open || !closed)) { open ? hunks.delete(key) : hunks.add(key); place = {...place, l:null}; if (open && !closed) return; }
      else if (scroll) { open ? files.delete(row.f) : files.add(row.f); place = {f:row.f, h:null, l:null}; }
      else return;
    }
    this.arrange(place);
  },
  act() {
    const diff = this.opened;
    if (this.pane === 'files') { this.pane = 'diff'; this.focus(); return this.render(); }
    const row = diff.rows[diff.cursor];
    if (row.type === 'file' || row.type === 'hunk') this.fold('toggle');
  },
  window(direction) {
    if (this.view === 'scroll') return;
    const diff = this.opened, narrow = matchMedia('(max-width:600px)').matches;
    const side = narrow && direction === 'up' ? 'left' : narrow && direction === 'down' ? 'right' : direction;
    if (side === 'left') { if (this.view === 'split' && this.pane === 'diff' && diff.newer) diff.newer = false; else this.pane = 'files'; }
    else if (side === 'right') {
      if (this.pane === 'files') { this.pane = 'diff'; if (this.view === 'split') diff.newer = false; }
      else if (this.view === 'split') diff.newer = true;
    } else return;
    this.focus(); this.render();
  },
  columns() {
    const text = this.canvas.querySelector('.pulls-text');
    return text ? Math.floor(text.clientWidth / (this.ruler.getBoundingClientRect().width / 20 || 8)) : 80;
  },
  pan(delta) {
    const diff = this.opened;
    diff.x = Math.max(0, Math.min(diff.x + delta, Math.max(0, this.width - Math.floor(this.columns() / 2))));
    this.render();
  },

  targets() {
    if (this.mode === 'list') return this.items.map((item, index) => ({index, text:this.label(item)}));
    if (this.pane === 'files') return this.opened.files.map((file, f) => ({f, text:file.path}));
    return DiffModel.searchable(this.opened.files, this.view, this.opened.f);
  },
  cursorTarget(targets) {
    if (this.mode === 'list') return this.index;
    if (this.pane === 'files') return this.opened.f;
    const here = this.place();
    return Math.max(0, targets.findLastIndex(target => DiffModel.compare(target, here) <= 0));
  },
  startFind() {
    const diff = this.opened;
    this.search = {query:this.query, mode:this.mode, index:this.index, pane:this.pane, place:this.mode === 'diff' ? this.place() : null, scroll:this.board.scrollTop, x:diff?.x,
      folds:this.mode === 'diff' ? {files:new Set(diff.folds.files), hunks:new Set(diff.folds.hunks)} : null};
    this.say(''); this.input.value = ''; this.render(); this.input.focus({preventScroll:true});
  },
  restoreFind() {
    const {search} = this;
    if (search.mode === 'list') { this.select(search.index); return; }
    Object.assign(this.opened, {x:search.x, folds:{files:new Set(search.folds.files), hunks:new Set(search.folds.hunks)}});
    this.arrange(search.place); this.board.scrollTop = search.scroll; this.scrolled();
  },
  typeFind() {
    this.restoreFind(); this.query = this.input.value;
    if (this.query) this.find(1, true); else this.say('');
    this.render();
  },
  endFind(keep) {
    if (!this.search) return;
    if (!keep) { this.restoreFind(); this.query = this.search.query; this.say(''); }
    else if (!this.input.value && this.search.query) { this.query = this.search.query; this.search = null; this.find(1); }
    this.search = null; this.input.blur(); this.focus(); this.render();
  },
  find(direction, here = false) {
    if (!this.query) { this.say('Press ' + primaryMappingLabel(this.mode === 'list' ? 'pullListFind' : 'diffFind') + ' to find text first.'); return; }
    const targets = this.targets(), hits = targets.flatMap((target, index) => LocalFind.matches(target.text, this.query, 1).length ? [index] : []);
    if (!hits.length) {
      this.say('No match for “' + this.query + '”' + (this.mode === 'diff' && this.pane === 'diff' && this.view !== 'scroll' ? ' in this file. ' + primaryMappingLabel('diffScroll') + ' searches every file.' : '.'));
      return;
    }
    const at = this.cursorTarget(targets);
    const ahead = direction > 0 ? hits.find(index => here ? index >= at : index > at) : hits.findLast(index => index < at), hit = ahead ?? (direction > 0 ? hits[0] : hits.at(-1));
    const target = targets[hit];
    this.say((hits.indexOf(hit) + 1) + ' of ' + hits.length + ' lines' + (ahead === undefined ? ' · wrapped' : ''));
    if (this.mode === 'list') return this.select(target.index);
    if (this.pane === 'files') return this.file(target.f);
    const diff = this.opened, place = {f:target.f, h:target.h, l:target.l}, match = LocalFind.matches(target.text, this.query, 1)[0];
    this.goTo(place);
    const columns = this.columns();
    if (place.l !== null && (match.end > diff.x + columns || match.start < diff.x)) diff.x = match.end <= columns ? 0 : Math.max(0, match.start - 10);
    this.render();
  },

  selected() {
    const {cursor, anchor} = this.opened;
    return anchor === null ? [cursor, cursor] : [Math.min(cursor, anchor), Math.max(cursor, anchor)];
  },
  yankable(target) { return this.dialog.open && [this.list, this.fileList, this.board].includes(target); },
  async yank(system) {
    let text, name;
    if (this.mode === 'list') { const item = this.items[this.index]; text = item && (item.number ? item.repo + '#' + item.number : item.branch); name = text; }
    else if (this.pane === 'files') { text = this.opened.files[this.opened.f].path; name = text; }
    else {
      const diff = this.opened, [from, to] = this.selected(), rows = diff.rows.slice(from, to + 1);
      const lines = rows.flatMap(row => row.type === 'file' ? [diff.files[row.f].path] : row.type === 'hunk' ? [diff.files[row.f].hunks[row.h].header] : row.type === 'note' ? [] : this.line(row)?.text ?? []);
      text = lines.join('\n'); name = lines.length + (lines.length === 1 ? ' line' : ' lines'); diff.anchor = null;
    }
    if (!text) { this.say('Nothing to yank here.'); return this.render(); }
    try {
      await storeYank(text, system, this.mode === 'diff' && this.pane === 'diff'); this.focus();
      this.say((system ? 'Copied ' : 'Yanked ') + name);
    } catch (error) { this.say(error.message); }
    this.render();
  },

  select(index) { this.index = Math.max(0, Math.min(index, this.items.length - 1)); this.render(); },
  label(item) { return (item.number ? '#' + item.number + ' ' : item.branch + ' ') + item.title + ' ' + [item.threadCode, item.threadTitle].filter(Boolean).join(' '); },
  node(tag, className, text) { const element = document.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; },
  counts(item) {
    const node = this.node('span', 'pulls-counts');
    if (!item.additions && !item.deletions) return node;
    node.append(this.node('span', 'pulls-added', '+' + item.additions), ' ', this.node('span', 'pulls-deleted', '−' + item.deletions));
    return node;
  },
  age(value) {
    const minutes = Math.max(0, Math.round((Date.now() - Date.parse(value)) / 60000));
    return minutes < 60 ? minutes + 'm ago' : minutes < 1440 ? Math.round(minutes / 60) + 'h ago' : Math.round(minutes / 1440) + 'd ago';
  },
  machine(item) {
    if (!item.machine) return null;
    const {state, seenAt} = item.machine, seen = this.age(seenAt), node = this.node('span', 'pulls-machine', state === 'live' ? 'live' : (state === 'asleep' ? 'machine asleep' : 'machine not reachable') + ' · last known diff, ' + seen);
    node.dataset.state = state; return node;
  },
  unpushed(item) {
    const {commits = 0, files = 0} = item.local ?? {}, parts = [commits && commits + (commits === 1 ? ' commit' : ' commits') + ' not pushed', files && files + (files === 1 ? ' file' : ' files') + ' not committed'].filter(Boolean);
    return parts.length ? this.node('span', 'pulls-local', parts.join(', ')) : null;
  },
  localNames:{unpushed:['not pushed', 'Has commits that are not pushed'], uncommitted:['not committed', 'Changed on the machine since the last commit'], untracked:['untracked', 'New on the machine and not added to git']},
  local(file) {
    if (!file.local) return [];
    const [name, title] = this.localNames[file.local], node = this.node('span', 'pulls-local', name); node.title = title; return [node];
  },
  render() {
    if (!this.dialog.open) return;
    const list = this.mode === 'list';
    this.dialog.dataset.view = list ? 'list' : this.view;
    this.list.hidden = !list; $('pulls-diff').hidden = list; $('pulls-views').hidden = list;
    if (list) this.renderList(); else { this.renderHead(); this.renderFiles(); this.renderBoard(); }
    this.paint(); this.renderFoot(); this.renderHelp();
  },
  renderList() {
    const {scope} = this;
    $('pulls-title').textContent = 'Pull requests · ' + [scope.code, titleOf(scope)].filter(Boolean).join(' ');
    $('pulls-status').textContent = this.failure || this.message.startsWith('Loading') ? '' : this.items.filter(item => item.number).length + ' open' + (this.items.some(item => !item.number) ? ' · ' + this.items.filter(item => !item.number).length + ' without a pull request' : '') + (scope.isCaptain ? ' · Captain and crew' : '');
    this.list.replaceChildren(...this.items.map((item, index) => {
      const row = this.node('div', 'pulls-row'); row.id = 'pulls-item-' + index; row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === this.index));
      const title = this.node('span', 'pulls-name', item.title), state = this.node('span', 'pulls-state', !item.number ? 'no PR' : item.draft ? 'draft' : 'open'); state.dataset.draft = item.draft || !item.number;
      const owner = this.node('span', 'pulls-owner', [item.threadCode, item.threadTitle].filter(Boolean).join(' · ')); owner.title = owner.textContent;
      const facts = this.node('span', 'pulls-facts'), sub = this.node('div', 'pulls-sub'); sub.append(owner, facts); facts.append(...[this.unpushed(item), this.machine(item)].filter(Boolean));
      row.append(this.node('span', 'pulls-number', item.number ? '#' + item.number : '–'), title, state, this.counts(item), this.node('span', 'pulls-size', item.fileCount + (item.fileCount === 1 ? ' file' : ' files')), this.node('span', 'pulls-age', this.age(item.updatedAt)), sub);
      row.onclick = () => { this.index = index; this.openDiff(); };
      return row;
    }));
    if (!this.failure) for (const note of this.notes) this.list.append(this.node('p', 'pulls-remark', note));
    if (!this.items.length && !this.message && (this.failure || !this.notes.length)) {
      const hint = scope.parentId && !this.failure ? ' Press ' + primaryMappingLabel('pullListCaptain') + ' to see its Captain’s pull requests.' : '';
      this.list.append(this.node('p', 'pulls-empty', this.failure || (scope.isCaptain ? 'No open pull requests for this Captain or its crew.' : 'No open pull requests for this thread.') + hint));
    }
    const row = this.list.children[this.index];
    if (row?.id) { this.list.setAttribute('aria-activedescendant', row.id); row.scrollIntoView({block:'nearest'}); } else this.list.removeAttribute('aria-activedescendant');
  },
  renderHead() {
    const {item, files} = this.opened;
    $('pulls-title').textContent = (item.number ? '#' + item.number + ' ' : '') + item.title;
    const status = $('pulls-status'); status.replaceChildren(item.branch + ' → ' + item.base + ' · ' + files.length + (files.length === 1 ? ' file ' : ' files '), this.counts(item), ...[this.machine(item), this.unpushed(item)].filter(Boolean).flatMap(node => [' · ', node]));
    $('pulls-views').replaceChildren(...Object.entries(this.views).map(([name, label]) => {
      const button = this.node('button', '', label); button.type = 'button'; button.tabIndex = -1; button.setAttribute('aria-pressed', String(name === this.view));
      button.title = label + keyHint({panes:'diffPanes', scroll:'diffScroll', split:'diffSplit'}[name]);
      button.onclick = () => { this.setView(name); this.focus(); };
      return button;
    }));
  },
  letter:{added:'A', deleted:'D', renamed:'R', modified:'M'},
  fileName(file) {
    const at = file.path.lastIndexOf('/') + 1, name = this.node('span', 'pulls-path');
    name.append(this.node('span', 'pulls-base', file.path.slice(at)), this.node('span', 'pulls-folder', file.path.slice(0, at).replace(/\/$/, '')));
    name.title = file.oldPath ? file.oldPath + ' → ' + file.path : file.path;
    return name;
  },
  status(file) { const node = this.node('span', 'pulls-letter', this.letter[file.status] ?? 'M'); node.dataset.status = file.status; node.title = file.status; return node; },
  renderFiles() {
    const diff = this.opened;
    $('pulls-files-pane').hidden = this.view === 'scroll';
    $('pulls-files-pane').classList.toggle('pulls-active', this.pane === 'files'); $('pulls-board-pane').classList.toggle('pulls-active', this.pane !== 'files');
    if (this.view === 'scroll') return;
    $('pulls-files-bar').textContent = 'Files ' + (diff.f + 1) + '/' + diff.files.length;
    if (this.filesFor !== diff) {
      this.filesFor = diff;
      this.fileList.replaceChildren(...diff.files.map((file, f) => {
        const row = this.node('div', 'pulls-file'); row.id = 'pulls-file-' + f; row.setAttribute('role', 'option');
        row.append(this.status(file), this.fileName(file), file.binary ? this.node('span', 'pulls-counts', 'bin') : this.counts(file), ...this.local(file));
        row.onclick = () => { this.pane = 'files'; this.file(f); };
        return row;
      }));
    }
    for (const [f, row] of [...this.fileList.children].entries()) row.setAttribute('aria-selected', String(f === diff.f));
    this.fileList.setAttribute('aria-activedescendant', 'pulls-file-' + diff.f);
    this.fileList.children[diff.f]?.scrollIntoView({block:'nearest'});
  },
  renderBoard() {
    const diff = this.opened, {rows} = diff, file = diff.files[diff.f], bar = $('pulls-board-bar');
    if (this.view === 'split') {
      const before = this.node('span', '', file.status === 'added' ? 'old · no file' : 'old · ' + (file.oldPath ?? file.path)), after = this.node('span', '', file.status === 'deleted' ? 'new · deleted' : 'new · ' + file.path);
      before.toggleAttribute('data-active', this.pane === 'diff' && !diff.newer); after.toggleAttribute('data-active', this.pane === 'diff' && diff.newer);
      after.append(...this.local(file).flatMap(node => [' · ', node]));
      bar.replaceChildren(before, after);
    } else {
      const name = this.node('span', '', (file.oldPath ? file.oldPath + ' → ' : '') + file.path); name.toggleAttribute('data-active', this.pane === 'diff');
      bar.replaceChildren(this.status(file), name, this.counts(file), ...this.local(file));
    }
    if (!rows.length) return;
    const height = this.lineHeight(), first = Math.max(0, Math.floor(this.board.scrollTop / height) - 8), last = Math.min(rows.length, first + Math.ceil((this.board.clientHeight || innerHeight) / height) + 17);
    const key = [diff.item.id, diff.version, this.view, first, last, height].join(':');
    this.canvas.style.height = rows.length * height + 'px';
    if (this.painted !== key) {
      this.painted = key; this.first = first;
      this.lines.style.transform = 'translateY(' + first * height + 'px)';
      this.lines.replaceChildren(...rows.slice(first, last).map((row, offset) => this.row(row, first + offset)));
    }
    this.board.style.setProperty('--pull-x', diff.x);
    const [from, to] = this.selected();
    for (const [offset, node] of [...this.lines.children].entries()) {
      const index = first + offset;
      node.setAttribute('aria-selected', String(index === diff.cursor)); node.classList.toggle('pulls-marked', diff.anchor !== null && index >= from && index <= to);
    }
    this.board.dataset.side = diff.newer ? 'new' : 'old';
    this.board.setAttribute('aria-activedescendant', 'pulls-line-' + diff.cursor);
  },
  row(row, index) {
    const diff = this.opened, file = diff.files[row.f], node = this.node('div', 'pulls-line pulls-' + row.type);
    node.id = 'pulls-line-' + index; node.dataset.index = index; node.setAttribute('role', 'option');
    if (row.type === 'file') {
      const closed = diff.folds.files.has(row.f), size = DiffModel.size(file);
      node.append(this.node('span', 'pulls-arrow', closed ? '▸' : '▾'), this.status(file), this.node('span', 'pulls-full', (file.oldPath ? file.oldPath + ' → ' : '') + file.path), file.binary ? this.node('span', 'pulls-counts', 'binary') : this.counts(file), ...this.local(file));
      if (closed && size) node.append(this.node('span', 'pulls-folded', size.toLocaleString() + (size === 1 ? ' line' : ' lines') + ' folded' + (size > DiffModel.largeFile ? ' · large file' : '')));
    } else if (row.type === 'hunk') {
      const hunk = file.hunks[row.h], closed = diff.folds.hunks.has(DiffModel.hunkKey(row.f, row.h)), range = hunk.header.slice(0, hunk.header.indexOf('@@', 2) + 2);
      node.append(this.node('span', 'pulls-arrow', closed ? '▸' : '▾'), this.node('span', 'pulls-range', range), this.node('span', 'pulls-section', hunk.section.slice(0, 300)));
      if (closed) node.append(this.node('span', 'pulls-folded', hunk.lines.length + (hunk.lines.length === 1 ? ' line' : ' lines') + ' folded'));
    } else if (row.type === 'note') node.append(this.node('span', '', row.text));
    else if (row.type === 'line') {
      const line = this.line(row); node.dataset.type = this.kind(line);
      node.append(this.node('span', 'pulls-gutter', line.old ?? ''), this.node('span', 'pulls-gutter', line.new ?? ''), this.node('span', 'pulls-sign', line.type), this.code(row, row.l));
    } else for (const newer of [false, true]) {
      const line = this.line(row, newer), cell = this.node('div', 'pulls-cell'); cell.dataset.side = newer ? 'new' : 'old'; cell.dataset.type = line ? this.kind(line) : 'none';
      cell.append(this.node('span', 'pulls-gutter', line?.[newer ? 'new' : 'old'] ?? ''), this.node('span', 'pulls-sign', line?.type ?? ''), line ? this.code(row, newer ? row.right : row.left) : this.node('span', 'pulls-text'));
      node.append(cell);
    }
    return node;
  },
  kind:line => line.type === '+' ? 'add' : line.type === '-' ? 'delete' : 'same',
  code(row, l) {
    const file = this.opened.files[row.f], {lines} = file.hunks[row.h], line = lines[l], cell = this.node('span', 'pulls-text'), text = this.node('span');
    this.color(file, lines, l);
    if (line.html) text.innerHTML = line.html; else text.textContent = line.text.length > this.longest ? line.text.slice(0, this.longest) + '…' : line.text;
    text.diffLine = line; cell.append(text);
    if (line.noEnd) cell.append(this.node('span', 'pulls-no-end', ' no newline at end'));
    return cell;
  },
  color(file, lines, l) {
    if (lines[l].html !== undefined) return;
    const start = Math.floor(l / 200) * 200, chunk = lines.slice(start, start + 200), language = /\.([a-z0-9]+)$/i.exec(file.path)?.[1].toLowerCase() ?? '';
    for (const line of chunk) line.html = null;
    if (chunk.some(line => line.text.length > this.longest)) return;
    for (const skip of ['+', '-']) {
      const shown = chunk.filter(line => line.type !== skip), html = shown.length ? richText.highlightLines(shown.map(line => line.text), language) : null;
      if (html) shown.forEach((line, index) => { line.html = html[index]; });
    }
  },
  range(node, start, end) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), range = new Range();
    let offset = 0, begun = false;
    for (let text; (text = walker.nextNode());) {
      const next = offset + text.length;
      if (!begun && start < next) { range.setStart(text, start - offset); begun = true; }
      if (begun && end <= next) { range.setEnd(text, end - offset); return range; }
      offset = next;
    }
    return null;
  },
  paint() {
    const ranges = {'pulls-add':[], 'pulls-delete':[], 'local-find-all':[], 'local-find-current':[]};
    if (this.mode === 'diff') for (const node of this.lines.querySelectorAll('.pulls-text > span:first-child')) {
      const line = node.diffLine;
      if (line?.change && line.change[0] < line.change[1]) ranges[line.type === '+' ? 'pulls-add' : 'pulls-delete'].push(this.range(node, ...line.change));
    }
    if (this.query) {
      const hosts = this.mode === 'list' ? this.list.querySelectorAll('.pulls-row :is(.pulls-number,.pulls-name,.pulls-owner)') : this.pane === 'files' ? this.fileList.querySelectorAll('.pulls-path > span') : this.lines.querySelectorAll('.pulls-text > span:first-child, .pulls-full, .pulls-range, .pulls-section');
      for (const node of hosts) for (const match of LocalFind.matches(node.textContent, this.query, 50)) ranges[node.closest('[aria-selected=true]') ? 'local-find-current' : 'local-find-all'].push(this.range(node, match.start, match.end));
    }
    for (const [name, list] of Object.entries(ranges)) CSS.highlights.set(name, new Highlight(...list.filter(Boolean)));
  },
  renderFoot() {
    const diff = this.opened, list = this.mode === 'list', prefix = this.count + viewSequence.keys.map(displayKey).join('');
    const searching = Boolean(this.search);
    $('pulls-search').hidden = !searching;
    $('pulls-mode').textContent = searching ? 'FIND' : !list && diff.anchor !== null ? 'V-LINE' : 'NORMAL';
    $('pulls-keys').textContent = prefix || (this.message ? '' : this.hint());
    if (list) { $('pulls-position').textContent = this.items.length ? this.index + 1 + '/' + this.items.length : ''; return; }
    const row = diff.rows[diff.cursor], hunks = diff.files[diff.f].hunks.length;
    $('pulls-position').textContent = (row?.h != null ? 'hunk ' + (row.h + 1) + '/' + hunks + ' · ' : '') + 'file ' + (diff.f + 1) + '/' + diff.files.length + ' · ' + (diff.cursor + 1) + ':' + diff.rows.length;
  },
  hint() {
    if (this.mode === 'list') return viewHint([[['pullListDown','pullListUp'],'move'], [['pullListOpen'],'open'], ...(this.home?.parentId ? [[['pullListCaptain'], this.scope === this.home ? 'Captain' : 'this thread']] : []), [['pullListHelp'],'keys'], [['pullListClose'],'close']]);
    return viewHint([[['diffNextView'],'next view'], [['diffNextChange','diffPreviousChange'],'hunk'], [['diffNextFile','diffPreviousFile'],'file'], [['diffFold'],'fold'], [['diffHelp'],'keys'], [['diffClose'],'back']]);
  },
  hints() { this.render(); },
  renderHelp() {
    const panel = $('pulls-help'); panel.hidden = !this.help;
    if (!this.help) return;
    const scope = this.mode === 'list' ? 'pullList' : 'pullDiff', ids = Object.keys(Keymaps.actions).filter(id => Keymaps.actions[id][1] === scope);
    const entries = [...ids.map(id => [mappingLabel(id), Keymaps.actions[id][0].replace(/^[^:]*: /, '')]), ...(scope === 'pullDiff' ? [[mappingLabel('windowLeft'), 'pane to the left'], [mappingLabel('windowRight'), 'pane to the right'], ['5j, 3]c …', 'a number repeats a move']] : []),
      [mappingLabel('chatYank'), 'yank'], [mappingLabel('yankSystem'), 'yank to the system clipboard']];
    panel.replaceChildren(...entries.filter(([keys]) => keys).map(([keys, label]) => { const row = this.node('div'); row.append(this.node('kbd', '', keys), this.node('span', '', label)); return row; }));
  },

  escape() {
    if (this.search) this.endFind(false);
    else if (this.help) this.help = false;
    else if (this.mode === 'list') { if (!this.query) return false; this.query = ''; this.say(''); }
    else { this.opened.anchor = null; this.query = ''; this.say(''); }
    viewSequence.keys = []; this.count = ''; this.render();
    return true;
  },
  key(event) {
    if (!this.yankable(event.target)) return;
    const token = Keymaps.eventKey(event);
    if (/^[0-9]$/.test(token) && !viewSequence.keys.length && (this.count || token !== '0')) { this.count = (this.count + token).slice(0, 4); event.preventDefault(); return this.renderFoot(); }
    const list = this.mode === 'list', action = viewKey(event, list ? ['pullList'] : ['pullDiff', 'windows']);
    if (!action) { if (!['Control','Shift','Alt','Meta'].includes(event.key)) { this.count = ''; this.renderFoot(); } return; }
    event.preventDefault();
    if (action === 'pending') { setTimeout(() => { if (this.dialog.open) this.renderFoot(); }, keyConfig.timeout + 20); return this.renderFoot(); }
    const count = Number(this.count) || 1; this.count = '';
    const act = (list ? this.listActions : this.diffActions)[action];
    if (act && !(event.repeat && /Open|Close|Fold|View|Help|Lines|Find|Captain|Refresh/.test(action))) { this.say(''); act.call(this, count); }
    if (this.dialog.open) this.renderFoot();
  },
  page(part) { const host = this.mode === 'list' ? this.list : this.pane === 'files' ? this.fileList : this.board; return Math.max(1, Math.floor(host.clientHeight / this.lineHeight() * part)); },
  step(delta) { if (this.pane === 'files') this.file(this.opened.f + delta); else this.move(this.opened.cursor + delta); },
  scroll(part) {
    if (this.pane === 'files') return this.step(Math.sign(part) * this.page(Math.abs(part)));
    const diff = this.opened, lines = Math.sign(part) * this.page(Math.abs(part));
    this.board.scrollTop += lines * this.lineHeight(); this.move(diff.cursor + lines);
  },
  listActions:{
    pullListDown(count) { this.select(this.index + count); }, pullListUp(count) { this.select(this.index - count); },
    pullListFirst() { this.select(0); }, pullListLast() { this.select(Infinity); },
    pullListHalfDown() { this.select(this.index + this.page(.25)); }, pullListHalfUp() { this.select(this.index - this.page(.25)); },
    pullListOpen() { return this.openDiff(); }, pullListRefresh() { return this.load(); },
    pullListCaptain() {
      const captain = this.scope === this.home ? this.conversation(this.home.parentId) : null;
      if (this.scope === this.home && !captain) { this.say(this.home.isCaptain ? 'This is already the Captain’s list.' : 'This thread has no Captain.'); return; }
      this.scope = captain ?? this.home; return this.load();
    },
    pullListFind() { this.startFind(); }, pullListNextMatch() { this.find(1); }, pullListPreviousMatch() { this.find(-1); },
    pullListHelp() { this.help = !this.help; this.render(); }, pullListClose() { if (this.help) { this.help = false; this.render(); } else this.dialog.close(); }
  },
  diffActions:{
    diffDown(count) { this.step(count); }, diffUp(count) { this.step(-count); },
    diffFirst() { this.step(-Infinity); }, diffLast() { this.step(Infinity); },
    diffHalfDown() { this.scroll(.5); }, diffHalfUp() { this.scroll(-.5); }, diffPageDown() { this.scroll(1); }, diffPageUp() { this.scroll(-1); },
    diffNextChange(count) { while (count-- > 0) this.change(1); }, diffPreviousChange(count) { while (count-- > 0) this.change(-1); },
    diffNextFile(count) { this.file(this.opened.f + count); },
    diffPreviousFile(count) { this.file(this.opened.f - count); },
    diffOpen() { this.act(); }, diffFold() { this.fold('toggle'); }, diffFoldOpen() { this.fold('open'); }, diffFoldClose() { this.fold('close'); },
    diffFoldOpenAll() { this.fold('openAll'); }, diffFoldCloseAll() { this.fold('closeAll'); },
    diffNextView() { const names = Object.keys(this.views); this.setView(names[(names.indexOf(this.view) + 1) % names.length]); },
    diffPanes() { this.setView('panes'); }, diffScroll() { this.setView('scroll'); }, diffSplit() { this.setView('split'); },
    diffFind() { this.startFind(); }, diffNextMatch() { this.find(1); this.render(); }, diffPreviousMatch() { this.find(-1); this.render(); },
    diffLines() { if (this.pane === 'files') return; this.opened.anchor = this.opened.anchor === null ? this.opened.cursor : null; this.render(); },
    diffRight(count) { this.pan(8 * count); }, diffLeft(count) { this.pan(-8 * count); }, diffStart() { this.opened.x = 0; this.render(); },
    diffCenter() { this.reveal('middle'); this.render(); }, diffTop() { this.reveal('top'); this.render(); }, diffBottom() { this.reveal('bottom'); this.render(); },
    diffHelp() { this.help = !this.help; this.render(); }, diffClose() { if (this.help) { this.help = false; this.render(); } else this.back(); },
    windowLeft() { this.window('left'); }, windowRight() { this.window('right'); }, windowUp() { this.window('up'); }, windowDown() { this.window('down'); }
  }
};
Object.assign(pullView, {dialog:$('pulls'), list:$('pulls-list'), fileList:$('pulls-files'), board:$('pulls-board'), input:$('pulls-query'),
  canvas:document.createElement('div'), lines:document.createElement('div'), ruler:document.createElement('span')});
pullView.canvas.className = 'pulls-canvas'; pullView.lines.className = 'pulls-lines'; pullView.ruler.className = 'pulls-ruler'; pullView.ruler.textContent = '0'.repeat(20);
pullView.canvas.append(pullView.lines); pullView.board.append(pullView.canvas, pullView.ruler);
pullView.dialog.addEventListener('keydown', event => pullView.key(event));
pullView.dialog.addEventListener('cancel', event => { if (event.target === pullView.dialog && pullView.escape()) event.preventDefault(); });
pullView.dialog.addEventListener('close', () => { if (pullView.dialog.open) return; pullView.search = null; for (const name of ['pulls-add','pulls-delete','local-find-all','local-find-current']) CSS.highlights.delete(name); });
pullView.board.addEventListener('scroll', () => pullView.scrolled(), {passive:true});
pullView.board.addEventListener('wheel', event => {
  if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
  event.preventDefault(); pullView.pan(event.deltaX / 8);
}, {passive:false});
pullView.board.addEventListener('click', event => {
  const row = event.target.closest('.pulls-line');
  if (!row || nativeSelection()) return;
  const cell = event.target.closest('.pulls-cell');
  pullView.pane = 'diff'; if (cell) pullView.opened.newer = cell.dataset.side === 'new';
  pullView.opened.cursor = Number(row.dataset.index); pullView.move(pullView.opened.cursor);
  if (event.target.closest('.pulls-file,.pulls-hunk')) pullView.fold('toggle');
  pullView.focus();
});
{
  let touch = null;
  pullView.board.addEventListener('touchstart', event => { touch = event.touches.length === 1 ? event.touches[0].clientX : null; }, {passive:true});
  pullView.board.addEventListener('touchmove', event => {
    if (touch === null) return;
    const x = event.touches[0].clientX, delta = Math.trunc((touch - x) / 8);
    if (delta) { touch = x; pullView.pan(delta); }
  }, {passive:true});
}
new ResizeObserver(() => { if (pullView.dialog.open && pullView.mode === 'diff') { pullView.reveal(); pullView.render(); } }).observe(pullView.board);
$('pulls-search').onsubmit = event => { event.preventDefault(); pullView.endFind(true); };
pullView.input.oninput = event => { if (!event.isComposing) pullView.typeFind(); };
$('close-pulls').onclick = () => pullView.dialog.close();
$('open-pulls').onclick = () => pullView.open();
