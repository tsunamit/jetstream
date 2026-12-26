(function(root) {
  const library = {
    tap:'Tap',
    flick:'Flick',
    'flashstep-1':'Flashstep 1',
    'flashstep-2':'Flashstep 2',
    'flashstep-3':'Flashstep 3',
    biwa:'Biwa',
    straight:'Straight'
  };
  const actions = {
    mark:{label:'Mark a thread', description:'Add the open thread to Marks', sound:'tap'},
    markSwitch:{label:'Switch to a mark', description:'Jump to a marked thread', sound:'flick'}
  };
  const key = 'jetstream.sounds';
  function parse(text) {
    try { const saved = JSON.parse(text || '{}'); return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}; }
    catch { return {}; }
  }
  function selected(choices, action) {
    const id = Object.hasOwn(choices, action) ? choices[action] : actions[action].sound;
    return Object.hasOwn(library, id ?? '') ? id : 'none';
  }
  const file = id => 'sounds/' + id + '.wav';
  const api = {library, actions, key, parse, selected, file};
  if (typeof module !== 'undefined') { module.exports = api; return; }

  const stored = () => { try { return parse(localStorage.getItem(key)); } catch { return {}; } };
  const players = new Map();
  let choices = stored();
  async function playSound(id) {
    if (id === 'none') return;
    if (!players.has(id)) players.set(id, new Audio(file(id)));
    const player = players.get(id);
    player.currentTime = 0;
    try { await player.play(); }
    catch (error) { if (error.name !== 'AbortError') throw error; }
  }
  api.play = action => { playSound(selected(choices, action)).catch(error => console.warn('Sound effect: ' + error.message)); };
  root.Sounds = api;

  const status = document.getElementById('sound-status');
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
      try { localStorage.setItem(key, JSON.stringify(choices)); }
      catch { status.textContent = 'Storage unavailable. Sounds apply to this tab only.'; }
      render();
    };
    preview.onclick = () => playSound(select.value).catch(error => { status.textContent = 'Could not play this sound: ' + error.message; });
    row.append(name, select, preview); render();
    document.getElementById('sound-actions').append(row);
    return render;
  });
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    choices = parse(event.newValue);
    for (const render of rows) render();
  });
})(globalThis);
