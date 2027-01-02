const workActivity={
  model:new ActivityState.State(),data:{threads:[],captains:[],projects:[]},tasks:null,tasksError:'',locked:false,note:'',undos:[],edits:0,saving:null,unsaved:false,groups:[],column:0,rows:[],layout:'columns',origin:null,originId:null,request:0,timer:null,paintTimer:null,loading:false,error:'',updated:0,attention:null,
  visible(){return this.dialog.open||Boolean(this.attention&&!this.attention.element.hidden);},
  prime(){
    if(workTree.state.updated>this.updated){this.data=workTree.state.data;this.updated=workTree.state.updated;}
    else if(!this.updated)this.data=catalog||this.data;
  },
  async openSplit(lens='needs',host=$('attention-host')??undefined){
    if(changingConnection||document.querySelector('dialog[open]'))return;
    clearKeySequence();
    if(!globalThis.AttentionList){
      if(!this.attentionModule)this.attentionModule=new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src='attention-list.js';script.onload=resolve;script.onerror=()=>{this.attentionModule=null;script.remove();reject(Error('Could not load attention list'));};document.head.append(script);
      });
      await this.attentionModule;
    }
    if(changingConnection||document.querySelector('dialog[open]'))return;
    if(!document.querySelector('link[href="attention-list.css"]')){const style=document.createElement('link');style.rel='stylesheet';style.href='attention-list.css';document.head.append(style);}
    if(this.attention&&!this.attention.element.hidden){this.attention.setLens(lens);return;}
    this.origin=document.activeElement;this.originId=this.origin.closest('#threads button')?.dataset.id;
    this.restoreReading=captureReadingLayout();
    this.prime();this.error='';this.loading=false;
    if(!this.attention)this.attention=new AttentionList({
      snapshot:lens=>({items:this.model.locations(this.data,{lens,stale:this.stale()}),health:this.health()}),
      preview:item=>this.preview(item),
      open:item=>openThread(item,{projectId:item.projectId,focus:'conversation'}).catch(fail),
      refresh:()=>this.refresh(),onClose:restore=>this.closed(restore)
    });
    this.attention.show(lens,host);
    await this.refresh();
  },
  stale(){return Boolean(this.error||!this.updated||Date.now()-this.updated>120000||!demoMode&&workTree.state.stale);},
  snapshotHealth(){return (demoMode?'Mock contexts':'Available API contexts')+' · '+(this.error?'Stale · '+this.error:this.loading?'Refreshing…':this.stale()?'Unknown / stale snapshot':'Current snapshot');},
  health(){return this.snapshotHealth()+' · recent: observed turns / local replies only · 60s polling';},
  preview(item){
    const loaded=messageCache.get(item.id)?.items.findLast(entry=>['assistant','user'].includes(entry.source)&&typeof entry.text==='string'&&entry.text.trim());
    return item.ask?.text||item.completion?.text||(loaded?'Loaded message · '+loaded.text.slice(0,1200):'Latest message not loaded. Open the conversation to inspect context. No decision details inferred.');
  },
  closed(restore=true){
    ++this.request;clearTimeout(this.timer);clearTimeout(this.paintTimer);this.timer=null;this.paintTimer=null;this.loading=false;
    const origin=this.origin;this.origin=null;
    if(restore&&origin){if(origin.isConnected)origin.focus({preventScroll:true});else if(this.originId)workTree.focus(this.originId);else $('conversation').focus({preventScroll:true});this.restoreReading?.();}
    this.restoreReading=null;keyboardMode();
  },
  selected(){return this.groups[this.column]?.[this.rows[this.column]];},
  async loadTasks(){
    if(this.unsaved)return this.saveTasks();
    const edits=this.edits;
    try{
      const {board,error}=await client.taskBoard();
      if(edits!==this.edits||this.saving)return;
      this.tasks=board;this.locked=Boolean(error);this.tasksError=error||'';
    }catch(error){if(edits!==this.edits||this.saving)return;this.locked=!this.tasks;this.tasksError='Board not loaded: '+error.message;}
    if(this.dialog.open)this.render();
  },
  saveTasks(){
    this.unsaved=true;
    return this.saving??=this.writeTasks();
  },
  async writeTasks(){
    try{
      let edits;
      do{edits=this.edits;await client.saveTaskBoard(this.tasks);}while(edits!==this.edits);
      this.unsaved=false;this.tasksError='';
    }catch(error){this.tasksError='Board not saved: '+error.message;}
    finally{this.saving=null;if(this.dialog.open)this.render();}
  },
  change(next,{id=this.selected()?.id,column=this.column,note='',undo=true}={}){
    if(undo){this.undos.push({tasks:this.tasks,id:this.selected()?.id,column:this.column});this.undos=this.undos.slice(-50);}
    this.tasks=next;this.edits++;this.note=note;this.defaultPending=false;
    this.groups=TaskBoard.groups(next,this.model.boardRows(this.data));
    const found=id?this.groups.findIndex(items=>items.some(item=>item.id===id)):-1;
    this.column=found>=0&&column===this.column?found:Math.min(column,next.columns.length-1);
    if(found===this.column)this.rows[found]=this.groups[found].findIndex(item=>item.id===id);
    this.render(false,true);this.board.focus({preventScroll:true});this.saveTasks();
  },
  async assign(items,column){
    const visible=TaskBoard.groups(this.tasks,this.model.boardRows(workTree.state.data));
    this.undos.push({tasks:this.tasks,id:items[0].id,column:Math.max(0,visible.findIndex(rows=>rows.some(row=>row.id===items[0].id)))});this.undos=this.undos.slice(-50);
    this.tasks=TaskBoard.assign(this.tasks,visible,items.map(item=>item.id),column);
    await this.storeTasks();
  },
  async storeTasks(){
    this.edits++;await this.saveTasks();
    if(this.unsaved)throw Error(this.tasksError+' Open the board to retry.');
  },
  editable(){
    if(this.tasks&&!this.locked)return true;
    this.note='';this.render();return false;
  },
  moveCard(across,down){
    if(!this.editable())return;
    const row=this.rows[this.column],next=across?TaskBoard.relabel(this.tasks,this.groups,this.column,row,across):TaskBoard.reorder(this.tasks,this.groups,this.column,row,down);
    if(next)this.change(next,{note:across?'Moved to '+next.columns[this.column+across].name:''});
  },
  undo(){
    if(!this.editable())return;
    const last=this.undos.pop();
    if(last)this.change(last.tasks,{id:last.id,column:last.column,note:'Undone',undo:false});
    else{this.note='Nothing to undo';this.render();}
  },
  async editColumn(action){
    if(!this.editable())return;
    const column=this.column,current=this.tasks.columns[column].name;
    try{
      if(action==='remove'){this.change(TaskBoard.removeColumn(this.tasks,column),{id:null,column:column-1,note:'Removed '+current+' · its threads are in '+this.tasks.columns[0].name+' · u undoes'});return;}
      const heading=$('activity-heading-'+column).getBoundingClientRect(),adding=action==='add';
      const name=await treeMenu.open({title:adding?'Add column':'Rename column',detail:adding?'after '+current:current,placeholder:'Column name',edit:adding?'':current,at:{top:heading.bottom,right:Math.min(innerWidth,heading.left+360)}});
      if(name===null||!this.dialog.open||!this.editable())return;
      const index=this.tasks.columns.findIndex(item=>item.name===current);
      if(index<0)throw Error('The '+current+' column changed. Try again.');
      if(adding)this.change(TaskBoard.addColumn(this.tasks,index,name),{column:index+1,note:'Added '+name.trim()});
      else if(name.trim()!==current)this.change(TaskBoard.renameColumn(this.tasks,index,name),{note:'Renamed to '+name.trim()});
    }catch(error){this.note=error.message;this.render();}
  },
  accepted(id){this.model.sentReply(id);this.paintSoon();},
  observed(id,frame){
    this.model.frame(id,frame);
    if(frame.event==='status')for(const key of ['threads','captains'])this.data[key]=this.data[key].map(item=>item.id===id?{...item,status:frame.data.status,archived:frame.data.archived}:item);
    if(['turn','transcript','status'].includes(frame.event))this.paintSoon();
  },
  read(id,started){this.model.read(id,started);this.paintSoon();},
  setLayout(layout){this.layout=layout;this.render(true,true);this.board.focus({preventScroll:true});},
  paintSoon(){if(!this.visible()||this.paintTimer)return;this.paintTimer=setTimeout(()=>{this.paintTimer=null;if(this.dialog.open)this.render();this.attention?.render();},100);},
  async open(){
    clearKeySequence();
    if(changingConnection||document.querySelector('dialog[open]'))return;
    if(this.attention&&!this.attention.element.hidden)this.attention.close(true);
    this.origin=document.activeElement;this.originId=this.origin.closest('#threads button')?.dataset.id;
    this.restoreReading=captureReadingLayout();
    this.prime();
    this.column=0;this.rows=[];this.defaultPending=true;this.note='';
    this.error='';this.loading=false;this.dialog.showModal();this.render(false,true);this.board.focus({preventScroll:true});
    await this.refresh();
  },
  schedule(){clearTimeout(this.timer);this.timer=null;if(this.visible()&&!document.hidden)this.timer=setTimeout(()=>this.refresh(),60000);},
  async refresh(){
    if(this.loading||!this.visible()||document.hidden||changingConnection)return;
    const request=++this.request;this.loading=true;if(this.dialog.open)this.render();this.attention?.render();const tasks=this.dialog.open?this.loadTasks():null;
    try{
      const data=demoMode?await client.activity():await workTree.refresh(true);await tasks;
      if(request!==this.request||!this.visible())return;
      this.data=data;this.error='';this.updated=Date.now();
    }catch(error){if(request===this.request&&this.visible())this.error=error.message||'Refresh failed';}
    finally{if(request===this.request){this.loading=false;if(this.visible()){if(this.dialog.open)this.render();this.attention?.render();this.schedule();}}}
  },
  render(preserve=true,reveal=false){
    const scrolls=[...this.board.querySelectorAll('.activity-rows')].map(node=>node.scrollTop),boardScroll=this.board.scrollTop,boardLeft=this.board.scrollLeft,previewScroll=$('activity-preview').scrollTop;
    this.dialog.classList.toggle('activity-list',this.layout==='list');
    for(const button of $('activity-view-toggle').children)button.setAttribute('aria-pressed',String(button.dataset.layout===this.layout));
    const identity=preserve?this.selected()?.id:null;
    const columns=this.tasks?.columns||[];
    this.groups=this.tasks?TaskBoard.groups(this.tasks,this.model.boardRows(this.data)):[];
    this.column=Math.max(0,Math.min(this.column,columns.length-1));
    if(this.defaultPending){
      const here=this.groups.findIndex(items=>items.some(item=>item.id===thread?.id)),first=here>=0?here:this.groups.findIndex(items=>items.length);
      if(first>=0){this.column=first;this.rows[first]=Math.max(0,this.groups[first].findIndex(item=>item.id===thread?.id));this.defaultPending=false;reveal=true;}
    }
    if(identity){const column=this.groups.findIndex(items=>items.some(item=>item.id===identity));if(column>=0){this.column=column;this.rows[column]=this.groups[column].findIndex(item=>item.id===identity);}}
    this.rows=this.groups.map((items,column)=>Math.max(0,Math.min(this.rows[column]??0,items.length-1)));
    this.board.replaceChildren();$('activity-tabs').replaceChildren();
    for(const [column,{name:title}] of columns.entries()){
      const section=document.createElement('section');section.className='activity-column'+(this.column===column?' active':'');
      const heading=document.createElement('h3');heading.id='activity-heading-'+column;heading.textContent=title;heading.dataset.count=this.groups[column].length;
      const list=document.createElement('div');list.className='activity-rows';list.setAttribute('role','group');list.setAttribute('aria-labelledby',heading.id);
      const tab=document.createElement('button');tab.type='button';tab.textContent=title+' '+this.groups[column].length;tab.setAttribute('aria-pressed',String(this.column===column));tab.onclick=()=>this.select(column);$('activity-tabs').append(tab);
      for(const [index,item] of this.groups[column].entries()){
        const row=document.createElement('div');row.className='activity-card';row.id='activity-option-'+column+'-'+index;row.dataset.id=item.id;row.setAttribute('role','option');row.setAttribute('aria-selected',String(column===this.column&&index===this.rows[column]));
        const name=document.createElement('strong');name.className='thread-name';name.textContent=item.title;
        const meta=document.createElement('span');meta.className='thread-meta';
        const details=document.createElement('span');details.className='row-details';details.textContent=[this.stale()?'stale snapshot':null,ActivityState.status(item),item.completion?'observed turn':item.sentAt?'local reply':'API context',this.meta(item)].filter(Boolean).join(' · ');meta.append(details);
        row.title=[item.title,this.meta(item)].join(' · ');
        row.append(name,meta);
        workIndicator(row,item,!workTree.state.stale&&Date.now()-workTree.state.updated<120000||item.id===liveStream.id&&liveStream.state==='streaming','activity:'+item.id);
        if(typeof readState!=='undefined')readState.decorate(row,item);
        row.onclick=()=>{this.select(column,index);this.commit();};list.append(row);
      }
      if(!this.groups[column].length){const empty=document.createElement('p');empty.className='activity-empty';empty.textContent=column?'No threads':'No threads without a label';list.append(empty);}
      section.append(heading,list);this.board.append(section);
    }
    if(reveal)$('activity-tabs').children[this.column]?.scrollIntoView({block:'nearest',inline:'nearest'});
    const item=this.selected();
    $('activity-preview-meta').textContent=item?[columns[this.column].name,this.meta(item)].join(' · '):columns[this.column]?.name||'';
    $('activity-preview-title').textContent=item?.title||'Nothing here yet';
    $('activity-preview-text').textContent=item?this.preview(item):'Use h/l to check another column.';
    $('activity-preview-note').textContent='Preview only · does not mark read. Jetstream saves the columns; Capy does not see them.';
    $('activity-health').textContent=this.tasksError||(this.note?this.note+' · ':'')+this.snapshotHealth();
    $('activity-open').disabled=!item;
    this.hints();
    this.board.setAttribute('aria-label',this.layout==='list'?'Task board list · j/k threads, h/l columns, Shift moves the thread':'Task board · h/l columns, j/k threads, Shift moves the thread');
    this.board.querySelectorAll('.activity-rows').forEach((node,index)=>node.scrollTop=scrolls[index]??0);this.board.scrollTop=boardScroll;this.board.scrollLeft=boardLeft;if(reveal&&this.layout==='columns')this.board.children[this.column]?.scrollIntoView({block:'nearest',inline:'nearest'});$('activity-preview').scrollTop=previewScroll;
    if(item){this.board.setAttribute('aria-activedescendant','activity-option-'+this.column+'-'+this.rows[this.column]);if(reveal)$('activity-option-'+this.column+'-'+this.rows[this.column]).scrollIntoView({block:'nearest',inline:'nearest'});}else this.board.removeAttribute('aria-activedescendant');
  },
  hints(){$('activity-keys').textContent=viewHint([[['taskLeft','taskDown','taskUp','taskRight'],'select'],[['taskMoveLeft','taskMoveDown','taskMoveUp','taskMoveRight'],'move thread'],[['taskUndo'],'undo'],[['taskAddColumn','taskRenameColumn','taskRemoveColumn'],'add/rename/remove column'],[['localFind'],'find'],[['taskOpen'],'open'],[['taskClose'],'close']]);},
  meta(item){const parent=this.data.captains.concat(this.data.threads).find(i=>i.id===item.parentId);return [item.isCaptain?'Captain':item.parentId?'Crew':'Thread',item.code,this.data.projects.find(p=>p.id===item.projectId)?.name,item.parentId?'crew of '+(parent?.title||parent?.name||item.captain?.name||'Captain not loaded'):null].filter(Boolean).join(' · ');},
  select(column,row=this.rows[column]){this.defaultPending=false;this.note='';this.column=Math.max(0,Math.min(this.groups.length-1,column));this.rows[this.column]=row;this.render(false,true);this.board.focus({preventScroll:true});},
  async commit(){const item=this.selected();if(!item)return;this.origin=null;this.dialog.close();await null;openThread(item,{projectId:item.projectId,focus:'conversation'}).catch(fail);},
  step(delta){
    if(this.layout!=='list'){this.select(this.column,this.rows[this.column]+delta);return;}
    const cards=this.groups.flatMap((items,column)=>items.map((item,row)=>({column,row}))),index=cards.findIndex(item=>item.column===this.column&&item.row===this.rows[this.column]);
    const from=index>=0?index:cards.filter(item=>item.column<this.column).length-(delta>0?1:0);
    const next=cards[Math.max(0,Math.min(cards.length-1,from+delta))];if(next)this.select(next.column,next.row);
  },
  key(event){
    if(event.defaultPrevented||event.target!==this.board)return;
    const action=viewKey(event,['taskBoard']);
    if(!action)return;
    event.preventDefault();
    const move={taskMoveLeft:[-1,0],taskMoveRight:[1,0],taskMoveDown:[0,1],taskMoveUp:[0,-1]}[action],step={taskDown:1,taskUp:-1,taskFirst:-Infinity,taskLast:Infinity}[action],half={taskHalfDown:1,taskHalfUp:-1}[action];
    const column={taskLeft:this.column-1,taskRight:this.column+1,taskFirstColumn:0,taskLastColumn:this.groups.length-1}[action],edit={taskAddColumn:'add',taskRenameColumn:'rename',taskRemoveColumn:'remove'}[action];
    if(move)this.moveCard(...move);
    else if(step)this.step(step);
    else if(column!==undefined)this.select(column);
    else if(half){
      const row=this.board.querySelector('.activity-card'),view=this.layout==='list'?this.board:this.board.querySelector('.activity-column.active .activity-rows');
      if(row)this.step(half*Math.max(1,Math.floor(view.clientHeight/row.offsetHeight/2)));
    }
    else if(action==='taskClose')this.dialog.close();
    else if(event.repeat)return;
    else if(action==='taskUndo')this.undo();
    else if(edit)this.editColumn(edit);
    else if(action==='taskOpen')this.commit();
  }
};
const activityDialog=document.createElement('dialog');activityDialog.id='work-activity';activityDialog.setAttribute('aria-labelledby','activity-title');
const activityHeader=document.createElement('header'),activityTitle=document.createElement('h2');activityTitle.id='activity-title';activityTitle.textContent='Task board';
const activityClose=document.createElement('button');activityClose.textContent='Esc · Close';activityClose.onclick=()=>activityDialog.close();
const activityViewToggle=document.createElement('div');activityViewToggle.id='activity-view-toggle';activityViewToggle.setAttribute('role','group');activityViewToggle.setAttribute('aria-label','Task board layout');
for(const [layout,label] of [['columns','Columns'],['list','List']]){const button=document.createElement('button');button.type='button';button.dataset.layout=layout;button.textContent=label;button.onclick=()=>workActivity.setLayout(layout);activityViewToggle.append(button);}
const activityRefresh=document.createElement('button');activityRefresh.textContent='Refresh';activityRefresh.onclick=()=>workActivity.refresh();activityHeader.append(activityTitle,activityViewToggle,activityRefresh,activityClose);
const activityHealth=document.createElement('p');activityHealth.id='activity-health';activityHealth.setAttribute('role','status');
const activityTabs=document.createElement('nav');activityTabs.id='activity-tabs';activityTabs.setAttribute('aria-label','Board columns');
const activityLayout=document.createElement('div');activityLayout.className='activity-layout';
const activityBoard=document.createElement('div');activityBoard.id='activity-board';activityBoard.tabIndex=0;activityBoard.setAttribute('role','listbox');activityBoard.setAttribute('aria-label','Task board');
const activityPreview=document.createElement('aside');activityPreview.id='activity-preview';activityPreview.tabIndex=0;activityPreview.setAttribute('aria-label','Selected thread preview');
for(const [tag,id,cls] of [['div','activity-preview-meta','eyebrow'],['h3','activity-preview-title',''],['p','activity-preview-text',''],['p','activity-preview-note','']]){const node=document.createElement(tag);node.id=id;node.className=cls;activityPreview.append(node);}
activityLayout.append(activityBoard,activityPreview);
const activityFooter=document.createElement('footer'),activityKeys=document.createElement('span');activityKeys.id='activity-keys';
const activityOpen=document.createElement('button');activityOpen.id='activity-open';activityOpen.textContent='Open conversation';activityOpen.onclick=()=>workActivity.commit();
activityFooter.append(activityKeys,activityOpen);activityDialog.append(activityHeader,activityHealth,activityTabs,activityLayout,activityFooter);document.body.append(activityDialog);
workActivity.dialog=activityDialog;workActivity.board=activityBoard;
activityDialog.addEventListener('keydown',event=>workActivity.key(event));
activityDialog.addEventListener('close',()=>{
  if(activityDialog.open)return;
  workActivity.closed();
});
document.addEventListener('visibilitychange',()=>{clearTimeout(workActivity.timer);workActivity.timer=null;if(!document.hidden&&workActivity.visible())workActivity.refresh();});
