const changelogView = {
  entries:[], error:'', index:0, request:0,
  async open() {
    clearKeySequence();
    if (document.querySelector('dialog[open]')) return;
    const request = ++this.request;
    this.dialog.showModal();
    this.board.focus({preventScroll:true});
    this.status.textContent = 'Loading…';
    try {
      const {entries, error} = await desk.changelog();
      if (request !== this.request || !this.dialog.open) return;
      this.entries = entries; this.error = error; this.index = 0;
      this.status.textContent = error || entries.length + (entries.length === 1 ? ' change' : ' changes');
      this.render();
    } catch (error) { if (request === this.request) this.status.textContent = error.message; }
  },
  render() {
    const format = new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeStyle:'medium'});
    this.board.replaceChildren(...this.entries.map((entry, index) => {
      const row = document.createElement('div'); row.className = 'changelog-row'; row.id = 'changelog-option-' + index; row.setAttribute('role', 'option');
      const date = document.createElement('time');
      if (entry.date) {
        date.dateTime = entry.date;
        date.textContent = format.format(new Date(entry.date));
        date.title = 'Commit time · ' + entry.date;
      } else date.textContent = entry.hash || this.error ? 'Unknown' : 'Pending';
      const text = document.createElement('span'); text.textContent = entry.text;
      const commit = document.createElement(entry.hash ? 'button' : 'span'); commit.className = 'changelog-commit'; commit.textContent = entry.hash ? entry.hash.slice(0, 7) : this.error ? 'unknown' : 'uncommitted';
      if (entry.hash) { commit.type = 'button'; commit.tabIndex = -1; commit.title = 'Open commit · ' + (entry.subject || entry.hash); commit.onclick = () => this.commit(); }
      row.onclick = () => this.select(index);
      row.append(date, text, commit);
      return row;
    }));
    this.select(this.index);
  },
  select(index) {
    this.index = Math.max(0, Math.min(index, this.entries.length - 1));
    for (const [position, row] of [...this.board.children].entries()) row.setAttribute('aria-selected', String(position === this.index));
    const row = this.board.children[this.index];
    if (!row) return this.board.removeAttribute('aria-activedescendant');
    this.board.setAttribute('aria-activedescendant', row.id);
    row.scrollIntoView({block:'nearest'});
  },
  async yank(system) {
    const entry = this.entries[this.index];
    if (!entry?.hash) { this.status.textContent = this.error || 'This change has no commit yet.'; return; }
    try {
      await storeYank(entry.hash, system); this.board.focus({preventScroll:true});
      this.status.textContent = (system ? 'Copied ' : 'Yanked ') + entry.hash.slice(0, 7);
    } catch (error) { this.status.textContent = error.message; }
  },
  async commit() {
    const entry = this.entries[this.index];
    if (!entry?.hash) { this.status.textContent = this.error || 'This change has no commit yet.'; return; }
    try { await desk.openLink(entry.url); }
    catch (error) { this.status.textContent = error.message; }
  },
  key(event) {
    if (event.target !== this.board || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const moves = {j:this.index + 1, ArrowDown:this.index + 1, k:this.index - 1, ArrowUp:this.index - 1, g:0, Home:0, G:Infinity, End:Infinity};
    if (Object.hasOwn(moves, event.key)) this.select(moves[event.key]);
    else if (event.key === 'Enter') { if (!event.repeat) this.commit(); }
    else return;
    event.preventDefault();
  }
};
changelogView.dialog = $('changelog');
changelogView.board = $('changelog-list');
changelogView.status = $('changelog-status');
changelogView.dialog.addEventListener('keydown', event => changelogView.key(event));
$('close-changelog').onclick = () => changelogView.dialog.close();
