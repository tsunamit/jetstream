const $ = id => document.getElementById(id);
const loop = CubeMath.sequence.length * 900;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let playing = !reduced.matches;
let position = 0;
let last = 0;
let request;
$('time').max = loop;

function paint() {
  $('frame').setAttribute('d', CubeMath.render(position, 900).path);
  $('time').value = position;
  $('clock').textContent = `${(position / 1000).toFixed(1)} / ${loop / 1000}s`;
}

function tick(now) {
  if (now - last >= 1000 / 24) {
    position = (position + (now - last) * Number($('speed').value)) % loop;
    last = now;
    paint();
  }
  request = requestAnimationFrame(tick);
}

function playback(on) {
  playing = on;
  $('play').textContent = on ? 'Pause' : 'Play';
  cancelAnimationFrame(request);
  last = performance.now();
  if (on && !document.hidden) request = requestAnimationFrame(tick);
}

$('play').onclick = () => playback(!playing);
$('time').oninput = () => {
  playback(false);
  position = Number($('time').value);
  paint();
};
reduced.onchange = () => {
  position = 0;
  paint();
  playback(!reduced.matches);
};
document.onvisibilitychange = () => playback(playing);
paint();
playback(playing);

function cube(size, frozen = false) {
  const path = frozen ? `<path d="${CubeMath.render(0, 900).path}"/>` : '<use href="#frame"/>';
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="currentColor">${path}</svg>`;
}

const marks = {
  working: size => cube(size),
  reduced: size => cube(size, true),
  stale: '◇',
  input: '<b>!</b>',
  failed: '<b>×</b>',
  queued: '<b>◷</b>',
  unread: '<span class="square"></span>',
  none: '<span class="blank">No icon</span>',
  app: size => `<img width="${size}" height="${size}" src="../apps/desktop/web/icon.svg" alt="">`
};

function mark(key, size) {
  const value = marks[key] ?? key;
  return `<span class="mark" aria-hidden="true">${typeof value === 'function' ? value(size) : value}</span>`;
}

const rows = [
  ['Working', 'working'],
  ['Last known working', 'stale'],
  ['Needs input', 'input'],
  ['Failed', 'failed'],
  ['Queued', 'queued'],
  ['Working + input + unread', 'working', 'input', 'unread']
];
$('rows').innerHTML = rows.map(([title, ...keys]) =>
  `<div class="row"><span>${title}</span>${keys.map(key => mark(key, 16)).join('')}</div>`
).join('');

const groups = {
  'Work status': [
    ['working', 'Working', 'Online, unarchived and fresh. The tree accepts a live stream or a non-stale poll under two minutes old.', 'sidebar.js · working-indicator.js'],
    ['reduced', 'Reduced motion', 'The same working state with system motion reduction on. The cube stays on its first frame.', 'working-indicator.js'],
    ['stale', 'Last known working', 'The last status was working, but the data is stale, the device is offline or the thread is archived.', 'sidebar.js'],
    ['queued', 'Queued', 'The last poll returned a valid queue timestamp. A failure or input request replaces the clock.', 'sidebar.js'],
    ['input', 'Needs input', 'The thread needs you or has an ask key. This can appear beside a working cube.', 'sidebar.js'],
    ['failed', 'Failed', 'A failed status takes the badge slot even when an ask or queue timestamp is present.', 'sidebar.js'],
    ['unread', 'Unread thread', 'An 8 px square sits beside the other indicators when unread is explicitly true.', 'unread-view.js · style.css'],
    ['none', 'Idle or waiting', 'Neither status has its own icon. An ask, queue or unread marker can still show up.', 'sidebar.js'],
    ['none', 'Turn finished', 'The tree records a status change in row details. There’s no completion animation or task success icon.', 'sidebar.js · activity-view.js']
  ],
  'Navigation': [
    ['●', 'Current thread', 'A dot before the title marks the open conversation, independent of unread status.', 'workspace-theme.css'],
    ['▸', 'Collapsed branch', 'A project or captain has children that are hidden.', 'sidebar.js'],
    ['▾', 'Expanded branch', 'The tree shows child rows. The same triangle also labels action menus and the tree header.', 'sidebar.js · workspace-theme.css'],
    ['←', 'Back', 'Return to the previous workspace location.', 'index.html'],
    ['→', 'Forward', 'Revisit a location after going back.', 'index.html'],
    ['?', 'Shortcuts', 'Open keyboard help from Workspace actions.', 'index.html'],
    ['⋯', 'Web tree options', 'Show filters, quick jumps and other tree controls in the web client.', 'web/desk.js']
  ],
  'Conversation': [
    ['●', 'Unread control', 'The read button says “● Unread” for an unread conversation. The thread list uses a square instead.', 'unread-view.js'],
    ['↓', 'New output', 'Jump to new stream output or follow the latest messages when reading position is held.', 'stream-view.js · conversation-buffer.js'],
    ['⋮', 'Conversation actions', 'At 600 px or narrower the menu label becomes a vertical ellipsis.', 'workspace-shell.js'],
    ['none', 'Stream health', 'Connecting, live, reconnecting and polling states use text rather than a spinner.', 'stream-view.js']
  ],
  'Brand': [
    ['app', 'Web app icon', 'The favicon, touch icon and web app manifest share this SVG.', 'web/icon.svg · web/server.cjs'],
    ['▰', 'Hidden brand mark', 'The header still contains this glyph. The workspace theme hides it.', 'index.html · workspace-theme.css']
  ]
};

let active = 'All';
function render() {
  const query = $('query').value.trim().toLowerCase();
  const cards = Object.entries(groups).flatMap(([group, items]) =>
    active === 'All' || active === group ? items : []
  ).filter(item => item.join(' ').toLowerCase().includes(query));
  $('cards').innerHTML = cards.map(([key, title, description, source]) =>
    `<article><div class="preview">${mark(key, 64)}</div><b>${title}</b><p>${description}</p><small>${source}</small></article>`
  ).join('');
  $('count').textContent = cards.length;
  $('empty').hidden = cards.length !== 0;
  for (const button of $('filters').children) {
    button.setAttribute('aria-pressed', button.textContent === active);
  }
}
for (const group of ['All', ...Object.keys(groups)]) {
  const button = document.createElement('button');
  button.textContent = group;
  button.onclick = () => { active = group; render(); };
  $('filters').append(button);
}
$('query').oninput = render;
render();

const tokens = {
  normal: '#16191d', fg: '#d5dbdf', comment: '#919ca7', select: '#a8c7b0',
  info: '#a6c7e8', warn: '#e3c482', error: '#ed9691', visual: '#675578'
};
$('colors').innerHTML = Object.entries(tokens).map(([name, color]) =>
  `<div><i style="background:${color}"></i><code>--hl-${name}</code><small>${color}</small></div>`
).join('');
