const conversationControls={
  choices:new Map(),models:[],revision:0,catalogRequest:0,loading:false,metadata:null,error:'',origin:null,target:null,
  sentModels:new Map(),createdModels:new Map(),catalog:[],account:null,accountAt:0,accountLoading:false,limits:new Map(),paintTimer:null,painted:'',
  select(item){
    const revision=++this.revision;
    this.metadata=null;this.error='';this.loading=Boolean(item);this.render();
    if($('conversation-settings').open)$('conversation-settings').close();
    if(!item)return;
    this.refreshAccount();
    client.metadata(item.id).then(value=>{
      if(revision!==this.revision)return;
      this.metadata=value;this.loading=false;this.render();
    }).catch(()=>{
      if(revision!==this.revision)return;
      this.error='Model metadata unavailable';this.loading=false;this.render();
    });
  },
  async refreshAccount(){
    if(!capability('capacity').supported&&!capability('modelSelection').supported||Date.now()-this.accountAt<60000)return;
    this.accountAt=Date.now();this.accountLoading=true;
    const [models,account]=await Promise.allSettled([client.models(),client.capacity()]);
    if(models.status==='fulfilled')this.catalog=models.value.items;
    this.account=account.status==='fulfilled'?account.value:null;this.accountLoading=false;
    this.render();
  },
  async refreshLimits(service){
    const prior=this.limits.get(service);
    if(!service||prior&&Date.now()-prior.at<60000)return;
    const entry={at:Date.now(),value:prior?.value};this.limits.set(service,entry);
    entry.value=await desk.providerLimits(service).catch(()=>({windows:[],error:'unavailable'}));
    this.facts();
  },
  observe(frame){
    if(frame.event==='run'&&frame.data.phase==='end'&&thread){
      const revision=this.revision;
      client.metadata(thread.id).then(value=>{if(revision===this.revision){this.metadata=value;this.render();}}).catch(()=>{});
      this.refreshAccount();
    }
    if(frame.event==='transcript')this.paintSoon();
  },
  paintSoon(){this.paintTimer??=setTimeout(()=>{this.paintTimer=null;this.facts();},50);},
  facts(){
    const button=$('status-model'),device=$('status-device'),selectable=capability('modelSelection').supported;
    button.hidden=device.hidden=!thread||!selectable&&!capability('capacity').supported;
    if(button.hidden)return;
    const next=this.choices.get(thread.id),settled=messageState.caughtUp;
    const items=settled?[...Transcript.live(liveStream.project(messageState,thread.id)),...outgoing.of(thread.id).filter(entry=>['accepted','left','promoting'].includes(entry.state)).map(entry=>({id:entry.receiptId,source:'user',text:entry.text,clientKey:entry.clientKey}))]:[];
    const selected=next||ConversationSettings.current({items,lastModelId:this.metadata?.lastModelId,sent:this.sentModels,created:settled&&!messageState.before?this.createdModels.get(thread.id):undefined});
    const entry=ConversationSettings.find(this.catalog,selected.modelId),service=ConversationSettings.service(entry);
    this.refreshLimits(service);
    const loading=this.loading&&!selected.modelId,model=loading?{name:'model …',strength:'',full:'Model loading'}:ConversationSettings.describe(selected,this.catalog);
    const usage=this.loading||this.accountLoading&&!this.account?{billing:'',limits:[],text:'usage …',note:'Loading usage.'}:ConversationSettings.capacity(entry,this.account,this.limits.get(service)?.value);
    const host=this.loading?{text:'device …',title:'Loading device.'}:ConversationSettings.host(this.metadata,this.account?.docks);
    const signature=JSON.stringify([Boolean(next),model,usage,host,selectable]);
    if(signature===this.painted)return;
    this.painted=signature;
    const node=(tag,className,...children)=>{const element=document.createElement(tag);element.className=className;element.append(...children);return element;};
    const bar=limit=>{const fill=document.createElement('i'),track=node('i','usage-bar',fill);track.setAttribute('aria-hidden','true');fill.style.width=limit.left+'%';return track;};
    const amount=limit=>limit.exact||limit.value+' left';
    const shown=ConversationSettings.meters(usage.limits);
    const name=node('span','status-model-name',(next?'next: ':'')+model.name);
    if(model.strength)name.append(node('span','status-strength',' · '+model.strength));
    button.replaceChildren(name,node('span','status-usage',...(shown.length?shown.map(limit=>{
      const meter=node('span','usage-meter',...(limit.short?[node('span','',limit.short+' ')]:[]),...(limit.left===null?[]:[bar(limit)]),node('span','usage-value',limit.value,node('span','usage-left',limit.over?' over':' left'),limit.low?'!':''));
      meter.dataset.low=String(limit.low);meter.dataset.tightest=String(limit.tightest);return meter;
    }):[usage.text])));
    const spoken=usage.limits.length?usage.limits.map(limit=>limit.label+' '+amount(limit)).join(', '):usage.text.replace('?','unknown').replace('…','loading');
    button.dataset.next=String(Boolean(next));button.disabled=!selectable;
    button.setAttribute('aria-label',(next?'Next message: ':'')+model.full+'. '+(usage.billing?usage.billing+': ':'')+spoken+'. Usage details and model');
    button.title=[(next?'Next message: ':'')+model.full,usage.billing,...usage.limits.map(limit=>limit.label+': '+amount(limit)+(limit.resets?', resets '+limit.resets:'')),'Click for details'+(typeof keyHint==='function'?keyHint('conversationModel'):'')].filter(Boolean).join('\n');
    device.textContent=host.text;device.title=host.title;
    $('usage-now').replaceChildren(node('h3','',['Usage now',model.name,usage.billing].filter(Boolean).join(' · ')),
      ...usage.limits.map(limit=>{const row=node('div','usage-row',node('span','',limit.label),limit.left===null?'':bar(limit),node('span','usage-value',amount(limit)+(limit.low?'!':'')),node('span','muted',limit.resets?'resets '+limit.resets:''));row.dataset.low=String(limit.low);return row;}),
      ...(usage.limits.length?[]:[node('p','',usage.text.replace('?','unknown'))]),
      node('p','muted',usage.note),node('p','muted',model.full+' · '+host.text.replace('?','unknown')));
  },
  render(){
    this.facts();
    const choice=this.choices.get(thread?.id),last=this.metadata?.lastModelId;
    $('conversation-model').disabled=!thread||!capability('modelSelection').supported;
    $('conversation-model').textContent=choice?'Next message: '+choice.modelId:'Next message model · Choose';
    $('conversation-last-model').textContent=!thread?'Model: no conversation selected':this.loading?'Last model: loading…':last?'Last-reported: '+last:'Last model: unknown'+(this.error?' · metadata unavailable':'');
    $('conversation-model').title=(!capability('modelSelection').supported?capability('modelSelection').reason+'. ':'')+(this.error?this.error+'. ':'')+'Last-reported ID only; current reasoning and modes are not exposed. Choose model for your next message.'+(typeof keyHint==='function'?keyHint('conversationModel'):'');
    $('conversation-runtime').textContent=thread?(this.loading?'Agent host: loading…':ConversationSettings.runtime(this.metadata,this.account?.docks)):'Agent host: no conversation selected';
    $('conversation-runtime').title=capability('runtime').reason || 'Execution host reported by the provider.';
  },
  async open(){
    if(!capability('modelSelection').supported){say(capability('modelSelection').reason);return;}
    if(!thread||document.querySelector('dialog[open]'))return;
    clearKeySequence();this.origin=document.activeElement;this.target=thread.id;
    $('conversation-settings').showModal();$('model-close').focus();
    await this.reload();
  },
  async reload(){
    const target=this.target,revision=this.revision,request=++this.catalogRequest;
    $('model-error').textContent='Loading available models…';$('model-apply').disabled=true;$('model-reload').disabled=true;
    $('reply-model').disabled=true;$('reply-reasoning').disabled=true;$('reply-modes').replaceChildren();
    try{
      const catalog=await client.models();
      if(request!==this.catalogRequest||revision!==this.revision||target!==thread?.id||!$('conversation-settings').open)return;
      this.models=catalog.items;
      const saved=this.choices.get(target);
      $('reply-model').replaceChildren(new Option('Keep server selection (no override)',''),...this.models.map(m=>new Option(m.name+' · '+m.billing,m.id)));
      if(saved&&!this.models.some(m=>m.id===saved.modelId))$('reply-model').append(new Option('Unavailable: '+saved.modelId,saved.modelId));
      $('reply-model').value=saved?.modelId||'';this.model(saved);
      $('reply-model').disabled=false;$('model-error').textContent='';$('model-apply').disabled=false;
    }catch(error){if(request===this.catalogRequest&&revision===this.revision&&target===thread?.id)$('model-error').textContent=error.message+' Your existing next-message choice is unchanged.';}
    finally{if(request===this.catalogRequest&&revision===this.revision)$('model-reload').disabled=false;}
  },
  model(saved){
    const model=this.models.find(m=>m.id===$('reply-model').value);
    $('reply-reasoning').replaceChildren(new Option('Model default',''),...(model?.reasoningModes||[]).map(v=>new Option(v,v)));
    if(saved?.reasoningMode&&!model?.reasoningModes.includes(saved.reasoningMode))$('reply-reasoning').append(new Option('Unavailable: '+saved.reasoningMode,saved.reasoningMode));
    $('reply-reasoning').value=saved?.reasoningMode||'';$('reply-reasoning').disabled=!model;
    $('reply-modes').replaceChildren(...['fast','pro','ultrafast'].map(mode=>{
      const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.dataset.mode=mode;input.disabled=!model?.[mode];input.checked=Boolean(saved?.modes?.[mode]);label.append(input,document.createTextNode(mode+(model?.[mode]?'':' — unavailable')));return label;
    }));
  },
  value(){
    if(!$('reply-model').value)return undefined;
    const value={modelId:$('reply-model').value};
    if($('reply-reasoning').value)value.reasoningMode=$('reply-reasoning').value;
    const modes=Object.fromEntries([...$('reply-modes').querySelectorAll('input:checked')].map(i=>[i.dataset.mode,true]));
    if(Object.keys(modes).length)value.modes=modes;
    return ConversationSettings.selection(value,this.models);
  },
  apply(){
    if(this.target!==thread?.id)return;
    try{
      const value=this.value();
      if(value)this.choices.set(this.target,value);else this.choices.delete(this.target);
      this.render();$('conversation-settings').close();say('Next-message choice saved for this session. No message sent; the running turn is unchanged.');
    }catch(error){$('model-error').textContent=error.message+' Existing choice unchanged.';}
  },
  sent(entry){
    if(entry.model)this.sentModels.set(entry.clientKey,entry.model);
    if(JSON.stringify(this.choices.get(entry.threadId))===JSON.stringify(entry.model))this.choices.delete(entry.threadId);
    this.render();
  }
};
$('conversation-model').onclick=()=>conversationControls.open();
$('status-model').onmousedown=event=>event.preventDefault();
$('status-model').onclick=()=>conversationControls.open();
$('model-close').onclick=()=>$('conversation-settings').close();
$('model-reload').onclick=()=>conversationControls.reload();
$('reply-model').onchange=()=>conversationControls.model();
$('conversation-settings-form').onsubmit=event=>{event.preventDefault();if(event.submitter===$('model-apply'))conversationControls.apply();};
$('conversation-settings').onclose=()=>{if($('conversation-settings').open)return;++conversationControls.catalogRequest;if(conversationControls.target===thread?.id&&conversationControls.origin?.isConnected&&!document.querySelector('dialog[open]')&&(document.activeElement===document.body||$('conversation-settings').contains(document.activeElement)))conversationControls.origin.focus();};
