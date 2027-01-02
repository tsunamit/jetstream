(function (root) {
  const largeFile = 1000;
  const escapes = {a:7, b:8, t:9, n:10, v:11, f:12, r:13};
  function unquote(name) {
    if (!name.startsWith('"')) return name.replace(/\t$/, '');
    const parts = name.replace(/^"|"\t?$/g, '').match(/\\[0-7]{3}|\\.|[^\\]+/g) ?? [], encoder = new TextEncoder();
    return new TextDecoder().decode(Uint8Array.from(parts.flatMap(part => part[0] !== '\\' ? [...encoder.encode(part)] : /^\\\d/.test(part) ? [parseInt(part.slice(1), 8)] : [escapes[part[1]] ?? part.charCodeAt(1)])));
  }
  const side = name => { const value = unquote(name); return value === '/dev/null' ? null : value.replace(/^[ab]\//, ''); };
  function parse(source) {
    return source.split(/^(?=diff --git )/m).filter(part => part.startsWith('diff --git ')).map(part => {
      const start = part.search(/^@@ /m), head = start < 0 ? part : part.slice(0, start), patch = start < 0 ? '' : part.slice(start).replace(/\n$/, '');
      const field = name => new RegExp('^' + name + ' (.*)$', 'm').exec(head)?.[1];
      const from = field('rename from'), to = field('rename to'), names = /^diff --git (?:"a\/.*"|a\/.*) ("b\/.*"|b\/.*)$/m.exec(head);
      const before = field('---'), after = field('\\+\\+\\+');
      const oldPath = from ? unquote(from) : before ? side(before) : names && side(names[1]), path = to ? unquote(to) : after && side(after) || oldPath;
      const status = /^new file mode/m.test(head) ? 'added' : /^deleted file mode/m.test(head) ? 'deleted' : from ? 'renamed' : 'modified';
      const binary = /^(Binary files |GIT binary patch)/m.test(head);
      const lines = hunks(patch).flatMap(hunk => hunk.lines), count = type => lines.filter(line => line.type === type).length;
      return {path, ...(status === 'renamed' ? {oldPath} : {}), status, binary, additions:count('+'), deletions:count('-'), patch};
    });
  }
  function hunks(patch) {
    const result = [];
    let hunk, oldLine, newLine;
    for (const raw of patch ? patch.split('\n') : []) {
      const head = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/.exec(raw);
      if (head && !(hunk && (hunk.oldLeft > 0 || hunk.newLeft > 0))) {
        hunk = {header:raw, section:head[5], lines:[], change:0, oldLeft:Number(head[2] ?? 1), newLeft:Number(head[4] ?? 1)};
        oldLine = Number(head[1]); newLine = Number(head[3]); result.push(hunk);
        continue;
      }
      if (!hunk) continue;
      if (raw.startsWith('\\')) { if (hunk.lines.length) hunk.lines.at(-1).noEnd = true; continue; }
      if (hunk.oldLeft <= 0 && hunk.newLeft <= 0) continue;
      const type = raw[0] === '+' || raw[0] === '-' ? raw[0] : ' ', line = {type, text:raw.slice(1).replace(/\r$/, '')};
      if (type !== '+') { line.old = oldLine++; hunk.oldLeft--; }
      if (type !== '-') { line.new = newLine++; hunk.newLeft--; }
      hunk.lines.push(line);
    }
    for (const {lines} of result) for (const [left, right] of pairs(lines)) if (left !== right && left !== null && right !== null) mark(lines[left], lines[right]);
    for (const hunk of result) hunk.change = Math.max(0, hunk.lines.findIndex(line => line.type !== ' '));
    return result;
  }
  function pairs(lines) {
    const result = [];
    for (let i = 0; i < lines.length;) {
      if (lines[i].type === ' ') { result.push([i, i]); i++; continue; }
      const gone = [], added = [];
      while (lines[i]?.type === '-') gone.push(i++);
      while (lines[i]?.type === '+') added.push(i++);
      for (let n = 0; n < Math.max(gone.length, added.length); n++) result.push([gone[n] ?? null, added[n] ?? null]);
    }
    return result;
  }
  function mark(before, after) {
    const a = before.text, b = after.text, limit = Math.min(a.length, b.length);
    let start = 0, end = 0;
    while (start < limit && a[start] === b[start]) start++;
    while (end < limit - start && a.at(-1 - end) === b.at(-1 - end)) end++;
    if (a === b || (start + end) * 3 < Math.max(a.length, b.length)) return;
    before.change = [start, a.length - end]; after.change = [start, b.length - end];
  }
  const load = files => files.map(file => ({...file, hunks:hunks(file.patch)}));
  const size = file => file.hunks.reduce((total, hunk) => total + hunk.lines.length, 0);
  const folds = files => ({files:new Set(files.flatMap((file, f) => size(file) > largeFile ? [f] : [])), hunks:new Set()});
  const hunkKey = (f, h) => f + ':' + h;
  function note(file) {
    if (file.binary) return 'Binary file. There is no text to compare.';
    if (file.hunks.length) return '';
    if (file.status === 'renamed') return 'Renamed from ' + file.oldPath + '. The content did not change.';
    if (file.additions || file.deletions) return 'This diff is too large to show.';
    return 'No text changes.';
  }
  function rows(files, view, current, closed) {
    const result = [];
    files.forEach((file, f) => {
      if (view === 'scroll') {
        result.push({type:'file', f, h:null, l:null});
        if (closed.files.has(f)) return;
      } else if (f !== current) return;
      const text = note(file);
      if (text) result.push({type:'note', f, h:null, l:null, text});
      file.hunks.forEach((hunk, h) => {
        result.push({type:'hunk', f, h, l:null});
        if (closed.hunks.has(hunkKey(f, h))) return;
        if (view === 'split') for (const [left, right] of pairs(hunk.lines)) result.push({type:'pair', f, h, left, right});
        else hunk.lines.forEach((_line, l) => result.push({type:'line', f, h, l}));
      });
    });
    return result;
  }
  function position(row, newer = true) {
    if (!row) return {f:0, h:null, l:null};
    return {f:row.f, h:row.h, l:row.type === 'pair' ? (newer ? row.right ?? row.left : row.left ?? row.right) : row.l};
  }
  function locate(rows, {f, h, l}) {
    const match = test => rows.findIndex(row => row.f === f && test(row));
    let index = l === null ? -1 : match(row => row.h === h && (row.type === 'pair' ? row.left === l || row.right === l : row.l === l));
    if (index < 0 && h !== null) index = match(row => row.type === 'hunk' && row.h === h);
    return Math.max(0, index < 0 ? match(() => true) : index);
  }
  function compare(a, b) {
    return a.f - b.f || (a.h ?? -1) - (b.h ?? -1) || (a.l ?? -1) - (b.l ?? -1);
  }
  function changes(files, view, closed) {
    return files.flatMap((file, f) => view === 'scroll' && closed.files.has(f) ? [{f, h:null, l:null}] :
      file.hunks.map((hunk, h) => ({f, h, l:closed.hunks.has(hunkKey(f, h)) ? null : hunk.change})));
  }
  function nextChange(files, view, closed, from, direction) {
    const list = changes(files, view, closed);
    return direction > 0 ? list.find(item => compare(item, from) > 0) : list.findLast(item => compare(item, from) < 0);
  }
  function searchable(files, view, current) {
    const result = [];
    files.forEach((file, f) => {
      if (view === 'scroll') result.push({f, h:null, l:null, text:file.path});
      else if (f !== current) return;
      file.hunks.forEach((hunk, h) => {
        result.push({f, h, l:null, text:hunk.header});
        hunk.lines.forEach((line, l) => result.push({f, h, l, text:line.text}));
      });
    });
    return result;
  }
  const api = {parse, load, folds, size, hunkKey, rows, position, locate, compare, nextChange, searchable, largeFile};
  if (typeof module !== 'undefined') module.exports = api;
  else root.DiffModel = api;
})(globalThis);
