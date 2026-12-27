'use strict';
const {spawn, execFileSync} = require('node:child_process');
const fs = require('node:fs'), net = require('node:net'), os = require('node:os'), path = require('node:path');
const app = path.resolve(__dirname, '../../apps/desktop');
const {chromium} = require(path.join(app, 'node_modules/playwright-core'));
const clips = require('./clips.cjs');

const width = 1280, height = 720, scale = 1.5, font = 'iosevka-roomy';
const names = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
const out = path.resolve(process.argv.find(arg => arg.startsWith('--out='))?.slice(6) ?? path.join(__dirname, '../images'));
const executablePath = process.env.CHROMIUM_PATH || ['/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const named = {Ctrl:'Control', Esc:'Escape'};
const keyName = key => named[key] ?? (/^[A-Z]$/.test(key) ? 'Shift+' + key : key);

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer().on('error', reject);
    probe.listen(0, '127.0.0.1', () => { const {port} = probe.address(); probe.close(() => resolve(port)); });
  });
}

function controls(page, clip, captions) {
  const say = (label, keys = '', options = {}) => captions.push({at:Date.now(), label, keys, ...options, place:options.marks ? 'bottom:104px' : options.place ?? clip.place ?? 'bottom:190px'});
  const announce = async (label, keys, {lead = 500, marks, mark, place}) => {
    const open = marks && marks.indexOf(await page.evaluate(() => thread?.title)) + 1;
    say(label, keys, {marks, mark:open, place});
    await wait(lead);
    say(label, keys, {marks, mark, place, pressed:true});
    captions.push({...captions.at(-1), at:Date.now() + 260, pressed:false});
  };
  return {
    say:label => say(label),
    async keys(label, keys, options = {}) {
      await announce(label, keys, options);
      for (const key of (options.press ?? keys).split(' ')) { await page.keyboard.press(keyName(key)); await wait(options.gap ?? 90); }
    },
    async chord(label, keys, options = {}) {
      await announce(label, keys, options);
      await page.keyboard.press(keys.split(' ').map(keyName).join('+'));
    },
    async quiet(...keys) { for (const key of keys) await page.keyboard.press(keyName(key)); },
    async type(text, delay) { for (const character of text) { await page.keyboard.type(character); await wait(delay); } },
    picker:() => page.locator('#picker[open]').waitFor(),
    sees:text => page.waitForFunction(text => document.body.innerText.includes(text), text),
    at:id => page.waitForFunction(id => thread?.id === id && !messageBusy && messageState.started, id)
  };
}

async function drawCaptions(browser, captions, frames) {
  const page = await browser.newPage({viewport:{width, height}, deviceScaleFactor:scale});
  await page.goto('file://' + path.join(__dirname, 'overlay.html'));
  const fonts = [400, 700].map(weight => '@font-face{font-family:Demo;font-weight:' + weight + ';src:url(data:font/woff2;base64,' + fs.readFileSync(path.join(app, 'fonts/' + font + '-' + weight + '-normal.woff2')).toString('base64') + ')}');
  await page.addStyleTag({content:fonts.join('')});
  for (const [index, caption] of captions.entries()) {
    await page.evaluate(async caption => { show(caption); await document.fonts.ready; }, caption);
    caption.file = path.join(frames, 'caption-' + index + '.png');
    await page.screenshot({path:caption.file, omitBackground:true});
  }
}

function timeline(items, start, end, file) {
  const shown = items.filter((item, index) => (items[index + 1]?.at ?? end) > start && item.at < end);
  const lines = shown.map((item, index) => {
    const from = index ? item.at : start, to = shown[index + 1]?.at ?? end;
    return "file '" + item.file + "'\nduration " + Math.max(1, to - from) / 1000;
  });
  fs.writeFileSync(file, lines.join('\n') + "\nfile '" + shown.at(-1).file + "'\n");
}

function encode(name, clip, data, seconds) {
  const inputs = ['app', 'captions'].flatMap(list => ['-f', 'concat', '-safe', '0', '-i', path.join(data, list + '.txt')]);
  const layers = fps => '[0:v]fps=' + fps + ',scale=' + width * scale + ':' + height * scale + ',setsar=1[app];[1:v]fps=' + fps + ',format=rgba,setsar=1[captions];[app][captions]overlay=0:0';
  const run = (filter, file, ...options) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', filter, '-t', String(seconds), ...options, path.join(out, file)], {stdio:'inherit'});
  if (clip.video) run(layers(30) + ',format=yuv420p', name + '.mp4', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart');
  run(layers(20) + ',scale=' + width + ':-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', name + '.gif');
}

async function record(name) {
  const clip = clips[name], data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-demo-'));
  const bin = path.join(data, 'bin'), frames = path.join(data, 'frames');
  fs.mkdirSync(bin); fs.mkdirSync(frames);
  if (clip.timeout) fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({version:1, keymaps:{version:3, leader:'<Space>', timeout:clip.timeout, mappings:{}}}));
  fs.writeFileSync(path.join(bin, 'claude'), '#!' + process.execPath + "\nconsole.log(JSON.stringify({result:'Current session: 28% used · resets Dec 26 at 6pm (UTC)\\nCurrent week (all models): 41% used · resets Dec 30 at 9am (UTC)'}));", {mode:0o755});
  const port = await freePort(), base = 'http://127.0.0.1:' + port + '/';
  const host = spawn(process.execPath, ['-r', path.join(__dirname, 'sample-api.cjs'), path.join(app, 'web/server.cjs'), '--port=' + port, '--data=' + data, '--live'], {stdio:['ignore', 'ignore', 'inherit'], env:{...process.env, PATH:bin + path.delimiter + process.env.PATH, CAPY_API_KEY:'capy_' + 'x'.repeat(43)}});
  let browser;
  try {
    browser = await chromium.launch({executablePath, args:['--no-sandbox', '--force-device-scale-factor=' + scale]});
    for (let attempt = 0; ; attempt++) {
      try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
      if (attempt === 100) throw Error('The web host did not start.');
      await wait(100);
    }
    const context = await browser.newContext({viewport:{width, height}, deviceScaleFactor:scale, timezoneId:'America/Los_Angeles'}), page = await context.newPage(), errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await context.addInitScript(font => localStorage.setItem('jetstream.font', font), font);
    await page.goto(base);
    await page.waitForFunction(() => typeof workTree !== 'undefined' && keyReady && workTree.state.data.threads.length === 11);
    const captions = [], shots = [], control = controls(page, clip, captions);
    const visit = async id => {
      await page.evaluate(id => openThread(knownContext(id), {projectId:knownContext(id).projectId, focus:'conversation'}), id);
      await control.at(id); await wait(500);
    };
    await visit('orb142');
    for (const id of clip.marks ?? []) { await visit(id); await control.quiet('Space', 'a'); await wait(300); }
    for (const id of clip.visit ?? []) await visit(id);
    if (clip.open) await visit(clip.open);
    await clip.setup?.(control);
    await wait(clip.marks ? 5500 : 1500);

    const session = await context.newCDPSession(page);
    session.on('Page.screencastFrame', frame => {
      const file = path.join(frames, shots.length + '.png');
      fs.writeFileSync(file, Buffer.from(frame.data, 'base64'));
      shots.push({at:frame.metadata.timestamp * 1000, file});
      session.send('Page.screencastFrameAck', {sessionId:frame.sessionId}).catch(() => {});
    });
    await session.send('Page.startScreencast', {format:'png', maxWidth:width * scale, maxHeight:height * scale, everyNthFrame:1});
    await wait(300);
    const start = Date.now();
    await clip.run(control);
    const end = Date.now();
    await session.send('Page.stopScreencast');
    if (errors.length) throw Error(errors.join('\n'));

    await drawCaptions(browser, captions, frames);
    timeline(shots, start, end, path.join(data, 'app.txt'));
    timeline(captions, start, end, path.join(data, 'captions.txt'));
    encode(name, clip, data, (end - start) / 1000);
    console.log(name + ': ' + ((end - start) / 1000).toFixed(1) + 's, ' + Math.round(fs.statSync(path.join(out, name + '.gif')).size / 1024) + ' KB');
  } finally {
    await browser?.close(); host.kill(); fs.rmSync(data, {recursive:true, force:true});
  }
}

(async () => {
  const unknown = names.filter(name => !Object.hasOwn(clips, name));
  if (unknown.length) throw Error('Unknown clip: ' + unknown.join(', ') + '. Choose from ' + Object.keys(clips).join(', ') + '.');
  if (!executablePath) throw Error('Set CHROMIUM_PATH to a Chromium binary.');
  fs.mkdirSync(out, {recursive:true});
  for (const name of names.length ? names : Object.keys(clips)) {
    try { await record(name); } catch (error) { throw Error(name + ' was not recorded. ' + error.message, {cause:error}); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
