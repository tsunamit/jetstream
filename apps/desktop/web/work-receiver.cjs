'use strict';
const http = require('node:http');
const {createPublicKey, verify} = require('node:crypto');
const maxToken = 8192, maxBody = 40 * 1024 * 1024, clockSkew = 60;

class TokenCheck {
  constructor({issuer, audience, fetcher = fetch, now = Date.now}) {
    const url = new URL(issuer);
    if (url.protocol !== 'https:' && !['127.0.0.1', '[::1]'].includes(url.hostname)) throw Error('The token issuer must use https.');
    if (!/\/oidc\/orgs\/[A-Za-z0-9_-]+$/.test(url.pathname) || url.href !== issuer) throw Error('Copy the issuer URL from Settings → Cloud credentials in Capy. It ends in /oidc/orgs/<org id>.');
    if (!/^[a-z0-9:._/-]{3,128}$/.test(audience)) throw Error('Set the audience to the one entered under Generic OIDC in Capy.');
    Object.assign(this, {issuer, audience, fetcher, now, org:url.pathname.split('/').at(-1), keys:new Map(), loadedAt:-Infinity});
  }
  async json(url) {
    const response = await this.fetcher(url, {redirect:'error', signal:AbortSignal.timeout(10000)});
    if (!response.ok) throw Error('Token keys unavailable.');
    return response.json();
  }
  loadKeys() {
    return this.loading ??= (async () => {
      this.loadedAt = this.now();
      const {issuer, jwks_uri:address} = await this.json(this.issuer + '/.well-known/openid-configuration');
      if (issuer !== this.issuer || new URL(address).origin !== new URL(this.issuer).origin) throw Error('Token keys unavailable.');
      const {keys} = await this.json(address);
      this.keys = new Map(keys.filter(key => key.kty === 'RSA' && key.kid).map(key => [key.kid, createPublicKey({key, format:'jwk'})]));
    })().finally(() => { this.loading = null; });
  }
  async claims(token) {
    const parts = typeof token === 'string' && token.length <= maxToken ? token.split('.') : [];
    if (parts.length !== 3) throw Error('Invalid token.');
    const [header, claims] = parts.slice(0, 2).map(part => JSON.parse(Buffer.from(part, 'base64url')));
    if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || !claims) throw Error('Invalid token.');
    const age = this.now() - this.loadedAt;
    if (age > 3600000 || !this.keys.has(header.kid) && age > 30000) await this.loadKeys();
    const key = this.keys.get(header.kid);
    if (!key || !verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'))) throw Error('Invalid token.');
    const time = this.now() / 1000, {org, project, thread, machine} = claims;
    if (claims.iss !== this.issuer || claims.aud !== this.audience || !(claims.exp > time) || !(claims.nbf === undefined || claims.nbf <= time + clockSkew)) throw Error('Invalid token.');
    if (org !== this.org || ![project, machine].every(value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)) || typeof thread !== 'string' || !/^[A-Z][A-Z0-9]{0,31}-[0-9]{1,12}$/.test(thread) || claims.sub !== 'org/' + org + '/project/' + project + '/thread/' + thread) throw Error('Invalid token.');
    return {org, project, thread, machine};
  }
}
function receiver({check, store}) {
  const busy = new Set();
  return http.createServer({requestTimeout:120000, headersTimeout:10000}, async (request, response) => {
    const answer = (status, value) => { response.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store', ...(status === 200 ? {} : {Connection:'close'})}); response.end(JSON.stringify(value)); };
    if (request.method !== 'POST' || request.url !== '/v1/snapshot') return answer(404, {error:'Not found'});
    let claims;
    try { claims = await check.claims(/^Bearer ([A-Za-z0-9_.-]+)$/.exec(request.headers.authorization ?? '')?.[1]); } catch { return answer(401, {error:'Unauthorized'}); }
    if (busy.has(claims.machine)) return answer(429, {error:'Busy'});
    busy.add(claims.machine);
    try {
      let size = 0; const chunks = [];
      for await (const chunk of request) { size += chunk.length; if (size > maxBody) return answer(413, {error:'Too large'}); chunks.push(chunk); }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return answer(400, {error:'Invalid snapshot'}); }
      if (body?.checkouts === undefined) return answer(200, {known:await store.seen(claims, body?.digest)});
      try { await store.put(claims, body); } catch (error) { return answer(error.code ? 500 : 400, {error:error.code ? 'Could not save' : 'Invalid snapshot'}); }
      answer(200, {known:true});
    } catch { if (!response.headersSent) answer(500, {error:'Failed'}); }
    finally { busy.delete(claims.machine); }
  });
}
function listen({host, port, log = console.log, ...options}) {
  if (!host || ['0.0.0.0', '::', '*'].includes(host)) throw Error('Give the work receiver one address, such as this computer’s Tailscale IP.');
  const server = receiver(options);
  let timer;
  const start = () => server.listen(port, host);
  server.on('error', error => {
    log('Work receiver: ' + error.code + (error.code === 'EADDRNOTAVAIL' ? '. ' + host + ' is not up yet. Trying again.' : ''));
    if (error.code === 'EADDRNOTAVAIL') timer = setTimeout(start, 30000);
  });
  server.on('listening', () => log('Work receiver on http://' + host + ':' + server.address().port));
  start();
  return {server, close() { clearTimeout(timer); server.close(); server.closeAllConnections(); }};
}
module.exports = {TokenCheck, listen};
