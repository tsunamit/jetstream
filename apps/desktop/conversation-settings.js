(function(root){
  function selection(value, models) {
    if(value==null)return undefined;
    if(typeof value!=='object'||Array.isArray(value)||typeof value.modelId!=='string')throw Error('Invalid model selection.');
    const model=models.find(m=>m.id===value.modelId);
    if(!model)throw Error('Selected model is no longer available. Reload models and choose again.');
    if(Object.keys(value).some(k=>!['modelId','reasoningMode','modes'].includes(k)))throw Error('Invalid model selection.');
    if(value.reasoningMode!==undefined&&!model.reasoningModes.includes(value.reasoningMode))throw Error('Reasoning strength is unavailable for this model.');
    if(value.modes!==undefined&&(!value.modes||typeof value.modes!=='object'||Array.isArray(value.modes)||Object.entries(value.modes).some(([k,v])=>!['fast','pro','ultrafast'].includes(k)||typeof v!=='boolean'||!model[k])))throw Error('Selected mode is unavailable for this model.');
    return {modelId:model.id,...(value.reasoningMode?{reasoningMode:value.reasoningMode}:{}),...(value.modes?{modes:{...value.modes}}:{})};
  }
  const tail=id=>String(id).split('/').at(-1);
  const same=(a,b)=>Boolean(a&&b)&&(a===b||tail(a)===tail(b));
  const find=(models,id)=>models.find(m=>m.id===id)||models.find(m=>same(m.id,id));
  function current({items=[],lastModelId=null,sent=new Map(),created}){
    const users=items.filter(i=>i.source==='user'),at=items.lastIndexOf(users.at(-1));
    const request=sent.get(users.at(-1)?.clientKey)||(users.length===1?created:undefined);
    const reply=items.slice(at+1).filter(i=>i.source==='assistant'&&i.model).at(-1);
    const modelId=reply?.model||lastModelId;
    if(request&&(!reply||same(request.modelId,modelId)))return {...request,strength:'known'};
    return {modelId,strength:'unknown'};
  }
  function describe(selected,models){
    if(!selected?.modelId)return 'model unknown';
    const strength=selected.strength==='unknown'?'strength unknown':selected.reasoningMode||'default strength';
    return [find(models,selected.modelId)?.name||tail(selected.modelId),strength,...Object.entries(selected.modes||{}).filter(([,on])=>on).map(([mode])=>mode)].join(' · ');
  }
  const dollars=value=>'$'+(Number.isInteger(value)?String(value):value.toFixed(2));
  const tools={claude:'Claude Code',codex:'Codex CLI'};
  function service(model){
    if(model?.route!=='member_seat'||/copilot|grok/i.test(model.billing||''))return null;
    return /^anthropic\//.test(model.id)?'claude':/^openai\//.test(model.id)?'codex':null;
  }
  function subscription(model,limits){
    const tool=tools[service(model)],billing=model.billing||'Subscription';
    if(!limits)return {text:billing+' · usage loading…',title:''};
    const applies=scope=>!scope||(model.name+' '+tail(model.id)).toLowerCase().includes(scope.toLowerCase());
    const windows=limits.windows.filter(w=>w.left!==null&&applies(w.scope));
    if(!windows.length)return {text:billing+' · limit unknown',title:(limits.error==='missing'?'Install '+tool+' and sign in':'Check that '+tool+' is up to date and signed in')+' on the computer running Jetstream to see this limit.'};
    const reset=w=>{const date=/^\d{4}-/.test(w.resets||'')?new Date(w.resets):null;return date?date.toLocaleString():w.resets;};
    const label=w=>(w.scope?w.scope+' ':'')+w.label;
    return {
      text:billing+' · '+windows.map(w=>label(w)+' '+w.left+'% left').join(' · '),
      title:windows.filter(w=>w.resets).map(w=>label(w)+' resets '+reset(w)+'.').concat('Read from '+tool+' on the computer running Jetstream. Use the same account there as in Capy.').join(' '),
      low:windows.some(w=>w.left<=10)
    };
  }
  function capacity(model,account,limits){
    if(!model)return {text:'usage unknown',title:'This model is not in your model list, so its billing is unknown.'};
    if(service(model))return subscription(model,limits);
    if((model.route||(model.billing==='Capy API'?'capy':''))!=='capy')return {text:(model.billing||'Own account')+' · limit unknown',title:'Billed to '+(model.billing||'your own account')+'. Jetstream can read limits for Claude and Codex subscriptions only.'};
    const credits=account?.credits;
    if(credits?.unlimited)return {text:'credits unlimited',title:'Your organization has unlimited Capy credits.'};
    if(!Number.isFinite(credits?.remaining))return {text:'credits unknown',title:account?.creditsError==='forbidden'?'This API key cannot read the credit balance. It needs whole-organization access.':'The credit balance is unavailable.'};
    const {remaining,granted}=credits,resets=new Date(credits.resetsAt||NaN);
    return {
      text:remaining<0?dollars(-remaining)+' overdrawn':dollars(remaining)+(granted>0?' of '+dollars(granted):'')+' left',
      title:'Capy credits, shared by your organization across all models.'+(Number.isNaN(resets.getTime())?'':' Resets '+resets.toLocaleDateString()+'.'),
      low:remaining<=0||granted>0&&remaining/granted<=.1
    };
  }
  function host(metadata,docks=[]){
    if(!metadata?.dock)return {text:'device unknown',title:'The Capy API names a dock only. This thread may run in the cloud or on a paired device.'};
    const dock=docks.find(d=>d.id===metadata.dock),name=dock?.name||metadata.dock;
    return {text:'dock '+name+(dock?.online===false?' · offline':''),title:'This thread runs on the dock '+name+'.'};
  }
  function runtime(metadata,docks){return metadata?.dock?'Agent host: '+host(metadata,docks).text:'Agent host: unknown (API)';}
  const api={selection,runtime,current,describe,capacity,service,host,find};
  if(typeof module==='object')module.exports=api;else root.ConversationSettings=api;
})(globalThis);
