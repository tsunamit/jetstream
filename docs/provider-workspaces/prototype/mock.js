(() => {
  const {fresh, run} = proposalScene, home = '/Users/ryan', saved = 'proposal-' + run;
  const names = {capy:'Capy', codex:'Codex', claude:'Claude', grok:'Grok'};
  const disk = {
    '~/code/jetstream':['tsunamit/jetstream', 'main'], '~/code/jetstream-board':['tsunamit/jetstream', 'board-keys'], '~/code/harmonize':['tsunamit/harmonize', 'main'],
    '~/code/website':['tsunamit/website', 'main'], '~/code/synth':['tsunamit/synth', 'main'], '~/dotfiles':['tsunamit/dotfiles', 'main']
  };
  const capyRepos = {p1:'tsunamit/jetstream', p2:'tsunamit/harmonize', p3:'tsunamit/website', p4:'tsunamit/dotfiles'};
  const space = (id, name, repo, capy, folders = [], more = {}) => ({id, name, repo, capy, folders, last:null, agent:capy ? 'capy' : 'claude', other:null, env:{local:folders[0] ?? null, capy:'default'}, models:{}, ...more});
  const begin = () => fresh ? {
    spaces:[space('p1', 'jetstream', capyRepos.p1, 'p1'), space('p2', 'harmonize', capyRepos.p2, 'p2'), space('p3', 'website', capyRepos.p3, 'p3')],
    recent:['p1', 'p2', 'p3'], home:{}, apart:[]
  } : {
    spaces:[
      space('p1', 'jetstream', capyRepos.p1, 'p1', ['~/code/jetstream', '~/code/jetstream-board'], {last:'claude_focus', agent:'claude', other:'capy'}),
      space('p2', 'harmonize', capyRepos.p2, 'p2', ['~/code/harmonize'], {last:'har88', agent:'claude', other:'capy'}),
      space('dotfiles', 'dotfiles', capyRepos.p4, null, ['~/dotfiles'], {last:'grok_tools', agent:'grok'}),
      space('p3', 'website', capyRepos.p3, 'p3', [], {last:'web12'})],
    recent:['p1', 'p2', 'dotfiles', 'p3'], home:{}, apart:[]
  };
  let state;
  try { state = JSON.parse(localStorage.getItem(saved)); } catch {}
  if (!state) { for (const key of Object.keys(localStorage)) if (key.startsWith('proposal-')) localStorage.removeItem(key); state = begin(); }
  const keep = () => store(saved, JSON.stringify(state));
  const find = id => state.spaces.find(entry => entry.id === id);
  const tilde = folder => String(folder ?? '').replace(home, '~');
  const node = (tag, className, ...children) => { const element = document.createElement(tag); element.className = className; element.append(...children.filter(child => child !== null && child !== undefined)); return element; };
  const branch = folder => disk[folder]?.[1] ?? folder.split('/').at(-1);
  const list = words => words.length < 3 ? words.join(' and ') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1);
  const agentOf = item => item?.agentId ?? agentFor(item?.id)?.id ?? 'capy';
  const agentName = item => names[agentOf(item)];

  const spaceOf = item => {
    const local = agentFor(item.id);
    if (!local) return state.spaces.find(entry => entry.capy === item.projectId)?.id ?? 'capy:' + item.projectId;
    return state.home[item.id] ?? state.spaces.find(entry => entry.folders.includes(tilde(item.folder)))?.id ?? null;
  };
  const place = item => ({...item, projectId:spaceOf(item), ...(agentFor(item.id) ? {agentId:agentFor(item.id).id, code:agentFor(item.id).name} : {})});
  const waitingProjects = () => fresh || state.spaces.some(entry => entry.capy === 'p4') ? [] : [{id:'capy:p4', name:'Machine setup', repo:capyRepos.p4, project:'p4', match:'dotfiles'}];
  const projectsNow = () => [...state.spaces, ...waitingProjects()].map(({id, name}) => ({id, name}));
  const remap = data => {
    const threads = data.threads.map(place);
    for (const item of threads) if (agentFor(item.id) && item.projectId && !state.home[item.id]) state.home[item.id] = item.projectId;
    return {...data, projects:projectsNow(), threads, captains:data.captains.map(place)};
  };
  for (const name of ['workspace', 'activity']) { const call = client[name]; client[name] = async (...args) => remap(await call(...args)); }
  client.projects = async () => ({items:projectsNow()});
  const answer = client.answer;
  client.answer = async input => { const result = await answer(input); poll(); return result; };
  const manage = client.manage;
  client.manage = async input => { const result = await manage(input); return result.item ? {...result, item:place(result.item)} : result; };
  const items = () => [...workTree.state.data.threads, ...workTree.state.data.captains].filter(item => !item.archived);
  const inSpace = id => items().filter(item => item.projectId === id);
  const needing = id => items().filter(item => item.needsYou && (!id || item.projectId === id));
  const busy = folder => folder ? items().filter(item => tilde(item.folder) === folder && item.status === 'working') : [];
  const busyNames = folder => list([...new Set(busy(folder).map(agentName))]);
  const busyText = folder => busyNames(folder) + (new Set(busy(folder).map(agentName)).size > 1 ? ' are' : ' is') + ' working here';
  const nextCopy = entry => { const base = entry.folders[0]; let count = 2; while (disk[base + '-' + count]) count++; return base + '-' + count; };

  const poll = () => workTree.refresh(true).then(() => { if (picker.open && ['needs', 'spaces'].includes(collection)) renderPicker(); }).catch(() => {});
  setInterval(() => { if (workTree.enabled && !document.hidden && !workTree.busy) poll(); }, 3000);

  const note = (id, item) => {
    const entry = find(id);
    state.recent = [id, ...state.recent.filter(other => other !== id)];
    if (entry && item) entry.last = item.id;
    keep();
  };
  const openSpace = async id => {
    await workTree.refresh();
    const all = inSpace(id), last = all.find(item => item.id === find(id)?.last) ?? all.sort((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt))[0];
    note(id);
    if (last) return openThread(knownContext(last.id), {projectId:id, focus:'conversation'});
    await openThread(null, {projectId:id, focus:'conversation'});
    return newThread.open('thread');
  };
  selectProject = () => openSpace(project === undefined ? state.recent[0] : projectPicker.value);
  const realDisplay = displayThread;
  displayThread = (item, ...rest) => {
    const result = realDisplay(item, ...rest);
    if (item && project) note(project, item);
    where();
    return result;
  };
  const spaceNames = () => projectPicker.replaceChildren(...projectsNow().map(({id, name}) => new Option(name, id)));
  const changed = () => { spaceNames(); projectPicker.value = project; workTree.state.data = {...workTree.state.data, projects:projectsNow()}; catalog = workTree.state.data; keep(); };
  const addFolder = (entry, folder) => { if (!entry.folders.includes(folder)) entry.folders.push(folder); entry.env.local = folder; changed(); };
  const makeSpace = folder => {
    const repo = disk[folder][0], name = repo.split('/')[1], entry = space('space-' + name, name, repo, null, [folder]);
    state.spaces.push(entry); changed();
    return entry;
  };

  function where() {
    $('conversation-winbar').querySelector('.where')?.remove();
    const item = thread && knownContext(thread.id);
    if (!item) return;
    const local = agentFor(item.id), folder = tilde(item.folder), spot = local ? folder && folder + ' · ' + branch(folder) : item.id === 'jet204' ? 'dock studio' : '';
    $('conversation-winbar').lastElementChild.prepend(node('span', 'where', node('b', '', agentName(item)), spot ? ' · ' + spot : ''));
  }
  const badge = node('button', ''); badge.id = 'status-needs'; badge.type = 'button'; badge.onclick = () => showPicker('needs');
  $('status-connection').before(badge);

  const filed = {id:'folder:focus', title:'Focus bugs', threads:['codex_focus', 'claude_focus']};
  const realRows = workTree.state.rows.bind(workTree.state);
  workTree.state.rows = (config, current, ...rest) => {
    const rows = realRows(config, current, ...rest), inside = rows.filter(row => filed.threads.includes(row.item?.id) && !row.pinned);
    if (!inside.length || config.mode !== 'tree') return rows;
    const open = !config.expanded.includes('closed:' + filed.id), kept = rows.filter(row => !inside.includes(row)), at = kept.findIndex(row => row.section === 'threads') + 1, depth = inside[0].depth;
    kept.splice(at, 0, {item:{id:filed.id, projectId:inside[0].item.projectId, title:filed.title, isProject:true}, depth, expanded:open, children:true, count:inside.length, parent:inside[0].parent}, ...(open ? inside.map(row => ({...row, depth:depth + 1, parent:filed.id})) : []));
    return kept;
  };
  const expand = workTree.expand.bind(workTree);
  workTree.expand = (id, value) => id === filed.id ? expand('closed:' + id, value === undefined ? undefined : !value) : expand(id, value);
  const drawTree = workTree.render.bind(workTree);
  workTree.render = () => {
    drawTree();
    const mixed = new Map();
    for (const button of $('threads').querySelectorAll('button[data-kind=thread]')) {
      const item = knownContext(button.dataset.id);
      if (!item || item.parentId) continue;
      if (!mixed.has(item.projectId)) mixed.set(item.projectId, new Set(inSpace(item.projectId).map(agentOf)).size > 1);
      if (mixed.get(item.projectId)) button.querySelector('.thread-meta').append(node('span', 'agent-tag', agentName(item).toLowerCase()));
    }
    const count = needing().length;
    badge.hidden = !count; badge.textContent = '! ' + count + ' · ' + primaryMappingLabel('needs'); badge.title = count + (count === 1 ? ' thread needs' : ' threads need') + ' you, in every space';
    if (thread && !$('conversation-winbar').querySelector('.where')) where();
  };
  $('projects').setAttribute('aria-label', 'Space');

  labels.spaces = 'Switch space'; labels.needs = 'Needs you · every space';
  const tab = node('button', '', 'Spaces'); tab.dataset.picker = 'spaces'; tab.onclick = () => showPicker('spaces'); $('picker-tabs').prepend(tab);
  const counts = id => {
    const working = inSpace(id).filter(item => item.status === 'working' && !item.needsYou).length, needs = needing(id).length;
    return [working ? working + ' working' : '', needs ? needs + (needs === 1 ? ' needs' : ' need') + ' you' : ''];
  };
  const spaceRows = () => {
    const query = search.value.trim(), byId = new Map(state.spaces.map(entry => [entry.id, entry]));
    const rows = state.recent.map(id => byId.get(id)).filter(Boolean).map((entry, index) => ({id:entry.id, title:entry.name, space:entry, note:[entry.id === project ? 'you are here' : index === 1 ? 'last open' : '', ...counts(entry.id)].filter(Boolean).join(' · ')}));
    rows.push(...waitingProjects().map(entry => ({id:entry.id, title:entry.name, waiting:entry, note:state.apart.includes(entry.project) ? 'Capy only' : 'new from Capy · same code as ' + find(entry.match).name})));
    if (!query) return rows;
    for (const [folder, [repo]] of Object.entries(disk)) {
      if (state.spaces.some(entry => entry.folders.includes(folder))) continue;
      const entry = state.spaces.find(other => other.repo === repo);
      rows.push({id:'disk:' + folder, title:folder, folder, match:entry, note:entry ? 'add to ' + entry.name : 'new space'});
    }
    if (/^[~/]/.test(query) && !rows.some(row => row.folder?.startsWith(query.replace(/\/$/, '')) || row.space?.folders.some(folder => folder === query))) rows.push({id:'typed', title:query, missing:true, note:'not found'});
    return rows;
  };
  const shownNeed = {id:null, key:null, focused:false};
  const needRows = () => needing().sort((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt)).map(item => {
    const age = RecentViews.age(Date.parse(item.lastActivityAt));
    return {id:item.id, threadId:item.id, title:item.title, item, ask:item.ask ?? {}, note:[find(item.projectId)?.name, agentName(item), age].filter(Boolean).join(' · ')};
  });
  const realItems = pickerItems, realPreview = paintPreview, realRender = renderPicker, realShow = showPicker, realCommit = commitPicker;
  pickerItems = (data, contexts) => {
    if (collection === 'spaces') return spaceRows().map(row => ({...row, threadId:row.id}));
    if (collection !== 'needs') return realItems(data, contexts);
    const rows = needRows();
    if (shownNeed.focused && !rows.some(row => row.id === shownNeed.id)) rows.splice(Math.min(selected, rows.length), 0, {...shownNeed.row, ended:true, note:'already answered'});
    return rows;
  };
  renderPicker = (...args) => {
    realRender(...args);
    if (!['spaces', 'needs'].includes(collection)) return;
    [...$('picker-list').children].forEach((row, index) => {
      row.querySelector('.thread-meta').replaceChildren(node('span', 'proposal-note', matches[index].note));
      row.querySelector('.tree-work-slot')?.remove(); row.querySelector('.kind-icon')?.remove();
      row.title = matches[index].title + ' · ' + matches[index].note;
    });
    $('preview-meta').textContent = matches[selected]?.note ?? '';
    if (collection === 'spaces') search.placeholder = 'Name, or a folder on this Mac';
  };
  const facts = lines => { const host = node('dl', 'proposal-facts'); for (const [name, value] of lines) host.append(node('dt', '', name), node('dd', '', value)); return host; };
  paintPreview = () => {
    const item = matches[selected], host = $('preview-text');
    if (item && collection === 'spaces') {
      glimpseShown = null; $('preview-mine').hidden = true;
      if (item.missing) { host.replaceChildren(node('p', '', 'There is no folder here on this Mac.')); return; }
      if (item.waiting) { host.replaceChildren(facts([['Code', item.waiting.repo], ['From', 'Capy']]), node('p', '', 'Enter asks where its threads should go. Until then it stays on its own.')); return; }
      if (item.folder) {
        host.replaceChildren(facts([['Code', disk[item.folder][0]], ['Branch', disk[item.folder][1]]]), node('p', '', item.match ? item.match.name + ' already has this code. Enter adds the folder there, so Codex, Claude and Grok can work on it.' : 'No space has this code yet. Enter makes one and starts your first draft.'));
        return;
      }
      const entry = item.space, all = inSpace(entry.id), count = id => all.filter(other => agentOf(other) === id).length, open = all.find(other => other.id === entry.last);
      host.replaceChildren(facts([['Code', entry.repo], ['On this Mac', entry.folders.length ? entry.folders.join('\n') : 'No folder yet'], ['Threads', Object.keys(names).filter(count).map(id => count(id) + ' ' + names[id]).join(', ') || 'None yet']]),
        ...(open ? [node('p', 'proposal-label', 'Opens to the thread you left'), node('div', 'proposal-pane', node('span', '', open.title), node('span', '', open.needsYou ? 'needs you' : open.status))] : []));
      return;
    }
    if (item && collection === 'needs') {
      glimpseShown = null; $('preview-mine').hidden = true;
      const {ask} = item, live = shownNeed.focused && shownNeed.id === item.id && !item.ended, options = ask.options ?? [];
      const actions = node('div', 'approval-actions', ...options.map((option, index) => { const button = node('button', '', index + 1 + '  ' + option.label); button.type = 'button'; button.disabled = !live; button.onclick = () => settle(index); return button; }));
      const hint = item.ended ? 'This one is closed. Your keys do nothing here.' : options.length ? live ? 'Press 1 ' + (options.length > 2 ? 'to ' : 'or ') + options.length + ' to answer this request' : primaryMappingLabel('pickerPreviewFocus') + ', then a number, answers from here' : 'Capy can’t take an answer from here. Enter opens the thread to reply.';
      host.replaceChildren(node('p', 'proposal-ask', node('strong', '', agentName(item.item) + ' asks' + (options.length ? ': ' + ask.text : '') + (ask.count > 1 ? ' (1 of ' + ask.count + ')' : ''))), node(options.length ? 'pre' : 'p', options.length ? 'proposal-detail' : 'proposal-question', options.length ? ask.detail : ask.text ?? ''), ...(options.length && !item.ended ? [actions] : []), node('p', 'proposal-label', hint));
      return;
    }
    realPreview();
  };
  const settle = async index => {
    const row = matches[selected], current = needRows().find(other => other.id === shownNeed.id), option = current?.ask.options?.[index];
    if (!shownNeed.focused || row?.id !== shownNeed.id || !current || current.ask.key !== shownNeed.key) { say('That request changed. Nothing was sent.'); browsePicker(); renderPicker(); return; }
    if (!option) return;
    shownNeed.focused = false;
    browsePicker();
    try { await client.answer({id:current.id, approvalId:current.ask.key, optionId:option.id}); say(agentName(current.item) + ': ' + option.label + ' · ' + current.title, 5000); }
    catch (error) { fail(error); }
  };
  $('picker-preview').addEventListener('focusin', () => {
    if (collection !== 'needs' || shownNeed.focused || !matches[selected]) return;
    const row = matches[selected];
    Object.assign(shownNeed, {id:row.id, key:row.ask.key, row, focused:true}); paintPreview();
  });
  $('picker-preview').addEventListener('focusout', event => { if (!$('picker-preview').contains(event.relatedTarget) && shownNeed.focused) { shownNeed.focused = false; if (collection === 'needs' && picker.open) queueMicrotask(() => renderPicker()); } });
  $('picker-preview').addEventListener('keydown', event => {
    if (collection !== 'needs' || !/^[1-9]$/.test(event.key) || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    event.preventDefault(); event.stopPropagation(); settle(event.key - 1);
  });
  showPicker = next => {
    const shown = realShow(next);
    if (next === 'spaces' && picker.open) { selected = Math.min(1, matches.length - 1); renderPicker(false); }
    if (next === 'needs' && picker.open) browsePicker();
    return shown;
  };
  commitPicker = async () => {
    const item = matches[selected];
    if (!picker.open || collection !== 'spaces') return realCommit();
    if (!item || item.missing) return;
    origin = null; picker.close();
    if (item.waiting) { if (state.apart.includes(item.waiting.project)) return openSpace(item.id).catch(fail); return askMatch(item.waiting); }
    if (item.folder && !item.match) { await openSpace(makeSpace(item.folder).id).catch(fail); say('Made the space ' + find(project).name + '. Write your first prompt.'); return; }
    if (item.folder) { addFolder(item.match, item.folder); say(item.folder + ' added to ' + item.match.name + '.', 6000); return openSpace(item.match.id).catch(fail); }
    return openSpace(item.id).catch(fail);
  };
  keyHandlers.pickerOpen = keyHandlers.pickerPreviewOpen = () => commitPicker(); $('picker-open').onclick = () => commitPicker();
  keyHandlers.spaces = () => showPicker('spaces'); keyHandlers.needs = () => showPicker('needs');

  const ask = (title, rows, closed = () => $('conversation').focus()) => {
    newThread.openPicker({id:'question', title, choices:() => rows, status:() => ({ready:true}), picked:() => {}, closed});
  };
  const askMatch = entry => {
    const match = find(entry.match);
    ask('Capy project ' + entry.name + ' has the same code as ' + match.name, [
      {label:'Add to ' + match.name, note:'one space', current:true, detail:'Its Capy threads join your other ' + match.name + ' threads.\n\nNothing changes in Capy. You’re asked only once.', apply() { match.capy = entry.project; changed(); }, next:() => poll().then(() => openSpace(match.id)).catch(fail)},
      {label:'Keep separate', note:'two spaces', current:false, detail:'For projects that share code but should stay apart, like a client copy.\n\nNothing changes in Capy. You’re asked only once.', apply() { state.apart.push(entry.project); keep(); }, next:() => openSpace(entry.id).catch(fail)}
    ]);
  };

  const real = Object.fromEntries(['agentState', 'problem', 'render', 'choices', 'drawPicker', 'commitPick', 'open', 'submit', 'pick', 'show', 'defaults'].map(name => [name, newThread[name].bind(newThread)]));
  const pickEnvironment = {adding:false};
  newThread.agent = (draft = newThread.draft) => draft && providerInfo?.agents?.find(entry => entry.id === draft.agent);
  newThread.agentState = id => real.agentState(names[id] ? id : newThread.draft?.agent);
  newThread.defaults = (kind, id) => {
    const entry = find(id), agent = kind === 'captain' ? 'capy' : entry?.agent ?? 'capy', model = entry?.models[agent] ?? null;
    return {agent, env:{...(entry?.env ?? {local:null, capy:'default'})}, share:null, model, size:'', modelWhy:model ? 'last used here' : ''};
  };
  newThread.show = draft => { if (draft && !draft.env) Object.assign(draft, newThread.defaults(draft.kind, draft.projectId)); real.show(draft); };
  newThread.open = kind => {
    if (kind === 'captain' && !find(project)?.capy) { say('Captains run in Capy, and ' + (find(project)?.name ?? 'this space') + ' has no Capy project.'); return; }
    const opened = real.open(kind), {draft} = newThread;
    if (newThread.active && draft?.captainId && newThread.agent(draft)) { Object.assign(draft, {agent:'capy', model:null, modelWhy:''}); newThread.render(); }
    return opened;
  };
  newThread.place = () => find(newThread.draft.projectId)?.name ?? newThread.projectName(newThread.draft.projectId);
  const environmentField = draft => {
    const field = (value, why, warn = false) => ({id:'environment', action:'createEnvironment', value, why, warn});
    if (!newThread.agent(draft)) return draft.env.capy === 'default' ? field('Capy default', 'usually a new cloud machine') : field('Dock studio', 'your own machine, through Capy');
    const entry = find(draft.projectId), folder = draft.env.local;
    if (!folder) return field('Choose a folder', 'where is ' + (entry?.repo ?? 'this code') + ' on this Mac?');
    if (folder === 'new') return field('New worktree', 'from ' + branch(entry.folders[0]) + ', in ' + nextCopy(entry));
    return field(folder, branch(folder) + (busy(folder).length ? ' · ' + busyText(folder) : ' · free'), busy(folder).length > 0);
  };
  newThread.fields = () => {
    const {draft} = newThread;
    if (!draft) return [];
    const agent = newThread.agent(draft), captain = draft.kind === 'captain', entry = find(draft.projectId);
    return [
      ...(captain ? [] : [{id:'agent', action:'createAgent', value:names[draft.agent], why:agent ? 'on this Mac, with your own plan' : 'in the cloud or on your dock'}]),
      ...(captain ? [] : [environmentField(draft)]),
      {id:'project', label:'space', action:'createProject', value:newThread.place(), why:entry?.repo ?? ''},
      ...(agent || captain ? [] : [{id:'captain', action:'createCaptain', value:draft.captainId ? newThread.captainName(draft.captainId) : 'None, standalone', why:''}]),
      {id:'model', action:'createModel', value:newThread.modelLabel(draft.model, agent ? real.agentState(agent.id)?.models : newThread.models), why:draft.modelWhy},
      ...(agent || captain ? [] : [{id:'size', label:'cloud size', action:'createSize', value:draft.size || 'Project default'}])
    ];
  };
  newThread.problem = () => {
    const {draft} = newThread, entry = find(draft.projectId), agent = newThread.agent(draft);
    if (draft.error) return draft.error;
    if (!agent && !entry?.capy && !draft.projectId.startsWith('capy:')) return {field:'agent', message:'This space has no Capy project. Pick another agent.'};
    if (agent) { const blocked = newThread.agentProblem({projectId:agent.id}); if (blocked) return {field:'agent', message:blocked}; return draft.env.local ? null : {field:'environment', message:'Choose where ' + entry.repo + ' is on this Mac.'}; }
    const {projectId} = draft;
    draft.projectId = entry?.capy ?? projectId.replace('capy:', '');
    try { return real.problem(); } finally { draft.projectId = projectId; }
  };
  newThread.render = () => {
    real.render();
    if (!newThread.active) return;
    newThread.fields().forEach((field, index) => { if (field.warn) $('create-fields').children[index]?.querySelector('.create-why').classList.add('warn'); });
  };
  const folderRows = (draft, entry) => {
    const typed = $('create-query').value.trim(), choose = folder => () => { addFolder(entry, folder); Object.assign(draft, {error:null}); draft.env.local = folder; draft.touched = true; };
    const rows = Object.entries(disk).filter(([folder]) => !entry.folders.includes(folder)).map(([folder, [repo, on]]) => {
      const same = repo === entry.repo;
      return {label:folder, note:same ? repo + ' · ' + on : repo, base:same, current:false, same, apply:choose(folder),
        detail:same ? 'This is ' + entry.name + '’s code.\n\nJetstream remembers the folder for Codex, Claude and Grok in this space. Nothing changes in Capy.' : 'This is different code: ' + repo + '.\n\nPick it only if ' + entry.name + ' should cover both.'};
    }).sort((a, b) => b.same - a.same);
    if (typed && !rows.some(row => row.label.includes(typed))) rows.push({label:typed, note:'not found', base:true, current:false, detail:'There is no folder here on this Mac.', apply() {}, next:() => newThread.pick('environment')});
    return rows;
  };
  newThread.choices = id => {
    const {draft} = newThread, entry = draft && find(draft.projectId), agent = newThread.agent();
    if (id === 'agent') return Object.keys(names).map(key => {
      const info = real.agentState(key), use = () => {
        if (draft.agent === key) return;
        const model = entry?.models[key] ?? null;
        Object.assign(draft, {agent:key, model, modelWhy:model ? 'last used here' : '', touched:true, error:null, ...(key === 'capy' ? {} : {captainId:''})});
      };
      if (key === 'capy') return {label:'Capy', note:entry?.capy || !entry ? 'ready' : 'no Capy project', current:draft.agent === key, detail:entry?.capy || !entry ? 'Runs in Capy, and keeps going if you quit Jetstream.\n\nCan join a Captain’s crew.' : 'No Capy project uses ' + entry.repo + '.\n\nMake one in Capy and Jetstream will offer to add it here.', apply:use};
      const detail = !info ? 'Checking sign-in…' : info.state === 'signed-out' ? 'Not signed in. Run this in a terminal on this Mac:\n\n    ' + info.login + '\n\nYou can still read your ' + names[key] + ' chats.' : info.state === 'missing' ? 'Not installed. Get it from:\n\n    ' + info.install + '\n\nThen sign in with ' + info.login + '.' : 'Signed in as ' + info.account + '.\n\nRuns on this Mac with your own plan. Stops if you quit Jetstream.';
      return {label:names[key], note:{ready:'ready', missing:'not installed', 'signed-out':'signed out'}[info?.state] ?? 'checking', current:draft.agent === key, detail, apply:use, next:() => { if (!draft.env.local && info?.state === 'ready') newThread.pick('environment'); }};
    });
    if (id === 'project') return state.spaces.map(other => ({label:other.name, note:other.id === draft.projectId ? 'current' : '', current:other.id === draft.projectId, detail:other.repo, apply() { if (other.id !== draft.projectId) Object.assign(draft, {projectId:other.id, captainId:'', why:{}, error:null}, draft.kind === 'captain' ? {} : newThread.defaults('thread', other.id)); }}));
    if (id === 'captain') {
      const {projectId} = draft;
      draft.projectId = entry?.capy ?? projectId;
      try { return real.choices(id); } finally { draft.projectId = projectId; }
    }
    if (id !== 'environment') return real.choices(id);
    if (!agent) return [['default', 'Capy default', '', 'Capy picks the machine. That’s a new cloud machine, unless your organization set a dock as its default.\n\nKeeps going if you quit Jetstream.'], ['studio', 'Dock studio', 'online', 'Your own machine, set up in Capy.\n\nCapy can refuse if this project can’t use the dock. Your draft stays.\n\nKeeps going if you quit Jetstream.']]
      .map(([key, label, text, detail]) => ({label, note:text, detail, current:draft.env.capy === key, apply() { draft.env.capy = key; }}));
    if (pickEnvironment.adding || !entry.folders.length) return folderRows(draft, entry);
    const set = value => () => { draft.env.local = value; draft.share = busy(value).length ? value : null; draft.error = null; draft.touched = true; };
    return [
      ...entry.folders.map(folder => ({label:folder, note:branch(folder) + (busy(folder).length ? ' · busy' : ' · free'), current:draft.env.local === folder, detail:'Branch: ' + branch(folder) + '\n\n' + (busy(folder).length ? busyText(folder) + '. Pick it to share the folder: you’d both edit the same files.' : 'No agent is working here now.') + '\n\nStops if you quit Jetstream.', apply:set(folder)})),
      {label:'New worktree', note:'from ' + branch(entry.folders[0]), current:draft.env.local === 'new', detail:'A separate copy of the code on this Mac, with its own branch:\n\n    ' + nextCopy(entry) + '\n\nStarts from ' + branch(entry.folders[0]) + '. Changes you haven’t committed aren’t copied.\n\nStops if you quit Jetstream.', apply:set('new')},
      {label:'Add a folder…', note:'', current:false, detail:'Use another copy of this code on this Mac.', apply() {}, next:() => { pickEnvironment.adding = true; newThread.pick('environment'); }}
    ];
  };
  newThread.pick = async id => {
    const picked = real.pick(id), {picker:open} = newThread;
    if (open && id === 'environment') {
      const {draft} = newThread, entry = find(draft.projectId), local = newThread.agent();
      $('create-picker-title').textContent = open.title = local && (pickEnvironment.adding || !entry.folders.length) ? 'where is ' + entry.repo + ' on this Mac?' : 'environment · ' + names[draft.agent];
      const {closed} = open;
      open.closed = () => { pickEnvironment.adding = false; closed(); };
    }
    return picked;
  };
  newThread.commitPick = () => { const row = newThread.picker?.rows[newThread.picker.index]; real.commitPick(); row?.next?.(); };
  newThread.drawPicker = (...args) => {
    real.drawPicker(...args);
    const {picker:open} = newThread;
    if (open?.rows.some(row => row.note)) [...$('create-results').children].forEach((row, index) => { const {note:text, current} = open.rows[index]; row.lastChild.textContent = [current && open.id !== 'question' ? 'current' : '', text === 'current' ? '' : text].filter(Boolean).join(' · '); });
    if (open?.id === 'environment' && newThread.agent() && (pickEnvironment.adding || !find(newThread.draft.projectId)?.folders.length)) $('create-picker-hint').textContent = 'Type a name or path · ' + $('create-picker-hint').textContent;
  };
  keyHandlers.createEnvironment = () => newThread.pick('environment');
  keyHandlers.newThreadAs = async () => {
    const opened = newThread.open('thread');
    if (!newThread.active) return opened;
    const {draft} = newThread, entry = find(draft.projectId);
    await newThread.pick('agent');
    const other = entry?.other ?? (draft.agent === 'capy' ? 'claude' : entry?.capy ? 'capy' : 'claude'), index = newThread.picker?.rows.findIndex(row => row.label === names[other]) ?? -1;
    if (index >= 0) { newThread.picker.index = index; newThread.drawPicker(); }
    return opened;
  };

  let sending = null;
  newThread.body = draft => {
    sending = draft;
    const model = draft.model ? {model:draft.model} : {}, entry = find(draft.projectId), agent = newThread.agent(draft), capy = entry?.capy ?? draft.projectId.replace('capy:', '');
    if (agent) return {projectId:agent.id, message:draft.text, cwd:draft.env.local === 'new' ? nextCopy(entry) : draft.env.local, ...model};
    if (draft.kind === 'captain') { const [name, ...brief] = draft.text.trim().split('\n'); return {projectId:capy, name:name.trim(), ...(brief.join('\n').trim() ? {brief:brief.join('\n').trim()} : {}), ...model}; }
    return {projectId:capy, message:draft.text, ...(draft.captainId ? {captainId:draft.captainId} : {}), ...(draft.size ? {machineSize:draft.size} : {}), ...model};
  };
  for (const name of ['createConversation', 'createCaptain']) {
    const call = client[name];
    client[name] = async input => {
      const draft = sending, entry = find(draft.projectId), made = await call(input);
      if (newThread.agent(draft)) {
        state.home[made.id] = entry.id;
        if (!entry.folders.includes(input.cwd)) { entry.folders.push(input.cwd); disk[input.cwd] = [entry.repo, input.cwd.split('/').at(-1)]; }
      }
      if (entry && draft.kind === 'thread') {
        if (entry.agent !== draft.agent) Object.assign(entry, {other:entry.agent, agent:draft.agent});
        if (draft.env.local === 'new' && draft.once) draft.env.local = draft.once;
        entry.env = {...draft.env}; entry.models[draft.agent] = draft.model; keep();
      }
      return place({...made, ...(newThread.agent(draft) ? {folder:input.cwd.replace('~', home)} : {})});
    };
  }
  newThread.submit = async follow => {
    const {draft} = newThread, folder = draft?.env?.local;
    if (!newThread.active || newThread.busy || !draft.text.trim() || !newThread.agent(draft) || !folder || folder === 'new' || draft.share === folder || newThread.problem() || draft.text === draft.seed) return real.submit(follow);
    await workTree.refresh(true).catch(() => {});
    if (!busy(folder).length) return real.submit(follow);
    const entry = find(draft.projectId), others = busy(folder), back = () => { if (newThread.active) newThread.focus(); };
    ask(busyText(folder).replace('here', 'in ' + folder), [
      {label:'New worktree', note:'separate copy', current:true, detail:'Work in ' + nextCopy(entry) + ' instead, on a new branch from ' + branch(folder) + '.\n\nChanges you haven’t committed aren’t copied.', apply() { draft.once = folder; draft.env.local = 'new'; newThread.render(); }, next:() => real.submit(follow)},
      {label:'Share the folder', note:'same files', current:false, detail:'Fine for a question. If both agents edit, one can overwrite the other.\n\nWorking here now:\n' + others.map(item => '    ' + agentName(item) + ' · ' + item.title).join('\n'), apply() { draft.share = folder; }, next:() => real.submit(follow)},
      {label:'Cancel', note:'back to your draft', current:false, detail:'Nothing starts. Your draft stays as it is.', apply() {}}
    ], back);
  };

  const restart = scene => {
    say('Starting over…');
    fetch('proposal-' + scene + '.js').catch(() => {}).then(async () => {
      await new Promise(resolve => setTimeout(resolve, 700));
      for (let tries = 0; tries < 40; tries++) { try { if ((await fetch('healthz')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 250)); }
      for (const key of Object.keys(localStorage)) if (!key.startsWith('jetstream.')) localStorage.removeItem(key);
      location.reload();
    });
  };
  keyHandlers.prototypeReset = () => restart('reset'); keyHandlers.prototypeFirst = () => restart('first');
  globalThis.proposal = {state, find, openSpace, poll, settle, shownNeed, disk};
  setTimeout(() => { if (!globalThis.proposalQuiet) say(fresh ? 'Your Capy projects are spaces now. ' + primaryMappingLabel('spaces') + ' switches between them.' : 'Prototype with fake data. To start over: ' + primaryMappingLabel('commands') + ', then type “start over”.'); }, 2500);
})();
