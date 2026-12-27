const picker = $('picker'), search = $('picker-search');
let collection = 'results', selected = 0, matches = [], catalog = null;
let origin = null, originRow = null;
let pickerQuerySnapshot = null;
let pickerRequest = 0, pickerLoading = false, pickerError = '';
let commandContext = null;
const pickerCollections = new Map();
let pickerBrowsing = false, previewFocused = false;
function cyclePickerCollection(delta) {
  const tabs=[...$('picker-tabs').querySelectorAll('button')].filter(button=>!button.disabled);
  const index=tabs.findIndex(button=>button.dataset.picker===collection);
  showPicker(tabs[(index+delta+tabs.length)%tabs.length].dataset.picker);
}
function pickerHints() {
  const hint = (id, action) => [primaryMappingLabel(id), action].filter(Boolean).join(' ');
  if (document.activeElement === search || document.activeElement === $('picker-list')) pickerBrowsing = document.activeElement !== search;
  if (!$('picker-keys').contains(document.activeElement)) previewFocused = $('picker-preview').contains(document.activeElement);
  $('picker-focus').textContent = previewFocused ? hint('pickerPreviewLeave','list') : hint('pickerPreviewFocus','preview');
  $('picker-browse').textContent = pickerBrowsing ? hint('pickerBrowseQuery','insert') : hint('pickerBrowseMode','normal');
  $('picker-open').textContent = hint('pickerOpen',collection === 'commands' ? 'run' : 'open');
  $('close-picker').textContent = previewFocused ? 'Esc list' : pickerQuerySnapshot ? 'Esc restore' : 'Esc close';
  $('picker-help-toggle').textContent = hint(pickerBrowsing && primaryMappingLabel('pickerBrowseHelp') ? 'pickerBrowseHelp' : 'pickerHelp','pickers & keys');
}
function openPickerHelp() {
  const keys = $('picker-mappings');
  keys.replaceChildren();
  for (const [id,[label,scope]] of Object.entries(Keymaps.actions)) {
    if (!['picker','pickerBrowse','pickerPreview'].includes(scope) || (id.startsWith('mark') && collection !== 'pins')) continue;
    const term = document.createElement('dt'), description = document.createElement('dd');
    term.textContent = mappingLabel(id) || 'Unmapped';
    const action = label.replace(/^picker(?: ?(?:browse|preview))?: /i,'').replace(' (search focus)','');
    description.textContent = ({pickerBrowse:'Normal: ', pickerPreview:'Preview: '}[scope] ?? '') + action;
    keys.append(term,description);
  }
  for (const button of $('picker-tabs').children) button.textContent = labels[button.dataset.picker] + keyHint(button.dataset.picker);
  picker.querySelector('.picker-columns').inert = true;
  $('picker-help-toggle').setAttribute('aria-expanded','true');
  $('picker-help').hidden = false;
  $('picker-help').scrollTop = 0;
  $('picker-tabs').querySelector('[aria-pressed=true]').focus();
}
function closePickerHelp() {
  if ($('picker-help').hidden) return false;
  $('picker-help').hidden = true;
  picker.querySelector('.picker-columns').inert = false;
  $('picker-help-toggle').setAttribute('aria-expanded','false');
  if (picker.open) (pickerBrowsing ? $('picker-list') : search).focus();
  return true;
}
$('picker-help-toggle').onclick = openPickerHelp;
$('picker-return').onclick = closePickerHelp;
$('picker-tabs').onkeydown = event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  const direction = {ArrowDown:1,j:1,ArrowUp:-1,k:-1}[event.key];
  if (!direction) return;
  event.preventDefault();
  const buttons = [...$('picker-tabs').querySelectorAll('button:enabled')];
  buttons[(buttons.indexOf(event.target) + direction + buttons.length) % buttons.length].focus();
};
function browsePicker() {pickerQuerySnapshot=null;$('picker-list').focus();pickerHints();keyboardMode();}
function editPickerQuery() {pickerQuerySnapshot={query:search.value,selected,id:matches[selected]?.id,scroll:$('picker-list').scrollTop};search.focus();search.select();pickerHints();keyboardMode();}
function cancelPickerQuery() {
  if(!pickerQuerySnapshot)return false;
  const saved=pickerQuerySnapshot;pickerQuerySnapshot=null;search.value=saved.query;selected=saved.selected;renderPicker(false);const index=matches.findIndex(i=>i.id===saved.id);if(index>=0){selected=index;renderPicker();}browsePicker();$('picker-list').scrollTop=saved.scroll;return true;
}
const visits = new Map(), viewed = new Set();
let visitOrder = 0;
function recordVisit(item) { if (item) { visits.set(item.id, ++visitOrder); notifications.visit(item.id); } }
const labels = { commands:'Commands for current window', centralSearch:'Search captains and threads', threads:'Recent by your last message · all', captains:'Recent by your last message · captains', views:'View stack', running:'What’s running', needs:'What needs me', results:'Recent results', pins:'Marks', notifications:'Notifications' };
let pins = RecentViews.marks(readStored('demo-pins'));
let pinsKey = 'demo-pins', sentKey = '';
let markRegister = null, markUndos = [];
const sent = new RecentViews.Sent();
function readStored(key) {try {return localStorage.getItem(key);} catch {return null;}}
function store(key, value) {try {localStorage.setItem(key, value);} catch {say('This browser could not save the change. It lasts until you reload.');}}
function saveSent() {
  if (!sentKey) return;
  sent.merge(readStored(sentKey));
  store(sentKey, sent.serialize());
}
function noteSent(id, at) {if (sent.observe(id, at)) saveSent();}
function knownContext(id) {
  if (!id) return undefined;
  for (const data of [catalog, workTree.state.data]) {
    const captain = data?.captains.find(item => item.id === id), item = captain ?? data?.threads.find(item => item.id === id);
    if (item) return {...item, isCaptain:Boolean(captain) || item.isCaptain, parentId:item.parentId || item.captain?.jamId};
  }
  return thread?.id === id ? thread : history.findLast(view => view.item?.id === id)?.item;
}
function markButton() {
  const marked = pins.includes(thread?.id);
  $('pin-current').textContent = marked ? 'Unmark current thread' : 'Mark current thread' + keyHint('pin');
}
async function renderPins() {
  if (demoMode && !catalog) catalog = await client.activity();
  $('pins').hidden = !demoMode && !pins.length;
  $('pin-list').replaceChildren(...pins.map((id, index) => {
    const item = knownContext(id);
    const button = document.createElement('button');
    const name=document.createElement('span'),meta=document.createElement('span');name.className='thread-name';name.textContent=item?titleOf(item):'Thread not loaded';meta.className='thread-meta';button.append(name,meta);
    if(item){workIndicator(button,item,!workTree.state.stale&&Date.now()-workTree.state.updated<120000,'pin:'+id);if(typeof readState!=='undefined')readState.decorate(button,item);}
    const parent=item?.parentId;
    button.title = ['Mark ' + (index + 1) + keyHint('pin' + (index + 1)),item?.isCaptain?'Captain':parent?'Crew thread':'Thread',parent?'crew of '+(knownContext(parent)?.title||'Captain not loaded'):'',(catalog??workTree.state.data).projects.find(p=>p.id===item?.projectId)?.name].filter(Boolean).join(' · ');
    const details=document.createElement('span');details.className='row-details';details.textContent=button.title;meta.append(details);
    button.onclick = () => jumpPin(index);
    return button;
  }));
  markButton();
}
function setMarks(next) {
  pins = next;
  store(pinsKey, JSON.stringify(pins));
  renderPins().catch(fail);
}
function addMark() {
  if (!thread) return;
  const index = pins.indexOf(thread.id);
  if (index < 0) { setMarks([...pins, thread.id]); Sounds.play('mark'); }
  say((index < 0 ? 'Marked as ' : 'Already mark ') + (index < 0 ? pins.length : index + 1) + keyHint('pins'), 4000);
}
function togglePin() {
  if (!thread) return;
  if (pins.includes(thread.id)) setMarks(pins.filter(id => id !== thread.id));
  else addMark();
}
async function jumpPin(index) {
  try {
    const id = pins[index];
    if (!id) { say('Mark ' + (index + 1) + ' is empty' + (keyHint('pin') ? keyHint('pin') + ' marks the open thread.' : '.'), 4000); return; }
    const request = navigationRequest;
    if (!knownContext(id)) {
      if (demoMode) catalog = await client.activity(); else await workTree.refresh(true);
      if (request !== navigationRequest) return;
    }
    const item = knownContext(id);
    if (!item) { say('Mark ' + (index + 1) + ' is no longer available.'); return; }
    await openMark(item);
  } catch (error) { fail(error); }
}
function openMark(item) {
  const alreadyOpen = thread?.id === item.id && !newThread.active && !referenceTarget;
  if (!alreadyOpen) Sounds.play('markSwitch');
  return openThread(item, { projectId: item.projectId, focus: 'conversation' });
}
function marksEditable(id) {
  if (!picker.open || collection !== 'pins') return false;
  if (id === 'markCut') return matches.length > 0;
  if (id === 'markUndo') return markUndos.length > 0;
  if (search.value.trim()) return false;
  return ['markPaste', 'markPasteAbove'].includes(id) ? markRegister !== null && !pins.includes(markRegister) : matches.length > 0;
}
function editMarks(next, index) {
  markUndos = [...markUndos.slice(-49), {pins, selected}];
  setMarks(next); selected = index; renderPicker(false);
}
function cutMark() {
  const id = matches[selected].id;
  markRegister = id;
  editMarks(pins.filter(value => value !== id), selected);
}
function pasteMark(offset) {
  const index = pins.length ? selected + offset : 0;
  editMarks(RecentViews.insert(pins, markRegister, index), index);
}
function moveMark(delta) {
  const index = selected + delta;
  if (index < 0 || index >= pins.length) return;
  editMarks(RecentViews.insert(pins, pins[selected], index), index);
}
function undoMarks() {
  const last = markUndos.pop();
  setMarks(last.pins); selected = last.selected; renderPicker(false);
}
$('pin-current').onclick = togglePin;
for (const button of $('mark-actions').children) button.onclick = () => {
  const id = {up:'markMoveUp', down:'markMoveDown', cut:'markCut'}[button.dataset.mark];
  if (marksEditable(id)) keyHandlers[id]();
  browsePicker();
};
window.addEventListener('storage', event => {
  if (event.key === pinsKey) { pins = RecentViews.marks(event.newValue); markUndos = []; renderPins().catch(fail); }
  else if (event.key === sentKey && sentKey) sent.merge(event.newValue);
  else return;
  if (picker.open) renderPicker();
});
const kindPaths = {
  captain:'M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  thread:'M2 3h12v8H7l-3 3v-3H2z'
};
function kindIcon(item) {
  const kind = item.isCaptain ? 'captain' : 'thread', svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('class', 'kind-icon'); svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true'); svg.dataset.kind = kind;
  path.setAttribute('d', kindPaths[kind]); svg.append(path);
  return svg;
}
function loadedMessage(id) {
  const text = RecentViews.mine(messageCache.get(id)?.items ?? [])?.text?.trim();
  return text ? 'You · ' + text.slice(0, 600) : '';
}
function pickerPreview(item, context) {
  if (collection === 'results') return item.detail;
  if (collection === 'commands') return item.detail + '\n\n' + item.id;
  const messages = messageCache.get(item.threadId)?.items ?? [];
  const latest = messages.findLast(entry => (entry.source === 'assistant' || entry.source === 'user' && !entry.sender) && typeof entry.text === 'string' && entry.text.trim());
  const accepted = [...outgoing.items.values()].findLast(entry => entry.threadId === item.threadId && entry.state === 'accepted');
  let body = context?.ask?.text;
  if (!body && accepted && (!latest || Date.parse(accepted.createdAt) > Date.parse(latest.createdAt))) body = 'You\n' + accepted.text;
  if (!body && latest) body = (latest.source === 'assistant' ? 'Assistant' : 'User') + '\n' + latest.text.trim();
  const detail = collection === 'views' ? item.detail : '';
  if (body) return [detail,body.slice(0,2400)].filter(Boolean).join('\n\n');
  if (context && !demoMode) return [detail,context.description].filter(Boolean).join('\n\n');
  return item.detail;
}

const glimpses = new Map(), glimpseFresh = 15000, glimpsePages = 5;
let glimpseTimer = null;
const showsGlimpse = () => ['threads','captains','notifications'].includes(collection);
function glimpseItems(id) {
  const cached = messageCache.get(id);
  if (thread?.id === id && cached?.caughtUp && RecentViews.mine(cached.items)) return {items:Transcript.live(cached.items), live:true};
  const entry = glimpses.get(id);
  return {...entry, items:Transcript.live(entry?.items ?? cached?.items ?? [])};
}
async function loadGlimpse(id) {
  const entry = glimpses.get(id) ?? {};
  glimpses.delete(id); glimpses.set(id, entry);
  if (glimpses.size > 50) glimpses.delete(glimpses.keys().next().value);
  entry.loading = true; entry.error = '';
  const wanted = () => picker.open && showsGlimpse() && matches[selected]?.threadId === id;
  let items = [], before, pages = 0;
  try {
    do {
      const page = await client.content(id, before ? {latest:true, before} : {latest:true});
      items = [...page.items, ...items]; pages++;
      const next = page.beforeCursor ?? null;
      const done = RecentViews.mine(items) || !next || next === before || pages >= glimpsePages;
      const joined = entry.items && RecentViews.refresh(entry.items, items, Transcript.key);
      if (joined) { if (joined.length === items.length) entry.before = next; entry.items = joined; }
      else if (done || !entry.at) { entry.items = items; entry.before = next; }
      if (done || joined && RecentViews.mine(joined)) { entry.at = Date.now(); break; }
      before = next;
      if (wanted()) paintPreview();
    } while (wanted());
  } catch (error) { entry.error = error.message || 'Loading failed'; entry.at = Date.now(); }
  entry.loading = false;
  if (wanted()) paintPreview();
}
function queueGlimpse() {
  clearTimeout(glimpseTimer);
  const id = matches[selected]?.threadId;
  if (!picker.open || !showsGlimpse() || !id || pickerLoading) return;
  const entry = glimpseItems(id);
  if (entry.live || entry.loading || Date.now() - (entry.at ?? 0) < glimpseFresh) return;
  glimpseTimer = setTimeout(() => {
    if (picker.open && showsGlimpse() && matches[selected]?.threadId === id && !glimpses.get(id)?.loading) loadGlimpse(id);
  }, 150);
}
let glimpseShown = null, glimpseAtTail = true;
async function olderGlimpse() {
  const shown = glimpseShown;
  if (!shown || shown.growing || !picker.open || !showsGlimpse()) return;
  shown.growing = true;
  const {id} = shown, entry = glimpses.get(id);
  try {
    if (!shown.more) {
      if (glimpseItems(id).live || !entry?.before || entry.loading) return;
      const page = await client.content(id, {latest:true, before:entry.before}), known = new Set(entry.items.map(Transcript.key));
      const older = page.items.filter(item => !known.has(Transcript.key(item)));
      entry.items = [...older, ...entry.items];
      entry.before = page.beforeCursor && page.beforeCursor !== entry.before ? page.beforeCursor : null;
    }
    if (glimpseShown?.id !== id) return;
    glimpseShown.limit += 30;
    await paintGlimpse(id);
  } catch (error) { if (entry) entry.before = null; fail(error); }
  finally { shown.growing = false; }
}
async function paintGlimpse(id) {
  const host = $('preview-text'), pin = $('preview-mine'), view = $('picker-preview'), moved = glimpseShown?.id !== id;
  const limit = moved ? 30 : glimpseShown.limit, state = glimpseItems(id), seen = RecentViews.glimpse(state.items.filter(visibleMessage), limit);
  const accepted = [...outgoing.items.values()].findLast(entry => entry.threadId === id && entry.state === 'accepted');
  const pending = accepted && (!seen.mine || Date.parse(accepted.createdAt) > Date.parse(seen.mine.createdAt)) ? {id:accepted.receiptId, source:'user', text:accepted.text, createdAt:accepted.createdAt} : null;
  const last = pending ?? (seen.mine && {...seen.mine, attachments:undefined, references:undefined}), chat = pending ? [...seen.chat, pending] : seen.chat;
  const note = chat.length ? '' : state.error ? 'Couldn’t load messages: ' + state.error : state.loading || !state.live && !state.at ? 'Loading…' : 'No messages yet.';
  const key = JSON.stringify([last, chat, note]);
  if (!moved && glimpseShown.key === key) { glimpseShown.more = seen.more; return; }
  if (moved) { glimpseShown = {id, limit}; glimpseAtTail = true; host.replaceChildren(); pin.replaceChildren(); pin.hidden = true; }
  const shown = glimpseShown;
  Object.assign(shown, {key, more:seen.more});
  const card = async item => messageCard(item, await window.richText.render(item, id, () => null));
  const prior = new Map([...host.querySelectorAll('article')].map(node => [node.entryValue, node]));
  const [mine, ...nodes] = await Promise.all([last && card(last), ...chat.map(async item => {
    const value = JSON.stringify(item), node = prior.get(value) ?? await card(item);
    node.entryValue = value;
    return node;
  })]);
  if (glimpseShown !== shown || shown.key !== key) return;
  const height = view.scrollHeight, top = view.scrollTop, first = host.querySelector('article')?.entryValue;
  const grew = first !== undefined && nodes[0]?.entryValue !== first && nodes.some(node => node.entryValue === first);
  pin.replaceChildren(...(mine ? [mine] : []));
  if (note) { host.textContent = note; return; }
  const body = document.createElement('div');
  body.className = 'preview-entries';
  body.append(...nodes);
  groupGlimpse(nodes);
  for (const node of body.querySelectorAll('a,button,summary,[tabindex]')) node.tabIndex = -1;
  host.replaceChildren(body);
  fitGlimpse();
  if (!glimpseAtTail) view.scrollTop = grew ? top + view.scrollHeight - height : top;
  glimpseSize.disconnect(); glimpseSize.observe(body); glimpseSize.observe(view);
}
function groupGlimpse(nodes) {
  let answered = false;
  for (const node of [...nodes].reverse()) {
    if (node.dataset.role === 'user') answered = false;
    const answer = !answered && node.dataset.source === 'assistant';
    node.classList.toggle('turn-answer', answer);
    answered ||= answer;
    node.querySelector(':scope > .tool-run')?.remove();
  }
  const runs = [];
  nodes.forEach((node, index) => {
    if (node.dataset.source !== 'tool') return;
    if (nodes[index - 1]?.dataset.source === 'tool') runs.at(-1).push(node); else runs.push([node]);
  });
  for (const run of runs) {
    const grouped = run.length > 1, header = document.createElement('div');
    const open = value => {
      header.setAttribute('aria-expanded', String(value));
      run.forEach((node, index) => { node.hidden = !value && index > 0; node.querySelector(':scope > .conversation-fold').hidden = !value; node.classList.toggle('tool-run-member', grouped); });
    };
    if (grouped) {
      header.className = 'tool-run'; header.setAttribute('role', 'button');
      header.textContent = window.ConversationBuffer.runLabel(run);
      header.onclick = () => open(header.getAttribute('aria-expanded') !== 'true');
      run[0].prepend(header);
    }
    open(!grouped);
  }
}
function fitGlimpse() {
  const view = $('picker-preview'), pin = $('preview-mine'), top = view.scrollTop;
  if (!glimpseShown || !$('preview-text').querySelector('article')) return;
  pin.hidden = true;
  pin.hidden = !pin.firstChild || view.scrollHeight <= view.clientHeight;
  view.scrollTop = glimpseAtTail ? view.scrollHeight : top;
}
function scrollPreview(direction, pages = 0) {
  const view = $('picker-preview');
  if (Number.isFinite(direction)) view.scrollTop += direction * (pages ? pages * (view.clientHeight - (glimpseShown ? $('preview-head').offsetHeight : 0)) : 3 * parseFloat(getComputedStyle(view).fontSize));
  else view.scrollTop = direction < 0 ? 0 : view.scrollHeight;
  if (glimpseShown && direction < 0 && view.scrollTop < 200) olderGlimpse();
}
const glimpseSize = new ResizeObserver(fitGlimpse);
$('picker-preview').addEventListener('scroll', () => {
  const view = $('picker-preview'), up = view.scrollTop < (glimpseShown?.top ?? 0);
  if (!glimpseShown) return;
  glimpseShown.top = view.scrollTop;
  glimpseAtTail = view.scrollHeight - view.clientHeight - view.scrollTop <= 2;
  if (up && view.scrollTop < 200) olderGlimpse();
});
$('preview-text').addEventListener('click', event => {
  if (glimpseShown && event.target.closest('a,button')) { event.preventDefault(); event.stopPropagation(); }
}, true);
$('picker-focus').onclick = () => effectiveScope().scope === 'pickerPreview' || previewFocused ? browsePicker() : $('picker-preview').focus();
function paintPreview() {
  const item = matches[selected], host = $('preview-text');
  if (item && showsGlimpse()) { paintGlimpse(item.threadId).catch(fail); return; }
  glimpseShown = null; $('preview-mine').hidden = true;
  if (!item) { host.textContent = collection === 'pins' && !search.value.trim() ? (primaryMappingLabel('pin') || 'Mark current thread') + ' marks the open thread.' : ''; return; }
  const context = CentralSearch.contexts(catalog ?? {threads:[],captains:[]}).find(entry => entry.id === item.threadId) ?? (['views','pins'].includes(collection) ? knownContext(item.threadId) : undefined);
  host.textContent = pickerPreview(item, context);
}

function pickerTitle(node, title) {
  const phrase = search.value.toLowerCase().replace(/\s/g,'');
  if (!phrase) { node.textContent = title; return; }
  const exact = title.toLowerCase().indexOf(phrase);
  if (exact >= 0) {
    const mark = document.createElement('mark');
    mark.textContent = title.slice(exact,exact + phrase.length);
    node.append(title.slice(0,exact),mark,title.slice(exact + mark.textContent.length));
    return;
  }
  const query = [...phrase], parts = document.createDocumentFragment();
  let index = 0, plain = '';
  for (const char of title) {
    if (char.toLowerCase() !== query[index]) { plain += char; continue; }
    const mark = document.createElement('mark');
    mark.textContent = char;
    parts.append(plain,mark);
    plain = '';
    index++;
  }
  if (index === query.length) node.append(parts,plain);
  else node.textContent = title;
}
function viewRow({id, step, view}) {
  const item = view.item && (knownContext(view.item.id) ?? view.item), key = primaryMappingLabel(step < 0 ? 'back' : 'forward'), count = Math.abs(step);
  return {...item, id, threadId:item?.id, step, slot:step ? (step > 0 ? '+' : '−') + count : '●',
    title:view.reference ? (view.reference.label || 'File') + ' · in ' + titleOf(item ?? {}) : item ? titleOf(item) : 'No thread open',
    where:step ? count + (step < 0 ? ' back' : ' forward') : 'you are here',
    detail:step ? count + (step < 0 ? ' back' : ' forward') + ' from here' + (key ? ' · ' + key + (count > 1 ? ' × ' + count : '') : '') + '.' : 'You are here.'};
}
function pickerItems(data, contexts) {
  const activity = new Map(data.activity.map(entry => [entry.threadId, entry]));
  const activeAt = item => {
    const at = Date.parse(item.lastActivityAt || item.updatedAt || ''), minutes = item.activityMinutes ?? activity.get(item.id)?.minutes;
    return Number.isFinite(at) ? at : minutes == null ? undefined : Date.now() - minutes * 60000;
  };
  if (collection === 'views') return RecentViews.views(history, historyIndex).map(viewRow);
  if (collection === 'notifications') return notifications.rows();
  if (collection === 'pins') return pins.map((id, index) => {
    const item = knownContext(id);
    return {...item, id, threadId:id, slot:String(index + 1), title:item ? titleOf(item) : pickerLoading ? 'Loading…' : 'Thread not found',
      detail:item ? loadedMessage(id) || activity.get(id)?.detail || '' : id};
  });
  if (['threads', 'captains'].includes(collection)) return RecentViews.recent(contexts.filter(item => collection === 'threads' || item.isCaptain), sent, activeAt).map(item => {
    const at = item.sentAt ?? item.activeAt, label = at && RecentViews.age(at);
    return {...item, threadId:item.id, title:titleOf(item), age:item.sentAt || !label ? label : 'active ' + label,
      where:label ? (item.sentAt ? 'your last message ' : 'last activity ') + (label === 'now' ? 'just now' : label + ' ago') : '',
      detail:loadedMessage(item.id) || activity.get(item.id)?.detail || ''};
  });
  return data.activity.filter(item => item.kind === collection).slice().sort((a, b) => a.minutes - b.minutes);
}

function fuzzy(query, text) {
  let offset = 0;
  for (const character of query.toLowerCase().replace(/\s/g, '')) {
    offset = text.toLowerCase().indexOf(character, offset);
    if (offset < 0) return false;
    offset++;
  }
  return true;
}

function renderPicker(preserve = true, reveal = !preserve) {
  const scroll=$('picker-list').scrollTop,previewScroll=$('picker-preview').scrollTop;
  const identity = preserve ? matches[selected]?.id : null;
  const data = catalog ?? {threads:[],captains:[],activity:[],projects:[]};
  const contexts = CentralSearch.contexts(data);
  const ownViews = ['threads','captains','views','pins','notifications'].includes(collection);
  const contextOf = item => contexts.find(t => t.id === item?.threadId) ?? (ownViews ? knownContext(item?.threadId) : undefined);
  const items = pickerItems(data, contexts);
  matches = CentralSearch.search(items, search.value, item => item.title || '', item => {
    const context = contextOf(item);
    return [item.title, item.detail, context?.code, data.projects.find(p => p.id === context?.projectId)?.name].filter(Boolean).join(' ');
  });
  if(collection==='centralSearch')matches=CentralSearch.rows(data,search.value,visits,item=>typeof readState!=='undefined'?readState.value(item):item.hasUnreads);
  if(collection==='commands')matches=CentralSearch.search(commandDescriptors(commandContext).filter(item=>item.available),search.value,item=>item.label,item=>item.label+' '+item.id+' '+item.scope).map(item=>({
    ...item,title:item.label,detail:item.scope+' · '+(mappingLabel(item.id)||'Unmapped · available here')
  }));
  if(identity){const index=matches.findIndex(item=>item.id===identity);if(index>=0)selected=index;}
  selected = Math.max(0, Math.min(selected, matches.length - 1));
  $('picker-title').textContent = labels[collection];
  search.placeholder=collection==='commands'?'Label or ID':collection==='centralSearch'?'Title, code or project':'Filter';
  for (const button of $('picker-tabs').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.picker === collection));
  }
  $('picker-count').textContent = (matches.length ? selected+1 : 0) + ' / ' + matches.length + (pickerLoading ? ' · loading' : pickerError ? ' · stale' : '');
  $('picker-count').title = pickerError ? pickerError + ' · reopen collection to retry' : 'Position / matches';
  $('picker-list').replaceChildren(...matches.map((item, index) => {
    const row = document.createElement('div');
    row.id = 'picker-option-' + index;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(index === selected));
    const title = document.createElement('strong');
    title.className='thread-name';
    pickerTitle(title,item.title);
    const meta = document.createElement('span');
    meta.className='thread-meta';
    const context = contextOf(item);
    const projectName = data.projects.find(p => p.id === context?.projectId)?.name;
    meta.textContent = [context?.code, projectName, context ? WorkTree.status(context) : '', context?.parentId ? 'crew of ' + contexts.find(t => t.id === context.parentId)?.title : '',
      collection === 'results' ? viewed.has(item.id) ? 'viewed' : 'new' : '', item.minutes != null ? Math.round(item.minutes) + 'm ago' + (demoMode ? ' · sample activity' : '') : ''].filter(Boolean).join(' · ');
    if(ownViews)meta.textContent=[item.where,context?context.isCaptain?'Captain':'Thread':null,context?.code,projectName,context?WorkTree.status(context):null,context?.parentId?'crew of '+(contexts.find(t=>t.id===context.parentId)?.title||'Captain not loaded'):null].filter(Boolean).join(' · ');
    if(collection==='centralSearch')meta.textContent=[item.isCaptain?'Captain':'Thread',context?.code,projectName||'No project',context?.queuedAt?'queued':context?.status||'idle',context?.parentId?'crew of '+(contexts.find(t=>t.id===context.parentId)?.title||context.captain?.name||context.parentId):null,item.reason==='Unread'?null:item.reason].filter(Boolean).join(' · ');
    if(collection==='commands')meta.textContent=item.detail;
    if (index === selected) $('preview-meta').textContent = collection === 'commands' ? '' : meta.textContent;
    const details=document.createElement('span');details.className='row-details';details.textContent=meta.textContent;meta.replaceChildren(details);row.title=[item.title,details.textContent].join(' · ');
    if(ownViews&&item.age){const age=document.createElement('span');age.className='picker-age';age.setAttribute('aria-hidden','true');age.textContent=item.age;meta.append(age);}
    if(item.slot){const slot=document.createElement('span');slot.className='picker-slot';slot.setAttribute('aria-hidden','true');slot.textContent=item.slot;row.append(slot);}
    if(collection==='notifications'){row.dataset.notification=item.kind;row.toggleAttribute('data-fresh',item.fresh);}
    if(item.step===0)row.setAttribute('aria-current','true');
    if(context&&collection!=='commands')row.append(kindIcon(context));
    row.append(title, meta);
    if(context){workIndicator(row,context,!workTree.state.stale&&Date.now()-workTree.state.updated<120000||context.id===liveStream.id&&liveStream.state==='streaming','picker:'+item.id);if(typeof readState!=='undefined')readState.decorate(row,context);}
    if (collection === 'results') {
      const outcome = document.createElement('p');
      outcome.className = 'result-summary';
      outcome.textContent = item.detail;
      row.append(outcome);
    }
    row.onclick = () => { selected = index; renderPicker(true,true); browsePicker(); };
    row.ondblclick = commitPicker;
    return row;
  }));
  const item = matches[selected];
  $('picker-open').disabled = !item;
  $('mark-actions').hidden = collection !== 'pins' || !item;
  for (const button of $('mark-actions').children) button.disabled = button.dataset.mark !== 'cut' && Boolean(search.value.trim());
  if (!item) $('preview-meta').textContent = pickerError;
  $('preview-title').textContent = item?.title ?? (pickerLoading ? 'Loading available contexts…' : pickerError ? 'Catalog unavailable' : collection === 'pins' && !search.value.trim() ? 'No marks yet' : collection === 'notifications' && !search.value.trim() ? 'No notifications yet' : 'Try a different search');
  paintPreview();
  queueGlimpse();
  if (item) {
    search.setAttribute('aria-activedescendant', 'picker-option-' + selected);
    if(reveal)$('picker-option-' + selected).scrollIntoView({ block:'nearest',inline:'nearest' });
  } else search.removeAttribute('aria-activedescendant');
  if(item)$('picker-list').setAttribute('aria-activedescendant','picker-option-'+selected);else $('picker-list').removeAttribute('aria-activedescendant');
  if(!reveal)$('picker-list').scrollTop=scroll;
  if (!glimpseShown) $('picker-preview').scrollTop = $('picker-preview').dataset.item === item?.id ? previewScroll : 0;
  $('picker-preview').dataset.item = item?.id ?? '';
  pickerHints();keyboardMode();
}

async function showPicker(next) {
  if(next==='captains'&&!capability('hierarchy').supported){say(capability('hierarchy').reason);return;}
  clearKeySequence();
  if (document.querySelector('dialog[open]:not(#picker)')) return;
  closePickerHelp();
  const request = ++pickerRequest;
  const wasOpen=picker.open, browsing=wasOpen&&document.activeElement===$('picker-list');
  if(!wasOpen)commandContext=effectiveScope();
  if(wasOpen)pickerCollections.set(collection,{query:search.value,id:matches[selected]?.id,index:selected,scroll:$('picker-list').scrollTop});
  else {pickerCollections.clear();markUndos=[];}
  try {
    $('picker-source').textContent=demoMode?'Mock · simulated activity / session visits · no live API':'Live API · all accessible projects · historical results unavailable';
    if(!demoMode) {
      $('picker').querySelector('[data-picker="results"]').disabled=true;
      if(next==='results')next='threads';
    }
    if (document.querySelector('dialog[open]:not(#picker)')) return;
    if (!picker.open) {
      origin = document.activeElement;
      originRow = origin.closest('#threads button')?.dataset.id;
      picker.showModal();
    }
    if (wasOpen && next !== collection) Sounds.play('menuOpen');
    collection = next;
    const saved=pickerCollections.get(next);
    pickerQuerySnapshot=null;
    selected = saved?.index ?? (next==='views'&&history.length ? history.length-1-historyIndex : 0);
    search.value = saved?.query ?? '';
    pickerLoading = !['commands','views'].includes(next) && (!catalog || !demoMode); pickerError = '';
    renderPicker(false);
    if(saved?.id){const index=matches.findIndex(item=>item.id===saved.id);if(index>=0){selected=index;renderPicker();}}
    if(browsing||['threads','captains','pins','notifications'].includes(next))browsePicker();else search.focus();
    if (saved) $('picker-list').scrollTop=saved.scroll;
    if (pickerLoading) {
      const readRevision = typeof readState!=='undefined'?readState.model.version:0;
      const data = collection==='centralSearch'&&!demoMode ? await workTree.refresh(true) : await client.activity();
      if (request !== pickerRequest || !picker.open) return;
      const id = matches[selected]?.id, scroll = $('picker-list').scrollTop;
      if(typeof readState!=='undefined')readState.overlay(data,readRevision);
      catalog = data; pickerLoading = false;
      renderPicker();
      if (id) { const index = matches.findIndex(item => item.id === id); if (index >= 0) { selected = index; renderPicker(); } }
      $('picker-list').scrollTop = scroll;
    }
  } catch (error) {
    if (request !== pickerRequest || !picker.open) return;
    pickerLoading = false; pickerError = error.message || 'Loading failed'; renderPicker();
  }
}

async function commitPicker() {
  if (!picker.open) return;
  const item = matches[selected];
  if (!item) return;
  if(collection==='commands') {
    const target=origin;
    picker.close();
    target?.isConnected && target.focus({preventScroll:true});
    runKeyAction(item.id);
    return;
  }
  if(collection==='views') {
    const current=item.step===0&&!newThread.active;
    if(!current)origin=null;
    picker.close();
    if(!current)jumpHistory(item.step).catch(fail);
    return;
  }
  try {
    const context = CentralSearch.contexts(catalog ?? {threads:[],captains:[]}).find(t => t.id === item.threadId) ?? knownContext(item.threadId);
    if(!context){$('preview-text').textContent=pickerLoading?'Still loading this thread.':'This thread is no longer available.';return;}
    origin = null;
    picker.close();
    if (collection === 'pins') openMark(context).catch(fail);
    else {
      await null;
      openThread(context, {
        projectId: context.projectId, target: collection === 'results' ? item.id : null, focus: 'conversation'
      }).catch(fail);
    }
    if (collection === 'results') {
      viewed.add(item.id);
    }
    renderPins().catch(fail);
  } catch (error) {
    fail(error);
  }
}

let findOrigin=null;
$('find').addEventListener('pointerdown',()=>{findOrigin=document.activeElement;});
$('find').onclick = () => {
  if(findOrigin?.isConnected)findOrigin.focus({preventScroll:true});
  findOrigin=null;
  showPicker('centralSearch');
};
$('close-picker').onclick = () => { if (previewFocused) browsePicker(); else if (!cancelPickerQuery()) picker.close(); };
picker.onclose = () => {
  if (picker.open) return;
  closePickerHelp();
  ++pickerRequest; pickerLoading = false;
  if (document.activeElement === document.body || picker.contains(document.activeElement)) {
    const target=origin?.isConnected?origin:origin&&originRow?[...$('threads').querySelectorAll('button')].find(row=>row.dataset.id===originRow)??$('navigator'):null;
    target?.focus({preventScroll:true});
  }
  origin=null;originRow=null;
  keyboardMode();
};
new MutationObserver(() => {
  if (picker.open && document.querySelector('dialog[open]:not(#picker)')) { origin = null; picker.close(); }
}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
$('picker-open').onclick = commitPicker;
$('picker-browse').onclick=() => pickerBrowsing ? editPickerQuery() : browsePicker();
picker.addEventListener('focusin',pickerHints);
for (const button of document.querySelectorAll('[data-picker]')) {
  button.onclick = () => showPicker(button.dataset.picker);
}
search.oninput = () => { selected = 0; renderPicker(false); };
desk.status().then(async status => {
  await scriptsReady;
  const scope=status.provider?.scope;
  if(scope) {
    if(!status.demo||status.provider.id!=='capy')pinsKey='provider-pins-'+scope;
    pins=RecentViews.marks(readStored(pinsKey));
    sentKey='sent-messages-'+scope;sent.merge(readStored(sentKey));if(sent.times.size)saveSent();
  }
  const hierarchy=status.provider?.capabilities.hierarchy;
  if(hierarchy&&!hierarchy.supported){const tab=$('picker').querySelector('[data-picker="captains"]');tab.disabled=true;tab.title=hierarchy.reason;}
  $('activity-links').hidden = !status.provider?.capabilities.activityHistory?.supported;
  demoMode = status.demo;
  await renderPins();
}).catch(fail);
document.addEventListener('focusin', markButton);
