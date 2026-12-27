(function(root) {
  const library = {
    tap:'Tap',
    flick:'Flick',
    bump:'Bump',
    'flashstep-1':'Flashstep 1',
    'flashstep-2':'Flashstep 2',
    'flashstep-3':'Flashstep 3',
    biwa:'Biwa',
    straight:'Kunai',
    chutter:'Chutter',
    lift:'Lift',
    settle:'Settle',
    chime:'Chime'
  };
  const actions = {
    mark:{label:'Mark a thread', description:'Add the open thread to Marks', sound:'tap'},
    markSwitch:{label:'Jump between threads', description:'Open a mark, or go back and forward in the view stack', sound:'flick'},
    jumpEnd:{label:'Nothing to jump to', description:'Go back or forward past the end of the view stack', sound:'bump'},
    menuOpen:{label:'Open a menu', description:'Pickers, the task board, ☰, ⋯ and right-click menus', sound:'lift'},
    menuClose:{label:'Close a menu', description:'Silent when your choice plays its own sound', sound:'settle'},
    notification:{label:'Notification', description:'With the banner when another chat finishes, fails or needs you', sound:'chime', overlap:true}
  };
  const menus = '#picker, #create-picker, #tree-menu, #workspace-actions, #chat-actions, #work-activity';
  const key = 'jetstream.sounds', volumeKey = 'jetstream.sound-volume';
  function parse(text) {
    try { const saved = JSON.parse(text || '{}'); return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}; }
    catch { return {}; }
  }
  function selected(choices, action) {
    const id = Object.hasOwn(choices, action) ? choices[action] : actions[action].sound;
    return Object.hasOwn(library, id ?? '') ? id : 'none';
  }
  function parseVolume(text) {
    const percent = /^\d{1,3}$/.test(text ?? '') ? Number(text) : 100;
    return percent <= 100 ? percent : 100;
  }
  const file = id => 'sounds/' + id + '.wav';
  const api = {library, actions, key, volumeKey, parse, parseVolume, selected, file};
  if (typeof module !== 'undefined') { module.exports = api; return; }

  const stored = () => { try { return parse(localStorage.getItem(key)); } catch { return {}; } };
  const storedVolume = () => { try { return parseVolume(localStorage.getItem(volumeKey)); } catch { return 100; } };
  const players = new Map(), gains = new Map();
  let choices = stored(), volume = storedVolume(), context;
  function cache(values) {
    const {volume:level, ...selections} = values;
    try {
      if (level === undefined) localStorage.removeItem(volumeKey); else localStorage.setItem(volumeKey, String(level));
      if (Object.keys(selections).length) localStorage.setItem(key, JSON.stringify(selections)); else localStorage.removeItem(key);
    } catch {}
  }
  function setLevel(player) {
    const level = volume / 100;
    player.volume = level;
    if (player.volume !== level && !gains.has(player)) {
      context ??= new AudioContext();
      const gain = context.createGain();
      context.createMediaElementSource(player).connect(gain).connect(context.destination);
      gains.set(player, gain);
    }
    if (!gains.has(player)) return;
    gains.get(player).gain.value = level;
    if (context.state !== 'running') context.resume();
  }
  async function playSound(id, name = id) {
    if (id === 'none') return;
    if (!players.has(name)) players.set(name, new Audio(file(id)));
    const player = players.get(name);
    setLevel(player);
    player.currentTime = 0;
    try { await player.play(); }
    catch (error) { if (error.name !== 'AbortError') throw error; }
  }
  const openMenus = new Set();
  let closing, pressing = false, closeWaiting = false;
  api.play = action => {
    const id = selected(choices, action), warn = error => console.warn('Sound effect: ' + error.message);
    if (actions[action].overlap) { playSound(id, action + ' ' + id).catch(warn); return; }
    if (id !== 'none' || action === 'menuOpen') { closing?.pause(); closing = null; closeWaiting = false; }
    playSound(id).catch(warn);
    if (action === 'menuClose') closing = players.get(id);
  };
  root.Sounds = api;

  function playClose() { if (closeWaiting) { closeWaiting = false; api.play('menuClose'); } }
  function menuChanged(menu, open) {
    if (!menu.matches(menus) || open === openMenus.has(menu)) return;
    if (open) { openMenus.add(menu); api.play('menuOpen'); return; }
    openMenus.delete(menu);
    if (openMenus.size) return;
    closeWaiting = true;
    if (!pressing) queueMicrotask(playClose);
  }
  document.addEventListener('beforetoggle', event => menuChanged(event.target, event.newState === 'open'), true);
  new MutationObserver(records => { for (const {target} of records) menuChanged(target, target.open); })
    .observe(document.body, {subtree:true, attributes:true, attributeFilter:['open']});
  window.addEventListener('pointerdown', event => { pressing = Boolean(event.target.closest('button, summary')); }, true);
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => {
    pressing = false;
    if (closeWaiting) setTimeout(playClose);
  }, true);

  const status = document.getElementById('sound-status');
  const slider = document.getElementById('sound-volume'), level = document.getElementById('sound-volume-level');
  const showVolume = () => { slider.value = volume; level.textContent = volume + '%'; slider.setAttribute('aria-valuetext', volume + '%'); };
  slider.oninput = () => { volume = Number(slider.value); showVolume(); };
  slider.onchange = () => {
    cache({...choices, volume});
    savePreference('sounds', 'volume', volume);
    const sample = Object.keys(actions).map(action => selected(choices, action)).find(id => id !== 'none') ?? 'tap';
    playSound(sample).catch(error => { status.textContent = 'Could not play this sound: ' + error.message; });
  };
  showVolume();
  const rows = Object.entries(actions).map(([action, {label, description}]) => {
    const row = document.createElement('div'), name = document.createElement('label'), detail = document.createElement('small');
    const select = document.createElement('select'), preview = document.createElement('button');
    row.className = 'sound-row';
    select.id = 'sound-' + action; name.htmlFor = select.id; name.textContent = label; detail.textContent = description; name.append(detail);
    select.append(new Option('None', 'none'), ...Object.entries(library).map(([id, title]) => new Option(title, id)));
    preview.type = 'button'; preview.textContent = 'Preview'; preview.setAttribute('aria-label', 'Preview sound: ' + label);
    const render = () => { select.value = selected(choices, action); preview.disabled = select.value === 'none'; };
    select.onchange = () => {
      choices = {...choices, [action]:select.value};
      cache({...api.stored(), ...choices});
      savePreference('sounds', action, select.value);
      render();
    };
    preview.onclick = () => playSound(select.value).catch(error => { status.textContent = 'Could not play this sound: ' + error.message; });
    row.append(name, select, preview); render();
    document.getElementById('sound-actions').append(row);
    return render;
  });
  api.stored = () => {
    let level = null;
    try { level = localStorage.getItem(volumeKey); } catch {}
    return {...stored(), ...(level === null ? {} : {volume:parseVolume(level)})};
  };
  api.apply = values => {
    cache(values);
    ({volume = 100, ...choices} = values);
    showVolume();
    for (const render of rows) render();
  };
  api.status = text => { status.textContent = text; };
})(globalThis);
