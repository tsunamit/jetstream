(function (root) {
  const maxBytes = 400000, maxColumns = 12, maxItems = 5000;
  const defaults = () => ({version:1, columns:['Inbox', 'Next', 'Doing', 'Review', 'Done'].map(name => ({name, items:[]}))});
  const copy = board => ({version:1, columns:board.columns.map(({name, items}) => ({name, items:[...items]}))});
  const count = board => board.columns.reduce((total, column) => total + column.items.length, 0);
  function columnName(value, others = []) {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name || name.length > 40) throw Error('Use a column name of 1–40 characters.');
    if (others.some(other => other.toLowerCase() === name.toLowerCase())) throw Error('There is already a “' + name + '” column.');
    return name;
  }
  function config(value) {
    if (!value || value.version !== 1 || Object.keys(value).some(key => !['version', 'columns'].includes(key)) || !Array.isArray(value.columns) || !value.columns.length || value.columns.length > maxColumns) throw Error('Invalid task board.');
    const names = [], ids = new Set();
    for (const column of value.columns) {
      if (!column || Object.keys(column).some(key => !['name', 'items'].includes(key)) || !Array.isArray(column.items)) throw Error('Invalid task board column.');
      names.push(columnName(column.name, names));
      for (const id of column.items) {
        if (typeof id !== 'string' || !id || id.length > 160 || ids.has(id)) throw Error('Invalid task board thread.');
        ids.add(id);
      }
    }
    if (ids.size > maxItems) throw Error('The task board holds at most ' + maxItems + ' threads.');
    return copy(value);
  }
  function groups(board, rows) {
    const byId = new Map(rows.map(row => [row.id, row])), placed = new Set(board.columns.flatMap(column => column.items));
    return board.columns.map((column, index) => [
      ...(index ? [] : rows.filter(row => !placed.has(row.id))),
      ...column.items.map(id => byId.get(id)).filter(Boolean)
    ]);
  }
  function reorder(board, visible, column, row, delta) {
    const shown = visible[column].map(item => item.id), target = row + delta;
    if (!shown[row] || !shown[target]) return null;
    const next = copy(board), {items} = next.columns[column];
    const all = [...shown.filter(id => !items.includes(id)), ...items];
    [shown[row], shown[target]] = [shown[target], shown[row]];
    const group = new Set(shown);
    next.columns[column].items = all.map(id => group.has(id) ? shown.shift() : id);
    return trim(next, visible);
  }
  function relabel(board, visible, column, row, delta) {
    const id = visible[column][row]?.id, target = column + delta;
    if (!id || !board.columns[target]) return null;
    const next = copy(board), {items} = next.columns[target];
    for (const entry of next.columns) entry.items = entry.items.filter(item => item !== id);
    const at = visible[target][row]?.id;
    if (at && items.includes(at)) next.columns[target].items.splice(items.indexOf(at), 0, id);
    else if (target) next.columns[target].items.push(id);
    else if (items.length && !at) next.columns[target].items.push(id);
    return trim(next, visible);
  }
  function assign(board, visible, ids, column) {
    const next = copy(board), moving = new Set(ids);
    for (const entry of next.columns) entry.items = entry.items.filter(id => !moving.has(id));
    if (column) next.columns[column].items.push(...ids);
    return trim(next, visible);
  }
  function trim(board, visible) {
    if (count(board) <= maxItems) return board;
    const shown = new Set(visible.flat().map(item => item.id));
    for (const column of board.columns) column.items = column.items.filter(id => shown.has(id));
    return board;
  }
  function addColumn(board, after, value) {
    if (board.columns.length >= maxColumns) throw Error('The board holds at most ' + maxColumns + ' columns.');
    const next = copy(board);
    next.columns.splice(after + 1, 0, {name:columnName(value, board.columns.map(column => column.name)), items:[]});
    return next;
  }
  function renameColumn(board, index, value) {
    const next = copy(board);
    next.columns[index].name = columnName(value, board.columns.filter((_, other) => other !== index).map(column => column.name));
    return next;
  }
  function removeColumn(board, index) {
    if (!index) throw Error('The first column holds threads without a label, so it stays.');
    const next = copy(board);
    next.columns.splice(index, 1);
    return next;
  }
  const api = {defaults, config, groups, reorder, relabel, assign, addColumn, renameColumn, removeColumn, maxBytes};
  if (typeof module !== 'undefined') module.exports = api;
  else root.TaskBoard = api;
})(globalThis);
