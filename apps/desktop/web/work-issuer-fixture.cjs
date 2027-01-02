'use strict';
const http = require('node:http');
const {once} = require('node:events');
const {generateKeyPairSync, sign} = require('node:crypto');

async function startIssuer() {
  const {publicKey, privateKey} = generateKeyPairSync('rsa', {modulusLength:2048});
  const server = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(request.url.endsWith('/.well-known/openid-configuration') ? {issuer, jwks_uri:base + '/oidc/jwks.json'} : {keys:[{...publicKey.export({format:'jwk'}), kid:'k1', alg:'RS256', use:'sig'}]}));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port, issuer = base + '/oidc/orgs/org1', encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return {issuer, close:() => server.close(), sign(claims = {}) {
    const now = Math.floor(Date.now() / 1000), value = {iss:issuer, aud:'jetstream', org:'org1', project:'proj1', thread:'JETS-213', machine:'machine_1', iat:now, nbf:now - 60, exp:now + 900, ...claims};
    value.sub ??= 'org/' + value.org + '/project/' + value.project + '/thread/' + value.thread;
    const text = encode({alg:'RS256', kid:'k1', typ:'JWT'}) + '.' + encode(value);
    return text + '.' + sign('RSA-SHA256', Buffer.from(text), privateKey).toString('base64url');
  }};
}
module.exports = {startIssuer};
