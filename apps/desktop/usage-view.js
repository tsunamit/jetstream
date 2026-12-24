const usageView = {
  request:0, timer:null, host:null, usage:null, models:[], limits:{}, loaded:false, error:'',
  async open() {
    clearKeySequence();
    if (document.querySelector('dialog[open]')) return;
    this.dialog.showModal();
    this.board.scrollTop = 0; this.board.focus({preventScroll:true});
    this.timer = setInterval(() => { if (!document.hidden) this.refreshHost(); }, 5000);
    await this.refresh();
  },
  async refresh() {
    const request = ++this.request, current = () => request === this.request && this.dialog.open;
    this.status.textContent = 'Loading…'; this.render();
    const [usage, catalog] = await Promise.allSettled([client.usage(), client.models(), this.refreshHost()]);
    if (!current()) return;
    this.usage = usage.status === 'fulfilled' ? usage.value : null;
    this.models = catalog.status === 'fulfilled' ? catalog.value.items : [];
    this.error = catalog.status === 'fulfilled' ? '' : catalog.reason.message;
    this.loaded = true; this.render();
    const services = [...new Set(this.models.map(ConversationSettings.service).filter(Boolean))];
    await Promise.all(services.map(async service => {
      const value = await desk.providerLimits(service).catch(() => ({windows:[], error:'unavailable'}));
      if (current()) { this.limits[service] = value; this.render(); }
    }));
    if (current()) this.status.textContent = 'Updated ' + new Date().toLocaleTimeString(undefined, {hour:'numeric', minute:'2-digit'});
  },
  async refreshHost() {
    const value = await desk.hostStats().catch(() => null);
    this.host = value;
    if (this.dialog.open) this.render();
  },
  render() {
    const node = (tag, className, ...children) => { const element = document.createElement(tag); element.className = className; element.append(...children); return element; };
    const row = item => {
      const fill = document.createElement('i'), bar = node('i', 'usage-gauge', fill), line = node('div', 'usage-line', node('span', 'usage-label', item.label), bar, node('span', 'usage-amount', item.value + (item.low ? '!' : '')), node('span', 'usage-note', item.note));
      bar.setAttribute('aria-hidden', 'true');
      if (item.percent === null) bar.dataset.unknown = 'true'; else fill.style.width = item.percent + '%';
      line.dataset.low = String(item.low); line.dataset.share = String(Boolean(item.share));
      return line;
    };
    const group = ({name, rows, note}) => node('div', 'usage-group', node('h4', '', name), ...rows.map(row), ...(note ? [node('p', 'usage-note', note)] : []));
    const section = (title, ...children) => node('section', '', node('h3', '', title), ...children);
    const say = text => node('p', 'usage-note', text);
    const seats = UsageState.subscriptions(this.models, this.limits), top = UsageState.models(this.usage?.spend), waiting = !this.loaded;
    const scroll = this.board.scrollTop;
    this.board.replaceChildren(node('div', 'usage-columns',
      section('Subscriptions', ...(seats.length ? seats.map(group) : [say(waiting ? 'Loading…' : this.error ? 'Unknown. ' + this.error : 'No subscriptions connected in Capy.')])),
      section('Top models · share of tokens this period', ...(top.length ? top.map(row) : [say(waiting ? 'Loading…' : this.usage?.spend ? 'No model usage this period.' : 'Unknown')])),
      section('Capy cloud', ...(waiting ? [say('Loading…')] : [...UsageState.cloud(this.usage).map(row), say(UsageState.spend(this.usage?.spend))])),
      section('Devices', ...UsageState.devices(this.host, this.usage?.docks || []).map(group))
    ));
    this.board.scrollTop = scroll;
  },
  key(event) {
    if (event.target !== this.board || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const step = {j:60, ArrowDown:60, k:-60, ArrowUp:-60, g:-Infinity, Home:-Infinity, G:Infinity, End:Infinity}[event.key];
    if (step !== undefined) this.board.scrollTop = Math.max(0, Math.min(this.board.scrollHeight, this.board.scrollTop + step));
    else if (event.key === 'r') { if (!event.repeat) this.refresh(); }
    else return;
    event.preventDefault();
  }
};
usageView.dialog = $('usage');
usageView.board = $('usage-board');
usageView.status = $('usage-status');
usageView.dialog.addEventListener('keydown', event => usageView.key(event));
usageView.dialog.addEventListener('close', () => { clearInterval(usageView.timer); usageView.timer = null; ++usageView.request; });
$('close-usage').onclick = () => usageView.dialog.close();
$('refresh-usage').onclick = () => { usageView.board.focus({preventScroll:true}); usageView.refresh(); };
$('open-usage').onclick = () => { $('workspace-actions').open = false; usageView.open(); };
