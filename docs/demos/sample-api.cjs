'use strict';
const now = Date.now(), ago = m => new Date(now - m * 60000).toISOString();
const model = 'anthropic/claude-opus-5-6';
let seq = 0;
const eid = () => '01J' + String(++seq).padStart(23, '0');
const msg = (source, minutes, text, extra = {}) => { const id = eid(); return {id, source, text, createdAt:ago(minutes), ...(source === 'assistant' ? {callId:'c' + seq, model} : {}), ...extra}; };
const tool = (name, minutes, text) => msg('tool', minutes, text, {tool:name});
const T = (id, projectId, code, title, minutes, extra = {}) => ({id, projectId, code, title, status:'idle', hasUnreads:false, archived:false, createdAt:ago(minutes + 60), lastActivityAt:ago(minutes), lastModelId:model, dock:'dock_1', ...extra});
const threads = [
  T('orb142', 'p1', 'ORB-142', 'Fix double webhook charges', 5),
  T('orb141', 'p1', 'ORB-141', 'Add rate limits', 9, {status:'waiting', needsYou:true, hasUnreads:true, ask:{key:'scope', text:'Per key or per organization?'}}),
  T('orb139', 'p1', 'ORB-139', 'Speed up the orders query', 18),
  T('orb138', 'p1', 'ORB-138', 'Fix flaky checkout test', 24, {status:'working', hasUnreads:true}),
  T('orb131', 'p1', 'ORB-131', 'Upgrade to Node 24', 190),
  T('orb136', 'p1', 'ORB-136', 'Retry failed refunds', 30, {status:'working', hasUnreads:true, captain:{jamId:'pay'}}),
  T('orb135', 'p1', 'ORB-135', 'Rotate webhook signing keys', 46, {captain:{jamId:'pay'}}),
  T('orb134', 'p1', 'ORB-134', 'Show card errors in checkout', 71, {captain:{jamId:'pay'}}),
  T('orb129', 'p1', 'ORB-129', 'Draft the changelog', 130, {captain:{jamId:'rel'}}),
  T('web86', 'p2', 'WEB-86', 'Reconnect the webhook stream', 14, {status:'working'}),
  T('web81', 'p2', 'WEB-81', 'Keyboard focus in the sidebar', 95)
];
const captains = [
  T('pay', 'p1', 'ORB-C1', 'Payments', 12, {name:'Payments', status:'working'}),
  T('rel', 'p1', 'ORB-C2', 'Release', 125, {name:'Release'})
];
const history = {
  orb142:[
    msg('user', 14, 'Some customers get charged twice when a webhook retries. Find out why and fix it.'),
    msg('assistant', 13, 'I’ll reproduce the retry first, then trace where the charge happens.'),
    tool('bash', 13, "rg -n 'charge\\(' src/webhooks"), tool('read', 12, 'src/webhooks/handler.ts'), tool('bash', 11, 'npm test -- webhooks'),
    msg('assistant', 9, 'Found it. We charge **before** we save the event ID, so a fast retry gets through.'),
    tool('edit', 8, 'src/webhooks/handler.ts'), tool('bash', 7, 'npm test -- webhooks'),
    msg('assistant', 5, '## Fixed\n\nThe handler now claims the event first. A repeat stops there.\n\n~~~ts\nconst claimed = await events.claim(event.id);\nif (!claimed) return ok();\n\nawait charge(event.order, { idempotencyKey: event.id });\n~~~\n\n| Case | Before | After |\n| --- | --- | --- |\n| Same event twice | 2 charges | 1 charge |\n| Crash mid-request | 2 charges | 1 charge |\n\nAll 48 webhook tests pass. Should I refund the affected orders?')],
  orb141:[
    msg('user', 20, 'Add rate limits to the public API.'), tool('read', 16, 'src/api/router.ts'), tool('edit', 12, 'src/api/limits.ts'),
    msg('assistant', 9, 'A token bucket is in place with a default of **100 requests per minute**.\n\nShould the limit be per key or per organization?\n\n- **Per key** is simpler.\n- **Per organization** stops people from minting extra keys.')],
  orb139:[
    msg('user', 34, 'The orders page takes 3 seconds to load. Can you look at the query?'), tool('bash', 30, 'psql -c "EXPLAIN ANALYZE SELECT * FROM orders"'), tool('edit', 24, 'migrations/0042_orders_index.sql'),
    msg('assistant', 18, '## 2.9s to 40ms\n\nThe query scanned the whole table. One index fixes it:\n\n~~~sql\nCREATE INDEX CONCURRENTLY orders_account_created\n  ON orders (account_id, created_at DESC);\n~~~')],
  orb138:[msg('user', 40, 'The checkout test fails about one run in ten. Make it stable.'), msg('assistant', 24, 'It races the card form. I’m waiting on the form’s ready event instead of a timer.')],
  orb131:[msg('user', 220, 'Move the API to Node 24.'), msg('assistant', 190, 'Done. CI and the Docker image both use Node 24 now.')],
  orb136:[msg('user', 44, 'Retry refunds that fail with a network error.'), msg('assistant', 30, 'Three tries with backoff, using the same idempotency key each time. I’m adding tests for a refund that succeeds on the last try.')],
  orb135:[msg('user', 60, 'Rotate the webhook signing keys without downtime.'), msg('assistant', 46, 'The handler accepts **both keys** for 24 hours, then drops the old one.')],
  orb134:[msg('user', 90, 'Tell people why their card was declined.'), msg('assistant', 71, 'Checkout now shows the reason from the card network, with a retry button.')],
  orb129:[msg('user', 150, 'Draft the changelog for 4.2.'), msg('assistant', 130, 'Drafted. Six entries, with the webhook fix first.')],
  web86:[msg('user', 30, 'The event stream drops on wifi changes.'), msg('assistant', 14, 'It now reconnects and picks up from the last event it saw.')],
  web81:[msg('user', 120, 'Keep focus in the sidebar after a refresh.'), msg('assistant', 95, 'Focus now stays on the same row.')],
  pay:[msg('user', 80, 'Own payments this week. Webhooks and refunds first.'), msg('assistant', 12, 'Three threads are on it:\n\n- **Retry failed refunds** is running.\n- **Rotate webhook signing keys** is done.\n- **Show card errors in checkout** is done.')],
  rel:[msg('user', 160, 'Get 4.2 ready for Thursday.'), msg('assistant', 125, 'The changelog is drafted. I’ll cut the release once the webhook fix merges.')]
};
for (const list of Object.values(history)) for (const item of list) item.text = item.text.replaceAll('~~~', '\x60\x60\x60');
const streams = new Map(), made = new Map(), enc = new TextEncoder(), wait = ms => new Promise(r => setTimeout(r, ms));
const push = (id, event, data, cursor) => { for (const c of streams.get(id) ?? []) try { c.enqueue(enc.encode((cursor ? 'id: ' + cursor + '\n' : '') + 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')); } catch {} };
const commit = (id, item) => { (history[id] ??= []).push(item); push(id, 'transcript', item, eid()); };
async function answer(id, body) {
  const row = threads.find(t => t.id === id) ?? captains.find(t => t.id === id), live = (s, t, x) => ({...msg(s, 0, t, x), createdAt:new Date().toISOString()});
  await wait(350);
  Object.assign(row, {status:'working', needsYou:false, lastActivityAt:new Date().toISOString()}); delete row.ask;
  push(id, 'status', {threadId:id, status:'working'}); push(id, 'run', {phase:'start'}); push(id, 'turn', {phase:'start'});
  commit(id, live('user', body.text, {clientKey:body.clientKey}));
  await wait(700);
  push(id, 'tool_call', {callId:'live-tool', name:'edit', text:'src/api/limits.ts'}); await wait(900);
  commit(id, live('tool', 'src/api/limits.ts', {tool:'edit', id:'live-tool'}));
  const text = 'Done. Limits are now **per organization**, at 100 requests per minute.\n\n- Extra keys share the same limit.\n- All 26 API tests pass.';
  for (const part of text.match(/[\s\S]{1,9}/g)) { push(id, 'assistant', {callId:'live-reply', text:part}); await wait(70); }
  commit(id, live('assistant', text, {callId:'live-reply'}));
  row.status = 'idle'; push(id, 'turn', {phase:'end', outcome:'settled'}); push(id, 'run', {phase:'end'}); push(id, 'status', {threadId:id, status:'idle'});
}
const upstream = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input); if (url.hostname !== 'api.capy.ai') return upstream(input, init);
  const route = url.pathname.slice('/api/v1/'.length), json = (v, status = 200) => Response.json(v, {status}), [kind, id, action] = route.split('/');
  if (route === 'projects') return json({items:[{id:'p1', name:'orbit-api'}, {id:'p2', name:'web-client'}]});
  if (route === 'folders') return json({items:[], cursor:null});
  if (route === 'models') return json({items:[{id:model, name:'Claude Opus 5.6', billing:'Claude subscription', route:'member_seat', reasoningModes:['medium','high'], fast:true}], default:{modelId:model}});
  if (route === 'usage/balance') return json({remainingDollars:62.4, grantedDollars:100, unlimited:false, resetsAt:'2027-01-01T00:00:00Z'});
  if (route === 'docks') return json({docks:[{id:'dock_1', name:'studio-mac', online:true}]});
  if (route === 'threads' && init.method === 'POST') {
    const body = JSON.parse(init.body); if (made.has(body.requestId)) return json(made.get(body.requestId));
    const item = T('new' + ++seq, body.projectId, 'ORB-143', body.message.split('\n')[0], 0, {status:'working', ...(body.captainId ? {captain:{jamId:body.captainId}} : {})});
    threads.push(item); made.set(body.requestId, item); history[item.id] = [{...msg('user', 0, body.message)}]; return json(item);
  }
  if (route === 'threads') return json({items:threads.filter(t => t.projectId === url.searchParams.get('projectId')), cursor:null});
  if (route === 'captains') return json({items:captains, cursor:null});
  if (action === 'messages') return json({items:history[id] ?? [], cursor:null, beforeCursor:null});
  if (action === 'message') { const body = JSON.parse(init.body); answer(id, body); return json({id:eid(), deduped:false}); }
  if (action === 'stream') { let me, beat; return new Response(new ReadableStream({start(c) {
    me = c; if (!streams.has(id)) streams.set(id, new Set()); streams.get(id).add(c);
    const row = [...threads, ...captains].find(t => t.id === id);
    push(id, 'status', {threadId:id, status:row?.status ?? 'idle'}); beat = setInterval(() => push(id, 'heartbeat', {}), 4000);
    init.signal?.addEventListener('abort', () => { clearInterval(beat); streams.get(id).delete(c); try { c.close(); } catch {} });
  }}), {headers:{'Content-Type':'text/event-stream'}}); }
  const row = [...threads, ...captains].find(t => t.id === id); if (!row) return json({}, 404);
  if (action === 'read') row.hasUnreads = false; if (action === 'unread') row.hasUnreads = true;
  return json(row);
};
