const client = Object.fromEntries(Object.entries(desk.provider).map(([name,call])=>[name,name==='onStream'?call:async(...args)=>{
  const result=await call(...args);
  if(result.error)throw Object.assign(Error(result.error),{code:result.code||'provider'});
  return result.value;
}]));
let providerInfo = null;
const agentFor = id => providerInfo?.agents?.find(agent => String(id ?? '').startsWith(agent.id + '_'));
const capability = (name, id = thread?.id) => agentFor(id)?.capabilities[name] || providerInfo?.capabilities[name] || {supported:false,reason:'Provider is loading.'};
const $ = id => document.getElementById(id);
const projectPicker = $('projects'), draft = $('draft'), transcript = $('transcript');
let project, thread, cursor, before, demoMode, pane = 'navigator', pending = false;
let showToolActivity = true;
function visibleMessage(item) { return showToolActivity || item.source !== 'tool'; }
function toolActivityHints() {
  const button = $('toggle-tool-activity');
  button.textContent = 'Tools';
  button.setAttribute('aria-label', 'Show public tool activity');
  button.setAttribute('aria-pressed', String(showToolActivity));
  button.title = 'Public tool summaries ' + (showToolActivity ? 'shown' : 'hidden') + (typeof keyHint === 'function' ? keyHint('toggleToolActivity') : '');
  $('tool-visibility-status').hidden = showToolActivity;
}
function setToolActivity(value) {
  if(showToolActivity===value)return;
  const restore = captureToolPresentation(showToolActivity);
  showToolActivity = value;
  toolActivityHints();
  liveStream.presentationRestore = {id:thread?.id, restore};
  liveStream.needsCommit = true; liveStream.revision++; liveStream.schedule();
}
async function toggleToolActivity() {
  try { applyUserConfig(await desk.saveConfig('showToolActivity',!showToolActivity,userSettings.revision)); }
  catch(error) { say(error.message); }
}
let threadRequest = 0, messageRequest = 0;
let history = [], historyIndex = -1, navigating = false, updateTarget = null, messagePages = 1;
let viewFocus = 'navigator';
let connectionNotice = '';
let messageState = new Transcript.Pager(), messageBusy = false;
const messageCache = new Map();
const messageViews = new Map();
let navigationRequest = 0;
let navigationTouched = false;
let pendingViewRestore = null;
for (const event of ['keydown','pointerdown','wheel','input']) document.addEventListener(event, () => { navigationTouched = true; }, {capture:true,passive:true});
let messageTimer, messageDue = 0, messageRetries = 0, autoPages = 0;
function messagesDueWithin(delay) { return Boolean(messageTimer) && messageDue - Date.now() <= delay; }
function scheduleMessages(delay = 100) {
  clearTimeout(messageTimer);messageTimer=null;
  if (!thread || document.hidden || changingConnection) return;
  if (typeof liveStream !== 'undefined' && liveStream.suppressesPolling() && !messageState.next && messageState.started && messageState.caughtUp) {
    if (liveStream.state !== 'streaming') return;
    delay = 60000;
  }
  const id = thread.id;
  messageDue = Date.now() + delay;
  messageTimer = setTimeout(() => { messageTimer=null; if (thread?.id === id) loadMessages().catch(error => { if (thread?.id === id) fail(error); }); }, delay);
}
document.addEventListener('visibilitychange', () => {
  clearTimeout(messageTimer);messageTimer=null;
  if (document.hidden) { ++messageRequest; messageBusy = false; $('message-health').classList.remove('waiting'); client.cancelContent().catch(()=>{}); }
  else scheduleMessages();
});
const drafts = new Map();
const outgoing = {
  items:new Map(),queue:Promise.resolve(),queued:0,
  of(id) {return [...this.items.values()].filter(entry=>entry.threadId===id);},
  has(entry) {return this.items.get(entry.clientKey)===entry;},
  paint(entry) {
    drafts.delete(entry.saved);entry.saved=null;
    if(this.has(entry)){
      const key=model=>'outbox:'+JSON.stringify([entry.threadId,entry.clientKey,entry.state,entry.receiptId||'',entry.delivery||'',entry.createdAt,entry.editOf||'',model]);
      entry.saved=key(entry.model||null).length>256?key(null):key(entry.model||null);
      drafts.set(entry.saved,entry.text);
    }
    outbox.render();
  },
  restore(rows) {
    for(const [key,text] of rows||[]){
      if(!key.startsWith('outbox:'))continue;
      try{
        const [threadId,clientKey,state,receiptId,delivery,createdAt,editOf,model]=JSON.parse(key.slice(7));
        if(this.items.has(clientKey))continue;
        const queued=Boolean(receiptId);
        this.items.set(clientKey,{threadId,clientKey,text,createdAt,receiptId,delivery,saved:key,...(editOf?{editOf}:{}),...(model?{model}:{}),state:queued?state==='left'?'left':'accepted':'failed',...(queued?{}:{error:'Jetstream reloaded before this was confirmed.'})});
      }catch{drafts.delete(key);}
    }
  },
  remove(entry) {if(this.has(entry))this.items.delete(entry.clientKey);this.paint(entry);},
  settle(id) {
    if(thread?.id!==id)return;
    const shown=new Set([...$('entries').children].filter(node=>node.dataset.role==='user').flatMap(node=>[node.dataset.clientKey,node.dataset.messageId]).filter(Boolean));
    for(const entry of this.of(id))if(shown.has(entry.clientKey)||shown.has(entry.receiptId)){
      if(entry.state==='failed')say('That message did arrive. It is in the chat now.',4000);
      this.remove(entry);
    }
    outbox.render();
  },
  submit(entry) {
    if(entry.state==='sending')return;
    if(!this.items.has(entry.clientKey)&&this.items.size>=1000){say('Send limit for this session reached. Reopen to continue.');return;}
    this.queued++;pending=true;entry.state='sending';entry.started=false;entry.error='';this.items.set(entry.clientKey,entry);
    updateSend();this.paint(entry);
    if(thread?.id===entry.threadId){
      if (chatSelected()) cancelChatVisual();
      window.ConversationBuffer?.follow();
      if(['complete','offline'].includes(liveStream.state))liveStream.select(thread);
    }
    return this.queue=this.queue.then(()=>this.deliver(entry));
  },
  async deliver(entry) {
    try {
      if(!this.has(entry))return;
      entry.started=true;this.paint(entry);
      const receipt=await client.send(entry.threadId,entry.text,entry.clientKey,entry.model,entry.editOf);
      if(!receipt||typeof receipt.id!=='string'||!receipt.id.length||receipt.id.length>256||typeof receipt.deduped!=='boolean')throw Error('Invalid send receipt. Delivery is uncertain; retry uses the same message ID.');
      noteSent(entry.threadId,entry.createdAt);
      entry.receiptId=receipt.id;entry.delivery=receipt.delivery;
      if(this.has(entry))this.settle(entry.threadId);
      if(this.has(entry))entry.state='accepted';
      workActivity.accepted(entry.threadId);
      conversationControls.sent(entry);
      if(this.has(entry)&&entry.unsend){const keep=entry.unsend==='edit';entry.unsend='';this.unsend(entry,keep);}
      if(thread?.id===entry.threadId){if(receipt.delivery==='local')say(demoMode?'Saved in demo.':'Saved locally.',4000);this.refresh(entry.threadId);}
    } catch(error) {
      if(!this.has(entry))return;
      entry.state='failed';entry.error=error.message;entry.unsend='';
      if(thread?.id===entry.threadId)fail(error);
    }
    finally {pending=--this.queued>0;this.paint(entry);updateSend();}
  },
  refresh(id) {
    if(thread?.id!==id)return;
    if(liveStream.state==='complete')liveStream.select(thread);
    if(!messageBusy)loadMessages().catch(fail);
  },
  async act(entry,action,state) {
    entry.state=state;this.paint(entry);
    let result;
    try {result=await client.messageAction({threadId:entry.threadId,id:entry.receiptId,action});}
    catch(error) {if(this.has(entry)){entry.state='accepted';this.paint(entry);}fail(error);return null;}
    if(result.outcome!=='tooLate')return result;
    if(this.has(entry)){entry.state='left';this.paint(entry);}
    this.refresh(entry.threadId);
    return null;
  },
  async unsend(entry,keep=true) {
    if(entry.state==='sending'&&entry.started){entry.unsend=keep?'edit':'discard';this.paint(entry);return;}
    const queued=entry.state==='accepted';
    if(queued&&!await this.act(entry,'cancel','unsending')){
      if(!this.has(entry)||entry.state==='left')say('Too late to unsend. The agent already picked it up.');
      return;
    }
    const failed=entry.state==='failed';
    this.remove(entry);
    if(keep)replyEdit.recall(entry,failed);
    say(queued?keep?'Unsent. The text is back in Reply.':'Unsent and discarded. The agent never saw it.':keep?'The text is back in Reply.':'Discarded.',5000);
  },
  async sendNow(entry) {
    const result=await this.act(entry,'send-now','promoting');
    if(!result){if(entry.state==='left')say('The agent already picked it up.',4000);return;}
    if(!this.has(entry))return;
    entry.receiptId=result.id||entry.receiptId;
    this.settle(entry.threadId);
    if(this.has(entry)){entry.state='left';this.paint(entry);}
    this.refresh(entry.threadId);
    say('Sent now. The current step was interrupted.',4000);
  }
};
const replyEdit = {
  items:new Map(),failedKeys:new Map(),
  text(id) {return composer.views.get(id)?.view.state.doc.toString()??drafts.get(id)??'';},
  put(id,text) {
    if(text.length>30000)return false;
    if(!composer.replaceDoc(id,text,()=>true))drafts.set(id,text);
    if(thread?.id===id)updateSend();
    return true;
  },
  save(id,edit) {
    drafts.delete(this.items.get(id)?.saved);
    if(edit){edit.saved='editing:'+JSON.stringify([id,edit.editOf,edit.at]);drafts.set(edit.saved,edit.prior);this.items.set(id,edit);}
    else this.items.delete(id);
    outbox.render();updateSend();
  },
  restore(rows) {
    for(const [key,prior] of rows||[]){
      if(!key.startsWith('editing:'))continue;
      try{const [id,editOf,at]=JSON.parse(key.slice(8));this.items.set(id,{editOf,at,prior,saved:key});}catch{drafts.delete(key);}
    }
  },
  begin(id,text,editOf,at) {
    const prior=this.items.get(id)?.prior??this.text(id);
    if(this.put(id,text))this.save(id,{editOf,at,prior});
  },
  finish(id) {
    const edit=this.items.get(id);if(!edit)return;
    this.save(id,null);this.put(id,edit.prior);
  },
  cancel(id) {this.finish(id);say('Edit canceled. The message is unchanged.',4000);},
  recall(entry,failed) {
    const {threadId:id,text}=entry,edit=this.items.get(id);
    const join=current=>current.trim()?current.trimEnd()+'\n\n'+text:text;
    if(entry.model&&!conversationControls.choices.has(id)){conversationControls.choices.set(id,entry.model);conversationControls.render();}
    if(failed)this.failedKeys.set(id,entry);
    if(entry.editOf&&!edit){this.begin(id,text,entry.editOf,entry.createdAt);return;}
    if(edit&&join(edit.prior).length<=30000){this.save(id,{...edit,prior:join(edit.prior)});return;}
    if(!edit&&this.put(id,join(this.text(id))))return;
    Object.assign(entry,{clientKey:failed?entry.clientKey:crypto.randomUUID(),receiptId:'',state:'failed',error:'Reply has no room for this text, so it stays here.'});
    outgoing.items.set(entry.clientKey,entry);outgoing.paint(entry);
  }
};
const composer = new ComposerEngine.Controller(draft,(id,text) => {if(id!=='__empty__') drafts.set(id,text);});
const zoomIndicator = document.createElement('output');
zoomIndicator.id = 'zoom-indicator';
zoomIndicator.setAttribute('role','status');
zoomIndicator.setAttribute('aria-live','polite');
document.body.append(zoomIndicator);
function showZoom(state) {
  zoomIndicator.textContent = state.percent + '%' + (state.error ? ' · ' + state.error : '');
  zoomIndicator.title = 'Visual zoom · View menu · 50–200%';
  for (const view of editorViews()) view.requestMeasure();
}
const editorViews = () => [...composer.views.values(),...(typeof newThread === 'undefined' ? [] : newThread.editor.views.values())].map(({view}) => view);
function redrawEditors() {
  for (const view of editorViews()) view.dispatch({selection:view.state.selection});
}
window.addEventListener('ui-font-change',redrawEditors);
desk.onZoom(showZoom);
desk.zoomState().then(showZoom);
let noticeTimer;
const say = (text,duration=0) => { clearTimeout(noticeTimer);$('notice').textContent = text;if(duration)noticeTimer=setTimeout(()=>{if($('notice').textContent===text)$('notice').textContent='';},duration); };
const fail = error => say(error.message || 'Request failed.');
const titleOf = item => item.title || 'Untitled conversation';
const keyboardMode = () => {
  const resolved = typeof effectiveScope === 'function' ? effectiveScope() : {scope:pane==='conversation'?'chat':'navigator'};
  const creating = typeof newThread !== 'undefined' && resolved.creating;
  const editor = creating ? newThread.editor : composer;
  const inDraft = editor.focused() && resolved.scope !== 'editorPrompt';
  const mode = resolved.scope === 'dialog' ? (resolved.dialog.getAttribute('aria-labelledby') ? $(resolved.dialog.getAttribute('aria-labelledby'))?.textContent : resolved.dialog.querySelector('h2')?.textContent) || 'DIALOG' : resolved.scope === 'editorPrompt' ? 'COMPOSER PROMPT' : resolved.scope === 'chatControl' ? 'CHAT CONTROL' : resolved.scope === 'text' ? 'NATIVE CONTROL' : resolved.scope === 'createOptions' ? 'OPTIONS' : inDraft ? (creating ? '' : 'COMPOSER ') + editor.mode().toUpperCase() : pane === 'composer' ? 'COMPOSER WINDOW' : pane === 'conversation' ? chatAnchor !== null ? 'CHAT VISUAL' : 'CHAT NORMAL' : 'NAVIGATOR';
  const text = inDraft ? editor.host.value : pane === 'conversation' ? chatText().text : '';
  const offset = inDraft ? editor.host.selectionStart : chatPosition;
  const lines = text.slice(0,offset).split('\n');
  const rows = [...$('threads').querySelectorAll('button')];
  const status = {
    mode, pane:resolved.dialog ? resolved.dialog.id : creating ? 'new ' + newThread.draft.kind : inDraft ? 'composer' : document.activeElement.id || pane,
    context:[projectPicker.selectedOptions[0]?.textContent, thread?.code || thread?.id, thread?.parentId ? 'crew of ' + thread.parentId : ''].filter(Boolean).join(' / '),
    position:text ? 'Ln ' + lines.length + ', Col ' + (Array.from(lines.at(-1)).length + 1) : 'Row ' + Math.max(0,rows.indexOf(document.activeElement) + 1) + '/' + rows.length,
    sequence:keySequence.length ? 'KEYS ' + keySequence.map(displayKey).join(' ') : '',
    connection:demoMode ? 'DEMO' : $('connection-state').textContent
  };
  if(resolved.scope==='separator'){status.mode='RESIZE';status.position='Arrows resize · Shift: 40px · Home/End bounds';status.pane=document.activeElement.getAttribute('aria-label');}
  if(creating){status.context=newThread.place();if(resolved.scope==='createOptions')status.position='j/k move · Enter change · x reset · i write';}
  if(resolved.scope==='attention'){
    const attention=typeof workActivity!=='undefined'?workActivity.attention:null;
    status.mode='ATTENTION';status.pane='attention';
    status.position='Row '+(attention?.items.length?attention.index+1:0)+'/'+(attention?.items.length??0)+' · '+(ActivityState.lenses[attention?.lens]??'Attention locations');
  }
  if(resolved.scope==='crew'){status.mode='SUBTHREADS';status.pane='subthreads';status.position=crewPane.view.folded?'Folded':'Row '+(crewPane.view.index+1)+'/'+crewPane.rows.length;}
  if(typeof navigationStatus==='function'&&['chat','navigator','picker','pickerBrowse','pickerPreview'].includes(resolved.scope))Object.assign(status,navigationStatus(status));
  if (['dialog','text','chatControl','editorPrompt'].includes(resolved.scope)) status.position = resolved.scope === 'editorPrompt' ? 'Vim search / Ex input' : resolved.scope === 'chatControl' ? 'Native chat action' : 'Native form controls';
  $('mode').textContent = status.mode;
  $('statusline').dataset.mode = inDraft && editor.mode() === 'insert' ? 'insert' : (inDraft ? editor.mode().startsWith('visual') : resolved.scope === 'chat' && chatAnchor !== null) ? 'visual' : 'normal';
  $('pane').textContent = status.pane;
  $('pane').title = 'Focus: ' + status.pane;
  for (const field of ['context','position','sequence','connection']) $('status-' + field).textContent = status[field];
  $('status-context').title = status.context;
  if(typeof navigationHints==='function')$('active-keys').textContent=navigationHints();
};

async function projects(result, restoring = false) {
  const { items } = result ?? await client.projects();
  history = [];
  historyIndex = -1;
  project = undefined;
  projectPicker.replaceChildren(...items.map(item => new Option(item.name, item.id)));
  projectPicker.disabled = !items.length;
  if(restoring)return;
  await selectProject();
}

function selectProject() {
  return openThread(null, { projectId: projectPicker.value, first: true });
}
function openSidebarThread(event, item, options = {}) {
  if (event.isTrusted && event.detail === 0) options.focus = 'conversation';
  openThread(item, options).catch(fail);
}
function appendThreadRow(item) {
  if([...$('threads').querySelectorAll('button')].some(button=>button.dataset.id===item.id))return;
  const row=document.createElement('li'),button=document.createElement('button');
  button.dataset.id=item.id;
  if(item.id===thread?.id)button.setAttribute('aria-current','true');
  const meta=document.createElement('span');meta.className='thread-meta';meta.textContent=[item.code,item.status].filter(Boolean).join(' · ');
  const details=document.createElement('span');details.className='row-details';details.textContent=meta.textContent;meta.replaceChildren(details);button.title=[titleOf(item),details.textContent].filter(Boolean).join(' · ');
  const name=document.createElement('span');name.className='thread-name';name.textContent=titleOf(item);
  button.append(treeWorkSlot(),name,meta);button.onclick=event=>openSidebarThread(event,item);row.append(button);$('threads').append(row);
  if(typeof workIndicator==='function')workIndicator(button,item);
  if(typeof readState!=='undefined')readState.decorate(button,item);
}

async function loadThreads(append = false) {
  if(!demoMode || workTree.enabled){
    const data=await workTree.refresh();
    return [...data.threads,...data.captains].filter(item=>item.projectId===project);
  }
  const request = ++threadRequest;
  const selectedProject = project;
  $('more').hidden = true;
  $('filter-summary').textContent = 'Loading project threads…';
  try {
    const result = await client.conversations(selectedProject, append ? cursor : null);
    if (request !== threadRequest || project !== selectedProject) return;
    cursor = result.cursor;
    for (const item of result.items) appendThreadRow(item);
    $('more').hidden = !cursor;
    filterDemoRows();
    if (!append && !result.items.length) say('No threads in this project.');
    return result.items;
  } catch (error) {
    if (request !== threadRequest || project !== selectedProject) return;
    $('more').hidden = !append;
    throw error;
  }
}

function captureView() {
  return { projectId: project, item: thread, target: updateTarget, reference:referenceTarget, referenceFocus:referenceFocus(), scroll: transcript.scrollTop,
    navigatorScroll: $('navigator').scrollTop, pages: messagePages, focus: viewFocus, pane,
    selection: [draft.selectionStart, draft.selectionEnd], modal:paneSnapshot(), transcriptState:messageState };
}

function historyControls() {
  projectPicker.disabled = !projectPicker.options.length;
}

async function openThread(item, options = {}) {
  newThread.leave();
  const request = ++navigationRequest;
  if (historyIndex >= 0) history[historyIndex] = captureView();
  const leavingReference=referenceTarget!==null;
  closeReferenceView();
  try {
    const projectId = options.projectId !== undefined ? options.projectId : project;
    const target = options.target ?? null;
    if (!options.first && !leavingReference && projectId === project && item?.id === thread?.id && target === updateTarget) {
      recordVisit(item);
      if (options.focus) $(options.focus).focus();
      return;
    }
    if (project !== projectId) {
      project = projectId;
      projectPicker.value = project;
      $('threads').replaceChildren();
      ++threadRequest;
      const loading = project ? loadThreads() : Promise.resolve([]);
      loading.then(items => {
        if (request !== navigationRequest) return;
        if (options.first && demoMode && items?.length) openThread(items[0], {projectId, replace:true}).catch(fail);
        else if (!item && !items?.length) say('No threads in this project.');
      }).catch(error => { if (request === navigationRequest) fail(error); });
    }
    const hydration = displayThread(item);
    updateTarget = options.target ?? null;
    if (updateTarget) {
      const card = [...$('entries').children].find(node => node.dataset.messageId === updateTarget);
      if (card) { window.ConversationBuffer?.reveal(card); card.classList.add('jump-target'); card.scrollIntoView({ block: 'center' }); window.ConversationBuffer?.pause(); }
    }
    if (options.focus) $(options.focus).focus();
    else if (document.activeElement === $('navigator') || !document.activeElement.closest('aside, #conversation, #composer')) (navigatorRows().find(row=>row.dataset.id===item?.id) ?? $('navigator')).focus();
    const view = captureView();
    const current = history[historyIndex];
    if (options.replace || current && !current.reference && current.projectId === view.projectId && current.item?.id === view.item?.id && current.target === view.target) {
      history[historyIndex] = view;
    } else {
      history = RecentViews.visit(history, historyIndex, view);
      historyIndex = history.length - 1;
    }
    return hydration;
  } finally { navigating = false; historyControls(); }
}

async function traverseHistory(delta) {
  const next = historyIndex + delta;
  if (next < 0 || next >= history.length) return;
  newThread.leave();
  history[historyIndex] = captureView();
  const view = history[next];
  closeReferenceView();
  const request = ++navigationRequest;
  historyIndex = next;
  try {
    if (project !== view.projectId) {
      project = view.projectId;
      projectPicker.value = project;
      $('threads').replaceChildren();
      ++threadRequest;
      if (project) loadThreads().catch(error => { if (request === navigationRequest) fail(error); });
    }
    const hydration = displayThread(view.item, view.transcriptState);
    if (!view.item && project && !$('threads').children.length) say('No threads in this project.');
    updateTarget = view.target;
    const card = [...$('entries').children].find(node => node.dataset.messageId === view.target);
    card?.classList.add('jump-target');
    $('conversation').focus({ preventScroll: true });
    draft.setSelectionRange(...view.selection);
    restorePaneState(view.item?.id, view.modal);
    restoreReferenceFocus(view.referenceFocus);
    transcript.scrollTop = view.scroll;
    window.ConversationBuffer?.tail();
    if (view.item && !$('entries').children.length) pendingViewRestore = view;
    $('navigator').scrollTop = view.navigatorScroll;
    if (['conversation','transcript'].includes(document.activeElement.id)) { reconcileChatCursor(); paintChat(false); }
    historyIndex = next;
    keyboardMode();
    if(view.pane==='crew-pane'&&crewPane.visible())$('crew-pane').focus({preventScroll:true});
    if(view.reference)showReferenceView(view.reference).catch(fail);
    if(view.item?.referencePending)hydrateReferenceContext(view.item.referencePending,request).catch(fail);
    return hydration;
  } finally { navigating = false; historyControls(); }
}
function jumpHistory(delta) {
  if (!history[historyIndex + delta]) {
    Sounds.play('jumpEnd');
    WorkspaceShell.toast(delta < 0 ? 'Nothing older to jump to' : 'Nothing newer to jump to');
    return Promise.resolve();
  }
  Sounds.play('markSwitch');
  return traverseHistory(delta);
}


function displayThread(item, savedMessages) {
  document.querySelector('.image-viewer')?.close();
  if(typeof readState!=='undefined')readState.select(item?.id,thread?.id);
  if (typeof liveStream !== 'undefined') liveStream.select(item);
  navigationTouched = false;
  pendingViewRestore = null;
  clearTimeout(messageTimer);messageTimer=null; messageRetries = 0; autoPages = 0;
  ++messageRequest;
  client.cancelContent().catch(()=>{});
  savePaneState(thread?.id);
  resetChatProjection();
  if (thread && messageCache.has(thread.id)) messageViews.set(thread.id, {nodes:[...$('entries').children].filter(n=>!n.dataset.preview),scroll:transcript.scrollTop});
  if (thread) drafts.set(thread.id, draft.value);
  thread = item;
  if(workTree.enabled){
    if(item&&!item.readOnly){const key=item.isCaptain?'captains':'threads',data=workTree.state.data;if(!data[key].some(row=>row.id===item.id))workTree.state.data={...data,[key]:[...data[key],item]};}
    workTree.render();
  }
  else {
    crewPane.render(catalog,item?.id);
    if(item)appendThreadRow(item);
  }
  updateTarget = null;
  messagePages = 1;
  savedMessages ??= messageCache.get(item?.id);
  messageState = savedMessages ?? new Transcript.Pager();
  messageBusy = false;
  before = null;
  $('thread-code').textContent = item?.code || item?.id || 'WORKSPACE';
  $('title').textContent = item ? titleOf(item) : 'Open a thread';
  $('start-mark').hidden = Boolean(item);
  conversationControls.select(item);
  if (typeof approvalBar !== 'undefined') approvalBar.select(item?.id);
  for (const button of $('threads').querySelectorAll('button')) {
    if (button.dataset.id === item?.id) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
  const cachedView = savedMessages && messageViews.get(item?.id);
  $('entries').replaceChildren(...(cachedView?.nodes ?? []).filter(node=>showToolActivity || node.dataset.source!=='tool'));
  for(const node of $('entries').children)node.classList.remove('jump-target');
  transcript.scrollTop = cachedView?.scroll ?? 0;
  $('earlier').hidden = !messageState.before;
  $('newer').hidden = true;
  if (item) messageStatus(savedMessages ? 'Cached history · checking for updates…' : 'Loading history toward latest…', !savedMessages || Boolean(messageState.next));
  else messageStatus('Choose a thread. The navigator remains available while loading.');
  $('refresh').disabled = !item;
  draft.disabled = !item || item.readOnly === true;
  composer.switchTo(item?.id, item ? drafts.get(item.id) ?? '' : '');
  updateSend();
  keyboardMode();
  say(connectionNotice);
  recordVisit(item);
  restorePaneState(item?.id);
  if(item)outgoing.settle(item.id);else outbox.render();
  window.ConversationBuffer?.tail();
  if (item) {
    const request = messageRequest;
    const hydration = loadMessages(false, Boolean(savedMessages)).catch(error => { if (thread?.id === item.id && request + 1 === messageRequest) fail(error); });
    return hydration;
  }
}

function messageStatus(text, waiting = false) {
  const health = $('message-health');
  health.classList.toggle('waiting', waiting);
  health.classList.add('sr-only');
  if (health.title && $('notice').textContent === health.title) say('');
  health.removeAttribute('title');
  if (health.textContent !== text) health.textContent = text;
  if (typeof liveStream !== 'undefined') liveStream.paintPhase();
}

function historyIssue(text, {error, retry = false} = {}) {
  const health = $('message-health');
  health.classList.remove('waiting', 'sr-only');
  health.title = error?.message || '';
  health.textContent = text;
  $('newer').hidden = !retry;
  liveStream.paintPhase();
}

async function loadMessages(older = false, cached = false, pageLimit = 5) {
  if (!thread || messageBusy || older && !messageState.before) return;
  clearTimeout(messageTimer);messageTimer=null;
  messageBusy = true;
  const request = ++messageRequest;
  const { id } = thread;
  const state = Object.assign(new Transcript.Pager(), messageState, {items:[...messageState.items], forwardSeen:[...(messageState.forwardSeen || [])]});
  const initial = !state.started && !cached;
  $('earlier').disabled = true;
  $('newer').hidden = true;
  $('refresh').disabled = false;
  if (older) messageStatus('Loading earlier messages…');
  else if (!cached && (initial || state.next)) messageStatus('Loading history toward latest…', true);
  let nextDelay = null;
  try {
    let pages = 0, added = 0, stalled = false;
    const seen = new Set();
    if (!cached) do {
      const query = state.started ? state.query(older ? 'older' : 'newer') : {};
      const signature = JSON.stringify(query);
      if (!older && state.next && state.forwardSeen.includes(signature)) { stalled = true; break; }
      if (seen.has(signature)) { stalled = true; break; }
      seen.add(signature);
      if (!older) state.forwardSeen.push(signature);
      const result = await client.content(id, query);
      if (request !== messageRequest) return;
      const prior = state.items.length;
      const progress = state.accept(result, query);
      added += state.items.slice(older ? 0 : prior, older ? state.items.length - prior : undefined).filter(item=>visibleMessage(item) && (typeof item.text==='string' && item.text.trim() || item.attachments?.length)).length;
      pages++;
      if (!progress) { stalled = Boolean(older ? state.before : state.next); break; }
    } while (pages < pageLimit && added < 12);
    if (request !== messageRequest) return;
    if (typeof liveStream !== 'undefined' && liveStream.landing()) { await liveStream.landed(); if (request !== messageRequest) return; }
    const projected=typeof liveStream!=='undefined'?liveStream.project(state,id):state.items;
    const nodes = await messageNodes(projected, id);
    if (request !== messageRequest) return;
    const oldHeight = transcript.scrollHeight;
    const oldScroll = transcript.scrollTop;
    const entries = $('entries');
    const referenceControl=referenceFocus();
    const readingRestore=window.ConversationBuffer?.captureUpdate({initial,target:Boolean(updateTarget&&!navigationTouched&&!cached),pendingRestore:Boolean(pendingViewRestore&&!navigationTouched)});
    const previews = [...entries.children].filter(node=>node.dataset.preview && liveStream.record.live.has(node.dataset.preview));
    placeEntries(nodes, previews);
    window.ConversationBuffer?.group();
    outgoing.settle(id);
    if(referenceControl&&document.activeElement===document.body)restoreReferenceFocus(referenceControl);
    messageState = state;
    messageCache.delete(id); messageCache.set(id, state);
    if (messageCache.size > 30) { const oldest = messageCache.keys().next().value; messageCache.delete(oldest); messageViews.delete(oldest); }
    before = state.before;
    messagePages = state.pages;
    if (!older && !cached) {
      autoPages = state.next ? autoPages + pages : 0;
      messageRetries = 0;
      stalled ||= state.next && state.forwardSeen.includes(JSON.stringify(state.query('newer')));
      if (!state.next || stalled) state.forwardSeen = [];
      if (!state.next) state.stalls = 0;
      else if (stalled) state.stalls = (state.stalls || 0) + 1;
      state.caughtUp = !state.next;
    }
    if (cached) {
      state.caughtUp = false;
      nextDelay = 100;
    } else if (state.next && autoPages >= 200) {
      historyIssue('Paused after 200 pages. Reload to continue.');
    } else if (state.next && stalled && !older && state.stalls > 1) {
      historyIssue('History paused.', {retry:true});
    } else if (state.next) {
      messageStatus('Loading messages…', true);
      nextDelay = stalled && !older ? 1000 : 100;
    } else {
      messageStatus('Loaded through the latest available page.');
      if (!demoMode) nextDelay = 15000;
    }
    transcript.scrollTop = older ? oldScroll + transcript.scrollHeight - oldHeight : oldScroll;
    if (!older) window.ConversationBuffer?.tail();
    readingRestore?.({older});
    const target = updateTarget && [...entries.children].find(node => node.dataset.messageId === updateTarget);
    if (target) { window.ConversationBuffer?.reveal(target); target.classList.add('jump-target'); if (!navigationTouched && !cached) { target.scrollIntoView({block:'center'}); window.ConversationBuffer?.pause(); } }
    if (pendingViewRestore) {
      if (!navigationTouched) { restorePaneState(id, pendingViewRestore.modal); restoreReferenceFocus(pendingViewRestore.referenceFocus); transcript.scrollTop = pendingViewRestore.scroll; window.ConversationBuffer?.tail(); }
      pendingViewRestore = null;
    }
    if (!navigationTouched && ['conversation','transcript'].includes(document.activeElement.id)) { reconcileChatCursor(); paintChat(false); }
  } catch (error) {
    if (request === messageRequest) {
      if (older) historyIssue('Loading failed. Try Earlier messages again.', {error});
      else if (++messageRetries <= 3 && !(messageState.caughtUp && ['access','unavailable'].includes(liveStream.state))) {
        const rate = error.message.match(/Retry after ([0-9.]+) seconds/);
        nextDelay = rate ? Number(rate[1]) * 1000 : 1000 * 2 ** (messageRetries - 1);
        historyIssue('History load failed. Retrying ' + messageRetries + '/3.', {error});
      } else {
        historyIssue('History load failed.', {error, retry:true});
      }
      throw error;
    }
  } finally {
    if (request === messageRequest) {
      messageBusy = false;
      $('earlier').hidden = !messageState.before;
      $('earlier').disabled = false;
      $('refresh').disabled = false;
      if (typeof liveStream !== 'undefined') liveStream.hydrated();
      if (nextDelay !== null) scheduleMessages(nextDelay);
    }
  }
}

function placeEntries(nodes, previews) {
  const entries = $('entries'), keep = new Set([...nodes, ...previews]);
  for (const node of [...entries.children]) if (!keep.has(node)) node.remove();
  let expected = entries.firstChild;
  for (const node of keep) {
    if (node === expected) expected = expected.nextSibling;
    else entries.insertBefore(node, expected);
  }
}

function timeLabel(at) {
  const node = document.createElement('time');
  node.textContent = at ? new Date(at).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : '';
  return node;
}
function messageCard(item, text) {
  const card = document.createElement('article');
  card.dataset.role = item.source === 'user' ? 'user' : 'assistant';
  card.dataset.source = item.source;
  if (item.id) card.dataset.messageId = item.id;
  if(item.clientKey)card.dataset.clientKey=item.clientKey;
  const header = document.createElement('header');
  const date = timeLabel(item.createdAt);
  const label = document.createElement('span');
  label.textContent = ({ user:'YOU', assistant:'AI', agent:'AGENT' })[item.source] ?? String(item.source ?? 'EVENT').toUpperCase();
  label.className = 'message-role';
  if(item.liveDelivery)date.title='Delivered live · history syncing';
  card.setAttribute('aria-label', label.textContent === 'YOU' ? 'Your message' : label.textContent + ' message');
  header.append(label, date);
  card.append(header, text);
  return card;
}
async function messageNodes(items, id) {
    const visibility = showToolActivity;
    noteSent(id,RecentViews.mine(items)?.createdAt);
    items=Transcript.live(items);
    const existing = new Map([...$('entries').children].map(node=>[node.dataset.entryKey,node]));
    const nodes = await Promise.all(items.filter(item => visibleMessage(item) && (typeof item.text === 'string' && item.text.trim() || item.attachments?.length)).map(async item => {
      const entryKey = Transcript.key(item), serialized = JSON.stringify(item);
      const prior = existing.get(entryKey);
      if (prior?.entryValue === serialized) return prior;
      const card = messageCard(item, await window.richText.render(item, id, () => thread?.id === id ? navigationRequest : null));
      card.dataset.entryKey = entryKey;
      card.entryValue = serialized;
      if(item.sender?.id && ReferenceTargets.id(item.sender.id)) {
        const sender=document.createElement('a');sender.textContent='From '+(item.authorName || item.sender.relation || 'agent');
        const known=referenceNavigation.rows().find(row=>row.id===item.sender.id);
        referenceNavigation.bind(sender,{kind:known?.isCaptain||item.sender.relation==='captain'?'captain':'thread',id:item.sender.id,label:sender.textContent});
        card.firstElementChild.append(sender);
      }
      const menu=document.createElement('button');menu.type='button';menu.className='message-menu';menu.textContent='⋯';menu.title='Message actions'+keyHint('chatMenu');menu.setAttribute('aria-label','Message actions');
      menu.onclick=()=>messageMenu.open(card);card.firstElementChild.append(menu);
      return card;
    }));
    return visibility === showToolActivity ? nodes : messageNodes(items, id);
}

function updateSend() {
  $('send').disabled = !capability('send').supported || draft.disabled || !draft.value.trim();
  $('send').title=thread?.readOnly?'Read only. Send a message to its parent thread instead.':capability('send').supported?'Send message':capability('send').reason;
}

const shortcuts = $('shortcuts'), connection = $('connection');
let changingConnection = false;
function updateDrafts() {
  const rows = new Map(drafts);
  if (thread) rows.set(thread.id, draft.value);
  const items = new Map([...newThread.items(), ...history.map(view => view.item), thread].filter(Boolean).map(item => [item.id,item]));
  const saved = new Map([...outgoing.items.values()].map(entry => [entry.saved,entry]));
  const prior = new Map([...replyEdit.items].map(([id,edit]) => [edit.saved,id]));
  const result = [];
  for (const [key,text] of rows) {
    if (!text?.trim()) continue;
    const creation = newThread.drafts.find(item => item.key === key);
    if (creation) {
      const kind = creation.kind === 'captain' ? 'New Captain' : 'New thread';
      result.push({label:kind + ' · ' + newThread.projectName(creation.projectId), open:() => newThread.show(creation)});
      continue;
    }
    const entry = saved.get(key);
    const id = entry?.threadId ?? prior.get(key) ?? key;
    const item = items.get(id);
    const kind = entry ? entry.receiptId ? 'Outbox' : 'Unconfirmed send' : prior.has(key) ? 'Saved reply' : replyEdit.items.has(id) ? 'Edit' : 'Reply';
    const label = kind + ' · ' + (item?.code || item?.title || item?.name || (/^[\w-]+$/.test(id) ? id : 'Unavailable'));
    result.push({label, open:item && (() => openThread(item,{projectId:item.projectId,focus:'draft'}).catch(fail))});
  }
  return result;
}
function reviewUpdateDrafts() {
  const rows = updateDrafts();
  const list = $('update-drafts');
  list.replaceChildren(...rows.map(({label,open}) => {
    const row = document.createElement(open ? 'button' : 'div');
    row.textContent = open ? label : label + ' — reopen the original project or check access.';
    if (open) row.onclick = event => {
      if (!event.isTrusted || changingConnection || newThread.busy) return;
      $('mac-update').close();
      open();
    };
    return row;
  }));
  return rows.map(row => row.label);
}
function updateBlocker(includeDrafts = true) {
  if (pending || outgoing.queued || newThread.busy || changingConnection || document.body.inert || document.querySelector('dialog[open]:not(#mac-update)'))
    return 'Finish the current action before updating.';
  if (includeDrafts && updateDrafts().length)
    return 'Finish or clear your drafts before updating. Drafts only live in this session.';
  return '';
}
async function changeConnection(action) {
  if (changingConnection || pending || newThread.busy) { $('connection-mode').value = demoMode ? 'mock' : 'live'; throw Error('Wait for the active send or creation before switching.'); }
  changingConnection = true;
  if (thread) drafts.set(thread.id, draft.value);
  document.body.inert = true;
  try {
    await desk.stashDrafts([...drafts].slice(-100));
    const result = await action();
    if (result?.needsKey) { $('connection-mode').value = demoMode ? 'mock' : 'live'; connection.showModal(); $('key').focus(); return; }
    resetChatProjection();
    location.reload();
  } catch (error) { $('connection-mode').value = demoMode ? 'mock' : 'live'; if (thread) liveStream.select(thread); throw error; }
  finally { document.body.inert = false; changingConnection = false; }
}
$('connection-mode').onchange = () => { $('key-error').textContent = ''; changeConnection(() => desk.setMode($('connection-mode').value)).catch(error => { if (connection.open) $('key-error').textContent = error.message; else fail(error); }); };
$('forget-key').onclick = () => changeConnection(() => desk.forgetKey()).catch(error => $('key-error').textContent = error.message);
$('help').onclick = () => { clearKeySequence(); shortcuts.showModal(); };
$('connect').onclick = () => { clearKeySequence(); $('key-error').textContent = ''; connection.showModal(); $('key').focus(); };
$('status-connection').onmousedown = event => event.preventDefault();
$('status-connection').onclick = () => $('connect').click();
$('close-connect').onclick = () => connection.close();
connection.onclose = () => { $('key').value = ''; };
$('key-form').onsubmit = async event => {
  event.preventDefault();
  $('save-key').disabled = true;
  try {
    const candidate = $('key').value.trim(); $('key').value = '';
    await changeConnection(() => desk.connect(candidate, $('remember-key').checked));
  } catch (error) {
    if (connection.open) $('key-error').textContent = error.message;
    else fail(error);
  } finally {
    $('save-key').disabled = false;
  }
};
projectPicker.onchange = () => selectProject().catch(fail);
$('more').onclick = () => loadThreads(true).catch(fail);
$('earlier').onclick = () => loadMessages(true).catch(fail);
$('newer').onclick = () => {
  transcript.focus({preventScroll:true});
  messageRetries = 0;
  messageState.stalls = 0;
  messageStatus('Retrying history…', true);
  loadMessages().catch(fail);
};
async function reloadThread() {
  if (!thread) { say('Open a thread to reload it.'); return; }
  ++messageRequest; messageBusy = false; client.cancelContent().catch(()=>{});
  autoPages = 0; messageRetries = 0; messageState.forwardSeen = []; messageState.stalls = 0; clearTimeout(messageTimer);messageTimer=null;
  const id = thread.id;
  say('Reloading thread…');
  liveStream.select(thread);
  if (workTree.enabled) workTree.refresh(true).catch(()=>{});
  try {
    await loadMessages();
    if (thread?.id === id && !messageBusy) say(messageState.caughtUp ? 'Thread reloaded.' : '', 4000);
  } catch (error) { if (thread?.id === id) fail(error); }
}
$('refresh').onclick = reloadThread;
draft.addEventListener('limit',()=>say('Reply limit is 30000 characters. Paste canceled.'));
draft.oninput = () => { if (thread) drafts.set(thread.id, draft.value); updateSend(); };
$('composer').onsubmit = async event => {
  event.preventDefault();
  if (event.submitter !== $('send') || $('send').disabled) return;
  const { id } = thread;
  const text = draft.value;
  const edit=replyEdit.items.get(id),editOf=edit?.editOf,recalled=replyEdit.failedKeys.get(id);
  const same=entry=>entry.threadId===id&&entry.text===text.trim()&&entry.editOf===editOf&&entry.state==='failed';
  const entry=[...outgoing.items.values()].reverse().find(same)||(recalled&&same(recalled)?recalled:{threadId:id,text:text.trim(),clientKey:crypto.randomUUID(),createdAt:new Date().toISOString(),model:conversationControls.choices.get(id),...(editOf?{editOf}:{})});
  const sent=outgoing.submit(entry);
  if(!sent)return;
  replyEdit.failedKeys.delete(id);
  if(composer.clearSent(id,entry.text))drafts.delete(id);
  replyEdit.finish(id);
  await sent;
};

document.addEventListener('focusin', event => {
  const region = event.target.closest('aside, section, #composer');
  if (region) {
    pane = region.id;
    viewFocus = draft.contains(event.target) ? 'draft' : event.target.dataset.id ? 'thread:' + event.target.dataset.id : event.target.id || region.id;
  }
  keyboardMode();
});

const scriptsReady = new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
desk.status().then(async status => {
  await scriptsReady;
  for (const [id, text] of status.drafts || []) drafts.set(id, text);
  outgoing.restore(status.drafts);replyEdit.restore(status.drafts);
  demoMode = status.demo;
  providerInfo = status.provider;
  outbox.render();
  $('new-thread-button').title=capability('create').supported?'Create conversation':capability('create').reason;
  connectionNotice = status.warning || '';
  $('connection-mode').value = demoMode ? 'mock' : 'live';
  $('saved-key-status').textContent = status.saved ? 'A saved key is available. Mock keeps it dormant.' : 'No saved key. Environment credentials are never saved automatically.';
  if (status.warning) $('saved-key-status').textContent += ' ' + status.warning;
  $('forget-key').disabled = !status.saved && !status.connected;
  $('connection-state').textContent = demoMode ? 'DEMO · SAMPLE DATA' : status.connected ? 'CONNECTED' + (status.source === 'session' ? ' · SESSION ONLY' : status.source === 'environment' ? ' · ENV' : '') : 'OFFLINE';
  if (status.dev && await devReload.restore(status)) return;
  if (status.connected) await projects();
  else say('Connect to browse your projects, or launch with --demo for sample data.');
  if (status.warning) say(status.warning);
}).catch(fail);
