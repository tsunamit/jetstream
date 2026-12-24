(() => {
  const key = 'jetstream.theme';
  const fontKey = 'jetstream.font';
  const themes = [
    ['orbit', 'Orbit', 'Electric blue · OLED'],
    ['oled', 'OLED', 'Mint · True black'],
    ['tokyo-night', 'Tokyo Night', 'Blue · Midnight'],
    ['classic', 'Classic', 'Sage · Charcoal']
  ];
  const root = document.documentElement;
  function apply(value) {
    root.dataset.theme = themes.some(([id]) => id === value) ? value : 'orbit';
    const radio = document.querySelector(`#theme-options input[value="${root.dataset.theme}"]`);
    if (radio) radio.checked = true;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--hl-normal').trim();
  }
  function saved(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, value); }
    catch { document.getElementById('theme-storage').textContent = 'Storage unavailable. Changes apply to this tab only.'; }
  }
  apply(saved(key));
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  document.addEventListener('DOMContentLoaded', () => {
    const dialog = document.getElementById('app-settings');
    const font = document.getElementById('ui-font');
    const status = document.getElementById('font-status');
    const variants = new Map([
      ['iosevka', {weights:[400, 500, 600], description:'Tree: 15px Medium · Chat: 16px Regular'}],
      ['jetbrains-light', {weights:[325, 500, 600], description:'Tree: 14px Medium · Chat: 15px Light'}]
    ]);
    if (root.classList.contains('web-host')) font.options[0].textContent = 'JetBrains Mono';
    async function chooseFont(value, persist = false) {
      const variant = variants.get(value);
      font.value = variant ? value : 'default';
      status.textContent = '';
      if (variant) {
        const family = font.selectedOptions[0].textContent;
        status.textContent = `Loading ${family}…`;
        try {
          const faces = await Promise.all(variant.weights.map(weight => document.fonts.load(`${weight} 16px "${family}"`, 'AaĀ')));
          if (faces.some(matches => !matches.length)) throw Error('Missing font');
        } catch {
          if (font.value !== value) return;
          font.value = 'default';
          root.dataset.font = 'default';
          status.textContent = `${family} could not load. Using the default font.`;
          return;
        }
        if (font.value !== value) return;
        status.textContent = variant.description;
      }
      root.dataset.font = font.value;
      if (persist) save(fontKey, font.value);
    }
    font.onchange = () => chooseFont(font.value, true);
    window.addEventListener('storage', event => {
      if (event.key === fontKey || event.key === null) chooseFont(event.newValue);
    });
    chooseFont(saved(fontKey));
    const options = document.getElementById('theme-options');
    for (const [id, name, description] of themes) {
      const label = document.createElement('label');
      label.dataset.theme = id;
      label.innerHTML = `<input type="radio" name="theme" value="${id}">
        <span><strong>${name}</strong><small>${description}</small></span>
        <span class="palette" aria-hidden="true"><i></i><i></i><i></i></span>`;
      const radio = label.querySelector('input');
      radio.checked = id === root.dataset.theme;
      radio.onchange = () => {
        apply(id);
        save(key, id);
      };
      options.append(label);
    }
    document.getElementById('open-settings').onclick = () => {
      dialog.showModal();
      options.querySelector(':checked').focus();
    };
    document.getElementById('close-settings').onclick = () => dialog.close();
    for (const [id, target] of [['settings-keymaps','keymaps-button'], ['settings-help','help']]) {
      document.getElementById(id).onclick = () => {
        dialog.close();
        document.getElementById(target).click();
      };
    }
  });
})();
