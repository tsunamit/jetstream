(function () {
  'use strict';
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  const apple = /Mac|iPhone|iPad|iPod/.test(platform) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  const ipad = /iPad/.test(platform) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  document.documentElement.classList.add('web-host');
  if (ipad) document.documentElement.classList.add('web-ipad');
  const appleDefaults = () => ({...(apple ? globalThis.Keymaps?.defaults(true).mappings : {}), send:apple ? ['<C-Enter>', '<M-Enter>', '<C-s>', '<M-s>'] : ['<C-Enter>', '<C-s>']});
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function appleKeymaps(keymaps) {
    if (!keymaps?.mappings || typeof keymaps.mappings !== 'object') return keymaps;
    const mappings = {...keymaps.mappings};
    for (const [id, keys] of Object.entries(appleDefaults())) if (!Object.hasOwn(mappings, id)) mappings[id] = keys;
    try { globalThis.Keymaps?.compile({...keymaps, mappings}, apple); } catch { return keymaps; }
    return {...keymaps, mappings};
  }
  function hostKeymaps(keymaps) {
    if (!keymaps?.mappings || typeof keymaps.mappings !== 'object') return keymaps;
    const mappings = {...keymaps.mappings};
    for (const [id, keys] of Object.entries(appleDefaults())) if (same(mappings[id], keys)) delete mappings[id];
    return {...keymaps, mappings};
  }
  function withPlatform(value) {
    if (!value || typeof value !== 'object' || typeof value.mac !== 'boolean') return value;
    const result = {...value, mac:apple};
    if (result.config?.keymaps) result.config = {...result.config, keymaps:appleKeymaps(result.config.keymaps)};
    else if (result.config?.mappings) result.config = appleKeymaps(result.config);
    if (result.repairKeymaps?.mappings) result.repairKeymaps = appleKeymaps(result.repairKeymaps);
    return result;
  }
  async function request(name, args, keepalive = false) {
    const response = await fetch('desk/' + name, {method:'POST', keepalive, credentials:'same-origin', headers:{'Content-Type':'application/json', 'X-Jetstream-Desk':'1'}, body:JSON.stringify({args})});
    if (!response.ok) return {error:response.status === 401 || response.status === 403 ? 'Web host refused the request (' + response.status + '). Reload the page.' : 'Web host returned HTTP ' + response.status + '.', code:'provider'};
    return response.json();
  }
  let providerContext;
  const invoke = name => async (...args) => {
    if (name === 'saveConfig' && args[0] === 'keymaps') args[1] = hostKeymaps(args[1]);
    if (name === 'saveKeymaps') args[0] = hostKeymaps(args[0]);
    const result = await request(name, args);
    if (result.error) throw Object.assign(new Error(result.error), {code:result.code});
    if (name === 'status' && !providerContext) providerContext = result.value.provider;
    if (name === 'providerInfo' && !providerContext) providerContext = result.value;
    return withPlatform(result.value);
  };
  const providerMethods = {info:'providerInfo', workspace:'workspace', workspaceSettings:'workspaceConfig', saveWorkspaceSettings:'saveWorkspaceConfig', projects:'projects', conversations:'threads', content:'messages', send:'send', models:'models', creationOptions:'creationOptions', createConversation:'createThread', metadata:'conversationMetadata', readState:'threadReadState', markRead:'threadReceipt', reference:'referenceContext', activity:'activity', stream:'stream', ack:'streamAck', cancelContent:'cancelMessages'};
  const providerInvoke = operation => async (...args) => {
    try {
      if (operation === 'providerInfo') return {value:await invoke(operation)()};
      if (!providerContext) await invoke('providerInfo')();
      return await request(operation, [...args, {providerContext:{scope:providerContext.scope, generation:providerContext.generation}}]);
    } catch (error) { return {error:error.message, code:'provider'}; }
  };
  const listeners = {stream:new Set(), config:new Set(), zoom:new Set(), dev:new Set()};
  const listen = kind => callback => {
    if (typeof callback !== 'function') throw Error('Invalid listener.');
    listeners[kind].add(callback);
    return () => listeners[kind].delete(callback);
  };
  let loadedVersion = null;
  const events = new EventSource('desk/events');
  const dispatch = (kind, value) => { for (const callback of listeners[kind]) { try { callback(value); } catch (error) { console.error(error); } } };
  events.addEventListener('stream', event => dispatch('stream', JSON.parse(event.data)));
  events.addEventListener('config', event => { dispatch('config', withPlatform(JSON.parse(event.data))); queueMicrotask(sendHint); });
  events.addEventListener('version', event => {
    const {version} = JSON.parse(event.data);
    if (loadedVersion === null) loadedVersion = version;
    else if (version !== loadedVersion) update({type:'renderer', version});
  });
  events.addEventListener('update', event => update(JSON.parse(event.data)));
  events.onerror = () => web.state('reconnecting');
  events.onopen = () => web.state('');

  function currentDrafts() {
    try {
      if (typeof drafts === 'undefined') return null;
      if (typeof thread !== 'undefined' && thread && typeof draft !== 'undefined') drafts.set(thread.id, draft.value);
      return [...drafts].filter(([, text]) => typeof text === 'string' && text.length <= 30000).slice(-100);
    } catch { return null; }
  }
  function stash(keepalive) {
    const rows = currentDrafts();
    return rows ? request('stashDrafts', [rows], keepalive).catch(() => {}) : Promise.resolve();
  }
  addEventListener('pagehide', () => { stash(true); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stash(true); });

  function update(event) {
    if (event.type === 'error') return web.notice(event.message, false);
    if (event.type === 'style') {
      for (const name of event.changes || []) {
        const link = [...document.querySelectorAll('link[rel="stylesheet"]')].find(item => (item.getAttribute('href') || '').split('?')[0] === name);
        if (!link) continue;
        const next = link.cloneNode();
        next.href = name + '?v=' + encodeURIComponent(event.version);
        next.onload = () => link.remove();
        link.after(next);
      }
      loadedVersion = event.version;
      return web.notice('Styles updated in place.', false, 2500);
    }
    web.notice(event.type === 'restart' ? 'Host code changed. Restart the web host, then reload.' : 'Jetstream web update ready. Drafts are kept.', event.type !== 'restart');
  }
  const web = {
    bar:null,
    ensure() {
      if (this.bar) return this.bar;
      const bar = document.createElement('div'); bar.id = 'web-update'; bar.setAttribute('role', 'status'); bar.hidden = true;
      const text = document.createElement('span'); const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Reload now';
      button.onclick = () => web.reload();
      bar.append(text, button); document.body.append(bar);
      this.bar = bar; this.text = text; this.button = button;
      return bar;
    },
    notice(message, reload, timeout = 0) {
      if (!document.body) return;
      this.ensure(); this.text.textContent = message; this.button.hidden = !reload; this.bar.hidden = false;
      clearTimeout(this.timer); if (timeout) this.timer = setTimeout(() => { this.bar.hidden = true; }, timeout);
    },
    state(value) { document.documentElement.dataset.webEvents = value; },
    async reload() {
      if (typeof pending !== 'undefined' && pending) return this.notice('Finish the active send before reloading.', true);
      await stash(false);
      location.reload();
    }
  };

  const zoomKey = 'jetstream.zoomPercent';
  let percent = 100;
  try {
    const saved = Number(localStorage.getItem(zoomKey));
    if (saved >= 50 && saved <= 200 && saved % 10 === 0) percent = saved;
  } catch {}
  document.documentElement.style.setProperty('--web-zoom', percent / 100);
  function changeZoom(step) {
    percent = step ? Math.max(50, Math.min(200, percent + step)) : 100;
    document.documentElement.style.setProperty('--web-zoom', percent / 100);
    try { localStorage.setItem(zoomKey, percent); } catch {}
    dispatch('zoom', {percent});
  }
  function mountZoom() {
    const group = document.createElement('div');
    group.id = 'web-zoom';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'App zoom');
    function button(text, label, step, key) {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = text;
      control.title = label + (apple ? ' · Ctrl ' + key : '');
      control.setAttribute('aria-label', label);
      control.onmousedown = event => event.preventDefault();
      control.onclick = () => changeZoom(step);
      group.append(control);
      return control;
    }
    const minus = button('−', 'Zoom out', -10, '−');
    const reset = button('', 'Reset zoom to 100%', 0, '0');
    const plus = button('+', 'Zoom in', 10, '=');
    function update() {
      minus.disabled = percent === 50;
      plus.disabled = percent === 200;
      reset.textContent = percent + '%';
      reset.setAttribute('aria-label', percent + '% · Reset zoom to 100%');
    }
    update();
    listeners.zoom.add(update);
    document.getElementById('workspace-message').append(group);
  }
  const physical = {Enter:'Enter', NumpadEnter:'Enter', BracketLeft:'[', BracketRight:']', Comma:',', Period:'.', Slash:'/', Semicolon:';', Quote:"'", Minus:'-', Equal:'=', Backquote:'`', Backslash:'\\', Space:' '};
  function physicalKey(event) {
    const letter = /^Key([A-Z])$/.exec(event.code)?.[1], digit = /^Digit([0-9])$/.exec(event.code)?.[1];
    return letter ? (event.shiftKey ? letter : letter.toLowerCase()) : digit ?? physical[event.code] ?? null;
  }
  function capture(event) {
    if (event.defaultPrevented || event.isComposing) return;
    if (apple && event.ctrlKey && !event.metaKey && !event.altKey && ['=', '+', '-', '0'].includes(event.key)) {
      event.preventDefault(); event.stopImmediatePropagation();
      changeZoom(event.key === '0' ? 0 : event.key === '-' ? -10 : 10);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.isTrusted && (event.keyCode === 229 || ['Unidentified', 'Process', 'Dead'].includes(event.key))) {
      const key = physicalKey(event);
      if (!key) return;
      event.preventDefault(); event.stopImmediatePropagation();
      event.target.dispatchEvent(new KeyboardEvent('keydown', {key, code:event.code, ctrlKey:event.ctrlKey, metaKey:event.metaKey, shiftKey:event.shiftKey, altKey:event.altKey, repeat:event.repeat, bubbles:true, cancelable:true, composed:true}));
      return;
    }
    if (event.ctrlKey && !event.metaKey && !event.altKey && (event.key === '[' || event.code === 'BracketLeft') && !event.target.closest?.('.cm-editor')) {
      event.preventDefault(); event.stopImmediatePropagation();
      event.target.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', code:'Escape', bubbles:true, cancelable:true, composed:true}));
    }
  }
  function guard(event) {
    if (event.isComposing) return;
    if (event.ctrlKey && !event.metaKey && !event.altKey && ['p', 's'].includes(event.key.toLowerCase())) event.preventDefault();
  }
  addEventListener('keydown', capture, true);
  if (location.hash === '#keys') {
    const rows = [];
    const panel = document.createElement('pre'); panel.id = 'web-keys'; panel.setAttribute('aria-hidden', 'true');
    const show = event => {
      const mods = ['ctrl', 'meta', 'alt', 'shift'].filter(name => event[name + 'Key']).join('+') || '-';
      const where = event.target.closest?.('#composer') ? 'reply' : event.target.closest?.('dialog') ? 'dialog' : event.target.closest?.('#navigator') ? 'tree' : event.target.closest?.('#conversation') ? 'chat' : 'page';
      rows.unshift((event.isTrusted ? '' : 'synthetic ') + 'key=' + JSON.stringify(event.key) + ' code=' + event.code + ' keyCode=' + event.keyCode + ' mods=' + mods + ' composing=' + event.isComposing + ' handled=' + event.defaultPrevented + ' in=' + where);
      rows.length = Math.min(rows.length, 10);
      panel.textContent = 'Key check (#keys) · newest first\n' + rows.join('\n');
      if (!panel.isConnected) document.body.append(panel);
    };
    addEventListener('keydown', event => setTimeout(() => show(event), 0), true);
  }
  addEventListener('keydown', guard);

  const copyText = async text => {
    if (typeof text !== 'string' || text.length > 200000) throw Error('Invalid clipboard text.');
    try { await navigator.clipboard.writeText(text); }
    catch {
      const area = document.createElement('textarea'); area.value = text; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;opacity:0';
      const focus = document.activeElement; document.body.append(area); area.select();
      const ok = document.execCommand('copy'); area.remove(); focus?.focus?.({preventScroll:true});
      if (!ok) throw Error('Clipboard access was blocked by the browser.');
    }
  };
  const openLink = async value => {
    let url;
    try { url = new URL(value); } catch { throw Error('Invalid link.'); }
    if (!['https:', 'http:', 'mailto:'].includes(url.protocol)) throw Error('Only web and mail links open.');
    if (!open(url.href, '_blank', 'noopener,noreferrer')) throw Error('The browser blocked the new tab. Allow pop-ups for Jetstream.');
  };
  const mediaInvoke = invoke('media');
  const media = async (id, fileId, action) => {
    const result = await mediaInvoke(id, fileId, action);
    if (action !== 'save') return result;
    const link = document.createElement('a'); link.href = result.download; link.download = result.name; document.body.append(link); link.click(); link.remove();
    return {saved:true};
  };
  const methods = ['workspaceConfig','saveWorkspaceConfig','workspace','models','createThread','keymaps','saveKeymaps','status','connect','setMode','forgetKey','projects','threads','messages','send','activity','stashDrafts','cancelMessages','referenceContext','stream','streamAck','zoomState','layoutState','saveLayout','threadReceipt','threadReadState','dev','conversationMetadata','userConfig','reloadConfig','saveConfig','openConfig','migrateToolActivity','providerInfo','creationOptions'];
  const surface = {...Object.fromEntries(methods.map(name => [name, invoke(name)])), copyText, openLink, media,
    zoomState:async () => ({percent}),
    provider:{...Object.fromEntries(Object.entries(providerMethods).map(([name, operation]) => [name, providerInvoke(operation)])), onStream:listen('stream')},
    onStream:listen('stream'), onConfig:listen('config'), onZoom:listen('zoom'), onDev:listen('dev'), web};
  Object.defineProperty(window, 'desk', {value:Object.freeze(surface), writable:false, configurable:false});
  function sendHint() {
    const button = document.getElementById('send');
    if (!button || typeof mappingLabel !== 'function') return;
    let label = '';
    try { label = mappingLabel('send'); } catch {}
    if (label) button.dataset.webHint = label; else delete button.dataset.webHint;
  }
  document.addEventListener('focusin', event => { if (event.target.closest?.('#composer')) sendHint(); });
  document.addEventListener('DOMContentLoaded', () => {
    mountZoom();
    const sidebar = document.getElementById('navigator');
    const projects = document.getElementById('projects');
    projects.setAttribute('aria-label', 'Project');
    const options = document.createElement('button');
    options.type = 'button';
    options.textContent = '⋯';
    options.title = 'Tree options, filters and quick jumps';
    options.setAttribute('aria-label', options.title);
    options.setAttribute('aria-expanded', 'false');
    options.setAttribute('aria-controls', 'tree-controls pins activity-links work-tree-button');
    options.onclick = () => {
      const expanded = sidebar.classList.toggle('tree-options-visible');
      options.setAttribute('aria-expanded', String(expanded));
      if (expanded) sidebar.scrollTop = 0;
      else {
        const row = sidebar.querySelector('#threads button[aria-current=true]') ?? sidebar.querySelector('#threads button');
        row?.focus({preventScroll:true});
        row?.scrollIntoView({block:'nearest'});
      }
    };
    document.getElementById('tree-winbar').replaceChildren(projects, options);
    const send = document.getElementById('send');
    if (send) new MutationObserver(sendHint).observe(send, {attributes:true, attributeFilter:['title']});
    const remember = document.getElementById('remember-key');
    if (remember) { remember.checked = false; remember.disabled = true; remember.parentElement.lastChild.textContent = ' Session only · the web host keeps the key in memory'; }
    const note = document.querySelector('#key-form > p');
    if (note) note.textContent = 'The web host validates the key and holds it in server memory for this session. It is never sent back to the browser or written to disk. Set CAPY_API_KEY on the host for a persistent Live connection.';
  });
})();
