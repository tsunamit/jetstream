(function(root) {
  const needs = item => item.needsYou === true || Boolean(item.ask?.key);
  const kinds = {done:['✓', 'Finished'], needs:['?', 'Needs you'], failed:['×', 'Failed']};
  const near = 120000, limit = 200;
  const instant = value => { const at = Date.parse(value || ''); return Number.isFinite(at) ? at : 0; };
  function snapshot(item) {
    const status = item.status === 'idle' && item.queuedAt ? 'working' : item.status;
    return {status, active:['working', 'waiting'].includes(status), ask:needs(item) ? item.ask?.key || 'needs' : '', unread:item.hasUnreads === true, activity:instant(item.lastActivityAt || item.updatedAt)};
  }
  function change(prior, next, recent) {
    if (next.ask && next.ask !== prior.ask) return 'needs';
    if (next.status === 'failed') return prior.status === 'failed' ? null : 'failed';
    if (next.status !== 'idle') return null;
    if (prior.active) return recent?.kind === 'needs' ? null : 'done';
    return !recent && next.unread && !prior.unread && next.activity > prior.activity ? 'done' : null;
  }
  class Log {
    constructor() { this.source = Math.random().toString(36).slice(2, 10); this.items = []; this.known = new Map(); this.active = new Map(); this.observedAt = 0; }
    observe(data, now = Date.now()) {
      const items = new Map([...data.threads, ...data.captains.map(item => ({...item, isCaptain:true}))].map(item => [item.id, item]));
      const first = !this.known.size, known = new Map(), events = [];
      for (const item of items.values()) {
        const next = snapshot(item), prior = this.known.get(item.id) ?? (first && this.active.has(item.id) ? {status:'working', active:true, ask:this.active.get(item.id), activity:0} : null);
        known.set(item.id, next);
        if (!prior || item.archived || item.status === 'archived') continue;
        const recent = this.items.find(event => event.threadId === item.id && now - event.foundAt < near);
        const kind = change(prior, next, recent);
        if (kind) events.push({id:[this.source, now, item.id].join(':'), threadId:item.id, kind, title:item.title || item.name || 'Untitled conversation', at:Math.min(now, Math.max(next.activity, this.observedAt || now)), foundAt:now, seen:false});
      }
      this.known = known; this.observedAt = now;
      this.active = new Map([...known].filter(([, value]) => value.active).map(([id, value]) => [id, value.ask]));
      events.sort((a, b) => a.at - b.at);
      this.items = [...events].reverse().concat(this.items).slice(0, limit);
      return events;
    }
    see(threadId) {
      const fresh = this.items.filter(event => event.threadId === threadId && !event.seen);
      for (const event of fresh) event.seen = true;
      return fresh.length > 0;
    }
    merge(text) {
      let saved;
      try { saved = JSON.parse(text || '{}'); } catch { return; }
      for (const event of Array.isArray(saved?.items) ? saved.items : []) {
        if (!event || !['id', 'threadId', 'title'].every(key => typeof event[key] === 'string') || !Object.hasOwn(kinds, event.kind) || !Number.isFinite(event.at) || !Number.isFinite(event.foundAt)) continue;
        const own = this.items.find(item => item.id === event.id) ?? this.items.find(item => item.id.startsWith(this.source + ':') && item.threadId === event.threadId && item.kind === event.kind && Math.abs(item.foundAt - event.foundAt) < near);
        if (own) own.seen ||= event.seen === true;
        else this.items.push({id:event.id, threadId:event.threadId, kind:event.kind, title:event.title, at:event.at, foundAt:event.foundAt, seen:event.seen === true});
      }
      this.items = this.items.sort((a, b) => b.at - a.at).slice(0, limit);
      if (!this.observedAt && Array.isArray(saved?.active)) {
        this.active = new Map(saved.active.filter(row => Array.isArray(row) && row.length === 2 && row.every(value => typeof value === 'string')));
        this.observedAt = Number.isFinite(saved.observedAt) ? saved.observedAt : 0;
      }
    }
    serialize() { return JSON.stringify({items:this.items, active:[...this.active], observedAt:this.observedAt}); }
  }
  function excerpt(text, length = 320) {
    const lines = String(text ?? '').replace(/```[\s\S]*?(```|$)/g, '\n').split('\n')
      .filter(line => !/^\s*\|?[\s:|-]+\|?\s*$/.test(line))
      .map(line => line.replace(/^\s*(?:[>*+-]|\d+\.)\s+/, '').replace(/^\s*#{1,6}\s+(.*)$/, '$1 ·').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').replace(/^\s*\||\|\s*$/g, '').trim());
    const plain = lines.filter(Boolean).join(' ').replace(/ ·$/, '');
    return plain.length > length ? plain.slice(0, length - 1).trimEnd() + '…' : plain;
  }
  const api = {Log, kinds, excerpt};
  if (typeof module !== 'undefined') module.exports = api; else root.NotificationState = api;
})(globalThis);
