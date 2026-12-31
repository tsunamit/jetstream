const {spawn} = require('node:child_process');
const os = require('node:os'), path = require('node:path');

const paid = ['CAPY_API_KEY','ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','ANTHROPIC_BASE_URL','CLAUDE_CODE_USE_BEDROCK','CLAUDE_CODE_USE_VERTEX','CLAUDE_CODE_USE_FOUNDRY','OPENAI_API_KEY','OPENAI_BASE_URL','CODEX_API_KEY','XAI_API_KEY','GROK_API_KEY'];
const maxLine = 32 * 1024 * 1024;

function environment() {
  const env = {...process.env}, home = os.homedir();
  for (const name of paid) delete env[name];
  env.PATH = [env.PATH, path.join(home, '.local/bin'), path.join(home, '.claude/local'), path.join(home, '.grok/bin'), '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(path.delimiter);
  return env;
}

function launch(command, args, {cwd = os.homedir(), env = {}, onMessage = () => {}, onExit = () => {}} = {}) {
  const child = spawn(command, args, {cwd, env:{...environment(), ...env}, stdio:['pipe','pipe','pipe'], windowsHide:true});
  let output = '', errors = '', ended = false, killTimer;
  const finish = (code, error) => {
    if (ended) return;
    ended = true; clearTimeout(killTimer);
    onExit({code, error, stderr:errors});
  };
  child.on('error', error => finish(null, error));
  child.on('close', code => finish(code, null));
  child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { errors = (errors + chunk).slice(-4000); });
  child.stdout.on('data', chunk => {
    const lines = (output + chunk).split('\n'); output = lines.pop();
    if (output.length > maxLine) { child.kill('SIGKILL'); return; }
    for (const line of lines) {
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      if (message && typeof message === 'object') onMessage(message);
    }
  });
  return {
    get ended() { return ended; },
    write(message) { if (!ended) child.stdin.write(JSON.stringify(message) + '\n'); },
    end() { child.stdin.end(); },
    kill() {
      if (ended || killTimer) return;
      child.kill();
      killTimer = setTimeout(() => child.kill('SIGKILL'), 3000);
      killTimer.unref();
    }
  };
}

function rpc(command, args, {cwd, env, jsonrpc = true, onNotification = () => {}, onRequest, onExit = () => {}} = {}) {
  const pending = new Map();
  let next = 1;
  const send = message => child.write(jsonrpc ? {jsonrpc:'2.0', ...message} : message);
  const child = launch(command, args, {cwd, env,
    onMessage: message => {
      if (typeof message.method === 'string') {
        if (message.id === undefined) { onNotification(message.method, message.params ?? {}); return; }
        const {id} = message;
        Promise.resolve().then(() => {
          if (!onRequest) throw Object.assign(Error('Method not found'), {rpcCode:-32601});
          return onRequest(message.method, message.params ?? {}, id);
        }).then(result => send({id, result:result ?? {}}), error => send({id, error:{code:error.rpcCode ?? -32603, message:error.message}}));
        return;
      }
      const waiting = pending.get(message.id);
      if (!waiting) return;
      pending.delete(message.id); clearTimeout(waiting.timer);
      if (message.error) waiting.reject(Object.assign(Error(message.error.message || 'Request failed.'), {rpcCode:message.error.code, data:message.error.data}));
      else waiting.resolve(message.result);
    },
    onExit: exit => {
      for (const {reject, timer} of pending.values()) { clearTimeout(timer); reject(exit.error ?? Error(command + ' stopped.')); }
      pending.clear();
      onExit(exit);
    }
  });
  return {
    get ended() { return child.ended; },
    kill: () => child.kill(),
    notify: (method, params) => send(params === undefined ? {method} : {method, params}),
    request: (method, params, {timeout = 30000} = {}) => new Promise((resolve, reject) => {
      if (child.ended) { reject(Error(command + ' stopped.')); return; }
      const id = next++;
      const timer = timeout ? setTimeout(() => { pending.delete(id); reject(Error(command + ' did not answer ' + method + ' in time.')); }, timeout) : undefined;
      pending.set(id, {resolve, reject, timer});
      send({id, method, params});
    })
  };
}
module.exports = {environment, launch, rpc};
