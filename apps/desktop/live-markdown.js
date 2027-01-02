(function(root) {
  const marker = /^\s*(?:>\s?)*(?:(?:[-*+]|\d{1,9}[.)]|#{1,6})\s+(?:\[[ xX]\]\s+|\[[ xX]?\]?$)?)?/;
  const unfinishedLine = /^\s*(?:>\s*)*(?:#{1,6}|[-+*]|\d{1,9}[.)]?|[-=]{2,}|\||[-*+]\s+\[[ xX]?\]?)?\s*$/;
  const word = /[\p{L}\p{N}_]/u;
  const opensEmphasis = /[\p{L}\p{N}"'“‘(\[`*_~$]/u;

  function openFence(lines) {
    let fence = null;
    lines.forEach((line, index) => {
      if (!fence) {
        const [, run, info] = line.match(/^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+|>\s?)*(`{3,}|~{3,})(.*)$/) ?? [];
        if (run && !(run[0] === '`' && info.includes('`'))) fence = {char:run[0], size:run.length, index};
      } else {
        const close = line.replace(/^\s*(?:>\s?)*/, '').trimEnd();
        if (close.length >= fence.size && [...close].every(char => char === fence.char)) fence = null;
      }
    });
    return fence;
  }

  function closeInline(text) {
    const open = [];
    let out = '';
    for (let i = 0; i < text.length;) {
      const char = text[i];
      if (char === '\\') {
        if (i + 1 === text.length) break;
        out += text.slice(i, i += 2);
        continue;
      }
      if (char === '`') {
        const run = text.slice(i).match(/^`+/)[0], rest = text.slice(i + run.length);
        const close = [...rest.matchAll(/`+/g)].find(match => match[0].length === run.length);
        if (close) { out += text.slice(i, i += run.length + close.index + run.length); continue; }
        const code = rest.replace(/`+$/, '');
        if (code.trim()) out += run + code + run;
        break;
      }
      const image = char === '!' && text[i + 1] === '[';
      if (char === '[' || image) {
        const start = i + (image ? 2 : 1), rest = text.slice(start);
        const label = rest.match(/^(?:\\.|`[^`]*`|\[[^\[\]]*\]|[^\[\]\\])*\]/)?.[0];
        if (!label) {
          if (image) break;
          i++;
          continue;
        }
        const after = rest.slice(label.length), target = after.match(/^\((?:[^()\\]|\\.|\([^()]*\))*\)/)?.[0];
        if (target) { out += text.slice(i, i = start + label.length + target.length); continue; }
        if (after && after[0] !== '(') { out += text.slice(i, i = start + label.length); continue; }
        if (!image) out += after ? '[' + label + '(#)' : closeInline(label.slice(0, -1));
        break;
      }
      if ('*_~'.includes(char)) {
        const run = text.slice(i).match(char === '*' ? /^\*+/ : char === '_' ? /^_+/ : /^~+/)[0];
        const before = text[i - 1] ?? ' ', after = text[i + run.length];
        i += run.length;
        if (after === undefined) {
          let left = run.length;
          for (let top = open.at(-1); left && top?.char === char && top.size <= left; top = open.at(-1)) { out += char.repeat(top.size); left -= top.size; open.pop(); }
          break;
        }
        let left = run.length;
        if (/\S/.test(before) && !(char === '_' && word.test(after))) {
          for (let at = open.findLastIndex(entry => entry.char === char); left && at >= 0; at = open.findLastIndex(entry => entry.char === char)) {
            const used = Math.min(left, open[at].size);
            left -= used;
            open[at].size -= used;
            open.length = open[at].size ? at + 1 : at;
          }
        }
        if (left && /\S/.test(after) && !word.test(before) && (char === '~' ? left === 2 : left > 1 || opensEmphasis.test(after))) open.push({char, size:left});
        out += run;
        continue;
      }
      out += char;
      i++;
    }
    return out.trimEnd() + open.reverse().map(({char, size}) => char.repeat(size)).join('');
  }

  const cells = row => row.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/);
  function closeTable(lines) {
    let start = lines.length;
    while (start && /^\s{0,3}\|/.test(lines[start - 1])) start--;
    const rows = lines.slice(start);
    if (!rows.length || rows.length > 2 || start && lines[start - 1].trim()) return lines;
    const header = cells(rows[0]);
    if (rows.length === 2) {
      const rule = cells(rows[1]);
      if (!/^[\s|:-]*$/.test(rows[1]) || rule.length === header.length && rule.every(cell => /^\s*:?-+:?\s*$/.test(cell))) return lines;
    } else if (!header.some(cell => cell.trim())) return lines.slice(0, start);
    const head = /(?<!\\)\|\s*$/.test(rows[0]) ? rows[0] : rows[0] + ' |';
    return [...lines.slice(0, start), head, '|' + ' --- |'.repeat(header.length)];
  }

  function complete(text) {
    const lines = text.split('\n'), last = lines.length - 1, fence = openFence(lines);
    if (fence) {
      const partial = lines[last].trim();
      if (fence.index === last || partial && [...partial].every(char => char === fence.char)) lines.pop();
      return lines.join('\n');
    }
    if (/^\s*(?:`{1,2}|~{1,2})$/.test(lines[last])) lines[last] = '';
    let from = last;
    const table = /^\s{0,3}\|/.test(lines[last]);
    if (!table) while (from && lines[from].trim() && !lines[from].match(marker)[0].trim() && lines[from - 1].trim()) from--;
    const scope = lines.slice(from).join('\n');
    const skip = table ? scope.match(/^.*(?<!\\)\|/)[0].length : scope.match(marker)[0].length;
    const closed = scope.slice(0, skip) + closeInline(scope.slice(skip));
    const result = [...lines.slice(0, from), ...closed.split('\n')];
    if (unfinishedLine.test(result.at(-1))) result.pop();
    return closeTable(result).join('\n').trimEnd();
  }

  function settled(tokens) {
    const solid = tokens.map((token, index) => token.type === 'space' ? -1 : index).filter(index => index >= 0);
    return solid.length > 1 ? solid.at(-1) : 0;
  }

  const LAG = 0.35, EASE = 0.2, FLOOR = 40, MAX_BACKLOG = 2000;
  class Pace {
    constructor() { this.rate = FLOOR; this.carry = 0; }
    step(backlog, seconds, left = Infinity) {
      if (backlog <= 0) { this.carry = 0; return 0; }
      const target = Math.max(FLOOR, backlog / LAG);
      this.rate += (target - this.rate) * (1 - Math.exp(-seconds / EASE));
      const rate = Math.max(this.rate, backlog / Math.max(left, seconds));
      this.carry += rate * seconds;
      const count = Math.floor(this.carry);
      this.carry -= count;
      return Math.min(backlog, Math.max(count, backlog - MAX_BACKLOG));
    }
  }

  const segments = new Intl.Segmenter(undefined, {granularity:'grapheme'});
  function boundary(text, from, to) {
    if (to >= text.length) return text.length;
    const start = Math.max(from, to - 64);
    for (const {index, segment} of segments.segment(text.slice(start, to + 64))) if (start + index + segment.length >= to) return start + index + segment.length;
    return to;
  }

  const api = {complete, settled, Pace, boundary};
  root.LiveMarkdown = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
