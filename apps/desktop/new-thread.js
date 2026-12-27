const newThread = {
  active:false,busy:false,loading:null,ready:false,projects:[],models:[],captains:[],agents:[],agentInfo:null,agentsBusy:null,drafts:[],draft:null,origin:null,count:0,picker:null,
  editor:new ComposerEngine.Controller($('create-editor'),(id,text)=>newThread.changed(id,text),{
    inputId:'create-input',lineNumbers:true,
    label:id=>newThread.find(id)?.kind==='captain'?'New Captain. First line is the name, the rest is its first message.':'New thread prompt',
    placeholder:id=>newThread.find(id)?.kind==='captain'?'Name this Captain':'What should this thread work on?'
  }),
  find(id){return this.drafts.find(d=>d.id===id);},
  items(){return [...workTree.state.data.threads,...workTree.state.data.captains,...(catalog?.threads||[]),...(catalog?.captains||[]),...(thread?[thread]:[])];},
  captainName(id){return (this.captains.find(c=>c.id===id)||this.items().find(i=>i.id===id))?.name||this.items().find(i=>i.id===id)?.title||'Captain';},
  projectName(id){return this.projects.find(p=>p.id===id)?.name||[...projectPicker.options].find(o=>o.value===id)?.text||'No project';},
  agent(d=this.draft){return d&&providerInfo?.agents?.find(a=>a.id===d.projectId);},
  agentState(id){return this.agents.find(a=>a.id===id);},
  loadAgents(){
    if(!providerInfo?.agents?.length)return;
    this.agentsBusy??=client.agents().then(info=>{
      this.agents=info.items;this.agentInfo=info;
      for(const d of this.drafts)if(this.agent(d)&&!d.folder)d.folder=info.folders[0]||'';
    }).catch(error=>{this.agents=[];this.agentInfo={folders:[],home:'',error:error.message};}).finally(()=>{this.agentsBusy=null;this.render();if(this.picker)this.drawPicker();});
    return this.agentsBusy;
  },
  agentProblem(d){
    const agent=this.agentState(d.projectId);
    if(!agent)return this.agentInfo?.error||'';
    return {ready:'',missing:'Not installed. Get it from '+agent.install,outdated:'Needs an update. '+agent.detail,'signed-out':'Not signed in. Run '+agent.login+' in a terminal on the computer running Jetstream.','api-key':'Signed in with a paid API key. Run '+agent.login+' and use your subscription.'}[agent.state]??'Not ready. '+agent.detail;
  },
  target(){
    const row=document.activeElement.closest('#threads button')?.dataset.id;
    if(row?.startsWith('project:'))return {projectId:row.slice(8),captainId:'',why:'from the tree cursor'};
    const draft=row?this.find(row):this.active?this.draft:null;
    if(draft)return {projectId:draft.projectId,captainId:draft.captainId,why:'same as the last draft'};
    const item=row?this.items().find(i=>i.id===row):thread;
    return {projectId:item?.projectId||project,captainId:item?item.isCaptain?item.id:item.parentId||'':'',why:row?'from the tree cursor':item?'from the open conversation':''};
  },
  open(kind){
    if(changingConnection||this.busy||document.querySelector('dialog[open]'))return;
    const allowed=capability(kind==='captain'?'captainCreation':'create');
    if(!allowed.supported){say(allowed.reason||'Creation is unavailable.');return;}
    clearKeySequence();
    const place=this.target();
    if(kind==='captain'&&providerInfo?.agents?.some(a=>a.id===place.projectId))place.projectId=this.capyProject();
    const captainId=kind==='thread'&&capability('createCaptain').supported?place.captainId:'';
    let draft=this.drafts.find(d=>d.kind===kind&&d.projectId===place.projectId&&d.captainId===captainId&&!d.fork);
    if(!draft){
      draft={id:'create-draft-'+(++this.count),kind,folder:(thread?.projectId===place.projectId&&conversationControls.metadata?.folder)||this.agentInfo?.folders[0]||'',projectId:place.projectId,captainId,text:'',why:{project:place.why,captain:captainId?place.why:''},...this.defaults(kind,place.projectId)};
      this.drafts.push(draft);
    }
    this.show(draft);this.write();
    if(!workTree.enabled)workTree.refresh().catch(fail);
    return this.load();
  },
  capyProject(){return [...projectPicker.options].map(o=>o.value).find(id=>!providerInfo?.agents?.some(a=>a.id===id))||'';},
  fork({id,label,text}){
    if(changingConnection||this.busy||document.querySelector('dialog[open]'))return;
    const allowed=capability('create');
    if(!allowed.supported){say(allowed.reason||'Creation is unavailable.');return;}
    let draft=this.drafts.find(d=>d.fork?.id===id);
    if(!draft){
      const captainId=capability('createCaptain').supported?thread.isCaptain?thread.id:thread.parentId||'':'',projectId=thread.projectId||project,why='same as the original thread';
      draft={id:'create-draft-'+(++this.count),kind:'thread',folder:conversationControls.metadata?.folder||'',projectId,captainId,text,seed:text,fork:{id,label:label.slice(0,60)},why:{project:why,captain:captainId?why:''},...this.defaults('thread',projectId)};
      this.drafts.push(draft);this.persist(draft);
    }
    this.show(draft);this.write();
    say('Write what the fork should do on line 1. Nothing starts until you create it.');
    if(!workTree.enabled)workTree.refresh().catch(fail);
  },
  defaults(kind,projectId){
    if(kind==='captain')return {model:null,size:'',modelWhy:''};
    const saved=workTree.config.createDefaults[projectId],current=projectId===project?conversationControls.choices.get(thread?.id)||{modelId:conversationControls.metadata?.lastModelId||thread?.lastModelId}:{};
    const choice=saved||current,reasoningMode=choice.reasoningMode,modes=Object.fromEntries(Object.entries(choice.modes||{}).filter(([,on])=>on));
    return {model:choice.modelId?{modelId:choice.modelId,...(reasoningMode?{reasoningMode}:{}),...(Object.keys(modes).length?{modes}:{})}:null,size:saved?.machineSize||'',modelWhy:choice.modelId?saved?'last used in '+this.projectName(projectId):'same as the open conversation':''};
  },
  show(draft){
    if(!draft||this.busy)return;
    if(!this.active){
      const element=document.activeElement;
      this.origin={element,row:element.closest('#threads button')?.dataset.id};
    } else if(this.draft!==draft)this.drop(this.draft);
    this.active=true;this.draft=draft;
    $('create-buffer').hidden=false;
    for(const id of ['conversation','composer','reply-resize','attention-host'])$(id).inert=true;
    $('create-editor').dataset.kind=draft.kind;
    this.editor.host.disabled=false;
    this.editor.switchTo(draft.id,draft.text);
    this.render();workTree.render();this.focus();
    say(draft.kind==='captain'?'Line 1 is the name. The rest is its first message. Nothing starts until you create it.':'Nothing starts until you create it.');
    this.load();this.loadAgents();
  },
  load(){
    if(!this.loading)this.loading=(async()=>{
      try{
        const [options,settings]=await Promise.all([client.creationOptions(),client.workspaceSettings()]);
        Object.assign(this,{projects:options.projects,models:options.models,captains:options.captains,ready:true,loadError:''});
        if(!workTree.loaded){workTree.config=settings.config;workTree.loaded=true;}
        for(const draft of this.drafts)if(draft.kind==='thread'&&!draft.touched&&!draft.model)Object.assign(draft,this.defaults('thread',draft.projectId));
      }catch(error){this.ready=false;this.loadError=error.message;}
      finally{this.loading=null;this.render();}
    })();
    return this.loading;
  },
  changed(id,text){
    const draft=this.find(id);if(!draft)return;
    const title=this.title(draft);
    draft.text=text;draft.error=null;this.persist(draft);
    if(title!==this.title(draft))workTree.render();
    this.render();
  },
  title(draft){return draft.text.split('\n')[0].trim()||(draft.fork?'Fork of '+draft.fork.label:draft.kind==='captain'?'New Captain':'New thread');},
  persist(draft){
    const key='create:'+JSON.stringify([draft.kind,draft.projectId,draft.captainId,...(draft.fork?[draft.fork]:[])]);
    if(draft.key!==key)drafts.delete(draft.key);
    draft.key=key;
    if(draft.text)drafts.set(key,draft.text);else drafts.delete(key);
  },
  restore(rows){
    for(const [key,text] of rows||[]){
      if(!key.startsWith('create:')||this.drafts.some(d=>d.key===key))continue;
      try{
        const [kind,projectId,captainId,fork]=JSON.parse(key.slice(7));
        this.drafts.push({id:'create-draft-'+(++this.count),key,kind,projectId,captainId,...(fork?{fork}:{}),text,why:{},model:null,size:'',modelWhy:''});
      }catch{drafts.delete(key);}
    }
    workTree.render();
  },
  forget(draft){
    drafts.delete(draft.key);this.drafts=this.drafts.filter(d=>d!==draft);this.editor.remove(draft.id);
  },
  drop(draft){if(!draft.text.trim()||draft.text===draft.seed)this.forget(draft);},
  leave(){
    if(!this.active)return;
    if($('create-picker').open)$('create-picker').close();
    const draft=this.draft;
    this.active=false;this.draft=null;
    if($('create-buffer').contains(document.activeElement))document.activeElement.blur();
    $('create-buffer').hidden=true;
    for(const id of ['conversation','composer','reply-resize','attention-host'])$(id).inert=false;
    if(!this.busy)this.drop(draft);
    if(pane==='create-buffer'){pane='conversation';viewFocus='conversation';}
    workTree.render();
  },
  close(discard=false){
    if(!this.active||this.busy)return;
    const draft=this.draft,origin=this.origin,kept=!discard&&Boolean(draft.text.trim())&&draft.text!==draft.seed;
    if(discard)this.forget(draft);
    this.leave();this.returnTo(origin);
    say(discard?'Draft discarded.':kept?'Draft kept in the work tree.':'Closed. Nothing was created.');
  },
  returnTo(origin){
    const row=origin?.row&&[...$('threads').querySelectorAll('button')].find(b=>b.dataset.id===origin.row);
    const target=row||(origin?.element?.isConnected&&origin.element!==document.body?origin.element:$('conversation'));
    target.focus({preventScroll:true});keyboardMode();
  },
  focus(){this.editor.view?.focus();keyboardMode();},
  write(){this.editor.insert();keyboardMode();},
  focusOption(index){[...$('create-fields').children].at(index)?.focus();},
  place(){return [this.projectName(this.draft.projectId),this.draft.captainId?this.captainName(this.draft.captainId):''].filter(Boolean).join(' / ');},
  modelLabel(model,models=this.models){return model?[models.find(m=>m.id===model.modelId)?.name||model.modelId,model.reasoningMode,...Object.keys(model.modes||{})].filter(Boolean).join(' · '):'Account default';},
  fields(){
    const d=this.draft;if(!d)return [];
    const agents=d.kind==='thread'&&providerInfo?.agents?.length,agent=this.agent(d);
    const choice=agents?[{id:'agent',action:'createAgent',value:agent?.name||'Capy',why:agent?'runs on this computer':'runs in Capy'}]:[];
    if(agent)return [...choice,{id:'folder',action:'createFolder',value:d.folder||'Choose a folder',why:'where the agent works'},{id:'model',action:'createModel',value:this.modelLabel(d.model,this.agentState(agent.id)?.models),why:d.modelWhy}];
    return [
      ...choice,
      {id:'project',action:'createProject',value:this.projectName(d.projectId),why:d.why.project},
      ...(d.kind==='thread'&&capability('createCaptain').supported?[{id:'captain',action:'createCaptain',value:d.captainId?this.captainName(d.captainId):'None, standalone',why:d.why.captain}]:[]),
      ...(capability('createModel').supported?[{id:'model',action:'createModel',value:this.modelLabel(d.model),why:d.modelWhy}]:[]),
      ...(d.kind==='thread'&&capability('createMachineSize').supported?[{id:'size',label:'cloud size',action:'createSize',value:d.size||'Project default'}]:[])
    ];
  },
  field(id){return this.fields().find(f=>f.id===id);},
  optionValue(action){return this.fields().find(f=>f.action===action)?.value;},
  problem(){
    const d=this.draft,first=d.text.split('\n')[0].trim();
    if(d.error)return d.error;
    if(this.agent(d)){
      const blocked=this.agentProblem(d),models=this.agentState(d.projectId)?.models,model=d.model&&models?.find(m=>m.id===d.model.modelId);
      if(blocked)return {field:'agent',message:blocked};
      if(models&&!d.folder)return {field:'folder',message:'Choose where the agent should work.'};
      if(models?.length&&d.model&&(!model||d.model.reasoningMode&&!model.reasoningModes.includes(d.model.reasoningMode)))return {field:'model',message:'Not available now. Pick another model.'};
      return null;
    }
    if(!this.ready)return null;
    const model=d.model&&this.models.find(m=>m.id===d.model.modelId);
    if(!this.projects.some(p=>p.id===d.projectId))return {field:'project',message:this.projects.length?'Not available. Pick another project.':'No projects are available to this account.'};
    if(d.captainId&&!this.captains.some(c=>c.id===d.captainId&&c.projectId===d.projectId))return {field:'captain',message:'Not available in this project. Pick another Captain, or none.'};
    if(d.model&&(!model||d.model.reasoningMode&&!model.reasoningModes.includes(d.model.reasoningMode)||!Object.keys(d.model.modes||{}).every(mode=>model[mode])))return {field:'model',message:'Not available now. Pick another model.'};
    if(d.kind==='captain'&&first.length>100)return {message:'The name on line 1 is '+first.length+' characters. The limit is 100.'};
    return null;
  },
  render(){
    if(!this.active)return;
    const d=this.draft,captain=d.kind==='captain',problem=this.problem(),host=$('create-fields'),focused=[...host.children].indexOf(document.activeElement);
    $('create-title').textContent='['+(captain?'new Captain':'new thread')+']'+(d.text?' [+]':'');
    $('create-place').textContent=this.place();
    host.replaceChildren(...this.fields().map(field=>{
      const button=document.createElement('button'),bad=problem?.field===field.id;
      button.type='button';button.dataset.field=field.id;button.disabled=this.busy;
      for(const [name,text] of [['name',field.label||field.id],['value',field.value],['why',bad?problem.message:field.why||''],['key',primaryMappingLabel(field.action)]]){
        const span=document.createElement('span');span.className='create-'+name;span.textContent=text;button.append(span);
      }
      if(bad)button.setAttribute('aria-invalid','true');
      button.onclick=()=>this.pick(field.id);
      return button;
    }));
    if(focused>=0)this.focusOption(focused);
    $('create-error').textContent=problem&&!problem.field?problem.message:this.loadError?this.loadError+' Your draft is safe. Creating retries this.':'';
    $('create-submit').textContent=(this.busy?'Creating…':captain?'Create Captain':'Create thread')+(primaryMappingLabel('send')?' · '+primaryMappingLabel('send'):'');
    $('create-submit-back').textContent='Create and go back · :wq';
    $('create-close').textContent='Close · :q';
    $('create-submit').disabled=$('create-submit-back').disabled=$('create-close').disabled=this.busy;
  },
  hints(){
    for(const [id,name] of [['new-thread-menu-button','create'],['new-captain-menu-button','captainCreation']])$(id).disabled=!capability(name).supported;
    this.render();
  },
  choices(id){
    const d=this.draft,agent=this.agent(d);
    if(id==='agent')return [{label:'Capy',detail:'Runs in Capy, on a cloud machine or your dock.',current:!agent,apply:()=>{if(agent)Object.assign(d,{projectId:this.capyProject(),captainId:'',why:{}},this.defaults('thread',this.capyProject()));}},
      ...providerInfo.agents.map(a=>({label:a.name,detail:(this.agentProblem({projectId:a.id})||(this.agentState(a.id)?'Signed in'+(this.agentState(a.id).account?' as '+this.agentState(a.id).account:'')+'.':'Checking sign-in…'))+'\nRuns on the computer running Jetstream, with your own subscription.',current:a===agent,
        apply:()=>{if(a!==agent)Object.assign(d,{projectId:a.id,captainId:'',why:{},folder:d.folder||this.agentInfo?.folders[0]||''},this.defaults('thread',a.id));}}))];
    if(id==='folder'){
      const typed=$('create-query').value.trim(),known=[...new Set([d.folder,...(this.agentInfo?.folders||[]),this.agentInfo?.home].filter(Boolean))];
      return [...(typed&&!known.includes(typed)?[typed]:[]),...known].map(folder=>({label:folder,detail:folder===typed?'Use this path on the computer running Jetstream.':'Used before, or your home folder.',current:folder===d.folder,apply:()=>{d.folder=folder;}}));
    }
    if(agent&&id==='model')return this.modelRows(this.agentState(agent.id)?.models||[],d.model,{label:'Account default',detail:agent.name+' picks the model.'},model=>{d.model=model;d.modelWhy='';d.touched=true;});
    if(id==='project')return this.projects.map(p=>({label:p.name,detail:p.id===d.projectId?'Current choice.':d.captainId?'Changing project clears the Captain.':'',current:p.id===d.projectId,apply:()=>{if(p.id===d.projectId)return;Object.assign(d,{projectId:p.id,captainId:'',why:{}});if(!d.touched)Object.assign(d,this.defaults(d.kind,p.id));}}));
    if(id==='captain')return [{label:'None, standalone',detail:'The thread reports to you.',current:!d.captainId,apply:()=>{d.captainId='';d.why.captain='';}},
      ...this.captains.filter(c=>c.projectId===d.projectId).map(c=>({label:c.name,detail:'The new thread joins this crew and uses this Captain’s access rules.',current:c.id===d.captainId,apply:()=>{d.captainId=c.id;d.why.captain='';}}))];
    if(id==='size')return ['','small','medium','large','ultra','hyper','bigguy'].map(size=>({label:size||'Project default',detail:size?'Larger machines cost more per hour.':'Uses the size set for this project.',current:size===d.size,apply:()=>{d.size=size;}}));
    return this.modelRows(this.models,d.model,{label:'Account default',detail:'The server picks the model.'},model=>{d.model=model;d.modelWhy='';d.touched=true;});
  },
  modelRows(models,chosen,none,set){
    const row=(model,detail,base)=>({label:model?this.modelLabel(model,models):none.label,detail,base,current:JSON.stringify(model)===JSON.stringify(chosen),apply:()=>set(model)});
    return [row(null,none.detail,true),...models.flatMap(m=>{
      const modes=['fast','pro','ultrafast'].filter(mode=>m[mode]).reduce((sets,mode)=>[...sets,...sets.map(s=>[...s,mode])],[[]]);
      const detail=[m.billing?'Billed to: '+m.billing:'',m.reasoningModes.length?'Reasoning: '+m.reasoningModes.join(', '):'',modes.length>1?'Modes: '+modes.flat().filter((v,i,a)=>a.indexOf(v)===i).join(', '):''].filter(Boolean).join('\n');
      return ['',...m.reasoningModes].flatMap(reasoningMode=>modes.map(set=>row({modelId:m.id,...(reasoningMode?{reasoningMode}:{}),...(set.length?{modes:Object.fromEntries(set.map(mode=>[mode,true]))}:{})},detail,!reasoningMode&&!set.length)));
    })];
  },
  async pick(id){
    if(!this.active||this.busy||$('create-picker').open||!this.field(id))return;
    clearKeySequence();
    const draft=this.draft,fromOption=$('create-fields').contains(document.activeElement);
    const picker={
      id,title:(this.field(id).label||id)+' for this '+(draft.kind==='captain'?'Captain':'thread'),
      choices:()=>this.choices(id),status:()=>this.agent()||id==='agent'?{ready:true}:this,
      picked:()=>{this.draft.error=null;this.persist(this.draft);this.render();workTree.render();},
      closed:()=>{
        if(!this.active)return;
        if(fromOption)this.focusOption(this.fields().findIndex(f=>f.id===id));
        else this.focus();
        keyboardMode();
      }
    };
    this.openPicker(picker);
    if(!this.ready&&!this.agent()&&id!=='agent'){await this.load();if(this.picker===picker&&this.draft===draft)this.drawPicker(true);}
  },
  openPicker(picker){
    this.picker=Object.assign(picker,{index:0,rows:[]});
    $('create-picker-title').textContent=picker.title;$('usage-now').hidden=!picker.usage;
    $('create-query').value='';$('create-picker').showModal();$('create-query').focus();
    this.drawPicker(true);
  },
  closePicker(){$('create-picker').close();this.pickerClosed();},
  drawPicker(reset=false,keep=null){
    const picker=this.picker;if(!picker)return;
    const words=$('create-query').value.toLowerCase().split(/\s+/).filter(Boolean),all=picker.choices(),status=picker.status();
    const rank=row=>{const label=row.label.toLowerCase();return words.every(w=>label.split(' · ').some(part=>part.startsWith(w)))?0:words.every(w=>label.includes(w))?1:fuzzy(words.join(''),label)?2:3;};
    const found=words.length?all.map(row=>({row,rank:rank(row)})).filter(r=>r.rank<3).sort((a,b)=>a.rank-b.rank).map(r=>r.row):all.filter(row=>row.base!==false||row.current);
    picker.rows=found.slice(0,200);
    if(reset)picker.index=words.length?0:Math.max(0,picker.rows.findIndex(r=>r.current));
    if(keep!==null)picker.index=Math.max(0,picker.rows.findIndex(r=>r.label===keep));
    picker.index=Math.max(0,Math.min(picker.index,picker.rows.length-1));
    $('create-picker-count').textContent=!status.ready?status.loading?'Loading…':'Unavailable':found.length+' / '+all.length+(status.loadError?' · could not refresh':'');
    $('create-results').replaceChildren(...picker.rows.map((row,index)=>{
      const node=document.createElement('div');node.id='create-option-'+index;node.setAttribute('role','option');node.setAttribute('aria-selected',String(index===picker.index));
      for(const text of [row.label,row.current?'current':'']){const span=document.createElement('span');span.textContent=text;node.append(span);}
      node.onclick=()=>{picker.index=index;this.commitPick();};
      return node;
    }));
    const row=picker.rows[picker.index];
    if(row)$('create-query').setAttribute('aria-activedescendant','create-option-'+picker.index);else $('create-query').removeAttribute('aria-activedescendant');
    $('create-results').children[picker.index]?.scrollIntoView({block:'nearest'});
    $('create-preview').textContent=row?[row.label,row.detail].filter(Boolean).join('\n\n'):status.loadError||(status.ready?'No match.':'');
    $('create-picker-hint').textContent=(picker.id==='folder'?'Type a full path, or one that starts with ~/ · ':'')+(picker.id==='model'?'Add a word for reasoning or mode, like “high fast” · ':'')+'Enter pick · '+primaryMappingLabel('pickerNext')+' / '+primaryMappingLabel('pickerPrevious')+' move · Esc cancel';
  },
  commitPick(){
    const row=this.picker?.rows[this.picker.index];if(!row)return;
    row.apply();this.picker.picked();this.closePicker();
  },
  pickerClosed(){
    const picker=this.picker;this.picker=null;
    picker?.closed();
  },
  reset(id){
    const d=this.draft;
    if(id==='captain'){d.captainId='';d.why.captain='';}
    else if(id==='model')Object.assign(d,{model:null,modelWhy:'',touched:true});
    else if(id==='size')d.size='';
    else return;
    d.error=null;this.persist(d);this.render();workTree.render();
  },
  body(d){
    const model=d.model?{model:d.model}:{};
    if(this.agent(d))return {projectId:d.projectId,message:d.text,cwd:d.folder,...model};
    if(d.kind==='captain'){const [name,...brief]=d.text.trim().split('\n');return {projectId:d.projectId,name:name.trim(),...(brief.join('\n').trim()?{brief:brief.join('\n').trim()}:{}),...model};}
    return {projectId:d.projectId,message:d.text,...(d.captainId?{captainId:d.captainId}:{}),...(d.size?{machineSize:d.size}:{}),...model};
  },
  fieldFor(message){return /^Folder/.test(message)?'folder':/^(Install|Sign in to|Update) |paid API key/.test(message)?'agent':/^Captain (access|is no longer)/.test(message)?'captain':/^(Selected model|Model is|Unsupported (reasoning|model))/.test(message)?'model':/^Project is/.test(message)?'project':/^Unsupported cloud/.test(message)?'size':null;},
  async submit(follow){
    if(!this.active||this.busy)return;
    const d=this.draft,origin=this.origin,captain=d.kind==='captain';
    if(!d.text.trim()||captain&&!d.text.split('\n')[0].trim()){say(captain?'Line 1 needs a name.':'Write a prompt first.');return;}
    if(d.text===d.seed){say('Write what the fork should do on line 1.');return;}
    this.busy=true;d.error=null;this.editor.host.disabled=true;this.render();
    let created;
    try{
      if(this.agent(d))await this.loadAgents();
      else if(this.loading||!this.ready)await this.load();
      if(!this.ready&&!this.agent(d))throw Error(this.loadError||'Creation options are unavailable.');
      const problem=this.problem();
      if(problem)throw Object.assign(Error(problem.message),{field:problem.field});
      const body=this.body(d),fingerprint=JSON.stringify(body);
      if(d.attempt?.fingerprint!==fingerprint)d.attempt={fingerprint,id:crypto.randomUUID()};
      created=await client[captain?'createCaptain':'createConversation']({...body,requestId:d.attempt.id});
    }catch(error){
      const field=error.field||this.fieldFor(error.message);
      d.error={message:error.message,...(field&&(this.draft!==d||this.field(field))?{field}:{})};
      say('Not created. Your draft and options are still here.');
    }finally{this.busy=false;this.editor.host.disabled=false;}
    if(!created){if(this.draft===d){this.render();this.focus();}return;}
    noteSent(created.id,created.createdAt||Date.now());
    const watching=this.draft===d,what=captain?'Captain':'Thread',title=created.title||this.title(d);
    if(d.model)conversationControls.createdModels.set(created.id,d.model);
    this.forget(d);
    if(watching)this.leave();
    if(!captain)workTree.config.createDefaults[d.projectId]={modelId:d.model?.modelId||'',reasoningMode:d.model?.reasoningMode||'',machineSize:d.size,modes:d.model?.modes||{}};
    if(d.captainId)workTree.config.expanded=[...new Set([...workTree.config.expanded,d.captainId])];
    try{
      await workTree.activate();
      await workTree.save();
      const data=workTree.state.data,key=captain?'captains':'threads';
      workTree.state.data={...data,[key]:[...data[key].filter(t=>t.id!==created.id),created]};
      workTree.render();
      if(watching&&follow)await openThread(created,{projectId:created.projectId||d.projectId,focus:'conversation'});
      else if(watching)this.returnTo(origin);
      say(what+' created: '+title+(follow?'':' · running in the background'));
      workTree.refresh(true).catch(()=>{});
    }catch(error){fail(Error(what+' '+created.id+' was created. Refresh the work tree to open it. '+error.message));}
  },
  treeRows(rows){
    const result=[...rows];
    for(const d of this.drafts){
      const active=this.active&&this.draft===d;
      if(!active&&(!d.text.trim()||workTree.config.project==='current'&&d.projectId!==project))continue;
      const row={item:{id:d.id,projectId:d.projectId,title:'+ '+this.title(d),isDraft:true},depth:0};
      const root=result.findIndex(r=>r.item?.id==='project:'+d.projectId),after=root<0?0:root+1;
      const end=result.findIndex((r,i)=>i>=after&&r.item?.isProject),limit=end<0?result.length:end;
      const captain=d.captainId?result.findIndex(r=>r.item?.id===d.captainId):-1;
      if(captain>=0&&workTree.config.mode==='tree'){
        let index=captain+1;while(result[index]?.parent===d.captainId)index++;
        result.splice(index,0,{...row,depth:result[captain].depth+1,parent:d.captainId});continue;
      }
      const section=result.findIndex((r,i)=>i>=after&&i<limit&&r.section===(d.kind==='captain'?'captains':'threads'));
      result.splice(section>=0?section+1:d.kind==='captain'?limit:after,0,{...row,depth:root<0?0:1,parent:root<0?null:result[root].item.id});
    }
    return result;
  }
};
const createHost=newThread.editor.host;
createHost.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||!['k','ArrowUp'].includes(event.key))return;
  const editor=newThread.editor;
  if(editor.prompt(event.target)||editor.mode()!=='normal'||!editor.idle()||!editor.atFirstLine())return;
  event.preventDefault();event.stopPropagation();newThread.focusOption(-1);
},true);
createHost.addEventListener('editor-command',event=>{
  event.preventDefault();
  const {name,bang}=event.detail;
  setTimeout(()=>{
    if(name==='write')say('Draft kept. Nothing was created. :wq creates it.');
    else if(name==='quit')newThread.close(bang);
    else newThread.submit(false);
  });
});
for(const name of ['editor-mode-change','editor-context-change'])createHost.addEventListener(name,()=>clearKeySequence());
for(const name of ['input','select'])createHost.addEventListener(name,()=>keyboardMode());
createHost.addEventListener('limit',()=>say('The limit is 30000 characters. Paste canceled.'));
$('create-fields').addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey)return;
  const buttons=[...$('create-fields').children],index=buttons.indexOf(document.activeElement);
  if(index<0)return;
  const id=buttons[index].dataset.field;
  if(['j','ArrowDown'].includes(event.key)){if(index===buttons.length-1)newThread.focus();else buttons[index+1].focus();}
  else if(['k','ArrowUp'].includes(event.key))buttons[Math.max(0,index-1)].focus();
  else if(event.key==='l')newThread.pick(id);
  else if(event.key==='x')newThread.reset(id);
  else if(event.key==='Escape')newThread.focus();
  else return;
  event.preventDefault();
});
$('create-query').oninput=()=>newThread.drawPicker(true);
$('create-query').addEventListener('keydown',event=>{
  if(event.isComposing)return;
  const token=Keymaps.eventKey(event),action=keyBindings.find(b=>b.scope==='picker'&&b.keys.length===1&&b.keys[0]===token)?.id;
  const step={pickerNext:1,pickerPrevious:-1,pickerHalfDown:6,pickerHalfUp:-6}[action];
  if(!step&&action!=='pickerOpen')return;
  event.preventDefault();
  if(step){newThread.picker.index+=step;newThread.drawPicker();}
  else if(!event.repeat)newThread.commitPick();
});
$('create-picker').oncancel=event=>{event.preventDefault();newThread.closePicker();};
$('create-picker').onclose=()=>{if(!$('create-picker').open)newThread.pickerClosed();};
$('create-submit').onclick=()=>newThread.submit(true);
$('create-submit-back').onclick=()=>newThread.submit(false);
$('create-close').onclick=()=>newThread.close();
for(const id of ['new-thread-button','new-thread-menu-button'])$(id).onclick=()=>newThread.open('thread');
$('new-captain-menu-button').onclick=()=>newThread.open('captain');
desk.status().then(status=>{if(document.readyState!=='complete')return new Promise(resolve=>addEventListener('load',()=>resolve(status),{once:true}));return status;}).then(status=>newThread.restore(status.drafts)).catch(fail);
