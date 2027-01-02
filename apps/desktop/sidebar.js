let sidebarVisible = true;
try {sidebarVisible=localStorage.getItem('sidebar-visible')!=='false';} catch {}
function sidebarToggleHint() {
  let hint='';try {hint=primaryMappingLabel('toggleSidebar');} catch {}
  $('toggle-sidebar').setAttribute('aria-expanded',String(sidebarVisible));
  $('toggle-sidebar').title='Show sidebar'+(hint?' · '+hint:'');
}
function toggleSidebar(show = !sidebarVisible, focus = true) {
  const wasInside=$('navigator').contains(document.activeElement);
  sidebarVisible=show;
  $('navigator').hidden=!show;
  document.body.classList.toggle('sidebar-hidden',!show);
  try {localStorage.setItem('sidebar-visible',String(show));} catch {}
  sidebarToggleHint();
  if(focus && show) {const row=navigatorRows().find(r=>r.dataset.id===lastNavigatorId) ?? navigatorRows().find(r=>r.dataset.id===thread?.id) ?? $('navigator');row.focus({preventScroll:true});row.scrollIntoView({block:'nearest',inline:'nearest'});}
  else if(wasInside && !show) {$('conversation').focus({preventScroll:true});reconcileChatCursor();paintChat(false);}
}
function treeWorkSlot() {
  const slot=document.createElement('span');
  slot.className='tree-work-slot';
  return slot;
}
const treeStatusIcons={
  queued:['Queued (last poll)','M2 4h12M2 8h9M2 12h6',2],
  waiting:['Waiting','M2.5 2h11m-11 12h11M4 2v2.6L7.4 8 4 11.4V14m8-12v2.6L8.6 8l3.4 3.4V14',1.6],
  failed:['Failed','M3 3l10 10M13 3 3 13',2.2],
  input:['Needs input','M8 2v8M8 11.5V14',2.5],
};
function treeStatusIcon(kind){
  const [title,d,width]=treeStatusIcons[kind];
  const mark=document.createElement('span');
  mark.className='attention-indicator';mark.dataset.state=kind;mark.title=title;mark.setAttribute('aria-label',title);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',d);path.setAttribute('stroke-width',width);
  svg.append(path);mark.append(svg);
  return mark;
}
function workIndicator(button,item,fresh = true,key = 'tree:'+button.dataset.id) {
  const meta=button.querySelector('.thread-meta');if(!meta)return;
  const slot=button.querySelector('.tree-work-slot');
  let icon=button.querySelector('.work-indicator');
  if(!icon){icon=document.createElement('span');icon.className='work-indicator';icon.setAttribute('aria-hidden','true');}
  const active=item.status==='working' && !item.archived && fresh && navigator.onLine;
  const fleet=button.dataset.kind==='captain'&&fresh&&navigator.onLine&&!item.archived&&item.status!=='archived'&&
    !workTree.state.stale&&Date.now()-workTree.state.updated<120000&&
    ActivityState.workingCrew(workTree.state.data,item.id).length>=2;
  const host=(active||fleet)&&slot?slot:meta;
  if(icon.parentNode!==host)host.prepend(icon);
  icon.classList.toggle('working',active);
  icon.classList.toggle('fleet',fleet);
  if(active||fleet)WorkingSpinner.mount(icon,key,fleet?(active?'escorts':'crew-only'):undefined);
  else {WorkingSpinner.unmount(icon);icon.textContent=item.status==='working'?'◇':'';icon.hidden=item.status!=='working';}
  if(active||fleet)icon.hidden=false;
  icon.title=fleet?(active?'Captain and crew working':'Crew working'):active?'Working':item.status==='working'?'Last known working · not live':'';
  meta.querySelector('.work-stale')?.remove();
  meta.querySelector('.work-queued')?.remove();
  meta.querySelector('.row-state')?.remove();
  const state=document.createElement('span');state.className='row-state row-details';state.textContent=active?'Working':item.status==='working'?'Last known working · not live':item.status||'Status unavailable';meta.append(state);
  const queued=typeof item.queuedAt==='string'&&Number.isFinite(Date.parse(item.queuedAt));
  if(queued){const label=document.createElement('span');label.className='work-queued row-details';label.textContent='Queued (last poll)';meta.append(label);}
  meta.querySelectorAll('.attention-indicator').forEach(badge=>badge.remove());
  const attention=item.needsYou===true||Boolean(item.ask?.key),failed=item.status==='failed';
  function badge(symbol,title){
    const mark=document.createElement('span');mark.className='attention-indicator';mark.textContent=symbol;mark.title=title;mark.setAttribute('aria-label',title);meta.append(mark);
  }
  if(slot){
    if(queued)meta.append(treeStatusIcon('queued'));
    if(item.status==='waiting')meta.append(treeStatusIcon('waiting'));
    if(failed)meta.append(treeStatusIcon('failed'));
    if(attention)meta.append(treeStatusIcon('input'));
  }else if(failed)badge('×','Failed');
  else if(attention)badge('!','Needs input');
  else if(queued)badge('◷','Queued (last poll)');
}
const sortNames={recent:'recent',name:'name',status:'status',manual:'my order'};
const workTree = {
  enabled:false, state:new WorkTree.State(), config:WorkTree.defaults(), loaded:false, busy:null, timer:null, attempted:0, failures:0, unpainted:false,
  async activate(){
    this.enabled=true;
    $('tree-controls').hidden=false;
    $('threads-heading').hidden=true;
    $('more').hidden=true;
    renderFilterSummary();
    $('work-tree-button').textContent='Filters';
    if(!$('tree-health'))this.controls();
    if(!this.loaded){const saved=await client.workspaceSettings();this.config=saved.config;this.loaded=true;if(saved.error)say(saved.error);this.controls();}
  },
  async save(){try{await client.saveWorkspaceSettings(this.config);}catch(error){say('Work-tree settings were not saved: '+error.message);}},
  controls(){
    const focused=$('tree-controls').contains(document.activeElement)?document.activeElement:null,selection=focused?.matches('input[type="search"]')?[focused.selectionStart,focused.selectionEnd]:null;
    const host=$('tree-controls'),wasOpen=$('tree-options')?.open;host.replaceChildren();let target=host;
    const select=(label,id,values,value,onchange)=>{
      const node=document.createElement('label');node.textContent=label;
      const input=document.createElement('select');input.id=id;
      input.append(...values.map(([text,value])=>new Option(text,value)));input.value=value;
      input.onchange=()=>{onchange(input.value);this.render();this.save();};node.append(input);target.append(node);return input;
    };
    select('View','tree-mode',[['Tree','tree'],['Activity','activity']],this.config.mode,v=>this.config.mode=v);
    const options=document.createElement('details'),heading=document.createElement('summary');options.id='tree-options';options.open=Boolean(wasOpen);heading.textContent='Sort / filter / sections';options.append(heading);target=document.createElement('div');target.className='tree-options';options.append(target);host.append(options);
    select('Sort','tree-sort',[['My order','manual'],['Recent activity','recent'],['Name','name'],['Status','status']],this.config.sort,v=>this.setSort(v));
    select('Project filter','tree-project',[['Current project','current'],['All projects','all'],...this.state.data.projects.map(p=>[p.name,p.id])],this.config.project,v=>this.config.project=v);
    select('Status','tree-status',['all','unread','needs-you','working','waiting','idle','failed','archived'].map(s=>[s,s]),this.config.status,v=>this.config.status=v);
    const label=document.createElement('label');label.textContent='Filter text';const input=document.createElement('input');input.id='tree-text';input.type='search';input.maxLength=200;input.value=this.config.text;
    input.oninput=()=>{this.config.text=input.value;this.render();clearTimeout(this.saveTimer);this.saveTimer=setTimeout(()=>this.save(),300);};label.append(input);target.append(label);
    for(const [title,key] of [['Show archived','archive'],['Show counts','counts'],['Project roots','projectRoots'],['Show key hints','hints']]){
      const l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.checked=this.config[key];i.onchange=()=>{this.config[key]=i.checked;this.render();this.save();};l.append(i,document.createTextNode(title));target.append(l);
    }
    const sections=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Sections / order';sections.append(summary);
    for(const section of ['threads','captains']){
      if(section==='captains'&&!capability('hierarchy').supported){const note=document.createElement('p');note.textContent=capability('hierarchy').reason;sections.append(note);continue;}
      const l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.checked=this.config.sections.includes(section);i.onchange=()=>{this.config.sections=this.config.sections.filter(s=>s!==section);if(i.checked)this.config.sections.push(section);this.render();this.save();};l.append(i,document.createTextNode(section));sections.append(l);
    }
    const reverse=document.createElement('button');reverse.textContent='Reverse section order';reverse.onclick=()=>{this.config.sections.reverse();this.render();this.save();};sections.append(reverse);target.append(sections);
    const refresh=document.createElement('button');refresh.id='tree-refresh';refresh.textContent='Refresh / retry';refresh.onclick=()=>this.refresh(true).catch(fail);host.append(refresh);
    const status=document.createElement('p');status.id='tree-health';status.setAttribute('role','status');host.append(status);
    if(focused?.id&&$(focused.id)){const replacement=$(focused.id);replacement.focus({preventScroll:true});if(selection)replacement.setSelectionRange(...selection);}
  },
  async refresh(force=false){
    await this.activate();
    if(this.busy)return this.busy;
    if(!force && this.state.updated){this.render();return this.state.data;}
    $('tree-health').textContent=this.state.updated?'Cached navigator · refreshing…':'Loading navigator…';
    this.busy=(async()=>{
      try{
        if(notifications.ready())store(notifications.key+'-poll',JSON.stringify({id:notifications.log.source,at:Date.now()}));
        const started=Date.now(),readRevision=typeof readState!=='undefined'?readState.model.version:0;
        const data=await client.workspace(),changed=JSON.stringify(data.projects)!==JSON.stringify(this.state.data.projects);
        if(typeof readState!=='undefined')readState.overlay(data,readRevision);
        if(typeof liveStream!=='undefined')liveStream.overlay(data,started);
        if(typeof treeActions!=='undefined')treeActions.overlay(data,started);
        const selected=data.threads.concat(data.captains).find(i=>i.id===thread?.id);
        if(selected){thread.status=selected.status;thread.archived=selected.archived;}
        this.state.accept(data);catalog=this.state.data;notifications.observe(catalog);this.lastSync=notifications.liveAt=this.state.updated;
        this.failures=0;
        if(document.hidden)this.unpainted=true;else this.paint(changed);
        return data;
      }catch(error){this.lastSync=notifications.liveAt=0;this.failures++;this.state.fail(error);if(document.hidden)this.unpainted=true;else this.render();throw error;}
      finally{this.busy=null;this.attempted=Date.now();this.schedule();}
    })();
    return this.busy;
  },
  setSort(sort){
    if(sort==='manual'&&this.config.sort!=='manual'&&!this.config.order.length)this.config.order=this.state.ordered(this.config).slice(0,5000);
    this.config.sort=sort;
  },
  paint(controls=true){this.unpainted=false;if(controls)this.controls();this.render();if(!demoMode)renderPins().catch(fail);},
  schedule(){
    clearTimeout(this.timer);
    if(document.hidden&&!navigator.onLine)return;
    const wait=document.hidden?Math.min(55000*2**this.failures,600000):60000;
    this.timer=setTimeout(()=>this.poll(),Math.max(1000,this.attempted+wait-Date.now()));
  },
  poll(){
    if(document.hidden){
      let other;try{other=JSON.parse(readStored(notifications.key+'-poll'));}catch{}
      const age=Date.now()-other?.at;
      if(other?.id!==notifications.log.source&&age>=0&&age<45000){this.timer=setTimeout(()=>this.poll(),65000-age);return;}
    }
    this.refresh(true).catch(()=>{});
  },
  render(){
    if(!this.enabled)return;
    crewPane.render(this.state.data,thread?.id);
    if(typeof treeActions!=='undefined'&&treeActions.drag){treeActions.drag.stale=true;return;}
    const active=document.activeElement,focused=active.closest('#threads button')?.dataset.id,parents=new Map([...$('threads').querySelectorAll('button')].map(b=>[b.dataset.id,b.dataset.parent])),scroll=$('navigator').scrollTop;
    const list=$('threads');list.replaceChildren();list.setAttribute('role',this.config.mode==='tree'?'tree':'list');
    const rows=newThread.treeRows(this.state.rows(this.config,project));
    for(const row of rows){
      const li=document.createElement('li');li.setAttribute('role','none');
      if(row.section){li.className='tree-section';li.textContent=(row.section+(row.section==='pinned'?'':' · '+sortNames[this.config.sort])).toUpperCase();list.append(li);continue;}
      const item=row.item,b=document.createElement('button');b.dataset.id=item.id;b.dataset.parent=row.parent||'';b.className='tree-row';b.classList.toggle('tree-context',Boolean(row.context));b.style.paddingLeft=(8+row.depth*28)+'px';
      b.style.setProperty('--tree-depth',row.depth);
      b.dataset.kind=item.isDraft?'draft':item.isProject?'project':item.isCaptain?'captain':'thread';
      b.setAttribute('role',this.config.mode==='tree'?'treeitem':'listitem');b.setAttribute('aria-level',String(row.depth+1));
      if(item.id===(newThread.active?newThread.draft.id:thread?.id))b.setAttribute('aria-current','true');
      if(row.children)b.setAttribute('aria-expanded',String(Boolean(row.expanded)));
      const meta=document.createElement('span');meta.className='thread-meta';meta.textContent=[item.isDraft?'unsent':item.code,!item.isProject&&!item.isDraft?WorkTree.status(item):'',WorkTree.status(item)==='needs-you'?item.status:'',row.finished?'just finished turn → '+WorkTree.status(item):'',this.state.stale?'stale':'',!this.config.projectRoots?this.state.data.projects.find(p=>p.id===item.projectId)?.name:''].filter(Boolean).join(' · ');
      const details=document.createElement('span');details.className='row-details';details.textContent=meta.textContent;meta.replaceChildren(details);
      const type=document.createElement('span');type.className='tree-type row-details';type.textContent=item.isDraft?'Draft':item.isProject?'Project':item.isCaptain?'Captain':item.parentId?'Crew thread':'Thread';
      if(item.parentId){const parent=this.state.data.captains.find(i=>i.id===item.parentId);type.textContent+=' · crew of '+(parent?.title||parent?.name||'Captain not loaded');}
      const name=document.createElement('span');name.className='thread-name';name.textContent=item.title||item.name||'Untitled thread';
      b.append(type,treeWorkSlot(),name,meta);
      if(row.children){
        const disclosure=document.createElement('span');
        disclosure.className='tree-disclosure';
        disclosure.setAttribute('aria-hidden','true');
        disclosure.onpointerdown=event=>event.preventDefault();
        disclosure.onclick=event=>{event.stopPropagation();this.focus(item.id);this.expand(item.id);};
        if(item.isCaptain)b.append(disclosure);
        else{
          disclosure.textContent=row.expanded?'▾':'▸';
          b.prepend(disclosure);
        }
      }
      if(row.pinned){const flag=document.createElement('span');flag.className='tree-pin';flag.textContent='⚑';flag.title='Pinned';flag.setAttribute('aria-label','Pinned');meta.append(flag);}
      b.title=[name.textContent,type.textContent,details.textContent].filter(Boolean).join(' · ');
      const subscribed=typeof liveStream!=='undefined'&&item.id===liveStream.id;
      const freshPoll=!this.state.stale&&Date.now()-this.state.updated<120000;
      if(item.isDraft)meta.dataset.count='unsent';
      else if(!item.isProject){
        workIndicator(b,item,subscribed&&liveStream.state==='streaming'||freshPoll);
        if(typeof readState!=='undefined')readState.decorate(b,item);
      }
      if(this.config.counts&&row.children){
        meta.dataset.count=row.count;
        const children=this.state.data.threads.filter(i=>item.isProject?i.projectId===item.projectId:i.parentId===item.id);
        const working=children.filter(i=>i.status==='working'&&!i.archived).length;
        const unread=item.isProject&&typeof readState!=='undefined'?children.filter(i=>readState.value(i)===true).length:0;
        const count=document.createElement('span');count.className='tree-type row-details';count.textContent=row.count+' matching loaded'+(unread?' · '+unread+' unread threads (loaded)':'')+(working?' · '+working+' working '+(item.isProject?'threads':'crew')+' (loaded)':'');b.append(count);
      }
      b.draggable=!item.isDraft&&!item.isProject;
      b.onclick=event=>{
        if(item.isDraft)newThread.show(newThread.drafts.find(d=>d.id===item.id));
        else if(!item.isProject)openSidebarThread(event,item,{projectId:item.projectId});
      };
      li.append(b);list.append(li);
    }
    if(!rows.some(r=>r.item)){const li=document.createElement('li');li.textContent='No matching threads. Check filters or refresh.';list.append(li);}
    if(focused){let id=focused;while(id&&!list.querySelector('[data-id="'+CSS.escape(id)+'"]'))id=parents.get(id);if(id)this.focus(id,false);else $('navigator').focus({preventScroll:true});}
    $('navigator').scrollTop=scroll;
    if(typeof treeActions!=='undefined')treeActions.paint();
    const streamLabel=typeof liveStream!=='undefined'&&liveStream.state==='streaming'?'active conversation live':demoMode?'sample data · no API traffic':'active stream: '+(typeof liveStream!=='undefined'?liveStream.state:'not selected');
    $('tree-health').textContent=this.state.stale?'STALE · '+this.state.error+(this.state.updated?' · last sync '+new Date(this.state.updated).toLocaleTimeString():''):'Synced '+new Date(this.state.updated).toLocaleTimeString()+' · '+streamLabel+'; others 60s visible polling';
    $('tree-health').title='Just finished means an observed working → idle/waiting/failed turn, never a claim that the task is complete. Only transitions seen during this session appear.';
    $('tree-health').dataset.stale=String(this.state.stale);
    $('more').hidden=true;
    renderFilterSummary();
  },
  focus(id,reveal=true){const row=[...$('threads').querySelectorAll('button')].find(b=>b.dataset.id===id);row?.focus({preventScroll:true});if(reveal)row?.scrollIntoView({block:'nearest',inline:'nearest'});},
  expand(id,value){const set=new Set(this.config.expanded);if(value??!set.has(id))set.add(id);else set.delete(id);this.config.expanded=[...set];this.render();this.save();}
};
let lastNavigatorId = null;
toggleSidebar(sidebarVisible,false);
$('toggle-sidebar').onclick=()=>toggleSidebar();
$('hide-sidebar').onclick=()=>toggleSidebar(false);
document.addEventListener('focusin',event=>{const id=event.target.closest('#threads button')?.dataset.id;if(id)lastNavigatorId=id;});
function renderFilterSummary() {
  const c=workTree.config,filtered=workTree.enabled ? c.text||c.status!=='all'||c.project!=='current'||c.archive||c.sections.length!==2 : navigatorQuery;
  const scope=workTree.enabled ? c.project==='current'?'Current project':c.project==='all'?'All projects':workTree.state.data.projects.find(p=>p.id===c.project)?.name||'Project filter' : 'Current project';
    $('filter-summary').textContent=[scope,workTree.enabled&&c.status!=='all'?c.status:'',workTree.enabled?c.text? '“'+c.text+'”':'':navigatorQuery?'“'+navigatorQuery+'”':'',workTree.enabled&&c.sections.length!==2?c.sections.join(' + ')||'No sections':''].filter(Boolean).join(' · ');
  $('filter-summary').title=[navigatorRows().length+' rows',typeof readState!=='undefined'?readState.countLabel():''].filter(Boolean).join(' · ');
  $('clear-filters').hidden=!filtered;
}
$('clear-filters').onclick=()=>{
  if(workTree.enabled){Object.assign(workTree.config,{project:'current',status:'all',text:'',archive:false,sections:['threads','captains']});workTree.controls();workTree.render();workTree.save();}
  else {navigatorQuery='';filterDemoRows();}
  (navigatorRows().find(row=>row.dataset.id===lastNavigatorId)??navigatorRows().find(row=>row.dataset.id===thread?.id)??$('navigator')).focus();
};
$('toggle-tree-options').onclick=()=>{
  const expanded=$('navigator').classList.toggle('tree-options-visible');
  $('toggle-tree-options').setAttribute('aria-expanded',String(expanded));
  if(expanded){$('navigator').scrollTop=0;return;}
  const row=$('threads').querySelector('button[aria-current=true]')??$('threads').querySelector('button');
  row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest'});
};
$('work-tree-button').onclick=()=>{if(workTree.enabled&&$('tree-options'))$('tree-options').open=!$('tree-options').open;else workTree.refresh(true).catch(fail);};
document.addEventListener('visibilitychange',()=>{if(!workTree.enabled)return;if(document.hidden){workTree.schedule();return;}if(workTree.unpainted)workTree.paint();if(Date.now()-workTree.state.updated>60000)workTree.refresh(true).catch(()=>{});else workTree.schedule();});
window.addEventListener('offline',()=>{if(workTree.enabled){workTree.state.fail(Error('Offline. Last-known statuses retained.'));workTree.render();}});
window.addEventListener('online',()=>{notifications.liveAt=0;if(workTree.enabled)workTree.refresh(true).catch(()=>{});});
