(function(root) {
  const mine = items => items.findLast(item => item.source === 'user' && !item.sender && !item.outgoingState && Number.isFinite(Date.parse(item.createdAt)));
  function glimpse(items, limit = 30) {
    const said = items.filter(item => typeof item.text === 'string' && item.text.trim());
    return {mine:mine(said), chat:said.slice(-limit), more:said.length > limit};
  }
  function refresh(old, fresh, key) {
    const ids = new Set(fresh.map(key)), from = old.findIndex(item => ids.has(key(item)));
    return from < 0 ? null : [...old.slice(0, from), ...fresh];
  }
  class Sent {
    constructor() {this.times = new Map();}
    get(id) {return this.times.get(id);}
    observe(id, value) {
      const at = typeof value === 'number' ? value : Date.parse(value);
      if (typeof id !== 'string' || !Number.isFinite(at) || at <= (this.times.get(id) ?? 0)) return false;
      this.times.set(id, at);
      return true;
    }
    merge(text) {
      try { for (const [id, at] of JSON.parse(text || '[]')) this.observe(id, at); } catch {}
    }
    serialize() {return JSON.stringify([...this.times].sort((a, b) => b[1] - a[1]).slice(0, 2000));}
  }
  function recent(items, sent, activeAt) {
    return items.filter(item => !item.archived && item.status !== 'archived').map(item => ({...item, sentAt:sent.get(item.id), activeAt:activeAt(item)}))
      .sort((a, b) => (b.sentAt ?? 0) - (a.sentAt ?? 0) || (b.activeAt ?? 0) - (a.activeAt ?? 0) || a.id.localeCompare(b.id));
  }
  const views = (history, index) => history.map((view, i) => ({id:'view-' + i, step:i - index, view})).reverse();
  const viewKey = view => JSON.stringify([view.item ? view.item.id : {project:view.projectId ?? null}, view.target ?? null, view.reference ?? null]);
  function visit(history, index, view) {
    const key = viewKey(view);
    let dropped = false;
    const kept = history.slice(0, index + 1).filter(entry => !(dropped = viewKey(entry) === key || dropped && Boolean(entry.reference)));
    return [...kept, view].slice(-100);
  }
  function marks(text) {
    try { const saved = JSON.parse(text || '[]'); return Array.isArray(saved) ? [...new Set(saved.filter(id => typeof id === 'string'))] : []; }
    catch { return []; }
  }
  function insert(ids, id, index) {
    const next = ids.filter(value => value !== id);
    next.splice(Math.max(0, Math.min(index, next.length)), 0, id);
    return next;
  }
  function age(at, now = Date.now()) {
    const minutes = Math.max(0, Math.floor((now - at) / 60000));
    return minutes < 1 ? 'now' : minutes < 60 ? minutes + 'm' : minutes < 1440 ? Math.floor(minutes / 60) + 'h' : Math.floor(minutes / 1440) + 'd';
  }
  const api = {mine, glimpse, refresh, Sent, recent, views, viewKey, visit, marks, insert, age};
  if (typeof module !== 'undefined') module.exports = api; else root.RecentViews = api;
})(globalThis);
