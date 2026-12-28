(() => {
  const mixed = globalThis.proposalMode === 'mixed';
  const names = {capy:'Capy', codex:'Codex', claude:'Claude', grok:'Grok'};
  const spaces = mixed ? [
    {id:'p1', name:'jetstream', folder:'~/code/jetstream', capy:'Jetstream'},
    {id:'p2', name:'harmonize', folder:'~/code/harmonize', capy:'Harmonize'},
    {id:'dotfiles', name:'dotfiles', folder:'~/dotfiles', capy:null},
    {id:'p3', name:'website', folder:null, capy:'Website'}
  ] : [
    ['p1', 'capy', 'jetstream'], ['claude:jetstream', 'claude', 'jetstream', '~/code/jetstream'], ['codex:jetstream', 'codex', 'jetstream', '~/code/jetstream'],
    ['p2', 'capy', 'harmonize'], ['claude:harmonize', 'claude', 'harmonize', '~/code/harmonize'], ['codex:harmonize', 'codex', 'harmonize', '~/code/harmonize'],
    ['grok:dotfiles', 'grok', 'dotfiles', '~/dotfiles'], ['p3', 'capy', 'website']
  ].map(([id, agent, group, folder]) => ({id, agent, group, folder, name:group + ' · ' + names[agent]}));
  const home = mixed ? {codex_focus:'p1', claude_focus:'p1', codex_errors:'p1', codex_board:'p1', claude_docs:'p1', claude_offline:'p2', codex_midi:'p2', grok_tools:'dotfiles'}
    : {codex_focus:'codex:jetstream', codex_errors:'codex:jetstream', codex_board:'codex:jetstream', claude_focus:'claude:jetstream', claude_docs:'claude:jetstream', claude_offline:'claude:harmonize', codex_midi:'codex:harmonize', grok_tools:'grok:dotfiles'};
  const last = mixed ? 'p2' : 'claude:harmonize';
  const node = (tag, className, ...children) => { const element = document.createElement(tag); element.className = className; element.append(...children); return element; };
  const agentName = id => agentFor(id)?.name ?? 'Capy';
  const place = item => agentFor(item?.id) ? (item.id === 'codex_board' ? '~/code/jetstream-board' : spaces.find(space => space.id === home[item.id]).folder) + ' · this Mac' : item?.id === 'jet204' ? 'dock studio' : 'in Capy';
  const asks = {
    codex_focus:{title:'Run a command', detail:'npm test && npm run build && npm run parity-smoke\n\nIn ~/code/jetstream', options:['Allow once', 'Allow for this session', 'Decline'], age:'now'},
    claude_offline:{title:'Change 2 files', detail:'edit src/storage/songs.ts\nadd src/storage/offline.ts\n\n+ export async function saveOffline(song: Song) {\n+   await store.put(song.id, song);\n+ }', options:['Allow once', 'Decline'], age:'2m'},
    har88:{title:'Asks a question', age:'12m'},
    grok_tools:{title:'Run a command', detail:'brew upgrade ripgrep fd neovim\n\nIn ~/dotfiles', options:['Allow once', 'Decline and end the turn'], age:'15m'}
  };
  const remap = data => ({...data, projects:spaces.map(({id, name}) => ({id, name})), threads:data.threads.map(item => ({...item, projectId:home[item.id] ?? item.projectId}))});
  for (const name of ['workspace', 'activity']) { const call = client[name]; client[name] = async (...args) => remap(await call(...args)); }
  projectPicker.replaceChildren(...spaces.map(({id, name}) => new Option(name, id)));
  const items = () => [...workTree.state.data.threads, ...workTree.state.data.captains];
  const inSpace = id => items().filter(item => item.projectId === id);
  const waiting = id => items().filter(item => item.needsYou && (!id || item.projectId === id));

  const drawTree = workTree.render.bind(workTree);
  workTree.render = () => {
    drawTree();
    if (mixed) for (const button of $('threads').querySelectorAll('button[data-kind=thread]')) button.querySelector('.thread-meta').append(node('span', 'agent-tag', agentName(button.dataset.id).toLowerCase()));
  };

  labels.workspaces = 'Workspaces'; labels.needs = 'Needs you · all workspaces';
  const realItems = pickerItems, realPreview = paintPreview, realRender = renderPicker;
  pickerItems = (data, contexts) => {
    if (collection === 'workspaces') return spaces.map(({id}) => {
      const space = spaces.find(entry => entry.id === id), all = inSpace(id), working = all.filter(item => item.status === 'working' && !item.needsYou).length, needs = waiting(id).length;
      return {id, title:space.name, space, note:[id === last ? 'last open' : id === project ? 'you are here' : '', working ? working + ' working' : '', needs ? needs + ' need' + (needs === 1 ? 's' : '') + ' you' : ''].filter(Boolean).join(' · ')};
    }).concat({id:'new', title:'+ New workspace', note:'', space:null});
    if (collection === 'needs') return waiting().sort((a, b) => Object.keys(asks).indexOf(a.id) - Object.keys(asks).indexOf(b.id)).map(item => ({id:item.id, threadId:item.id, title:item.title, ask:asks[item.id],
      note:[spaces.find(space => space.id === item.projectId).name, ...(mixed ? [agentName(item.id)] : []), asks[item.id].age].join(' · ')}));
    return realItems(data, contexts);
  };
  renderPicker = (...args) => {
    realRender(...args);
    if (!['workspaces', 'needs'].includes(collection)) return;
    [...$('picker-list').children].forEach((row, index) => { row.querySelector('.thread-meta').replaceChildren(node('span', '', matches[index].note)); if (collection === 'needs') row.querySelector('.tree-work-slot')?.remove(); });
    if (collection === 'workspaces') [...$('picker-list').children].forEach((row, index) => {
      row.querySelector('.kind-icon')?.remove();
      const {space} = matches[index], name = row.querySelector('.thread-name');
      if (index && matches[index - 1].space?.group !== space?.group) row.classList.add('proposal-first');
      if (space?.agent && !search.value) name.replaceChildren(space.group + ' · ', node('span', 'proposal-agent', names[space.agent]));
    });
    $('preview-meta').textContent = matches[selected]?.note ?? '';
  };
  paintPreview = () => {
    const item = matches[selected], host = $('preview-text');
    if (collection === 'workspaces' && item?.space) {
      const facts = node('dl', 'proposal-facts'), {space} = item;
      const agents = [...new Set(inSpace(item.id).map(entry => agentName(entry.id)))];
      const lines = mixed ? [['Folder', space.folder ?? 'None'], ['Capy project', space.capy ?? 'None'], ['Agents used', agents.join(', ')]]
        : space.folder ? [['Agent', names[space.agent]], ['Folder', space.folder], ['Runs on', 'this Mac'], ['On quit', 'its threads stop']]
        : [['Agent', 'Capy'], ['Project', space.group[0].toUpperCase() + space.group.slice(1)], ['Runs in', 'Capy'], ['On quit', 'its threads keep going']];
      for (const [name, value] of [...lines, ['Threads', String(inSpace(item.id).length)]]) facts.append(node('dt', '', name), node('dd', '', value));
      const first = {p2:'har88', 'claude:harmonize':'claude_offline', 'codex:jetstream':'codex_focus'}[item.id] ?? inSpace(item.id)[0]?.id, open = first ? [first] : [];
      host.replaceChildren(facts, node('p', 'proposal-label', 'Opens to the thread you left'), ...open.map(id => node('div', 'proposal-pane', node('span', '', knownContext(id).title), node('span', '', knownContext(id).needsYou ? 'needs you' : knownContext(id).status))));
      return;
    }
    if (collection === 'needs' && item) {
      const {ask} = item, actions = node('div', 'approval-actions', ...(ask.options ?? []).map((label, index) => node('button', '', index + 1 + '  ' + label)));
      host.replaceChildren(node('p', 'proposal-ask', node('strong', '', agentName(item.id) + ' asks: ' + ask.title)), node('pre', 'proposal-detail', ask.detail ?? knownContext(item.id).ask.text), ...(ask.options ? [actions, node('p', 'proposal-label', 'Ctrl+l, then 1 to ' + ask.options.length + ', answers from here')] : [node('p', 'proposal-label', 'Enter opens the thread to reply')]));
      return;
    }
    realPreview();
  };

  const real = {agent:newThread.agent.bind(newThread), state:newThread.agentState.bind(newThread), fields:newThread.fields.bind(newThread), choices:newThread.choices.bind(newThread), draw:newThread.drawPicker.bind(newThread), render:newThread.render.bind(newThread), label:primaryMappingLabel};
  newThread.agent = (draft = newThread.draft) => draft && providerInfo.agents.find(entry => entry.id === draft.projectId.split(':')[0]);
  newThread.agentState = id => real.state(id.split(':')[0]);
  let making = null;
  primaryMappingLabel = (id, ...rest) => id === 'createName' ? 'Space o n' : real.label(id, ...rest);
  newThread.fields = () => {
    if (making) return [
      {id:'agent', action:'createAgent', value:names[making], why:'every thread here uses it'},
      {id:'folder', action:'createFolder', value:'~/code/harmonize', why:'on this Mac'},
      {id:'name', action:'createName', value:'harmonize', why:'shown as harmonize · ' + names[making]}];
    const list = real.fields().filter(field => !['agent', 'project'].includes(field.id));
    return list.map(field => field.id === 'folder' ? {...field, value:'~/code/jetstream', why:'! 2 threads are working here now: Codex, Claude'} : field.id === 'model' ? {...field, why:'last used in this workspace'} : field);
  };
  newThread.place = () => making ? '' : spaces.find(space => space.id === newThread.draft.projectId)?.name ?? '';
  newThread.render = () => {
    real.render();
    $('create-buffer').classList.toggle('proposal-new-space', Boolean(making));
    for (const why of $('create-fields').querySelectorAll('.create-why')) if (why.textContent.startsWith('!')) why.classList.add('warn');
    if (!making) return;
    $('create-title').textContent = '[new workspace]';
    $('create-submit').textContent = 'Create workspace · ' + real.label('send');
    $('create-submit-back').hidden = true;
    if (!$('create-buffer').querySelector('.proposal-explain')) $('create-editor').after(node('div', 'proposal-explain',
      node('p', '', 'Grok works in this folder, on this Mac, with your own plan. Its threads stop if you quit Jetstream.'),
      node('p', '', 'To use another agent on the same code, make another workspace. They sit next to each other in the list.'),
      node('p', 'warn', 'harmonize · Claude and harmonize · Codex use this folder too. Jetstream warns you before two threads work in it at the same time.')));
  };
  newThread.choices = id => {
    if (id === 'folder' && !making) return [
      {label:'~/code/jetstream', note:'2 threads working', current:true, detail:'All of them change the same files.\n\nOne can overwrite the other’s work. You also can’t tell whose change is whose.', apply() {}},
      {label:'New worktree · ~/code/jetstream-2', note:'separate copy', current:false, detail:'Makes a second working folder for this repository with git worktree, on its own branch.\n\nThe threads can’t overwrite each other. You merge the branch when it’s done.\n\nChanges you haven’t committed in ~/code/jetstream are not copied.', apply() {}},
      {label:'~/code/jetstream-board', note:'worktree, not in use', current:false, detail:'', apply() {}}];
    const rows = real.choices(id);
    if (id !== 'agent') return rows;
    const state = {ready:'ready', missing:'not installed', 'signed-out':'signed out'};
    return rows.map(row => {
      const agent = newThread.agents.find(entry => entry.name === row.label);
      if (!agent) return {...row, current:false, note:'from your projects', detail:'Each Capy project is already a workspace. Make a new project in Capy and it shows up here.'};
      const tail = '\n\nRuns on this Mac with your own plan. Its threads stop if you quit Jetstream.';
      const detail = agent.state === 'signed-out' ? 'Not signed in. Run this in a terminal on this Mac:\n\n    ' + agent.login + '\n\nJetstream checks again when you open this list. You can still read your ' + agent.name + ' chats.'
        : agent.state === 'missing' ? 'Not installed. Get it from:\n\n    ' + agent.install + '\n\nThen sign in with ' + agent.login + '.' : 'Signed in as ' + agent.account + '.';
      return {...row, detail:detail + tail, note:state[agent.state], current:agent.id === making};
    });
  };
  newThread.drawPicker = (...args) => {
    real.draw(...args);
    const {picker} = newThread;
    if (picker?.rows.some(row => row.note)) [...$('create-results').children].forEach((row, index) => { const {note, current} = picker.rows[index]; row.lastChild.textContent = [current ? 'current' : '', note].filter(Boolean).join(' · '); });
    if (making && picker?.id === 'agent') $('create-picker-title').textContent = 'agent for this workspace';
  };

  let split = false;
  const title = (host, item) => {
    host.querySelector('.where')?.remove();
    const spot = place(item);
    host.querySelector('.thread-head>div:last-child').prepend(node('span', 'where', ...(mixed ? [node('b', '', agentName(item.id)), ' · '] : []), split ? node('b', '', spaces.find(space => space.id === item.projectId)?.name ?? '') : spot));
  };
  globalThis.proposal = {
    paint() {
      if (thread) title($('conversation'), thread);
      $('status-context').textContent = spaces.find(space => space.id === project)?.name ?? '';
      $('status-context').classList.add('proposal-space');
      $('status-device').hidden = true; $('status-position').hidden = true;
      $('status-needs')?.remove();
      const badge = node('span', '', '! ' + waiting().length + ' need you · Space n'); badge.id = 'status-needs';
      $('status-connection').before(badge);
      $('notice').textContent = '';
      if ($('create-picker').open) $('pane').hidden = $('status-connection').hidden = true;
      if (making) $('pane').textContent = 'new workspace';
      if (making) $('threads').querySelector('[data-kind=draft]')?.closest('li').remove();
    },
    copyPane() {
      title($('conversation'), thread);
      const divider = node('div', 'proposal-divider');
      const copies = ['conversation', 'composer', 'reply-resize'].map(id => { const copy = $(id).cloneNode(true); copy.classList.remove('workspace-active'); copy.classList.add('proposal-other'); return copy; });
      const scroll = transcript.scrollTop;
      document.querySelector('main').append(divider, ...copies);
      copies[0].querySelector('#transcript').scrollTop = scroll;
    },
    split() { split = true; document.body.classList.add('proposal-split'); },
    newWorkspace(agent) { making = agent; newThread.render(); },
    signedOut() {
      const bar = $('approval');
      bar.replaceChildren(node('strong', '', 'Claude is signed out'), node('span', '', 'Run this in a terminal on this Mac, then send your message:'), node('pre', '', 'claude auth login'));
      bar.hidden = false;
    }
  };
})();
