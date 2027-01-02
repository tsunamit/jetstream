let keyConfig = Keymaps.defaults(false), keyBindings = [], keyMac = false;
let keySequence = [], keyTimer, keyScope = '', keyReady = false, keyCount = '';
let keyConfigIssue = '';
let keyRepairConfig = null;
const settingsDialog = $('keymaps-settings');
const keyHandlers = {
  openConfig:()=>desk.openConfig(),
  reloadConfig:()=>desk.reloadConfig().then(applyUserConfig),
  workActivity:()=>workActivity.open(),
  attentionList:()=>{newThread.leave();return workActivity.openSplit?.('needs');},
  conversationModel:()=>newThread.active?newThread.pick('model'):conversationControls.open(),
  chatReference:openCurrentReference,
  chatDocument:openChatDocument,
  closeDocument:()=>markdownSidecar?.close.click(),
  resetLayout:()=>layoutView.reset(),
  toggleSidebar:()=>toggleSidebar(),
  changelog:()=>changelogView.open(),
  usage:()=>usageView.open(),
  settingsFile:()=>settingsFile.open(),
  appSettings:()=>$('open-settings').click(),connection:()=>$('connect').click(),
  reloadThread:()=>reloadThread(),
  toggleToolActivity:()=>toggleToolActivity(),chatLayout:()=>nextChatLayout(),readerWidth:()=>toggleReaderWidth(),
  markRead:()=>readState.explicit('read'),markUnread:()=>readState.explicit('unread'),
  newThread:()=>newThread.open('thread'),newCaptain:()=>newThread.open('captain'),
  newThreadHere:()=>newThread.open('thread'),newCaptainHere:()=>newThread.open('captain'),
  createProject:()=>newThread.pick('project'),createCaptain:()=>newThread.pick('captain'),createModel:()=>newThread.pick('model'),createSize:()=>newThread.pick('size'),
  back: () => jumpHistory(-1), forward: () => jumpHistory(1),
  switchPane: () => {const windows=[...($('navigator').hidden?[]:['navigator']),...(newThread.active?['create-buffer']:[...(crewPane.visible()?['crew-pane']:[]),'conversation',...(draft.disabled?[]:['composer'])])];focusWindow(windows[(windows.indexOf(pane)+1)%windows.length]);},
  windowLeft:()=>moveWindow('h'),windowDown:()=>moveWindow('j'),windowUp:()=>moveWindow('k'),windowRight:()=>moveWindow('l'),
  navigator: () => focusWindow('navigator'), conversation: () => $('conversation').focus(),
  reply: () => { if (newThread.active) newThread.write(); else if (!draft.disabled) insertDraft(); },
  normal: () => {if(activeEditor()===newThread.editor){newThread.editor.normal();keyboardMode();}else normalDraft();}, send: () => newThread.active ? newThread.submit(true) : $('composer').requestSubmit($('send')),
  help: () => $('help').click(), settings: () => $('keymaps-button').click(),
  centralSearch: () => showPicker('centralSearch'),
  commands: () => showPicker('commands'),
  resultsGlobal: () => showPicker('results'),
  threads: () => showPicker('threads'), running: () => showPicker('running'),
  captains: () => showPicker('captains'), views: () => showPicker('views'),
  needs: () => showPicker('needs'), results: () => showPicker('results'), pins: () => showPicker('pins'),
  notifications: () => showPicker('notifications'), notificationOpen: () => notifications.openNext(), notificationClear: () => notifications.clear(),
  pin: addMark, pin1: () => jumpPin(0), pin2: () => jumpPin(1), pin3: () => jumpPin(2), pin4: () => jumpPin(3),
  markCut: cutMark, markPaste: () => pasteMark(1), markPasteAbove: () => pasteMark(0), markMoveDown: () => moveMark(1), markMoveUp: () => moveMark(-1), markUndo: undoMarks,
  pickerOpen: commitPicker
};
keyHandlers.pickerCollectionNext=()=>cyclePickerCollection(1);
keyHandlers.pickerCollectionPrevious=()=>cyclePickerCollection(-1);
for (const motion of ['Left','Right','Down','Up','Word','BackWord','Start','End','First','Last']) {
  keyHandlers['chat' + motion] = () => chatMove(motion);
  keyHandlers['draft' + motion] = () => draftMove(motion);
}
Object.assign(keyHandlers, {
  chatPreviousMessage:() => globalThis.ConversationBuffer ? ConversationBuffer.moveMessage(-1) : chatMessage(-1),
  chatNextMessage:() => globalThis.ConversationBuffer ? ConversationBuffer.moveMessage(1) : chatMessage(1),
  chatFold:()=>globalThis.ConversationBuffer?.toggleFold(),chatFoldOpen:()=>ConversationBuffer.openFold(),chatFoldClose:()=>ConversationBuffer.closeFold(),
  chatFoldOpenAll:()=>ConversationBuffer.setAll(true),chatFoldCloseAll:()=>ConversationBuffer.setAll(false),
  chatFollow:()=>globalThis.ConversationBuffer?.follow(),
  chatVisual:() => chatVisual(), chatVisualLine:() => chatVisual(true), chatYank:()=>yank(), yankSystem:()=>yank(true), chatPaste:pasteIntoReply, chatCancel:cancelChatVisual,
  chatSearch:openChatSearch, chatNextMatch:() => findChat(1), chatPreviousMatch:() => findChat(-1), chatActivate:activateChatObject,
  draftAppend:() => insertDraft(true), draftDelete:() => editDraft('Delete'), draftDeleteLine:() => editDraft('DeleteLine'),
  draftDeleteWord:() => editDraft('DeleteWord'), draftYankLine:() => editDraft('YankLine'), draftPaste:() => editDraft('Paste'),
  draftUndo:() => editDraft('Undo'),
  draftExit:normalDraft
});
for(const [id,[surface,action]] of Object.entries(navigationActions))keyHandlers[id]=count=>navigationFrames[surface].perform(action,count);
keyHandlers.pickerBrowseMode=browsePicker;
Object.assign(keyHandlers,{pickerPreviewFocus:()=>$('picker-preview').focus(),pickerPreviewLeave:browsePicker,pickerPreviewFind:editPickerQuery,pickerPreviewOpen:()=>commitPicker(),
  pickerPreviewDown:()=>scrollPreview(1),pickerPreviewUp:()=>scrollPreview(-1),pickerPreviewHalfDown:()=>scrollPreview(1,.5),pickerPreviewHalfUp:()=>scrollPreview(-1,.5),
  pickerPreviewPageDown:()=>scrollPreview(1,1),pickerPreviewPageUp:()=>scrollPreview(-1,1),pickerPreviewFirst:()=>scrollPreview(-Infinity),pickerPreviewLast:()=>scrollPreview(Infinity)});
keyHandlers.pickerHelp=keyHandlers.pickerBrowseHelp=keyHandlers.pickerPreviewHelp=openPickerHelp;
const activeEditor = () => newThread.active ? newThread.editor : composer;
function focusWindow(target) {
  if(newThread.active && target!=='navigator') {newThread.focus();return;}
  if(target==='navigator' && $('navigator').hidden) toggleSidebar(true,false);
  const receiving=target==='composer'?composer.focused():['conversation','crew-pane'].includes(target)?document.activeElement===$(target):Boolean(document.activeElement.closest('#navigator'));
  if (target === pane && receiving) return;
  if (target === 'composer') { if (!draft.disabled) composer.view.focus(); }
  else if (target === 'navigator') (navigatorRows().find(row=>row.dataset.id===thread?.id) ?? navigatorRows()[0] ?? $('navigator')).focus();
  else $(target).focus();
}
function moveWindow(direction) {
  if(effectiveScope().scope==='attention'){
    if(matchMedia('(max-height:550px)').matches)workActivity.attention?.close(false);
    focusWindow({h:'navigator',j:'composer',k:'conversation',l:'conversation'}[direction]);
    return;
  }
  if(newThread.active) {
    if(direction==='h')focusWindow('navigator');
    else if(direction==='k'&&pane!=='navigator')newThread.focusOption(-1);
    else if(pane!=='navigator'||direction==='l')newThread.focus();
    return;
  }
  if(markdownSidecar&&direction==='l'&&['conversation','composer','crew-pane'].includes(pane))return markdownSidecar.focus();
  const destinations={navigator:{l:'conversation'},'crew-pane':{h:'navigator',j:'conversation'},conversation:{h:'navigator',j:'composer',...(crewPane.visible()?{k:'crew-pane'}:{})},composer:{h:'navigator',k:'conversation'}};
  focusWindow(destinations[pane]?.[direction] ?? pane);
}
function syncComposerBindings() {
  if(typeof sidebarToggleHint==='function')sidebarToggleHint();
  ComposerEngine.setInsertEscapes(keyBindings.filter(binding=>binding.id==='normal' && binding.keys.every(key=>key.length===1)).map(binding=>binding.keys.join('')),keyConfig.timeout);
}
function visibleAction(id,config) {return !(id.startsWith('draft') || ['navigator','conversation'].includes(id)) || Object.hasOwn(config.mappings,id);}
const viewSequence = {keys:[], scope:'', timer:null};
function viewKey(event, scopes) {
  if (event.isComposing || event.keyCode === 229 || ['Control','Shift','Alt','Meta'].includes(event.key)) return null;
  const token = Keymaps.eventKey(event), scope = scopes.join(' ');
  const pending = viewSequence.scope === scope ? viewSequence.keys : [];
  clearTimeout(viewSequence.timer); viewSequence.keys = []; viewSequence.scope = scope;
  for (const keys of pending.length ? [[...pending, token], [token]] : [[token]]) {
    const matches = keyBindings.filter(binding => scopes.includes(binding.scope) && keys.every((key, index) => binding.keys[index] === key));
    if (!matches.length) continue;
    const exact = matches.find(binding => binding.keys.length === keys.length);
    if (exact) return exact.id;
    viewSequence.keys = keys;
    viewSequence.timer = setTimeout(() => { viewSequence.keys = []; }, keyConfig.timeout);
    return 'pending';
  }
  return null;
}
function viewHint(entries) {
  return entries.map(([ids, text]) => [ids.map(id => primaryMappingLabel(id)).filter(Boolean).join('/'), text]).filter(([keys]) => keys).map(entry => entry.join(' ')).join(' · ');
}
function clearKeySequence() {
  keySequence = [];
  keyCount = '';
  clearTimeout(keyTimer);
  globalThis.CommandDiscovery?.hide();
  keyboardMode();
}
function replayEditorPrefix() {
  const editor=activeEditor();
  if(!['composerNormal','createNormal'].includes(keyScope)||!editor.focused()||editor.mode()==='insert')return;
  const leader=Keymaps.parse(keyConfig.leader,'',keyMac)[0];
  if(keySequence[0]===leader&&editor.mode()==='normal'||!keySequence.every(key=>key.length===1))return;
  const keys=[...keySequence];clearKeySequence();
  for(const key of keys)editor.key(key===' '?'<Space>':key);
}
function expireKeySequence() {replayEditorPrefix();clearKeySequence();}
function mappingLabel(id) {
  return keyBindings.filter(b => b.id === id).map(b => b.keys.map(displayKey).join(' ')).join(' / ');
}
globalThis.imagePreviewHint = () => (mappingLabel('chatActivate') || 'Unmapped · Keymaps: Chat open current image') + ' opens preview · Esc closes · '+(mappingLabel('chatReference') || 'Unmapped')+' opens reference in history';
function primaryMappingLabel(id, editor = false) {
  const binding=keyBindings.find(b=>b.id===id&&(!editor||composerAppBinding(b)));
  return binding ? binding.keys.map(displayKey).join(' ') : '';
}
function displayKey(token) {
  const modifiers = {C:'Ctrl',M:'⌘',A:'Alt',S:'Shift'};
  const labels = {' ':'Space',Escape:'Esc',ArrowDown:'Down',ArrowUp:'Up',ArrowLeft:'Left',ArrowRight:'Right'};
  const match = /^((?:[ACMS]:)+)(.*)$/s.exec(token);
  return match ? match[1].slice(0,-1).split(':').map(mod => modifiers[mod]).concat(labels[match[2]] ?? match[2]).join('+') : labels[token] ?? token;
}
function keyHint(id) { const label = mappingLabel(id); return label ? ' · ' + label : ''; }
function renderKeyHints() {
  conversationControls.render();
  toolActivityHints();
  document.querySelectorAll('.image-hint').forEach(node => { node.textContent = globalThis.imagePreviewHint(); });
  $('keymaps-button').textContent = keyConfigIssue ? 'Keymaps (repair)' : 'Keymaps';
  for (const [id, action, label] of [['find','resultsGlobal','Recent results'], ['send','send','Queue reply'], ['keymaps-button','settings','Keymaps']]) {
    $(id).title = label + keyHint(action);
  }
  $('find').title = 'Search captains and threads' + keyHint('centralSearch');
  for (const [id, action] of [['new-thread-menu-button','newThread'], ['new-captain-menu-button','newCaptain'], ['open-notifications','notifications'], ['open-usage','usage'], ['open-settings','appSettings'], ['settings-edit-file','settingsFile'], ['edit-config','settingsFile'], ['connect','connection'], ['help','help'], ['hide-sidebar','toggleSidebar']]) {
    $(id).title = Keymaps.actions[action][0] + keyHint(action);
    $(id).dataset.key = primaryMappingLabel(action);
  }
  $('edit-reply').title = 'Edit reply' + keyHint('reply');
  $('new-thread-button').title = 'New thread' + keyHint('newThread');
  newThread.hints();
  $('refresh').title = 'Reload this thread from Capy and reconnect live updates' + keyHint('reloadThread');
  $('chat-select').title = 'Select text' + keyHint('chatVisual');
  $('chat-copy').title = 'Copy selection' + keyHint('yankSystem');
  $('active-keys').textContent = ['switchPane','reply','help'].map(id => (mappingLabel(id) || 'unmapped') + ' ' + Keymaps.actions[id][0].toLowerCase()).join(' · ');
  pickerHints();
  $('usage-keys').textContent = viewHint([[['usageDown','usageUp'],'scroll'],[['usageRefresh'],'refresh']]);
  $('changelog-keys').textContent = viewHint([[['changelogDown','changelogUp'],'move'],[['changelogOpen'],'open commit'],[['chatYank'],'copy hash']]);
  workActivity.hints(); workActivity.attention?.hints();
  globalThis.CommandDiscovery?.refresh();
  globalThis.TreeActions?.hints();
  $('active-shortcuts').replaceChildren(...Object.entries(Keymaps.actions).filter(([id])=>visibleAction(id,keyConfig)).flatMap(([id, [label, scope]]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = mappingLabel(id) || 'Unmapped'; dd.textContent = label + ' · ' + scope;
    return [dt, dd];
  }));
  for (const [keys,label] of [[keyMac?'⌘ + / ⌘ = / Shift+⌘ =':'Ctrl + / Ctrl = / Shift+Ctrl =','Zoom in'],[keyMac?'⌘ −':'Ctrl −','Zoom out'],[keyMac?'⌘ 0':'Ctrl 0','Reset zoom to 100%']]) {
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=keys;dd.textContent=label+' · native View menu · 50–200%';
    $('active-shortcuts').append(dt,dd);
  }
  for (const button of document.querySelectorAll('[data-picker]')) button.title = Keymaps.actions[button.dataset.picker][0] + keyHint(button.dataset.picker);
  for (const [index, button] of [...$('pin-list').children].entries()) button.title = 'Mark ' + (index + 1) + keyHint('pin' + (index + 1));
  markButton();
  keyboardMode();
}
let keyEditRevision;
function editKeymaps() {
  keyEditRevision=userSettings.revision;
  const editable = keyRepairConfig ?? keyConfig;
  $('map-leader').value = editable.leader;
  $('map-timeout').value = editable.timeout;
  $('keymaps-rows').replaceChildren(...Object.entries(Keymaps.actions).filter(([id])=>visibleAction(id,editable)).map(([id, [label, scope]]) => {
    const row = document.createElement('label');
    row.textContent = label + ' · ' + scope;
    const input = document.createElement('input');
    input.dataset.action = id;
    input.id = 'map-' + id;
    input.value = (editable.mappings[id] ?? Keymaps.fallback(id,keyMac)).join(' | ');
    input.spellcheck = false;
    input.autocomplete = 'off';
    row.append(input); return row;
  }));
}
$('keymaps-button').onclick = () => { clearKeySequence(); editKeymaps(); settingsDialog.showModal(); };
$('close-keymaps').onclick = () => settingsDialog.close();
async function saveKeymaps(config,revision=userSettings.revision) {
  try {
    Keymaps.compile(config, keyMac);
    const result=await desk.saveConfig('keymaps',config,revision);
    applyUserConfig(result);
    keyEditRevision=result.revision;
    $('keymaps-error').textContent = 'Saved. Active now and after restart.';
    return true;
  } catch (error) { $('keymaps-error').textContent = error.message; return false; }
}
$('keymaps-form').onsubmit = async event => {
  event.preventDefault();
  const mappings = {};
  for (const input of $('keymaps-rows').querySelectorAll('input')) {
    const id = input.dataset.action, keys = input.value.trim() ? input.value.split('|').map(value => value.trim()) : [], same = value => JSON.stringify(value) === JSON.stringify(keys);
    if (!same(Keymaps.fallback(id, keyMac)) || same((keyRepairConfig ?? keyConfig).mappings[id])) mappings[id] = keys;
  }
  await saveKeymaps({version:3, leader:$('map-leader').value, timeout:Number($('map-timeout').value), mappings},keyEditRevision);
};
$('reset-keymaps').onclick = async () => { if (await saveKeymaps(Keymaps.defaults(keyMac),keyEditRevision)) editKeymaps(); };
document.addEventListener('focusin', clearKeySequence);
document.addEventListener('pointerdown', clearKeySequence, true);
document.addEventListener('compositionstart', clearKeySequence, true);
window.addEventListener('blur', clearKeySequence);
document.addEventListener('visibilitychange', clearKeySequence);
draft.addEventListener('editor-mode-change', clearKeySequence);
draft.addEventListener('editor-context-change', clearKeySequence);
function composerAppBinding(binding) {
  const editor=activeEditor();
  return Keymaps.composerBinding(binding,editor.mode(),editor.idle(),editor.idle(true));
}
function composerBindingActive(binding,scope) {
  return (Keymaps.activeScopes(scope).includes(binding.scope) || binding.id==='send' || Keymaps.historyChord(binding)) && composerAppBinding(binding);
}
function effectiveScope(target = document.activeElement) {
  const dialog = target.closest('dialog[open]') ?? document.querySelector('dialog[open]');
  if (dialog===picker && target.closest('#picker-preview') && !target.closest('#mark-actions')) return {scope:'pickerPreview',dialog,inComposer:false};
  if (dialog) return {scope:dialog===picker && [search,$('picker-list')].includes(target) ? target===search?'picker':'pickerBrowse' : 'dialog',dialog,inComposer:false};
  if(target.closest('#attention-list') && !target.matches('input,textarea,select,button,a') && !target.isContentEditable)return {scope:'attention',inComposer:false};
  if(target.closest('#crew-pane'))return {scope:'crew',inComposer:false};
  if(target.matches('.split-handle'))return {scope:'separator',inComposer:false};
  if(newThread.editor.host.contains(target)) {const editor=newThread.editor;return {scope:editor.prompt(target)?'editorPrompt':editor.mode()==='insert'?'composer':'createNormal',inComposer:true,creating:true};}
  if(target.closest('#create-fields'))return {scope:'createOptions',inComposer:false,creating:true};
  const inComposer = draft.contains(target);
  if (inComposer) return {scope:composer.prompt(target)?'editorPrompt':composer.mode()==='insert'?'composer':'composerNormal',inComposer:true};
  if (target.closest('#conversation') && target.matches('button,summary,a,pre[tabindex],table[tabindex],.diagram[tabindex]')) return {scope:'chatControl',inComposer:false};
  const text=target.matches('input,textarea,select,button,summary,a')&&!target.closest('#threads')||target.isContentEditable;
  return {scope:text?'text':pane==='composer'?'composerWindow':pane==='conversation'?'chat':'navigator',inComposer:false};
}
function runKeyAction(id,count=1) {
  if (!actionAvailable(id)) return;
  try { Promise.resolve(keyHandlers[id](count)).catch(fail); }
  catch(error) { fail(error); }
}
function actionAvailable(id) {
  if (id.startsWith('tree') && !globalThis.TreeActions?.available(id)) return false;
  if (typeof keyHandlers[id] !== 'function') return false;
  if(id==='closeDocument'&&!markdownSidecar)return false;
  if (id === 'attentionList' && typeof workActivity.openSplit !== 'function') return false;
  if (['chatFold','chatFoldOpen','chatFoldClose','chatFoldOpenAll','chatFoldCloseAll','chatFollow'].includes(id) && (!globalThis.ConversationBuffer || !thread || referenceTarget)) return false;
  if (['chatFold','chatFoldOpen','chatFoldClose'].includes(id) && !ConversationBuffer.canFold()) return false;
  if (['captains'].includes(id) && !capability('hierarchy').supported) return false;
  if (id === 'results' && !demoMode) return false;
  if (['markCut','markPaste','markPasteAbove','markMoveDown','markMoveUp','markUndo'].includes(id) && !marksEditable(id)) return false;
  if (['newThread','newThreadHere'].includes(id) && !capability('create').supported) return false;
  if (['newCaptain','newCaptainHere'].includes(id) && !capability('captainCreation').supported) return false;
  if (id.startsWith('create') && !newThread.field(id.slice(6).toLowerCase())) return false;
  if (newThread.active && ['reply','send','windowDown','conversationModel'].includes(id)) return id!=='send' || !newThread.busy;
  if (['reply','send','windowDown'].includes(id) && draft.disabled && !(id==='windowDown' && pane==='crew-pane')) return false;
  if (['markRead','markUnread','pin','outbox','chatMenu'].includes(id) && !thread) return false;
  if (id === 'send' && $('send').disabled) return false;
  return true;
}
function bindingInContext(binding, context) {
  const {scope,inComposer} = context;
  if (inComposer) return composerBindingActive(binding,scope);
  return (Keymaps.activeScopes(scope).includes(binding.scope) || scope === 'createOptions' && binding.id === 'send' ||
    ['chatControl','composerWindow','separator'].includes(scope) && ['back','forward'].includes(binding.id) ||
    scope === 'chatControl' && binding.id === 'chatReference' && (context.target ?? document.activeElement).closest('[data-reference],.image-button'));
}
function commandDescriptors(context = effectiveScope()) {
  return Object.entries(Keymaps.actions).filter(([id]) => visibleAction(id,keyConfig)).map(([id,[label,scope]]) => ({
    id,label,scope,bindings:keyBindings.filter(binding=>binding.id===id),
    available:actionAvailable(id) && bindingInContext({id,scope,keys:[]},context),
    dispatch:()=>runKeyAction(id)
  }));
}
function prefixContinuations(sequence, context = effectiveScope()) {
  return Keymaps.continuations(keyBindings,sequence).filter(binding => actionAvailable(binding.id) && bindingInContext(binding,context));
}
document.addEventListener('keydown', event => {
  if (!keyReady || event.defaultPrevented) return;
  if (event.isComposing || event.keyCode === 229 || event.getModifierState('AltGraph')) { clearKeySequence(); return; }
  if (['Control','Shift','Alt','Meta'].includes(event.key)) return;
  if(localFind.key(event))return;
  const target = event.target;
  let {dialog,inComposer,scope} = effectiveScope(target);
  if(settingsFile.editor.host.contains(target) || target.closest('#markdown-sidecar')) {clearKeySequence();return;}
  if(dialog===referenceDialog && dialog) {
    const token=Keymaps.eventKey(event);
    const binding=keyBindings.find(b=>['back','forward'].includes(b.id)&&b.keys.length===1&&b.keys[0]===token);
    if(binding){event.preventDefault();if(dialog.classList.contains('markdown-viewer')){if(binding.id==='back')dialog.requestClose();return;}runKeyAction(binding.id);return;}
  }
  if(event.key==='Escape'&&layoutView.drag){event.preventDefault();layoutView.finish(true);clearKeySequence();return;}
  if(scope==='separator'){layoutView.key(event);if(event.defaultPrevented){clearKeySequence();return;}}
  if (dialog && event.key === 'Escape' && !event.repeat) { event.preventDefault(); clearKeySequence(); if(dialog===picker&&(closePickerHelp()||scope==='pickerPreview'&&(browsePicker(),true)||cancelPickerQuery()))return;dialog.requestClose(); return; }
  const passive = dialog && scope !== 'pickerPreview' && (dialog !== picker || ![search,$('picker-list')].includes(target));
  const selecting = (passive || scope === 'pickerPreview' || !dialog && !inComposer && !['navigator','chat'].includes(scope)) && yankable(target);
  if (passive && !selecting) { clearKeySequence(); return; }
  if (scope === 'editorPrompt') { clearKeySequence(); return; }
  if (scope === 'chatControl' && event.key === 'Escape') { event.preventDefault(); returnChatControl(); clearKeySequence(); return; }
  if (scope === 'chatControl' && target.matches('#entries [data-reference]') && !keySequence.length) {
    const token=Keymaps.eventKey(event),starts=keyBindings.filter(b=>b.keys[0]===token);
    if(!['Enter',' '].includes(token)&&starts.some(b=>b.scope==='chat')&&!starts.some(b=>b.id!=='chatReference'&&bindingInContext(b,{scope,inComposer,target}))&&
      leaveReferenceControl(target,starts.some(b=>b.id==='chatReference')))scope='chat';
  }
  if (inComposer && !event.repeat) {
    const token=Keymaps.eventKey(event);
    const allowed=keyBindings.filter(b=>composerBindingActive(b,scope));
    if (!keySequence.length && !allowed.some(b=>b.keys[0]===token)) return;
  }
  if (keyScope !== scope) clearKeySequence();
  keyScope = scope;
  if (event.repeat && inComposer) {
    const token=Keymaps.eventKey(event);
    const windowBinding=keyBindings.find(binding=>binding.scope==='windows' && binding.keys.length===1 && binding.keys[0]===token && composerAppBinding(binding));
    if (windowBinding) {event.preventDefault();event.stopPropagation();clearKeySequence();runKeyAction(windowBinding.id);return;}
    if(activeEditor().mode().startsWith('visual')&&token===Keymaps.parse(keyConfig.leader,'',keyMac)[0]){replayEditorPrefix();clearKeySequence();return;}
    const appAction=keyBindings.some(b=>composerBindingActive(b,scope)&&b.keys[0]===token);
    if(appAction || keySequence.length) {event.preventDefault();event.stopPropagation();clearKeySequence();}
    return;
  }
  if (event.repeat) {
    const active = Keymaps.activeScopes(scope), token = Keymaps.eventKey(event);
    const bindings = keyBindings.filter(b => active.includes(b.scope) && b.keys[0] === token);
    const safe = bindings.find(b => b.keys.length === 1 && (repeatNavigation(b.id) || ['pickerPreviewDown','pickerPreviewUp','pickerPreviewHalfDown','pickerPreviewHalfUp','pickerPreviewPageDown','pickerPreviewPageUp','treeMoveUp','treeMoveDown','markMoveUp','markMoveDown','windowLeft','windowDown','windowUp','windowRight','chatLeft','chatRight','chatWord','chatBackWord','chatStart','chatEnd','chatPreviousMessage','chatNextMessage','draftLeft','draftRight','draftDown','draftUp','draftWord','draftBackWord','draftStart','draftEnd'].includes(b.id)));
    const pending = keySequence.length > 0;
    if (bindings.length || pending) event.preventDefault();
    clearKeySequence();
    if (safe && !pending) runKeyAction(safe.id);
    return;
  }
  if (event.key === 'Escape' && keySequence.length) { event.preventDefault(); clearKeySequence(); return; }
  const token = Keymaps.eventKey(event);
  if(scope==='chat' && !keySequence.length && /^[0-9]$/.test(token) && (keyCount || token!=='0') && !keyBindings.some(b=>Keymaps.activeScopes(scope).includes(b.scope)&&b.keys[0]===token)) {
    event.preventDefault();keyCount=(keyCount+token).slice(0,3);clearTimeout(keyTimer);keyTimer=setTimeout(clearKeySequence,keyConfig.timeout);return;
  }
  const sequence = [...keySequence, token];
  const candidates = keyBindings.filter(b => actionAvailable(b.id) && (selecting && ['chatYank','yankSystem'].includes(b.id) || !passive && bindingInContext(b,{scope,inComposer,target})) && sequence.every((key, index) => b.keys[index] === key));
  if (!candidates.length) { if(inComposer)replayEditorPrefix();clearKeySequence(); return; }
  event.preventDefault();
  if(inComposer) event.stopPropagation();
  const exact = candidates.find(b => b.keys.length === sequence.length);
  if (exact) {
    const count=scope==='chat' && ['chatDown','chatUp'].includes(exact.id) ? Number(keyCount)||1 : 1;
    clearKeySequence();
    runKeyAction(exact.id,count);
  } else {
    keySequence = sequence;
    clearTimeout(keyTimer);
    keyTimer = setTimeout(expireKeySequence, keyConfig.timeout);
    globalThis.CommandDiscovery?.schedule(sequence);
    keyboardMode();
  }
}, true);
