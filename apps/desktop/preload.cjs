const { contextBridge, ipcRenderer } = require('electron');
function updateView() {
  const title = document.getElementById('window-titlebar');
  const button = document.createElement('button');
  button.id = 'alpha-update';
  button.type = 'button';
  button.dataset.key = '⌘⇧U';
  button.setAttribute('aria-haspopup','dialog');
  document.getElementById('hide-sidebar').before(button);
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'mac-update.css';
  document.head.append(css);
  const view = document.createElement('dialog');
  view.id = 'mac-update';
  view.setAttribute('aria-labelledby','update-title');
  view.innerHTML = `<div class="update-bar"><strong id="update-title">Jetstream / Update</strong><span>main</span></div>
    <ol></ol><p role="status"></p>
    <div id="update-drafts"></div><p id="update-other"></p>
    <div class="update-bar"><button id="update-action"></button><button id="update-force" hidden>f  Force restart…</button><button id="update-hide"></button></div>`;
  document.body.append(view);
  const action = view.querySelector('#update-action');
  const force = view.querySelector('#update-force');
  const hide = view.querySelector('#update-hide');
  const message = view.querySelector('p');
  let phase;
  const show = () => {
    if (document.querySelector('dialog[open]')) return;
    view.showModal();
    if (['idle','current','failed'].includes(phase)) {
      phase = 'checking';
      action.hidden = true;
      ipcRenderer.send('alpha:update', 'check');
    }
    if (phase === 'ready') ipcRenderer.send('alpha:update', 'refresh');
  };
  button.onclick = event => { if (event.isTrusted) show(); };
  const close = () => {
    if (phase === 'available' || phase === 'checking') {
      phase = 'idle';
      action.hidden = true;
      ipcRenderer.send('alpha:update', 'cancel');
    }
    view.close();
  };
  hide.onclick = close;
  view.oncancel = event => { event.preventDefault(); close(); };
  const run = () => {
    if (action.hidden || action.disabled) return;
    action.disabled = true;
    ipcRenderer.send('alpha:update', phase === 'ready' ? 'restart' : phase === 'available' ? 'continue' : 'check');
  };
  action.onclick = event => { if (event.isTrusted) run(); };
  const requestForce = () => {
    if (force.hidden || action.disabled) return;
    action.disabled = true;
    ipcRenderer.send('alpha:update', 'force');
  };
  force.onclick = event => { if (event.isTrusted) requestForce(); };
  window.addEventListener('keydown', event => {
    if (!event.isTrusted || event.repeat) return;
    if (event.metaKey && event.shiftKey && event.code === 'KeyU') show();
    else if (!view.open || event.ctrlKey || event.metaKey || event.altKey) return;
    else if (event.key === 'q' || event.key === 'Escape') close();
    else if (event.key === (phase === 'available' ? 'c' : 'r')) run();
    else if (event.key === 'f' && !force.hidden) requestForce();
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  return state => {
    phase = state.phase;
    const ready = phase === 'ready', failed = phase === 'failed';
    const latest = phase === 'current';
    const checking = phase === 'checking', available = phase === 'available';
    const status = latest ? 'On latest main' : available ? 'Update available' : checking ? 'Checking main…' : '';
    const label = status || (ready ? 'Ready to restart · ⌘⇧U' : failed ? 'Update failed' : state.steps.at(-1));
    title.textContent = label ? 'Jetstream · ' + label : 'Jetstream';
    button.textContent = ready ? 'Restart available' : failed ? 'Update failed' : phase === 'busy' ? 'Update progress' : 'Update from main';
    const stages = state.steps.length ? ['Fetch main', 'Install dependencies', 'Build Jetstream', 'Verify build'] : [];
    view.querySelector('ol').replaceChildren(...stages.map((name, i) => {
      const row = document.createElement('li');
      const done = ready || i < state.steps.length - 1;
      const current = !done && i === state.steps.length - 1;
      row.dataset.status = done ? 'done' : current ? 'current' : 'pending';
      const step = state.steps[i] || name;
      row.textContent = (done ? '✓  ' : current ? failed ? '×  ' : '›  ' : '·  ') +
        (done ? step.replace(/…$/, '') : step);
      return row;
    }));
    const count = ready && state.count;
    force.hidden = !count;
    view.querySelector('#update-drafts').hidden = !count;
    const other = view.querySelector('#update-other');
    other.hidden = !ready || !state.other;
    other.textContent = other.hidden ? '' : `${state.other} in other accounts or modes. Switch back to the original Live account or Mock mode to review.`;
    const warning = count ? `${count} draft${count === 1 ? '' : 's'} or outbox ${count === 1 ? 'item' : 'items'} at risk.` +
      (count > state.other ? ' Open a row to review, then return with ⌘⇧U.' : '') : '';
    let summary = status;
    if (latest || available) {
      const date = new Date(state.latest.date);
      const minutes = Math.floor((Date.now() - date) / 60000);
      const age = minutes < 1 ? 'just now' : minutes < 60 ? `${minutes}m ago` :
        minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
      summary += ` · ${state.latest.hash.slice(0,7)}\nCommitted ${age} · ` +
        date.toLocaleString(undefined, {dateStyle:'medium', timeStyle:'short'});
      if (available) summary += '\n\nDownload and build this update?';
    }
    message.textContent = state.error || summary || warning || (ready ? 'Update ready. Restart Jetstream to apply it.' :
      state.steps[4] || 'Hide and keep working. Reopen with ⌘⇧U.');
    message.classList.toggle('error', Boolean(state.error));
    action.hidden = !ready && !failed && !available;
    action.disabled = false;
    action.textContent = ready ? 'r  Restart' : available ? 'c  Continue' : 'r  Retry';
    hide.textContent = ready ? 'q  Later' : failed || latest ? 'q  Close' : checking || available ? 'q  Cancel' : 'q  Hide';
  };
}
if (typeof process !== 'undefined' && process.platform === 'darwin') {
  let render;
  ipcRenderer.on('alpha:status', (_event, state) => (render ??= updateView())(state));
}
const methods = ['workspaceConfig','saveWorkspaceConfig','workspace','models','createThread','keymaps', 'saveKeymaps', 'status', 'connect', 'setMode', 'forgetKey', 'projects', 'threads', 'messages', 'send', 'activity', 'media', 'openLink', 'copyText'];
methods.push('stashDrafts', 'cancelMessages');
methods.push('referenceContext');
methods.push('stream','streamAck');
methods.push('zoomState');
methods.push('layoutState','saveLayout');
methods.push('threadReceipt','threadReadState');
methods.push('threadAction','messageAction');
methods.push('dev');
methods.push('conversationMetadata','capacity','providerLimits','usage','hostStats');
methods.push('userConfig','reloadConfig','saveConfig','openConfig','migrateToolActivity','migratePreferences','configText','saveConfigText','completeConfig');
methods.push('providerInfo');
methods.push('changelog');
methods.push('taskBoard','saveTaskBoard');
methods.push('creationOptions','createCaptain');
methods.push('notifyPermission','notify');
let providerContext;
const invoke = name => async (...args) => {
  const result = await ipcRenderer.invoke('desk:' + name, ...args);
  if (result.error) throw Object.assign(new Error(result.error),{code:result.code});
  if(name==='status'&&!providerContext)providerContext=result.value.provider;
  if(name==='providerInfo'&&!providerContext)providerContext=result.value;
  return result.value;
};
const providerMethods = {info:'providerInfo',workspace:'workspace',workspaceSettings:'workspaceConfig',saveWorkspaceSettings:'saveWorkspaceConfig',taskBoard:'taskBoard',saveTaskBoard:'saveTaskBoard',projects:'projects',conversations:'threads',content:'messages',send:'send',models:'models',creationOptions:'creationOptions',createConversation:'createThread',createCaptain:'createCaptain',metadata:'conversationMetadata',capacity:'capacity',usage:'usage',readState:'threadReadState',markRead:'threadReceipt',manage:'threadAction',messageAction:'messageAction',reference:'referenceContext',resolveLink:'resolveLink',activity:'activity',stream:'stream',ack:'streamAck',cancelContent:'cancelMessages'};
const onStream = callback => {
  if (typeof callback !== 'function') throw Error('Invalid stream listener.');
  const listener = (_event, batch) => callback(batch);
  ipcRenderer.on('desk:stream', listener);
  return () => ipcRenderer.removeListener('desk:stream', listener);
};
const providerInvoke = operation => async (...args) => {
  try{
    if(operation==='providerInfo')return {value:await invoke(operation)()};
    if(!providerContext)await invoke('providerInfo')();
    const context=providerContext;
    return await ipcRenderer.invoke('desk:'+operation,...args,{providerContext:{scope:context.scope,generation:context.generation}});
  }catch(error){return {error:error.message,code:'provider'};}
};
contextBridge.exposeInMainWorld('desk', {provider:{...Object.fromEntries(Object.entries(providerMethods).map(([name,operation])=>[name,providerInvoke(operation)])),onStream},...Object.fromEntries(methods.map(name => [name, invoke(name)])), onConfig: callback => {
  if(typeof callback!=='function')throw Error('Invalid config listener.');
  const listener=(_event,state)=>callback(state);
  ipcRenderer.on('desk:config',listener);
  return ()=>ipcRenderer.removeListener('desk:config',listener);
}, onNotification: callback => {
  if(typeof callback!=='function')throw Error('Invalid notification listener.');
  const listener=(_event,threadId)=>callback(threadId);
  ipcRenderer.on('desk:notification',listener);
  return ()=>ipcRenderer.removeListener('desk:notification',listener);
}, onDev: callback => {
  if(typeof callback!=='function')throw Error('Invalid Dev listener.');
  const listener=(_event,state)=>callback(state);
  ipcRenderer.on('desk:dev',listener);
  return ()=>ipcRenderer.removeListener('desk:dev',listener);
}, onZoom: callback => {
  if (typeof callback !== 'function') throw Error('Invalid zoom listener.');
  const listener = (_event, state) => callback(state);
  ipcRenderer.on('desk:zoom', listener);
  return () => ipcRenderer.removeListener('desk:zoom', listener);
}, onStream});
