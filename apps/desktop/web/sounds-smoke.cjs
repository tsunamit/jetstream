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
      const entry = {sound:this.src.split('/').at(-1), volume:this.volume, started:false}; played.push(entry); window.openAtPlay = thread?.id; window.titleAtPlay = $('picker-title').textContent;
      return play.call(this).then(() => { entry.started = true; }, error => { entry.cut = error.name === 'AbortError'; throw error; });
    };
  });
}
async function check(name, page, restart) {
  const errors = [];
  const watch = () => { page.setDefaultTimeout(8000); page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (['error', 'warning'].includes(message.type()) && /sound|media|security policy/i.test(message.text())) errors.push(message.text()); }); };
  const press = async keys => { await page.locator('#conversation').focus(); for (const key of keys.split(' ')) await page.keyboard.press(key); };
  const heard = async (expected, message, volume = 1) => {
    await page.waitForTimeout(250);
    assert.deepEqual(await page.evaluate(() => played.splice(0).filter(entry => !entry.cut)), expected.map(sound => ({sound:sound + '.wav', volume, started:true})), name + ': ' + message);
  };
  const settings = async () => { await (async()=>{ if (await page.evaluate(() => innerWidth <= 600)) await page.locator('#toggle-sidebar').click(); await page.locator('#workspace-actions > summary').click(); })(); await page.locator('#open-settings').click(); await page.locator('#app-settings[open]').waitFor(); await page.waitForTimeout(250); await page.evaluate(() => played.splice(0)); };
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
  await press('Space h'); await page.waitForFunction(() => picker.open && !pickerLoading); await heard(['lift'], 'opening Marks plays Lift'); await page.keyboard.press('j'); await page.keyboard.press('Enter');
  await page.waitForTimeout(250); assert.deepEqual(await page.evaluate(() => played.map(entry => entry.sound)), ['flick.wav'], name + ': the close sound is never requested when a mark opens');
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
  await page.evaluate(() => showPicker('views')); await page.waitForFunction(() => picker.open && !pickerLoading); await heard(['lift'], 'opening the View stack plays Lift'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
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
  await checkMenus(name, page, {press, heard, ids});
  await checkNotifications(name, page, {heard, ids});

  await settings();
  assert.deepEqual(await page.locator('.sound-row select').evaluateAll(nodes => nodes.map(node => [node.id, node.value, [...node.options].map(option => option.text).join(' ')])), [['sound-mark', 'tap', 'None Tap Flick Bump Flashstep 1 Flashstep 2 Flashstep 3 Biwa Kunai Chutter Lift Settle Chime'], ['sound-markSwitch', 'flick', 'None Tap Flick Bump Flashstep 1 Flashstep 2 Flashstep 3 Biwa Kunai Chutter Lift Settle Chime'], ['sound-jumpEnd', 'bump', 'None Tap Flick Bump Flashstep 1 Flashstep 2 Flashstep 3 Biwa Kunai Chutter Lift Settle Chime'], ['sound-menuOpen', 'lift', 'None Tap Flick Bump Flashstep 1 Flashstep 2 Flashstep 3 Biwa Kunai Chutter Lift Settle Chime'], ['sound-menuClose', 'settle', 'None Tap Flick Bump Flashstep 1 Flashstep 2 Flashstep 3 Biwa Kunai Chutter Lift Settle Chime'], ['sound-notification', 'chime', 'None Tap Flick Bump Flashstep 1 Flashstep 2 Flashstep 3 Biwa Kunai Chutter Lift Settle Chime']]);
  if (shots) { fs.mkdirSync(shots, {recursive:true}); await page.locator('#sound-actions').scrollIntoViewIfNeeded(); await page.screenshot({path:path.join(shots, 'sound-settings-' + name + '.png')}); }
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
  await press('Space h'); await heard(['lift'], 'opening a menu uses the volume', .5); await page.keyboard.press('Escape'); await heard(['settle'], 'closing a menu uses the volume', .5);
  await page.evaluate(() => setMarks([])); await press('Space a'); await heard(['tap'], 'marking uses the volume', .5);
  await visit(ids[1]); await press('Space a'); await heard(['tap'], 'marking again uses the volume', .5);
  await settings();
  await page.locator('#sound-mark').selectOption('flick'); await page.locator('#sound-markSwitch').selectOption('none');
  assert.equal(await page.locator('.sound-row button').nth(1).isDisabled(), true, 'None has nothing to preview');
  await page.keyboard.press('Escape');
  await press('Space 1'); await heard([], 'None is silent');
  await press('Control+o'); await heard([], 'None is silent when going back');

  page = await restart(); watch(); await ready(page); await checkStartup(name, page);
  await settings();
  assert.deepEqual(await page.locator('.sound-row select').evaluateAll(nodes => nodes.map(node => node.value)), ['flick', 'none', 'bump', 'lift', 'settle', 'chime'], name + ': choices survive a restart');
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
async function checkMenus(name, page, {press, heard, ids}) {
  const key = value => page.keyboard.press(value), sidebar = page.locator('#workspace-actions > summary'), chat = page.locator('#chat-actions > summary');
  const loaded = () => page.waitForFunction(() => picker.open && !pickerLoading), titleAtPlay = () => page.evaluate(() => titleAtPlay);
  await page.evaluate(() => played.splice(0));
  for (const collection of ['commands', 'centralSearch', 'threads', 'captains', 'views', 'running', 'needs', 'pins']) {
    await page.locator('#conversation').focus(); await page.evaluate(collection => { showPicker(collection); }, collection); await loaded();
    await heard(['lift'], 'opening ' + collection + ' plays Lift once');
    await page.evaluate(() => renderPicker()); await heard([], 'redrawing ' + collection + ' is silent');
    while (await page.evaluate(() => picker.open)) await key('Escape');
    await heard(['settle'], 'Esc plays Settle once');
  }
  await page.evaluate(() => { picker.close(); $('workspace-actions').open = false; treeMenu.finish(null); workTree.render(); }); await heard([], 'closing closed menus is silent');
  await press('Space h'); await loaded(); assert.equal(await titleAtPlay(), 'Marks', name + ': the last menu was Marks'); await heard(['lift'], 'Marks opens');
  await key('Control+PageDown'); await loaded(); assert.equal(await titleAtPlay(), 'Marks', name + ': the sound is requested before the next picker is drawn'); await heard(['lift'], 'moving to another picker plays only Lift');
  await page.evaluate(() => showPicker(collection)); await heard([], 'choosing the picker already shown is silent');
  await page.locator('#close-picker').click(); await page.evaluate(() => picker.close()); await heard(['settle'], 'the Close button plays Settle');
  const other = await page.evaluate(ids => ids.find(id => id !== thread.id), ids), before = await page.evaluate(() => thread.id);
  await press('Space r t'); await loaded(); await heard(['lift'], 'Recent opens');
  await page.evaluate(id => { selected = matches.findIndex(item => item.threadId === id); }, other); await key('Enter');
  await heard(['settle'], 'opening a thread with no sound of its own plays Settle'); assert.deepEqual(await page.evaluate(() => [thread.id, openAtPlay]), [other, before], name + ': the close sound is requested before the thread is drawn');
  await press('Space 1'); await press('Space 2'); await page.evaluate(id => openThread(knownContext(id), {focus:'conversation'}), other); await page.waitForTimeout(250); await page.evaluate(() => played.splice(0));
  await press('Space p p'); await loaded(); await heard(['lift'], 'Commands opens');
  await page.locator('#picker-search').fill('pins'); await page.evaluate(() => { selected = matches.findIndex(item => item.id === 'pins'); }); await key('Enter'); await loaded();
  await heard(['lift'], 'a command that opens another menu plays only Lift'); await key('Escape'); await heard(['settle'], 'and Esc plays Settle');

  await sidebar.click(); await heard(['lift'], 'clicking the sidebar menu plays Lift');
  await sidebar.click(); await heard(['settle'], 'clicking it again plays Settle');
  await sidebar.click(); await heard(['lift'], 'it opens again'); await key('Escape'); await heard(['settle'], 'Esc closes the sidebar menu');
  await sidebar.click(); await heard(['lift'], 'it opens again'); await page.locator('#transcript').click({position:{x:5, y:5}}); await heard(['settle'], 'clicking outside plays Settle');
  await sidebar.click(); await heard(['lift'], 'it opens again'); await chat.click({delay:120}); assert.equal(await page.evaluate(() => $('chat-actions').open && !$('workspace-actions').open), true);
  await heard(['lift'], 'clicking from one menu to another plays only Lift');
  await page.locator('#find').click({delay:120}); await loaded(); await heard(['lift'], 'clicking Find with a menu open plays only Lift'); await page.waitForTimeout(50);
  while (await page.evaluate(() => picker.open)) await key('Escape');
  await heard(['settle'], 'closing Search plays Settle');
  await sidebar.click(); await heard(['lift'], 'it opens again'); await page.locator('#help').click(); await heard(['settle'], 'a menu item that opens a dialog plays Settle'); await key('Escape'); await heard([], 'closing a dialog is silent');
  await sidebar.click(); await heard(['lift'], 'it opens again'); await page.locator('#refresh').hover(); await page.mouse.down(); await heard([], 'a press on a button waits'); await page.mouse.up(); await heard(['settle'], 'and the release plays Settle once');

  await page.locator('.message-menu').last().click(); await heard(['lift'], 'the message menu plays Lift'); await key('Escape'); await heard(['settle'], 'and Esc plays Settle');
  await page.evaluate(() => workTree.refresh(true));
  const row = page.locator('#threads button[data-id="' + ids[0] + '"]');
  await row.click({button:'right'}); await heard(['lift'], 'right-clicking a thread plays Lift');
  await page.mouse.click(2, 2); assert.equal(await page.evaluate(() => treeMenu.dialog.open), false); await heard(['settle'], 'clicking outside plays Settle');
  await row.click({button:'right'}); await heard(['lift'], 'it opens again'); await page.locator('#tree-menu-query').fill('Change sort'); await key('Enter'); await page.locator('#tree-menu-title', {hasText:'Sort threads'}).waitFor();
  await heard(['lift'], 'opening its Sort menu plays only Lift'); await key('Escape'); await heard(['settle'], 'and Esc plays Settle');
  const boardReady = () => page.waitForFunction(() => workActivity.dialog.open && workActivity.tasks && !workActivity.loading);
  await press('Space k'); await boardReady(); await heard(['lift'], 'opening the task board plays Lift');
  await key('j'); await key('L'); await key('u'); await heard([], 'moving on the task board is silent');
  await key('q'); await heard(['settle'], 'closing the task board plays Settle');
  await press('Space k'); await boardReady(); await heard(['lift'], 'the task board opens again');
  const from = await page.evaluate(() => thread.id);
  await page.evaluate(() => { const column = workActivity.groups.findIndex(items => items.some(item => item.id !== thread.id)); workActivity.select(column, workActivity.groups[column].findIndex(item => item.id !== thread.id)); });
  await key('Enter'); await heard(['settle'], 'opening a thread from the task board plays Settle'); assert.equal(await page.evaluate(() => openAtPlay), from, name + ': the close sound is requested before the board draws the thread');
  await page.evaluate(id => openThread(knownContext(id), {focus:'conversation'}), ids[0]); await page.waitForTimeout(250); await page.evaluate(() => played.splice(0));
  await page.evaluate(() => { newThread.open('thread'); }); await page.waitForFunction(() => newThread.ready); await heard([], 'a new-thread draft is silent');
  await page.locator('#create-fields [data-field=project]').click(); await heard(['lift'], 'draft options play Lift'); await key('Escape'); await heard(['settle'], 'and Esc plays Settle');
  await page.evaluate(() => newThread.close(true)); await page.waitForTimeout(100); await page.evaluate(() => played.splice(0));

  for (const value of ['Escape', 'Space h', 'Escape', 'Space h', 'Escape']) for (const part of value.split(' ')) await key(part);
  await page.evaluate(() => { for (let i = 0; i < 3; i++) { showPicker('pins'); picker.close(); } }); await page.waitForTimeout(250);
  assert.equal((await page.evaluate(() => played.splice(0).filter(entry => !entry.cut))).at(-1).sound, 'settle.wav', name + ': rapid open and close ends on Settle');

  await page.evaluate(() => { for (const [action, value] of [['markSwitch', 'none'], ['menuOpen', 'none']]) { $('sound-' + action).value = value; $('sound-' + action).onchange(); } });
  await press('Space h'); await loaded(); await heard([], 'None is silent when opening'); await key('Control+PageDown'); await loaded(); await heard([], 'None is silent between menus');
  await key('Control+PageUp'); await loaded(); await page.evaluate(() => { selected = pins.findIndex(id => id !== thread.id); }); await key('Enter'); await heard(['settle'], 'a choice whose own sound is None plays Settle');
  await page.evaluate(() => { for (const [action, {sound}] of Object.entries(Sounds.actions)) { $('sound-' + action).value = sound; $('sound-' + action).onchange(); } });
  await page.evaluate(() => { $('sound-menuClose').value = 'none'; $('sound-menuClose').onchange(); });
  await press('Space h'); await loaded(); await key('Escape'); await heard(['lift'], 'None is silent when closing');
  await page.evaluate(() => { for (const [action, {sound}] of Object.entries(Sounds.actions)) { $('sound-' + action).value = sound; $('sound-' + action).onchange(); } });
}
async function checkNotifications(name, page, {heard, ids}) {
  const [open, other, asking] = await page.evaluate(ids => {
    const rows = [...workTree.state.data.threads, ...workTree.state.data.captains].filter(item => !item.archived && !item.parentId);
    window.fixture = {...workTree.state.data, threads:[], captains:[], ...structuredClone({threads:workTree.state.data.threads, captains:workTree.state.data.captains})};
    for (const item of [...fixture.threads, ...fixture.captains]) Object.assign(item, {status:'idle', needsYou:false, ask:null, hasUnreads:false, queuedAt:null});
    window.original = {workspace:client.workspace, content:client.content, focus:document.hasFocus}; window.failing = false; window.focused = true;
    client.workspace = async () => { if (failing) throw Error('Offline'); return structuredClone(fixture); };
    client.content = async (id, ...rest) => { await new Promise(resolve => setTimeout(resolve, 20)); return original.content(id, ...rest); };
    document.hasFocus = () => focused;
    window.fixtureRow = id => [...fixture.threads, ...fixture.captains].find(item => item.id === id);
    window.crewIds = fixture.threads.filter(item => item.parentId).map(item => item.id);
    window.poll = async changes => { for (const [id, change] of Object.entries(changes)) Object.assign(fixtureRow(id), change, {lastActivityAt:new Date().toISOString()}); await workTree.refresh(true).catch(() => {}); };
    return [thread.id, ...rows.map(item => item.id).filter(id => id !== thread.id)];
  }, ids);
  const poll = changes => page.evaluate(changes => poll(changes), changes);
  const again = () => page.evaluate(() => { notifications.clear(); notifications.soundedAt = 0; });
  const finish = async (...targets) => { await again(); await poll(Object.fromEntries(targets.map(id => [id, {status:'working'}]))); await poll(Object.fromEntries(targets.map(id => [id, {status:'idle'}]))); };
  const banners = async count => assert.equal(await page.evaluate(() => notifications.toasts.length), count, name + ': ' + count + ' banners');
  await poll({}); await page.waitForTimeout(100); await again(); await page.evaluate(() => played.splice(0));

  await finish(other); await heard(['chime'], 'a finished chat plays Chime with its banner'); await banners(1);
  await poll({}); await heard([], 'the next refresh does not repeat it');
  await again(); await poll({[other]:{status:'failed'}}); await heard(['chime'], 'a failed chat plays Chime');
  await poll({[other]:{status:'idle'}}); await again(); await poll({[asking]:{status:'idle', needsYou:true, ask:{key:'one', text:'Ship it?'}}}); await heard(['chime'], 'a chat that needs you plays Chime');
  await poll({}); await heard([], 'an ask still waiting is silent'); await poll({[asking]:{needsYou:false, ask:null}});
  const many = await page.evaluate(skip => fixture.threads.map(item => item.id).filter(id => !skip.includes(id)).slice(0, 3), [open, asking]); assert(many.length > 1);
  await finish(...many); await heard(['chime'], 'several together play once'); await banners(many.length);
  await finish(open); await heard([], 'the open chat in a focused window is silent'); await banners(0);
  await page.evaluate(() => { focused = false; }); await finish(open); await heard(['chime'], 'the open chat plays when the window is not focused'); await page.evaluate(() => { focused = true; });

  await again(); await poll({[other]:{status:'working'}}); await page.evaluate(() => { failing = true; }); await poll({}); await page.evaluate(() => { failing = false; });
  await poll({[other]:{status:'idle'}}); await heard([], 'catching up after a failed refresh is silent'); await banners(1);
  await finish(other); await heard(['chime'], 'and the next one plays');
  await again(); await poll({[other]:{status:'working'}});
  await page.evaluate(async other => {
    Object.assign(fixtureRow(other), {status:'idle', lastActivityAt:new Date().toISOString()});
    workTree.state.updated -= 61000; document.dispatchEvent(new Event('visibilitychange')); await workTree.busy;
  }, other);
  await heard([], 'coming back to a hidden window is silent'); await banners(1);
  await again(); await poll({[other]:{status:'working'}});
  await page.evaluate(other => {
    const now = Date.now(), {title} = fixtureRow(other);
    for (const item of notifications.log.items) item.foundAt -= 130000;
    notifications.log.merge(JSON.stringify({items:[{id:'tab:1:' + other, threadId:other, kind:'done', title, at:now + 1, foundAt:now + 1, seen:false}]}));
  }, other);
  await page.waitForTimeout(5); await poll({[other]:{status:'idle'}}); await heard([], 'a finish another tab already announced is silent');

  await page.evaluate(() => $('notification-banners').click()); await finish(other); await heard([], 'turning banners off mutes it'); await page.evaluate(() => $('notification-banners').click());
  const crew = await page.evaluate(open => crewIds.find(id => id !== open), open);
  assert(crew, 'the demo has a crew thread');
  await page.evaluate(() => $('notification-crew').click()); await finish(crew); await heard([], 'turning crew banners off mutes crew threads'); await page.evaluate(() => $('notification-crew').click());
  await finish(crew); await heard(['chime'], 'crew threads play when their banners are on');

  const choose = value => page.evaluate(value => { $('sound-notification').value = value; $('sound-notification').onchange(); }, value);
  await choose('none'); await finish(other); await heard([], 'None is silent'); await banners(1);
  await choose('flick');
  assert.deepEqual(await page.evaluate(async () => {
    const elements = [], play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function() { elements.push(this); return play.call(this); };
    Sounds.play('markSwitch'); Sounds.play('notification'); await new Promise(resolve => setTimeout(resolve, 30));
    HTMLMediaElement.prototype.play = play;
    return [elements.length, elements[0] !== elements[1], elements.map(element => element.paused && !element.ended)];
  }), [2, true, [false, false]], name + ': a notification leaves the same sound playing for a switch');
  await heard(['flick', 'flick'], 'and both are heard');
  await page.evaluate(() => { Sounds.play('menuClose'); Sounds.play('notification'); }); await heard(['settle', 'flick'], 'a notification does not cut off a menu closing');
  await choose('chime'); await page.waitForFunction(() => !preferences.saving);
  await page.evaluate(() => { $('sound-volume').value = 40; $('sound-volume').oninput(); }); await finish(other); await heard(['chime'], 'it follows the volume', .4);
  await page.evaluate(() => { $('sound-volume').value = 100; $('sound-volume').oninput(); });
  await page.evaluate(async () => { client.workspace = original.workspace; client.content = original.content; document.hasFocus = original.focus; await workTree.refresh(true); notifications.clear(); });
  await page.waitForTimeout(250); await page.evaluate(() => played.splice(0));
}
async function checkStartup(name, page) {
  await page.addInitScript(() => { window.startupSounds = []; const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function() { startupSounds.push(this.src); return play.call(this); }; });
  await page.reload(); await ready(page); await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => startupSounds), [], name + ': startup is silent');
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
  await page.evaluate(() => $('open-settings').click());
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
    const launchApp = async () => { app = await _electron.launch({cwd:root, env:{...process.env, HOME:macData}, args:['.', '--demo', '--disable-gpu', '--user-data-dir=' + macData]}); return app.firstWindow(); };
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
    console.log('PASS sound effects on Mac and web: mark, switch, menus, notifications, Marks list, back and forward, preview, None, volume, repeats and restart');
  } finally {
    await browser?.close(); await app?.close(); host.kill();
    for (const directory of [macData, webData, webProfile]) fs.rmSync(directory, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
