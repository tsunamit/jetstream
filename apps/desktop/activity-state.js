(function(root){
  const columns=['Needs you','Recently finished','Working'];
  const needs=item=>item.needsYou===true||Boolean(item.ask?.key);
  const lenses={needs:'Needs me',running:'Running',recent:'Recent',all:'All contexts'};
  const contexts=data=>[...new Map([...(data.threads||[]),...(data.captains||[]).map(i=>({...i,isCaptain:true}))].map(i=>[i.id,{...i,parentId:i.parentId||i.captain?.jamId}])).values()].filter(item=>!item.archived&&item.status!=='archived');
  function status(item){
    if(needs(item))return 'needs-me';
    if(item.status==='failed')return 'failed';
    if(item.queuedAt)return 'queued';
    return ['working','waiting','idle'].includes(item.status)?item.status:'unknown';
  }
  function crew(data,id){
    if(!id||!data.captains.some(item=>item.id===id))return [];
    return data.threads.filter(item=>item.parentId===id&&!item.isCaptain&&!item.archived&&item.status!=='archived');
  }
  const workingCrew=(data,id)=>crew(data,id).filter(item=>item.status==='working');
  const crewOrder=rows=>{const active=item=>item.status==='working'||needs(item);return [...rows.filter(active),...rows.filter(item=>!active(item))];};
  class State {
    constructor(){this.sent=new Map();this.finished=new Map();this.turns=new Map();this.delivered=new Set();}
    sentReply(id,at=Date.now()){
      this.sent.delete(id);this.sent.set(id,at);this.finished.delete(id);
      while(this.sent.size>200)this.sent.delete(this.sent.keys().next().value);
    }
    frame(id,frame,at=Date.now()){
      const d=frame.data;
      if(frame.event==='turn'&&d.phase==='start'){
        this.turns.set(id,{message:null});
        while(this.turns.size>200)this.turns.delete(this.turns.keys().next().value);
      }
      const turn=this.turns.get(id);
      if(frame.event==='transcript'&&turn&&d.source==='assistant'&&!d.partial)turn.message={id:d.id,text:typeof d.text==='string'?d.text.slice(0,1200):'',cursor:frame.id};
      if(frame.event==='turn'&&d.phase==='end'){
        this.turns.delete(id);
        if(d.outcome!=='settled'||!turn?.message)return false;
        const key=id+':'+turn.message.id;
        if(this.delivered.has(key))return false;
        this.delivered.add(key);
        while(this.delivered.size>400)this.delivered.delete(this.delivered.values().next().value);
        this.finished.delete(id);this.finished.set(id,{...turn.message,at});
        while(this.finished.size>200)this.finished.delete(this.finished.keys().next().value);
        return true;
      }
      if(frame.event==='reset'||frame.event==='done'||frame.event==='connection'||frame.event==='run'&&d.phase==='end')this.turns.delete(id);
      return false;
    }
    read(id,started){if(this.finished.get(id)?.at<=started)this.finished.delete(id);}
    locations(data,{lens='needs',now=Date.now(),stale=false}={}){
      return contexts(data).map(item=>{
        const completion=this.finished.get(item.id),sentAt=this.sent.get(item.id)||0;
        const source=needs(item)?'API attention':completion?'Observed turn':sentAt?'Local reply':'API context';
        return {...item,title:item.title||item.name||'Untitled thread',completion,sentAt,source,state:status(item),stale,
          location:[data.projects?.find(p=>p.id===item.projectId)?.name,item.code||item.id].filter(Boolean).join(' / ')};
      }).filter(item=>lens==='all'||lens==='needs'&&needs(item)||lens==='running'&&(item.status==='working'||item.queuedAt&&item.status!=='failed')||lens==='recent'&&(item.completion||item.sentAt&&now-item.sentAt<86400000))
        .sort((a,b)=>(b.completion?.at||b.sentAt||Date.parse(b.lastActivityAt||b.updatedAt||'')||0)-(a.completion?.at||a.sentAt||Date.parse(a.lastActivityAt||a.updatedAt||'')||0)||a.id.localeCompare(b.id));
    }
    boardRows(data,now=Date.now()){
      const first=this.groups(data,now).flat(),shown=new Set(first.map(item=>item.id)),recent=item=>Date.parse(item.lastActivityAt||item.updatedAt||'')||0;
      const rest=contexts(data).filter(item=>!shown.has(item.id)).map(item=>({...item,title:item.title||item.name||'Untitled thread',sentAt:this.sent.get(item.id)||0,completion:this.finished.get(item.id)}));
      return [...first,...rest.sort((a,b)=>recent(b)-recent(a)||a.id.localeCompare(b.id))];
    }
    groups(data,now=Date.now()){
      const items=[...new Map([...(data.threads||[]),...(data.captains||[]).map(i=>({...i,isCaptain:true}))].map(i=>[i.id,{...i,parentId:i.parentId||i.captain?.jamId}])).values()];
      const groups=columns.map(()=>[]);
      for(const item of items){
        if(item.archived||item.status==='archived')continue;
        const sentAt=this.sent.get(item.id)||0,completion=this.finished.get(item.id);
        const row={...item,title:item.title||item.name||'Untitled thread',sentAt,completion};
        if(needs(item))groups[0].push(row);
        else if(completion&&item.status!=='working'&&!item.queuedAt)groups[1].push(row);
        else if(item.status==='working'||item.queuedAt||sentAt&&now-sentAt<86400000&&item.status!=='failed')groups[2].push(row);
      }
      const recent=item=>Date.parse(item.lastActivityAt||item.updatedAt||'')||0;
      groups[0].sort((a,b)=>recent(b)-recent(a)||a.id.localeCompare(b.id));
      groups[1].sort((a,b)=>b.completion.at-a.completion.at||a.id.localeCompare(b.id));
      groups[2].sort((a,b)=>b.sentAt-a.sentAt||recent(b)-recent(a)||a.id.localeCompare(b.id));
      return groups;
    }
  }
  const api={State,columns,needs,lenses,status,contexts,crew,crewOrder,workingCrew};if(typeof module!=='undefined')module.exports=api;else root.ActivityState=api;
})(globalThis);
