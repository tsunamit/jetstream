(() => {
  const key = 'jetstream.theme';
  const spinnerKey = 'jetstream.workingSpinner';
  function save(name, value) {
    try { localStorage.setItem(name, value); }
    catch { document.getElementById('theme-storage').textContent = 'Storage unavailable. Changes apply to this tab only.'; }
  }
  const themes = [
    ['deep-orbit', 'Deep Orbit', 'Electric blue · Black'],
    ['orbit', 'Orbit', 'Electric blue · Obsidian'],
    ['light-orbit', 'Light Orbit', 'Electric blue · Slate'],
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
  try { apply(localStorage.getItem(key)); } catch { apply(null); }
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  document.addEventListener('DOMContentLoaded', () => {
    const dialog = document.getElementById('app-settings');
    const options = document.getElementById('theme-options');
    const spinners = document.querySelectorAll('#spinner-options input');
    function applySpinner(value) {
      const style = value === 'wingtip' ? value : 'full-square';
      for (const radio of spinners) radio.checked = radio.value === style;
      WorkingSpinner.setStyle(style);
    }
    try { applySpinner(localStorage.getItem(spinnerKey)); } catch { applySpinner(null); }
    window.addEventListener('storage', event => {
      if (event.key === spinnerKey || event.key === null) applySpinner(event.newValue);
    });
    for (const radio of spinners) {
      radio.onchange = () => {
        applySpinner(radio.value);
        save(spinnerKey, radio.value);
      };
    }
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
      for (const radio of spinners) WorkingSpinner.mount(radio.parentElement.querySelector('.work-indicator'), radio.value, radio.value);
      options.querySelector(':checked').focus();
    };
    dialog.addEventListener('close', () => {
      for (const icon of document.querySelectorAll('#spinner-options .work-indicator')) WorkingSpinner.unmount(icon);
    });
    document.getElementById('close-settings').onclick = () => dialog.close();
    for (const [id, target] of [['settings-keymaps','keymaps-button'], ['settings-help','help']]) {
      document.getElementById(id).onclick = () => {
        dialog.close();
        document.getElementById(target).click();
      };
    }
  });
})();
