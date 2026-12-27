(() => {
  const key = 'jetstream.theme';
  const fontKey = 'jetstream.font';
  const chatLayoutKey = 'jetstream.chatLayout';
  const lineHeightKey = 'jetstream.lineHeight';
  const letterSpacingKey = 'jetstream.letterSpacing';
  const readerLimitKey = 'jetstream.limitReaderWidth';
  const readerWidthKey = 'jetstream.readerWidth';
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
  const fonts = [
    ['jetbrains-mono', 'JetBrains Mono', 'Wide · Tall lowercase'],
    ['iosevka-term', 'Iosevka Term', 'Narrow · More text per line'],
    ['iosevka-roomy', 'Iosevka Roomy', 'Iosevka · More room per letter'],
    ['system', 'System', 'Default on this device']
  ];
  const chatLayouts = [
    ['compact', 'Compact', 'Dense rows with names in a side column'],
    ['bubbles', 'Bubbles', 'Yours on the right, replies on the left'],
    ['cards', 'Cards', 'A box for each message, work in between'],
    ['page', 'Page', 'Yours as headings, replies as body text']
  ];
  const letterSpacings = [
    ['narrow', 'Narrow', 'Closer together'],
    ['standard', 'Standard', 'As drawn'],
    ['wide', 'Wide', 'More room']
  ];
  const root = document.documentElement;
  function respace(update) {
    if (window.ConversationBuffer) ConversationBuffer.relayout(update); else update();
    window.dispatchEvent(new Event('ui-font-change'));
  }
  function applyLineHeight(value) {
    const percent = value && Number(value) >= 80 && Number(value) <= 140 ? Number(value) : 100;
    respace(() => root.style.setProperty('--line-scale', percent / 100));
    const slider = document.getElementById('line-height');
    if (!slider) return;
    slider.value = percent;
    document.getElementById('line-height-level').textContent = percent + '%';
  }
  function applyLetterSpacing(value) {
    const id = letterSpacings.some(([id]) => id === value) ? value : 'standard';
    respace(() => { root.dataset.letterSpacing = id; });
    const radio = document.querySelector(`#letter-spacing-options input[value="${id}"]`);
    if (radio) radio.checked = true;
  }
  function applyReaderLimit(value) {
    const on = value !== 'false';
    respace(() => root.toggleAttribute('data-limit-reader', on));
    const checkbox = document.getElementById('limit-reader');
    if (!checkbox) return;
    checkbox.checked = on;
    document.getElementById('reader-width').disabled = !on;
  }
  function applyReaderWidth(value) {
    const columns = value && Number(value) >= 60 && Number(value) <= 160 ? Number(value) : 100;
    respace(() => root.style.setProperty('--reader-width', columns + 'ch'));
    const slider = document.getElementById('reader-width');
    if (!slider) return;
    slider.value = columns;
    document.getElementById('reader-width-level').textContent = columns;
  }
  window.toggleReaderWidth = () => {
    const on = !root.hasAttribute('data-limit-reader');
    applyReaderLimit(String(on));
    save(readerLimitKey, on);
    say(on ? 'Reader width: up to ' + document.getElementById('reader-width').value + ' characters' : 'Reader width: full', 3000);
  };
  const defaultFont = root.classList.contains('web-host') ? 'jetbrains-mono' : 'system';
  function applyFont(value) {
    root.dataset.font = fonts.some(([id]) => id === value) ? value : defaultFont;
    const radio = document.querySelector(`#font-options input[value="${root.dataset.font}"]`);
    if (radio) radio.checked = true;
    const family = getComputedStyle(root).getPropertyValue('--ui-font');
    document.fonts.load(`14px ${family}`).catch(() => {}).then(() => window.dispatchEvent(new Event('ui-font-change')));
  }
  function applyChatLayout(value) {
    const id = chatLayouts.some(([id]) => id === value) ? value : 'compact';
    if (root.dataset.chatLayout === id) return;
    const update = () => { root.dataset.chatLayout = id; };
    if (window.ConversationBuffer) ConversationBuffer.relayout(update); else update();
    const radio = document.querySelector(`#chat-layout-options input[value="${id}"]`);
    if (radio) radio.checked = true;
  }
  window.nextChatLayout = () => {
    const at = chatLayouts.findIndex(([id]) => id === root.dataset.chatLayout);
    const [id, name] = chatLayouts[(at + 1) % chatLayouts.length];
    applyChatLayout(id);
    save(chatLayoutKey, id);
    say('Chat layout: ' + name, 3000);
  };
  function apply(value) {
    root.dataset.theme = themes.some(([id]) => id === value) ? value : 'orbit';
    const radio = document.querySelector(`#theme-options input[value="${root.dataset.theme}"]`);
    if (radio) radio.checked = true;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--hl-normal').trim();
  }
  try { apply(localStorage.getItem(key)); } catch { apply(null); }
  try { applyFont(localStorage.getItem(fontKey)); } catch { applyFont(null); }
  try { applyChatLayout(localStorage.getItem(chatLayoutKey)); } catch { applyChatLayout(null); }
  try { applyLineHeight(localStorage.getItem(lineHeightKey)); } catch { applyLineHeight(null); }
  try { applyLetterSpacing(localStorage.getItem(letterSpacingKey)); } catch { applyLetterSpacing(null); }
  try { applyReaderLimit(localStorage.getItem(readerLimitKey)); } catch { applyReaderLimit(null); }
  try { applyReaderWidth(localStorage.getItem(readerWidthKey)); } catch { applyReaderWidth(null); }
  window.addEventListener('storage', event => {
    if (event.key === readerLimitKey || event.key === null) applyReaderLimit(event.newValue);
    if (event.key === readerWidthKey || event.key === null) applyReaderWidth(event.newValue);
    if (event.key === lineHeightKey || event.key === null) applyLineHeight(event.newValue);
    if (event.key === letterSpacingKey || event.key === null) applyLetterSpacing(event.newValue);
    if (event.key === fontKey || event.key === null) applyFont(event.newValue);
    if (event.key === key || event.key === null) apply(event.newValue);
    if (event.key === chatLayoutKey || event.key === null) applyChatLayout(event.newValue);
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
    for (const [id, name, description] of fonts) {
      const label = document.createElement('label');
      label.innerHTML = `<input type="radio" name="font" value="${id}">
        <span data-font="${id}"><strong>${name}</strong><small>${description}</small></span>`;
      const radio = label.querySelector('input');
      radio.checked = id === root.dataset.font;
      radio.onchange = () => {
        applyFont(id);
        save(fontKey, id);
      };
      document.getElementById('font-options').append(label);
    }
    for (const [id, name, description] of letterSpacings) {
      const label = document.createElement('label');
      label.innerHTML = `<input type="radio" name="letter-spacing" value="${id}">
        <span data-letter-spacing="${id}"><strong>${name}</strong><small>${description}</small></span>`;
      const radio = label.querySelector('input');
      radio.checked = id === root.dataset.letterSpacing;
      radio.onchange = () => {
        applyLetterSpacing(id);
        save(letterSpacingKey, id);
      };
      document.getElementById('letter-spacing-options').append(label);
    }
    const lineHeight = document.getElementById('line-height');
    lineHeight.oninput = () => applyLineHeight(lineHeight.value);
    lineHeight.onchange = () => save(lineHeightKey, lineHeight.value);
    try { applyLineHeight(localStorage.getItem(lineHeightKey)); } catch { applyLineHeight(null); }
    const limitReader = document.getElementById('limit-reader');
    limitReader.onchange = () => {
      applyReaderLimit(String(limitReader.checked));
      save(readerLimitKey, limitReader.checked);
    };
    const readerWidth = document.getElementById('reader-width');
    readerWidth.oninput = () => applyReaderWidth(readerWidth.value);
    readerWidth.onchange = () => save(readerWidthKey, readerWidth.value);
    try { applyReaderLimit(localStorage.getItem(readerLimitKey)); } catch { applyReaderLimit(null); }
    try { applyReaderWidth(localStorage.getItem(readerWidthKey)); } catch { applyReaderWidth(null); }
    for (const [id, name, description] of chatLayouts) {
      const label = document.createElement('label');
      label.innerHTML = `<input type="radio" name="chat-layout" value="${id}">
        <span><strong>${name}</strong><small>${description}</small></span>`;
      const radio = label.querySelector('input');
      radio.checked = id === root.dataset.chatLayout;
      radio.onchange = () => {
        applyChatLayout(id);
        save(chatLayoutKey, id);
      };
      document.getElementById('chat-layout-options').append(label);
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
