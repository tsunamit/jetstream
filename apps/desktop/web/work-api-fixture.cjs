'use strict';
const real = globalThis.fetch;
const item = (id, title, extra = {}) => ({id, projectId:'proj1', title, status:'idle', archived:false, hasUnreads:false, createdAt:'2027-01-01T00:00:00Z', updatedAt:'2027-01-01T00:00:00Z', lastActivityAt:'2027-01-01T00:00:00Z', ...extra});
const captain = item('jam_' + 'C'.repeat(26), 'Work captain', {name:'Work captain', code:'JETS-205'}), crew = {captain:{jamId:captain.id, name:captain.name}};
const threads = {'JETS-213':item('jam_' + 'A'.repeat(26), 'Diff views', {...crew, code:'JETS-213'}), 'JETS-214':item('jam_' + 'B'.repeat(26), 'Quiet thread', {...crew, code:'JETS-214'})};
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  if (url.hostname !== 'api.capy.ai') return real(input, init);
  const [, , , kind, id, part] = url.pathname.split('/'), rows = Object.values(threads);
  const value = kind === 'projects' ? {items:[{id:'proj1', name:'Jetstream', code:'JETS'}]} : kind === 'models' || kind === 'folders' || kind === 'issues' || part === 'messages' ? {items:[]}
    : kind === 'captains' ? !id ? {items:[captain]} : id === captain.id ? part === 'crew' ? {items:rows} : captain : null : kind === 'threads' ? !id ? {items:rows} : threads[id] ?? rows.find(row => row.id === id) ?? null : null;
  return new Response(JSON.stringify(value ?? {}), {status:value ? 200 : 404, headers:{'Content-Type':'application/json'}});
};
