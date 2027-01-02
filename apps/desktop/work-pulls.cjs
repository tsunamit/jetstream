const liveFor = 45000;

class WorkPulls {
  constructor(store, now = Date.now) { this.store = store; this.now = now; this.known = new Map(); }
  async threads(client, machines) {
    const wanted = [...new Set(machines.map(machine => machine.thread))].filter(code => !this.known.has(code));
    let failed = 0;
    const next = async () => {
      for (let code; (code = wanted.pop());) {
        try { const {id, projectId} = await client.thread(code); this.known.set(code, {id, projectId}); }
        catch (error) { if (![400, 403, 404, 422].includes(error.status)) failed++; }
      }
    };
    await Promise.all(Array.from({length:6}, next));
    return failed;
  }
  owner({thread, project}) { const known = this.known.get(thread); return known?.projectId === project ? known.id : null; }
  async list(client, id) {
    const captain = await client.captain(id).catch(error => { if (error.code !== 'not-found') throw error; }), isCaptain = Boolean(captain);
    const [scope, crew] = captain ? [captain, await client.crew(id)] : [await client.thread(id), {items:[]}];
    const rows = new Map([scope, ...crew.items].map(row => [row.id, row]));
    const machines = await this.store.list(), failed = await this.threads(client, machines), found = machines.flatMap(machine => rows.has(this.owner(machine)) ? [{machine, row:rows.get(this.owner(machine))}] : []);
    const items = found.flatMap(({machine, row}) => {
      const state = this.now() - machine.seenAt < liveFor ? 'live' : row.status === 'working' ? 'unreachable' : 'asleep';
      return machine.checkouts.flatMap(checkout => checkout.branches.map(({item}) => ({...item, threadId:row.id, threadCode:machine.thread, threadTitle:row.title ?? row.name ?? undefined, machine:{state, seenAt:new Date(machine.seenAt).toISOString()}})));
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const quiet = crew.items.filter(row => !row.archived && !found.some(entry => entry.row.id === row.id)).length, notes = [];
    if (!machines.length) notes.push('No work machine has reported to this computer yet. “Diffs from work machines” in the README has the setup.');
    else if (!found.length && !isCaptain) notes.push('This thread’s machine has not reported in the last 14 days. Threads on your own computers cannot report yet.');
    else if (found.length && !items.length) notes.push('The machine reported no changes.');
    if (machines.length && quiet) notes.push(quiet + (quiet === 1 ? ' crew thread has' : ' crew threads have') + ' not reported.');
    if (failed) notes.push('Could not check ' + failed + (failed === 1 ? ' reporting thread' : ' reporting threads') + ' with Capy, so this list may be incomplete.');
    if (found.some(({machine}) => machine.checkouts.some(checkout => checkout.pullError))) notes.push('A machine could not reach GitHub, so pull request numbers may be missing or old.');
    return {items, notes};
  }
  async diff(client, id) {
    const found = await this.store.diff(id);
    if (!found) throw Error('The machine no longer reports this branch. Refresh the list.');
    await this.threads(client, [found]);
    if (!this.owner(found)) throw Error('This account cannot open the thread behind this diff.');
    return found;
  }
}
module.exports = {WorkPulls};
