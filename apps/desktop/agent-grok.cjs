const {randomUUID} = require('node:crypto');
const os = require('node:os'), path = require('node:path');
const {rpc} = require('./agent-process.cjs');

const oldest = '1.0.116';
const flags = ['--no-auto-update','agent','--no-leader','stdio'];
const askFirst = {yoloMode:false, autoMode:false};
const hello = {protocolVersion:1, clientCapabilities:{fs:{readTextFile:false, writeTextFile:false}, terminal:false}, clientInfo:{name:'jetstream', version:'0.1.0'}};
const otherKeys = {GROK_CODE_XAI_API_KEY:undefined, GROK_DEPLOYMENT_KEY:undefined, GROK_EXTRA_AUTH_KEY:undefined};
const subscriptionOnly = {...otherKeys, GROK_DISABLE_API_KEY_AUTH:'1'};
const noLogin = {GROK_AUTH:undefined, GROK_AUTH_PATH:path.join(os.tmpdir(), 'jetstream-no-grok-login', 'auth.json')};
const kinds = {allow_once:'allow-once', allow_always:'allow-always', reject_once:'reject-once', reject_always:'reject-always'};
const declined = {
  ask_user_question:[{outcome:'cancelled'}, 'Grok asked a question Jetstream can\'t show yet, so it was declined.'],
  exit_plan_mode:[{outcome:'cancelled'}, 'Grok asked to approve a plan. Jetstream can\'t show plans yet, so it was declined and Grok is still in plan mode.'],
  'mcp/elicit':[{outcome:'decline'}, 'A Grok tool asked for details Jetstream can\'t show yet, so it was declined.']
};
const string = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
const older = (version, than) => string(version, 60).localeCompare(than, 'en', {numeric:true}) < 0;

function overlay(models) {
  let base = {};
  try { base = JSON.parse(process.env.GROK_CONFIG) ?? {}; } catch {}
  return {GROK_CONFIG:JSON.stringify({...base, models:{...base.models, ...models}})};
}
function failure(error) {
  const status = error.data?.http_status;
  if (error.code === 'ENOENT' || error.shown) return error;
  if (error.rpcCode === -32000 || status === 401) return Error('Grok needs you to sign in again. Run grok login in a terminal, then send the message again.');
  if (error.rpcCode === -32003 || status === 429) return Error('Grok reached a usage limit. Wait a while, then send the message again.');
  if (status === 402) return Error('This Grok account has no usage left. Check your plan at grok.com.');
  if (status === 403) return Error('This Grok account can\'t use Grok Build. Check your plan at grok.com.');
  if (error.data?.code === 'FS_NOT_FOUND') return Error('Grok no longer has this chat, or its folder moved. Start a new thread.');
  return Error(error.rpcCode ? 'Grok could not finish this request. Send the message again.' : 'Grok stopped unexpectedly. Send the message again.');
}
const shown = message => Object.assign(Error(message), {shown:true});

function detail(input) {
  const lines = (sign, value) => value ? value.split('\n').map(line => sign + line) : [];
  const {variant, ...rest} = input ?? {}, parts = [];
  const take = name => { const value = rest[name]; delete rest[name]; return value; };
  if (typeof rest.command === 'string') parts.push(take('command'));
  else if (typeof rest.file_path === 'string' && typeof rest.content === 'string') parts.push(take('file_path'), ...lines('+ ', take('content')));
  else if (typeof rest.file_path === 'string' && typeof rest.old_string === 'string' && typeof rest.new_string === 'string') parts.push(take('file_path'), ...lines('- ', take('old_string')), ...lines('+ ', take('new_string')));
  if (Object.keys(rest).length) parts.push(JSON.stringify(rest, null, 2));
  return parts.join('\n');
}

// Grok repeats the whole command in its title. The detail already shows it in full, so a long one gets a plain title.
const titleOf = ({title, rawInput}) => title?.length > 300 && title === 'Execute `' + rawInput?.command + '`' ? 'Run a command' : title || 'Use a tool';

function create({emit, command = 'grok', args = flags, stopAfter = 5000, idleAfter = 300000}) {
  const chats = new Map(), peers = new Set();
  let ownKey = [], checked = null, disposed = false;

  function start(options) {
    if (disposed) throw shown('Jetstream is closing.');
    const peer = rpc(command, args, {...options, onExit:() => peers.delete(peer)});
    peers.add(peer);
    return peer;
  }
  async function visit(env, use) {
    const peer = start({env});
    try { return await use(await peer.request('initialize', hello, {timeout:8000}), peer); }
    finally { peer.kill(); }
  }
  const lists = (init, method) => (init?.authMethods ?? []).some(item => item?.id === method);
  const modelIds = init => (init?._meta?.modelState?.availableModels ?? []).map(model => model.modelId);

  // With no login and no key variables, Grok offers API-key sign-in only when a model it has loaded carries its own key.
  // Turning models off shows which one. Jetstream never opens Grok's config or login files.
  async function findOwnKeys() {
    const probe = off => visit({...otherKeys, ...noLogin, GROK_DISABLE_API_KEY_AUTH:undefined, ...overlay({disabled_models:off, hidden_models:[], allowed_models:[]})}, init => ({key:lists(init, 'xai.api_key'), ids:modelIds(init)}));
    if (!(await probe(ownKey)).key) return ownKey;
    const {ids} = await probe([]), found = [];
    for (let index = 0; index < ids.length; index += 4) await Promise.all(ids.slice(index, index + 4).map(async id => {
      const alone = await probe(ids.filter(other => other !== id));
      if (alone.key || !alone.ids.includes(id)) found.push(id);
    }));
    if ((await probe(found)).key) throw shown('A model in your Grok settings uses its own API key, and Jetstream can\'t tell which one. Remove that key from Grok\'s config to use Grok here.');
    return ownKey = found;
  }
  const safe = () => ({...subscriptionOnly, ...(ownKey.length ? overlay({disabled_models:ownKey}) : {})});

  async function check() {
    await findOwnKeys();
    const result = await visit(safe(), async (init, peer) => {
      const version = string(init?._meta?.agentVersion, 60);
      if (!version || older(version, oldest)) return {state:'outdated', version, detail:'Jetstream needs Grok ' + oldest + ' or newer. Run grok update in a terminal.'};
      if (!lists(init, 'cached_token')) return {state:'signed-out', version};
      const list = await peer.request('_x.ai/models/list', {}, {timeout:8000}).catch(() => null);
      return {state:'ready', version, models:list?.result ?? init._meta?.modelState};
    });
    if (result.state === 'signed-out' && await visit({...otherKeys, GROK_DISABLE_API_KEY_AUTH:undefined, ...overlay({disabled_models:ownKey})}, init => lists(init, 'xai.api_key'))) result.state = 'api-key';
    return result;
  }
  function look() {
    const value = check().catch(error => { throw failure(error); });
    checked = {at:Date.now(), value};
    value.catch(() => { if (checked?.value === value) checked = null; });
    return value;
  }

  const note = (chat, text) => emit(chat.id, {type:'message', callId:'note-' + randomUUID(), source:'tool', text, tool:'Jetstream'});
  function flush(chat, turn) {
    const {reply} = turn;
    turn.reply = null;
    if (reply) emit(chat.id, {type:'message', callId:reply.callId, source:'assistant', text:reply.text, ...(chat.modelId ? {model:chat.modelId} : {})});
  }
  function settle(chat, turn, id, suffix = '') {
    const call = turn.tools.get(id);
    turn.tools.delete(id);
    emit(chat.id, {type:'message', callId:call.callId, source:'tool', text:call.text + suffix, tool:call.name});
  }
  function withdraw(chat, turn) {
    for (const [id, approval] of turn.approvals) { approval.reply({outcome:{outcome:'cancelled'}}); emit(chat.id, {type:'approval-withdrawn', approvalId:id}); }
    turn.approvals.clear();
  }
  function end(chat, turn, outcome, error) {
    if (turn.done) return;
    withdraw(chat, turn); flush(chat, turn);
    for (const id of [...turn.tools.keys()]) settle(chat, turn, id, ' (stopped)');
    turn.done = true; chat.turn = null;
    emit(chat.id, {type:'turn-end', outcome, ...(error ? {error} : {})});
    turn.stopped();
    if (chat.peer) { chat.idle = setTimeout(() => close(chat), idleAfter); chat.idle.unref(); }
  }
  function close(chat) {
    clearTimeout(chat.idle);
    const {peer} = chat;
    chat.peer = null; peer?.kill();
  }

  function onNotification(chat, method, params) {
    const {turn} = chat, update = params.update;
    if (!turn?.sent || turn.done) return;
    turn.accept();
    if (method === '_x.ai/session_notification' && update?.sessionUpdate === 'interaction_resolved') {
      for (const [id, approval] of turn.approvals) if (approval.toolCallId === update.tool_call_id) {
        turn.approvals.delete(id); approval.reply({outcome:{outcome:'cancelled'}});
        emit(chat.id, {type:'approval-withdrawn', approvalId:id});
      }
      return;
    }
    if (method !== 'session/update' || params.sessionId !== chat.sessionId || !update || params._meta?.isReplay) return;
    const kind = update.sessionUpdate;
    if (kind === 'agent_message_chunk' && update.content?.type === 'text') {
      turn.reply ??= {callId:'reply-' + randomUUID(), text:''};
      turn.reply.text += update.content.text;
      emit(chat.id, {type:'text', callId:turn.reply.callId, text:update.content.text});
    } else if (kind === 'agent_thought_chunk') flush(chat, turn);
    else if (kind === 'tool_call' || kind === 'tool_call_update') {
      const id = update.toolCallId, known = turn.tools.get(id);
      if (kind === 'tool_call') flush(chat, turn); else if (!known) return;
      const call = {callId:known?.callId ?? 'tool-' + randomUUID(), text:string(update.title, 300) || known?.text || 'Tool', name:string(update._meta?.['x.ai/tool']?.label, 100) || known?.name || 'Tool'};
      turn.tools.set(id, call);
      if (['completed','failed'].includes(update.status)) settle(chat, turn, id, update.status === 'failed' ? ' (failed)' : '');
      else if (known?.text !== call.text) emit(chat.id, {type:'tool', callId:call.callId, name:call.name, text:call.text});
    }
  }
  function onRequest(chat, method, params, rpcId) {
    const {turn} = chat, open = turn?.sent && !turn.done && !turn.stopping;
    if (method === 'session/request_permission') {
      const options = (params.options ?? []).filter(option => kinds[option?.kind] && typeof option.optionId === 'string').slice(0, 9).map(option => ({id:option.optionId, label:option.name || kinds[option.kind], kind:kinds[option.kind]}));
      if (!open || !options.length) {
        if (open) note(chat, 'Grok asked for approval without any choices Jetstream can show, so it was declined.');
        return {outcome:{outcome:'cancelled'}};
      }
      turn.accept();
      const id = String(rpcId), call = params.toolCall ?? {};
      return new Promise(reply => {
        turn.approvals.set(id, {reply, toolCallId:call.toolCallId});
        emit(chat.id, {type:'approval', approval:{id, title:titleOf(call), detail:detail(call.rawInput), options}});
      });
    }
    const [answer, message] = declined[method.replace(/^_?x\.ai\//, '')] ?? [];
    if (open) note(chat, message ?? 'Grok asked for something Jetstream doesn\'t support, so it was declined.');
    if (answer) return answer;
    throw Object.assign(Error('Method not found'), {rpcCode:-32601});
  }

  async function open(chat, thread, turn) {
    await findOwnKeys();
    if (turn.done) return;
    chat.peer = null;
    const peer = start({cwd:thread.cwd, env:safe(), onNotification:(method, params) => { if (chat.peer === peer) onNotification(chat, method, params); }, onRequest:(method, params, id) => onRequest(chat, method, params, id)});
    chat.peer = peer;
    if (!lists(await peer.request('initialize', hello), 'cached_token')) throw Object.assign(Error('Signed out'), {rpcCode:-32000});
    const login = await peer.request('authenticate', {methodId:'cached_token', _meta:{headless:true}});
    if (/api.?key/i.test(login?._meta?.auth_mode ?? '')) throw shown('Grok is signed in with a paid API key. Jetstream uses subscriptions only. Run grok login and sign in with your plan.');
    const where = {cwd:thread.cwd, mcpServers:[], _meta:askFirst};
    const session = thread.sessionId ? await peer.request('session/load', {sessionId:thread.sessionId, ...where}, {timeout:120000}) : await peer.request('session/new', where, {timeout:120000});
    chat.sessionId = thread.sessionId ?? session.sessionId;
    chat.modelId = session?.models?.currentModelId ?? null; chat.effort = undefined;
    if (!thread.sessionId) emit(chat.id, {type:'session', sessionId:chat.sessionId});
  }
  async function choose(chat, model) {
    if (model && (model.modelId !== chat.modelId || model.reasoningMode !== chat.effort)) {
      try { await chat.peer.request('session/set_model', {sessionId:chat.sessionId, modelId:model.modelId, ...(model.reasoningMode ? {_meta:{reasoningEffort:model.reasoningMode}} : {})}); }
      catch (error) { throw error.rpcCode === -32602 ? shown('Grok can\'t use that model in this chat. Choose another model.') : error; }
      chat.modelId = model.modelId; chat.effort = model.reasoningMode;
    }
    if (chat.modelId) emit(chat.id, {type:'model', modelId:chat.modelId});
  }

  return {
    async status() {
      const {state, version, detail:why} = await look();
      return {state, version, ...(why ? {detail:why} : {})};
    },
    async models() {
      const {models} = await (checked && Date.now() - checked.at < 60000 ? checked.value : look());
      const items = (models?.availableModels ?? []).filter(model => !ownKey.includes(model.modelId)).map(model => ({
        id:model.modelId, name:model.name || model.modelId,
        reasoningModes:model._meta?.supportsReasoningEffort ? (model._meta.reasoningEfforts ?? []).map(effort => effort.value) : []
      }));
      return {items, default:items.some(item => item.id === models?.currentModelId) ? models.currentModelId : null};
    },
    async prompt(thread, {text, model}) {
      const chat = chats.get(thread.id) ?? {id:thread.id, peer:null, sessionId:null, modelId:null, turn:null};
      chats.set(thread.id, chat); clearTimeout(chat.idle);
      const turn = chat.turn = {sent:false, stopping:false, done:false, reply:null, tools:new Map(), approvals:new Map(), accept:() => {}};
      turn.over = new Promise(resolve => { turn.stopped = resolve; });
      const refuse = error => { turn.done = true; chat.turn = null; turn.stopped(); close(chat); return failure(error); };
      try {
        if (!chat.peer || chat.peer.ended) await open(chat, thread, turn);
        if (turn.done) return;
        if (model && ownKey.includes(model.modelId)) throw shown('That model uses its own API key from your Grok settings. Jetstream uses subscriptions only, so choose another model.');
        await choose(chat, model);
      } catch (error) {
        if (turn.done) return;
        throw refuse(error.code === 'ENOENT' ? shown('Could not start Grok in ' + thread.cwd + '. Check that the folder still exists and Grok is installed.') : error);
      }
      if (turn.done) return;
      turn.sent = true;
      await new Promise((resolve, reject) => {
        let accepted = false;
        turn.accept = () => { accepted = true; resolve(); };
        chat.peer.request('session/prompt', {sessionId:chat.sessionId, prompt:[{type:'text', text}]}, {timeout:0}).then(result => {
          turn.accept();
          const reason = result?.stopReason;
          if (turn.stopping) end(chat, turn, 'interrupted');
          else if (['max_tokens','max_turn_requests'].includes(reason)) end(chat, turn, 'failed', 'Grok reached its length limit for one turn. Send a message to continue.');
          else if (reason === 'refusal') end(chat, turn, 'failed', 'Grok declined this request.');
          else end(chat, turn, 'settled');
        }, error => {
          if (turn.done) resolve();
          else if (turn.stopping) { end(chat, turn, 'interrupted'); resolve(); }
          else if (accepted) end(chat, turn, 'failed', failure(error).message);
          else reject(refuse(error));
        });
      });
    },
    async interrupt(thread) {
      const chat = chats.get(thread.id), turn = chat?.turn;
      if (!turn) return;
      turn.stopping = true;
      if (!turn.sent) { close(chat); end(chat, turn, 'interrupted'); return; }
      chat.peer?.notify('session/cancel', {sessionId:chat.sessionId});
      withdraw(chat, turn);
      let timer;
      await Promise.race([turn.over, new Promise(resolve => { timer = setTimeout(resolve, stopAfter); })]);
      clearTimeout(timer);
      if (!turn.done) { close(chat); end(chat, turn, 'interrupted'); }
    },
    async answer(thread, approvalId, optionId) {
      const turn = chats.get(thread.id)?.turn, approval = turn?.approvals.get(approvalId);
      if (!approval) throw Error('This request was already answered or withdrawn.');
      turn.approvals.delete(approvalId);
      approval.reply({outcome:{outcome:'selected', optionId}});
    },
    dispose() {
      disposed = true;
      for (const chat of chats.values()) clearTimeout(chat.idle);
      for (const peer of peers) peer.kill();
    }
  };
}

module.exports = {id:'grok', name:'Grok', command:'grok', login:'grok login', install:'https://docs.grok.com/build/overview', create};
