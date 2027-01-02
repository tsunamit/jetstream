'use strict';
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createHash, timingSafeEqual} = require('node:crypto');
const root = path.resolve(__dirname, '..');
const {Connection} = require('../connection.cjs');
const {validateKey} = require('../provider-capy.cjs');
const {createDesk, redact} = require('../desk-operations.cjs');
const {saveName} = require('../media.cjs');
const {UserConfig} = require('../user-config.cjs');
const {watch} = require('../dev-watch.cjs');
const {build: buildBundles} = require('../dev-build.cjs');
const {WorkStore} = require('../work-store.cjs');
const {TokenCheck, listen: listenForWork} = require('./work-receiver.cjs');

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
const liveAllowed = loopback || token.length >= 24;
const environmentKey = liveAllowed ? process.env.CAPY_API_KEY ?? '' : '';
delete process.env.CAPY_API_KEY;
const liveRefused = 'Live mode needs an access token when the web host listens beyond localhost. Restart it with JETSTREAM_WEB_TOKEN (24+ characters).';

const workHost = option('work-host', process.env.JETSTREAM_WORK_HOST || ''), workPort = Number(option('work-port', process.env.JETSTREAM_WORK_PORT || 4311));
const workCheck = workHost ? new TokenCheck({issuer:option('work-issuer', process.env.JETSTREAM_WORK_ISSUER || ''), audience:option('work-audience', process.env.JETSTREAM_WORK_AUDIENCE || 'jetstream')}) : null;
const workStore = new WorkStore();

const clients = new Set();
const pages = new Map();
let connection, userConfig, version = Date.now().toString(36);
const broadcast = (event, data) => {
  const frame = 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
  for (const client of clients) client.write(frame);
};
const requireLive = () => { if (!liveAllowed) throw Error(liveRefused); };
const desk = createDesk({
  directory:dataDirectory,
  workStore,
  restart:'Restart the web host',
  publish:(batch, page) => pages.get(page)?.write('event: stream\ndata: ' + JSON.stringify(batch) + '\n\n'),
  saveFile:({id, fileId, file, edited}) => ({download:edited ? null : '/desk/download?id=' + encodeURIComponent(id) + '&file=' + encodeURIComponent(fileId), name:saveName(file.name)}),
  platform:shared => ({
    dev:() => { throw Error('Dev reload is a desktop feature. The web client reloads from the server.'); },
    status:() => ({...shared.status(), web:{version, watch:live}}),
    zoomState:() => ({percent:100, error:''}),
    openConfig:() => { throw Error('The web client cannot open host files in another editor. Use Edit settings file, or edit ' + userConfig.file + ' on the server.'); },
    copyText:() => { throw Error('Copy runs in the browser.'); },
    notifyPermission:() => { throw Error('Notifications run in the browser.'); },
    notify:() => { throw Error('Notifications run in the browser.'); },
    openLink:() => { throw Error('Links open in the browser.'); },
    connect:(candidate, remember = false) => { requireLive(); return shared.connect(candidate, Boolean(remember)); },
    setMode:mode => { if (mode === 'live') requireLive(); return shared.setMode(mode); }
  })
});
const {provider} = desk;
const pageId = value => /^[a-f0-9-]{36}$/.test(value) ? value : '';

const types = {'.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon', '.json':'application/manifest+json', '.html':'text/html; charset=utf-8', '.woff2':'font/woff2', '.wav':'audio/wav'};
const security = {'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer', 'X-Frame-Options':'DENY', 'Cross-Origin-Opener-Policy':'same-origin'};
function staticPath(pathname) {
  const name = decodeURIComponent(pathname.slice(1));
  if (/^web\/(desk\.js|web\.css|manifest\.webmanifest|favicon\.ico|(icon-192|icon-512|icon-maskable-512|apple-touch-icon)\.png)$/.test(name)) return path.join(__dirname, name.slice(4));
  if (/^assets\/[a-z0-9-]+\.png$/.test(name)) return path.join(root, name);
  if (/^fonts\/[a-z0-9-]+\.woff2$/.test(name)) return path.join(root, name);
  if (/^sounds\/[a-z0-9-]+\.wav$/.test(name)) return path.join(root, name);
  if (/^[a-z0-9-]+(\.bundle)?\.(js|css)$/.test(name) && !name.endsWith('-entry.js') && !name.startsWith('dev-')) return path.join(root, name);
  return null;
}
const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; base-uri 'none'; form-action 'none'; connect-src 'self'; font-src 'self'; manifest-src 'self'; frame-ancestors 'none'";
async function page() {
  const html = await fsp.readFile(path.join(root, 'index.html'), 'utf8');
  return html
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '<meta http-equiv="Content-Security-Policy" content="' + csp.replace("; frame-ancestors 'none'", '') + '">')
    .replace('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">\n  <meta name="apple-mobile-web-app-capable" content="yes">\n  <meta name="mobile-web-app-capable" content="yes">\n  <meta name="apple-mobile-web-app-title" content="Jetstream">\n  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n  <meta name="theme-color" content="#151819">\n  <link rel="manifest" href="web/manifest.webmanifest" crossorigin="use-credentials">\n  <link rel="icon" href="web/favicon.ico" sizes="16x16 32x32 48x48">\n  <link rel="apple-touch-icon" href="web/apple-touch-icon.png">')
    .replace('<link rel="stylesheet" href="workspace-theme.css">', '<link rel="stylesheet" href="workspace-theme.css">\n  <link rel="preload" href="fonts/iosevka-roomy-400-normal.woff2" as="font" type="font/woff2" crossorigin>\n  <link rel="stylesheet" href="web/web.css">\n  <script src="web/desk.js"></script>');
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
      const page = pageId(url.searchParams.get('page'));
      clients.add(response); pages.set(page, response);
      const ping = setInterval(() => response.write('event: ping\ndata: {}\n\n'), 20000);
      request.on('close', () => {
        clearInterval(ping); clients.delete(response);
        if (pages.get(page) === response) { pages.delete(page); provider.stop(page); }
      });
      return;
    }
    if (url.pathname === '/desk/download' && request.method === 'GET') {
      try {
        const {file, load} = desk.attachment(url.searchParams.get('id') || '', url.searchParams.get('file') || '');
        const bytes = await load();
        return send(200, bytes, {'Content-Type':'application/octet-stream', 'Content-Disposition':'attachment; filename="' + saveName(file.name).replace(/["\\\r\n]/g, '_') + '"'});
      } catch (error) { return send(404, redact(error.message)); }
    }
    const name = /^\/desk\/([A-Za-z]{1,40})$/.exec(url.pathname)?.[1];
    if (!name || request.method !== 'POST' || !String(request.headers['content-type']).startsWith('application/json')) return send(404, 'Not found');
    let input;
    try { input = await body(request); } catch { return send(400, JSON.stringify({error:'Invalid request.', code:'invalid'}), {'Content-Type':'application/json'}); }
    return send(200, JSON.stringify(await desk.invoke(name, input.args, pageId(request.headers['x-jetstream-page']))), {'Content-Type':'application/json'});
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
    const range = path.extname(file) === '.wav' && /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
    if (range) {
      const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : Infinity, bytes.length - 1);
      if (start > end) return send(416, '', {'Content-Range':'bytes */' + bytes.length});
      return send(206, request.method === 'HEAD' ? undefined : bytes.subarray(start, end + 1), {'Content-Type':types['.wav'], 'Content-Range':'bytes ' + start + '-' + end + '/' + bytes.length, 'Accept-Ranges':'bytes', ETag:etag, 'Cache-Control':'no-cache'});
    }
    return send(200, request.method === 'HEAD' ? undefined : bytes, {'Content-Type':types[path.extname(file)] || 'application/octet-stream', ETag:etag, 'Cache-Control':'no-cache'});
  } catch { return send(404, 'Not found'); }
}

async function start() {
  await fsp.mkdir(dataDirectory, {recursive:true, mode:0o700});
  connection = new Connection({directory:dataDirectory, storage:{isEncryptionAvailable:() => false}, validate:validateKey, environment:environmentKey, flags:demoFlag || !liveAllowed ? ['--demo'] : []});
  desk.useConnection(connection);
  await connection.start(); desk.changed();
  userConfig = new UserConfig({file:path.join(dataDirectory, 'config.json'), legacyDirectory:dataDirectory, mac, emit:state => broadcast('config', state)});
  desk.useConfig(userConfig);
  userConfig.start();
  if (!fs.existsSync(path.join(root, 'rich.bundle.js')) || !fs.existsSync(path.join(root, 'composer.bundle.js'))) await buildBundles(root);
  if (live) {
    watch({directory:root, build:changes => changes.some(name => /-entry\.js$|^(conversation-buffer\.js|live-(?:markdown|text)\.js|package\.json)$/.test(name)) ? buildBundles(root) : Promise.resolve(), emit:event => {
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
  const work = workCheck && listenForWork({host:workHost, port:workPort, check:workCheck, store:workStore});
  const stop = () => { work?.close(); provider.stop(); userConfig.close(); server.close(); for (const client of clients) client.end(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
start().catch(error => { console.error(error.message); process.exit(1); });
