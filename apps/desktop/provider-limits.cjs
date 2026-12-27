const {spawn} = require('node:child_process');
const os = require('node:os'), path = require('node:path');

const percent = value => Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(100 - value))) : null;
function parseClaude(text) {
  const windows = [];
  for (const line of String(text).split('\n')) {
    const match = /^\s*Current (session|week)(?: \(([^)]{1,60})\))?:\s*(\d+(?:\.\d+)?)% used(\s*·.*)?\s*$/.exec(line);
    if (!match) continue;
    const resets = match[4]?.split('·').map(part => /^\s*resets (.{1,80}?)\s*$/i.exec(part)?.[1]).find(Boolean);
    windows.push({label:match[1] === 'session' ? '5h' : 'week', left:percent(Number(match[3])), resets:resets || null, scope:match[2] && match[2] !== 'all models' ? match[2].replace(/ only$/, '') : null});
  }
  return windows;
}
function duration(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return 'limit';
  if (minutes === 10080) return 'week';
  return minutes >= 1440 ? Math.round(minutes / 1440) + 'd' : minutes >= 60 ? Math.round(minutes / 60) + 'h' : minutes + 'm';
}
function parseCodex(result) {
  const main = result?.rateLimits, windows = [];
  const add = (snapshot, scope) => {
    for (const window of [snapshot?.primary, snapshot?.secondary]) {
      if (!window || !Number.isFinite(window.usedPercent)) continue;
      windows.push({label:duration(window.windowDurationMins), left:percent(window.usedPercent), resets:Number.isFinite(window.resetsAt) ? new Date(window.resetsAt * 1000).toISOString() : null, scope});
    }
  };
  add(main, null);
  for (const snapshot of Object.values(result?.rateLimitsByLimitId || {})) if (snapshot?.normalModelSlug && snapshot.limitId !== main?.limitId) add(snapshot, snapshot.normalModelSlug);
  return windows;
}
function environment() {
  const env = {...process.env};
  for (const name of ['CAPY_API_KEY','ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','OPENAI_API_KEY']) delete env[name];
  const home = os.homedir();
  env.PATH = [env.PATH, path.join(home, '.local/bin'), path.join(home, '.claude/local'), '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(path.delimiter);
  return env;
}
function run(command, args, receive, timeout) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {cwd:os.homedir(), env:environment(), stdio:['pipe','pipe','ignore'], windowsHide:true});
    let output = '', done = false;
    const finish = (error, value) => {
      if (done) return;
      done = true; clearTimeout(timer); child.kill();
      if (error) reject(error); else resolve(value);
    };
    const timer = setTimeout(() => finish(Error('timeout')), timeout);
    const send = value => child.stdin.write(JSON.stringify(value) + '\n');
    child.on('error', finish);
    child.stdin.on('error', () => {});
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      if (output.length > 1000000) return finish(Error('output'));
      if (!receive) return;
      const lines = output.split('\n'); output = lines.pop();
      for (const line of lines) { let message; try { message = JSON.parse(line); } catch { continue; } receive(message, send, finish); }
    });
    child.on('close', () => finish(receive ? Error('closed') : null, output));
    if (receive) send({id:1, method:'initialize', params:{clientInfo:{name:'jetstream', version:'0.1.0'}}}); else child.stdin.end();
  });
}
const readers = {
  claude:async timeout => parseClaude(JSON.parse(await run('claude', ['-p','/usage','--output-format','json','--safe-mode','--no-session-persistence'], null, timeout)).result),
  codex:async timeout => parseCodex(await run('codex', ['app-server'], (message, send, finish) => {
    if (message.id === 1) {
      if (message.error) return finish(Error('initialize'));
      send({method:'initialized'}); send({id:2, method:'account/rateLimits/read'});
    } else if (message.id === 2) finish(message.error ? Error('signed-out') : null, message.result);
  }, timeout))
};
const cache = new Map();
function limits(service, {timeout = 15000, now = Date.now()} = {}) {
  if (!Object.hasOwn(readers, service)) return Promise.reject(Error('Unknown usage source.'));
  const prior = cache.get(service);
  if (prior && now - prior.at < 60000) return prior.promise;
  const promise = readers[service](timeout).then(windows => ({windows, error:windows.length ? null : 'unavailable'}), error => ({windows:[], error:error.code === 'ENOENT' ? 'missing' : 'unavailable'}));
  cache.set(service, {at:now, promise});
  return promise;
}
module.exports = {limits, parseClaude, parseCodex};
