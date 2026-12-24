(function(root){
  function fuzzy(query,text){
    let offset=0;
    for(const c of query.toLowerCase().replace(/\s/g,'')){
      offset=text.toLowerCase().indexOf(c,offset);
      if(offset<0)return false;
      offset++;
    }
    return true;
  }
  function matchRank(query,title,text){
    const phrase=query.trim().toLowerCase(),words=phrase.split(/\s+/),label=title.toLowerCase();
    if(!phrase||label===phrase)return 0;
    const starts=label.split(/[^\p{L}\p{N}]+/u);
    if(words.every(word=>starts.some(start=>start.startsWith(word))))return 1;
    if(words.every(word=>label.includes(word)))return 2;
    if(words.every(word=>text.toLowerCase().includes(word)))return 3;
    return fuzzy(query,title)?4:5;
  }
  function search(items,query,titleOf,textOf){
    return items.map(item=>({item,text:textOf(item)})).filter(({text})=>fuzzy(query,text)).map(({item,text})=>({item,rank:matchRank(query,titleOf(item),text)})).sort((a,b)=>a.rank-b.rank).map(({item})=>item);
  }
  const needs=item=>item.needsYou===true || Boolean(item.ask?.key);
  function contexts(data){
    return [...new Map([...data.threads,...data.captains.map(i=>({...i,isCaptain:true}))].map(i=>[i.id,{...i,parentId:i.parentId||i.captain?.jamId}])).values()];
  }
  function rows(data,query,visits,unread=item=>item.hasUnreads){
    const all=contexts(data),projects=new Map(data.projects.map(p=>[p.id,p]));
    const time=item=>{const t=Date.parse(item.lastActivityAt||item.updatedAt||'');return Number.isFinite(t)?t:0;};
    const ordered=all.filter(item=>!item.archived&&item.status!=='archived'&&(query.trim()||!item.parentId||item.isCaptain)).sort((a,b)=>Number(needs(b))-Number(needs(a))||Number(unread(b)===true)-Number(unread(a)===true)||(visits.get(b.id)||0)-(visits.get(a.id)||0)||time(b)-time(a)||a.id.localeCompare(b.id));
    return search(ordered,query,item=>item.title||item.name||'',item=>[item.title,item.name,item.code,projects.get(item.projectId)?.name,projects.get(item.projectId)?.code].filter(Boolean).join(' ')).map(item=>({...item,threadId:item.id,title:item.title||item.name||'Untitled thread',reason:needs(item)?'Needs input':unread(item)===true?'Unread':'Recent',detail:item.ask?.text||data.activity.find(a=>a.threadId===item.id)?.detail||'Latest message not loaded.'}));
  }
  const api={contexts,rows,needs,search};if(typeof module!=='undefined')module.exports=api;else root.CentralSearch=api;
})(globalThis);
