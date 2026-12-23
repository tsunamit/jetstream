'use strict';
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createHash, timingSafeEqual} = require('node:crypto');
const root = path.resolve(__dirname, '..');
const {Connection} = require('../connection.cjs');
const {capyProvider, validateKey} = require('../provider-capy.cjs');
const {ProviderSession, ProviderError, opaque} = require('../provider.cjs');
const {demo} = require('../demo.cjs');
const {download, saveName, Previews} = require('../media.cjs');
const WorkTree = require('../sidebar-state.js');
const Workspace = require('../workspace.cjs');
const {UserConfig} = require('../user-config.cjs');
const ConversationSettings = require('../conversation-settings.js');
const {watch} = require('../dev-watch.cjs');
const {build: buildBundles} = require('../dev-build.cjs');

const option = (name, fallback) => process.argv.find(arg => arg.startsWith('--' + name + '='))?.slice(name.length + 3) ?? fallback;
const host = option('host', process.env.JETSTREAM_WEB_HOST || '127.0.0.1');
const port = Number(option('port', process.env.JETSTREAM_WEB_PORT || 4310));
const dataDirectory = path.resolve(option('data', process.env.JETSTREAM_WEB_DATA || path.join(os.homedir(), '.config', 'jetstream-web')));
const live = process.argv.includes('--watch');
const demoFlag = process.argv.includes('--demo');
const mac = process.env.JETSTREAM_WEB_MAC === '1';
const token = option('token', process.env.JETSTREAM_WEB_TOKEN || '');
delete process.env.JETSTREAM_WEB_TOKEN;
const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
const explorer = process.argv.includes('--explorer');
const liveAllowed = !explorer && (loopback || token.length >= 24);
const environmentKey = liveAllowed ? process.env.CAPY_API_KEY ?? '' : '';
delete process.env.CAPY_API_KEY;
const liveRefused = 'Live mode needs an access token when the web host listens beyond localhost. Restart it with JETSTREAM_WEB_TOKEN (24+ characters).';

const provider = new ProviderSession();
const previews = new Previews();
const fixture = demo();
if (explorer) {
  const {threads,captains,activity} = fixture.activity();
  threads.find(t=>t.id==='t1').parentId='c1';
  const groups = [
    ['Release captain', ['Verify signing','Package arm64 build','Check rollback path','Publish release notes','Tag stable branch']],
    ['Editor', ['Restore cursor position','Fix block selection','Map leader keys','Trim trailing spaces','Align gutter','Test split resizing','Search across buffers']],
    ['Web client', ['Reconnect on wake','Cache font assets','Sync draft state','Polish empty states','Audit focus order','Compare touch targets','Restore tab history']],
    ['Transport', ['Retry queued requests','Batch read receipts','Stream tool updates','Keep socket alive','Cancel stale reads','Measure latency']],
    ['Design system', ['Contrast check','Review icons','Tune code blocks','Compare dark themes','Check zoom levels','Update snapshots']]
  ];
  for (const [i,[title,names]] of groups.entries()) {
    const parentId = i ? `group${i}` : 'c1';
    if (i) captains.push({id:parentId,projectId:'p1',code:`JET-C${i+2}`,title,status:'idle',isCaptain:true});
    names.forEach((name,j) => threads.push({
      id:`sample${i}-${j}`,projectId:'p1',parentId,code:`JET-${110+i*10+j}`,title:name,
      status:j===2?'working':'idle',needsYou:j===4 && i%2===1,hasUnreads:j===1
    }));
    names.forEach((name,j)=>activity.push({id:`event${i}-${j}`,threadId:`sample${i}-${j}`,
      title:name,kind:j===2?'running':'results',detail:`${title} · ${name}\n\nSample thread for keyboard navigation.`,minutes:i*10+j+1}));
  }
}
const attachments = new Map();
const creates = new Map();
const sends = new Map();
const sessionDrafts = new Map();
const clients = new Set();
let readController = new AbortController();
let transcriptController = new AbortController();
let workspaceRead, connection, userConfig, version = Date.now().toString(36);
let configWrite = Promise.resolve();

const broadcast = (event, data) => {
  const frame = 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
  for (const client of clients) client.write(frame);
};
const emitStream = batch => {
  for (const frame of batch.events) if (frame.event === 'transcript') for (const a of frame.data.attachments || []) attachments.set(batch.id + ':' + a.file.fileId, a.file);
  broadcast('stream', {...batch, context:provider.scope});
};
const treePath = () => path.join(dataDirectory, 'workspace-' + Workspace.scope(connection.key, connection.demo) + '.json');

function changed() {
  previews.reset(true);
  provider.stop();
  readController.abort(); readController = new AbortController();
  const generation = provider.generation + 1;
  const emit = batch => { if (provider.generation === generation) emitStream(batch); };
  provider.use(capyProvider({key:connection.key, mock:connection.demo, fixture, signal:() => readController.signal, transcriptSignal:() => transcriptController.signal, emit}), Workspace.scope(connection.key, connection.demo));
  creates.clear(); sends.clear(); workspaceRead = null; attachments.clear();
  return connection.status();
}

const operations = {
  providerInfo: () => provider.describe(),
  dev: () => { throw Error('Dev reload is a desktop feature. The web client reloads from the server.'); },
  conversationMetadata: id => { if (!opaque(id)) throw Error('Invalid conversation ID.'); return provider.call('metadata', id); },
  referenceContext: (kind, id) => provider.call('context', kind, id),
  threadReadState: async id => {
    if (!opaque(id)) throw Error('Invalid conversation ID.');
    const result = await provider.call('readState', id);
    if (result.id !== id || typeof result.hasUnreads !== 'boolean') throw Error('Read state unavailable.');
    return {id, hasUnreads:result.hasUnreads};
  },
  threadReceipt: async input => {
    if (!input || Object.keys(input).some(k => !['id','action','eventId'].includes(k)) || !opaque(input.id) || !['read','unread'].includes(input.action) || input.action === 'read' && !opaque(input.eventId)) throw Error('Invalid read receipt.');
    const result = await provider.call('receipt', input.id, input.action, input.eventId);
    if (result.id !== input.id || typeof result.hasUnreads !== 'boolean') throw Error('Read state unavailable.');
    return {id:result.id, hasUnreads:result.hasUnreads};
  },
  zoomState: () => ({percent:100, error:''}),
  userConfig: () => userConfig.snapshot(),
  reloadConfig: () => userConfig.load(),
  saveConfig: (section, value, revision) => userConfig.update(section, value, revision),
  migrateToolActivity: value => userConfig.migrateToolActivity(value),
  openConfig: () => { throw Error('The web client cannot open host files. Edit ' + userConfig.file + ' on the server, then Reload config.'); },
  layoutState: () => ({config:userConfig.config.layout, error:userConfig.error}),
  saveLayout: (value, revision) => userConfig.update('layout', value, revision).config.layout,
  streamAck: (token, sequence) => { if (typeof token !== 'string' || !Number.isSafeInteger(sequence)) throw Error('Invalid stream acknowledgment.'); provider.ack(token, sequence); },
  stream: input => {
    if (input === null) { provider.stop(); return; }
    if (!input || Object.keys(input).some(k => !['id','token'].includes(k))) throw Error('Invalid stream request.');
    provider.stream(input);
  },
  workspaceConfig: async () => {
    if (explorer) return {config:{...WorkTree.defaults(),projectRoots:true,sections:['captains','threads'],
      expanded:['project:p1',...fixture.activity().captains.map(c=>c.id)]}};
    try {
      if ((await fsp.stat(treePath())).size > 64000) throw Error('Configuration is too large.');
      return {config:WorkTree.config(JSON.parse(await fsp.readFile(treePath(), 'utf8')))};
    } catch (error) { return {config:WorkTree.defaults(), error:error.code === 'ENOENT' ? '' : 'Saved work-tree settings were not changed: ' + error.message}; }
  },
  saveWorkspaceConfig: async value => {
    if (explorer) return WorkTree.config(value);
    const config = WorkTree.config(value), destination = treePath();
    configWrite = configWrite.catch(() => {}).then(async () => {
      await fsp.mkdir(dataDirectory, {recursive:true});
      await fsp.writeFile(destination + '.tmp', JSON.stringify(config), {mode:0o600});
      await fsp.rename(destination + '.tmp', destination);
    });
    await configWrite;
  },
  workspace: () => {
    if (!workspaceRead) workspaceRead = provider.call('workspace').finally(() => { workspaceRead = null; });
    return workspaceRead;
  },
  models: () => provider.call('models'),
  creationOptions: () => provider.call('creationOptions'),
  createThread: async input => {
    if (!provider.describe().capabilities.create.supported) return provider.call('create', input);
    if (!input || JSON.stringify(input).length > 34000) throw Error('Invalid creation request.');
    const fingerprint = JSON.stringify(input), prior = creates.get(input.requestId);
    if (prior) { if (prior.fingerprint !== fingerprint) throw Error('Request ID already belongs to different options.'); return prior.promise; }
    if (creates.size > 100) throw Error('Creation limit for this session reached. Restart the web host to continue.');
    const promise = provider.call('create', input);
    creates.set(input.requestId, {fingerprint, promise});
    try { return await promise; } catch (error) { creates.delete(input.requestId); throw error; }
  },
  keymaps: () => ({config:userConfig.config.keymaps, error:userConfig.error, repairConfig:null, path:userConfig.file, mac}),
  saveKeymaps: (config, revision) => userConfig.update('keymaps', config, revision),
  copyText: () => { throw Error('Copy runs in the browser.'); },
  openLink: () => { throw Error('Links open in the browser.'); },
  activity: () => {
    if (!connection.demo) return operations.workspace().then(data => ({...data, activity:[...data.threads, ...data.captains].filter(t => t.status === 'working' || t.needsYou || t.owed).map(t => ({id:t.id, threadId:t.id, kind:t.needsYou || t.owed ? 'needs' : 'running', title:t.title || t.name || 'Untitled', detail:'Current API status · ' + WorkTree.status(t), minutes:Math.max(0, (Date.now() - Date.parse(t.lastActivityAt || t.updatedAt)) / 60000)}))}));
    return operations.workspace();
  },
  status: () => ({...connection.status(), provider:provider.describe(), drafts:sessionDrafts.get(provider.scope) || [], dev:null, web:{version, watch:live}}),
  stashDrafts: value => {
    if (!Array.isArray(value) || value.length > 100 || JSON.stringify(value).length > 3000000 || value.some(row => !Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || row[0].length > 256 || typeof row[1] !== 'string' || row[1].length > 30000)) throw Error('Invalid drafts.');
    sessionDrafts.set(provider.scope, value);
  },
  connect: async (candidate, remember = false) => { if (!liveAllowed) throw Error(liveRefused); await connection.connect(candidate, Boolean(remember)); return changed(); },
  setMode: async mode => { if (mode === 'live' && !liveAllowed) throw Error(liveRefused); const result = await connection.mode(mode); if (!result.needsKey) changed(); return result; },
  forgetKey: async () => { await connection.forget(); return changed(); },
  projects: () => provider.call('projects'),
  cancelMessages: () => { transcriptController.abort(); transcriptController = new AbortController(); previews.reset(); },
  threads: (id, cursor) => provider.call('threads', id, cursor),
  messages: async (id, query) => {
    const generation = connection.generation;
    const signal = AbortSignal.any([readController.signal, transcriptController.signal]);
    const page = await provider.call('messages', id, query);
    if (generation !== connection.generation || signal.aborted) throw Error('Connection or destination changed.');
    for (const item of page.items) for (const attachment of Array.isArray(item.attachments) ? item.attachments : []) {
      if (typeof attachment?.file?.fileId === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(attachment.file.fileId)) attachments.set(id + ':' + attachment.file.fileId, attachment.file);
    }
    return page;
  },
  media: async (id, fileId, action) => {
    if (typeof id !== 'string' || typeof fileId !== 'string' || !['preview','auto-preview','save'].includes(action)) throw Error('Invalid media request.');
    const {file, load} = media(id, fileId);
    if (action === 'save') return {download:'/desk/download?id=' + encodeURIComponent(id) + '&file=' + encodeURIComponent(fileId), name:saveName(file.name)};
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.mediaType)) throw Error('This file is not a supported raster image.');
    return previews.get(JSON.stringify([connection.generation, id, file]), action === 'auto-preview', load);
  },
  send: (id, text, clientKey, model) => {
    if (typeof text !== 'string' || !text.trim() || text.length > 30000 || typeof clientKey !== 'string' || !/^[a-f0-9-]{36}$/.test(clientKey)) throw Error('Invalid message.');
    if (!opaque(id)) throw Error('Invalid conversation ID.');
    const fingerprint = JSON.stringify([id, text.trim(), model]), prior = sends.get(clientKey);
    if (prior) { if (prior.fingerprint !== fingerprint) throw Error('Message ID already belongs to different text.'); return prior.promise; }
    if (sends.size >= 1000) throw Error('Send limit for this session reached. Restart the web host to continue.');
    const generation = connection.generation;
    const promise = (async () => {
      if (model) { const catalog = await operations.models(); model = ConversationSettings.selection(model, catalog.items); }
      if (generation !== connection.generation) throw Error('Connection changed.');
      const receipt = await provider.call('send', id, text.trim(), clientKey, model);
      if (generation !== connection.generation) throw Error('Connection changed.');
      if (!receipt || typeof receipt.id !== 'string' || !opaque(receipt.id) || typeof receipt.deduped !== 'boolean') throw Error('Invalid send receipt. Delivery is uncertain; retry with the same message ID.');
      return receipt;
    })();
    sends.set(clientKey, {fingerprint, promise});
    promise.catch(() => { sends.delete(clientKey); });
    return promise;
  }
};
function media(id, fileId) {
  const generation = connection.generation, mock = connection.demo;
  const file = attachments.get(id + ':' + fileId);
  if (!file) throw Error('Open the message carrying this attachment first.');
  if (Number(file.sizeBytes) > 12 * 1024 * 1024) throw Error('File exceeds 12 MiB.');
  const load = async signal => {
    if (generation !== connection.generation) throw Error('Connection changed.');
    if (mock) {
      if (fileId === 'demo-image') return fsp.readFile(path.join(root, 'assets/release-preview.png'));
      if (fileId === 'demo-checklist') return Buffer.from('Release checklist\n1. Open the packaged app\n2. Run the smoke tests\n3. Confirm rollback steps\n');
      throw Error('Sample attachment unavailable.');
    }
    const ticket = await provider.call('attachment', id, fileId, signal);
    return download(ticket.url, {signal});
  };
  return {file, load};
}

const writes = ['send', 'createThread', 'threadReceipt'];
const connectionSafe = ['status','keymaps','saveKeymaps','copyText','zoomState','layoutState','saveLayout','userConfig','reloadConfig','saveConfig','openConfig','migrateToolActivity'];
async function invoke(name, args) {
  try {
    const handler = Object.hasOwn(operations, name) && operations[name];
    if (!handler || !Array.isArray(args)) throw Error('Unknown operation.');
    const context = args.at(-1)?.providerContext;
    if (context) {
      args.pop();
      if (context.scope !== provider.scope || context.generation !== provider.generation) throw new ProviderError('stale', 'Provider or account changed. Reload this view.');
    }
    if (connection.busy && !connectionSafe.includes(name)) throw Error('Connection change in progress.');
    const write = writes.includes(name);
    if (write) connection.activeWrites++;
    try {
      const value = await handler(...args);
      if (context && context.generation !== provider.generation) throw new ProviderError('stale', 'Provider or account changed. Reload this view.');
      return {value};
    } finally { if (write) connection.activeWrites--; }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed.';
    return {error:message.replace(/capy_[A-Za-z0-9_-]+/g, '[redacted]'), code:['unsupported','stale','invalid','unauthorized','forbidden','rate-limited'].includes(error.code) ? error.code : 'provider'};
  }
}

const types = {'.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/manifest+json', '.html':'text/html; charset=utf-8', '.woff2':'font/woff2'};
const security = {'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer', 'X-Frame-Options':'DENY', 'Cross-Origin-Opener-Policy':'same-origin'};
function staticPath(pathname) {
  const name = decodeURIComponent(pathname.slice(1));
  if (/^web\/(desk\.js|web\.css|manifest\.webmanifest|icon\.svg|fonts\/[a-z0-9-]+\.woff2)$/.test(name)) return path.join(__dirname, name.slice(4));
  if (/^assets\/[a-z0-9-]+\.png$/.test(name)) return path.join(root, name);
  if (/^[a-z0-9-]+(\.bundle)?\.(js|css)$/.test(name) && !name.endsWith('-entry.js') && !name.startsWith('dev-')) return path.join(root, name);
  return null;
}
const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'; connect-src 'self'; font-src 'self'; manifest-src 'self'; frame-ancestors 'none'";
async function page() {
  const html = await fsp.readFile(path.join(root, 'index.html'), 'utf8');
  return html
    .replace('<html lang="en">', explorer ? '<html lang="en" data-explorer="Tree">' : '<html lang="en">')
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '<meta http-equiv="Content-Security-Policy" content="' + csp.replace("; frame-ancestors 'none'", '') + '">')
    .replace('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">\n  <meta name="apple-mobile-web-app-capable" content="yes">\n  <meta name="mobile-web-app-capable" content="yes">\n  <meta name="apple-mobile-web-app-title" content="Jetstream">\n  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n  <meta name="theme-color" content="#151819">\n  <link rel="manifest" href="web/manifest.webmanifest">\n  <link rel="icon" href="web/icon.svg">\n  <link rel="apple-touch-icon" href="web/icon.svg">')
    .replace('<link rel="stylesheet" href="workspace-theme.css">', '<link rel="stylesheet" href="workspace-theme.css">\n  <link rel="preload" href="web/fonts/jetbrains-mono-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>\n  <link rel="stylesheet" href="web/web.css">\n  <script src="web/desk.js"></script>');
}
function sameOrigin(request) {
  const site = request.headers['sec-fetch-site'];
  if (site) return site === 'same-origin' || site === 'none';
  const origin = request.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.host || request.headers['x-forwarded-host'] && new URL(origin).host === request.headers['x-forwarded-host']; } catch { return false; }
}
async function body(request) {
  let size = 0; const chunks = [];
  for await (const chunk of request) { size += chunk.length; if (size > 4 * 1024 * 1024) throw Error('Request too large.'); chunks.push(chunk); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}
const matches = value => { const a = Buffer.from(String(value)), b = Buffer.from(token); return a.length === b.length && timingSafeEqual(a, b); };
const cookie = request => /(?:^|;\s*)jetstream_web=([^;]+)/.exec(request.headers.cookie || '')?.[1];
async function handle(request, response) {
  const url = new URL(request.url, 'http://local');
  const send = (status, value, headers = {}) => { response.writeHead(status, {...security, 'Cache-Control':'no-store', ...headers}); response.end(value); };
  if (token) {
    const offered = url.searchParams.get('token');
    if (offered !== null && matches(offered)) {
      const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      return send(303, '', {Location:'/', 'Set-Cookie':'jetstream_web=' + encodeURIComponent(token) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000' + secure});
    }
    if (!matches(decodeURIComponent(cookie(request) || ''))) return send(401, 'Jetstream web: open the URL with ?token=<access token> once on this device.', {'Content-Type':'text/plain; charset=utf-8'});
  }
  if (url.pathname.startsWith('/desk/')) {
    if (!sameOrigin(request) || request.method !== 'GET' && request.headers['x-jetstream-desk'] !== '1') return send(403, 'Forbidden');
    if (url.pathname === '/desk/events' && request.method === 'GET') {
      response.writeHead(200, {...security, 'Content-Type':'text/event-stream', 'Cache-Control':'no-store', 'X-Accel-Buffering':'no', Connection:'keep-alive'});
      response.write('retry: 1500\nevent: version\ndata: ' + JSON.stringify({version}) + '\n\n');
      clients.add(response);
      const ping = setInterval(() => response.write(': ping\n\n'), 20000);
      request.on('close', () => { clearInterval(ping); clients.delete(response); });
      return;
    }
    if (url.pathname === '/desk/download' && request.method === 'GET') {
      try {
        const {file, load} = media(url.searchParams.get('id') || '', url.searchParams.get('file') || '');
        const bytes = await load(readController.signal);
        return send(200, bytes, {'Content-Type':'application/octet-stream', 'Content-Disposition':'attachment; filename="' + saveName(file.name).replace(/["\\\r\n]/g, '_') + '"'});
      } catch (error) { return send(404, error.message.replace(/capy_[A-Za-z0-9_-]+/g, '[redacted]')); }
    }
    const name = /^\/desk\/([A-Za-z]{1,40})$/.exec(url.pathname)?.[1];
    if (!name || request.method !== 'POST' || !String(request.headers['content-type']).startsWith('application/json')) return send(404, 'Not found');
    let input;
    try { input = await body(request); } catch { return send(400, JSON.stringify({error:'Invalid request.', code:'invalid'}), {'Content-Type':'application/json'}); }
    return send(200, JSON.stringify(await invoke(name, input.args)), {'Content-Type':'application/json'});
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return send(405, 'Method not allowed');
  if (url.pathname === '/' || url.pathname === '/index.html') return send(200, await page(), {'Content-Type':types['.html'], 'Content-Security-Policy':csp});
  if (url.pathname === '/healthz') return send(200, JSON.stringify({ok:true, version, mode:connection.demo ? 'mock' : 'live'}), {'Content-Type':'application/json'});
  const file = staticPath(url.pathname);
  if (!file) return send(404, 'Not found');
  try {
    const bytes = await fsp.readFile(file);
    const etag = '"' + createHash('sha1').update(bytes).digest('base64url') + '"';
    if (request.headers['if-none-match'] === etag) { response.writeHead(304, {...security, ETag:etag, 'Cache-Control':'no-cache'}); return response.end(); }
    return send(200, request.method === 'HEAD' ? undefined : bytes, {'Content-Type':types[path.extname(file)] || 'application/octet-stream', ETag:etag, 'Cache-Control':'no-cache'});
  } catch { return send(404, 'Not found'); }
}

async function start() {
  await fsp.mkdir(dataDirectory, {recursive:true, mode:0o700});
  connection = new Connection({directory:dataDirectory, storage:{isEncryptionAvailable:() => false}, validate:validateKey, environment:environmentKey, flags:demoFlag || !liveAllowed ? ['--demo'] : []});
  await connection.start(); changed();
  userConfig = new UserConfig({file:path.join(dataDirectory, 'config.json'), legacyDirectory:dataDirectory, mac, emit:state => broadcast('config', state)});
  userConfig.start();
  if (!fs.existsSync(path.join(root, 'rich.bundle.js')) || !fs.existsSync(path.join(root, 'composer.bundle.js'))) await buildBundles(root);
  if (live) {
    watch({directory:root, build:changes => changes.some(name => /-entry\.js$|^package\.json$/.test(name)) ? buildBundles(root) : Promise.resolve(), emit:event => {
      if (event.type === 'error') return broadcast('update', {type:'error', message:event.message});
      version = Date.now().toString(36);
      broadcast('update', {type:event.type === 'style' ? 'style' : event.type === 'restart' ? 'restart' : 'renderer', version, changes:event.changes});
    }});
    fs.watch(__dirname, (_event, name) => {
      if (!/^(desk\.js|web\.css)$/.test(String(name))) return;
      version = Date.now().toString(36);
      broadcast('update', {type:String(name).endsWith('.css') ? 'style' : 'renderer', version, changes:['web/' + name]});
    });
  }
  const server = http.createServer((request, response) => handle(request, response).catch(() => { if (!response.headersSent) response.writeHead(500); response.end('Server error'); }));
  server.listen(port, host, () => console.log('Jetstream web on http://' + host + ':' + port + ' · ' + (connection.demo ? 'Mock' : 'Live') + (liveAllowed ? '' : ' only (no access token)') + (token ? ' · token required' : '') + (live ? ' · watching source' : '') + ' · data ' + dataDirectory));
  const stop = () => { provider.stop(); userConfig.close(); server.close(); for (const client of clients) client.end(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
start().catch(error => { console.error(error.message); process.exit(1); });
