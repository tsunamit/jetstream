const {rpc} = require('./agent-process.cjs');

const oldest = '0.160.0', stopAfter = 5000;
const cut = (value, limit) => typeof value !== 'string' ? '' : value.length > limit ? value.slice(0, limit - 1) + '…' : value;
const older = version => {
  const a = version.split('.').map(Number), b = oldest.split('.').map(Number), index = a.findIndex((part, position) => part !== b[position]);
  return index >= 0 && a[index] < b[index];
};
const callId = (turnId, itemId) => (turnId + '_' + itemId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 160);
const stopped = 'Codex stopped before it finished. Send a message to continue.';

function failure(error) {
  const info = error?.codexErrorInfo, kind = typeof info === 'string' ? info : Object.keys(info ?? {})[0];
  if (kind === 'unauthorized' || info?.[kind]?.httpStatusCode === 401) return 'Codex could not use your sign-in. Run codex login in a terminal on the computer running Jetstream, then send again.';
  if (kind === 'usageLimitExceeded') return 'Codex usage limit reached. Wait for it to reset or choose another model.';
  if (kind === 'contextWindowExceeded') return 'This thread is too long for the model. Start a new thread.';
  if (kind === 'serverOverloaded' || kind === 'rateLimitExceeded') return 'Codex is busy. Try again in a moment.';
  let text = error?.message || 'Codex stopped with an error.';
  try { text = JSON.parse(text).error?.message || text; } catch {}
  return cut(text.replace(/,? ?(url|cf-ray|request id): [^,]*/g, ''), 300);
}
function refusal(error) {
  if (/already has an active writer/.test(error.message)) return Error('This thread is open in another Codex window. Close it there, then send again.');
  if (/no rollout found|thread not found/.test(error.message)) return Error('Codex no longer has this thread. Start a new one.');
  return error;
}

function summary(item) {
  const state = {failed:'Failed: ', declined:'Declined: '}[item.status] ?? '';
  switch (item.type) {
    case 'commandExecution': return ['Shell', state + cut(item.command, 1000)];
    case 'fileChange': return ['Edit', state + item.changes.slice(0, 20).map(change => change.path).join(', ') + (item.changes.length > 20 ? ' and ' + (item.changes.length - 20) + ' more' : '')];
    case 'mcpToolCall': return [item.tool, state + item.server + ' · ' + item.tool];
    case 'dynamicToolCall': return [item.tool, state + item.tool];
    case 'webSearch': return ['Web search', cut(item.query, 300) || 'Searched the web'];
    case 'collabAgentToolCall': return ['Subagent', state + item.tool];
    case 'imageView': return ['Image', 'Viewed ' + item.path];
    case 'imageGeneration': return ['Image', 'Generated an image'];
    case 'contextCompaction': return ['Compact', 'Shortened the conversation to free up room'];
    default: return null;
  }
}

const once = (label, result) => ({label, kind:'allow-once', result}), always = (label, result) => ({label, kind:'allow-always', result});
const reject = (label, result) => ({label, kind:'reject-once', result});
function decisions(list) {
  return list.map(decision => {
    const result = {decision}, rule = decision?.acceptWithExecpolicyAmendment?.execpolicy_amendment, network = decision?.applyNetworkPolicyAmendment?.network_policy_amendment;
    if (decision === 'accept') return once('Allow once', result);
    if (decision === 'acceptForSession') return always('Allow for this session', result);
    if (decision === 'decline') return reject('Decline', result);
    if (decision === 'cancel') return reject('Decline and stop', result);
    if (Array.isArray(rule)) return always('Always allow this command prefix', result);
    if (network?.action === 'allow') return always('Always allow ' + network.host, result);
    if (network?.action === 'deny') return {label:'Always block ' + network.host, kind:'reject-always', result};
    return null;
  }).filter(Boolean);
}
function approval(method, params, item) {
  const lines = (...parts) => parts.filter(Boolean).join('\n\n');
  if (method === 'item/commandExecution/requestApproval') {
    const network = params.networkApprovalContext, list = params.availableDecisions ?? ['accept','decline','cancel'];
    const rule = list.find(decision => decision?.acceptWithExecpolicyAmendment)?.acceptWithExecpolicyAmendment.execpolicy_amendment;
    if (!params.command && !network) return null;
    return {title:network ? 'Connect to ' + network.host : 'Run a command', options:decisions(list),
      detail:lines(params.command, params.cwd && 'In ' + params.cwd, params.reason && 'Reason: ' + params.reason, params.additionalPermissions && 'Extra access: ' + JSON.stringify(params.additionalPermissions), rule && 'Command prefix: ' + JSON.stringify(rule))};
  }
  if (method === 'item/fileChange/requestApproval') {
    if (!item?.changes?.length) return null;
    return {title:'Change ' + (item.changes.length === 1 ? 'a file' : item.changes.length + ' files'), options:decisions(['accept','acceptForSession','decline','cancel']),
      detail:lines(params.reason && 'Reason: ' + params.reason, params.grantRoot && 'Also allow changes under ' + params.grantRoot, ...item.changes.map(change => change.kind.type + ' ' + change.path + (change.kind.move_path ? ' → ' + change.kind.move_path : '') + '\n' + change.diff))};
  }
  if (method === 'item/permissions/requestApproval') {
    const permissions = Object.fromEntries(Object.entries(params.permissions ?? {}).filter(([, value]) => value));
    return {title:'Give extra access', detail:lines(params.reason && 'Reason: ' + params.reason, JSON.stringify(permissions, null, 2)),
      options:[once('Allow for this turn', {permissions, scope:'turn'}), always('Allow for this session', {permissions, scope:'session'}), reject('Decline', {permissions:{}, scope:'turn'})]};
  }
  if (method === 'mcpServer/elicitation/request' && params.mode === 'form' && !Object.keys(params.requestedSchema?.properties ?? {}).length) {
    const input = params._meta?.tool_params;
    return {title:'Use a tool from ' + params.serverName, detail:lines(params.message, input && JSON.stringify(input, null, 2)),
      options:[once('Allow once', {action:'accept', content:{}, _meta:null}), reject('Decline', {action:'decline', content:null, _meta:null})]};
  }
  return null;
}
const declines = {
  'item/commandExecution/requestApproval':{decision:'decline'}, 'item/fileChange/requestApproval':{decision:'decline'}, 'item/permissions/requestApproval':{permissions:{}, scope:'turn'},
  'mcpServer/elicitation/request':{action:'decline', content:null, _meta:null}, 'item/tool/requestUserInput':{answers:{}}
};

function create({emit, command = 'codex', args = ['app-server'], stopTimeout = stopAfter}) {
  const runs = new Map();
  let server = null;

  const runOf = (peer, native) => {
    for (let id = native, depth = 0; id && depth < 20; id = peer.parents.get(id), depth++) {
      const run = [...runs.values()].find(entry => entry.peer === peer && entry.native === id);
      if (run) return run;
    }
  };
  function end(run, outcome, error) {
    if (run.done) return;
    run.done = true; clearTimeout(run.timer); runs.delete(run.id);
    emit(run.id, {type:'turn-end', outcome, ...(error ? {error} : {})});
  }
  function close(peer) {
    if (server === peer) server = null;
    peer.closed = true;
    for (const run of [...runs.values()]) if (run.peer === peer && run.accepted) end(run, run.stopping ? 'interrupted' : 'failed', run.stopping ? undefined : stopped);
    peer.process.kill();
  }

  function onNotification(peer, method, params) {
    if (peer.closed) return;
    if (method === 'thread/started') { if (params.thread.parentThreadId) peer.parents.set(params.thread.id, params.thread.parentThreadId); return; }
    const run = runOf(peer, params.threadId);
    if (!run) return;
    if (method === 'serverRequest/resolved') {
      if (run.approvals.delete(String(params.requestId))) emit(run.id, {type:'approval-withdrawn', approvalId:String(params.requestId)});
      return;
    }
    if (method === 'item/started' && params.item.type === 'fileChange') run.changes.set(params.item.id, params.item);
    if (method === 'item/completed') run.changes.delete(params.item.id);
    if (run.native !== params.threadId) return;
    if (method === 'turn/started') { run.turnId = params.turn.id; run.accepted = true; if (run.stopping) interruptTurn(run); }
    else if (method === 'item/agentMessage/delta') emit(run.id, {type:'text', callId:callId(params.turnId, params.itemId), text:params.delta});
    else if (method === 'item/started') {
      const text = summary(params.item);
      if (text) emit(run.id, {type:'tool', callId:callId(params.turnId, params.item.id), name:text[0], text:text[1]});
    } else if (method === 'item/completed') {
      const {item} = params, text = summary(item), call = callId(params.turnId, item.id);
      if (item.type === 'agentMessage') emit(run.id, {type:'message', callId:call, source:'assistant', text:item.text, ...(run.model ? {model:run.model} : {})});
      else if (text) emit(run.id, {type:'message', callId:call, source:'tool', tool:text[0], text:text[1]});
    } else if (method === 'model/rerouted') { run.model = params.toModel; emit(run.id, {type:'model', modelId:params.toModel}); }
    else if (method === 'turn/completed' && (!run.turnId || run.turnId === params.turn.id)) {
      const {turn} = params, error = turn.status === 'failed' ? failure(turn.error) : undefined;
      end(run, {completed:'settled', interrupted:'interrupted'}[turn.status] ?? 'failed', error);
      if (/codex login/.test(error ?? '') && !runs.size) close(peer);
    }
  }
  function onRequest(peer, method, params, id) {
    if (!Object.hasOwn(declines, method)) throw Object.assign(Error('Jetstream does not support ' + method + '.'), {rpcCode:-32601});
    const run = runOf(peer, params.threadId), request = run && approval(method, params, run.changes.get(params.itemId));
    if (!request?.options.length || request.options.length > 9 || request.detail.length > 20000) {
      if (run) emit(run.id, {type:'message', callId:callId(run.turnId ?? 'turn', 'declined-' + id), source:'tool', tool:'Declined', text:request ? 'Codex asked for approval of something too long to show in full, so it was declined.' : 'Codex asked a question Jetstream can\'t show yet, so it was declined.'});
      return declines[method];
    }
    return new Promise(resolve => {
      const approvalId = String(id), options = request.options.map(({label, kind}, index) => ({id:String(index), label, kind}));
      run.approvals.set(approvalId, option => resolve(request.options[Number(option)].result));
      emit(run.id, {type:'approval', approval:{id:approvalId, title:request.title, detail:request.detail, options}});
    });
  }

  function open() {
    if (server) return server.ready;
    const peer = {loaded:new Set(), parents:new Map(), closed:false};
    server = peer;
    peer.process = rpc(command, args, {jsonrpc:false,
      onNotification:(method, params) => onNotification(peer, method, params), onRequest:(method, params, id) => onRequest(peer, method, params, id), onExit:() => close(peer)});
    peer.request = (method, params, options) => peer.process.request(method, params, options);
    peer.ready = peer.request('initialize', {clientInfo:{name:'jetstream', title:'Jetstream', version:'0.1.0'}, capabilities:{experimentalApi:true}}).then(result => {
      peer.version = /^[^/]*\/(\d+\.\d+\.\d+)/.exec(result.userAgent ?? '')?.[1] ?? '';
      peer.process.notify('initialized');
      return peer;
    });
    peer.ready.catch(() => close(peer));
    return peer.ready;
  }
  async function account(peer) {
    if (!peer.version || older(peer.version)) return {state:'outdated', detail:'Jetstream needs Codex ' + oldest + ' or newer.', version:peer.version};
    const {account:value, requiresOpenaiAuth} = await peer.request('account/read', {refreshToken:false}, {timeout:8000}), {version} = peer;
    if (value?.type === 'chatgpt') return {state:'ready', account:'ChatGPT' + (value.planType && value.planType !== 'unknown' ? ' ' + value.planType : ''), version};
    if (value) return {state:'api-key', version};
    return requiresOpenaiAuth ? {state:'signed-out', version} : {state:'error', detail:'Codex is set to use another model provider, so Jetstream cannot confirm a ChatGPT sign-in. Check model_provider in the Codex config.', version};
  }
  async function status() {
    const peer = await open(), value = await account(peer);
    if (value.state !== 'ready' && !runs.size) close(peer);
    return value;
  }
  async function session(peer, run, thread, model) {
    const settings = {cwd:thread.cwd, modelProvider:'openai', approvalPolicy:'on-request', approvalsReviewer:'user', sandbox:'workspace-write', ...(model ? {model:model.modelId} : {})};
    if (thread.sessionId && peer.loaded.has(thread.sessionId)) { run.native = thread.sessionId; return; }
    const result = thread.sessionId ? await peer.request('thread/resume', {threadId:thread.sessionId, excludeTurns:true, ...settings}) : await peer.request('thread/start', settings);
    run.native = result.thread.id; run.model = result.model;
    peer.loaded.add(run.native);
    if (!thread.sessionId) emit(run.id, {type:'session', sessionId:run.native});
  }
  async function prompt(thread, {text, model}) {
    const run = {id:thread.id, native:null, turnId:null, accepted:false, stopping:false, done:false, model:null, approvals:new Map(), changes:new Map()};
    runs.set(run.id, run);
    try {
      const peer = run.peer = await open(), value = await account(peer);
      if (value.state !== 'ready') { if (runs.size === 1) close(peer); throw Error(value.detail || 'Codex is not signed in with a ChatGPT plan. Run codex login in a terminal on the computer running Jetstream.'); }
      await session(peer, run, thread, model);
      if (run.stopping) { end(run, 'interrupted'); return; }
      if (model) run.model = model.modelId;
      if (run.model) emit(run.id, {type:'model', modelId:run.model});
      await peer.request('turn/start', {threadId:run.native, input:[{type:'text', text, text_elements:[]}], ...(model ? {model:model.modelId, ...(model.reasoningMode ? {effort:model.reasoningMode} : {})} : {})});
      run.accepted = true;
    } catch (error) {
      if (run.done) return;
      run.done = true; clearTimeout(run.timer); runs.delete(run.id);
      throw refusal(error);
    }
  }
  function interruptTurn(run) {
    run.peer.request('turn/interrupt', {threadId:run.native, turnId:run.turnId}).catch(() => {});
  }
  async function interrupt(thread) {
    const run = runs.get(thread.id);
    if (!run || run.stopping) return;
    run.stopping = true;
    run.timer = setTimeout(() => { run.accepted = true; if (run.peer) close(run.peer); end(run, 'interrupted'); }, stopTimeout);
    if (run.turnId) interruptTurn(run);
  }
  return {
    status, prompt, interrupt,
    async models() {
      const peer = await open(), {data} = await peer.request('model/list', {limit:100}), shown = data.filter(model => !model.hidden);
      return {items:shown.map(model => ({id:model.model, name:model.displayName, reasoningModes:model.supportedReasoningEfforts.map(effort => effort.reasoningEffort)})), default:shown.find(model => model.isDefault)?.model ?? null};
    },
    async answer(thread, approvalId, optionId) {
      const approvals = runs.get(thread.id)?.approvals, respond = approvals?.get(approvalId);
      if (!respond) throw Error('Codex already settled this request.');
      respond(optionId); approvals.delete(approvalId);
    },
    dispose() { if (server) close(server); }
  };
}
module.exports = {id:'codex', name:'Codex', command:'codex', login:'codex login', install:'https://learn.chatgpt.com/docs/codex/cli', create};
