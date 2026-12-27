'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium, _electron} = require('playwright-core');

const root = path.resolve(__dirname, '..'), shots = process.argv[2];
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => fs.existsSync(file));
const port = 6100 + Math.floor(Math.random() * 200), base = 'http://127.0.0.1:' + port + '/';

async function ready(page) {
  await page.waitForFunction(() => typeof Sounds !== 'undefined' && typeof keyReady !== 'undefined' && keyReady && thread && !$('pins').hidden);
  await page.evaluate(() => {
    window.played = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function() {
      const entry = {sound:this.src.split('/').at(-1), volume:this.volume, started:false}; played.push(entry); window.openAtPlay = thread?.id;
      return play.call(this).then(() => { entry.started = true; });
    };
  });
}
async function check(name, page, restart) {
  const errors = [];
  const watch = () => { page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (['error', 'warning'].includes(message.type()) && /sound|media|security policy/i.test(message.text())) errors.push(message.text()); }); };
  const press = async keys => { await page.locator('#conversation').focus(); for (const key of keys.split(' ')) await page.keyboard.press(key); };
  const heard = async (expected, message, volume = 1) => {
    await page.waitForTimeout(250);
    assert.deepEqual(await page.evaluate(() => played.splice(0)), expected.map(sound => ({sound:sound + '.wav', volume, started:true})), name + ': ' + message);
  };
  const settings = async () => { await (async()=>{ if (await page.evaluate(() => innerWidth <= 600)) await page.locator('#toggle-sidebar').click(); await page.locator('#workspace-actions > summary').click(); })(); await page.locator('#open-settings').click(); await page.locator('#app-settings[open]').waitFor(); };
  const visit = id => page.evaluate(async id => { catalog ??= await client.activity(); await openThread(knownContext(id), {focus:'conversation'}); }, id);

  watch(); await ready(page);
  const ids = await page.evaluate(() => [...document.querySelectorAll('#threads button')].map(row => row.dataset.id).slice(0, 2));
  await page.evaluate(() => setMarks([]));
  await visit(ids[0]); await heard([], 'opening a thread normally is silent');
  await press('Space a'); await heard(['tap'], 'marking plays Tap');
  await press('Space a'); await heard([], 'marking again is silent');
  await visit(ids[1]); await press('Space a'); await heard(['tap'], 'marking a second thread plays Tap');
  await press('Space 1'); await heard(['flick'], 'switching plays Flick'); assert.equal(await page.evaluate(() => thread.id), ids[0]);
  assert.equal(await page.evaluate(() => openAtPlay), ids[1], name + ': the switch sound is requested before the marked thread is drawn');
  await press('Space 1'); await heard([], 'switching to the open thread is silent');
  await press('Space 4'); await heard([], 'an empty mark is silent');
  await press('Space h'); await page.waitForFunction(() => picker.open && !pickerLoading); await page.keyboard.press('j'); await page.keyboard.press('Enter');
  await heard(['flick'], 'opening from the Marks list plays Flick'); assert.equal(await page.evaluate(() => thread.id), ids[1]);
  for (const key of ['1', '2', '1', '2']) await press('Space ' + key);
  await page.waitForTimeout(250);
  assert.deepEqual(await page.evaluate(() => played.splice(0).map(entry => entry.sound)), Array(4).fill('flick.wav'), name + ': every rapid switch restarts the sound');
  assert.equal(await page.evaluate(() => thread.id), ids[1]);

  const toasted = async text => assert.deepEqual(await page.evaluate(() => [$('toast').matches(':popover-open'), $('toast').textContent]), [true, text], name + ': ' + text);
  const at = () => page.evaluate(() => [thread.id, historyIndex]);
  const end = await page.evaluate(() => historyIndex);
  await press('Control+o'); await heard(['flick'], 'going back plays Flick'); assert.deepEqual(await at(), [ids[0], end - 1]);
  assert.equal(await page.evaluate(() => openAtPlay), ids[1], name + ': the sound is requested before going back draws the thread');
  await press('Control+i'); await heard(['flick'], 'going forward plays Flick'); assert.deepEqual(await at(), [ids[1], end]);
  await press('Control+i'); await heard(['bump'], 'going forward at the end plays Bump'); await toasted('Nothing newer to jump to'); assert.deepEqual(await at(), [ids[1], end]);
  await press('Control+o Control+i Control+o Control+i'); await page.waitForTimeout(250);
  assert.deepEqual(await page.evaluate(() => played.splice(0).map(entry => entry.sound)), Array(4).fill('flick.wav'), name + ': every rapid jump restarts the sound');
  await page.evaluate(() => showPicker('views')); await page.waitForFunction(() => picker.open && !pickerLoading); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await heard(['flick'], 'opening from the View stack plays Flick'); assert.deepEqual(await at(), [ids[0], end - 1]);
  await press('Control+i'); await heard(['flick'], 'returning plays Flick');
  await page.evaluate(() => openThread(thread, {target:[...$('entries').children].find(node => node.dataset.messageId).dataset.messageId, focus:'conversation'}));
  await press('Control+o'); await heard(['flick'], 'a jump within the same thread plays Flick'); assert.deepEqual(await at(), [ids[1], end]);
  await page.evaluate(() => openReference({kind:'file', threadId:thread.id, label:'File'})); await page.keyboard.press('Escape');
  await page.waitForFunction(() => !referenceDialog); await heard([], 'closing a file is silent');
  await page.evaluate(() => traverseHistory(-historyIndex)); await press('Control+o'); await heard(['bump'], 'going back at the start plays Bump'); await toasted('Nothing older to jump to');
  if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'jump-end-' + name + '.png')}); }
  const motion = () => page.evaluate(async () => {
    const node = $('toast'), sample = () => { const style = getComputedStyle(node); return {opacity:Number(style.opacity), x:new DOMMatrix(style.transform).e, shown:style.display !== 'none'}; };
    const settle = () => Promise.all(node.getAnimations().map(animation => animation.finished.catch(() => {})));
    node.hidePopover(); await settle(); const hidden = sample();
    jumpHistory(-1); const start = sample(); await settle(); const open = sample();
    jumpHistory(-1); const repeat = sample(), moving = node.getAnimations().length;
    node.hidePopover(); const leaving = sample(); await settle(); return {hidden, start, open, repeat, moving, leaving, gone:sample().shown};
  });
  const rest = {opacity:1, x:0, shown:true};
  for (const reducedMotion of ['no-preference', 'reduce']) {
    await page.emulateMedia({reducedMotion}); const seen = await motion();
    assert.equal(seen.hidden.shown, false); assert.deepEqual(seen.start, {opacity:0, x:reducedMotion === 'reduce' ? 0 : 12, shown:true}, name + ': the toast enters, ' + reducedMotion);
    assert.deepEqual([seen.open, seen.repeat, seen.moving], [rest, rest, 0], name + ': a repeat press keeps the toast still');
    assert.deepEqual([seen.leaving, seen.gone], [rest, false], name + ': the toast stays drawn while it fades out');
  }
  await page.emulateMedia({reducedMotion:null}); await page.waitForTimeout(250); await page.evaluate(() => played.splice(0));
  await page.evaluate(end => traverseHistory(end - historyIndex), end);

  await settings();
  assert.deepEqual(await page.locator('.sound-row select').evaluateAll(nodes => nodes.map(node => [node.id, node.value, [...node.options].map(option => option.text).join(' ')])), [['sound-mark', 'tap', 'None Tap Flick Bump Flashstep 1 Flashstep 2 Flashstep 3 Biwa Straight Chutter'], ['sound-markSwitch', 'flick', 'None Tap Flick Bump Flashstep 1 Flashstep 2 Flashstep 3 Biwa Straight Chutter'], ['sound-jumpEnd', 'bump', 'None Tap Flick Bump Flashstep 1 Flashstep 2 Flashstep 3 Biwa Straight Chutter']]);
  if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.screenshot({path:path.join(shots, 'sound-settings-' + name + '.png')}); }
  await page.locator('.sound-row button').first().click(); await heard(['tap'], 'Preview plays the selected sound');
  const volume = () => page.evaluate(() => [Number($('sound-volume').value), $('sound-volume-level').textContent, localStorage.getItem(Sounds.volumeKey)]);
  assert.deepEqual(await volume(), [100, '100%', null], name + ': volume starts at 100%');
  await page.locator('#sound-volume').focus();
  await page.keyboard.press('ArrowLeft'); await heard(['tap'], 'an arrow key plays the new level', .95);
  await page.keyboard.press('Home'); await heard(['tap'], '0% mutes', 0); assert.deepEqual(await volume(), [0, '0%', '0']);
  await page.locator('.sound-row button').first().click(); await heard(['tap'], 'Preview is muted at 0%', 0);
  const track = await page.locator('#sound-volume').boundingBox();
  await page.mouse.move(track.x + track.width * .2, track.y + track.height / 2); await page.mouse.down();
  await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2, {steps:5}); await heard([], 'dragging is silent');
  await page.mouse.up(); await heard(['tap'], 'releasing the slider plays the new level', .5); assert.deepEqual(await volume(), [50, '50%', '50']);
  if (shots) await page.screenshot({path:path.join(shots, 'sound-volume-' + name + '.png')});
  await page.locator('.sound-row button').nth(1).click(); await heard(['flick'], 'Preview uses the volume', .5);
  await page.keyboard.press('Escape');
  await press('Space 1'); await heard(['flick'], 'switching uses the volume', .5);
  await press('Control+o'); await heard(['flick'], 'going back uses the volume', .5);
  await press('Control+i'); await heard(['flick'], 'going forward uses the volume', .5);
  await page.evaluate(() => setMarks([])); await press('Space a'); await heard(['tap'], 'marking uses the volume', .5);
  await visit(ids[1]); await press('Space a'); await heard(['tap'], 'marking again uses the volume', .5);
  await settings();
  await page.locator('#sound-mark').selectOption('flick'); await page.locator('#sound-markSwitch').selectOption('none');
  assert.equal(await page.locator('.sound-row button').nth(1).isDisabled(), true, 'None has nothing to preview');
  await page.keyboard.press('Escape');
  await press('Space 1'); await heard([], 'None is silent');
  await press('Control+o'); await heard([], 'None is silent when going back');

  page = await restart(); watch(); await ready(page);
  await settings();
  assert.deepEqual(await page.locator('.sound-row select').evaluateAll(nodes => nodes.map(node => node.value)), ['flick', 'none', 'bump'], name + ': choices survive a restart');
  assert.deepEqual(await page.evaluate(() => [$('sound-volume').value, $('sound-volume-level').textContent]), ['50', '50%'], name + ': volume survives a restart');
  await page.keyboard.press('Escape');
  await page.evaluate(() => setMarks([])); await visit(ids[1]); await press('Space a'); await heard(['flick'], 'the saved mark sound plays after a restart', .5);
  await visit(ids[0]); await press('Space 1'); await heard([], 'saved None stays silent after a restart'); assert.equal(await page.evaluate(() => thread.id), ids[1]);
  await page.setViewportSize({width:390, height:760}).catch(() => {});
  if (name === 'web') {
    await settings(); await page.locator('#sound-actions').scrollIntoViewIfNeeded();
    assert.equal(await page.evaluate(() => $('app-settings').scrollWidth <= $('app-settings').clientWidth), true, 'settings fit a narrow window');
    if (shots) await page.screenshot({path:path.join(shots, 'sound-settings-narrow.png')});
  }
  assert.deepEqual(errors, []);
}
async function checkLockedVolume(context) {
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(HTMLMediaElement.prototype, 'volume', {get:() => 1, set() {}});
    window.gains = [];
    const createGain = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function() { const gain = createGain.call(this); gains.push(gain); return gain; };
  });
  await page.goto(base); await ready(page);
  await page.locator('#workspace-actions > summary').click(); await page.locator('#open-settings').click();
  const levels = async () => { await page.waitForTimeout(250); return page.evaluate(() => [played.splice(0).map(entry => entry.started), gains.map(gain => [gain.gain.value, gain.context.state])]); };
  await page.locator('#sound-volume').focus();
  await page.keyboard.press('End'); assert.deepEqual(await levels(), [[true], []], 'a locked volume needs no gain at 100%');
  await page.keyboard.press('Home'); assert.deepEqual(await levels(), [[true], [[0, 'running']]], 'a locked volume is silent at 0%');
  await page.keyboard.press('ArrowRight'); assert.deepEqual((await levels())[1].map(([level, state]) => [level.toFixed(2), state]), [['0.05', 'running']], 'a locked volume follows the slider');
  await page.close();
}
(async () => {
  assert(executablePath, 'Set CHROMIUM_PATH to a Chromium binary.');
  const [macData, webData, webProfile] = ['mac', 'web', 'browser'].map(name => fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-sounds-' + name + '-')));
  const host = spawn(process.execPath, [path.join(__dirname, 'server.cjs'), '--port=' + port, '--data=' + webData, '--demo'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, CAPY_API_KEY:''}});
  let app, browser;
  try {
    const launchApp = async () => { app = await _electron.launch({cwd:root, args:['.', '--demo', '--disable-gpu', '--user-data-dir=' + macData]}); return app.firstWindow(); };
    await check('mac', await launchApp(), async () => { await app.close(); return launchApp(); });
    await app.close(); app = null;

    for (let tries = 0; ; tries++) {
      try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
      assert(tries < 100, 'Web host did not start.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const part = await fetch(base + 'sounds/tap.wav', {headers:{Range:'bytes=0-1'}});
    assert.deepEqual([part.status, part.headers.get('content-type'), (await part.arrayBuffer()).byteLength], [206, 'audio/wav', 2], 'Safari can request part of a sound');
    assert.equal((await fetch(base + 'sounds/tap.wav', {headers:{Range:'bytes=999999-'}})).status, 416);
    assert.equal((await fetch(base + 'sounds/generate.cjs')).status, 404);
    const launchWeb = async () => {
      browser = await chromium.launchPersistentContext(webProfile, {executablePath, args:['--no-sandbox'], viewport:{width:1180, height:820}});
      const page = browser.pages()[0]; await page.goto(base); return page;
    };
    await check('web', await launchWeb(), async () => { await browser.close(); return launchWeb(); });
    await checkLockedVolume(browser);
    console.log('PASS sound effects on Mac and web: mark, switch, Marks list, back and forward, preview, None, volume, repeats and restart');
  } finally {
    await browser?.close(); await app?.close(); host.kill();
    for (const directory of [macData, webData, webProfile]) fs.rmSync(directory, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
