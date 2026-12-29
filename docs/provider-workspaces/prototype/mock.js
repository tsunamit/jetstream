(() => {
  const names = {capy:'Capy', codex:'Codex', claude:'Claude', grok:'Grok'};
  const spaces = [
    {id:'p1', name:'jetstream', repo:'tsunamit/jetstream', folder:'~/code/jetstream', capy:'Jetstream'},
    {id:'p2', name:'harmonize', repo:'tsunamit/harmonize', folder:'~/code/harmonize', capy:'Harmonize'},
    {id:'dotfiles', name:'dotfiles', repo:'tsunamit/dotfiles', folder:'~/dotfiles', capy:null},
    {id:'p3', name:'website', repo:'tsunamit/website', folder:null, capy:'Website'}
  ];
  const home = {codex_focus:'p1', claude_focus:'p1', codex_errors:'p1', codex_board:'p1', claude_docs:'p1', claude_offline:'p2', codex_midi:'p2', grok_tools:'dotfiles'};
  const last = 'p2', filed = {id:'folder:focus', title:'Focus bugs', threads:['codex_focus', 'claude_focus']};
  const node = (tag, className, ...children) => { const element = document.createElement(tag); element.className = className; element.append(...children); return element; };
  const agentName = id => agentFor(id)?.name ?? 'Capy';
  const place = item => agentFor(item?.id) ? (item.id === 'codex_board' ? '~/code/jetstream-board' : spaces.find(space => space.id === home[item.id]).folder) + ' · this Mac' : item?.id === 'jet204' ? 'dock studio' : '';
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

  const realRows = workTree.state.rows.bind(workTree.state);
  workTree.state.rows = (config, current, ...rest) => {
    const rows = realRows(config, current, ...rest), inside = rows.filter(row => filed.threads.includes(row.item?.id));
    if (!inside.length) return rows;
    const kept = rows.filter(row => !inside.includes(row)), at = kept.findIndex(row => row.section === 'threads') + 1;
    kept.splice(at, 0, {item:{id:filed.id, projectId:'p1', title:filed.title, isProject:true}, depth:0, expanded:true, children:true, count:inside.length}, ...inside.map(row => ({...row, depth:1, parent:filed.id})));
    return kept;
  };
  const drawTree = workTree.render.bind(workTree);
  workTree.render = () => {
    drawTree();
    for (const button of $('threads').querySelectorAll('button[data-kind=thread]')) {
      const item = knownContext(button.dataset.id);
      if (item && !item.parentId) button.querySelector('.thread-meta').append(node('span', 'agent-tag', agentName(item.id).toLowerCase()));
    }
  };

  labels.workspaces = 'Spaces'; labels.needs = 'Needs you · all spaces';
  const realItems = pickerItems, realPreview = paintPreview, realRender = renderPicker;
  pickerItems = (data, contexts) => {
    if (collection === 'workspaces') return spaces.map(space => {
      const {id} = space, working = inSpace(id).filter(item => item.status === 'working' && !item.needsYou).length, needs = waiting(id).length;
      return {id, title:space.name, space, note:[id === last ? 'last open' : id === project ? 'you are here' : '', working ? working + ' working' : '', needs ? needs + ' need' + (needs === 1 ? 's' : '') + ' you' : ''].filter(Boolean).join(' · ')};
    }).concat({id:'new', title:'+ New space from a folder', note:'', space:null});
    if (collection === 'needs') return waiting().sort((a, b) => Object.keys(asks).indexOf(a.id) - Object.keys(asks).indexOf(b.id)).map(item => ({id:item.id, threadId:item.id, title:item.title, ask:asks[item.id],
      note:[spaces.find(space => space.id === item.projectId).name, agentName(item.id), asks[item.id].age].join(' · ')}));
    return realItems(data, contexts);
  };
  renderPicker = (...args) => {
    realRender(...args);
    if (!['workspaces', 'needs'].includes(collection)) return;
    [...$('picker-list').children].forEach((row, index) => {
      row.querySelector('.thread-meta').replaceChildren(node('span', '', matches[index].note));
      row.querySelector(collection === 'needs' ? '.tree-work-slot' : '.kind-icon')?.remove();
      if (collection === 'workspaces' && !matches[index].space) row.classList.add('proposal-first');
    });
    $('preview-meta').textContent = matches[selected]?.note ?? '';
  };
  paintPreview = () => {
    const item = matches[selected], host = $('preview-text');
    if (collection === 'workspaces' && item?.space) {
      const facts = node('dl', 'proposal-facts'), {space} = item, all = inSpace(item.id);
      const count = name => all.filter(entry => agentName(entry.id) === name).length;
      const lines = [['Code', space.repo], ['Capy project', space.capy ?? 'None'], ['On this Mac', space.folder ?? 'No folder yet'], ['Threads', Object.values(names).filter(count).map(name => count(name) + ' ' + name).join(', ')]];
      for (const [name, value] of lines) facts.append(node('dt', '', name), node('dd', '', value));
      const open = {p1:'codex_focus', p2:'har88'}[item.id] ?? all[0]?.id;
      host.replaceChildren(facts, node('p', 'proposal-label', 'Opens to the thread you left'), node('div', 'proposal-pane', node('span', '', knownContext(open).title), node('span', '', knownContext(open).needsYou ? 'needs you' : knownContext(open).status)));
      return;
    }
    if (collection === 'needs' && item) {
      const {ask} = item, actions = node('div', 'approval-actions', ...(ask.options ?? []).map((label, index) => node('button', '', index + 1 + '  ' + label)));
      host.replaceChildren(node('p', 'proposal-ask', node('strong', '', agentName(item.id) + ' asks: ' + ask.title)), node('pre', 'proposal-detail', ask.detail ?? knownContext(item.id).ask.text), ...(ask.options ? [actions, node('p', 'proposal-label', 'Ctrl+l, then 1 to ' + ask.options.length + ', answers from here')] : [node('p', 'proposal-label', 'Enter opens the thread to reply')]));
      return;
    }
    realPreview();
  };

  const real = {state:newThread.agentState.bind(newThread), fields:newThread.fields.bind(newThread), choices:newThread.choices.bind(newThread), draw:newThread.drawPicker.bind(newThread), render:newThread.render.bind(newThread), label:primaryMappingLabel};
  let agent = null, form = null;
  newThread.agent = draft => providerInfo.agents.find(entry => entry.id === agent);
  newThread.agentState = id => real.state(names[id] ? id : agent);
  primaryMappingLabel = (id, ...rest) => id.startsWith('Space ') || !id ? id : real.label(id, ...rest);
  const forms = {
    capy:{title:'[space] website', submit:'Save space', fields:[
      {id:'name', action:'Space o n', value:'website', why:''},
      {id:'code', action:'', value:'tsunamit/website', why:'from the Capy project'},
      {id:'Capy', action:'', value:'Website', why:'1 thread'},
      {id:'folder', action:'Space o f', value:'Not set', why:'Codex, Claude and Grok need one'}],
      text:['Jetstream made this space from your Capy project. Capy threads work here now.',
        'To use Codex, Claude or Grok too, choose where this code is on this Mac. Jetstream checks that the folder’s git remote is tsunamit/website.',
        'Changes here stay in Jetstream. Your Capy project doesn’t change.']},
    folder:{title:'[new space]', submit:'Create space', fields:[
      {id:'folder', action:'Space o f', value:'~/code/synth', why:'on this Mac'},
      {id:'code', action:'', value:'tsunamit/synth', why:'from the git remote'},
      {id:'name', action:'Space o n', value:'synth', why:''},
      {id:'Capy', action:'', value:'None', why:'no Capy project uses this code'}],
      text:['No space has this code yet, so this makes a new one. Codex, Claude and Grok can work here right away.',
        'To use Capy here, make a project for tsunamit/synth in Capy. It joins this space by itself.']}
  };
  newThread.fields = () => {
    if (form) return forms[form].fields;
    const why = agent ? 'on this Mac, with your own plan' : 'runs in Capy';
    const environment = {id:'environment', action:'Space o e', value:agent ? '~/code/jetstream · this Mac' : 'New cloud machine', why:agent ? '! 2 threads are working here now: Codex, Claude' : 'keeps going if you quit Jetstream'};
    return real.fields().filter(field => field.id !== 'folder' && field.id !== 'project').flatMap(field => field.id === 'agent' ? [{...field, why}, environment] : field.id === 'model' ? [{...field, why:'last used in this space'}] : [field]);
  };
  newThread.place = () => form ? '' : spaces.find(space => space.id === newThread.draft.projectId)?.name ?? '';
  newThread.render = () => {
    real.render();
    $('create-buffer').classList.toggle('proposal-new-space', Boolean(form));
    for (const why of $('create-fields').querySelectorAll('.create-why')) if (why.textContent.startsWith('!')) why.classList.add('warn');
    if (!form) return;
    $('create-title').textContent = forms[form].title;
    $('create-submit').textContent = forms[form].submit + ' · ' + real.label('send');
    $('create-submit-back').hidden = true; $('create-error').textContent = '';
    if (!$('create-buffer').querySelector('.proposal-explain')) $('create-editor').after(node('div', 'proposal-explain', ...forms[form].text.map(text => node('p', '', text))));
  };
  newThread.choices = id => {
    if (id === 'environment') return agent ? [
      {label:'~/code/jetstream', note:'2 threads working', current:true, detail:'Your own copy of the code, on this Mac.\n\nCodex and Claude are already working here. One can overwrite the other’s work.\n\nStops if you quit Jetstream.', apply() {}},
      {label:'New worktree', note:'separate copy', current:false, detail:'A second copy of the code on this Mac, with its own branch:\n\n    ~/code/jetstream-2\n\nOther threads can’t overwrite it. You merge the branch when it’s done.\n\nChanges you haven’t committed are not copied.\n\nStops if you quit Jetstream.', apply() {}},
      {label:'~/code/jetstream-board', note:'worktree, not in use', current:false, detail:'', apply() {}},
      {label:'Another folder…', note:'same code only', current:false, detail:'', apply() {}}]
      : [
      {label:'New cloud machine', note:'', current:true, detail:'A fresh machine in Capy, with this project’s code and setup.\n\nKeeps going if you quit Jetstream.', apply() {}},
      {label:'Dock studio', note:'online', current:false, detail:'Your organization’s own machine, set up in Capy.\n\nCapy refuses if this project can’t use the dock. Your draft stays.\n\nKeeps going if you quit Jetstream.', apply() {}}];
    const rows = real.choices(id);
    if (id !== 'agent') return rows;
    const state = {ready:'ready', missing:'not installed', 'signed-out':'signed out'};
    return rows.map(row => {
      const entry = newThread.agents.find(item => item.name === row.label);
      if (!entry) return {...row, current:!agent, note:'ready', detail:'Runs in Capy. Can lead other threads with a Captain.'};
      const detail = entry.state === 'signed-out' ? 'Not signed in. Run this in a terminal on this Mac:\n\n    ' + entry.login + '\n\nJetstream checks again when you open this list. You can still read your ' + entry.name + ' chats.'
        : entry.state === 'missing' ? 'Not installed. Get it from:\n\n    ' + entry.install + '\n\nThen sign in with ' + entry.login + '.' : 'Signed in as ' + entry.account + '.';
      return {...row, detail:detail + '\n\nRuns on this Mac with your own plan.', note:state[entry.state], current:entry.id === agent};
    });
  };
  newThread.drawPicker = (...args) => {
    real.draw(...args);
    const {picker} = newThread;
    if (picker?.rows.some(row => row.note)) [...$('create-results').children].forEach((row, index) => { const {note, current} = picker.rows[index]; row.lastChild.textContent = [current ? 'current' : '', note].filter(Boolean).join(' · '); });
    if (picker?.id === 'environment') $('create-picker-title').textContent = 'environment · ' + (names[agent] ?? 'Capy');
  };

  globalThis.proposal = {
    paint() {
      if (thread) {
        $('conversation').querySelector('.where')?.remove();
        const spot = place(thread);
        $('conversation').querySelector('.thread-head>div:last-child').prepend(node('span', 'where', node('b', '', agentName(thread.id)), spot ? ' · ' + spot : ''));
      }
      $('status-context').textContent = spaces.find(space => space.id === project)?.name ?? '';
      $('status-context').classList.add('proposal-space');
      $('status-device').hidden = true; $('status-position').hidden = true;
      $('status-needs')?.remove();
      const badge = node('span', '', '! ' + waiting().length + ' need you · Space n'); badge.id = 'status-needs';
      $('status-connection').before(badge);
      $('notice').textContent = '';
      if ($('create-picker').open) $('pane').hidden = $('status-connection').hidden = true;
      if (form) { $('pane').textContent = 'space'; $('threads').querySelector('[data-kind=draft]')?.closest('li').remove(); }
    },
    pickAgent(id) { agent = id; newThread.render(); },
    space(kind) { form = kind; newThread.render(); }
  };
})();
