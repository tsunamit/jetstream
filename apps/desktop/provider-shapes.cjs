const pick = (value, keys) => Object.fromEntries(keys.filter(key=>value[key]!==undefined).map(key=>[key,value[key]]));
function conversation(value) {
  const item=pick(value,['id','projectId','title','name','code','archived','hasUnreads','needsYou','owed','queuedAt','createdAt','updatedAt','lastActivityAt','lastModelId','parentId','isCaptain','readOnly','activityMinutes']);
  item.status=['working','waiting','idle','failed','archived'].includes(value.status)?value.status:'unknown';
  if(!item.parentId && value.captain?.jamId)item.parentId=value.captain.jamId;
  if(value.ask)item.ask=pick(value.ask,['key','text']);
  return item;
}
function message(value) {
  const item=pick(value,['id','source','text','createdAt','callId','clientKey','editOf','tool','model','authorName']);
  if(value.sender)item.sender=pick(value.sender,['id','relation']);
  if(Array.isArray(value.attachments))item.attachments=value.attachments.map(a=>({title:a.title,file:pick(a.file||{},['fileId','name','mediaType','sizeBytes','sourcePath'])}));
  if(Array.isArray(value.references))item.references=value.references.map(r=>pick(r,['location','path','version','fileId','title']));
  return item;
}
const page = (value, normalize) => ({items:value.items.map(normalize),...(value.cursor!==undefined?{cursor:value.cursor}:{}),...(value.beforeCursor!==undefined?{beforeCursor:value.beforeCursor}:{})});
const project = value => pick(value,['id','name','code']);
const model = value => ({...pick(value,['id','name','billing','route','fast','pro','ultrafast']),reasoningModes:Array.isArray(value.reasoningModes)?value.reasoningModes:[]});
const amount = value => Number.isFinite(value) ? value : null;
const credits = value => ({remaining:amount(value.remainingDollars),granted:amount(value.grantedDollars),unlimited:value.unlimited===true,resetsAt:typeof value.resetsAt==='string'?value.resetsAt:null});
const dock = value => pick(value,['id','name','online']);
const included = value => (Array.isArray(value.included)?value.included:[]).map(item=>({feature:item.feature,granted:amount(item.granted),remaining:amount(item.remaining),resetsAt:typeof item.resetsAt==='string'?item.resetsAt:null}));
const spend = value => ({from:value.from,to:value.to,total:amount(value.totals?.billedDollars),models:amount(value.totals?.llmDollars),machines:amount(value.totals?.vmDollars),images:amount(value.totals?.imageDollars),
  items:(Array.isArray(value.models)?value.models:[]).map(item=>({label:item.label||item.model,tokens:Object.values(item.tokens||{}).reduce((sum,tokens)=>sum+(amount(tokens)??0),0)}))});
const pull = value => pick(value,['id','host','repo','number','title','branch','base','draft','fork','updatedAt','additions','deletions','fileCount','url','body']);
const pullLink = value => pick(value,['pullId','threadId','threadCode','threadTitle','related']);
const pullFile = value => pick(value,['path','oldPath','status','binary','additions','deletions','patch']);
module.exports={pull,pullLink,pullFile,included,spend,conversation,message,page,project,model,credits,dock};
