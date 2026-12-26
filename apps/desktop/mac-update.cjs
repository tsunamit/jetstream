const fs = process.versions.electron ? require('original-fs').promises : require('node:fs/promises');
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

async function build(stage, env, progress) {
  const run = async (cwd, file, ...args) => (await exec(file, args, {cwd, env, timeout:600000})).stdout.trim();
  const repo = path.join(stage, 'source');
  const desktop = path.join(repo, 'apps/desktop');
  const candidate = path.join(desktop, 'dist/Jetstream-darwin-arm64', bundle);
  progress('Fetching main…');
  const git = (...args) => run(stage, '/usr/bin/git', '-c', 'http.followRedirects=false', ...args);
  if (await git('ls-remote', '--get-url', origin) !== origin) throw Error('Git rewrites the Jetstream repository URL.');
  await git('clone', '--single-branch', '--branch', 'main', '--no-tags', origin, repo);
  const hash = await git('-C', repo, 'rev-parse', 'refs/remotes/origin/main');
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

async function relaunch(target, previous, swap) {
  const helper = spawn('/bin/sh', ['-c', `
    while kill -0 "$1" 2>/dev/null; do sleep 0.2; done
    if ! /usr/bin/open -n "$2"; then
      "$4" "$2" "$3" && /usr/bin/open -n "$2"
      /usr/bin/osascript -e 'display alert "Jetstream could not open the new build. Check ~/Applications and its hidden .jetstream- backup folder."'
    fi
    /bin/rm -f "$4"
  `, 'relaunch', String(process.pid), target, previous, swap], {detached:true, stdio:'ignore', cwd:'/'});
  await once(helper, 'spawn');
  helper.unref();
}

async function install({home, target, original, ready, progress, restart = relaunch, prepare = build}) {
  const check = async () => {
    const current = await fs.lstat(target);
    if (!current.isDirectory() || current.ino !== original.ino || current.dev !== original.dev)
      throw Error('The installed app changed. Reopen Jetstream before updating.');
  };
  await check();
  await ready(false);
  const stage = await fs.mkdtemp(path.join(path.dirname(target), '.jetstream-'));
  const previous = path.join(stage, bundle);
  let exchanged = false;
  try {
    const env = await environment(home);
    const swap = await prepare(stage, env, progress);
    await check();
    await ready(true);
    progress('Restarting…');
    await exec(swap, [target, previous], {env});
    exchanged = true;
    try { await restart(target, previous, swap); }
    catch (error) {
      await exec(swap, [target, previous], {env});
      exchanged = false;
      throw error;
    }
  } finally {
    if (!exchanged && (await fs.lstat(previous).catch(() => null))?.ino !== original.ino)
      await fs.rm(stage, {recursive:true, force:true});
  }
}

module.exports = {install};
