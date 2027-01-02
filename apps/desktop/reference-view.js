let referenceTarget = null, referenceDialog = null;
const referenceNodes = new WeakMap();
function referenceFocus() {
  const node=document.activeElement.closest('[data-reference]'),card=node?.closest('article');
  if(!card)return null;
  const target=referenceNodes.get(node);
  return {messageId:card.dataset.messageId,index:[...card.querySelectorAll('[data-reference]')].indexOf(node),kind:target.kind,id:target.id,fileId:target.fileId};
}
function restoreReferenceFocus(saved) {
  if(!saved)return;
  const card=[...$('entries').children].find(node=>node.dataset.messageId===saved.messageId);
  const node=card?.querySelectorAll('[data-reference]')[saved.index],target=node&&referenceNodes.get(node);
  if(target&&target.kind===saved.kind&&target.id===saved.id&&target.fileId===saved.fileId)node.focus({preventScroll:true});
}
function referenceRows() {
  const data = workTree.enabled ? workTree.state.data : catalog;
  return [...(data?.threads ?? []),...(data?.captains ?? []).map(item=>({...item,isCaptain:true}))];
}
function referenceCodeContext() {
  const data=workTree.enabled ? workTree.state.data : catalog;
  return {rows:referenceRows(),prefixes:(data?.projects??[]).map(item=>item.code).filter(Boolean),code:providerInfo?.links?.code,lookup:capability('links').supported};
}
function currentReference() {
  const focused=document.activeElement.closest('[data-reference],.image-button');
  if(focused?.closest('#entries'))return focused;
  const piece = chatText().pieces.find(p=>chatPosition >= p.start && chatPosition < p.end);
  const node = piece && (piece.node.nodeType === Node.TEXT_NODE ? piece.node.parentElement : piece.node);
  return node?.closest('[data-reference]') ?? (piece?.object ? node : null);
}
function lineReference() {
  const {text,pieces}=chatText(),newline=text.indexOf('\n',chatPosition),end=newline<0?text.length:newline;
  const piece=pieces.find(p=>p.node.nodeType===Node.TEXT_NODE&&p.start>=chatPosition&&p.start<end&&p.node.parentElement.closest('[data-reference]'));
  return piece?.node.parentElement.closest('[data-reference]') ?? null;
}
function leaveReferenceControl(node,opening) {
  const article=node.closest('article'),pieces=chatText().pieces;
  const piece=pieces.find(p=>node.contains(p.node)) ?? (opening?null:pieces.find(p=>article.contains(p.node)));
  if(!piece)return false;
  $('conversation').focus({preventScroll:true});
  chatPosition=piece.start;paintChat();keyboardMode();
  return true;
}
async function openCodeReference(code) {
  const request=navigationRequest,source=thread?.id;
  say('Looking up '+code+'…');
  const moved=()=>request!==navigationRequest||changingConnection||thread?.id!==source;
  let result;
  try {result=await client.resolveLink(code);}
  catch(error) {if(moved())return;throw error;}
  if(moved())return;
  const {item:found,url}=result;
  if(!found){
    say(providerInfo.name+' could not find '+code+'.'+(url?' Opening it in the browser instead.':''));
    return url?desk.openLink(url):undefined;
  }
  say('');
  const item=referenceRows().find(row=>row.id===found.id) ?? found;
  return openThread(item,{projectId:item.projectId,focus:'conversation'});
}
function referenceLabel(node) {
  const target=referenceNodes.get(node);
  return target ? target.kind+': '+(target.label || target.id || 'reference') : node.matches('.diagram')?'diagram':'image';
}
function closeReferenceView() {
  const dialog = referenceDialog;
  referenceDialog = null;
  if (dialog) { dialog.onclose = null; dialog.close(); dialog.remove(); }
  referenceTarget = null;
}
function bindReference(node, target) {
  node.dataset.reference = '';
  node.setAttribute('role','link');
  node.tabIndex = 0;
  node.title = target.kind === 'external' ? 'Open in external browser' : target.kind === 'unavailable' ? target.reason : target.kind === 'code' ? 'Resolve reference · gd / Enter' : 'Open reference · gd / Enter';
  referenceNodes.set(node,target);
  node.onclick = event => {
    event.preventDefault();
    if(!node.isConnected)return;
    openReference(target).catch(fail);
  };
  node.onkeydown = event => {if(event.key==='Enter'){event.preventDefault();event.stopPropagation();openReference(target).catch(fail);}};
  return node;
}
function showDiagram(dialog,source) {
  const view=source.cloneNode(true),svg=view.querySelector('svg'),{width,height}=svg.viewBox.baseVal;
  const controls=document.createElement('div');controls.className='diagram-zoom';
  let scale=1;
  const resize=next=>{
    const x=(view.scrollLeft+view.clientWidth/2)/view.scrollWidth,y=(view.scrollTop+view.clientHeight/2)/view.scrollHeight;
    scale=Math.min(8,Math.max(.1,next));
    svg.style.width=width*scale+'px';svg.style.height=height*scale+'px';
    view.scrollLeft=x*view.scrollWidth-view.clientWidth/2;view.scrollTop=y*view.scrollHeight-view.clientHeight/2;
  };
  const fit=()=>resize(Math.min(2,(view.clientWidth-36)/width,(view.clientHeight-36)/height));
  const actions={'+':()=>resize(scale*1.25),'-':()=>resize(scale/1.25),'0':fit};
  for(const [key,label] of [['-','Zoom out · −'],['0','Fit · 0'],['+','Zoom in · +']]) {
    const node=document.createElement('button');node.type='button';node.textContent=label;node.onclick=actions[key];controls.append(node);
  }
  svg.style.maxWidth='none';
  view.setAttribute('aria-label','Diagram · + and - zoom, 0 fits, h j k l or arrow keys move');
  const moves={h:[-1,0],l:[1,0],k:[0,-1],j:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  dialog.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.target.closest('pre'))return;
    const key=event.key==='='?'+':event.key,move=moves[key];
    if(!move&&!actions[key])return;
    event.preventDefault();
    if(move)view.scrollBy(move[0]*64,move[1]*64);else actions[key]();
  });
  dialog.classList.add('diagram-viewer');
  dialog.append(controls,view);
  fit();view.focus();
}
function showPage(dialog,status,html,label) {
  const frame=document.createElement('iframe');
  frame.title=label || 'HTML page';
  frame.setAttribute('sandbox','allow-same-origin');
  frame.srcdoc=html;
  frame.onload=()=>{
    const page=frame.contentDocument;
    page.addEventListener('click',event=>{
      const link=event.target.closest?.('a[href],area[href]');
      if(!link)return;
      event.preventDefault();
      const href=link.getAttribute('href');
      if(href.startsWith('#')){page.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView();return;}
      if(/^https?:$/.test(link.protocol))desk.openLink(link.href).catch(fail);
    });
    page.addEventListener('keydown',event=>{
      const {key,code,ctrlKey,metaKey,altKey,shiftKey,repeat}=event;
      if(!dialog.dispatchEvent(new KeyboardEvent('keydown',{key,code,ctrlKey,metaKey,altKey,shiftKey,repeat,bubbles:true,cancelable:true})))event.preventDefault();
    });
    status.textContent=page.scripts.length?'Scripts are off here. For the full page, save the file and open it in your browser.':'';
    frame.contentWindow.focus();
  };
  dialog.classList.add('page-viewer');
  dialog.append(frame);
}
let markdownSidecar=null;
async function openMarkdownSidecar(target) {
  if(markdownSidecar){
    const current=markdownSidecar.target;
    if(current.threadId===target.threadId&&current.fileId===target.fileId)return markdownSidecar.focus();
    if(markdownSidecar.dirty()){
      markdownSidecar.focus();
      markdownSidecar.close.click();
      return;
    }
    markdownSidecar.remove(false);
  }
  const dialog=document.createElement('div'), heading=document.createElement('h2');
  const close=document.createElement('button'), save=document.createElement('button'), status=document.createElement('p');
  dialog.id='markdown-sidecar';
  dialog.dataset.workspacePane='markdown';
  dialog.setAttribute('role','complementary');
  dialog.setAttribute('aria-label',target.label||'Markdown');
  heading.textContent=target.label||'Markdown';
  close.textContent='Close';
  status.setAttribute('role','status');
  status.textContent='Loading Markdown…';
  const valid=()=>markdownSidecar?.dialog===dialog;
  const remove=(restore=true)=>{
    if(!valid())return;
    markdownSidecar=null;
    dialog.dispatchEvent(new Event('close'));
    dialog.remove();
    layoutView.apply();
    if(restore)focusWindow('conversation');
  };
  markdownSidecar={dialog,target,close,remove,dirty:()=>false,focus:()=>close.focus()};
  close.onclick=()=>remove();
  dialog.append(heading,close,status);
  document.querySelector('main').append(dialog);
  layoutView.apply();
  close.focus();
  try {
    const {text}=await desk.media(target.threadId,target.fileId,'markdown');
    if(valid())showMarkdown({dialog,heading,close,status,save,target,valid,text});
  }catch(error){if(valid())status.textContent='Could not open Markdown. '+error.message;}
}
function showMarkdown({dialog, heading, close, status, save, target, valid, text}) {
  const toolbar=document.createElement('div'), toggle=document.createElement('button');
  const preview=document.createElement('div'), editor=document.createElement('div');
  const mode=document.createElement('span');
  const panes=document.createElement('div'), split=document.createElement('button');
  panes.className='markdown-panes';
  panes.append(editor,preview);
  preview.setAttribute('aria-label','Markdown preview');
  let live=false, refresh, prefixTimer, prefix='', previewCommand=false;
  const discard=document.createElement('button');
  toolbar.className='markdown-tools';
  preview.className='markdown';
  preview.tabIndex=0;
  editor.id='markdown-editor';
  editor.hidden=discard.hidden=true;
  const vim=new ComposerEngine.Controller(editor,()=>{
    discard.hidden=true;
    status.textContent='';
    draw();
    if(live){
      clearTimeout(refresh);
      refresh=setTimeout(()=>{if(live&&valid())render();},100);
    }
  },{inputId:'markdown-input',label:()=>'Markdown source',placeholder:()=>'',lineNumbers:true,limit:200000});
  const source=()=>vim.view?editor.value:text;
  let saved=text;
  markdownSidecar.dirty=()=>source()!==saved;
  markdownSidecar.focus=()=> (editor.hidden?preview:editor).focus();
  status.textContent='';
  function draw() {
    mode.textContent=(editor.hidden||preview.contains(document.activeElement)?'PREVIEW':vim.mode().toUpperCase())+(source()!==saved?' [+]':'');
    if(!status.textContent)status.textContent=live?'Leader w h/l focus · Leader w c close pane · Leader w o keep only · :w save a copy':
      'Leader w h chat · '+(editor.hidden?'j/k scroll · e edit · q close':':preview render · :w save a copy · :q close');
  }
  editor.addEventListener('editor-mode-change',draw);
  editor.addEventListener('limit',()=>{status.textContent='200,000 character limit. Change canceled.';});
  dialog.addEventListener('close',()=>{clearTimeout(refresh);clearTimeout(prefixTimer);vim.remove('markdown');},{once:true});
  const render=()=>{
    try {
      preview.replaceChildren(richText.markdownFragment(source()));
      return true;
    } catch(error) {
      status.textContent='Could not preview Markdown. '+error.message;
      return false;
    }
  };
  if(!render())return;
  function layout(view){
    if(view!=='edit'&&!render())return;
    live=view==='split';
    dialog.classList.toggle('markdown-split',live);
    layoutView.schedule();
    preview.hidden=view==='edit';
    editor.hidden=view==='preview';
    split.textContent=live?'Close preview':'Live split';
    toggle.hidden=live;
    toggle.textContent=editor.hidden?'Edit':'Preview';
    if(editor.hidden)preview.focus();
    else {
      if(!vim.view){
        editor.disabled=false;
        vim.switchTo('markdown',text);
      }
      vim.normal();
      vim.measure(true);
    }
    status.textContent='';
    draw();
  }
  toggle.textContent='Edit';
  toggle.onclick=()=>layout(editor.hidden?'edit':'preview');
  split.textContent='Live split';
  split.onclick=()=>layout(live?'edit':'split');
  panes.addEventListener('focusin',draw);
  save.textContent='Save a copy…';
  const write=async(quit=false,fromPreview=false)=>{
    if(save.disabled)return;
    const copy=source();
    save.disabled=true;
    try {
      const result=await desk.media(target.threadId,target.fileId,'save',copy);
      if(!valid())return;
      if(result.canceled){status.textContent='Save canceled.';return;}
      saved=copy;
      discard.hidden=true;
      status.textContent=source()!==saved?'Unsaved changes':result.downloaded?'Download started.':'Copy saved.';
      draw();
      if(quit && source()===saved)closePane(fromPreview);
    }catch(error){status.textContent='Could not save a copy. '+error.message;}
    finally{save.disabled=false;}
  };
  save.onclick=()=>write();
  discard.textContent='Discard changes';
  const leave=close.onclick;
  discard.onclick=leave;
  close.onclick=()=>{
    if(source()===saved)return leave();
    if(!dialog.contains(document.activeElement))markdownSidecar.focus();
    status.textContent='Unsaved changes. :w saves a copy · :q! discards.';
    discard.hidden=false;
  };
  function closePane(fromPreview,force=false){
    if(live)layout(fromPreview?'edit':'preview');
    else if(force)leave();
    else close.click();
  }
  editor.addEventListener('editor-command',event=>{
    event.preventDefault();
    const {name,bang}=event.detail;
    const fromPreview=previewCommand;
    previewCommand=false;
    setTimeout(()=>{
      if(!valid())return;
      if(name==='preview')layout('preview');
      else if(name==='vsplit')layout('split');
      else if(name==='only')layout(fromPreview?'preview':'edit');
      else if(name==='quit'||name==='close')closePane(fromPreview,bang);
      else if(name==='xit' && source()===saved)closePane(fromPreview);
      else write(name!=='write',fromPreview);
    });
  });
  dialog.addEventListener('keydown',event=>{
    const fromPreview=preview.contains(event.target);
    if(!fromPreview&&!vim.prompt())previewCommand=false;
    if(event.isComposing||event.metaKey||event.altKey||event.defaultPrevented||editor.contains(event.target)&&(vim.prompt()||!vim.idle()))return;
    if(event.target.closest('button')&&event.key===' ')return;
    const key=Keymaps.eventKey(event);
    if(['Control','Shift','Alt','Meta'].includes(event.key))return;
    const leader=Keymaps.parse(keyConfig.leader,'',keyMac)[0];
    const previous=prefix;
    prefix='';
    clearTimeout(prefixTimer);
    if(previous==='window'){
      if(key==='v')layout('split');
      else if(key==='c'||key==='q')closePane(fromPreview);
      else if(key==='o'&&live)layout(fromPreview?'preview':'edit');
      else if((key==='h'||key==='w')&&(!live||!fromPreview))focusWindow('conversation');
      else if(live&&['h','l','w'].includes(key))(key==='l'?preview:editor).focus();
    }else if(key==='C:h'&&(!live||!fromPreview))focusWindow('conversation');
    else if(live&&(key==='C:h'||key==='C:l'))(key==='C:h'?editor:preview).focus();
    else if(previous==='leader'&&key==='w'||key==='C:w')prefix='window';
    else if(key===leader)prefix='leader';
    else return;
    if(prefix)prefixTimer=setTimeout(()=>{prefix='';},keyConfig.timeout);
    event.preventDefault();
    event.stopPropagation();
  },true);
  let pendingG=false;
  preview.onkeydown=event=>{
    if(event.metaKey||event.altKey||event.isComposing)return;
    const key=event.ctrlKey?'Ctrl-'+event.key:event.key;
    const gg=pendingG && key==='g';
    pendingG=key==='g'&&!gg;
    if(gg)preview.scrollTop=0;
    else if(key==='G')preview.scrollTop=preview.scrollHeight;
    else if(key==='j'||key==='k')preview.scrollTop+=(key==='j'?1:-1)*parseFloat(getComputedStyle(preview).lineHeight);
    else if(key==='Ctrl-d'||key==='Ctrl-u')preview.scrollTop+=(key==='Ctrl-d'?1:-1)*preview.clientHeight/2;
    else if(key==='q')closePane(true);
    else if(['e','i','/',':'].includes(key)){
      previewCommand=live&&key===':';
      if(live)editor.focus();else toggle.click();
      if(key==='i')vim.insert();
      else if(key!=='e')vim.key(key);
    }
    else if(!pendingG)return;
    event.preventDefault();
  };
  dialog.onkeydown=event=>{
    if(event.key==='Escape'){
      event.preventDefault();
      if(!editor.contains(event.target))focusWindow('conversation');
    }
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'){event.preventDefault();save.click();}
  };
  close.textContent='Close';
  dialog.classList.add('markdown-viewer');
  const focused=dialog.contains(document.activeElement);
  toolbar.append(mode,heading,toggle,split,save,close);
  dialog.replaceChildren(toolbar,panes,status,discard);
  draw();
  if(focused)preview.focus();
}
async function showReferenceView(target, preview = false) {
  const restore=preview ? globalThis.imagePreviewReturn?.() : null;
  closeReferenceView();
  referenceTarget = preview ? null : target;
  const request = navigationRequest;
  const dialog = document.createElement('dialog');
  dialog.className = 'image-viewer reference-viewer';
  dialog.setAttribute('aria-label',target.label || 'Reference');
  const close = document.createElement('button'); close.type='button';close.textContent='Close preview · Esc';
  const leave = () => {
    if(referenceDialog!==dialog)return;
    if(preview){closeReferenceView();if(request===navigationRequest&&thread?.id===target.threadId)restore?.();}
    else traverseHistory(-1).catch(fail);
  };
  close.onclick = leave;
  dialog.oncancel = event => {event.preventDefault();leave();};
  dialog.onclose = leave;
  const heading = document.createElement('h2');heading.textContent=target.label || 'Reference';
  const status = document.createElement('p');status.setAttribute('role','status');
  dialog.append(close,heading,status);document.body.append(dialog);referenceDialog=dialog;
  dialog.showModal();close.focus();
  const valid = () => referenceDialog===dialog && request===navigationRequest && thread?.id===target.threadId && !changingConnection;
  if (target.kind === 'diagram') {
    const card=[...$('entries').children].find(node=>node.dataset.messageId===target.messageId);
    const block=card?.querySelectorAll('.code-block')[target.index],code=block?.querySelector('pre code'),diagram=block?.querySelector('.diagram');
    if(diagram?.querySelector('svg')){showDiagram(dialog,diagram);dialog.append(status);}
    status.textContent=code ? 'Diagram source · read-only' : 'Source is no longer loaded.';
    if(code){const pre=document.createElement('pre');pre.textContent=code.textContent;richText.scrollable(pre,'Diagram source · scroll with arrow keys');dialog.append(pre);}
    return;
  }
  const save=document.createElement('button');save.type='button';save.textContent='Save file…';
  save.onclick=async()=>{save.disabled=true;try{const result=await desk.media(target.threadId,target.fileId,'save');if(valid())status.textContent=result.canceled?'Save canceled.':'Saved.';}catch(error){if(valid())status.textContent='Could not save this file. '+error.message;}finally{save.disabled=false;}};
  dialog.append(save);
  if (target.html) {
    status.textContent='Loading page…';
    try {
      const {html}=await desk.media(target.threadId,target.fileId,'document');
      if(valid())showPage(dialog,status,html,target.label);
    } catch(error) {if(valid())status.textContent='Could not open this page. '+error.message;}
    return;
  }
  if (target.audio) {
    status.textContent='Loading audio…';
    try {
      const {data}=await desk.media(target.threadId,target.fileId,'audio');
      if(!valid())return;
      const audio=document.createElement('audio');audio.controls=true;audio.src=data;
      audio.onerror=()=>{status.textContent='This audio format cannot be played here. Save the file to open it in another app.';};
      dialog.append(audio);status.textContent='';
      audio.play().catch(()=>{});
    } catch(error) {if(valid())status.textContent='Could not play this file. '+error.message;}
    return;
  }
  if (target.video) {
    status.textContent='Loading clip…';
    try {
      const video=await window.openClip(target.threadId,target.fileId,{valid});
      if(!video)return;
      dialog.append(video);status.textContent='';video.focus();
      video.play().catch(()=>{});
    } catch(error) {if(valid())status.textContent='Could not play this clip. '+error.message;}
    return;
  }
  if (!target.image) {status.textContent='This file cannot be navigated internally. Use Save file to open it in another app.';return;}
  status.textContent='Loading image…';
  try {
    const result=await desk.media(target.threadId,target.fileId,'preview');
    if(!valid())return;
    const image=new Image();image.alt=target.label;image.src=result.data;await image.decode();
    if(!valid())return;
    status.textContent=target.snapshot?'Delivered Drive copy · not a live Drive viewer':'Image preview';dialog.append(image);
  } catch {if(valid())status.textContent='Image unavailable. Close and retry.';}
}
async function hydrateReferenceContext(target, request) {
  try {
    const resolved=await client.reference(target.kind,target.id);
    if(request!==navigationRequest||changingConnection||thread?.id!==target.id)return;
    thread=resolved;
    if(resolved.readOnly){draft.disabled=true;updateSend();liveStream.select(thread);say('This thread is read only. Send a message to its parent thread instead.',8000);}
    project=resolved.projectId;projectPicker.value=project;
    $('title').textContent=titleOf(resolved);$('thread-code').textContent=resolved.code||resolved.id;
    if(history[historyIndex]){history[historyIndex].item=resolved;history[historyIndex].projectId=project;}
    if(workTree.enabled){const key=resolved.isCaptain?'captains':'threads';workTree.state.data={...workTree.state.data,[key]:[...workTree.state.data[key].filter(row=>row.id!==resolved.id),...(resolved.readOnly?[]:[resolved])]};workTree.render();}
    keyboardMode();
  }catch{
    if(request!==navigationRequest||changingConnection||thread?.id!==target.id)return;
    thread={...thread,title:'Reference unavailable'};$('title').textContent=thread.title;
    if(history[historyIndex])history[historyIndex].item=thread;
    if(workTree.enabled){const key=thread.isCaptain?'captains':'threads';workTree.state.data={...workTree.state.data,[key]:workTree.state.data[key].map(row=>row.id===thread.id?thread:row)};workTree.render();}
    say('Reference unavailable or access denied. Back returns to the source.');
  }
}
async function openReference(target) {
  if (changingConnection) return;
  if(target.markdown)return openMarkdownSidecar(target);
  if(target.kind==='external'){await desk.openLink(target.url);return;}
  if(target.kind==='unavailable'){say(target.reason);return;}
  if(['thread','captain','code'].includes(target.kind)) {
    const rows=referenceRows();
    const {item,error}=ReferenceTargets.entity(target,rows);
    if(item){const hydration=openThread(item,{projectId:item.projectId,focus:'conversation'});if(item.referencePending)await hydrateReferenceContext(item.referencePending,navigationRequest);return hydration;}
    if(target.kind==='code'&&capability('links').supported&&!error.includes('ambiguous'))return openCodeReference(target.id);
    if(target.kind==='code'){say(error.includes('ambiguous') ? error : 'Cannot resolve '+target.id+': no exact thread mapping or supported code lookup. This may also be an issue code.');return;}
    if(rows.some(row=>row.id===target.id)||!ReferenceTargets.openable(providerInfo.links,target.id)){say(error);return;}
    const hydration=openThread({id:target.id,title:'Loading reference…',isCaptain:target.kind==='captain',referencePending:target},{focus:'conversation'});
    await hydrateReferenceContext(target,navigationRequest);
    return hydration;
  }
  if(target.kind==='message') {
    if(![...$('entries').children].some(node=>node.dataset.messageId===target.id)){say('Message is not loaded in this conversation. Load its history first.');return;}
    return openThread(thread,{target:target.id,focus:'conversation'});
  }
  if(historyIndex>=0)history[historyIndex]=captureView();
  ++navigationRequest;
  closeReferenceView();
  referenceTarget=target;
  history=RecentViews.visit(history,historyIndex,captureView());
  historyIndex=history.length-1;historyControls();
  return showReferenceView(target);
}
function openChatDocument(){
  const node=currentReference()??lineReference();
  const target=referenceNodes.get(node);
  if(target?.markdown)return openMarkdownSidecar(target);
  if(markdownSidecar)return markdownSidecar.focus();
  say('Move to a Markdown attachment and press gd.');
}
function openCurrentReference() {
  const node=currentReference() ?? lineReference();
  if(!node){say('No reference under or after the chat cursor on this line.');return;}
  const target=referenceNodes.get(node);
  if(target)return openReference(target);
  if(node.matches('.image-button')){node.click();return;}
  if(node.matches('.diagram')) {
    const card=node.closest('article');
    return openReference({kind:'diagram',threadId:thread.id,messageId:card.dataset.messageId,index:[...card.querySelectorAll('.code-block')].indexOf(node.closest('.code-block')),label:'Diagram'});
  }
}
globalThis.referenceNavigation={bind:bindReference,open:openReference,rows:referenceRows,codes:referenceCodeContext,register:(node,target)=>referenceNodes.set(node,target),preview:target=>showReferenceView(target,true)};
