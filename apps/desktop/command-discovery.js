(function(root) {
  const panel=document.createElement('aside');
  panel.id='command-prefix';
  panel.hidden=true;
  panel.setAttribute('aria-label','Key continuations');
  panel.setAttribute('aria-live','polite');
  document.body.append(panel);
  const entry=document.createElement('button');
  entry.id='command-entry';
  entry.type='button';
  entry.textContent='Commands';
  let entryOrigin=null;
  entry.onpointerdown=()=>{entryOrigin=document.activeElement;};
  entry.onclick=()=>{
    const previous=document.activeElement;
    if(previous===entry) {
      const target=entryOrigin?.isConnected && !['text','dialog'].includes(effectiveScope(entryOrigin).scope)?entryOrigin:newThread.active?newThread.editor.view.contentDOM:pane==='composer'?composer.view.contentDOM:$(pane==='navigator'?'navigator':'conversation');
      target.focus({preventScroll:true});
    }
    entryOrigin=null;
    showPicker('commands');
  };
  $('find').before(entry);
  const tab=document.createElement('button');
  tab.type='button';
  tab.dataset.picker='commands';
  tab.textContent='Commands';
  tab.onclick=()=>showPicker('commands');
  $('picker-tabs').append(tab);
  let timer;
  function hide() {clearTimeout(timer);panel.hidden=true;panel.replaceChildren();}
  function schedule(sequence) {
    hide();
    const snapshot=[...sequence], scope=effectiveScope().scope;
    timer=setTimeout(()=>{
      if(snapshot.join('\0')!==keySequence.join('\0') || effectiveScope().scope!==scope)return;
      const bindings=prefixContinuations(snapshot);
      if(!bindings.length)return;
      const heading=document.createElement('strong');
      heading.textContent=snapshot.map(displayKey).join(' ')+' · '+scope+' · Esc cancel';
      panel.append(heading);
      for(const group of Keymaps.continuationGroups(bindings,snapshot)) {
        const row=document.createElement('div'),key=document.createElement('kbd'),label=document.createElement('span');
        key.textContent=displayKey(group.key);
        const current=newThread.optionValue(bindings.find(b=>b.keys.length===snapshot.length+1&&b.keys[snapshot.length]===group.key)?.id);
        label.textContent=group.label+(current?' · '+current:'');
        row.append(key,label);panel.append(row);
      }
      panel.hidden=false;
    },Math.min(350,Math.floor(keyConfig.timeout/2)));
  }
  function refresh() {
    entry.title=Keymaps.actions.commands[0]+keyHint('commands');
    tab.title=entry.title;
  }
  root.CommandDiscovery={hide,schedule,refresh};
  document.addEventListener('focusin',hide);
  document.addEventListener('pointerdown',hide);
  refresh();
})(globalThis);
