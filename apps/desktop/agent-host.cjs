const {randomUUID} = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os'), path = require('node:path');
const {ProviderError} = require('./provider.cjs');

const pageSize = 200, replaySize = 100, maxText = 200000, maxQueued = 1048576, maxTitle = 300, maxDetail = 20000, maxLabel = 100, statusFor = 15000, modelsFor = 60000;
const states = ['ready','missing','outdated','signed-out','api-key','error'];
const kinds = ['allow-once','allow-always','reject-once','reject-always'];
const supported = {supported:true};
const no = reason => ({supported:false, reason});
const text = (value, limit = maxText) => typeof value === 'string' ? value.slice(0, limit) : '';
const callId = value => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(value)) throw Error('Invalid call ID from the agent.');
  return value;
};
const cursor = value => /^e[0-9]{1,9}$/.test(value ?? '') ? Number(value.slice(1)) : null;
const titleFrom = message => { const line = message.trim().split('\n')[0]; return line.length > 80 ? line.slice(0, 79) + '…' : line; };

class AgentHost {
  constructor({directory, agents = require('./agents.cjs')}) {
    this.directory = directory;
    this.agents = new Map();
    this.threads = new Map(); this.messages = new Map(); this.live = new Map(); this.requests = new Map();
    this.pages = new Map(); this.publish = () => {}; this.writes = Promise.resolve(); this.loading = null;
    for (const agent of agents) if (!agent.planned) this.agents.set(agent.id, {agent, connection:null, status:null, models:null});
  }
  describe() {
    return [...this.agents.values()].map(({agent}) => ({id:agent.id, name:agent.name, capabilities:{
      send:supported, stream:supported, read:supported, manage:supported, models:supported, unsend:supported,
      edit:no(agent.name + ' messages cannot be edited from Jetstream.'), attachments:no('Attachments are not available for ' + agent.name + ' yet.'),
      modelSelection:{supported:true, semantics:'next-message'}, modelState:{supported:true, semantics:'last-reported'}, runtime:supported, capacity:no('See the limits next to the model.'), delivery:'queue'
    }}));
  }
  agentOf(id) { return typeof id === 'string' ? this.agents.get(id.split('_')[0]) : undefined; }
  owns(id) { return typeof id === 'string' && id.includes('_') && Boolean(this.agentOf(id)); }
  entry(id) {
    const entry = this.agents.get(id);
    if (!entry) throw new ProviderError('not-found', 'This agent is not available.');
    return entry;
  }
  connection(entry) {
    entry.connection ??= entry.agent.create({emit:(id, event) => this.receive(id, event)});
    return entry.connection;
  }

  async load() {
    this.loading ??= (async () => {
      let saved;
      try { saved = JSON.parse(await fs.readFile(path.join(this.directory, 'threads.json'), 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT') throw Error('Could not read saved agent threads: ' + error.message); saved = []; }
      for (const thread of saved) {
        if (['working','waiting'].includes(thread.status)) { thread.status = 'failed'; thread.error = 'Jetstream closed before this turn finished. Send a message to continue.'; }
        this.threads.set(thread.id, thread);
      }
    })().catch(error => { this.loading = null; throw error; });
    return this.loading;
  }
  save() {
    const value = JSON.stringify([...this.threads.values()]);
    this.writes = this.writes.catch(() => {}).then(async () => {
      await fs.mkdir(this.directory, {recursive:true, mode:0o700});
      const file = path.join(this.directory, 'threads.json');
      await fs.writeFile(file + '.tmp', value, {mode:0o600});
      await fs.rename(file + '.tmp', file);
    });
    return this.writes;
  }
  async thread(id) {
    await this.load();
    const thread = this.threads.get(id);
    if (!thread || !this.agents.has(thread.agent)) throw new ProviderError('not-found', 'This thread is not saved on this computer.');
    return thread;
  }
  async history(id) {
    if (!this.messages.has(id)) this.messages.set(id, (async () => {
      let saved = '';
      try { saved = await fs.readFile(path.join(this.directory, id + '.jsonl'), 'utf8'); } catch (error) { if (error.code !== 'ENOENT') { this.messages.delete(id); throw error; } }
      const items = [];
      for (const line of saved.split('\n')) if (line) try { items.push(JSON.parse(line)); } catch {}
      return items;
    })());
    return this.messages.get(id);
  }
  commit(thread, message) {
    const live = this.running(thread.id);
    live.commits = live.commits.then(async () => {
      const items = await this.history(thread.id);
      if (items.some(item => item.id === message.id)) return;
      const item = {...message, createdAt:message.createdAt ?? new Date().toISOString()};
      items.push(item);
      thread.lastActivityAt = item.createdAt; thread.count = items.length;
      if (item.source !== 'user') thread.replies = items.length;
      this.frame(thread.id, {event:'transcript', id:'e' + items.length, data:item});
      await fs.mkdir(this.directory, {recursive:true, mode:0o700});
      await fs.appendFile(path.join(this.directory, thread.id + '.jsonl'), JSON.stringify(item) + '\n', {mode:0o600});
    }).catch(error => { thread.error = 'Could not save this chat: ' + error.message; this.state(thread); });
    return live.commits;
  }
  running(id) {
    if (!this.live.has(id)) this.live.set(id, {active:false, parts:new Map(), approvals:new Map(), queue:[], commits:Promise.resolve()});
    return this.live.get(id);
  }
  conversation(thread) {
    const [approval] = this.running(thread.id).approvals.values();
    return {id:thread.id, projectId:thread.agent, title:thread.title, status:thread.archived && thread.status !== 'working' ? 'archived' : thread.status, archived:thread.archived === true,
      hasUnreads:thread.unread === true || (thread.replies ?? 0) > (thread.read ?? 0), createdAt:thread.createdAt, updatedAt:thread.lastActivityAt, lastActivityAt:thread.lastActivityAt,
      lastModelId:thread.lastModelId ?? null, ...(approval ? {needsYou:true, ask:{key:approval.id, text:approval.title}} : {})};
  }
  stateOf(thread) {
    const live = this.running(thread.id);
    return {event:'agent', data:{approvals:[...live.approvals.values()], error:thread.error ?? live.notice ?? null}};
  }
  state(thread) {
    this.frame(thread.id, {event:'status', data:{threadId:thread.id, status:thread.status, archived:thread.archived === true}});
    this.frame(thread.id, this.stateOf(thread));
  }

  async status(id, fresh = false) {
    const entry = this.entry(id), {agent} = entry;
    if (!fresh && entry.status && Date.now() - entry.status.at < statusFor) return entry.status.value;
    const value = Promise.resolve().then(() => this.connection(entry).status()).then(result => {
      if (!states.includes(result?.state)) throw Error(agent.name + ' returned an unknown sign-in state.');
      return {state:result.state, detail:text(result.detail, 300), account:text(result.account, 200), version:text(result.version, 60)};
    }).catch(error => ({state:error.code === 'ENOENT' ? 'missing' : 'error', detail:error.code === 'ENOENT' ? '' : text(error.message, 300), account:'', version:''}));
    entry.status = {at:Date.now(), value};
    return value;
  }
  async ready(id) {
    const {agent} = this.entry(id);
    let {state, detail} = await this.status(id);
    if (state !== 'ready') ({state, detail} = await this.status(id, true));
    if (state === 'ready') return;
    throw new ProviderError('unauthorized', {
      missing:'Install ' + agent.name + ' first: ' + agent.install, outdated:'Update ' + agent.name + ' first. ' + detail,
      'signed-out':'Sign in to ' + agent.name + ' first. Run ' + agent.login + ' in a terminal on the computer running Jetstream.',
      'api-key':agent.name + ' is signed in with a paid API key. Jetstream uses subscriptions only. Run ' + agent.login + ' and sign in with your plan.'
    }[state] ?? agent.name + ' is not ready. ' + detail);
  }
  async list() {
    await this.load();
    const folders = [...new Set([...this.threads.values()].sort((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt)).map(thread => thread.cwd))].slice(0, 20);
    return {home:os.homedir(), folders, items:await Promise.all([...this.agents.values()].map(async ({agent}) => {
      const status = await this.status(agent.id);
      const models = status.state === 'ready' ? await this.models(agent.id).catch(() => null) : null;
      return {id:agent.id, name:agent.name, login:agent.login, install:agent.install, ...status, models:models?.items ?? [], default:models?.default ?? {modelId:null}};
    }))};
  }
  async models(id) {
    const entry = this.entry(this.agents.has(id) ? id : (await this.thread(id)).agent);
    if (entry.models && Date.now() - entry.models.at < modelsFor) return entry.models.value;
    const value = this.connection(entry).models().then(result => ({
      items:result.items.map(item => ({id:text(item.id, 200), name:text(item.name, 200) || item.id, billing:entry.agent.name + ' subscription', route:'member_seat', service:['codex','claude'].includes(entry.agent.id) ? entry.agent.id : null, reasoningModes:item.reasoningModes ?? [], fast:false, pro:false, ultrafast:false})),
      default:{modelId:result.default ?? null}
    }));
    entry.models = {at:Date.now(), value};
    value.catch(() => { entry.models = null; });
    return value;
  }

  projects() { return [...this.agents.values()].map(({agent}) => ({id:agent.id, name:agent.name})); }
  async conversations(agent) {
    await this.load();
    return [...this.threads.values()].filter(thread => this.agents.has(thread.agent) && (!agent || thread.agent === agent)).map(thread => this.conversation(thread));
  }
  pinned() { return [...this.threads.values()].filter(thread => thread.pinned).map(thread => thread.id); }
  async page(id, query = {}) {
    await this.thread(id);
    const items = await this.history(id), before = cursor(query?.before), after = cursor(query?.after);
    const end = before !== null ? before : query?.latest ? items.length : Math.min(items.length, (after ?? 0) + pageSize);
    const start = before !== null || query?.latest ? Math.max(0, end - pageSize) : after ?? 0;
    return {items:items.slice(start, end), cursor:end < items.length && before === null ? 'e' + end : null, beforeCursor:start > 0 ? 'e' + start : null};
  }

  async folder(value) {
    if (typeof value !== 'string' || !value.trim()) throw Error('Folder is required. Choose where the agent should work.');
    const folder = path.resolve(os.homedir(), value.trim().replace(/^~(?=$|\/)/, os.homedir()));
    const info = await fs.stat(folder).catch(() => null);
    if (!info?.isDirectory()) throw Error('Folder not found on the computer running Jetstream: ' + folder);
    return folder;
  }
  async create(input) {
    if (Object.keys(input).some(key => !['requestId','projectId','message','model','cwd'].includes(key))) throw Error('Unsupported creation option.');
    const {projectId, message, model} = input;
    this.entry(projectId);
    if (typeof message !== 'string' || !message.trim() || message.length > 30000) throw Error('Initial prompt must be 1–30000 characters.');
    const cwd = await this.folder(input.cwd);
    await this.ready(projectId); await this.load();
    const chosen = model ? require('./conversation-settings.js').selection(model, (await this.models(projectId)).items) : undefined;
    const now = new Date().toISOString();
    const thread = {id:projectId + '_' + randomUUID(), agent:projectId, sessionId:null, cwd, title:titleFrom(message), status:'working', createdAt:now, lastActivityAt:now, model:chosen ?? null, lastModelId:chosen?.modelId ?? null};
    this.threads.set(thread.id, thread);
    this.enqueue(thread, {id:'m' + randomUUID(), text:message.trim(), clientKey:input.requestId});
    await this.save();
    return this.conversation(thread);
  }
  async send(id, message, clientKey, model) {
    const thread = await this.thread(id), live = this.running(id);
    const prior = live.queue.find(item => item.clientKey === clientKey) ?? (await this.history(id)).find(item => item.clientKey === clientKey);
    if (prior) return {id:prior.id, deduped:true, accepted:true, delivery:'queue'};
    if (!live.active) await this.ready(thread.agent);
    const item = {id:'m' + randomUUID(), text:message, clientKey, ...(model ? {model} : {})};
    this.enqueue(thread, item);
    return {id:item.id, deduped:false, accepted:true, delivery:'queue'};
  }
  enqueue(thread, item) {
    this.running(thread.id).queue.push(item);
    this.next(thread);
  }
  next(thread) {
    const live = this.running(thread.id);
    if (live.active || !live.queue.length) return;
    const {model, ...item} = live.queue.shift();
    if (model) thread.model = model;
    live.active = true; live.notice = null; thread.status = 'working'; thread.error = null; thread.archived = false;
    this.commit(thread, {...item, source:'user'});
    this.frame(thread.id, {event:'run', data:{phase:'start'}});
    this.frame(thread.id, {event:'turn', data:{phase:'start'}});
    this.state(thread); this.save().catch(() => {});
    Promise.resolve().then(() => this.connection(this.entry(thread.agent)).prompt({id:thread.id, sessionId:thread.sessionId, cwd:thread.cwd}, {text:item.text, model:thread.model ?? null}))
      .catch(error => { if (live.active) this.finish(thread, 'failed', error.message); });
  }
  finish(thread, outcome, error) {
    const live = this.running(thread.id);
    for (const [call, part] of live.parts) if (part.source === 'assistant' && part.text.trim()) this.commit(thread, {id:'a' + randomUUID(), callId:call, source:'assistant', text:part.text});
    live.parts.clear(); live.approvals.clear(); live.active = false;
    thread.status = outcome === 'failed' ? 'failed' : 'idle';
    thread.error = outcome === 'failed' ? text(error, 1000) || 'The turn failed.' : null;
    if (outcome === 'failed') this.entry(thread.agent).status = null;
    live.commits.then(() => {
      if (live.active) return;
      this.frame(thread.id, {event:'turn', data:{phase:'end', outcome:outcome === 'interrupted' ? 'aborted' : 'settled'}});
      this.frame(thread.id, {event:'run', data:{phase:'end'}});
      this.state(thread); this.save().catch(() => {});
      this.next(thread);
    });
  }
  receive(id, event) {
    const thread = this.threads.get(id);
    if (!thread) return;
    const live = this.running(id);
    if (event.type === 'session') { thread.sessionId = text(event.sessionId, 200); this.save().catch(() => {}); return; }
    if (event.type === 'model') { thread.lastModelId = text(event.modelId, 200); return; }
    if (!live.active) return;
    if (event.type === 'text') {
      const call = callId(event.callId), part = live.parts.get(call) ?? {source:'assistant', text:''};
      part.text = text(part.text + event.text); live.parts.set(call, part);
      this.frame(id, {event:'assistant', data:{callId:call, text:text(event.text)}});
    } else if (event.type === 'tool') {
      const call = callId(event.callId), part = {source:'tool', name:text(event.name, 100), text:text(event.text, 4000)};
      live.parts.set(call, part);
      this.frame(id, {event:'tool_call', data:{callId:call, name:part.name, text:part.text}});
    } else if (event.type === 'message') {
      if (!['assistant','tool'].includes(event.source)) throw Error('Invalid message source from the agent.');
      const call = callId(event.callId);
      live.parts.delete(call);
      if (event.source === 'assistant' && !text(event.text).trim()) return;
      this.commit(thread, {id:event.source === 'tool' ? call : 'a' + randomUUID(), callId:call, source:event.source, text:text(event.text), ...(event.tool ? {tool:text(event.tool, 100)} : {}), ...(event.model ? {model:text(event.model, 200)} : {})});
    } else if (event.type === 'approval') {
      const {approval} = event, options = approval?.options;
      if (typeof approval?.id !== 'string' || typeof approval.title !== 'string' || typeof (approval.detail ?? '') !== 'string' || !approval.id || approval.id.length > 200 || !Array.isArray(options) || !options.length || options.length > 9 || options.some(option => typeof option.id !== 'string' || typeof option.label !== 'string' || !option.label || !kinds.includes(option.kind))) throw Error('Invalid approval from the agent.');
      const {title, detail = ''} = approval;
      if (title.length > maxTitle || detail.length > maxDetail || options.some(option => option.label.length > maxLabel)) { this.refuse(thread, approval); return; }
      live.approvals.set(approval.id, {id:approval.id, title, detail, options:options.map(({id:option, label, kind}) => ({id:option, label, kind}))});
      this.state(thread);
    } else if (event.type === 'approval-withdrawn') {
      if (live.approvals.delete(event.approvalId)) this.state(thread);
    } else if (event.type === 'turn-end') {
      if (!['settled','interrupted','failed'].includes(event.outcome)) throw Error('Invalid turn outcome from the agent.');
      this.finish(thread, event.outcome, event.error);
    } else throw Error('Unknown agent event: ' + event.type);
  }

  refuse(thread, approval) {
    const live = this.running(thread.id), decline = approval.options.find(option => option.kind === 'reject-once');
    live.notice = (decline ? 'Declined a request' : 'Stopped the turn at a request') + ' that was too long to show in full: ' + titleFrom(approval.title);
    this.commit(thread, {id:'n' + randomUUID(), source:'tool', tool:'Jetstream', text:live.notice});
    this.state(thread);
    const target = {id:thread.id, sessionId:thread.sessionId, cwd:thread.cwd};
    Promise.resolve().then(() => { if (!decline) return this.interrupt(thread); return this.connection(this.entry(thread.agent)).answer(target, approval.id, decline.id).catch(() => this.interrupt(thread)); })
      .catch(error => { if (live.active) this.finish(thread, 'failed', error.message); });
  }
  async answer({id, approvalId, optionId} = {}) {
    const thread = await this.thread(id), live = this.running(id), approval = live.approvals.get(approvalId);
    if (!approval) throw Error('This request was already answered or withdrawn.');
    if (!approval.options.some(option => option.id === optionId)) throw Error('Choose one of the listed answers.');
    live.approvals.delete(approvalId);
    try { await this.connection(this.entry(thread.agent)).answer({id, sessionId:thread.sessionId, cwd:thread.cwd}, approvalId, optionId); }
    catch (error) { if (live.active) live.approvals.set(approvalId, approval); throw error; }
    finally { this.state(thread); }
    return {id};
  }
  interrupt(thread) { return this.connection(this.entry(thread.agent)).interrupt({id:thread.id, sessionId:thread.sessionId, cwd:thread.cwd}); }
  async manage({id, action, value, confirmed}) {
    const thread = await this.thread(id), live = this.running(id);
    if (action === 'archive') {
      if (live.active && confirmed !== true) return {id, confirm:'working'};
      live.queue = [];
      if (live.active) await this.interrupt(thread);
      thread.archived = true;
    } else if (action === 'unarchive') thread.archived = false;
    else if (action === 'interrupt') { if (live.active) await this.interrupt(thread); }
    else if (action === 'rename') {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > 200) throw Error('Use a title of 1–200 characters.');
      thread.title = value.trim();
    } else if (action === 'pin' || action === 'unpin') thread.pinned = action === 'pin';
    else throw new ProviderError('unsupported', 'Threads on this computer cannot join a Captain.');
    await this.save(); this.state(thread);
    return {id, item:this.conversation(thread)};
  }
  async messageAction({threadId, id, action}) {
    const thread = await this.thread(threadId), live = this.running(threadId), index = live.queue.findIndex(item => item.id === id);
    if (index < 0) return {outcome:'tooLate'};
    if (action === 'cancel') { live.queue.splice(index, 1); return {outcome:'cancelled'}; }
    if (action !== 'send-now') throw Error('Unknown message action.');
    live.queue.unshift(...live.queue.splice(index, 1));
    if (live.active) await this.interrupt(thread);
    return {outcome:'sent', id};
  }
  async receipt(id, action, eventId) {
    const thread = await this.thread(id);
    if (action === 'read') {
      const position = cursor(eventId);
      if (position === null) throw Error('Invalid read receipt.');
      thread.read = Math.max(thread.read ?? 0, position); thread.unread = false;
    } else thread.unread = true;
    await this.save();
    return {id, hasUnreads:this.conversation(thread).hasUnreads};
  }
  async metadata(id) { const thread = await this.thread(id); return {id, lastModelId:thread.lastModelId ?? null, folder:thread.cwd}; }

  attach(publish) { this.stop(); this.publish = publish; }
  async stream({id, token}, page = '') {
    const channel = {id, token, queue:[], bytes:0, sequence:0, inFlight:0, ready:false};
    this.stop(page); this.pages.set(page, channel);
    channel.beat = setInterval(() => this.frame(id, {event:'heartbeat', data:{}}), 15000);
    channel.beat.unref();
    try { await this.thread(id); await this.replay(channel, page); }
    catch { if (this.pages.get(page) === channel) this.publish({id, token, events:[{event:'connection', data:{state:'unavailable'}}]}, page); }
  }
  async replay(channel, page) {
    const thread = await this.thread(channel.id), live = this.running(channel.id), items = await this.history(channel.id);
    if (this.pages.get(page) !== channel) return;
    const start = Math.max(0, items.length - replaySize);
    channel.queue = [{event:'connection', data:{state:'streaming'}},
      ...items.slice(start).map((data, index) => ({event:'transcript', id:'e' + (start + index + 1), data})),
      {event:'status', data:{threadId:thread.id, status:thread.status, archived:thread.archived === true}},
      ...[...live.parts].map(([call, part]) => part.source === 'tool' ? {event:'tool_call', data:{callId:call, name:part.name, text:part.text}} : {event:'assistant', data:{callId:call, text:part.text}}),
      this.stateOf(thread)];
    channel.bytes = 0; channel.ready = true;
    this.flush(channel, page);
  }
  frame(id, frame) {
    for (const [page, channel] of this.pages) {
      if (channel.id !== id || !channel.ready) continue;
      const last = channel.queue.at(-1);
      if (frame.event === 'assistant' && last?.event === 'assistant' && last.data.callId === frame.data.callId) channel.queue[channel.queue.length - 1] = {event:'assistant', data:{callId:frame.data.callId, text:last.data.text + frame.data.text}};
      else channel.queue.push(frame);
      channel.bytes += frame.data.text?.length ?? 100;
      if (channel.bytes > maxQueued) {
        channel.ready = false; channel.queue = [{event:'reset', data:{}}];
        this.publish({id, token:channel.token, events:channel.queue}, page);
        this.replay(channel, page).catch(() => {});
        continue;
      }
      channel.timer ??= setTimeout(() => { channel.timer = null; this.flush(channel, page); }, 50);
    }
  }
  flush(channel, page) {
    if (this.pages.get(page) !== channel || channel.inFlight || !channel.queue.length) return;
    const events = channel.queue; channel.queue = []; channel.bytes = 0; channel.inFlight = ++channel.sequence;
    this.publish({id:channel.id, token:channel.token, sequence:channel.inFlight, events}, page);
  }
  ack(token, sequence, page = '') {
    const channel = this.pages.get(page);
    if (!channel || channel.token !== token || channel.inFlight !== sequence) return;
    channel.inFlight = 0; this.flush(channel, page);
  }
  stop(page) {
    for (const key of page === undefined ? [...this.pages.keys()] : [page]) { const channel = this.pages.get(key); clearTimeout(channel?.timer); clearInterval(channel?.beat); this.pages.delete(key); }
  }
  dispose() {
    this.stop();
    for (const entry of this.agents.values()) { entry.connection?.dispose(); entry.connection = null; }
  }
}
module.exports = {AgentHost};
