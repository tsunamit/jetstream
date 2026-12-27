const crewPane = {
  element:$('crew-pane'), rows:[], owner:'', views:new Map(), renderKey:'',
  get view() {
    if (!this.views.has(this.owner)) this.views.set(this.owner, {id:null, index:0, folded:false});
    return this.views.get(this.owner);
  },
  visible() { return !this.element.hidden; },
  nodes() { return this.view.folded ? [] : [...$('crew-list').children]; },
  render(data, id) {
    const crew = data ? ActivityState.crew(data, id) : [], byId = new Map(crew.map(item => [item.id, item]));
    const rows = ActivityState.crewOrder(workTree.enabled ? workTree.state.ordered(workTree.config, crew).map(key => byId.get(key)) : crew);
    const working = rows.filter(item => item.status === 'working').length;
    const stale = workTree.enabled && (!navigator.onLine || !workTree.lastSync || Date.now() - workTree.lastSync >= 120000);
    const owner = JSON.stringify([providerInfo?.scope, id]);
    const key = JSON.stringify([owner, stale, rows.map(r => [r.id, r.code, r.title, r.lastActivityAt, r.updatedAt, r.activityMinutes, r.status, r.needsYou, r.ask?.key, r.queuedAt, readState.value(r)])]);
    if (this.renderKey === key) return;
    const scroll = this.owner === owner ? $('crew-list').scrollTop : 0;
    this.renderKey = key; this.owner = owner; this.rows = rows;
    if (!rows.length && this.element.contains(document.activeElement)) $('conversation').focus({preventScroll:true});
    this.element.hidden = !rows.length;
    this.element.toggleAttribute('data-stale', stale);
    $('crew-count').textContent = (stale ? 'Last known: ' : '') + rows.length + ' subthread' + (rows.length === 1 ? '' : 's') + (working ? ' · ' + working + ' working' : '');
    $('crew-list').replaceChildren(...rows.map((item, index) => {
      const row = document.createElement('div'), name = document.createElement('span'), meta = document.createElement('span'), detail = document.createElement('span');
      row.id = 'crew-row-' + index; row.className = 'crew-row'; row.dataset.id = item.id; row.setAttribute('role', 'option');
      name.className = 'thread-name'; name.textContent = [item.code, titleOf(item)].filter(Boolean).join(' · ');
      meta.className = 'thread-meta';
      const at = Date.parse(item.lastActivityAt || item.updatedAt);
      detail.className = 'crew-detail';
      if (Number.isFinite(at)) detail.textContent = new Date(at).toLocaleString(undefined, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'});
      else if (Number.isFinite(item.activityMinutes)) detail.textContent = item.activityMinutes + 'm ago';
      detail.title = 'Last activity';
      row.title = name.textContent;
      row.onclick = () => { this.select(index); this.open(); };
      row.append(treeWorkSlot(), name, meta, detail);
      workIndicator(row, item, !stale, 'tree:' + item.id);
      readState.decorate(row, item);
      return row;
    }));
    const kept = rows.findIndex(item => item.id === this.view.id);
    this.select(kept < 0 ? this.view.index : kept, false);
    $('crew-list').scrollTop = scroll;
  },
  select(index, reveal = true) {
    const {view, rows} = this;
    view.index = Math.max(0, Math.min(index, rows.length - 1)); view.id = rows[view.index]?.id ?? null;
    for (const [position, row] of [...$('crew-list').children].entries()) row.setAttribute('aria-selected', String(position === view.index));
    $('crew-list').hidden = view.folded;
    this.element.dataset.folded = view.folded;
    if (rows.length && !view.folded) this.element.setAttribute('aria-activedescendant', 'crew-row-' + view.index);
    else this.element.removeAttribute('aria-activedescendant');
    if (reveal) $('crew-list').children[view.index]?.scrollIntoView({block:'nearest'});
    keyboardMode();
  },
  fold() { this.view.folded = !this.view.folded; this.select(this.view.index); },
  open() {
    if (this.view.folded) return this.fold();
    if (this.view.id) return openReference({kind:'thread', id:this.view.id});
  }
};
$('crew-winbar').onclick = () => crewPane.fold();
Object.assign(keyHandlers, {crewOpen:() => crewPane.open(), crewFold:() => crewPane.fold()});
