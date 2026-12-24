(function(root) {
  class State {
    constructor() { this.scopes = new Map(); }
    thread(scope, id) {
      if (!this.scopes.has(scope)) this.scopes.set(scope, new Map());
      const threads = this.scopes.get(scope);
      if (!threads.has(id)) threads.set(id, {folds:new Map(), following:true, pending:new Set()});
      return threads.get(id);
    }
    snapshot(scope, id) {
      const state = this.thread(scope, id);
      return {folds:[...state.folds], following:state.following, pending:[...state.pending]};
    }
    restore(scope, id, value) {
      if (!value) return;
      const state = this.thread(scope, id);
      state.folds = new Map(value.folds ?? []);
      state.following = value.following !== false;
      state.pending = new Set(value.pending ?? []);
    }
  }
  const state = new State();
  let adapter, seen = null;
  const scope = () => adapter?.scope() ?? 'loading';
  const current = () => state.thread(scope(), adapter?.id());
  const identity = node => {
    const call = node.dataset.preview || node.querySelector?.('[data-conversation-call]')?.dataset.conversationCall;
    return call ? 'call:' + call : node.dataset.messageId || node.dataset.entryKey;
  };
  const distance = () => adapter.viewport.scrollHeight - adapter.viewport.scrollTop - adapter.viewport.clientHeight;
  const record = () => { seen = {id:adapter.id(), scope:scope(), top:adapter.viewport.scrollTop, height:adapter.viewport.scrollHeight, client:adapter.viewport.clientHeight}; };
  const toTail = () => { adapter.viewport.scrollTop = adapter.viewport.scrollHeight; record(); };
  const api = {
    State,
    configure(value) { adapter = value; },
    snapshot() { api.scrolled(); return state.snapshot(scope(), adapter?.id()); },
    restore(value) {
      seen = null;
      state.restore(scope(), adapter?.id(), value);
      for (const fold of adapter?.entries.querySelectorAll('.conversation-fold') ?? []) {
        fold.open = current().folds.get(fold.dataset.foldKey) !== false;
        fold.querySelector('.markdown').hidden = !fold.open;
      }
      api.status();
    },
    wrapTool(body, item, threadId) {
      if (item.source !== 'tool') return body;
      const fold = document.createElement('details');
      fold.className = 'conversation-fold';
      const key = item.callId || item.id || item.clientKey || JSON.stringify(item);
      fold.dataset.foldKey = key;
      const ownerScope = scope();
      const saved = state.thread(ownerScope, threadId);
      fold.open = saved.folds.get(key) !== false;
      body.hidden = !fold.open;
      const summary = document.createElement('summary');
      summary.textContent = 'Public tool output · ' + String(item.text ?? '').split('\n').length + ' lines';
      summary.title = 'Collapsed output is excluded from conversation search. Expand to search its contents.';
      fold.append(summary, body);
      const remember = () => {
        body.hidden = !fold.open;
        if (adapter?.id() === threadId && scope() === ownerScope) saved.folds.set(key, fold.open);
      };
      fold.addEventListener('toggle', remember);
      summary.addEventListener('click', event => {
        if (!adapter || adapter.id() !== threadId || scope() !== ownerScope) return;
        event.preventDefault();
        api.setFold(fold, !fold.open);
      });
      return fold;
    },
    setFold(fold, open) {
      const restore = adapter.capture(false);
      fold.open = open;
      fold.querySelector('.markdown').hidden = !open;
      current().folds.set(fold.dataset.foldKey, open);
      adapter.invalidate();
      restore();
      if (distance() > 2) api.pause();
    },
    canFold() { return Boolean(adapter?.foldAtCursor()); },
    toggleFold() {
      const fold = adapter?.foldAtCursor();
      if (fold) api.setFold(fold, !fold.open);
    },
    moveMessage(delta) { api.pause(); adapter?.moveMessage(delta); },
    pause() { if (adapter?.id()) { current().following = false; record(); } },
    scrolled() {
      if (!adapter?.id() || !adapter.viewport.clientHeight) return;
      const previous = seen?.id === adapter.id() && seen.scope === scope() ? seen : null;
      record();
      if (!previous || seen.top === previous.top) return;
      const gap = distance();
      if (gap <= 2 || gap < 40 && seen.top > previous.top) {
        current().following = true;
        if (!adapter.selected() && current().pending.size) { current().pending.clear(); api.status(); }
      } else if (seen.top < previous.top && seen.height === previous.height && seen.client === previous.client) current().following = false;
    },
    tail() {
      if (!adapter?.id() || !adapter.viewport.clientHeight || !current().following) return;
      if (!adapter.selected()) toTail();
      else if (distance() >= 40) current().following = false;
    },
    canFollow() {
      api.scrolled();
      return Boolean(adapter?.id() && current().following && !adapter.selected());
    },
    follow() {
      if (!adapter?.id()) return;
      if (adapter.selected()) {
        adapter.announce('Selection held. Clear the selection before following latest output.');
        return;
      }
      current().following = true;
      current().pending.clear();
      toTail();
      api.status();
    },
    captureUpdate({initial = false, target = false, pendingRestore = false} = {}) {
      if (initial || target || pendingRestore || !adapter?.id()) return () => {};
      const id = adapter.id(), ownerScope = scope(), following = api.canFollow();
      const before = new Map([...adapter.entries.children].map(node => [identity(node), node.entryValue || node.textContent]));
      const restore = adapter.capture(false);
      return ({older = false} = {}) => {
        if (adapter.id() !== id || scope() !== ownerScope) return;
        adapter.invalidate();
        if (following && !adapter.selected() && !older) {
          toTail();
          current().pending.clear();
        } else {
          restore();
          record();
          if (!older && adapter.selected() && distance() >= 40) current().following = false;
          if (!older) for (const node of adapter.entries.children) {
            const key = identity(node);
            if (key && before.get(key) !== (node.entryValue || node.textContent)) current().pending.add(key);
          }
        }
        api.status();
      };
    },
    status() {
      const output = root.document?.getElementById('new-output');
      if (!output || !adapter?.id()) return;
      const count = current().pending.size;
      output.hidden = !count;
      output.title = count + ' new or changed message' + (count === 1 ? '' : 's') + '. Jump to the latest and follow.';
    }
  };
  root.ConversationBuffer = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
