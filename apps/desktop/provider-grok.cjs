const {ProviderError} = require('./provider.cjs');

const launch = {command:'grok', args:['--no-auto-update','agent','--no-leader','stdio']};
const install = 'Install Grok from https://x.ai/cli, then run `grok login` in a terminal.';
const signIn = 'Run `grok login` in a terminal, then try again.';
const keyVariables = ['XAI_API_KEY','GROK_CODE_XAI_API_KEY','GROK_DEPLOYMENT_KEY','GROK_EXTRA_AUTH_KEY','CAPY_API_KEY','OPENAI_API_KEY','ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN'];
const askFirst = {yoloMode:false, autoMode:false};

function environment(source = process.env) {
  const env = {...source};
  for (const name of keyVariables) delete env[name];
  env.GROK_DISABLE_API_KEY_AUTH = '1';
  return env;
}

function signInState(initialized) {
  return (initialized?.authMethods || []).some(method => method?.id === 'cached_token') ? {state:'signed-in'} : {state:'signed-out', message:'Grok is not signed in. ' + signIn};
}

function failure(error) {
  if (error instanceof ProviderError) return error;
  if (error?.code === 'ENOENT') return new ProviderError('unauthorized', 'Grok is not installed on this computer. ' + install);
  const status = error?.data?.http_status;
  if (error?.code === -32000 || status === 401) return new ProviderError('unauthorized', 'Grok needs you to sign in. ' + signIn);
  if (error?.code === -32003 || status === 429) return new ProviderError('rate-limited', 'Grok hit a usage limit. Wait, then send again.');
  if (status === 402) return new ProviderError('rate-limited', 'This Grok account has no usage left. Check your plan at grok.com.');
  if (status === 403) return new ProviderError('forbidden', 'This Grok account cannot use Grok Build. Check your plan at grok.com.');
  if (error?.data?.code === 'FS_NOT_FOUND') return new ProviderError('not-found', 'Grok could not find this chat on this computer.');
  return new ProviderError('provider', 'Grok could not finish that request. Try again.');
}

const clip = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
const time = value => Number.isFinite(value) ? new Date(value).toISOString() : new Date().toISOString();

function models(state) {
  const items = (state?.availableModels || []).map(model => ({
    id:model.modelId, name:model.name || model.modelId, billing:'subscription',
    reasoningModes:model._meta?.supportsReasoningEffort ? (model._meta.reasoningEfforts || []).map(effort => effort.value) : []
  }));
  return {items, default:{modelId:state?.currentModelId ?? null}};
}
const modelChange = (sessionId, model) => ({sessionId, modelId:model.modelId, ...(model.reasoningMode ? {_meta:{reasoningEffort:model.reasoningMode}} : {})});

function approval(params) {
  const call = params.toolCall || {}, input = call.rawInput || {};
  return {
    conversationId:params.sessionId, callId:call.toolCallId, title:clip(call.title, 300) || 'Use a tool',
    detail:clip(input.command || input.path || input.file_path || input.url, 4000),
    options:(params.options || []).filter(option => ['allow_once','allow_always','reject_once','reject_always'].includes(option.kind)).map(option => ({id:option.optionId, name:clip(option.name, 200), kind:option.kind}))
  };
}
function approvalReply(request, optionId) {
  return {outcome:request.options.some(option => option.id === optionId) ? {outcome:'selected', optionId} : {outcome:'cancelled'}};
}

class Transcript {
  constructor() { this.items = new Map(); this.tools = new Map(); this.reply = null; this.serial = 0; this.title = null; }
  commit(item) { this.items.set(item.id, item); return {event:'transcript', id:item.id, data:item}; }
  user(id, text, clientKey) { return [...this.flush(), this.commit({id, source:'user', text, createdAt:time(), ...(clientKey ? {clientKey} : {})})]; }
  flush() {
    const reply = this.reply;
    this.reply = null;
    return reply?.text ? [this.commit({id:reply.id, source:'assistant', text:reply.text, createdAt:reply.createdAt, callId:reply.callId})] : [];
  }
  settle(call) {
    this.tools.delete(call.id);
    const suffix = {failed:' (failed)', stopped:' (stopped)'}[call.status] || '';
    return this.commit({id:call.id, source:'tool', text:call.text + suffix, tool:call.name, createdAt:call.createdAt});
  }
  end(outcome) {
    const frames = this.flush();
    for (const call of [...this.tools.values()]) frames.push(this.settle({...call, status:'stopped'}));
    return [...frames, {event:'turn', data:{phase:'end', outcome:outcome === 'cancelled' ? 'aborted' : 'settled'}}, {event:'run', data:{phase:'end'}}];
  }
  accept(message) {
    const update = message?.params?.update, meta = message?.params?._meta || {};
    if (!update) return [];
    const id = meta.eventId || 'grok-' + ++this.serial, createdAt = time(meta.agentTimestampMs);
    if (update.sessionUpdate === 'user_message_chunk') {
      if (!meta.isReplay || update.content?.type !== 'text') return [];
      return [...this.flush(), this.commit({id, source:'user', text:update.content.text, createdAt})];
    }
    if (update.sessionUpdate === 'agent_message_chunk') {
      if (update.content?.type !== 'text') return [];
      this.reply ||= {callId:'reply-' + id, text:'', createdAt};
      this.reply.id = id; this.reply.text += update.content.text;
      return meta.isReplay ? [] : [{event:'assistant', data:{callId:this.reply.callId, text:update.content.text}}];
    }
    if (update.sessionUpdate === 'agent_thought_chunk') return this.flush();
    if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
      const frames = update.sessionUpdate === 'tool_call' ? this.flush() : [];
      const known = this.tools.get(update.toolCallId);
      if (!known && update.sessionUpdate === 'tool_call_update') return frames;
      const call = {createdAt, ...known, id:update.toolCallId, status:update.status || known?.status};
      call.text = clip(update.title, 300) || known?.text || 'Tool';
      call.name = clip(update._meta?.['x.ai/tool']?.label, 100) || known?.name || 'Tool';
      if (['completed','failed'].includes(call.status)) return [...frames, this.settle(call)];
      const changed = !known || known.text !== call.text;
      this.tools.set(call.id, call);
      return changed ? [...frames, {event:'tool_call', data:{callId:call.id, name:call.name, text:call.text}}] : frames;
    }
    if (update.sessionUpdate === 'session_info_update' && typeof update.title === 'string') this.title = clip(update.title, 200);
    if (update.sessionUpdate === 'turn_completed' && meta.isReplay) return this.end(update.stop_reason);
    return [];
  }
}

module.exports = {launch, environment, signInState, failure, models, modelChange, approval, approvalReply, askFirst, Transcript};
