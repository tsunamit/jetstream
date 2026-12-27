(function(root){
  const node=(tag,cls,text)=>{const element=document.createElement(tag);if(cls)element.className=cls;if(text!==undefined)element.textContent=text;return element;};
  class AttentionList {
    constructor({snapshot,preview,open,refresh,onClose}){
      Object.assign(this,{snapshot,preview,openContext:open,refresh,onClose,lens:'needs',items:[],index:0,label:'attention'});
      this.element=node('section');this.element.id='attention-list';this.element.hidden=true;this.element.dataset.workspacePane='attention';this.element.setAttribute('aria-label','Attention locations');
      const header=node('header','attention-winbar workspace-winbar');
      header.append(node('strong','','attention / locations'));
      this.tabs=node('nav');this.tabs.setAttribute('aria-label','Attention lenses');
      for(const [lens,label] of Object.entries(ActivityState.lenses)){
        const button=node('button','',label);button.type='button';button.onclick=()=>this.setLens(lens);button.dataset.lens=lens;this.tabs.append(button);
      }
      const refreshButton=node('button','','Refresh');refreshButton.type='button';refreshButton.onclick=()=>this.refresh();
      const close=node('button','','Close');close.type='button';close.onclick=()=>this.close(true);
      header.append(this.tabs,refreshButton,close);
      this.health=node('div','attention-health');this.health.setAttribute('role','status');
      const layout=node('div','attention-layout');
      this.board=node('div');this.board.id='attention-board';this.board.tabIndex=0;this.board.setAttribute('role','listbox');this.board.setAttribute('aria-label','Attention locations · j/k select, Enter open');
      this.detail=node('aside','attention-preview');this.detail.tabIndex=0;this.detail.setAttribute('aria-label','Attention preview');
      this.detailTitle=node('strong');this.detailMeta=node('div');this.detailText=node('p');this.detailNote=node('p');
      this.detail.append(this.detailTitle,this.detailMeta,this.detailText,this.detailNote);layout.append(this.board,this.detail);
      const footer=this.footer=node('footer');this.hints();
      this.element.append(header,this.health,layout,footer);
      this.keyHandler=event=>{
        if(!this.containsFocus()||event.isComposing||event.defaultPrevented)return;
        if(event.key==='Escape'&&!event.shiftKey){event.preventDefault();event.stopImmediatePropagation();this.close(true);return;}
        if(event.target!==this.board)return;
        const action=viewKey(event,['attentionList']);
        if(!action){
          if(event.key.length===1&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey){event.preventDefault();event.stopImmediatePropagation();}
          return;
        }
        event.preventDefault();event.stopImmediatePropagation();
        const scroll={attentionScrollLeft:-160,attentionScrollRight:160}[action],lens={attentionPreviousLens:-1,attentionNextLens:1}[action];
        const index={attentionFirst:0,attentionLast:this.items.length-1,attentionDown:this.index+1,attentionUp:this.index-1}[action];
        if(scroll)this.board.scrollLeft+=scroll;
        else if(lens){const lenses=Object.keys(ActivityState.lenses);this.setLens(lenses[Math.max(0,Math.min(lenses.length-1,lenses.indexOf(this.lens)+lens))]);}
        else if(index!==undefined){this.index=index;this.render(false,true);}
        else if(action==='attentionOpen'&&!event.repeat)this.commit();
      };
      window.addEventListener('keydown',this.keyHandler,true);
    }
    hints(){this.footer.textContent=[viewHint([[['attentionDown','attentionUp'],'rows'],[['attentionPreviousLens','attentionNextLens'],'lenses'],[['attentionScrollLeft','attentionScrollRight'],'fields'],[['attentionOpen'],'open']]),'Esc restore origin'].filter(Boolean).join(' · ');}
    containsFocus(){return !this.element.hidden&&this.element.contains(document.activeElement);}
    focus(){this.board.focus({preventScroll:true});}
    show(lens='needs',host=document.body){
      this.lens=Object.hasOwn(ActivityState.lenses,lens)?lens:'needs';
      if(this.element.parentElement!==host)host.append(this.element);
      this.element.classList.toggle('attention-docked',host!==document.body);
      this.element.hidden=false;document.body.classList.toggle('attention-open',host===document.body);this.index=0;this.render(false,true);this.focus();
    }
    setLens(lens){this.lens=lens;this.index=0;this.render(false,true);this.focus();}
    render(preserve=true,reveal=false){
      if(this.element.hidden)return;
      const previous=preserve?this.items[this.index]?.id:null,scroll=this.board.scrollTop;
      const snapshot=this.snapshot(this.lens);this.items=snapshot.items;
      if(previous){const index=this.items.findIndex(item=>item.id===previous);if(index>=0)this.index=index;}
      this.index=Math.max(0,Math.min(this.index,this.items.length-1));
      for(const button of this.tabs.children)button.setAttribute('aria-pressed',String(button.dataset.lens===this.lens));
      this.health.textContent=snapshot.health;
      this.board.replaceChildren();
      for(const [index,item] of this.items.entries()){
        const row=node('div','attention-row');row.id='attention-option-'+index;row.setAttribute('role','option');row.setAttribute('aria-selected',String(index===this.index));row.dataset.id=item.id;
        row.append(node('span','attention-number',String(index+1).padStart(2,'0')),node('span','attention-state',`${item.stale?'stale / ':''}${item.state}`),node('span','attention-title',item.title),node('span','attention-location',item.location),node('span','attention-source',item.source));
        row.title=[item.source,item.state,item.location,item.title].join(' · ');row.onclick=()=>{this.index=index;this.render(false);this.commit();};this.board.append(row);
      }
      const item=this.items[this.index];
      if(!item)this.board.append(node('p','attention-empty',this.lens==='recent'?'No local replies or settled turns observed this session. This is not server history.':this.lens==='needs'?'No explicit asks reported in the available snapshot. Unknown is not clear.':'No matching contexts in the available snapshot.'));
      this.detailTitle.textContent=item?.title||ActivityState.lenses[this.lens];
      this.detailMeta.textContent=item?[item.source,item.state,item.location,item.stale?'stale snapshot':null].filter(Boolean).join(' · '):'No selection';
      this.detailText.textContent=item?this.preview(item):'Change lens to inspect other contexts.';
      this.detailNote.textContent='Preview only. Enter/click opens the conversation; never approves, retries or sends. Recent is local session evidence, not task completion.';
      this.board.scrollTop=scroll;
      if(item){this.board.setAttribute('aria-activedescendant','attention-option-'+this.index);if(reveal)document.getElementById('attention-option-'+this.index)?.scrollIntoView({block:'nearest'});}
      else this.board.removeAttribute('aria-activedescendant');
    }
    commit(){const item=this.items[this.index];if(!item)return;this.close(false);this.openContext(item);}
    close(restore=true){if(this.element.hidden)return;this.element.hidden=true;document.body.classList.remove('attention-open');this.onClose(restore);}
    destroy(){this.close(false);window.removeEventListener('keydown',this.keyHandler,true);this.element.remove();}
  }
  root.AttentionList=AttentionList;
})(globalThis);
