const assert = require('node:assert/strict');
const test = require('node:test');
const { api } = require('./api.cjs');

test('uses the documented paths, pagination, and queue delivery', async () => {
  const calls = [];
  const client = api('fixture', async (url, init) => {
    calls.push([url.href, init]);
    return Response.json({});
  });
  await client.projects();
  await client.threads('p1', 'page+1');
  await client.messages('t1', 'earlier');
  await client.send('t1', 'hello', 'fixture-id');
  await client.messages('t1', {after:'next+page'});
  assert.deepEqual(calls.map(([url, init]) => [url.replace('https://api.capy.ai/api/v1/', ''), init.method]), [
    ['projects', 'GET'], ['threads?projectId=p1&cursor=page%2B1&limit=30', 'GET'],
    ['threads/t1/messages?before=earlier&limit=200', 'GET'], ['threads/t1/message', 'POST'],
    ['threads/t1/messages?after=next%2Bpage&limit=200','GET']
  ]);
  assert.equal(calls[3][1].headers.Authorization, 'Bearer fixture');
  assert.equal(calls[3][1].redirect, 'error');
  assert.deepEqual(JSON.parse(calls[3][1].body), { text:'hello', delivery:'queue', clientKey:'fixture-id' });
});

test('rejects invalid IDs and keeps response payloads out of errors', async () => {
  const client = api('fixture', async () => new Response('private content', { status:401 }));
  assert.throws(() => client.messages('../projects'), /Invalid thread ID/);
  await assert.rejects(client.projects(), { message:'Capy API returned HTTP 401.' });
});

test('unsend, send now and edits use the documented routes and explain refusals', async () => {
  const calls = [], id = '01J00000000000000000000001';
  const client = api('fixture', async (url, init) => { calls.push([url.pathname.replace('/api/v1/', ''), init.method, init.body]); return Response.json({outcome:'cancelled'}); });
  await client.queued('t1', id, 'cancel'); await client.queued('t1', id, 'send-now'); await client.send('t1', 'new text', 'key', undefined, id);
  assert.deepEqual(calls.slice(0, 2), [['threads/t1/messages/' + id + '/cancel', 'POST', undefined], ['threads/t1/messages/' + id + '/send-now', 'POST', undefined]]);
  assert.equal(JSON.parse(calls[2][2]).editOf, id);
  assert.throws(() => client.queued('t1', '../x', 'cancel'), /Invalid queued message/);
  assert.throws(() => client.send('t1', 'x', 'key', undefined, '../x'), /Invalid message to edit/);
  const refused = api('fixture', async () => Response.json({_tag:'capy/EditNotAllowed', reason:'not_author', private:'secret'}, {status:409}));
  await assert.rejects(refused.send('t1', 'x', 'key', undefined, id), {message:'Edit refused. Only the person who sent this message can edit it.'});
});

test('the newest transcript page reads back from the highest event ID', async () => {
  const calls = [], client = api('fixture', async url => { calls.push(Object.fromEntries(url.searchParams)); return Response.json({items:[], cursor:null, beforeCursor:null}); });
  await client.messages('t1', {latest:true}); await client.messages('t1', {latest:true, before:'older'}); await client.messages('t1', {});
  assert.deepEqual(calls, [{before:'7' + 'Z'.repeat(25), limit:'100'}, {before:'older', limit:'100'}, {limit:'200'}]);
});
