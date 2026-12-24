const {execFile} = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const {promisify} = require('node:util');
const run = promisify(execFile);

function parseVmStat(text) {
  const size = Number(/page size of (\d+) bytes/.exec(text)?.[1]);
  const pages = name => Number(new RegExp('^' + name + ':\\s+(\\d+)\\.', 'm').exec(text)?.[1]);
  const used = (pages('Pages active') + pages('Pages wired down') + pages('Pages occupied by compressor')) * size;
  return Number.isFinite(used) ? used : null;
}
function parseMeminfo(text) {
  const available = Number(/^MemAvailable:\s+(\d+) kB/m.exec(text)?.[1]);
  return Number.isFinite(available) ? available * 1024 : null;
}
async function memory() {
  const total = os.totalmem();
  if (process.platform === 'darwin') {
    const used = parseVmStat((await run('/usr/bin/vm_stat', {timeout:3000})).stdout);
    return used === null ? null : {total, free:Math.max(0, total - used)};
  }
  const free = process.platform === 'linux' ? parseMeminfo(await fs.readFile('/proc/meminfo', 'utf8')) : os.freemem();
  return free === null ? null : {total, free};
}
async function disk() {
  const {blocks, bavail, bsize} = await fs.statfs(os.homedir());
  return blocks > 0 ? {total:blocks * bsize, free:bavail * bsize} : null;
}
async function read() {
  const [ram, storage] = await Promise.all([memory().catch(() => null), disk().catch(() => null)]);
  return {name:os.hostname().replace(/\.local$/, ''), memory:ram, disk:storage};
}
module.exports = {read, parseVmStat, parseMeminfo};
