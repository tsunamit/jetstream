const {api} = require('./api.cjs');
const Workspace = require('./workspace.cjs');
const {Streams,identifier,cursor} = require('./stream.cjs');
const Shape = require('./provider-shapes.cjs');
const {ProviderError} = require('./provider.cjs');
const threadId = /^jam_[A-Za-z0-9]{26}$/, threadCode = /^[A-Z][A-Z0-9]{0,31}-[0-9]{1,12}$/, issuePages = 25;
const links = {
  id:'jam_[A-Za-z0-9]{26}',
  code:'(?<prefix>[A-Z][A-Z0-9]{0,31})-[0-9]+|[A-Z][A-Z0-9]{0,31}-[A-Z0-9]{1,32}',
  urls:['https://(?:www\\.)?capy\\.ai/(?:thread|captain)/(?:(?<id>jam_[A-Za-z0-9]{26})|(?<code>[A-Z][A-Z0-9]{0,31}-[0-9]+))/?'],
  url:'https://capy.ai/thread/{ref}'
};
function pullThread(body) {
  const text=typeof body==='string'?body:'', badge=/<!-- capy-badge:start -->([\s\S]*?)<!-- capy-badge:end -->/.exec(text)?.[1];
  const match=/https:\/\/(?:www\.)?capy\.ai\/(?:thread|captain)\/(jam_[A-Za-z0-9]{26}|[A-Z][A-Z0-9]{0,31}-[0-9]{1,12})(?![A-Za-z0-9])/.exec(badge??text);
  return match?.[1]??null;
}
const supported = {supported:true};
const unavailable = reason => ({supported:false,reason});
const capabilities = demo => ({
  send:supported, stream:supported, read:supported, manage:supported, hierarchy:supported, attachments:supported,
  models:demo ? unavailable('Use Connect live to load models. Demo choices stay offline.') : supported,
  create:supported, createModel:supported, createCaptain:supported, createMachineSize:supported, captainCreation:supported,
  activityHistory:demo ? supported : unavailable('Historical activity is not available through this adapter.'),
  runtime:unavailable('The Capy public API names a dock only. It does not say whether other threads run in the cloud or on a paired device.'),
  capacity:demo ? unavailable('Connect live to read credits.') : supported,
  modelState:{supported:true,semantics:'last-reported'},
  modelSelection:{supported:!demo,semantics:'next-message',reason:demo?'Connect live to choose a next-message model.':undefined},
  unsend:demo ? unavailable('Demo messages save at once, so there is nothing to unsend.') : supported,
  edit:demo ? unavailable('Connect live to edit a sent message.') : supported,
  links:demo ? unavailable('Connect live to look up thread codes.') : supported,
  subthreads:demo ? unavailable('Connect live to open subagents.') : supported,
  repositories:supported, pullLinks:supported,
  hierarchyKind:'captain-crew', delivery:demo?'local':'queue'
});

function capyProvider({key, mock, fixture, signal, transcriptSignal, emit, demoFetch, fetcher = (...args) => fetch(...args)}) {
  const shared = new Streams({emit,fetcher}), channels = new Map();
  const channel = page => {
    if(!channels.has(page))channels.set(page,new Streams({emit:batch=>emit(batch,page),fetcher,shared}));
    return channels.get(page);
  };
  const client = () => api(key,fetcher,signal());
  const data = () => mock ? fixture : client();
  const subagents = new Set();
  const subagent = async (current,id) => {
    const item=await current.subagent(id);
    if(item.id!==id)throw Error('Reference destination changed.');
    subagents.add(id);
    return Shape.conversation({...item,status:item.status==='done'?'idle':item.status,title:item.title||'Subagent '+item.subagentPath,isCaptain:false,readOnly:true});
  };
  return {
    id:'capy', name:mock?'Capy demo':'Capy', links, capabilities:capabilities(mock),
    workspace:async () => {
      const value=await (mock ? fixture.activity() : Workspace.workspace(client()));
      return {projects:value.projects.map(Shape.project),threads:value.threads.map(Shape.conversation),captains:value.captains.map(Shape.conversation),activity:value.activity,pinned:value.pinned??null};
    },
    projects:async () => Shape.page(await data().projects(),Shape.project),
    threads:async (...args) => Shape.page(await data().threads(...args),Shape.conversation),
    messages:async (id,query) => {
      if(mock)return Shape.page(await fixture.messages(id,query),Shape.message);
      const current=api(key,fetcher,AbortSignal.any([signal(),transcriptSignal()]));
      if(!subagents.has(id)) {
        try {return Shape.page(await current.messages(id,query),Shape.message);}
        catch(error) {
          if(error.code!=='not-found'||!threadId.test(id))throw error;
          await subagent(current,id).catch(()=>{throw error;});
        }
      }
      return Shape.page(await current.subagentMessages(id,query?.after),Shape.message);
    },
    models:async () => {
      const value=await client().models();
      return {items:value.items.map(Shape.model),default:{modelId:value.default?.modelId??null}};
    },
    creationOptions:async () => {
      const current=data(), [projects,models,captains]=await Promise.all([current.projects(),current.models(),Workspace.pages(cursor=>current.captains(cursor))]);
      return {projects:projects.items.map(Shape.project),models:models.items.map(Shape.model),default:{modelId:models.default?.modelId??null},captains:captains.filter(c=>!c.archived&&c.status!=='archived'&&projects.items.some(p=>p.id===c.projectId)).map(c=>({id:c.id,projectId:c.projectId,name:c.name||c.title||c.id}))};
    },
    create:async input => {
      const current=data(), [projects,models,captains]=await Promise.all([current.projects(),current.models(),input?.captainId?Workspace.pages(cursor=>current.captains(cursor)):Promise.resolve([])]);
      return Shape.conversation(await current.create(Workspace.selection(input,projects.items,models.items,captains)));
    },
    createCaptain:async input => {
      const current=data(), [projects,models]=await Promise.all([current.projects(),current.models()]);
      const item=await current.createCaptain(Workspace.captainSelection(input,projects.items,models.items));
      return Shape.conversation({...item,title:item.title||item.name,isCaptain:true});
    },
    send:async (...args) => {
      if(!identifier(args[0]))throw Error('Invalid conversation ID.');
      const receipt=await data().send(...args);
      if(!receipt || typeof receipt.id!=='string' || !/^[A-Za-z0-9]{26}$/.test(receipt.id) || typeof receipt.deduped!=='boolean')throw Error('Invalid send receipt. Delivery is uncertain; retry with the same message ID.');
      return {id:receipt.id,deduped:receipt.deduped,delivery:mock?'local':'queue',accepted:true};
    },
    messageAction:async input => {
      if(!input || Object.keys(input).some(key=>!['threadId','id','action'].includes(key)) || !identifier(input.threadId))throw Error('Invalid message action.');
      const result=await client().queued(input.threadId,input.id,input.action);
      if(![input.action==='cancel'?'cancelled':'sent','tooLate'].includes(result?.outcome))throw Error('Capy did not confirm the change. Try again.');
      return {outcome:result.outcome,...(cursor(result.id)?{id:result.id}:{})};
    },
    metadata:async id => {
      if(!identifier(id))throw Error('Invalid conversation ID.');
      const item=mock||subagents.has(id)?{id}:await client().thread(id);
      if(item.id!==id)throw Error('Conversation changed.');
      return {id,lastModelId:typeof item.lastModelId==='string'?item.lastModelId:null,...(typeof item.dock==='string'&&item.dock?{dock:item.dock}:{})};
    },
    capacity:async () => {
      const current=client(), [balance,docks]=await Promise.allSettled([current.balance(),current.docks()]);
      return {credits:balance.status==='fulfilled'?Shape.credits(balance.value):null,creditsError:balance.reason?.code??null,docks:docks.status==='fulfilled'&&Array.isArray(docks.value.docks)?docks.value.docks.map(Shape.dock):[]};
    },
    usage:async () => {
      const current=client(), [balance,report,docks]=await Promise.allSettled([current.balance(),current.usage(),current.docks()]);
      return {
        credits:balance.status==='fulfilled'?Shape.credits(balance.value):null,included:balance.status==='fulfilled'?Shape.included(balance.value):null,error:balance.reason?.code??null,
        spend:report.status==='fulfilled'?Shape.spend(report.value):null,docks:docks.status==='fulfilled'&&Array.isArray(docks.value.docks)?docks.value.docks.map(Shape.dock):[]
      };
    },
    readState:async id => {
      if(!identifier(id))throw Error('Invalid conversation ID.');
      if(subagents.has(id))throw Error('Subagents have no read status.');
      const item=mock?{id,hasUnreads:false}:await client().thread(id);
      return {id:item.id,hasUnreads:item.hasUnreads};
    },
    receipt:async (id,action,eventId) => {
      if(!identifier(id)||!['read','unread'].includes(action)||action==='read'&&!cursor(eventId))throw Error('Invalid read receipt.');
      const item=mock?{id,hasUnreads:action==='unread'}:await client().receipt(id,action,eventId);
      return {id:item.id,hasUnreads:item.hasUnreads};
    },
    manage:async input => {
      if(!input || Object.keys(input).some(key=>!['id','action','value','confirmed'].includes(key)) || !identifier(input.id))throw Error('Invalid thread action.');
      const {id,action,value,confirmed}=input;
      if(!['archive','unarchive','interrupt','rename','pin','unpin','assign','unassign'].includes(action))throw Error('Unknown thread action.');
      if(action==='rename' && (typeof value!=='string' || !value.trim() || value.trim().length>200))throw Error('Use a title of 1–200 characters.');
      if(['assign','unassign'].includes(action) && !identifier(value))throw Error('Choose a Captain.');
      const current=mock?fixture:client();
      if(action==='archive' && confirmed!==true && (await current.thread(id)).status==='working')return {id,confirm:'working'};
      const result=await {
        archive:()=>current.archive(id), unarchive:()=>current.unarchive(id), interrupt:()=>current.interrupt(id),
        rename:()=>current.rename(id,value.trim()), pin:()=>current.pin(id,true), unpin:()=>current.pin(id,false),
        assign:()=>current.addCrew(value,id), unassign:()=>current.removeCrew(value,id)
      }[action]();
      return {id,item:result && result.id===id && result.status ? Shape.conversation(result) : null};
    },
    context:async (kind,id) => {
      const code=kind==='code'&&typeof id==='string'&&threadCode.test(id);
      if(!code&&(!['thread','captain'].includes(kind)||typeof id!=='string'||!threadId.test(id)))throw Error('Unsupported reference identity.');
      if(mock)throw Error('Reference is not in the demo workspace.');
      const current=api(key,fetcher,AbortSignal.any([signal(),transcriptSignal()]));
      let item;
      try {item=await (kind==='captain'?current.captain(id):current.thread(id));}
      catch(error) {
        if(code&&[400,422].includes(error.status))error.code='not-found';
        if(kind!=='thread'||error.code!=='not-found')throw error;
        return subagent(current,id).catch(cause=>{throw cause.code==='not-found'?error:cause;});
      }
      if(code?!threadId.test(item.id)||item.code&&item.code!==id:item.id!==id)throw Error('Reference destination changed.');
      return Shape.conversation({...item,isCaptain:kind==='captain'});
    },
    linkMatches:async () => {
      const current=client(), found=[];
      let cursor;
      for(let page=0;page<issuePages;page++) {
        const result=await current.issues(cursor);
        for(const issue of result.items)for(const actor of issue.assignees||[]) {
          if(actor.kind==='thread'&&threadId.test(actor.id)&&threadCode.test(actor.code))found.push({code:actor.code,id:actor.id});
        }
        if(!result.cursor||result.cursor===cursor)break;
        cursor=result.cursor;
      }
      return found;
    },
    repositories:async id => {
      if(!identifier(id))throw Error('Invalid conversation ID.');
      if(mock)return {items:fixture.repositories(id)};
      if(subagents.has(id))throw new ProviderError('unsupported','Open the parent thread to see its pull requests.');
      const current=client(), [item,projects]=await Promise.all([current.thread(id).catch(error=>{if(error.code!=='not-found')throw error;return current.captain(id);}),current.projects()]);
      return {items:(projects.items.find(project=>project.id===item.projectId)?.repos??[]).map(entry=>({host:'github.com',repo:entry.repoFullName}))};
    },
    linkPulls:async (id,pulls) => {
      if(!identifier(id))throw Error('Invalid conversation ID.');
      if(mock){
        const rows=new Map(fixture.crew(id).map(row=>[row.id,row]));
        return {items:pulls.flatMap(pull=>{const owner=fixture.pullOwner(pull);return owner?[Shape.pullLink({pullId:pull.id,threadId:owner,threadCode:rows.get(owner)?.code,threadTitle:rows.get(owner)?.title,related:rows.has(owner)})]:[];})};
      }
      const current=client(), captain=await current.captain(id).catch(error=>{if(error.code!=='not-found')throw error;return null;});
      const rows=captain?[captain,...(await current.crew(id)).items]:[await current.thread(id)];
      return {items:pulls.flatMap(pull=>{
        const link=pullThread(pull.body);if(!link)return [];
        const row=rows.find(row=>row.id===link||row.code&&row.code===link);
        return [Shape.pullLink({pullId:pull.id,threadId:row?.id??(threadId.test(link)?link:undefined),threadCode:row?.code??(threadCode.test(link)?link:undefined),threadTitle:row?.title??row?.name,related:Boolean(row)})];
      })};
    },
    attachment:(id,fileId,loadSignal) => api(key,fetcher,AbortSignal.any([signal(),loadSignal])).attachment(id,fileId),
    stream:(input,page='') => channel(page).start({...input,scope:Workspace.scope(key,mock),key,mock,demoFetch,...(subagents.has(input.id)?{path:'subagents/'+input.id+'/stream'}:{})}),
    ack:(token,sequence,page='') => channels.get(page)?.ack(token,sequence),
    stop:page => {
      for(const id of page===undefined?[...channels.keys()]:[page]) {channels.get(id)?.stop();channels.delete(id);}
    }
  };
}
const validateKey = candidate => api(candidate).projects();
module.exports = {capyProvider,validateKey};
