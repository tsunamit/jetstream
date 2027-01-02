import './conversation-buffer.js';
import './live-markdown.js';

const {complete, settled, Pace, boundary} = globalThis.LiveMarkdown;
const FINISH_MS = 300, GRACE_MS = 300, MAX_BLOCK = 20000;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function sync(current, next, from = 0) {
  const wanted = [...next.childNodes];
  wanted.forEach((node, index) => {
    const old = current.childNodes[from + index];
    if (!old) return current.append(node);
    if (old.nodeName !== node.nodeName) return old.replaceWith(node);
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.data.startsWith(old.data)) { if (node.data.length > old.data.length) old.appendData(node.data.slice(old.data.length)); }
      else old.data = node.data;
      return;
    }
    if (old.nodeName === 'BUTTON') return;
    for (const {name, value} of node.attributes) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
    for (const {name} of [...old.attributes]) if (!node.hasAttribute(name)) old.removeAttribute(name);
    sync(old, node);
  });
  while (current.childNodes.length > from + wanted.length) current.lastChild.remove();
}

export function liveText(article, body, {lex, fragment}) {
  let target = '', shown = 0, frame = null, last = 0, nextPaint = 0, deadline = 0, pace = new Pace();
  let offset = 0, nodes = 0, plain = false;

  function restart() { shown = offset = nodes = 0; plain = false; pace = new Pace(); }
  function paint() {
    let tail = target.slice(offset, shown);
    const next = document.createDocumentFragment();
    if (!plain) {
      const tokens = lex(tail), count = settled(tokens);
      const done = tokens.slice(0, count).map(token => token.raw).join('');
      if (done && tail.startsWith(done)) {
        next.append(fragment(done));
        offset += done.length;
        tail = tail.slice(done.length);
      }
      plain = tail.length > MAX_BLOCK;
    }
    const finished = next.childNodes.length;
    if (plain) {
      const source = document.createElement('div'), pre = document.createElement('pre');
      source.className = 'stream-source';
      pre.textContent = tail;
      source.append(pre);
      next.append(source);
    } else next.append(fragment(complete(tail)));
    window.ConversationBuffer.stream(article, () => sync(body, next, nodes));
    nodes += finished;
  }
  function tick(now) {
    frame = null;
    if (!article.isConnected) return;
    const seconds = Math.min(1, Math.max(0.001, (now - last) / 1000));
    if (now >= nextPaint) {
      last = now;
      const backlog = target.length - shown;
      const count = reduced.matches ? backlog : pace.step(backlog, seconds, deadline ? (deadline - now) / 1000 : Infinity);
      if (count) {
        shown = boundary(target, shown, shown + count);
        const start = performance.now();
        paint();
        nextPaint = now + (performance.now() - start) * 2;
      }
    }
    if (shown < target.length) frame = requestAnimationFrame(tick);
  }
  function feed(text) {
    text = text.replace(/\r\n?/g, '\n');
    if (text === target) return;
    if (!text.startsWith(target.slice(0, shown))) restart();
    target = text;
    if (frame === null) { last = performance.now(); frame = requestAnimationFrame(tick); }
  }
  return {
    feed,
    finish(text) {
      if (!text.replace(/\r\n?/g, '\n').startsWith(target.slice(0, shown))) return;
      deadline = performance.now() + FINISH_MS;
      feed(text);
    },
    get landing() { return deadline + GRACE_MS > performance.now() && shown < target.length && article.isConnected; }
  };
}
