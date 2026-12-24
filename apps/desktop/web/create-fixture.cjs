'use strict';
const captains = [{id:'cap1', projectId:'p1', name:'Release captain', title:'Release captain', status:'idle'}, {id:'cap2', projectId:'p1', name:'Reliability', title:'Reliability', status:'working'}, {id:'cap3', projectId:'p2', name:'Observatory captain', title:'Observatory captain', status:'idle'}];
const threads = [{id:'t1', projectId:'p1', title:'Packaged app checks', status:'working', captain:{jamId:'cap1'}}, {id:'t4', projectId:'p1', title:'Shorten the release checklist', status:'idle'}, {id:'t6', projectId:'p2', title:'Check the nightly signal', status:'idle', captain:{jamId:'cap3'}}];
const seen = new Map();
let refuse = 0, posts = 0;
const upstream = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.hostname !== 'api.capy.ai') return upstream(input, init);
  const path = url.pathname, json = (value, status = 200) => Response.json(value, {status});
  if (init.method === 'POST') {
    const body = JSON.parse(init.body);
    process.send?.({path, body}); posts++;
    if (body.message?.includes('refuse me') && refuse++ === 0) return json({_tag:'capy/CrewRefused', message:'private payload'}, 409);
    if (body.message?.includes('slowly')) await new Promise(resolve => setTimeout(resolve, 400));
    if (seen.has(body.requestId)) return json(seen.get(body.requestId));
    const captain = path.endsWith('/captains');
    const item = {id:'made' + posts, projectId:body.projectId, status:'working', title:captain ? null : body.message.split('\n')[0], ...(captain ? {name:body.name} : {}), ...(body.captainId ? {captain:{jamId:body.captainId}} : {})};
    seen.set(body.requestId, item); (captain ? captains : threads).push(item);
    return json(item);
  }
  if (path.endsWith('/projects')) return json({items:[{id:'p1', name:'Jetstream'}, {id:'p2', name:'Observatory'}]});
  if (path.endsWith('/models')) return json({items:[{id:'m1', name:'Sol', billing:'Fixture', reasoningModes:['low','high'], fast:true}, {id:'m2', name:'Luna', billing:'Fixture', reasoningModes:['high']}], default:{modelId:'m1'}});
  if (path.endsWith('/captains')) return json({items:captains, cursor:null});
  if (path.endsWith('/threads')) return json({items:threads.filter(t => t.projectId === url.searchParams.get('projectId')), cursor:null});
  if (path.endsWith('/messages')) return json({items:[], cursor:null, beforeCursor:null});
  if (path.endsWith('/stream')) return new Response('', {status:404});
  const item = [...threads, ...captains].find(t => path.endsWith('/' + t.id));
  return item ? json({...item, hasUnreads:false}) : json({}, 404);
};
