(() => {
  const key = 'jetstream.theme';
  const fontKey = 'jetstream.font';
  const chatLayoutKey = 'jetstream.chatLayout';
  const lineHeightKey = 'jetstream.lineHeight';
  const letterSpacingKey = 'jetstream.letterSpacing';
  const readerLimitKey = 'jetstream.limitReaderWidth';
  const readerWidthKey = 'jetstream.readerWidth';
  const spinnerKey = 'jetstream.workingSpinner';
  const keys = {theme:key, font:fontKey, chatLayout:chatLayoutKey, dimHistory:'jetstream.dimHistory', lineHeight:lineHeightKey, letterSpacing:letterSpacingKey, limitReaderWidth:readerLimitKey, readerWidth:readerWidthKey, workingSpinner:spinnerKey};
  function store(setting, value) {
    try { if (value === undefined) localStorage.removeItem(keys[setting]); else localStorage.setItem(keys[setting], value); } catch {}
  }
  function save(setting, value) {
    if (Preferences.appearance[setting].min) value = Number(value);
    store(setting, value);
    shown[setting] = String(value);
    savePreference('appearance', setting, value);
  }
  const {themes, fonts, chatLayouts, letterSpacings} = Preferences;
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
    save('limitReaderWidth', on);
    say(on ? 'Reader width: up to ' + document.getElementById('reader-width-level').textContent + ' characters' : 'Reader width: full', 3000);
  };
  function applyFont(value) {
    root.dataset.font = fonts.some(([id]) => id === value) ? value : Preferences.appearance.font.fallback;
    const radio = document.querySelector(`#font-options input[value="${root.dataset.font}"]`);
    if (radio) radio.checked = true;
    const family = getComputedStyle(root).getPropertyValue('--ui-font');
    document.fonts.load(`14px ${family}`).catch(() => {}).then(() => window.dispatchEvent(new Event('ui-font-change')));
  }
  function applyChatLayout(value) {
    const id = chatLayouts.some(([id]) => id === value) ? value : Preferences.appearance.chatLayout.fallback;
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
    save('chatLayout', id);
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
  const appliers = {theme:apply, font:applyFont, chatLayout:applyChatLayout, lineHeight:applyLineHeight, letterSpacing:applyLetterSpacing, limitReaderWidth:applyReaderLimit, readerWidth:applyReaderWidth};
  const shown = {};
  window.Appearance = {
    stored() {
      const values = {};
      for (const [setting, name] of Object.entries(keys)) {
        let text = null;
        try { text = localStorage.getItem(name); } catch {}
        if (text === null) continue;
        const field = Preferences.appearance[setting];
        values[setting] = typeof field.fallback === 'boolean' ? text === 'true' : field.min ? Number(text) : text;
      }
      return Preferences.valid(values);
    },
    apply(values) {
      for (const setting of Object.keys(keys)) {
        store(setting, values[setting]);
        const value = values[setting] === undefined ? null : String(values[setting]);
        if (Object.hasOwn(shown, setting) && shown[setting] === value) continue;
        shown[setting] = value;
        appliers[setting]?.(value);
      }
    },
    status(text) { document.getElementById('theme-storage').textContent = text; }
  };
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
    appliers.workingSpinner = applySpinner;
    for (const radio of spinners) {
      radio.onchange = () => {
        applySpinner(radio.value);
        save('workingSpinner', radio.value);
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
        save('theme', id);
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
        save('font', id);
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
        save('letterSpacing', id);
      };
      document.getElementById('letter-spacing-options').append(label);
    }
    const lineHeight = document.getElementById('line-height');
    lineHeight.oninput = () => applyLineHeight(lineHeight.value);
    lineHeight.onchange = () => save('lineHeight', lineHeight.value);
    try { applyLineHeight(localStorage.getItem(lineHeightKey)); } catch { applyLineHeight(null); }
    const dimHistory = document.getElementById('dim-history');
    function applyDimHistory(value) {
      dimHistory.checked = value === 'true';
      root.toggleAttribute('data-dim-history', dimHistory.checked);
    }
    appliers.dimHistory = applyDimHistory;
    try { applyDimHistory(localStorage.getItem(keys.dimHistory)); } catch { applyDimHistory(null); }
    dimHistory.onchange = () => {
      applyDimHistory(String(dimHistory.checked));
      save('dimHistory', dimHistory.checked);
    };
    const limitReader = document.getElementById('limit-reader');
    limitReader.onchange = () => {
      applyReaderLimit(String(limitReader.checked));
      save('limitReaderWidth', limitReader.checked);
    };
    const readerWidth = document.getElementById('reader-width');
    readerWidth.oninput = () => applyReaderWidth(readerWidth.value);
    readerWidth.onchange = () => save('readerWidth', readerWidth.value);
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
        save('chatLayout', id);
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
    for (const [id, target] of [['settings-keymaps','keymaps-button'], ['settings-help','help'], ['settings-edit-file','edit-config']]) {
      document.getElementById(id).onclick = () => {
        dialog.close();
        document.getElementById(target).click();
      };
    }
  });
})();
