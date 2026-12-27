(function () {
  const windows = ['navigator', 'conversation', 'composer'];
  const aliases = {tree:'navigator', chat:'conversation', reply:'composer'};
  const byId = id => document.getElementById(id);
  function render() {
    const active = document.activeElement;
    const region = active?.closest('#navigator, #conversation, #composer, [data-workspace-pane]');
    const dialog = active?.closest('dialog[open]');
    for (const name of windows) byId(name).classList.toggle('workspace-active', !dialog && region?.id === name);
    for (const node of document.querySelectorAll('[data-workspace-pane]')) node.classList.toggle('workspace-active', !dialog && region === node);
    document.body.dataset.workspaceWindow = dialog?.id || region?.dataset.workspacePane || region?.id || '';
    byId('reply-buffer-mode').textContent = typeof composer === 'undefined' ? '' : composer.mode().toUpperCase();
    byId('reply-buffer-state').textContent = byId('draft').value ? '[+] unsent' : '[empty]';
    if (window.matchMedia?.('(max-width:600px)').matches) {
      byId('toggle-sidebar').setAttribute('aria-expanded', String(region?.id === 'navigator' && !dialog));
    }
  }
  function setWindow(name) {
    const target = aliases[name] || name;
    if (!windows.includes(target)) return false;
    render();
    return document.body.dataset.workspaceWindow === target;
  }
  function announce(text, level = 'info') {
    byId('notice').textContent = String(text ?? '');
    byId('workspace-message').dataset.level = ['error', 'warn', 'info'].includes(level) ? level : 'info';
  }
  let toastTimer = null;
  function toast(text) {
    const node = byId('toast');
    clearTimeout(toastTimer);
    if (!node.matches(':popover-open')) node.showPopover();
    node.textContent = text;
    toastTimer = setTimeout(() => node.hidePopover(), 1800);
  }
  window.WorkspaceShell = Object.freeze({setWindow, announce, toast});
  const conversationSummary = byId('chat-actions').querySelector('summary');
  conversationSummary.setAttribute('aria-label', 'Conversation actions');
  document.addEventListener('focusin', render);
  document.addEventListener('focusout', () => queueMicrotask(render));
  for (const event of ['input', 'select', 'editor-mode-change', 'editor-context-change']) byId('draft').addEventListener(event, render);
  new MutationObserver(render).observe(byId('statusline'), {childList:true, subtree:true, characterData:true});
  new MutationObserver(() => {
    if (!byId('notice').textContent) delete byId('workspace-message').dataset.level;
  }).observe(byId('notice'), {childList:true, characterData:true, subtree:true});
  for (const details of [byId('workspace-actions'), byId('chat-actions')]) {
    details.open = false;
    details.addEventListener('focusout', event => {
      if (event.relatedTarget && !details.contains(event.relatedTarget)) details.open = false;
    });
    details.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !details.open) return;
      event.preventDefault();
      event.stopPropagation();
      details.open = false;
      details.querySelector('summary').focus();
    });
  }
  const menu = byId('workspace-actions');
  let menuOrigin = null;
  menu.addEventListener('pointerdown', () => { if (!menu.open) menuOrigin = document.activeElement; }, true);
  menu.addEventListener('click', event => {
    if (!menu.open || !event.target.closest('.actions button')) return;
    const usable = menuOrigin?.isConnected && menuOrigin !== document.body && !menu.contains(menuOrigin);
    (usable ? menuOrigin : byId('navigator')).focus({preventScroll:true});
    menuOrigin = null;
    menu.open = false;
  }, true);
  window.addEventListener('resize', () => {
    byId('workspace-actions').open = false;
    byId('chat-actions').open = false;
    render();
  });
  byId('toggle-sidebar').addEventListener('click', event => {
    if (!matchMedia('(max-width:600px)').matches) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    toggleSidebar(!byId('navigator').contains(document.activeElement), true);
  }, true);
  render();
})();
