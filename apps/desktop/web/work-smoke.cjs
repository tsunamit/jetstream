'use strict';
const assert = require('node:assert/strict');
const {spawn, execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright-core');
const {startIssuer} = require('./work-issuer-fixture.cjs');

const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const shots = process.argv[2], root = path.resolve(process.argv[3] ?? path.join(__dirname, '../../..')), port = 4399, workPort = 4397, base = 'http://127.0.0.1:' + port + '/';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-work-smoke-')), saved = path.join(data, 'work'), tokenFile = path.join(data, 'oidc.jwt');
const git = (...args) => execFileSync('git', ['-C', root, ...args], {encoding:'utf8'}).trim();
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const issuer = await startIssuer(); fs.writeFileSync(tokenFile, issuer.sign(), {mode:0o600});
  const host = spawn(process.execPath, ['-r', path.join(__dirname, 'work-api-fixture.cjs'), path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + data, '--work-host=127.0.0.1', '--work-port=' + workPort, '--work-issuer=' + issuer.issuer],
    {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:'capy_fixture', JETSTREAM_WORK_DIR:saved}});
  const before = [git('status', '--porcelain=v2', '--branch'), git('worktree', 'list')];
  const helper = spawn(process.execPath, [path.join(__dirname, 'work-helper.cjs'), '--to=http://127.0.0.1:' + workPort, '--checkout=' + root, '--token-file=' + tokenFile], {stdio:['ignore', 'inherit', 'inherit']});
  const browser = await chromium.launch({executablePath, args:['--no-sandbox']});
  try {
    const report = path.join(saved, 'machine_1.json');
    for (let i = 0; i < 300 && !fs.existsSync(report); i++) await new Promise(resolve => setTimeout(resolve, 100));
    const size = fs.statSync(report).size, branch = git('branch', '--show-current');
    const page = await (await browser.newContext({viewport:{width:1440, height:900}})).newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto(base); await page.waitForFunction(() => keyReady && !demoMode && document.querySelector('#threads button[data-id]'));
    const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, name + '.png')}); } };
    const open = async letter => {
      await page.evaluate(async id => {
        const {captains, threads} = await client.workspace(), row = [...captains, ...threads].find(row => row.id === id);
        Object.assign(pullView, {home:row, scope:row, mode:'list'}); pullView.dialog.showModal(); await pullView.load();
      }, 'jam_' + letter.repeat(26));
      await page.waitForFunction(() => pullView.dialog.open && !pullView.message);
    };
    await open('A');
    const items = await page.evaluate(() => pullView.items); assert.ok(items.length, await page.locator('#pulls').innerText());
    const index = items.findIndex(item => item.branch === branch), item = items[index]; assert.ok(item, 'the current branch is listed'); assert.equal(item.machine.state, 'live'); assert.equal(item.local.commits, Number(git('rev-list', '--count', 'HEAD', '--not', '--remotes=origin')));
    await shot('live-list'); await page.evaluate(index => pullView.select(index), index); await press('Enter'); await page.waitForFunction(() => pullView.mode === 'diff');
    const files = await page.evaluate(() => pullView.opened.files.map(({path, local}) => ({path, local}))), wanted = git('-c', 'core.quotepath=false', 'diff', '--name-only', git('merge-base', 'HEAD', 'origin/' + item.base), 'HEAD').split('\n').filter(Boolean);
    assert.deepEqual(files.filter(file => !file.local || file.local === 'unpushed').map(file => file.path), wanted, 'the committed files match git');
    const loose = files.findIndex(file => file.local === 'uncommitted');
    for (const view of ['1', '2', '3']) { await press('g', view); if (loose >= 0) await page.evaluate(f => pullView.file(f, true), loose); await shot('live-view-' + view); }
    await press('q', 'q');
    helper.kill(); await new Promise(resolve => setTimeout(resolve, 200)); const old = new Date(Date.now() - 3 * 3600000); fs.utimesSync(report, old, old);
    await open('A'); assert.match(await page.locator('.pulls-machine').first().innerText(), /machine asleep · last known diff, 3h ago/); await shot('asleep');
    await press('Enter'); await page.waitForFunction(() => pullView.mode === 'diff', null, {timeout:5000}); await press('q', 'q');
    await open('C'); assert.equal(await page.evaluate(() => pullView.items.length), items.length); assert.match(await page.locator('.pulls-remark').innerText(), /1 crew thread has not reported/); await shot('captain'); await press('q');
    fs.rmSync(report); await open('B'); assert.match(await page.locator('.pulls-remark').innerText(), /No work machine has reported/); await press('q');
    assert.deepEqual([git('status', '--porcelain=v2', '--branch'), git('worktree', 'list')], before, 'the checkout did not change'); assert.deepEqual(errors, []);
    console.log('PASS work machine: ' + items.length + ' branches, ' + files.length + ' files match git, asleep, Captain, no report, checkout untouched · saved diff ' + Math.round(size / 1024) + ' KB');
  } finally { await browser.close(); helper.kill(); host.kill(); issuer.close(); fs.rmSync(data, {recursive:true, force:true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
