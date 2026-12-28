const notifications = {
  log:new NotificationState.Log(), key:'', toasts:[], limit:4, excerptWait:1500, liveAt:0, soundedAt:0, waiting:[], systemKey:'jetstream.system-notifications',
  settings:{'notification-banners':'jetstream.notification-banners', 'notification-crew':'jetstream.notification-crew'},
  names:{'notification-banners':'banners', 'notification-crew':'crewBanners'},
  enabled(id) { return readStored(this.settings[id]) !== 'false'; },
  allowed(threadId) { return this.enabled('notification-banners') && (this.enabled('notification-crew') || !threadId || !knownContext(threadId)?.parentId); },
  applySettings() {
    for (const id of Object.keys(this.settings)) $(id).checked = this.enabled(id);
    $('notification-crew').disabled = !this.enabled('notification-banners');
    $('notification-system').disabled = !this.enabled('notification-banners');
    for (const toast of this.toasts) if (!this.allowed(toast.threadId)) this.dismiss(toast);
  },
  ready() {
    if (this.key || !providerInfo?.scope) return Boolean(this.key);
    this.key = 'notifications-' + providerInfo.scope;
    this.log.merge(readStored(this.key));
    return true;
  },
  save() { this.log.merge(readStored(this.key)); store(this.key, this.log.serialize()); },
  watching(id) { return thread?.id === id && !document.hidden && document.hasFocus() && !newThread.active && !referenceTarget; },
  working() { return JSON.stringify([...this.log.active].sort()); },
  observe(data) {
    if (!this.ready()) return;
    const live = Date.now() - this.liveAt <= 210000;
    this.markFocus();
    const active = this.working(), events = this.log.observe(data);
    for (const event of events) if (this.watching(event.threadId)) event.seen = true;
    if (!events.length && active === this.working()) return;
    this.save();
    if (!events.length) return;
    this.repaint();
    const shown = events.filter(event => !event.seen && this.allowed(event.threadId));
    if (!shown.length) return;
    const audible = live ? shown.filter(event => this.claim(event)) : [];
    if (!document.hidden) { this.announce(shown, audible).catch(fail); return; }
    this.alert(audible);
    this.waiting = [...this.waiting, ...shown].slice(-200);
  },
  saved(suffix) { try { return JSON.parse(readStored(this.key + suffix)) ?? {}; } catch { return {}; } },
  claim(event) {
    const now = Date.now(), name = event.threadId + ' ' + event.kind, prior = this.saved('-claims')[name];
    if (prior && prior.id !== this.log.source && prior.at > this.liveAt) return false;
    const recent = Object.entries(this.saved('-claims')).filter(([, claim]) => now - claim.at < 600000);
    store(this.key + '-claims', JSON.stringify({...Object.fromEntries(recent), [name]:{id:this.log.source, at:now}}));
    return true;
  },
  markFocus() {
    if (!this.ready()) return;
    if (document.hasFocus()) store(this.key + '-focus', JSON.stringify({id:this.log.source, at:Date.now()}));
    else if (this.saved('-focus').id === this.log.source) store(this.key + '-focus', '{}');
  },
  focused() { return document.hasFocus() || Date.now() - this.saved('-focus').at < 130000; },
  returned() {
    const events = this.waiting.splice(0).filter(event => !event.seen && this.allowed(event.threadId));
    if (events.length) this.announce(events, []).catch(fail);
  },
  visit(id) {
    for (const toast of this.toasts.filter(toast => toast.threadId === id)) this.dismiss(toast);
    if (!this.ready() || !this.log.see(id)) return;
    this.save(); this.repaint();
  },
  repaint() { if (picker.open && collection === 'notifications') renderPicker(); },
  where(item) {
    const parent = item?.parentId && knownContext(item.parentId);
    return [workTree.state.data.projects.find(entry => entry.id === item?.projectId)?.name, item?.code, item?.isCaptain ? 'Captain' : item?.parentId ? 'crew of ' + (parent ? titleOf(parent) : 'Captain not loaded') : ''].filter(Boolean).join(' · ');
  },
  rows() {
    this.ready();
    return this.log.items.map(event => {
      const age = RecentViews.age(event.at), [slot, label] = NotificationState.kinds[event.kind], item = knownContext(event.threadId);
      return {...item, id:event.id, threadId:event.threadId, kind:event.kind, fresh:!event.seen, slot, title:item ? titleOf(item) : event.title, age,
        where:(event.seen ? '' : 'new · ') + label.toLowerCase() + ' ' + (age === 'now' ? 'just now' : age + ' ago'), detail:(event.seen ? '' : 'new ') + label};
    });
  },
  async words(event) {
    const ask = event.kind === 'needs' && knownContext(event.threadId)?.ask?.text;
    if (ask) return ask;
    const page = await client.content(event.threadId, {latest:true});
    return page.items.findLast(item => item.source === 'assistant' && typeof item.text === 'string' && item.text.trim())?.text;
  },
  async announce(events, audible) {
    const over = events.length > this.limit, latest = over ? events.slice(1 - this.limit) : events;
    const texts = await Promise.all(latest.map(event => Promise.race([this.words(event).catch(() => ''), new Promise(resolve => setTimeout(resolve, this.excerptWait))])));
    this.alert(audible);
    if (over) this.summarize(events.length - latest.length);
    latest.forEach((event, index) => { if (!event.seen && this.allowed(event.threadId)) this.banner(event, texts[index]); });
  },
  alert(events) {
    const fresh = events.filter(event => !event.seen && this.allowed(event.threadId));
    if (!fresh.length) return;
    this.sound();
    if (readStored(this.systemKey) !== 'true' || this.focused()) return;
    const items = fresh.length > this.limit ? [{threadId:'', title:fresh.length + ' chats have updates', body:'Open the notification list'}] : fresh.map(event => ({threadId:event.threadId, title:event.title, body:NotificationState.kinds[event.kind][1]}));
    for (const item of items) desk.notify(item).then(state => this.showSystem(state), error => this.showSystem('failed', error.message));
  },
  showSystem(state, detail = '') {
    const on = readStored(this.systemKey) === 'true';
    $('notification-system').checked = on;
    $('notification-test').hidden = !on || Boolean(desk.web);
    $('notification-system-status').textContent = {
      default:'Permission was not given. Turn this on to ask again.',
      denied:'Blocked by the browser. Allow notifications for this site in the browser settings.',
      sent:on ? 'Turned on in Jetstream. Allow it if macOS asks, then send a test. If no test appears, allow Jetstream in System Settings → Notifications.' : '',
      insecure:'Not available here. The browser needs HTTPS or localhost.',
      push:'Not available on iPad or iPhone yet.',
      unsupported:'Not available on this device.',
      failed:'Could not show a notification. ' + detail
    }[state] ?? (on ? 'On for this device.' : '');
  },
  async setSystem(on) {
    store(this.systemKey, 'false');
    if (!on) { this.showSystem('granted'); return; }
    $('notification-system-status').textContent = 'Waiting for permission…';
    const state = await desk.notifyPermission(true);
    if (['granted', 'sent'].includes(state)) store(this.systemKey, 'true');
    this.showSystem(state);
  },
  checkSystem() { if (readStored(this.systemKey) === 'true') desk.notifyPermission(false).then(state => this.showSystem(state)).catch(fail); },
  sound() {
    if (Date.now() - this.soundedAt < 2000) return;
    this.soundedAt = Date.now();
    Sounds.play('notification');
  },
  banner(event, text) {
    const [icon, label] = NotificationState.kinds[event.kind];
    this.show({threadId:event.threadId, kind:event.kind, icon, label, title:event.title, meta:this.where(knownContext(event.threadId)), age:RecentViews.age(event.at),
      body:NotificationState.excerpt(text), hint:[primaryMappingLabel('notificationOpen'), 'open'], open:() => this.open(event.threadId)});
  },
  summarize(count) {
    this.show({kind:'more', icon:'+', label:count + ' more', title:'Older updates are in the notification list', meta:'', age:'', body:'', hint:[primaryMappingLabel('notifications'), 'list'], open:() => showPicker('notifications')});
  },
  show({threadId, kind, icon, label, title, meta, age, body, hint, open}) {
    const node = (tag, name, text) => { const element = document.createElement(tag); element.className = name; element.textContent = text; return element; };
    const slot = node('div', 'notification', ''), button = node('button', 'notification-banner', ''), head = node('span', 'notification-head', '');
    slot.dataset.kind = kind;
    button.type = 'button'; button.tabIndex = -1;
    head.append(node('span', 'notification-kind', icon + ' ' + label), node('strong', 'notification-title', title), node('span', 'notification-meta', [meta, age].filter(Boolean).join(' · ')));
    if (hint[0]) head.append(node('span', 'notification-hint', hint.join(' ')));
    button.append(head);
    if (body) button.append(node('span', 'notification-body', body));
    const toast = {threadId, slot, open, timer:null};
    button.onmousedown = event => event.preventDefault();
    button.onclick = () => { this.dismiss(toast); open(); };
    slot.append(button);
    if (!this.host.matches(':popover-open')) this.host.showPopover();
    this.host.prepend(slot);
    this.toasts.unshift(toast);
    for (const old of this.toasts.slice(this.limit)) this.dismiss(old);
    toast.delay = kind === 'needs' || kind === 'failed' ? 12000 : 8000;
    if (this.host.matches(':hover')) return;
    this.start(toast);
  },
  start(toast) { clearTimeout(toast.timer); toast.timer = setTimeout(() => this.dismiss(toast), toast.delay); },
  async dismiss(toast) {
    clearTimeout(toast.timer);
    if (!this.toasts.includes(toast)) return;
    this.toasts = this.toasts.filter(item => item !== toast);
    toast.slot.classList.add('leaving');
    await Promise.allSettled(toast.slot.getAnimations({subtree:true}).map(animation => animation.finished));
    toast.slot.remove();
    if (!this.host.childElementCount) this.host.hidePopover();
  },
  clear() { for (const toast of this.toasts) this.dismiss(toast); },
  async open(id) {
    if (!knownContext(id)) await workTree.refresh(true);
    const item = knownContext(id);
    if (!item) { this.visit(id); say('That thread is no longer available.'); return; }
    await openThread(item, {projectId:item.projectId, focus:'conversation'});
  },
  openNext() {
    this.ready();
    const event = this.log.items.find(item => !item.seen);
    if (!event) { WorkspaceShell.toast('No new notifications'); return; }
    return this.open(event.threadId);
  }
};
notifications.host = $('notifications');
notifications.host.onpointerenter = () => { for (const toast of notifications.toasts) clearTimeout(toast.timer); };
notifications.host.onpointerleave = () => { for (const toast of notifications.toasts) notifications.start(toast); };
$('open-notifications').onclick = () => showPicker('notifications');
for (const [id, key] of Object.entries(notifications.settings)) $(id).onchange = event => { store(key, String(event.target.checked)); notifications.applySettings(); savePreference('notifications', notifications.names[id], event.target.checked); };
notifications.preferences = {
  stored:() => Object.fromEntries(Object.entries(notifications.settings).filter(([, key]) => readStored(key) !== null).map(([id, key]) => [notifications.names[id], readStored(key) !== 'false'])),
  apply(values) {
    for (const [id, key] of Object.entries(notifications.settings)) {
      const value = values[notifications.names[id]];
      if (value === undefined) { try { localStorage.removeItem(key); } catch {} } else store(key, String(value));
    }
    notifications.applySettings();
  },
  status(text) { $('notification-status').textContent = text; }
};
notifications.applySettings();
notifications.checkSystem();
$('notification-system').onchange = event => notifications.setSystem(event.target.checked).catch(error => notifications.showSystem('failed', error.message));
$('notification-test').onclick = () => desk.notifyPermission(true).then(state => notifications.showSystem(state), error => notifications.showSystem('failed', error.message));
desk.onNotification(id => { $('app-settings').close(); if (id) notifications.open(id).catch(fail); else showPicker('notifications'); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) notifications.returned(); });
window.addEventListener('blur', () => notifications.markFocus());
window.addEventListener('pagehide', () => { if (notifications.key && notifications.saved('-focus').id === notifications.log.source) store(notifications.key + '-focus', '{}'); });
window.addEventListener('focus', () => {
  notifications.markFocus(); notifications.checkSystem();
  if (thread && notifications.watching(thread.id)) notifications.visit(thread.id);
});
window.addEventListener('storage', event => {
  if (!notifications.key || event.key !== notifications.key) return;
  notifications.log.merge(event.newValue);
  const fresh = new Set(notifications.log.items.filter(item => !item.seen).map(item => item.threadId));
  for (const toast of notifications.toasts) if (toast.threadId && !fresh.has(toast.threadId)) notifications.dismiss(toast);
  notifications.repaint();
});
