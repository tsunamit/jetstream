const {execFile} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {existsSync} = require('node:fs');
const os = require('node:os'), path = require('node:path');
const {environment, launch} = require('./agent-process.cjs');

const oldest = '2.1.355', maxTitle = 300, maxLabel = 100;
const blockedTools = 'AskUserQuestion,EnterPlanMode,ExitPlanMode,CronCreate,ScheduleWakeup,Monitor';
const paidMessage = 'Claude Code is set to use a paid API key or cloud account. Jetstream uses subscriptions only. Remove that setting, or run claude auth login and choose your Claude plan.';
const signedOutMessage = 'Claude Code is signed out. Run claude auth login in a terminal on the computer running Jetstream.';
const clean = (value, limit = 200) => typeof value === 'string' ? value.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, limit) : '';
const lines = (mark, value) => String(value ?? '').split('\n').map(line => mark + line).join('\n');

function older(version) {
  const parts = version.split('.').map(Number), floor = oldest.split('.').map(Number);
  const index = parts.findIndex((part, position) => part !== floor[position]);
  return index >= 0 && parts[index] < floor[index];
}
function billing(account) {
  if (!account?.apiProvider) return 'error';
  if (account.apiProvider !== 'firstParty' || account.apiKeySource || account.tokenSource === 'ANTHROPIC_AUTH_TOKEN') return 'api-key';
  return !account.tokenSource || account.tokenSource === 'none' ? 'signed-out' : 'ready';
}
function summary(name, input) {
  const file = clean(input?.file_path || input?.notebook_path, 1000).split(/[\\/]/).pop();
  return clean(input?.description) || (file ? name + ' ' + file : name);
}
function detail({tool_name:name, input = {}, decision_reason:reason}) {
  const {description, ...shown} = input;
  let value = '';
  if (name === 'Bash' && typeof input.command === 'string') { value = input.command; delete shown.command; }
  else if (name === 'Write' && typeof input.content === 'string') { value = input.file_path + '\n' + lines('+ ', input.content); delete shown.file_path; delete shown.content; }
  else if (name === 'Edit' && typeof input.old_string === 'string' && typeof input.new_string === 'string') {
    value = input.file_path + '\n' + lines('- ', input.old_string) + '\n' + lines('+ ', input.new_string);
    for (const key of ['file_path','old_string','new_string']) delete shown[key];
  } else return JSON.stringify(input, null, 2) + (reason ? '\n\nWhy it asks: ' + clean(reason, Infinity) : '');
  if (Object.keys(shown).length) value += '\n\nOptions: ' + JSON.stringify(shown, null, 2);
  return reason ? value + '\n\nWhy it asks: ' + clean(reason, Infinity) : value;
}
function approval(id, ask, rules) {
  const name = clean(ask.tool_name, Infinity), label = 'Allow in this thread: ' + rules.map(ruleText).join(', ');
  const full = clean(ask.title, Infinity) || name + ': ' + (clean(ask.input?.description, Infinity) || summary(name, ask.input));
  const fits = full.length <= maxTitle;
  return {id, title:fits ? full : name, detail:(fits ? '' : full + '\n\n') + detail(ask), options:[
    {id:'allow', label:'Allow once', kind:'allow-once'},
    ...(rules.length && label.length <= maxLabel ? [{id:'allow-thread', label, kind:'allow-always'}] : []),
    {id:'deny', label:'Decline', kind:'reject-once'}
  ]};
}
function sessionRules(request) {
  const suggestions = request.permission_suggestions ?? [], rules = suggestions.flatMap(item => item.rules ?? []);
  const enough = suggestions.every(item => item.type === 'addRules' && item.behavior === 'allow') && rules.every(rule => rule.toolName && rule.ruleContent);
  return enough && !request.suppress_always_allow_rule ? rules : [];
}
const ruleText = rule => rule.toolName + '(' + rule.ruleContent + ')';
function failure(kind, message) {
  if (kind === 'authentication_failed') return signedOutMessage;
  if (kind === 'resume_target_not_found') return 'Claude Code no longer has this chat on this computer. Start a new thread.';
  return clean(message, 1000) || 'Claude Code stopped with an error.';
}

function create({emit, command = 'claude', env = {}, stopAfter = 5000, initializeWithin = 30000}) {
  const turns = new Map(), closing = new Map(), allowed = new Map(), probes = new Set();

  function run(args) {
    return new Promise((resolve, reject) => {
      const child = execFile(command, args, {cwd:os.homedir(), env:{...environment(), ...env}, timeout:8000, windowsHide:true}, (error, stdout) => {
        probes.delete(child);
        if (error && !stdout) reject(error); else resolve(stdout);
      });
      probes.add(child);
    });
  }
  function start(args, options) {
    let answered, timer;
    const child = launch(command, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--setting-sources=user', ...args], {
      ...options, env:{CLAUDE_CODE_DISABLE_BACKGROUND_TASKS:'1', ...env},
      onMessage:message => {
        if (message.type === 'control_response' && message.response?.request_id === 'initialize') {
          clearTimeout(timer);
          if (message.response.subtype === 'success') answered.resolve(message.response.response ?? {}); else answered.reject(Error('Claude Code refused to start: ' + clean(message.response.error, 300)));
        } else options.onMessage?.(message);
      },
      onExit:exit => {
        clearTimeout(timer);
        answered.reject(exit.error ?? Error('Claude Code stopped before it was ready. ' + clean(exit.stderr.trim().split('\n').at(-1), 500)));
        options.onExit?.(exit);
      }
    });
    const ready = new Promise((resolve, reject) => { answered = {resolve, reject}; });
    timer = setTimeout(() => { answered.reject(Error('Claude Code did not start in time.')); child.kill(); }, initializeWithin);
    child.write({type:'control_request', request_id:'initialize', request:{subtype:'initialize'}});
    return {child, ready};
  }
  async function probe() {
    const {child, ready} = start(['--no-session-persistence', '--permission-mode', 'default'], {});
    probes.add(child);
    try { return await ready; } finally { probes.delete(child); child.kill(); }
  }

  async function status() {
    const [auth, versionText] = await Promise.all([run(['auth', 'status']), run(['--version'])]);
    const version = /^\d+\.\d+\.\d+/.exec(versionText.trim())?.[0];
    if (!version) return {state:'error', detail:'Could not read the Claude Code version.'};
    if (older(version)) return {state:'outdated', version, detail:'Jetstream needs Claude Code ' + oldest + ' or later. Run claude update.'};
    let value;
    try { value = JSON.parse(auth); } catch { return {state:'error', version, detail:'Could not read the Claude Code sign-in. Run claude auth status in a terminal.'}; }
    const base = {version, account:clean(value.email)};
    if (value.loggedIn === false) return {...base, state:'signed-out'};
    if (value.apiProvider !== 'firstParty' || value.apiKeySource) return {...base, state:'api-key'};
    if (value.authMethod === 'claude.ai') return {...base, state:'ready'};
    if (value.authMethod === 'oauth_token') return {...base, state:billing((await probe()).account)};
    return {...base, state:'error', detail:'Claude Code reports a sign-in Jetstream does not know: ' + clean(value.authMethod, 60)};
  }

  function end(turn, outcome, error) {
    if (turn.done) return;
    turn.done = true; clearTimeout(turn.timer); turns.delete(turn.id);
    if (!turn.child.ended) {
      closing.set(turn.id, turn);
      turn.child.end();
      turn.timer = setTimeout(() => turn.child.kill(), 3000);
    }
    emit(turn.id, {type:'turn-end', outcome, ...(error ? {error} : {})});
  }
  function abort(turn, error) { turn.child.kill(); end(turn, 'failed', error); }
  function reply(turn, requestId, response) { turn.child.write({type:'control_response', response:{subtype:'success', request_id:requestId, response}}); }
  function note(turn, id, text) { emit(turn.id, {type:'message', callId:'note_' + id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 150), source:'tool', tool:'Claude Code', text}); }

  function request(turn, message) {
    const {request:ask, request_id:id} = message;
    if (ask?.subtype !== 'can_use_tool') {
      turn.child.write({type:'control_response', response:{subtype:'error', request_id:id, error:'Jetstream cannot show this request.'}});
      note(turn, id, 'Claude asked for something Jetstream can\'t show yet, so it was declined.');
    } else if (ask.requires_user_interaction) {
      reply(turn, id, {behavior:'deny', message:'Jetstream cannot show this prompt. Ask in plain text instead.'});
      note(turn, id, summary(clean(ask.tool_name, 100), ask.input) + ': needs a form Jetstream can\'t show yet, so it was declined.');
    } else {
      const rules = sessionRules(ask);
      turn.approvals.set(id, {input:ask.input ?? {}, rules});
      emit(turn.id, {type:'approval', approval:approval(id, ask, rules)});
    }
  }
  function assistant(turn, message) {
    for (const [index, block] of (message.message?.content ?? []).entries()) {
      if (block.type === 'text' && message.error) turn.error = failure(message.error, block.text);
      else if (block.type === 'text' && block.text) {
        const live = message.message.id === turn.message && turn.block !== null;
        emit(turn.id, {type:'message', callId:live ? turn.message + '_' + turn.block : message.uuid + '_' + index, source:'assistant', text:block.text, model:message.message.model});
      } else if (block.type === 'tool_use') {
        const name = clean(block.name, 100), text = summary(name, block.input);
        turn.tools.set(block.id, {name, text});
        emit(turn.id, {type:'tool', callId:block.id, name, text});
      }
    }
  }
  function receive(turn, message) {
    if (turn.done) return;
    if (message.type === 'control_request') return request(turn, message);
    if (message.type === 'control_cancel_request') {
      if (turn.approvals.delete(message.request_id)) emit(turn.id, {type:'approval-withdrawn', approvalId:message.request_id});
      return;
    }
    if (message.type === 'result') {
      if (turn.stopping || /^aborted/.test(message.terminal_reason ?? '')) return end(turn, 'interrupted');
      if (message.is_error) return end(turn, 'failed', turn.error ?? failure(message.startup_failure_reason, message.errors?.[0] ?? message.result));
      return end(turn, 'settled');
    }
    if (message.parent_tool_use_id) return;
    if (message.type === 'system' && message.subtype === 'init') {
      if (message.permissionMode !== 'default') return abort(turn, 'Claude Code did not start in ask-first mode, so Jetstream stopped it.');
      if (message.apiKeySource !== 'none') return abort(turn, paidMessage);
      emit(turn.id, {type:'session', sessionId:message.session_id});
      emit(turn.id, {type:'model', modelId:message.model});
    } else if (message.type === 'system' && message.subtype === 'permission_denied') turn.blocked.add(message.tool_use_id);
    else if (message.type === 'stream_event') {
      const {event} = message;
      if (event.type === 'message_start') { turn.message = event.message.id; turn.block = null; }
      else if (event.type === 'content_block_start') turn.block = event.index;
      else if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') emit(turn.id, {type:'text', callId:turn.message + '_' + event.index, text:event.delta.text});
    } else if (message.type === 'assistant') assistant(turn, message);
    else if (message.type === 'user' && Array.isArray(message.message?.content)) for (const block of message.message.content) {
      const tool = block.type === 'tool_result' && turn.tools.get(block.tool_use_id);
      if (!tool) continue;
      turn.tools.delete(block.tool_use_id);
      const ending = turn.blocked.has(block.tool_use_id) ? ' (blocked by Claude Code without asking you)' : block.is_error ? ' (did not finish)' : '';
      emit(turn.id, {type:'message', callId:block.tool_use_id, source:'tool', tool:tool.name, text:tool.text + ending});
    }
  }

  async function prompt(thread, {text, model}) {
    const previous = closing.get(thread.id);
    if (previous) await previous.exited;
    const rules = allowed.get(thread.id) ?? [], memory = path.join(thread.cwd, 'CLAUDE.md');
    const turn = {id:thread.id, done:false, accepted:false, stopping:false, approvals:new Map(), tools:new Map(), blocked:new Set(), message:null, block:null, error:null, timer:null};
    let exited;
    turn.exited = new Promise(resolve => { exited = resolve; });
    const {child, ready} = start(['--permission-mode', 'default', '--permission-prompt-tool', 'stdio', '--disallowedTools=' + blockedTools,
      thread.sessionId ? '--resume=' + thread.sessionId : '--session-id=' + randomUUID(),
      ...(model?.modelId && model.modelId !== 'default' ? ['--model=' + model.modelId] : []), ...(model?.reasoningMode ? ['--effort=' + model.reasoningMode] : []),
      ...(existsSync(memory) ? ['--append-system-prompt-file=' + memory] : []),
      ...(rules.length ? ['--settings=' + JSON.stringify({permissions:{allow:rules}})] : [])], {
      cwd:thread.cwd, onMessage:message => { if (turn.accepted) receive(turn, message); else if (message.type === 'result') turn.error = failure(message.startup_failure_reason, message.errors?.[0]); },
      onExit:exit => {
        clearTimeout(turn.timer); closing.delete(turn.id); exited();
        if (turn.accepted) end(turn, turn.stopping ? 'interrupted' : 'failed', turn.stopping ? undefined : turn.error ?? ('Claude Code stopped unexpectedly. ' + clean(exit.stderr.trim().split('\n').at(-1), 500)).trim());
      }
    });
    turn.child = child; turns.set(thread.id, turn);
    try {
      const state = billing((await ready).account);
      if (state !== 'ready' && !turn.stopping) throw Error(state === 'api-key' ? paidMessage : state === 'signed-out' ? signedOutMessage : 'Claude Code did not say how it is signed in, so Jetstream stopped it.');
    } catch (error) {
      if (!turn.stopping) { turns.delete(thread.id); child.kill(); throw turn.error ? Error(turn.error) : error; }
    }
    turn.accepted = true;
    if (turn.stopping) { child.kill(); end(turn, 'interrupted'); return; }
    child.write({type:'user', message:{role:'user', content:text}, parent_tool_use_id:null, uuid:randomUUID()});
  }
  async function interrupt(thread) {
    const turn = turns.get(thread.id);
    if (!turn || turn.stopping) return;
    turn.stopping = true;
    if (!turn.accepted) { turn.child.kill(); return; }
    turn.child.write({type:'control_request', request_id:'interrupt', request:{subtype:'interrupt'}});
    turn.timer = setTimeout(() => turn.child.kill(), stopAfter);
  }
  async function answer(thread, approvalId, optionId) {
    const turn = turns.get(thread.id), pending = turn?.approvals.get(approvalId);
    if (!pending || turn.child.ended) throw Error('Claude Code is no longer waiting for this answer.');
    if (!['allow','allow-thread','deny'].includes(optionId) || optionId === 'allow-thread' && !pending.rules.length) throw Error('Unknown answer.');
    turn.approvals.delete(approvalId);
    if (optionId === 'deny') { reply(turn, approvalId, {behavior:'deny', message:'The user declined this in Jetstream.'}); return; }
    if (optionId === 'allow-thread') allowed.set(thread.id, [...new Set([...(allowed.get(thread.id) ?? []), ...pending.rules.map(ruleText)])]);
    reply(turn, approvalId, {behavior:'allow', updatedInput:pending.input, ...(optionId === 'allow-thread' ? {updatedPermissions:[{type:'addRules', rules:pending.rules, behavior:'allow', destination:'session'}]} : {})});
  }
  return {
    status, prompt, interrupt, answer,
    async models() {
      const {models = []} = await probe();
      return {items:models.map(item => ({id:item.value, name:item.displayName, reasoningModes:item.supportedEffortLevels ?? []})), default:models.some(item => item.value === 'default') ? 'default' : null};
    },
    dispose() {
      for (const turn of [...turns.values(), ...closing.values()]) turn.child.kill();
      for (const child of probes) child.kill();
    }
  };
}
module.exports = {id:'claude', name:'Claude', command:'claude', login:'claude auth login', install:'https://code.claude.com/docs/en/overview', create};
