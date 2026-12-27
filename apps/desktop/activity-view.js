const workActivity={
  model:new ActivityState.State(),data:{threads:[],captains:[],projects:[]},groups:[[],[],[]],column:0,rows:[0,0,0],layout:'list',origin:null,originId:null,request:0,timer:null,paintTimer:null,loading:false,error:'',updated:0,attention:null,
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
  health(){return (demoMode?'Mock contexts':'Available API contexts')+' · '+(this.error?'Stale · '+this.error:this.loading?'Refreshing…':this.stale()?'Unknown / stale snapshot':'Current snapshot')+' · recent: observed turns / local replies only · 60s polling';},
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
  selected(){return this.groups[this.column][this.rows[this.column]];},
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
    this.column=0;this.rows=[0,0,0];this.groups=this.model.groups(this.data);
    this.defaultPending=!this.groups.some(items=>items.length);
    const first=this.groups.findIndex(items=>items.length);if(first>=0)this.column=first;
    this.error='';this.loading=false;this.dialog.showModal();this.render(false,true);this.board.focus({preventScroll:true});
    await this.refresh();
  },
  schedule(){clearTimeout(this.timer);this.timer=null;if(this.visible()&&!document.hidden)this.timer=setTimeout(()=>this.refresh(),60000);},
  async refresh(){
    if(this.loading||!this.visible()||document.hidden||changingConnection)return;
    const request=++this.request;this.loading=true;if(this.dialog.open)this.render();this.attention?.render();
    try{
      const data=demoMode?await client.activity():await workTree.refresh(true);
      if(request!==this.request||!this.visible())return;
      this.data=data;this.error='';this.updated=Date.now();
    }catch(error){if(request===this.request&&this.visible())this.error=error.message||'Refresh failed';}
    finally{if(request===this.request){this.loading=false;if(this.visible()){if(this.dialog.open)this.render();this.attention?.render();this.schedule();}}}
  },
  render(preserve=true,reveal=false){
    const scrolls=[...this.board.querySelectorAll('.activity-rows')].map(node=>node.scrollTop),boardScroll=this.board.scrollTop,previewScroll=$('activity-preview').scrollTop;
    this.dialog.classList.toggle('activity-list',this.layout==='list');
    for(const button of $('activity-view-toggle').children)button.setAttribute('aria-pressed',String(button.dataset.layout===this.layout));
    const identity=preserve?this.selected()?.id:null;
    this.groups=this.model.groups(this.data);
    if(this.defaultPending){const first=this.groups.findIndex(items=>items.length);if(first>=0){this.column=first;this.defaultPending=false;}}
    if(identity){const column=this.groups.findIndex(items=>items.some(item=>item.id===identity));if(column>=0){this.column=column;this.rows[column]=this.groups[column].findIndex(item=>item.id===identity);}}
    this.rows=this.rows.map((row,column)=>Math.max(0,Math.min(row,this.groups[column].length-1)));
    this.board.replaceChildren();$('activity-tabs').replaceChildren();
    for(const [column,title] of ActivityState.columns.entries()){
      const section=document.createElement('section');section.className='activity-column'+(this.column===column?' active':'');
      const heading=document.createElement('h3');heading.id='activity-heading-'+column;heading.textContent=title;
      const list=document.createElement('div');list.className='activity-rows';list.setAttribute('role','group');list.setAttribute('aria-labelledby',heading.id);
      const tab=document.createElement('button');tab.type='button';tab.textContent=heading.textContent;tab.setAttribute('aria-pressed',String(this.column===column));tab.onclick=()=>this.select(column);$('activity-tabs').append(tab);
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
      if(!this.groups[column].length){const empty=document.createElement('p');empty.className='activity-empty';empty.textContent=['No explicit asks in the available contexts.','No unacknowledged settled turns observed this session. Other conversations may have finished outside this app’s stream.','No working, queued or recently replied-to contexts available.'][column];list.append(empty);}
      section.append(heading,list);this.board.append(section);
    }
    const item=this.selected();
    $('activity-preview-meta').textContent=ActivityState.columns[this.column];
    $('activity-preview-title').textContent=item?.title||'Nothing here yet';
    $('activity-preview-text').textContent=item?this.preview(item):'Use h/l to check another section.';
    $('activity-preview-note').textContent='Preview only · does not mark read. Finished tracks observed turns in this app session, not completed tasks.';
    $('activity-health').textContent=this.health();
    $('activity-open').disabled=!item;
    $('activity-keys').textContent='BROWSE · h/l '+(this.layout==='list'?'sections':'columns')+' · j/k rows · Enter open · Esc cancel';
    this.board.setAttribute('aria-label',this.layout==='list'?'Sectioned work list · j/k cards, h/l sections':'Work columns · h/l columns, j/k cards');
    this.board.querySelectorAll('.activity-rows').forEach((node,index)=>node.scrollTop=scrolls[index]??0);this.board.scrollTop=boardScroll;$('activity-preview').scrollTop=previewScroll;
    if(item){this.board.setAttribute('aria-activedescendant','activity-option-'+this.column+'-'+this.rows[this.column]);if(reveal)$('activity-option-'+this.column+'-'+this.rows[this.column]).scrollIntoView({block:'nearest',inline:'nearest'});}else this.board.removeAttribute('aria-activedescendant');
  },
  meta(item){const parent=this.data.captains.concat(this.data.threads).find(i=>i.id===item.parentId);return [item.isCaptain?'Captain':item.parentId?'Crew':'Thread',item.code,this.data.projects.find(p=>p.id===item.projectId)?.name,item.parentId?'crew of '+(parent?.title||parent?.name||item.captain?.name||'Captain not loaded'):null].filter(Boolean).join(' · ');},
  select(column,row=this.rows[column]){this.defaultPending=false;this.column=Math.max(0,Math.min(2,column));this.rows[this.column]=row;this.render(false,true);this.board.focus({preventScroll:true});},
  commit(){const item=this.selected();if(!item)return;this.origin=null;this.dialog.close();openThread(item,{projectId:item.projectId,focus:'conversation'}).catch(fail);},
  key(event){
    if(event.defaultPrevented||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||event.target!==this.board)return;
    const delta={h:[-1,0],ArrowLeft:[-1,0],l:[1,0],ArrowRight:[1,0],j:[0,1],ArrowDown:[0,1],k:[0,-1],ArrowUp:[0,-1]}[event.key];
    if(delta){
      event.preventDefault();
      if(this.layout==='list'&&delta[1]){
        const cards=this.groups.flatMap((items,column)=>items.map((item,row)=>({column,row}))),index=cards.findIndex(item=>item.column===this.column&&item.row===this.rows[this.column]);
        const next=cards[Math.max(0,Math.min(cards.length-1,index+delta[1]))];if(next)this.select(next.column,next.row);
      }else this.select(Math.max(0,Math.min(2,this.column+delta[0])),delta[0]?undefined:this.rows[this.column]+delta[1]);
    }
    else if(event.key==='Enter'&&!event.repeat){event.preventDefault();this.commit();}
  }
};
const activityDialog=document.createElement('dialog');activityDialog.id='work-activity';activityDialog.setAttribute('aria-labelledby','activity-title');
const activityHeader=document.createElement('header'),activityTitle=document.createElement('h2');activityTitle.id='activity-title';activityTitle.textContent='Activity / locations';
const activityClose=document.createElement('button');activityClose.textContent='Esc · Close';activityClose.onclick=()=>activityDialog.close();
const activityViewToggle=document.createElement('div');activityViewToggle.id='activity-view-toggle';activityViewToggle.setAttribute('role','group');activityViewToggle.setAttribute('aria-label','Activity layout');
for(const [layout,label] of [['columns','Columns'],['list','List']]){const button=document.createElement('button');button.type='button';button.dataset.layout=layout;button.textContent=label;button.onclick=()=>workActivity.setLayout(layout);activityViewToggle.append(button);}
const activityRefresh=document.createElement('button');activityRefresh.textContent='Refresh';activityRefresh.onclick=()=>workActivity.refresh();activityHeader.append(activityTitle,activityViewToggle,activityRefresh,activityClose);
const activityHealth=document.createElement('p');activityHealth.id='activity-health';activityHealth.setAttribute('role','status');
const activityTabs=document.createElement('nav');activityTabs.id='activity-tabs';activityTabs.setAttribute('aria-label','Work columns');
const activityLayout=document.createElement('div');activityLayout.className='activity-layout';
const activityBoard=document.createElement('div');activityBoard.id='activity-board';activityBoard.tabIndex=0;activityBoard.setAttribute('role','listbox');activityBoard.setAttribute('aria-label','Work columns · h/l columns, j/k rows');
const activityPreview=document.createElement('aside');activityPreview.id='activity-preview';activityPreview.tabIndex=0;activityPreview.setAttribute('aria-label','Selected work preview');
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
