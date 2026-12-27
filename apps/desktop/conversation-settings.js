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
    if(!selected?.modelId)return {name:'model ?',strength:'',full:'Model unknown'};
    const name=find(models,selected.modelId)?.name||tail(selected.modelId),modes=Object.entries(selected.modes||{}).filter(([,on])=>on).map(([mode])=>mode);
    const unknown=selected.strength==='unknown',strength=selected.reasoningMode||'default';
    return {name:name.replace(/^Claude /,''),strength:unknown?'strength ?':[strength,...modes].join(' · '),full:name+', '+(unknown?'strength unknown':[strength+' strength',...modes].join(', '))};
  }
  const dollars=value=>'$'+(Number.isInteger(value)?String(value):value.toFixed(2));
  const tools={claude:'Claude Code',codex:'Codex CLI'};
  function service(model){
    if(model?.service)return model.service;
    if(model?.route!=='member_seat'||/copilot|grok/i.test(model.billing||''))return null;
    return /^anthropic\//.test(model.id)?'claude':/^openai\//.test(model.id)?'codex':null;
  }
  const unknown=(billing,note)=>({billing,limits:[],text:'usage ?',note});
  function subscription(model,limits){
    const tool=tools[service(model)],billing=model.billing||'Subscription';
    if(!limits)return {billing,limits:[],text:'usage …',note:'Loading usage.'};
    const applies=scope=>!scope||(model.name+' '+tail(model.id)).toLowerCase().includes(scope.toLowerCase());
    const windows=limits.windows.filter(w=>w.left!==null&&applies(w.scope));
    if(!windows.length)return unknown(billing,(limits.error==='missing'?'Install '+tool+' and sign in':'Check that '+tool+' is up to date and signed in')+' on the computer running Jetstream to see this limit.');
    const reset=w=>/^\d{4}-/.test(w.resets||'')?new Date(w.resets).toLocaleString():w.resets;
    return {
      billing,note:'Read from '+tool+' on the computer running Jetstream.'+(model.service?'':' Use the same account there as in Capy.'),
      limits:windows.map(w=>({short:w.label==='week'?'wk':w.label,label:(w.scope?w.scope+' ':'')+w.label,left:w.left,value:w.left+'%',low:w.left<=10,resets:reset(w)}))
    };
  }
  function capacity(model,account,limits){
    if(!model)return unknown('','This model is not in your model list, so its billing is unknown.');
    if(service(model))return subscription(model,limits);
    if((model.route||(model.billing==='Capy API'?'capy':''))!=='capy')return unknown(model.billing||'Own account','Jetstream can read limits for Claude and Codex subscriptions only.');
    const credits=account?.credits,billing='Capy credits',note='Shared by your organization across all models.';
    if(credits?.unlimited)return {billing,limits:[],text:'unlimited',note};
    if(!Number.isFinite(credits?.remaining))return unknown(billing,account?.creditsError==='forbidden'?'This API key cannot read the credit balance. It needs whole-organization access.':'The credit balance is unavailable.');
    const {remaining,granted}=credits,resets=new Date(credits.resetsAt||NaN),over=remaining<0,share=granted>0?Math.max(0,Math.min(100,remaining/granted*100)):null;
    return {billing,note,limits:[{
      short:'',label:'credits',left:share,over,low:remaining<=0||share!==null&&share<=10,
      value:'$'+(Math.abs(remaining)<10?dollars(Math.abs(remaining)).slice(1):Math.floor(Math.abs(remaining))),
      exact:dollars(Math.abs(remaining))+(over?' over':(granted>0?' of '+dollars(granted):'')+' left'),
      resets:Number.isNaN(resets.getTime())?null:resets.toLocaleDateString()
    }]};
  }
  function meters(limits){
    const shown=[];
    for(const limit of limits){
      const at=shown.findIndex(s=>s.short===limit.short);
      if(at<0)shown.push(limit);else if(limit.left<shown[at].left)shown[at]=limit;
    }
    const tightest=shown.reduce((best,limit)=>!best||limit.left<best.left?limit:best,null);
    return shown.map(limit=>({...limit,tightest:limit===tightest}));
  }
  function host(metadata,docks=[]){
    if(metadata?.folder)return {text:'this computer',title:'Works in '+metadata.folder+' on the computer running Jetstream.'};
    if(!metadata?.dock)return {text:'device ?',title:'The Capy API names a dock only. This thread may run in the cloud or on a paired device.'};
    const dock=docks.find(d=>d.id===metadata.dock),name=dock?.name||metadata.dock;
    return {text:'dock '+name+(dock?.online===false?' · offline':''),title:'This thread runs on the dock '+name+'.'};
  }
  function runtime(metadata,docks){return metadata?.dock||metadata?.folder?'Agent host: '+host(metadata,docks).text:'Agent host: unknown (API)';}
  const api={selection,runtime,current,describe,capacity,meters,service,host,find};
  if(typeof module==='object')module.exports=api;else root.ConversationSettings=api;
})(globalThis);
