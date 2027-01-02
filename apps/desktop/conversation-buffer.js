(function(root) {
  class State {
    constructor() { this.scopes = new Map(); }
    thread(scope, id) {
      if (!this.scopes.has(scope)) this.scopes.set(scope, new Map());
      const threads = this.scopes.get(scope);
      if (!threads.has(id)) threads.set(id, {folds:new Map(), expanded:false, following:true, pending:new Set()});
      return threads.get(id);
    }
    snapshot(scope, id) {
      const state = this.thread(scope, id);
      return {folds:[...state.folds], expanded:state.expanded, following:state.following, pending:[...state.pending]};
    }
    restore(scope, id, value) {
      if (!value) return;
      const state = this.thread(scope, id);
      state.folds = new Map(value.folds ?? []);
      state.expanded = value.expanded === true;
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
  const isOpen = (saved, key) => saved.folds.get(key) ?? saved.expanded;
  const setText = (node, value) => {
    if (node.firstChild) { if (node.firstChild.data !== value) node.firstChild.data = value; }
    else node.append(value);
  };
  const paintFold = (fold, open) => {
    fold.open = open;
    fold.querySelector('.markdown').hidden = !open;
    fold.querySelector('.tool-detail').hidden = open;
  };
  const runKeys = nodes => nodes.map(node => 'run:' + node.querySelector('.conversation-fold').dataset.foldKey);
  const runOpen = keys => keys.map(key => current().folds.get(key)).find(value => value !== undefined) ?? current().expanded;
  function summarize(item) {
    const lines = String(item.text ?? '').trim().split('\n'), first = [...lines[0].trim()];
    return ' · ' + (first.length > 72 ? first.slice(0, 71).join('') + '…' : first.join('')) + (lines.length > 1 ? ' · +' + (lines.length - 1) + ' lines' : '');
  }
  function runLabel(nodes) {
    const counts = new Map();
    for (const node of nodes) {
      const name = node.querySelector('.tool-name').textContent;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return nodes.length + ' tools · ' + [...counts].map(([name, count]) => name + (count > 1 ? ' ×' + count : '')).join(', ');
  }
  function change(update, control) {
    const anchor = visible => control ? control.getBoundingClientRect().top : adapter.cursorTop?.(visible) ?? null;
    const top = anchor(true), restore = adapter.capture(false);
    update();
    adapter.invalidate();
    restore();
    const next = top === null ? null : anchor(false);
    if (next !== null) adapter.viewport.scrollTop += next - top;
    if (distance() > 2) api.pause();
    if (control) adapter.focusFold(control);
  }
  const api = {
    State,
    configure(value) { adapter = value; },
    snapshot() { api.scrolled(); return state.snapshot(scope(), adapter?.id()); },
    restore(value) {
      seen = null;
      state.restore(scope(), adapter?.id(), value);
      for (const fold of adapter?.entries.querySelectorAll('.conversation-fold') ?? []) {
        paintFold(fold, isOpen(current(), fold.dataset.foldKey));
      }
      api.group();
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
      const summary = document.createElement('summary');
      const name = document.createElement('span'), detail = document.createElement('span');
      name.className = 'tool-name';
      name.textContent = item.tool || 'tool';
      detail.className = 'tool-detail';
      detail.textContent = summarize(item);
      summary.append(name, detail);
      summary.title = (item.createdAt ? new Date(item.createdAt).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) + ' · ' : '') + 'Collapsed output is excluded from conversation search. Expand to search its contents.';
      fold.append(summary, body);
      paintFold(fold, isOpen(saved, key));
      const remember = () => {
        body.hidden = !fold.open;
        detail.hidden = fold.open;
        if (adapter?.id() === threadId && scope() === ownerScope) saved.folds.set(key, fold.open);
      };
      fold.addEventListener('toggle', remember);
      summary.addEventListener('click', event => {
        if (!adapter || adapter.id() !== threadId || scope() !== ownerScope) return;
        event.preventDefault();
        api.setFold(fold, !fold.open, event.detail ? summary : null);
      });
      return fold;
    },
    runLabel,
    updateTool(node, item) {
      const detail = node.querySelector('.tool-detail');
      if (detail) setText(detail, summarize(item));
    },
    group() {
      if (!root.document || !adapter) return;
      let answered = false;
      for (const node of [...adapter.entries.children].reverse()) {
        if (node.dataset.role === 'user') answered = false;
        const answer = !answered && node.dataset.source === 'assistant';
        node.classList.toggle('turn-answer', answer);
        answered ||= answer;
      }
      const runs = [];
      let run = null;
      for (const node of adapter.entries.children) {
        if (!node.querySelector(':scope > .conversation-fold')) { run = null; continue; }
        if (!run) runs.push(run = []);
        run.push(node);
      }
      for (const nodes of runs) {
        const grouped = nodes.length > 1, open = !grouped || runOpen(runKeys(nodes));
        let header = nodes.map(node => node.querySelector(':scope > .tool-run')).find(Boolean);
        for (const node of nodes) {
          for (const stale of node.querySelectorAll(':scope > .tool-run')) if (stale !== header || !grouped) stale.remove();
        }
        if (grouped) {
          if (!header) {
            header = document.createElement('div');
            header.setAttribute('role', 'button');
            header.className = 'tool-run';
            header.addEventListener('mousedown', event => { if (event.detail > 1) event.preventDefault(); });
            header.addEventListener('click', event => api.setRun(header, header.getAttribute('aria-expanded') !== 'true', event.detail ? header : null));
          }
          if (header.parentElement !== nodes[0]) nodes[0].prepend(header);
          setText(header, runLabel(nodes));
          header.setAttribute('aria-expanded', String(open));
        }
        nodes.forEach((node, index) => {
          node.toolRun = grouped ? header : null;
          node.toolRunNodes = grouped ? nodes : null;
          node.classList.toggle('tool-run-member', grouped);
          node.hidden = !open && index > 0;
          node.querySelector(':scope > .conversation-fold').hidden = !open;
        });
      }
    },
    setRun(header, open, control) {
      const nodes = header.closest('article').toolRunNodes;
      change(() => {
        for (const key of runKeys(nodes)) current().folds.set(key, open);
        api.group();
      }, control);
    },
    setAll(open) {
      change(() => {
        current().folds.clear();
        current().expanded = open;
        for (const fold of adapter.entries.querySelectorAll('.conversation-fold')) paintFold(fold, open);
        api.group();
      });
    },
    relayout(update) {
      if (!adapter?.id()) return update();
      if (!api.canFollow()) return change(update);
      update();
      adapter.invalidate();
      toTail();
    },
    reveal(node) {
      if (!node?.toolRun || node.toolRun.getAttribute('aria-expanded') === 'true') return;
      for (const key of runKeys(node.toolRunNodes)) current().folds.set(key, true);
      api.group();
      adapter.invalidate();
    },
    setFold(fold, open, control) {
      change(() => {
        paintFold(fold, open);
        current().folds.set(fold.dataset.foldKey, open);
      }, control);
    },
    canFold() { return Boolean(adapter?.foldAtCursor()); },
    toggleFold() {
      const fold = adapter?.foldAtCursor();
      if (!fold) return;
      if (fold.matches('.tool-run')) api.setRun(fold, fold.getAttribute('aria-expanded') !== 'true');
      else api.setFold(fold, !fold.open);
    },
    openFold() {
      const fold = adapter?.foldAtCursor();
      if (fold?.matches('.tool-run')) api.setRun(fold, true);
      else if (fold && !fold.open) api.setFold(fold, true);
    },
    closeFold() {
      const fold = adapter?.foldAtCursor();
      if (!fold) return;
      const run = fold.closest('article').toolRun;
      if (fold.open) api.setFold(fold, false);
      else if (run) api.setRun(run, false);
    },
    moveMessage(delta) { adapter?.moveMessage(delta); },
    navigated() {
      if (distance() > 2 || adapter.selected()) api.pause();
      else api.follow();
    },
    pause() { if (adapter?.id()) { current().following = false; record(); } },
    scrolled() {
      if (!adapter?.id() || !adapter.viewport.clientHeight) return;
      const previous = seen?.id === adapter.id() && seen.scope === scope() ? seen : null;
      record();
      if (!previous || seen.top === previous.top && seen.height === previous.height && seen.client === previous.client) return;
      if (distance() <= 2 && !adapter.selected()) {
        current().following = true;
        if (current().pending.size) { current().pending.clear(); api.status(); }
      } else if (seen.top < previous.top && seen.height === previous.height && seen.client === previous.client) current().following = false;
    },
    tail() {
      if (!adapter?.id() || !adapter.viewport.clientHeight || !current().following) return;
      if (!adapter.selected()) toTail();
      else if (distance() > 2) current().following = false;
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
        api.group();
        adapter.invalidate();
        if (following && !adapter.selected() && !older) {
          toTail();
          current().pending.clear();
        } else {
          restore();
          record();
          if (!older && adapter.selected() && distance() > 2) current().following = false;
          if (!older) for (const node of adapter.entries.children) {
            const key = identity(node);
            if (key && before.get(key) !== (node.entryValue || node.textContent)) current().pending.add(key);
          }
        }
        api.status();
      };
    },
    stream(node, update) {
      const following = api.canFollow();
      update();
      if (!adapter?.id()) return;
      adapter.invalidate();
      api.tail();
      if (following) return;
      current().pending.add(identity(node));
      api.status();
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
