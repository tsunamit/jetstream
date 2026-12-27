(function(root) {
  const mine = items => items.findLast(item => item.source === 'user' && !item.sender && !item.outgoingState && Number.isFinite(Date.parse(item.createdAt)));
  function glimpse(items) {
    const said = items.filter(item => typeof item.text === 'string' && item.text.trim());
    return {mine:mine(said), replies:said.filter(item => item.source === 'assistant').slice(-3).reverse(), work:items.filter(item => item.source === 'tool' && (item.tool || item.text)).slice(-5).reverse()};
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
  const api = {mine, glimpse, Sent, recent, views, marks, insert, age};
  if (typeof module !== 'undefined') module.exports = api; else root.RecentViews = api;
})(globalThis);
