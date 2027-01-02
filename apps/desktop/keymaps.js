(function (root) {
  const actions = {
    openConfig: ['Open settings config in editor', 'navigation', []],
    reloadConfig: ['Reload settings config', 'navigation', []],
    localFind: ['Window: find local text', 'localWindow', ['/']],
    localNextMatch: ['Window: next local match', 'localMatch', ['n']],
    localPreviousMatch: ['Window: previous local match', 'localMatch', ['N']],
    workActivity: ['Task board', 'navigation', ['<leader>k']],
    attentionList: ['Attention list', 'navigation', ['<leader>q']],
    conversationModel: ['Model for next message', 'navigation', ['<leader>tm']],
    centralSearch: ['Search captains and threads', 'navigation', ['<leader>pf']],
    commands: ['Commands for current window', 'navigation', ['<leader>pp']],
    toggleSidebar: ['Show / hide sidebar', 'navigation', ['<leader>e']],
    toggleToolActivity: ['Show / hide public tool activity', 'navigation', ['<leader>vt']],
    chatLayout: ['Chat layout: next', 'navigation', ['<leader>vl']],
    readerWidth: ['Limit reader width: on / off', 'navigation', ['<leader>vw']],
    changelog: ['Changelog', 'navigation', ['<leader>vc']],
    pulls: ['Pull requests: open list', 'navigation', ['<leader>vp']],
    usage: ['Usage: subscriptions, cloud and devices', 'navigation', ['<leader>vu']],
    settingsFile: ['Settings file: edit with Vim keys', 'navigation', ['<leader>vf']],
    appSettings: ['Settings: theme, font, spacing, chat layout and sounds', 'navigation', ['<leader>vs']],
    connection: ['Connection: Mock or Live, and API key', 'navigation', []],
    yankSystem: ['Yank to system clipboard', 'navigation', ['<leader>y']],
    reloadThread: ['Reload thread', 'navigation', ['<leader>tr']],
    approval: ['Answer the request from the agent', 'navigation', ['<leader>g']],
    outbox: ['Unsent messages: unsend, edit, retry', 'navigation', ['<leader>u']],
    newThread: ['New thread', 'navigation', ['<leader>tn']],
    newCaptain: ['New Captain', 'navigation', ['<leader>tc']],
    newThreadHere: ['New thread at tree cursor', 'navigator', ['a']],
    newCaptainHere: ['New Captain in this project', 'navigator', ['A']],
    createAgent: ['New draft: agent', 'createNormal', ['<leader>oa']],
    createFolder: ['New draft: folder', 'createNormal', ['<leader>of']],
    createProject: ['New draft: project', 'createNormal', ['<leader>op']],
    createCaptain: ['New draft: Captain', 'createNormal', ['<leader>oc']],
    createModel: ['New draft: model', 'createNormal', ['<leader>om']],
    createSize: ['New draft: cloud size', 'createNormal', ['<leader>os']],
    back: ['Back through views', 'navigation', ['<C-o>', '<A-Left>']],
    forward: ['Forward through views', 'navigation', ['<C-i>', '<A-Right>']],
    switchPane: ['Cycle windows', 'navigation', ['gt', 'gT', '<leader>ww']],
    navigator: ['Legacy: focus navigator', 'navigation', []],
    resetLayout:['Reset pane sizes','navigation',[]],
    conversation: ['Legacy: focus conversation', 'navigation', []],
    windowLeft: ['Window: left', 'windows', ['<leader>wh','<C-w>h','<C-h>']],
    windowDown: ['Window: down to reply', 'windows', ['<leader>wj','<C-w>j','<C-j>']],
    windowUp: ['Window: up to chat, then subthreads', 'windows', ['<leader>wk','<C-w>k','<C-k>']],
    windowRight: ['Window: right', 'windows', ['<leader>wl','<C-w>l','<C-l>']],
    down: ['Next thread', 'navigator', ['j', '<Down>', '<C-n>']],
    navigatorHalfDown:['Navigator: half-page down','navigator',['<C-d>']], navigatorHalfUp:['Navigator: half-page up','navigator',['<C-u>']],
    up: ['Previous thread', 'navigator', ['k', '<Up>', '<C-p>']],
    reply: ['Focus reply (Insert)', 'navigation', ['i', 'o', 'a']],
    help: ['Show shortcuts', 'navigation', ['?']],
    markRead: ['Mark thread read (loaded tail)', 'navigation', ['<leader>mr']],
    markUnread: ['Mark thread unread', 'navigation', ['<leader>mu']],
    settings: ['Keymaps settings', 'navigation', ['<leader>,']],
    resultsGlobal: ['Quick opener (including from reply)', 'global', ['<D-S-k>']],
    threads: ['Recent by your last message · all', 'navigation', ['<leader>rt']],
    captains: ['Recent by your last message · captains', 'navigation', ['<leader>rc']],
    views: ['View stack', 'navigation', ['<leader>rv']],
    notifications: ['Notifications: open list', 'navigation', ['<leader>rn']],
    notificationOpen: ['Notifications: open newest unseen', 'navigation', ['<leader>ro']],
    notificationClear: ['Notifications: clear banners', 'navigation', ['<leader>rx']],
    running: ['Running picker', 'navigation', ['<leader>rr']],
    needs: ['Needs me picker', 'navigation', ['<leader>n']],
    results: ['Recently done turns · results (demo)', 'navigation', ['<leader>rd']],
    pins: ['Marks: open list', 'navigation', ['<leader>h']],
    pin: ['Marks: add thread', 'navigation', ['<leader>a']],
    pin1: ['Marks: jump to 1', 'navigation', ['<leader>1']],
    pin2: ['Marks: jump to 2', 'navigation', ['<leader>2']],
    pin3: ['Marks: jump to 3', 'navigation', ['<leader>3']],
    pin4: ['Marks: jump to 4', 'navigation', ['<leader>4']],
    normal: ['Reply: enter composer normal', 'composer', ['<Esc>', 'jk']],
    send: ['Queue reply', 'composer', ['<C-Enter>']],
    pickerNext: ['Next picker result', 'picker', ['<Down>', '<C-n>']],
    pickerPrevious: ['Previous picker result', 'picker', ['<Up>', '<C-p>']],
    pickerHelp: ['Picker: switch or show keys', 'picker', ['<C-/>']],
    pickerBrowseHelp: ['Picker browse: switch or show keys', 'pickerBrowse', ['?']],
    pickerCollectionNext: ['Picker: next collection', 'picker', ['<C-PageDown>']],
    pickerCollectionPrevious: ['Picker: previous collection', 'picker', ['<C-PageUp>']],
    pickerHalfDown:['Picker: half-page down','picker',['<C-d>']], pickerHalfUp:['Picker: half-page up','picker',['<C-u>']],
    pickerOpen: ['Open picker result (search focus)', 'picker', ['<Enter>']]
  };
  Object.assign(actions, {
    chatReference:['Chat: open reference','chat',['gd']],
    chatHalfDown:['Chat: half-page down','chat',['<C-d>']], chatHalfUp:['Chat: half-page up','chat',['<C-u>']],
    chatLeft:['Chat: previous character','chat',['h']], chatRight:['Chat: next character','chat',['l']],
    chatDown:['Chat: next logical line','chat',['j']], chatUp:['Chat: previous logical line','chat',['k']],
    chatWord:['Chat: next word','chat',['w']], chatBackWord:['Chat: previous word','chat',['b']],
    chatStart:['Chat: line start','chat',['0']], chatEnd:['Chat: line end','chat',['$']],
    chatFirst:['Chat: first character','chat',['gg']], chatLast:['Chat: last character','chat',['G']],
    chatPreviousMessage:['Chat: previous message','chat',['{','[n']], chatNextMessage:['Chat: next message','chat',['}',']n']],
    chatFold:['Chat: toggle tool output','chat',['<leader>cz','za']],
    chatFoldOpen:['Chat: expand tool output','chat',['zo']], chatFoldClose:['Chat: collapse tool output','chat',['zc']],
    chatFoldOpenAll:['Chat: expand all tool output','chat',['zR']], chatFoldCloseAll:['Chat: collapse all tool output','chat',['zM']],
    chatMenu:['Chat: message actions','chat',['m']],
    chatFollow:['Chat: follow latest output','chat',['<leader>cf']],
    chatVisual:['Chat: character visual selection','chat',['v']], chatVisualLine:['Chat: line visual selection','chat',['V']],
    chatYank:['Chat: yank selection','chat',['y']], chatPaste:['Chat: paste yank into reply','chat',['p']], chatCancel:['Chat: cancel visual selection','chat',['<Esc>']],
    chatSearch:['Chat: search text','chat',['/']], chatNextMatch:['Chat: next match','chat',['n']], chatPreviousMatch:['Chat: previous match','chat',['N']],
    chatActivate:['Chat: open current tool output / image / diagram source','chat',['<Enter>']],
    draftLeft:['Draft: previous character','composerNormal',['h']], draftRight:['Draft: next character','composerNormal',['l']],
    draftDown:['Draft: next line','composerNormal',['j']], draftUp:['Draft: previous line','composerNormal',['k']],
    draftWord:['Draft: next word','composerNormal',['w']], draftBackWord:['Draft: previous word','composerNormal',['b']],
    draftStart:['Draft: line start','composerNormal',['0']], draftEnd:['Draft: line end','composerNormal',['$']],
    draftFirst:['Draft: first character','composerNormal',['gg']], draftLast:['Draft: last character','composerNormal',['G']],
    draftAppend:['Draft: insert after cursor','composerNormal',['a']], draftDelete:['Draft: delete character','composerNormal',['x']],
    draftDeleteLine:['Draft: delete line','composerNormal',['dd']], draftDeleteWord:['Draft: delete word','composerNormal',['dw']],
    draftYankLine:['Draft: yank line','composerNormal',['yy']], draftPaste:['Draft: paste local yank after cursor','composerNormal',['p']],
    draftUndo:['Draft: undo last normal edit','composerNormal',['u']],
    draftExit:['Draft: cancel selection (keep focus)','composerNormal',['<Esc>']]
  });
  for (const prefix of ['chat','draft']) {
    actions[prefix + 'Down'][2].push('<Down>', '<C-n>');
    actions[prefix + 'Up'][2].push('<Up>', '<C-p>');
  }
  for (const [id,action] of Object.entries(actions)) if(id.startsWith('draft')) action[2]=[];
  for (const [prefix,scope] of [['navigator','navigator'],['chat','chat'],['crew','crew'],['pickerBrowse','pickerBrowse']]) {
    for (const [suffix,label,keys] of [
      ['First','first loaded item',['gg']],['Last','last loaded item',['G']],
      ['PageDown','page down',['<C-f>']],['PageUp','page up',['<C-b>']],
      ['Find',prefix==='chat'?'search loaded text':'filter items',['/']]
    ]) if (!(prefix==='chat' && ['First','Last','Find'].includes(suffix) || prefix==='crew' && suffix==='Find')) actions[prefix+suffix]=[(prefix==='crew'?'Subthreads':prefix)+': '+label,scope,keys];
  }
  Object.assign(actions,{
    crewDown:['Subthreads: next','crew',['j','<Down>','<C-n>']], crewUp:['Subthreads: previous','crew',['k','<Up>','<C-p>']],
    crewHalfDown:['Subthreads: half-page down','crew',['<C-d>']], crewHalfUp:['Subthreads: half-page up','crew',['<C-u>']],
    crewOpen:['Subthreads: open','crew',['<Enter>','gd']], crewFold:['Subthreads: fold / unfold','crew',['za']],
    navigatorCollapse:['Navigator: collapse / parent','navigator',['h','<Left>']],
    navigatorExpand:['Navigator: expand','navigator',['l','<Right>']],
    treeMenu:['Tree: open action menu','navigator',['m']],
    treePin:['Tree: pin / unpin','navigator',['p']],
    treeMoveDown:['Tree: move down','navigator',['J']],
    treeMoveUp:['Tree: move up','navigator',['K']],
    treeArchive:['Tree: archive / unarchive','navigator',['d']],
    treeUndo:['Tree: undo last change','navigator',['u']],
    treeRename:['Tree: rename','navigator',['r']],
    treeSelect:['Tree: select row and move on','navigator',['v']],
    treeAssign:['Tree: assign to captain','navigator',['c']],
    treeBoard:['Tree: move to task board column','navigator',['b']],
    treeLeave:['Tree: move out of captain','navigator',['C']],
    treeSource:['Tree: open in source app','navigator',['gx']],
    treeStop:['Tree: stop agent','navigator',['s']],
    treeCopyLink:['Tree: yank link','navigator',['y']],
    treeSort:['Tree: change sort','navigator',['S']],
    treeArchived:['Tree: show / hide archived','navigator',['H']],
    treeExpandAll:['Tree: expand all','navigator',['E']],
    treeCollapseAll:['Tree: collapse all','navigator',['W']],
    treeHints:['Tree: show / hide key hints','navigator',[]],
    pickerBrowseNext:['Picker browse: next row','pickerBrowse',['j']],
    pickerBrowsePrevious:['Picker browse: previous row','pickerBrowse',['k']],
    pickerBrowseMode:['Picker: browse results','picker',['<C-g>']],
    pickerBrowseQuery:['Picker browse: edit query','pickerBrowse',['i']],
    pickerPreviewFocus:['Picker: focus preview','picker',['<C-l>']],
    pickerPreviewDown:['Picker preview: scroll down','pickerPreview',['j','<Down>']],
    pickerPreviewUp:['Picker preview: scroll up','pickerPreview',['k','<Up>']],
    pickerPreviewHalfDown:['Picker preview: half page down','pickerPreview',['<C-d>']],
    pickerPreviewHalfUp:['Picker preview: half page up','pickerPreview',['<C-u>']],
    pickerPreviewPageDown:['Picker preview: page down','pickerPreview',['<C-f>','<PageDown>']],
    pickerPreviewPageUp:['Picker preview: page up','pickerPreview',['<C-b>','<PageUp>']],
    pickerPreviewFirst:['Picker preview: top of loaded chat','pickerPreview',['gg','<Home>']],
    pickerPreviewLast:['Picker preview: end','pickerPreview',['G','<End>']],
    pickerPreviewLeave:['Picker preview: back to list','pickerPreview',['<C-h>']],
    pickerPreviewFind:['Picker preview: edit query','pickerPreview',['/','i']],
    pickerPreviewOpen:['Picker preview: open result','pickerPreview',['<Enter>']],
    pickerPreviewHelp:['Picker preview: switch or show keys','pickerPreview',['?']],
    markCut:['Marks list: cut','pickerBrowse',['dd']],
    markPaste:['Marks list: paste below','pickerBrowse',['p']],
    markPasteAbove:['Marks list: paste above','pickerBrowse',['P']],
    markMoveDown:['Marks list: move down','pickerBrowse',['J']],
    markMoveUp:['Marks list: move up','pickerBrowse',['K']],
    markUndo:['Marks list: undo','pickerBrowse',['u']],
    chatLoadOlder:['Chat: load earlier page','chat',['[m']],
    chatLoadNewer:['Chat: load newer page','chat',[']m']]
  });
  Object.assign(actions,{
    fieldDown:['New draft: next option','createFields',['j','<Down>']],
    fieldUp:['New draft: previous option','createFields',['k','<Up>']],
    fieldOpen:['New draft: change option','createFields',['l']],
    fieldReset:['New draft: reset option','createFields',['x']],
    taskLeft:['Task board: previous column','taskBoard',['h','<Left>']],
    taskRight:['Task board: next column','taskBoard',['l','<Right>']],
    taskDown:['Task board: next thread','taskBoard',['j','<Down>']],
    taskUp:['Task board: previous thread','taskBoard',['k','<Up>']],
    taskFirst:['Task board: first thread','taskBoard',['g','<Home>']],
    taskLast:['Task board: last thread','taskBoard',['G','<End>']],
    taskHalfDown:['Task board: half-page down','taskBoard',['<C-d>']],
    taskHalfUp:['Task board: half-page up','taskBoard',['<C-u>']],
    taskFirstColumn:['Task board: first column','taskBoard',['0']],
    taskLastColumn:['Task board: last column','taskBoard',['$']],
    taskMoveLeft:['Task board: move thread to previous column','taskBoard',['H','<S-Left>']],
    taskMoveRight:['Task board: move thread to next column','taskBoard',['L','<S-Right>']],
    taskMoveDown:['Task board: move thread down','taskBoard',['J','<S-Down>']],
    taskMoveUp:['Task board: move thread up','taskBoard',['K','<S-Up>']],
    taskUndo:['Task board: undo','taskBoard',['u']],
    taskAddColumn:['Task board: add column','taskBoard',['a']],
    taskRenameColumn:['Task board: rename column','taskBoard',['r']],
    taskRemoveColumn:['Task board: remove column','taskBoard',['D']],
    taskOpen:['Task board: open thread','taskBoard',['<Enter>']],
    taskClose:['Task board: close','taskBoard',['q']],
    attentionPreviousLens:['Attention list: previous lens','attentionList',['h','<Left>']],
    attentionNextLens:['Attention list: next lens','attentionList',['l','<Right>']],
    attentionDown:['Attention list: next row','attentionList',['j','<Down>']],
    attentionUp:['Attention list: previous row','attentionList',['k','<Up>']],
    attentionFirst:['Attention list: first row','attentionList',['<Home>']],
    attentionLast:['Attention list: last row','attentionList',['<End>']],
    attentionScrollLeft:['Attention list: scroll left','attentionList',['<S-Left>']],
    attentionScrollRight:['Attention list: scroll right','attentionList',['<S-Right>']],
    attentionOpen:['Attention list: open','attentionList',['<Enter>']],
    usageDown:['Usage: scroll down','usage',['j','<Down>']],
    usageUp:['Usage: scroll up','usage',['k','<Up>']],
    usageFirst:['Usage: top','usage',['g','<Home>']],
    usageLast:['Usage: bottom','usage',['G','<End>']],
    usageRefresh:['Usage: refresh','usage',['r']],
    changelogDown:['Changelog: next change','changelog',['j','<Down>']],
    changelogUp:['Changelog: previous change','changelog',['k','<Up>']],
    changelogFirst:['Changelog: first change','changelog',['g','<Home>']],
    changelogLast:['Changelog: last change','changelog',['G','<End>']],
    changelogOpen:['Changelog: open commit','changelog',['<Enter>']],
    pullListDown:['Pull requests: next','pullList',['j','<Down>','<C-n>']],
    pullListUp:['Pull requests: previous','pullList',['k','<Up>','<C-p>']],
    pullListFirst:['Pull requests: first','pullList',['gg','<Home>']],
    pullListLast:['Pull requests: last','pullList',['G','<End>']],
    pullListHalfDown:['Pull requests: half page down','pullList',['<C-d>']],
    pullListHalfUp:['Pull requests: half page up','pullList',['<C-u>']],
    pullListOpen:['Pull requests: open diff','pullList',['<Enter>','l']],
    pullListCaptain:['Pull requests: switch between this thread and its Captain','pullList',['c']],
    pullListAll:['Pull requests: switch between linked and all open','pullList',['a']],
    pullListFind:['Pull requests: find','pullList',['/']],
    pullListNextMatch:['Pull requests: next match','pullList',['n']],
    pullListPreviousMatch:['Pull requests: previous match','pullList',['N']],
    pullListRefresh:['Pull requests: refresh','pullList',['r']],
    pullListHelp:['Pull requests: show or hide keys','pullList',['?']],
    pullListClose:['Pull requests: close','pullList',['q']],
    diffDown:['Diff: down','pullDiff',['j','<Down>','<C-n>']],
    diffUp:['Diff: up','pullDiff',['k','<Up>','<C-p>']],
    diffFirst:['Diff: first line','pullDiff',['gg','<Home>']],
    diffLast:['Diff: last line','pullDiff',['G','<End>']],
    diffHalfDown:['Diff: half page down','pullDiff',['<C-d>']],
    diffHalfUp:['Diff: half page up','pullDiff',['<C-u>']],
    diffPageDown:['Diff: page down','pullDiff',['<C-f>','<PageDown>']],
    diffPageUp:['Diff: page up','pullDiff',['<C-b>','<PageUp>']],
    diffNextChange:['Diff: next hunk','pullDiff',[']c']],
    diffPreviousChange:['Diff: previous hunk','pullDiff',['[c']],
    diffNextFile:['Diff: next file','pullDiff',[']f']],
    diffPreviousFile:['Diff: previous file','pullDiff',['[f']],
    diffOpen:['Diff: open file, or open and close a fold','pullDiff',['<Enter>']],
    diffFold:['Diff: toggle fold','pullDiff',['za']],
    diffFoldOpen:['Diff: open fold','pullDiff',['zo']],
    diffFoldClose:['Diff: close fold','pullDiff',['zc']],
    diffFoldOpenAll:['Diff: open all folds','pullDiff',['zR']],
    diffFoldCloseAll:['Diff: close all folds','pullDiff',['zM']],
    diffNextView:['Diff: next view, same place','pullDiff',['v']],
    diffPanes:['Diff: two panes view','pullDiff',['g1']],
    diffScroll:['Diff: one scroll view','pullDiff',['g2']],
    diffSplit:['Diff: side by side view','pullDiff',['g3']],
    diffFind:['Diff: find','pullDiff',['/']],
    diffNextMatch:['Diff: next match','pullDiff',['n']],
    diffPreviousMatch:['Diff: previous match','pullDiff',['N']],
    diffLines:['Diff: select lines','pullDiff',['V']],
    diffRight:['Diff: scroll right','pullDiff',['zl','<Right>']],
    diffLeft:['Diff: scroll left','pullDiff',['zh','<Left>']],
    diffStart:['Diff: scroll to line start','pullDiff',['0']],
    diffCenter:['Diff: cursor line to middle','pullDiff',['zz']],
    diffTop:['Diff: cursor line to top','pullDiff',['zt']],
    diffBottom:['Diff: cursor line to bottom','pullDiff',['zb']],
    diffHelp:['Diff: show or hide keys','pullDiff',['?']],
    diffClose:['Diff: back to pull requests','pullDiff',['q']]
  });
  const views = ['createFields','taskBoard','attentionList','usage','changelog','pullList','pullDiff'];
  actions.chatFirst[0]='Chat: first loaded character';actions.chatLast[0]='Chat: last loaded character';
  const named = {Space:' ', Esc:'Escape', Enter:'Enter', Left:'ArrowLeft', Right:'ArrowRight', Up:'ArrowUp', Down:'ArrowDown', Backspace:'Backspace', Delete:'Delete', Home:'Home', End:'End', PageUp:'PageUp', PageDown:'PageDown'};
  const defaults = mac => ({version:3, leader:'<Space>', timeout:900, mappings:{...(mac ? {send:['<C-Enter>', '<M-Enter>']} : {})}});
  const fallback = (id,mac=false) => id === 'resultsGlobal' && mac ? ['<D-k>'] : actions[id][2];
  function migrate(saved, mac = false) {
    if (![1,2].includes(saved?.version)) { try {compile(saved,mac);} catch(cause) {const error=Error(cause.message+' Your file was not changed. Open Keymaps to repair.'); error.config=saved; throw error;} return saved; }
    if (!saved.mappings || Array.isArray(saved.mappings) || typeof saved.mappings !== 'object') throw Error('Mappings must be an object.');
    const config = {...saved, version:3, mappings:{...saved.mappings}};
    if (saved.version === 1) for (const [id, old] of Object.entries({threads:'<leader>t', running:'<leader>r', results:'<leader>u', down:'j', up:'k', chatDown:'j', chatUp:'k', draftDown:'j', draftUp:'k'})) {
      if (JSON.stringify(config.mappings[id]) === JSON.stringify([old])) delete config.mappings[id];
    }
    for (const [id, old] of Object.entries({navigator:['<C-w>h'],conversation:['<C-w>l'],switchPane:['gt','gT'],normal:['<Esc>']})) {
      if (JSON.stringify(config.mappings[id]) === JSON.stringify(old)) delete config.mappings[id];
    }
    if (!mac && ['<D-k>','<C-k>'].some(old => JSON.stringify(config.mappings.resultsGlobal) === JSON.stringify([old]))) delete config.mappings.resultsGlobal;
    try { compile(config, mac); }
    catch (cause) {
      const error = Error('Shortcut migration blocked: ' + cause.message + ' Your file was not changed. Open Keymaps; your mappings are loaded there for repair. Remap the conflicting action, then Save keymaps.');
      error.config = config;
      throw error;
    }
    return config;
  }
  function activeScopes(scope) {
    if(scope==='localMatch')return ['localMatch','localWindow'];
    return [scope, ...(scope==='pickerBrowse'?['picker']:[]), ...(scope==='createOptions'?['createNormal']:[]), ...(['navigator','chat','crew','composerNormal','createNormal','createOptions'].includes(scope) ? ['navigation'] : []), ...(['navigator','chat','crew','chatControl','composerNormal','createNormal','createOptions','composer','composerWindow','separator','attention','pullDiff'].includes(scope) ? ['windows'] : []), ...(!['picker','pickerBrowse','pickerPreview',...views].includes(scope) ? ['global'] : [])];
  }
  const overlapping = new Set();
  for (const scope of ['navigator','chat','crew','composerNormal','createNormal','composer','picker','pickerBrowse','pickerPreview','text','localMatch',...views]) {
    const active = activeScopes(scope);
    for (const a of active) for (const b of active) overlapping.add(a + ' ' + b);
  }
  const overlaps = (a, b) => overlapping.has(a + ' ' + b);
  const shadows = (a, b) => [a,b].includes('reply') && [a,b].some(id => ['newThreadHere','newCaptainHere'].includes(id));
  function parse(text, leader, mac, windowScope = false) {
    if (typeof text !== 'string' || !text || text.length > 120) throw Error('Use a nonempty sequence of at most 120 characters.');
    text = text.replace(/<leader>/gi, leader);
    const parts = text.match(/<[^>]+>|[^<>]/gu);
    if (!parts || parts.join('') !== text || parts.length > 8) throw Error('Invalid sequence (maximum eight keys).');
    return parts.map(part => {
      let key = part, mods = [];
      if (part.startsWith('<')) {
        const bits = part.slice(1, -1).split('-');
        key = bits.pop();
        mods = bits.map(mod => mod.toUpperCase() === 'D' ? mac ? 'M' : 'C' : mod.toUpperCase());
        if (mods.some(mod => !['C','M','A','S'].includes(mod)) || new Set(mods).size !== mods.length) throw Error('Modifiers: C (Ctrl), M (Meta), A (Alt), S (Shift), D (platform primary).');
        key = named[key] ?? (/^F([1-9]|1[0-2])$/.test(key) ? key : key.length === 1 ? key : null);
        if (!key) throw Error('Unknown key name. Tab is reserved for focus traversal.');
      }
      if (mods.includes('M') && !mac) throw Error('Meta/Super chords are unsupported on this platform; use D or C.');
      if (mods.includes('S') && key.length === 1 && !mods.some(m => ['C','M','A'].includes(m))) { key = key.toUpperCase(); mods = mods.filter(m => m !== 'S'); }
      if (mods.some(m => ['C','M','A'].includes(m)) && key.length === 1) key = key.toLowerCase();
      const chord = [...mods.sort(), key].join(':');
      if (['F5','F11','F12'].includes(key) || mods.includes('M') && [' ','h','m','n','w',','].includes(key) || mods.includes('A') && key === ' ' || mods.includes('C') && mods.includes('A') && key === 'Delete') throw Error('Reserved operating-system or application shortcut.');
      if (key === '\t' || key === 'Tab' || key === '\n' || (mods.includes(mac ? 'M' : 'C') && ['a','c','v','x','z','q','r','l','t','+','-','=','0'].includes(key) && !(windowScope && chord === 'C:l')) || mods.includes('A') && key === 'F4') throw Error('Reserved native editing, window, or application shortcut.');
      return chord;
    });
  }
  function compile(config, mac = false) {
    if (!config || ![1,2,3].includes(config.version) || Object.keys(config).some(k => !['version','leader','timeout','mappings'].includes(k))) throw Error('Expected keymaps version 1, 2 or 3.');
    const leader = parse(config.leader, '', mac);
    if (leader.length !== 1 || leader[0].length !== 1) throw Error('Leader must be one unmodified printable key.');
    if (!Number.isInteger(config.timeout) || config.timeout < 250 || config.timeout > 3000) throw Error('Timeout must be 250–3000 milliseconds.');
    if (!config.mappings || Array.isArray(config.mappings) || typeof config.mappings !== 'object') throw Error('Mappings must be an object.');
    for (const id of Object.keys(config.mappings)) if (!Object.hasOwn(actions, id)) throw Error('Unknown action: ' + id);
    const bindings = [];
    const soft = id => (id.startsWith('chatFold') || ['settingsFile','crewFold','chatMenu','outbox','yankSystem','chatPaste','pickerHelp','pickerBrowseHelp','pickerPreviewFocus','notifications','notificationOpen','notificationClear'].includes(id)) && !Object.hasOwn(config.mappings, id);
    for (const [id, [label, scope]] of Object.entries(actions)) {
      const values = Object.hasOwn(config.mappings, id) ? config.mappings[id] : fallback(id,mac);
      if (!Array.isArray(values) || values.length > 8) throw Error(label + ': expected up to eight sequences (empty array unmaps).');
      for (const value of values) {
        let keys;
        try { keys = parse(value, config.leader, mac, scope === 'windows' || id === 'pickerPreviewFocus'); } catch (error) { throw Error(label + ': ' + error.message); }
        if (scope === 'global' && (keys.length !== 1 || !/[CM]:/.test(keys[0]))) throw Error(label + ': global binding must be one Ctrl/Meta chord.');
        if (['composer','picker'].includes(scope) && keys.some(k => k.length === 1) && !(id === 'normal' && keys.every(k => k.length === 1))) throw Error(label + ': text scopes require named or modified keys.');
        if (keys.includes('Escape') && !(['normal','chatCancel','draftExit'].includes(id) && keys.length === 1)) throw Error('Escape is reserved for cancellation.');
        if (scope === 'composer' && id === 'send' && !keys.every(k => /[CM]:/.test(k))) throw Error('Queue reply requires a Ctrl/Meta chord.');
        let yields = false;
        for (const other of [...bindings]) {
          if (!overlaps(other.scope, scope) || shadows(other.id, id)) continue;
          if (keys.slice(0, other.keys.length).join('\0') === other.keys.join('\0') || other.keys.slice(0, keys.length).join('\0') === keys.join('\0')) {
            if (soft(id)) { yields = true; break; }
            if (soft(other.id)) { bindings.splice(bindings.indexOf(other), 1); continue; }
            throw Error(label + ' conflicts with ' + actions[other.id][0] + ' (duplicate or prefix).');
          }
        }
        if (!yields) bindings.push({id, scope, keys, notation:value});
      }
    }
    return bindings;
  }
  function eventKey(event) {
    const mods = [];
    if (event.altKey) mods.push('A');
    if (event.ctrlKey) mods.push('C');
    if (event.metaKey) mods.push('M');
    if (event.shiftKey && (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey)) mods.push('S');
    let key = event.key;
    if (mods.length && key.length === 1) key = key.toLowerCase();
    return [...mods, key].join(':');
  }
  function historyChord(binding) {
    return ['back','forward'].includes(binding.id) && binding.keys.length === 1 && /^C:.$/.test(binding.keys[0]);
  }
  function composerBinding(binding, mode, idle, visualIdle = false) {
    if (historyChord(binding)) return mode === 'insert' || mode === 'normal' && idle;
    if (binding.id === 'normal' && binding.keys.every(key=>key.length===1)) return false;
    const chord = /^(?:[ACMS]:)+/.test(binding.keys[0]);
    if (binding.scope === 'global' || binding.id === 'send' || binding.id === 'normal') return true;
    if (binding.scope === 'windows' && chord) return true;
    if (binding.id === 'yankSystem' && mode.startsWith('visual')) return visualIdle;
    if (mode !== 'normal' || !idle) return false;
    if (binding.id === 'reply' && binding.keys.length===1 && ['i','o','a'].includes(binding.keys[0])) return false;
    return ['windows','navigation','composerNormal','createNormal'].includes(binding.scope);
  }
  function continuations(bindings, sequence) {
    return bindings.filter(binding=>binding.keys.length>sequence.length && sequence.every((key,index)=>binding.keys[index]===key));
  }
  function continuationGroups(bindings, sequence) {
    const names={centralSearch:'Find / commands',commands:'Find / commands',newThread:'Thread',reloadThread:'Thread',newCaptain:'Thread',createAgent:'Draft options',createFolder:'Draft options',createProject:'Draft options',createCaptain:'Draft options',createModel:'Draft options',createSize:'Draft options',conversationModel:'Thread',switchPane:'Windows',markRead:'Read state',markUnread:'Read state',threads:'Recent',captains:'Recent',views:'Recent',running:'Recent',results:'Recent',notifications:'Recent',notificationOpen:'Recent',notificationClear:'Recent',chatFold:'Conversation',chatFoldOpen:'Conversation',chatFoldClose:'Conversation',chatFoldOpenAll:'Conversation',chatFoldCloseAll:'Conversation',chatFollow:'Conversation',outbox:'Conversation',toggleToolActivity:'View',chatLayout:'View',readerWidth:'View',changelog:'View',pulls:'View',usage:'View',settingsFile:'View',appSettings:'View',connection:'View'};
    const groups=new Map();
    for(const binding of continuations(bindings,sequence)){
      const key=binding.keys[sequence.length];
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(binding);
    }
    return [...groups].map(([key,items])=>{
      const leaf=items.find(item=>item.keys.length===sequence.length+1);
      const labels=[...new Set(items.map(item=>item.scope==='windows'?'Windows':names[item.id]??actions[item.id][0]))];
      return {key,label:leaf?actions[leaf.id][0]:'+ '+(labels.length===1?labels[0]:'Commands'),count:items.length};
    });
  }
  const api = {actions, defaults, fallback, migrate, parse, compile, eventKey, activeScopes, historyChord, composerBinding, continuations, continuationGroups};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Keymaps = api;
})(globalThis);
