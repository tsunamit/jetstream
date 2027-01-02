const {execFile} = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const DiffModel = require('./diff-model.js');
const {CodeHostError} = require('./code-host.cjs');

const limit = 200, maxOutput = 64 * 1024 * 1024;
const fields = 'number,title,headRefName,baseRefName,isDraft,isCrossRepository,updatedAt,additions,deletions,changedFiles,url,body';
const messages = {
  'not-installed':'GitHub CLI (gh) was not found on the computer running Jetstream. Install it from cli.github.com, run gh auth login, then refresh.',
  'signed-out':'GitHub CLI is not signed in on the computer running Jetstream. Run gh auth login there, then refresh.',
  'no-access':'The GitHub account signed in to gh cannot open this repository.',
  'rate-limited':'GitHub’s request limit is used up for now. Wait a few minutes, then refresh.',
  offline:'Could not reach GitHub from the computer running Jetstream. Check its connection, then refresh.',
  'too-large':'GitHub will not return a diff this large. Open this pull request on GitHub.',
  'not-found':'GitHub no longer has this pull request. Refresh the list.',
  failed:'GitHub CLI failed. Check that gh is up to date on the computer running Jetstream.'
};
function environment(base = process.env, home = os.homedir()) {
  const env = {...base, GH_PROMPT_DISABLED:'1', GH_NO_UPDATE_NOTIFIER:'1', NO_COLOR:'1'};
  for (const name of ['CAPY_API_KEY','GH_DEBUG','DEBUG','GH_REPO','GH_FORCE_TTY','CLICOLOR_FORCE']) delete env[name];
  env.PATH = [base.PATH, '/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin', path.join(home, '.local/bin'), path.join(home, '.nix-profile/bin'), '/run/current-system/sw/bin', '/home/linuxbrew/.linuxbrew/bin', '/usr/bin'].filter(Boolean).join(path.delimiter);
  return env;
}
function problem(error, stderr = '') {
  if (error.code === 'ENOENT') return 'not-installed';
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' || /too_large|HTTP 406|diff exceeded the maximum/i.test(stderr)) return 'too-large';
  if (/rate limit|HTTP 429/i.test(stderr)) return 'rate-limited';
  if (error.code === 4 || /HTTP 401|gh auth (?:login|refresh)/i.test(stderr)) return 'signed-out';
  if (/Could not resolve to a PullRequest/i.test(stderr)) return 'not-found';
  if (/Could not resolve to a Repository|HTTP 403|HTTP 404|SAML|not accessible/i.test(stderr)) return 'no-access';
  if (error.killed || /error connecting|dial tcp|proxyconnect|no such host|i\/o timeout|deadline exceeded|connection re(?:fused|set)|network is unreachable|TLS handshake/i.test(stderr)) return 'offline';
  return 'failed';
}
const run = (args, env = environment()) => new Promise((resolve, reject) => {
  execFile('gh', args, {cwd:os.homedir(), env, shell:false, windowsHide:true, timeout:45000, maxBuffer:maxOutput, encoding:'utf8'}, (error, stdout, stderr) => {
    if (!error) return resolve(stdout);
    const code = problem(error, stderr);
    reject(new CodeHostError(code, messages[code]));
  }).stdin.end();
});
function githubHost({gh = run} = {}) {
  const repository = repo => { if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9_.-]{1,100}$/.test(repo) || /\/\.{1,2}$/.test(repo)) throw new CodeHostError('no-access', 'This is not a GitHub repository name.'); return repo; };
  const read = text => { try { return JSON.parse(text); } catch { throw new CodeHostError('failed', messages.failed); } };
  return {
    host:'github.com', name:'GitHub',
    async pulls(repo) {
      const rows = read(await gh(['pr', 'list', '--repo', repository(repo), '--state', 'open', '--limit', String(limit + 1), '--json', fields]));
      return {more:rows.length > limit, items:rows.slice(0, limit).map(row => ({number:row.number, title:row.title, branch:row.headRefName, base:row.baseRefName, draft:row.isDraft === true, fork:row.isCrossRepository === true, updatedAt:row.updatedAt,
        additions:row.additions, deletions:row.deletions, fileCount:row.changedFiles, url:row.url, body:row.body || ''}))};
    },
    async diff(repo, number) {
      if (!Number.isSafeInteger(number) || number < 1) throw new CodeHostError('not-found', messages['not-found']);
      return {files:DiffModel.parse(await gh(['pr', 'diff', String(number), '--repo', repository(repo), '--color', 'never']))};
    }
  };
}
module.exports = {githubHost, run, environment, problem, messages};
