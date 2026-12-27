const disk = process.versions.electron ? require('original-fs') : require('node:fs');
const fs = disk.promises;
const path = require('node:path');
const {execFile, spawn} = require('node:child_process');
const {once} = require('node:events');
const exec = require('node:util').promisify(execFile);

const origin = 'https://github.com/tsunamit/jetstream.git';
const bundle = 'Jetstream.app';

async function environment(home) {
  const versions = path.join(home, '.nvm/versions/node');
  const nodes = (await fs.readdir(versions).catch(() => []))
    .filter(name => /^v\d+\.\d+\.\d+$/.test(name))
    .sort((a,b) => b.localeCompare(a, 'en', {numeric:true}))
    .map(name => path.join(versions, name, 'bin'));
  return {HOME:home, PATH:[...nodes, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
    GIT_TERMINAL_PROMPT:'0', GIT_ASKPASS:'/usr/bin/false'};
}

async function latestMain(signal) {
  try {
    const response = await fetch('https://api.github.com/repos/tsunamit/jetstream/commits?sha=main&per_page=1', {
      redirect:'error', signal:AbortSignal.any([signal, AbortSignal.timeout(30000)])
    });
    if (response.ok) {
      const [head] = await response.json();
      const date = head?.commit?.committer?.date;
      if (/^[a-f0-9]{40}$/.test(head?.sha) && typeof date === 'string' && Number.isFinite(Date.parse(date)))
        return {hash:head.sha, date};
    }
  } catch {}
  throw Error('Could not check main. Check your network and GitHub access, then retry.');
}

async function build(stage, env, progress, expected) {
  const run = async (cwd, file, ...args) => (await exec(file, args, {cwd, env, timeout:600000})).stdout.trim();
  const repo = path.join(stage, 'source');
  const desktop = path.join(repo, 'apps/desktop');
  const candidate = path.join(desktop, 'dist/Jetstream-darwin-arm64', bundle);
  progress('Fetching main…');
  const git = (...args) => run(stage, '/usr/bin/git', '-c', 'http.followRedirects=false', ...args);
  if (await git('ls-remote', '--get-url', origin) !== origin) throw Error('Git rewrites the Jetstream repository URL.');
  await git('clone', '--single-branch', '--branch', 'main', '--no-tags', origin, repo);
  const hash = await git('-C', repo, 'rev-parse', 'refs/remotes/origin/main');
  if (hash !== expected) throw Error('Main changed. Check again before building.');
  if (await git('-C', repo, 'rev-parse', 'HEAD') !== hash) throw Error('Unexpected checkout.');
  progress('Installing dependencies…');
  await run(desktop, 'npm', 'ci', '--no-audit', '--no-fund');
  progress('Building ' + hash.slice(0,7) + '…');
  await run(desktop, 'npm', 'run', 'pack');
  progress('Checking build…');
  const contents = path.join(candidate, 'Contents');
  const id = await run(stage, '/usr/bin/plutil', '-extract', 'CFBundleIdentifier', 'raw', path.join(contents, 'Info.plist'));
  if (id !== 'local.ryan.capy-terminal') throw Error('Unexpected app identity.');
  await run(stage, '/usr/bin/lipo', path.join(contents, 'MacOS/Jetstream'), '-verify_arch', 'arm64');
  await run(stage, '/usr/bin/codesign', '--verify', '--deep', '--strict', candidate);
  await fs.access(path.join(contents, 'Resources/app.asar'));
  const swap = path.join(stage, 'swap');
  await fs.writeFile(swap + '.c', '#include <stdio.h>\nint main(int n,char **v){return n!=3 || renamex_np(v[1],v[2],RENAME_SWAP);}\n');
  await run(stage, '/usr/bin/clang', swap + '.c', '-o', swap);
  await fs.rename(candidate, path.join(stage, bundle));
  await fs.rm(repo, {recursive:true});
  return swap;
}

const handoff = `
  while kill -0 "$1" 2>/dev/null; do sleep 0.2; done
  matches() { [ "$(stat -f '%d:%i' "$1")" = "$2" ]; }
  matches "$2" "$5" && matches "$3" "$6" || exit 1
  if open -n "$2"; then
    discard=$6
  else
    matches "$2" "$5" && matches "$3" "$6" && "$4" "$2" "$3" || {
      osascript -e 'display alert "Jetstream could not restore the previous app. Check ~/Applications and its hidden .jetstream- folder."'
      exit 1
    }
    open -n "$2"
    discard=$5
    osascript -e 'display alert "Jetstream could not open the new build. The previous app was restored."'
  fi
  for attempt in {1..30}; do
    matches "$3" "$discard" || exit 1
    users=$(lsof -nP -t +D "$3" 2>&1)
    if [ "$?" = 1 ] && [ -z "$users" ]; then
      matches "$3" "$discard" || exit 1
      rm -rf "$3" && rm -f "$4" "$4.c" && rmdir "$(dirname "$3")"
      exit $?
    fi
    sleep 1
  done
  exit 1
`;

async function relaunch(target, previous, swap, candidate, original) {
  const id = stat => `${stat.dev}:${stat.ino}`;
  const helper = spawn('/bin/bash', ['-c', handoff, 'relaunch', String(process.pid), target, previous, swap,
    id(candidate), id(original)], {detached:true, stdio:'ignore', cwd:'/', env:{PATH:'/usr/bin:/bin:/usr/sbin:/sbin', HOME:process.env.HOME}});
  await once(helper, 'spawn');
  helper.unref();
}

async function install({home, target, original, running, signal, approve, ready, progress, restart = relaunch, prepare = build, lookup = latestMain}) {
  const same = (current, expected) => current?.isDirectory() && current.ino === expected.ino && current.dev === expected.dev;
  const check = async () => {
    if (!same(await fs.lstat(target), original))
      throw Error('The installed app changed. Reopen Jetstream before updating.');
  };
  await check();
  const latest = await lookup(signal);
  await check();
  if (latest.hash === running) return {phase:'current', latest};
  if (!await approve(latest)) return {phase:'idle'};
  await check();
  await ready(false);
  const env = await environment(home);
  const stage = await fs.mkdtemp(path.join(path.dirname(target), '.jetstream-'));
  const previous = path.join(stage, bundle);
  let exchanged = false;
  let candidate;
  const disposable = () => {
    const staged = disk.lstatSync(previous, {throwIfNoEntry:false});
    return !exchanged && !same(staged, original) && (!candidate || same(staged, candidate));
  };
  try {
    const swap = await prepare(stage, env, progress, latest.hash);
    candidate = await fs.lstat(previous);
    await check();
    await ready(true, () => {
      if (disposable()) disk.rmSync(stage, {recursive:true, force:true});
    });
    await check();
    if (!same(await fs.lstat(previous), candidate))
      throw Error('The staged app changed. Try updating again.');
    progress('Restarting…');
    await exec(swap, [target, previous], {env});
    exchanged = true;
    try { await restart(target, previous, swap, candidate, original); }
    catch (error) {
      await exec(swap, [target, previous], {env});
      exchanged = false;
      throw error;
    }
  } finally {
    if (disposable()) await fs.rm(stage, {recursive:true, force:true});
  }
}

async function approveRestart(choice, {labels, other}, prompt) {
  const count = labels.length + other;
  if (!count) return choice === 'restart';
  if (choice !== 'force') throw Error('Review your drafts or choose Force restart.');
  const answer = await prompt({
    type:'warning', buttons:['Cancel','Force restart'], defaultId:0, cancelId:0,
    message:`Force restart and lose ${count} session item${count === 1 ? '' : 's'}?`,
    detail:['Unsent drafts and local outbox records will be lost. Sent messages will not be recalled.',
      ...labels.slice(0,10), labels.length > 10 ? `… and ${labels.length - 10} more here.` : '',
      other ? `${other} in other accounts or modes.` : ''].filter(Boolean).join('\n')
  });
  return answer.response === 1;
}

module.exports = {install, handoff, approveRestart};
