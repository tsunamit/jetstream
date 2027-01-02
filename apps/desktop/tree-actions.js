const treeMenu = {
  dialog:document.createElement('dialog'), rows:[], index:0, resolve:null, edit:false,
  build() {
    this.dialog.id = 'tree-menu';
    this.dialog.setAttribute('aria-labelledby', 'tree-menu-title');
    this.dialog.innerHTML = '<header><span id="tree-menu-title"></span><span id="tree-menu-detail"></span></header><input id="tree-menu-query" role="combobox" aria-controls="tree-menu-list" aria-expanded="true" aria-autocomplete="list" autocomplete="off" autocapitalize="off" spellcheck="false"><div id="tree-menu-list" role="listbox"></div><footer><p id="tree-menu-learn"></p><p id="tree-menu-keys"></p></footer>';
    document.body.append(this.dialog);
    $('tree-menu-query').oninput = () => { if (!this.edit) { this.index = 0; this.render(); } };
    this.dialog.addEventListener('keydown', event => this.key(event));
    this.dialog.addEventListener('pointerdown', event => { if (event.target === this.dialog && !this.inside(event)) this.finish(null); });
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.finish(null); });
    this.dialog.onclose = () => { if (!this.dialog.open) this.finish(null); };
  },
  finish(value) { const {resolve} = this; this.resolve = null; if (this.dialog.open) this.dialog.close(); resolve?.(value); },
  inside(event) { const box = this.dialog.getBoundingClientRect(); return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom; },
  key(event) {
    if (event.isComposing || event.keyCode === 229) return;
    const quick = !this.edit && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && !$('tree-menu-query').value ? this.rows.findIndex(row => row.quick && row.key === event.key) : -1;
    if (quick >= 0) { event.preventDefault(); this.index = quick; this.render(); this.commit(); return; }
    const action = viewKey(event, ['picker']), step = {pickerNext:1, pickerPrevious:-1}[action];
    if (!step && action !== 'pickerOpen') return;
    event.preventDefault();
    if (action === 'pickerOpen') { if (!event.repeat) this.commit(); return; }
    if (this.rows.length) { this.index = (this.index + step + this.rows.length) % this.rows.length; this.render(); }
  },
  commit() {
    if (this.edit) { this.finish($('tree-menu-query').value); return; }
    const row = this.rows[this.index];
    if (!row) return;
    if (row.off) { $('tree-menu-learn').textContent = row.off; return; }
    this.finish(row.value);
  },
  render() {
    const query = $('tree-menu-query').value, list = $('tree-menu-list');
    list.replaceChildren();
    this.rows = this.edit ? [] : this.source.filter(row => fuzzy(query, row.label));
    if (query.trim() && !this.edit) {
      const rank = row => { const at = row.label.toLowerCase().indexOf(query.trim().toLowerCase()); return at < 0 ? 1000 : at; };
      this.rows.sort((a, b) => rank(a) - rank(b));
    }
    let group = '';
    for (const [index, row] of this.rows.entries()) {
      if (!query.trim() && row.group && row.group !== group) {
        group = row.group;
        const heading = document.createElement('div'); heading.className = 'tree-menu-group'; heading.setAttribute('role', 'presentation'); heading.textContent = group; list.append(heading);
      }
      const option = document.createElement('div'), label = document.createElement('span'), key = document.createElement('kbd');
      option.id = 'tree-menu-option-' + index;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(index === this.index));
      if (row.off) option.setAttribute('aria-disabled', 'true');
      label.textContent = row.label + (row.off ? ' · ' + row.off : '');
      key.textContent = row.key || '';
      option.append(label, key);
      option.onclick = () => { this.index = index; this.commit(); };
      list.append(option);
    }
    if (!this.edit && !this.rows.length) { const empty = document.createElement('div'); empty.className = 'tree-menu-group'; empty.textContent = 'No matching action.'; list.append(empty); }
    const selected = this.rows[this.index], learn = $('tree-menu-learn');
    $('tree-menu-query').setAttribute('aria-activedescendant', selected ? 'tree-menu-option-' + this.index : '');
    learn.textContent = this.note || selected?.hint || (selected?.key ? 'Next time: press ' + selected.key + ' in the tree' : '');
    $('tree-menu-option-' + this.index)?.scrollIntoView({block:'nearest'});
  },
  open({title, detail = '', rows = [], placeholder = 'Find an action', edit = null, note = '', anchor, at}) {
    if (this.dialog.open) return Promise.resolve(null);
    this.source = rows; this.edit = edit !== null; this.note = note;
    this.index = Math.max(0, rows.findIndex(row => row.start));
    $('tree-menu-title').textContent = title; $('tree-menu-detail').textContent = detail;
    const query = $('tree-menu-query');
    query.value = edit ?? ''; query.placeholder = placeholder; query.setAttribute('aria-label', placeholder); query.maxLength = 200;
    $('tree-menu-list').hidden = this.edit;
    $('tree-menu-keys').textContent = this.edit ? 'Enter save · Esc cancel' : [viewHint([[['pickerNext', 'pickerPrevious'], 'move'], [['pickerOpen'], 'run']]), rows.some(row => row.quick) && 'number picks', 'Esc close'].filter(Boolean).join(' · ');
    this.render();
    const box = $('navigator').getBoundingClientRect(), top = at?.top ?? anchor?.getBoundingClientRect().top ?? box.top;
    this.dialog.showModal();
    this.dialog.style.left = Math.max(8, Math.min(at ? at.right - this.dialog.offsetWidth : box.right + 8, innerWidth - this.dialog.offsetWidth - 8)) + 'px';
    this.dialog.style.top = Math.max(8, Math.min(top - 4, innerHeight - this.dialog.offsetHeight - 8)) + 'px';
    query.focus(); if (this.edit) query.select();
    return new Promise(resolve => { this.resolve = resolve; });
  }
};
treeMenu.build();

const plural = (count, word = 'thread') => count + ' ' + word + (count === 1 ? '' : 's');
const treeActions = {
  selected:new Set(), undos:[], changes:new Map(), busy:false, moved:null, drag:null,
  name(item) { return item.code || '“' + (item.title || item.name || 'Untitled thread') + '”'; },
  label(items) { return items.length === 1 ? this.name(items[0]) : plural(items.length); },
  item(id) { return [...workTree.state.data.threads, ...workTree.state.data.captains].find(item => item.id === id); },
  rowId() { return document.activeElement.closest('#threads button')?.dataset.id ?? navigatorRows().find(row => row.dataset.id === lastNavigatorId)?.dataset.id ?? null; },
  row(id) { return navigatorRows().find(row => row.dataset.id === id); },
  targets() {
    const ids = this.selected.size ? navigatorRows().map(row => row.dataset.id).filter(id => this.selected.has(id)) : [this.rowId()];
    return ids.map(id => this.item(id)).filter(Boolean);
  },
  available(id) {
    if (!workTree.enabled) return false;
    return id !== 'treeUndo' || this.undos.length > 0;
  },
  blocked(id, items = this.targets()) {
    if (['treeSort', 'treeArchived', 'treeExpandAll', 'treeCollapseAll', 'treeHints', 'treeUndo', 'treeMenu'].includes(id)) return '';
    if (!items.length) return 'choose a thread first';
    if (['treeMoveUp', 'treeMoveDown', 'treeSelect', 'open'].includes(id)) return '';
    if (['treeCopyLink', 'treeYankLink', 'treeSource', 'treeAssign'].includes(id) && items.some(item => agentFor(item.id))) return 'this thread is only on this computer';
    if (['treeCopyLink', 'treeYankLink'].includes(id)) return providerInfo?.links?.url ? '' : 'this source has no link';
    if (id === 'treeBoard') return items.some(item => item.archived) ? 'unarchive first' : '';
    if (id === 'markUnread') return capability('read').supported ? '' : capability('read').reason;
    if (id === 'treeSource') return demoMode ? 'connect live first' : !providerInfo?.links?.url ? 'this source has no link' : items.length > 1 ? 'one thread at a time' : '';
    if (!capability('manage').supported) return capability('manage').reason || 'not available from this provider';
    if (id === 'treePin' && !Array.isArray(workTree.state.data.pinned)) return 'pins have not loaded';
    if (id === 'treeRename') return items.length > 1 ? 'one thread at a time' : items[0].isCaptain ? 'not for captains' : '';
    if (id === 'treeStop') return items.some(item => item.status === 'working') ? '' : 'not working';
    if (id === 'treeAssign') return items.some(item => item.isCaptain) ? 'not for captains' : new Set(items.map(item => item.projectId)).size > 1 ? 'one project at a time' : '';
    if (id === 'treeLeave') return items.some(item => item.parentId) ? '' : 'not under a captain';
    return '';
  },
  async run(id, items = this.targets()) {
    if (treeMenu.dialog.open) return;
    const reason = this.blocked(id, items);
    if (reason) { say(reason[0].toUpperCase() + reason.slice(1) + '.', 4000); return; }
    const writes = ['treePin', 'treeArchive', 'treeRename', 'treeAssign', 'treeBoard', 'treeLeave', 'treeStop', 'treeUndo', 'treeMoveUp', 'treeMoveDown'].includes(id);
    if (writes && this.busy) { say('Wait for the last tree change to finish.', 3000); return; }
    if (writes) this.busy = true;
    try { await this[id](items); }
    finally { if (writes) this.busy = false; }
  },
  overlay(data, started) {
    for (const [id, change] of this.changes) {
      if (started > change.at) { this.changes.delete(id); continue; }
      for (const key of ['threads', 'captains']) data[key] = data[key].map(item => item.id === id ? {...item, ...change.patch} : item);
      if (data.pinned && typeof change.pinned === 'boolean') data.pinned = [...data.pinned.filter(value => value !== id), ...(change.pinned ? [id] : [])];
    }
  },
  apply(id, patch, pinned) {
    const prior = this.changes.get(id), change = {at:Date.now(), patch:{...prior?.patch, ...patch}, pinned:pinned ?? prior?.pinned};
    this.changes.set(id, change);
    const data = workTree.state.data;
    for (const key of ['threads', 'captains']) data[key] = data[key].map(item => item.id === id ? {...item, ...patch} : item);
    if (typeof pinned === 'boolean') data.pinned = [...(data.pinned || []).filter(value => value !== id), ...(pinned ? [id] : [])];
    if (thread?.id === id) { Object.assign(thread, patch); if (patch.title) { $('title').textContent = patch.title; $('title').title = patch.title; } }
    catalog = data;
  },
  async each(items, work) {
    const done = [], failed = [];
    for (const item of items) {
      try { await work(item); done.push(item); }
      catch (error) { failed.push([item, error.message || 'Request failed.']); }
    }
    return {done, failed};
  },
  report(verb, {done, failed}, extra = '') {
    if (!failed.length) { if (done.length) say(verb + ' ' + this.label(done) + (extra ? ' · ' + extra : '') + this.undoHint()); return; }
    say((done.length ? verb + ' ' + done.length + ' of ' + (done.length + failed.length) + ' · ' : '') + failed.map(([item, message]) => this.name(item) + ': ' + message).join(' · '));
  },
  undoHint() { const key = primaryMappingLabel('treeUndo'); return key ? ' · ' + key + ' undo' : ''; },
  remember(undo) { this.undos.push(undo); if (this.undos.length > 50) this.undos.shift(); },
  neighbor(gone) {
    const ids = navigatorRows().map(row => row.dataset.id), last = Math.max(...[...gone].map(id => ids.indexOf(id)));
    return ids.slice(last + 1).find(id => !gone.has(id)) ?? ids.slice(0, Math.max(0, last)).reverse().find(id => !gone.has(id));
  },
  refocus(id) { if (id && this.row(id)) workTree.focus(id); else (navigatorRows()[0] ?? $('navigator')).focus({preventScroll:true}); },
  resume(id) { if (!$('navigator').contains(document.activeElement)) this.refocus(id); },
  async treeMenu(items) {
    const origin = this.rowId(), anchor = this.row(origin), one = items.length === 1 ? items[0] : null, many = items.length > 1;
    const group = many ? 'ALL ' + items.length : 'THIS ' + (one?.isCaptain ? 'CAPTAIN' : 'THREAD');
    const pinned = items.length && items.every(item => workTree.state.data.pinned?.includes(item.id)), archived = items.length && items.every(item => item.archived);
    const working = items.filter(item => item.status === 'working').length;
    const entries = [];
    const add = (name, value, label, key = primaryMappingLabel(value), start = false) => entries.push({group:name, value, label, key, start, off:this.blocked(value, items)});
    if (items.length) {
      if (one) add(group, 'open', 'Open', 'Enter');
      add(group, 'treePin', pinned ? 'Unpin' : 'Pin to top', undefined, true);
      if (one) add(group, 'treeRename', 'Rename…');
      add(group, 'markUnread', 'Mark unread');
      add(group, 'treeBoard', 'Move to board column…');
      add(group, 'treeAssign', 'Assign to captain…');
      if (items.some(item => item.parentId)) add(group, 'treeLeave', 'Move out of ' + this.captainName(items));
      if (one) add(group, 'treeSource', 'Open ' + (one.isCaptain ? 'captain' : 'thread') + ' in ' + (providerInfo?.name || 'source'));
      add(group, 'treeCopyLink', many ? 'Copy links' : 'Copy link', primaryMappingLabel('yankSystem'));
      add(group, 'treeStop', 'Stop agent' + (many && working ? ' · ' + working + ' working' : ''));
      add(group, 'treeArchive', archived ? 'Unarchive' : 'Archive' + (working ? ' · stops ' + plural(working, 'working agent') : ''));
      add('ORDER', 'treeMoveUp', many ? 'Move up together' : 'Move up');
      add('ORDER', 'treeMoveDown', many ? 'Move down together' : 'Move down');
    }
    add('ORDER', 'treeSort', 'Change sort…');
    if (items.length) add('TREE', 'treeSelect', 'Select several');
    add('TREE', 'treeArchived', workTree.config.archive ? 'Hide archived' : 'Show archived');
    add('TREE', 'treeExpandAll', 'Expand all');
    add('TREE', 'treeCollapseAll', 'Collapse all');
    add('TREE', 'treeHints', workTree.config.hints ? 'Hide key hints' : 'Show key hints');
    if (this.undos.length) add('TREE', 'treeUndo', 'Undo ' + this.undos.at(-1).label);
    if (many) entries.push({group:'TREE', value:'clear', label:'Clear selection', key:'Esc'});
    const choice = await treeMenu.open({title:many ? items.length + ' threads selected' : one ? one.title || one.name || 'Untitled thread' : 'Tree actions', detail:many ? working ? working + ' working' : '' : one?.code || '', rows:entries, anchor});
    this.resume(origin);
    if (choice === 'open') return openThread(one, {projectId:one.projectId});
    if (choice === 'clear') return this.clear();
    if (choice === 'markUnread') return this.markUnread(items);
    if (choice) return this.run(choice, items);
  },
  async markUnread(items) {
    for (const item of items) await readState.write(item.id, 'unread');
  },
  treeSelect(items) {
    const id = this.selected.size ? this.rowId() : items[0].id;
    if (!this.item(id)) return;
    if (!this.selected.delete(id)) this.selected.add(id);
    const rows = navigatorRows(), next = rows[rows.findIndex(row => row.dataset.id === id) + 1];
    this.paint();
    if (next) workTree.focus(next.dataset.id);
    say(this.selected.size ? this.selected.size + ' selected' : '');
  },
  clear() { this.selected.clear(); this.paint(); say(''); },
  async treePin(items) {
    const config = workTree.config, before = new Set(workTree.state.data.pinned), pinOrder = [...config.pinOrder], unpin = items.every(item => before.has(item.id));
    const changing = unpin ? items : items.filter(item => !before.has(item.id)), focus = this.rowId();
    const set = (item, value) => client.manage({id:item.id, action:value ? 'pin' : 'unpin'}).then(() => this.apply(item.id, {}, value));
    const result = await this.each(changing, item => set(item, !unpin));
    config.pinOrder = workTree.state.pins(config).slice(0, 5000);
    if (result.done.length) this.remember({label:unpin ? 'unpin' : 'pin', run:async () => {
      const undone = await this.each(result.done, item => set(item, unpin));
      config.pinOrder = pinOrder;
      return undone;
    }});
    this.selected.clear(); workTree.render(); this.refocus(focus); workTree.save();
    this.report(unpin ? 'Unpinned' : 'Pinned', result);
  },
  async confirm(title, action, note) {
    const origin = this.rowId();
    const answer = await treeMenu.open({title, rows:[{value:'yes', label:action}, {value:'no', label:'Cancel'}], placeholder:'Confirm', note, anchor:this.row(origin)});
    this.resume(origin);
    return answer === 'yes';
  },
  async treeArchive(items) {
    const restoring = items.every(item => item.archived), focus = this.rowId();
    if (restoring) {
      const result = await this.each(items, item => this.restore(item, 'idle'));
      if (result.done.length) this.remember({label:'unarchive', run:() => this.each(result.done, item => this.archive(item, true))});
      this.selected.clear(); workTree.render(); this.refocus(focus); this.report('Unarchived', result);
      return;
    }
    const live = items.filter(item => !item.archived), captains = live.filter(item => item.isCaptain), working = live.filter(item => item.status === 'working');
    let confirmed = false;
    if (captains.length || working.length) {
      const note = [captains.length ? 'The crew is archived too.' : '', working.length || captains.length ? 'Running agents stop. Undo brings threads back but does not restart agents.' : ''].filter(Boolean).join(' ');
      confirmed = await this.confirm('Archive ' + this.label(live) + '?', 'Archive' + (working.length ? ' and stop ' + plural(working.length, 'agent') : ''), note);
      if (!confirmed) return;
    }
    const undo = new Map(), waiting = [];
    const work = async (item, sure) => {
      const crew = item.isCaptain ? workTree.state.data.threads.filter(child => child.parentId === item.id && !child.archived) : [];
      if (await this.archive(item, sure, crew) === 'working') { waiting.push(item); return; }
      undo.set(item, crew);
    };
    const result = await this.each(live, item => work(item, confirmed));
    if (waiting.length) {
      const late = waiting.splice(0);
      result.done = result.done.filter(item => !late.includes(item));
      if (await this.confirm('Archive ' + this.label(late) + '?', 'Archive and stop ' + plural(late.length, 'agent'), 'An agent started working since the last refresh.')) {
        const second = await this.each(late, item => work(item, true));
        result.done.push(...second.done); result.failed.push(...second.failed);
      }
    }
    if (!result.done.length && !result.failed.length) return;
    const gone = new Set([...undo].flatMap(([item, crew]) => [item.id, ...crew.map(child => child.id)]));
    const next = !gone.size || workTree.config.archive ? focus : this.neighbor(gone);
    if (undo.size) this.remember({label:'archive', focus, run:() => this.each([...undo.keys()], item => this.restore(item, item.status === 'working' ? 'idle' : item.status, undo.get(item)))});
    this.selected.clear(); workTree.render(); this.refocus(next);
    const key = primaryMappingLabel('treeArchived');
    this.report('Archived', result, key && !workTree.config.archive ? key + ' show archived' : '');
  },
  async archive(item, confirmed, crew = []) {
    const result = await client.manage({id:item.id, action:'archive', confirmed});
    if (result.confirm) return result.confirm;
    for (const target of [item, ...crew]) this.apply(target.id, {archived:true, status:'archived'});
  },
  async restore(item, status, crew = []) {
    await client.manage({id:item.id, action:'unarchive'});
    this.apply(item.id, {archived:false, status});
    for (const child of crew) this.apply(child.id, {archived:false, status:child.status === 'working' ? 'idle' : child.status});
  },
  async treeRename([item]) {
    const origin = this.rowId(), prior = item.title || '';
    const value = await treeMenu.open({title:'Rename', detail:item.code || '', edit:prior, placeholder:'Thread title', anchor:this.row(origin)});
    this.resume(origin);
    const title = value?.trim();
    if (value === null || title === prior) return;
    if (!title) { say('Type a title first.', 4000); return; }
    const set = text => client.manage({id:item.id, action:'rename', value:text}).then(() => this.apply(item.id, {title:text}));
    await set(title);
    if (prior) this.remember({label:'rename', run:() => this.each([item], () => set(prior.slice(0, 200)))});
    this.selected.clear(); workTree.render(); this.refocus(origin);
    say('Renamed to “' + title + '”' + (prior ? this.undoHint() : ''));
  },
  async treeAssign(items) {
    const origin = this.rowId(), captains = workTree.state.data.captains.filter(captain => captain.projectId === items[0].projectId && !captain.archived);
    const rows = captains.map(captain => ({value:captain.id, label:captain.title || captain.name || 'Untitled captain', off:items.every(item => item.parentId === captain.id) ? 'already here' : ''}));
    if (items.some(item => item.parentId)) rows.push({value:'none', label:'Move out of captain'});
    if (!rows.length) { say('This project has no captains.', 4000); return; }
    const choice = await treeMenu.open({title:'Assign ' + this.label(items), rows, placeholder:'Find a captain', anchor:this.row(origin)});
    this.resume(origin);
    if (!choice) return;
    if (choice === 'none') return this.treeLeave(items);
    return this.reassign(items, choice, 'Assigned', 'to ' + rows.find(row => row.value === choice).label);
  },
  async treeBoard(items) {
    const origin = this.rowId(), board = workActivity, loading = board.loadTasks();
    if (!board.tasks) await loading;
    const usable = () => { if (!board.tasks || board.locked) throw Error(board.tasksError || 'The task board has not loaded.'); };
    usable();
    const place = id => board.tasks.columns[Math.max(0, board.tasks.columns.findIndex(column => column.items.includes(id)))].name;
    const names = board.tasks.columns.map(column => column.name), here = new Set(items.map(item => place(item.id)));
    const next = here.size === 1 ? (names.indexOf([...here][0]) + 1) % names.length : 0;
    const rows = names.map((name, index) => {
      const key = index < 9 ? String(index + 1) : '';
      return {value:name, label:name, key, quick:Boolean(key), start:index === next, hint:key ? 'Press ' + key + ' to pick ' + name : 'Press Enter to pick ' + name, off:here.size === 1 && here.has(name) ? 'already here' : ''};
    });
    const choice = await treeMenu.open({title:'Move ' + this.label(items) + ' to', rows, placeholder:'Find a column', anchor:this.row(origin)});
    this.resume(origin);
    if (!choice) return;
    await loading; usable();
    const target = name => board.tasks.columns.findIndex(column => column.name === name);
    if (target(choice) < 0) throw Error('The ' + choice + ' column changed. Try again.');
    const before = board.tasks, prior = new Map(items.map(item => [item, place(item.id)]));
    this.selected.clear(); this.paint();
    const saving = board.assign(items, target(choice)), after = JSON.stringify(board.tasks);
    this.remember({label:'column move', run:async () => {
      if (JSON.stringify(board.tasks) === after) { board.tasks = before; board.undos.pop(); await board.storeTasks(); }
      else for (const [item, name] of prior) await board.assign([item], Math.max(0, target(name)));
      return {done:items, failed:[]};
    }});
    await saving;
    this.report('Moved', {done:items, failed:[]}, 'to ' + choice);
  },
  treeLeave(items) {
    const crew = items.filter(item => item.parentId);
    return this.reassign(crew, undefined, 'Moved out', 'from ' + this.captainName(crew));
  },
  captainName(items) {
    const ids = new Set(items.map(item => item.parentId).filter(Boolean)), captain = ids.size === 1 && this.item([...ids][0]);
    return captain ? captain.title || captain.name || 'captain' : ids.size > 1 ? 'captains' : 'captain';
  },
  async reassign(items, target, verb, detail) {
    const origin = this.rowId();
    const move = async (id, from, to) => {
      if (from === to) return;
      await client.manage({id, action:to ? 'assign' : 'unassign', value:to || from});
      this.apply(id, {parentId:to});
    };
    const changing = items.filter(item => item.parentId !== target), result = await this.each(changing, item => move(item.id, item.parentId, target));
    if (result.done.length) this.remember({label:'captain change', run:() => this.each(result.done, item => move(item.id, target, item.parentId))});
    if (target && !workTree.config.expanded.includes(target)) workTree.expand(target, true);
    this.selected.clear(); workTree.render(); this.refocus(origin);
    this.report(verb, result, detail);
  },
  async treeStop(items) {
    const working = items.filter(item => item.status === 'working');
    if (!await this.confirm('Stop ' + this.label(working) + '?', 'Stop ' + plural(working.length, 'agent'), 'The thread stays open. Send a message to continue.')) return;
    const result = await this.each(working, item => client.manage({id:item.id, action:'interrupt'}));
    if (result.failed.length) this.report('Stopped', result);
    else say('Stop sent to ' + this.label(result.done) + '.');
    setTimeout(() => workTree.refresh(true).catch(() => {}), 1500);
  },
  async treeSource([item]) {
    await desk.openLink(ReferenceTargets.url(providerInfo.links, item.id));
    say('Opened ' + this.name(item) + ' in ' + providerInfo.name + '.', 4000);
  },
  async copyLinks(items, system) {
    await storeYank(items.map(item => ReferenceTargets.url(providerInfo.links, item.id)).join('\n'), system, items.length > 1);
    const verb = system ? 'Copied ' : 'Yanked ';
    say(verb + (items.length > 1 ? items.length + ' links.' : 'link to ' + this.name(items[0]) + '.'), 4000);
  },
  treeCopyLink(items) { return this.copyLinks(items, true); },
  treeYankLink(items) { return this.copyLinks(items, false); },
  treeMoveUp(items) { this.move(items, -1); },
  treeMoveDown(items) { this.move(items, 1); },
  groups() {
    const groups = new Map(); let section = 0;
    for (const row of workTree.state.rows(workTree.config, project)) {
      if (row.section) { section++; continue; }
      if (row.item.isProject) continue;
      const key = row.pinned ? 'pinned' : section + ':' + (row.parent || '');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row.item.id);
    }
    return groups;
  },
  siblings(ids) { return [...this.groups()].find(([, group]) => ids.every(id => group.includes(id))) || []; },
  move(items, delta) {
    const ids = items.map(item => item.id), [key, siblings] = this.siblings(ids);
    if (!siblings) { say('Select threads from one list to move them together.', 4000); return; }
    const next = WorkTree.shift(siblings, ids, delta);
    if (next.every((id, index) => id === siblings[index])) { say(delta < 0 ? 'Already at the top.' : 'Already at the bottom.', 3000); return; }
    this.reorder(items, key, next, delta < 0 ? ' up' : ' down');
  },
  reorder(items, key, next, direction = '') {
    const focus = this.rowId(), config = workTree.config;
    const before = {sort:config.sort, order:config.order, pinOrder:config.pinOrder}, switched = key !== 'pinned' && config.sort !== 'manual';
    if (key === 'pinned') config.pinOrder = WorkTree.place(workTree.state.pins(config), next).slice(0, 5000);
    else { config.order = WorkTree.place(workTree.state.ordered(config), next).slice(0, 5000); config.sort = 'manual'; }
    this.remember({label:'move', run:async () => { Object.assign(config, before); workTree.controls(); return {done:items, failed:[]}; }});
    clearTimeout(this.movedTimer);
    this.moved = {id:focus, text:(next.indexOf(focus) + 1) + ' of ' + next.length};
    this.movedTimer = setTimeout(() => { this.moved = null; this.paint(); }, 1500);
    if (switched) workTree.controls();
    workTree.render(); this.refocus(focus); this.saveSoon();
    const sort = primaryMappingLabel('treeSort');
    say('Moved ' + this.label(items) + direction + (switched ? ' · sort is now My order' : '') + this.undoHint() + (switched && sort ? ' · ' + sort + ' change sort' : ''));
  },
  dragStart(event) {
    const id = event.target.closest?.('button[data-id]')?.dataset.id, item = this.item(id);
    if (!item || this.busy) { event.preventDefault(); return; }
    const items = this.selected.has(id) ? this.targets() : [item], [, siblings] = this.siblings(items.map(item => item.id));
    if (!siblings) { event.preventDefault(); say('Select threads from one list to move them together.', 4000); return; }
    this.row(id).focus({preventScroll:true});
    this.drag = {items, siblings, target:null, after:false, stale:false};
    event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', this.label(items));
    for (const item of items) this.row(item.id)?.classList.add('tree-dragging');
  },
  dragOver(event) {
    if (!this.drag) return;
    const row = event.target.closest?.('button[data-id]'), id = row?.dataset.id, {items, siblings} = this.drag;
    this.dropMark();
    this.drag.target = null;
    if (!row || !siblings.includes(id) || items.some(item => item.id === id)) return;
    event.preventDefault(); event.dataTransfer.dropEffect = 'move';
    const box = row.getBoundingClientRect();
    this.drag.target = id; this.drag.after = event.clientY > box.top + box.height / 2;
    row.classList.add(this.drag.after ? 'tree-drop-after' : 'tree-drop-before');
  },
  dropMark() { for (const row of navigatorRows()) row.classList.remove('tree-drop-before', 'tree-drop-after'); },
  dragEnd(drop = false) {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null; this.dropMark();
    for (const row of navigatorRows()) row.classList.remove('tree-dragging');
    if (drag.stale) workTree.render();
    if (!drop || !drag.target) return;
    const ids = drag.items.map(item => item.id), [key, siblings] = this.siblings([...ids, drag.target]);
    if (!siblings) { say('The list changed. Try the move again.', 4000); return; }
    const next = WorkTree.insert(siblings, ids, drag.target, drag.after);
    if (next.some((id, index) => id !== siblings[index])) this.reorder(drag.items, key, next);
  },
  saveSoon() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => workTree.save(), 250); },
  async treeSort() {
    const origin = this.rowId(), current = workTree.config.sort;
    const sort = await treeMenu.open({title:'Sort threads', placeholder:'Find a sort', rows:[['manual', 'My order'], ['recent', 'Recent activity'], ['name', 'Name'], ['status', 'Status']].map(([value, label]) => ({value, label:label + (value === current ? ' · current' : ''), start:value === current})), anchor:this.row(origin)});
    this.resume(origin);
    if (!sort) return;
    workTree.setSort(sort); workTree.controls(); workTree.render(); this.refocus(origin); workTree.save();
  },
  toggle(option) { const id = this.rowId(); workTree.config[option] = !workTree.config[option]; workTree.controls(); workTree.render(); this.refocus(id); workTree.save(); },
  treeArchived() { this.toggle('archive'); say(workTree.config.archive ? 'Showing archived threads.' : 'Archived threads hidden.', 4000); },
  treeHints() { this.toggle('hints'); },
  treeExpandAll() {
    const data = workTree.state.data;
    workTree.config.expanded = [...new Set([...workTree.config.expanded, ...data.projects.map(item => 'project:' + item.id), ...data.captains.filter(item => !item.archived).map(item => item.id)])].slice(-1000);
    const id = this.rowId(); workTree.render(); this.refocus(id); workTree.save();
  },
  treeCollapseAll() {
    const id = this.rowId(), parent = this.row(id)?.dataset.parent;
    workTree.config.expanded = []; workTree.render(); this.refocus(this.row(id) ? id : parent); workTree.save();
  },
  async treeUndo() {
    const undo = this.undos.pop(), origin = this.rowId();
    if (!undo) return;
    const {done, failed} = await undo.run();
    this.selected.clear(); workTree.render(); this.refocus(undo.focus ?? origin); workTree.save();
    if (failed.length) say('Undo ' + undo.label + ' failed · ' + failed.map(([item, message]) => this.name(item) + ': ' + message).join(' · '));
    else say('Undid ' + undo.label + ' · ' + this.label(done), 4000);
  },
  paint() {
    const rows = navigatorRows(), ids = new Set(rows.map(row => row.dataset.id));
    for (const id of this.selected) if (!ids.has(id)) this.selected.delete(id);
    for (const row of rows) {
      const selected = this.selected.has(row.dataset.id);
      row.classList.toggle('tree-selected', selected);
      if (this.selected.size) row.setAttribute('aria-selected', String(selected)); else row.removeAttribute('aria-selected');
      row.querySelector('.tree-moved')?.remove();
      if (this.moved?.id === row.dataset.id) { const tag = document.createElement('span'); tag.className = 'tree-moved'; tag.textContent = this.moved.text; row.append(tag); }
    }
    this.hints();
  },
  hints() {
    const bar = $('tree-hints'), count = this.selected.size;
    bar.hidden = !workTree.enabled || !workTree.config.hints;
    $('navigator').style.scrollPaddingBottom = '';
    if (bar.hidden) return;
    const entries = count ? [['treeSelect', 'select'], ['treeMenu', 'menu'], ['treePin', 'pin ' + count], ['treeArchive', 'archive ' + count]] : [['treeMenu', 'menu'], ['treePin', 'pin'], ['treeMoveDown', 'move'], ['treeRename', 'rename'], ['treeArchive', 'archive'], ['treeUndo', 'undo']];
    const button = (key, text, action) => {
      const node = document.createElement('button'), label = document.createElement('kbd');
      node.type = 'button'; node.tabIndex = -1; label.textContent = key; node.append(label, ' ' + text);
      node.onpointerdown = event => event.preventDefault(); node.onclick = action;
      return node;
    };
    bar.replaceChildren(...entries.filter(([id]) => primaryMappingLabel(id)).map(([id, text]) => {
      const key = id === 'treeMoveDown' ? [primaryMappingLabel(id), primaryMappingLabel('treeMoveUp')].filter(Boolean).join('/') : primaryMappingLabel(id);
      return button(key, text, () => runKeyAction(id));
    }), ...(count ? [button('Esc', 'clear', () => this.clear())] : []));
    $('navigator').style.scrollPaddingBottom = bar.offsetHeight + 'px';
  }
};
globalThis.TreeActions = {available:id => treeActions.available(id), hints:() => treeActions.hints()};
for (const id of Object.keys(Keymaps.actions).filter(id => id.startsWith('tree'))) keyHandlers[id] = () => treeActions.run(id);
keyHandlers.treeCopyLink = () => yank();
keyHandlers.markUnread = () => treeActions.selected.size ? treeActions.markUnread(treeActions.targets()) : readState.explicit('unread');
{
  const bar = document.createElement('div'); bar.id = 'tree-hints'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Tree actions');
  $('navigator').append(bar);
}
$('navigator').addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || !treeActions.selected.size) return;
  event.preventDefault(); treeActions.clear();
});
$('threads').addEventListener('dragstart', event => treeActions.dragStart(event));
$('threads').addEventListener('dragover', event => treeActions.dragOver(event));
$('threads').addEventListener('dragleave', event => { if (treeActions.drag && !$('threads').contains(event.relatedTarget)) { treeActions.drag.target = null; treeActions.dropMark(); } });
$('threads').addEventListener('drop', event => { if (treeActions.drag) { event.preventDefault(); treeActions.dragEnd(true); } });
$('threads').addEventListener('dragend', () => treeActions.dragEnd());
$('threads').addEventListener('contextmenu', event => {
  const row = event.target.closest('button[data-id]');
  if (!row || !workTree.enabled) return;
  event.preventDefault(); row.focus({preventScroll:true}); runKeyAction('treeMenu');
});
