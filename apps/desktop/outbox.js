const messagePreview = text => { const line = text.trim().split('\n')[0]; return line.length > 60 ? line.slice(0, 59) + '…' : line; };
const quoteMessage = text => text.trim().split('\n').map(line => ('> ' + line).trimEnd()).join('\n');
const messageTime = value => value ? new Date(value).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : '';
const outbox = {
  signature:'',
  describe(entry) {
    if (entry.unsend || entry.state === 'unsending') return {label:'Unsending…', detail:''};
    if (entry.state === 'sending') return entry.started ? {label:'Sending…', detail:''} : {label:'Waiting', detail:'Sends after the message before it'};
    if (entry.state === 'promoting') return {label:'Sending now…', detail:''};
    if (entry.state === 'failed') return /HTTP 4\d\d|[Mm]odel|Edit refused|no room/.test(entry.error) ? {label:'Not sent', detail:entry.error} : {label:'Not confirmed', detail:entry.error.replace(/[.\s]*$/, '. ') + 'It may have arrived. Retry will not send it twice.'};
    const committed = [...liveStream.record.committed.values()].some(item => item.source === 'user' && (item.clientKey === entry.clientKey || item.id === entry.receiptId));
    if (entry.state === 'left' || committed) return {label:'Picked up', detail:'Moves into the chat when ' + (agentFor(entry.threadId)?.name || 'Capy') + ' confirms it', left:true};
    if (entry.delivery !== 'queue') return {label:'Saved', detail:'Moves into the chat when it loads', left:true};
    return {label:'Queued', detail:thread?.status === 'working' ? 'Waits until the current work finishes' : 'Waiting for the agent to pick it up'};
  },
  actions(entry) {
    const {left} = this.describe(entry), off = capability('unsend').supported ? '' : capability('unsend').reason;
    const retry = {value:'retry', label:'Retry', hint:'Uses the same message ID, so it cannot arrive twice.', run:() => outgoing.submit(entry)};
    const edit = {value:'edit', label:'Edit', hint:'Moves the text back into Reply.', run:() => this.take(entry)};
    const discard = {value:'discard', label:'Discard', hint:'Deletes this text.', run:() => outgoing.unsend(entry, false)};
    const copy = {value:'copy', label:'Copy message', menu:true, run:() => messageMenu.copy(entry.text)};
    if (entry.unsend || ['unsending', 'promoting'].includes(entry.state)) return [copy];
    if (entry.state === 'failed') return [retry, edit, discard, copy];
    if (left) return [{value:'dismiss', label:'Dismiss', hint:'Hides this row. The message itself is not affected.', menu:true, run:() => outgoing.remove(entry)}, copy];
    const unsend = {value:'unsend', label:'Unsend', off, hint:'Takes it out of the queue and puts the text back in Reply.', run:() => this.take(entry)};
    return [unsend, ...(entry.state === 'accepted' ? [{value:'now', label:'Send now', off, hint:'Interrupts the current step. The agent reads this next.', run:() => outgoing.sendNow(entry)}] : []),
      {...discard, label:'Unsend and discard', off, menu:true, hint:'Takes it out of the queue and deletes the text.'}, copy];
  },
  async take(entry) {
    await outgoing.unsend(entry);
    if (!outgoing.has(entry) && thread?.id === entry.threadId && !document.querySelector('dialog[open]')) insertDraft();
  },
  render() {
    const host = $('outbox'), entries = thread ? outgoing.of(thread.id) : [], edit = thread && replyEdit.items.get(thread.id);
    const described = entries.map(entry => ({entry, ...this.describe(entry)}));
    const signature = JSON.stringify([thread?.id, edit, described.map(({entry, label, detail}) => [entry.clientKey, entry.state, label, detail, entry.text]), providerInfo?.scope]);
    if (signature === this.signature) return;
    this.signature = signature;
    const active = host.contains(document.activeElement) ? {key:document.activeElement.closest('[data-client-key]')?.dataset.clientKey, action:document.activeElement.dataset.action} : null;
    const button = (text, action, run, title = '', off = '') => {
      const node = document.createElement('button');
      node.type = 'button'; node.textContent = text; node.dataset.action = action; node.title = off || title; node.disabled = Boolean(off); node.onclick = run;
      return node;
    };
    const row = (label, text, detail, buttons) => {
      const node = document.createElement('div'), state = document.createElement('span'), body = document.createElement('div'), note = document.createElement('span'), actions = document.createElement('div');
      node.className = 'outbox-row'; state.className = 'outbox-state'; body.className = 'outbox-text'; note.className = 'outbox-detail'; actions.className = 'outbox-actions';
      state.setAttribute('role', 'status'); state.textContent = label; body.textContent = text; note.textContent = detail;
      actions.append(...buttons); node.append(state, body, actions, note);
      return node;
    };
    const rows = described.map(({entry, label, detail}) => {
      const buttons = this.actions(entry).filter(action => !action.menu).map(action => button(action.label, action.value, () => Promise.resolve(action.run()).catch(fail), action.hint, action.off));
      const more = button('⋯', 'menu', () => messageMenu.queued(entry), 'More actions' + keyHint('outbox'));
      more.setAttribute('aria-label', 'More actions');
      const node = row(label, entry.text, [entry.editOf ? 'Edited message' : '', detail, entry.model?.modelId].filter(Boolean).join(' · '), [...buttons, more]);
      node.dataset.outgoing = entry.state; node.dataset.clientKey = entry.clientKey;
      return node;
    });
    if (edit) {
      const node = row('Editing', 'Your message' + (edit.at ? ' from ' + messageTime(edit.at) : ''), 'Sending it rewinds the thread to that point.' + (edit.prior.trim() ? ' Your other draft comes back after.' : ''), [button('Cancel edit', 'cancel-edit', () => { replyEdit.cancel(thread.id); insertDraft(); }, 'Keep the original message')]);
      node.dataset.editing = 'true'; rows.push(node);
    }
    host.replaceChildren(...rows);
    host.hidden = !rows.length;
    for (const node of $('entries').children) node.classList.toggle('message-editing', Boolean(edit) && node.dataset.messageId === edit.editOf);
    $('send').textContent = edit ? 'Resend edited' : capability('delivery') === 'queue' ? 'Queue reply' : 'Send reply';
    if (active) {
      const same = rows.find(node => node.dataset.clientKey === active.key);
      (same?.querySelector('[data-action="' + active.action + '"]:not(:disabled)') ?? same?.querySelector('button:not(:disabled)') ?? $('conversation')).focus({preventScroll:true});
    }
  }
};
const messageMenu = {
  item(article) { try { return JSON.parse(article.entryValue); } catch { return null; } },
  current() {
    const piece = chatText().pieces.find(part => part.start <= chatPosition && part.end > chatPosition);
    const node = piece?.node.nodeType === Node.TEXT_NODE ? piece.node.parentElement : piece?.node;
    return node?.closest('article');
  },
  at(node) {
    const box = node.getBoundingClientRect(), view = $('conversation').getBoundingClientRect();
    return {right:Math.min(box.right, view.right - 8), top:Math.max(view.top, Math.min(box.top, view.bottom))};
  },
  async copy(text) { await storeYank(text, true); say('Copied message.', 4000); },
  async choose(title, detail, rows, node, note = '') {
    clearKeySequence();
    const origin = document.activeElement;
    const choice = await treeMenu.open({title, detail, rows, note, at:this.at(node)});
    (origin?.isConnected && origin !== document.body ? origin : $('conversation')).focus({preventScroll:true});
    await rows.find(row => row.value === choice)?.run();
  },
  editBlocked(item) {
    if (!capability('edit').supported) return capability('edit').reason;
    if (item.sender) return 'sent by another agent';
    if (thread.readOnly) return 'this thread is read only';
    if (!item.id || item.partial) return 'still loading';
    if (item.attachments?.length) return 'has attachments, edit it in Capy';
    return item.text.length > 30000 ? 'too long to edit here' : '';
  },
  open(article = this.current()) {
    if (!article) { say('Move to a message first.', 4000); return; }
    const item = this.item(article);
    if (!item) { say('This message is still being written.', 4000); return; }
    const mine = item.source === 'user' && !item.sender, id = thread.id, text = item.text || '';
    const group = mine ? 'YOUR MESSAGE' : item.source === 'tool' ? 'TOOL ACTIVITY' : 'RECEIVED MESSAGE', off = text.trim() ? '' : 'no text';
    return this.choose(messagePreview(text) || 'Attachment', messageTime(item.createdAt), [
      ...(mine ? [{group, value:'edit', label:'Edit and resend', off:this.editBlocked(item), hint:'Rewinds this thread to here, then sends your new text.', run:() => { replyEdit.begin(id, text, item.id, item.createdAt); insertDraft(); }}] : []),
      {group, value:'copy', label:'Copy message', off, run:() => this.copy(text)},
      {group, value:'quote', label:'Quote in reply', off, hint:'Adds it to your reply as a quote.', run:() => this.quote(id, text)},
      {group, value:'fork', label:'Fork into new thread', off:off || (capability('create').supported ? '' : capability('create').reason), hint:'Opens a draft with this message quoted and a link back here. This thread keeps going.', run:() => this.fork(item, mine)}
    ], article.querySelector('.message-menu') ?? article);
  },
  quote(id, text) {
    const current = replyEdit.text(id);
    if (!replyEdit.put(id, (current.trim() ? current.trimEnd() + '\n\n' : '') + quoteMessage(text) + '\n\n')) { say('That does not fit. A reply holds 30000 characters.'); return; }
    composer.view.dispatch({selection:{anchor:composer.view.state.doc.length}, scrollIntoView:true});
    insertDraft();
  },
  fork(item, mine) {
    const name = titleOf(thread), linked = !demoMode && !agentFor(thread.id) && ReferenceTargets.url(providerInfo.links, thread.id);
    const source = linked ? '[' + name.replace(/[[\]\n]/g, ' ').trim() + '](' + linked + ')' : '“' + name + '”';
    const when = item.createdAt ? ', ' + item.createdAt : '', cut = item.text.length > 20000;
    const text = '\n\nForked from ' + source + ' at this message (' + (mine ? 'from me' : item.source === 'user' ? 'from another agent' : 'from the agent') + when + '):\n\n' + quoteMessage(item.text.slice(0, 20000)) + (cut ? '\n> … (cut)' : '') + (linked ? '\n\nRead that thread up to this message for context before you start.' : '');
    newThread.fork({id:item.id || crypto.randomUUID(), label:name, text});
  },
  queued(entry) {
    const node = [...$('outbox').children].find(row => row.dataset.clientKey === entry.clientKey);
    if (node) return this.choose(messagePreview(entry.text), outbox.describe(entry).label, outbox.actions(entry).map(action => ({group:'NOT IN THE CHAT YET', ...action})), node);
  },
  waiting() {
    const entries = outgoing.of(thread.id).reverse();
    if (!entries.length) { say('Nothing is waiting. Every message is in the chat.', 4000); return; }
    if (entries.length === 1) return this.queued(entries[0]);
    return this.choose('Messages not in the chat yet', String(entries.length), entries.map(entry => ({value:entry.clientKey, label:outbox.describe(entry).label + ' · ' + messagePreview(entry.text), run:() => this.queued(entry)})), $('outbox'));
  }
};
keyHandlers.chatMenu = () => messageMenu.open();
keyHandlers.outbox = () => messageMenu.waiting();
$('entries').addEventListener('contextmenu', event => {
  const article = event.target.closest('article');
  if (!article?.entryValue || window.getSelection()?.isCollapsed === false || event.target.closest('a,img,button')) return;
  event.preventDefault(); messageMenu.open(article);
});
$('outbox').addEventListener('contextmenu', event => {
  const entry = outgoing.items.get(event.target.closest('[data-client-key]')?.dataset.clientKey);
  if (!entry) return;
  event.preventDefault(); messageMenu.queued(entry);
});
draft.addEventListener('editor-command', event => {
  if (event.detail.name !== 'quit' || !replyEdit.items.has(thread?.id)) return;
  event.preventDefault(); setTimeout(() => replyEdit.cancel(thread.id));
});
