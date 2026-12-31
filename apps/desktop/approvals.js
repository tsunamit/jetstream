const approvalBar = {
  id:null, items:[], error:'', busy:false,
  select(id) { if (this.id === id) return; this.id = id; this.items = []; this.error = ''; this.busy = false; this.render(); },
  accept(id, data) {
    if (id !== this.id) return;
    this.items = data.approvals; this.error = data.error || '';
    this.render();
    const [first] = this.items, state = workTree.state;
    if (!workTree.enabled || !state.data.threads.some(item => item.id === id)) return;
    state.accept({...state.data, threads:state.data.threads.map(item => item.id === id ? {...item, needsYou:Boolean(first), ask:first ? {key:first.id, text:first.title} : undefined} : item)}, state.updated || Date.now());
    catalog = state.data; notifications.observe(catalog); workTree.render();
  },
  async answer(option) {
    const [approval] = this.items, {id} = this;
    if (!approval || !option || this.busy) return;
    this.busy = true; this.render();
    try { await client.answer({id, approvalId:approval.id, optionId:option.id}); }
    catch (error) { if (this.id === id) fail(error); }
    finally { if (this.id === id) { this.busy = false; this.render(); } }
  },
  focus() { $('approval').focus({preventScroll:true}); keyboardMode(); },
  render() {
    const host = $('approval'), [approval] = this.items, focused = host.contains(document.activeElement);
    const signature = JSON.stringify([this.id, approval, this.items.length, this.error, this.busy]);
    if (host.dataset.signature === signature) return;
    host.dataset.signature = signature;
    host.hidden = !approval && !this.error;
    const node = (tag, className, text) => { const element = document.createElement(tag); element.className = className; element.textContent = text; return element; };
    if (approval) {
      const name = agentFor(this.id)?.name || 'The agent';
      const actions = node('div', 'approval-actions', '');
      actions.append(...approval.options.map((option, index) => {
        const button = node('button', '', (index + 1) + '  ' + option.label);
        button.type = 'button'; button.disabled = this.busy; button.dataset.kind = option.kind;
        button.onclick = () => this.answer(option);
        return button;
      }));
      host.replaceChildren(node('strong', '', name + ' asks: ' + approval.title + (this.items.length > 1 ? ' (1 of ' + this.items.length + ')' : '')), ...(approval.detail ? [node('pre', '', approval.detail)] : []), actions);
    } else host.replaceChildren(...(this.error ? [node('strong', 'approval-error', this.error)] : []));
    if (focused) { if (host.hidden) $('conversation').focus({preventScroll:true}); else host.focus({preventScroll:true}); keyboardMode(); }
  }
};
keyHandlers.approval = () => approvalBar.focus();
$('approval').addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.key === 'Escape') $('conversation').focus({preventScroll:true});
  else if (/^[1-9]$/.test(event.key)) approvalBar.answer(approvalBar.items[0]?.options[event.key - 1]);
  else return;
  event.preventDefault(); event.stopPropagation();
});
if (thread) approvalBar.select(thread.id);
