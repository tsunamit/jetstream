import {EditorState, EditorSelection, Transaction, Compartment} from '@codemirror/state';
import {EditorView, Decoration, MatchDecorator, ViewPlugin, drawSelection, keymap, lineNumbers, placeholder} from '@codemirror/view';
import {history, defaultKeymap, isolateHistory, undoDepth} from '@codemirror/commands';
import {vim, Vim, getCM} from '@replit/codemirror-vim';

function editorCommand(cm,name,bang=false) {
  return !cm.cm6.dom.dispatchEvent(new CustomEvent('editor-command',{bubbles:true,cancelable:true,detail:{name,bang}}));
}
for (const [name,prefix] of [['write','w'],['quit','q'],['wq','wq'],['xit','x']]) {
  Vim.defineEx(name,prefix,(cm,params) => {if(!editorCommand(cm,name,/^\s*!/.test(params.argString||'')))document.getElementById('notice').textContent='Unavailable: this composer has no files, shell or scripts.';});
}
Vim.defineAction('writeAndQuit',cm=>{editorCommand(cm,'wq');});Vim.mapCommand('ZZ','action','writeAndQuit',{},{context:'normal'});
Vim.defineAction('quitWithoutWriting',cm=>{editorCommand(cm,'quit',true);});Vim.mapCommand('ZQ','action','quitWithoutWriting',{},{context:'normal'});
for(const [name,prefix] of [['preview','pre'],['vsplit','vs'],['close','clo'],['only','on']]){
  Vim.defineEx(name,prefix,cm=>{if(cm.cm6.dom.closest('#markdown-editor'))editorCommand(cm,name);});
}
for (const [name,prefix] of [['read','r'],['edit','e'],['source','so'],['javascript','javascript'],['js','js'],['lua','lua'],['shell','sh'],['terminal','ter'],['file','f'],['saveas','sav']]) {
  Vim.defineEx(name,prefix,(cm,params) => {if(name==='edit'&&cm.cm6.dom.closest('#settings-file-editor')&&!params.args?.some(arg=>arg!=='!'))editorCommand(cm,name,/^\s*!/.test(params.argString||''));else document.getElementById('notice').textContent='Unavailable: this composer has no files, shell or scripts.';});
}
Vim.defineOperator('toggleComment',(cm,_args,ranges)=>{
  const line=Math.min(...ranges.flatMap(range=>[range.anchor.line,range.head.line]));
  cm.execCommand('toggleLineComment');
  return {line,ch:cm.getLine(line).search(/\S|$/)};
});
const registers=Vim.getRegisterController(),pushRegister=registers.pushText;
registers.pushText=function(name,operator,text,linewise,blockwise) {
  if(name!=='+')return pushRegister.call(this,name,operator,text,linewise,blockwise);
  const value=linewise&&!text.endsWith('\n')?text+'\n':text;
  for(const register of [this.getRegister('+'),this.unnamedRegister])register.setText(value,linewise,blockwise);
  desk.copyText(value).catch(error=>{document.getElementById('notice').textContent=error.message;});
};
const yankText=(text,linewise=false)=>registers.pushText(null,'yank',text,linewise);
const yankedText=()=>registers.getRegister('"').toString();
const settingsComments=new MatchDecorator({regexp:/^(\s*\/\/ --.*)$|(?:^\s*|\s\s)\/\/.*$/g,decoration:match=>Decoration.mark({class:match[1]?'settings-heading':'settings-comment'})});
const settingsSyntax=[
  EditorState.languageData.of(()=>[{commentTokens:{line:'//'}}]),
  ViewPlugin.define(view=>({decorations:settingsComments.createDeco(view),update(update){this.decorations=settingsComments.updateDeco(update,this.decorations);}}),{decorations:plugin=>plugin.decorations})
];
let insertEscapes=[];
function setInsertEscapes(sequences,timeout) {
  for (const sequence of insertEscapes) Vim.unmap(sequence,'insert');
  insertEscapes=[...sequences];
  for (const sequence of insertEscapes) Vim.map(sequence,'<Esc>','insert');
  Vim.setOption('insertModeEscKeysTimeout',timeout);
}
class Controller {
  constructor(host,changed,options={}) {
    this.options={inputId:'draft-input',label:()=>'Reply',placeholder:()=>'Write a reply…',lineNumbers:false,limit:30000,...options};
    this.host = host; this.changed = changed; this.views = new Map(); this.id = null; this.disabled = true;
    Object.defineProperties(host, {
      value:{get:()=>this.view?.state.doc.toString() ?? '',set:text=>this.setText(text)},
      selectionStart:{get:()=>this.view?.state.selection.main.from ?? 0},
      selectionEnd:{get:()=>this.view?.state.selection.main.to ?? 0},
      disabled:{get:()=>this.disabled,set:value=>this.setDisabled(value)}
    });
    host.setSelectionRange = (from,to) => {if(!this.view)return;const clamp=p=>Math.max(0,Math.min(p,this.view.state.doc.length));this.view.dispatch({selection:EditorSelection.single(clamp(from),clamp(to))});};
    host.focus = () => this.view?.focus();
    host.addEventListener('click',event => {if (event.target === host) this.view?.focus();});
  }
  get view() {return this.views.get(this.id)?.view;}
  measure(reveal=false) {
    const view=this.view;if(!view)return;
    view.requestMeasure({key:this,read:()=>({height:view.contentHeight+view.dom.clientHeight-view.scrollDOM.clientHeight,caret:reveal&&this.focused()&&!view.composing?view.coordsAtPos(view.state.selection.main.head):null,bounds:view.scrollDOM.getBoundingClientRect()}),write:geometry=>{
      if(this.view!==view||!view.dom.isConnected)return;
      const {caret,bounds}=geometry;
      if(caret){if(caret.bottom>bounds.bottom-4)view.scrollDOM.scrollTop+=caret.bottom-bounds.bottom+4;else if(caret.top<bounds.top+4)view.scrollDOM.scrollTop+=caret.top-bounds.top-4;}
      this.host.dispatchEvent(new CustomEvent('geometry',{detail:{height:geometry.height,id:this.id}}));
    }});
  }
  state() {return this.view && getCM(this.view)?.state.vim;}
  cancelInsertChord() {
    for(const {view} of this.views.values()) {
      const state=getCM(view)?.state.vim;
      if(!state?.insertMode||!state.inputState)continue;
      state.inputState.keyBuffer.length=0;
      state.inputState.changeQueue=undefined;
      state.expectLiteralNext=false;
    }
  }
  mode() {const s=this.state(); return s?.insertMode ? 'insert' : s?.visualMode ? s.visualBlock ? 'visual block' : s.visualLine ? 'visual line' : 'visual' : 'normal';}
  focused() {return this.host.contains(document.activeElement);}
  prompt(target = document.activeElement) {return this.focused() && !this.view?.contentDOM.contains(target);}
  idle(visual=false) {
    const s=this.state(), i=s?.inputState;
    return !!s && !s.insertMode && (visual || !s.visualMode) && !s.insertModeReturn && !s.expectLiteralNext && !i?.operator && !i?.keyBuffer?.length && !i?.prefixRepeat?.length && !i?.motionRepeat?.length && !i?.registerName;
  }
  switchTo(id,text='') {
    this.host.dispatchEvent(new Event('editor-context-change'));
    this.id=id ?? '__empty__';
    if (!this.views.has(this.id)) {
      const record={editable:new Compartment(),view:null};
      const key=this.id;
      const view = new EditorView({state:EditorState.create({doc:text,extensions:[
        vim(), drawSelection(), placeholder(this.options.placeholder(key)), ...(this.options.lineNumbers?[lineNumbers()]:[]), ...(this.options.settings?settingsSyntax:[]), EditorState.allowMultipleSelections.of(true), EditorView.lineWrapping,
        history({newGroupDelay:1e12,joinToEvent:()=>Boolean(getCM(record.view)?.state.vim.insertMode)}),
        keymap.of(defaultKeymap), record.editable.of(EditorView.editable.of(!this.disabled)),
        EditorView.contentAttributes.of({'aria-label':this.options.label(key),'aria-multiline':'true',role:'textbox',spellcheck:'false'}),
        EditorState.transactionFilter.of(tr => {if(tr.newDoc.length<=this.options.limit)return tr; this.host.dispatchEvent(new Event('limit'));return [];}),
        EditorState.transactionExtender.of(tr => !tr.docChanged ? {annotations:Transaction.addToHistory.of(false)} : !getCM(record.view)?.state.vim.insertMode ? {annotations:isolateHistory.of('before')} : null),
        EditorView.updateListener.of(update => {
          if (update.docChanged) this.changed?.(key,update.state.doc.toString());
          if (this.id===key) {this.host.dispatchEvent(new Event('select')); if(update.docChanged) this.host.dispatchEvent(new Event('input',{bubbles:true}));}
          if(this.id===key&&(update.docChanged||update.geometryChanged))this.measure();
        }),
        EditorView.theme({
          '&':{fontSize:'var(--ui-size,14px)',backgroundColor:'transparent',color:'var(--hl-fg,#d5dbdf)',borderRadius:'0'},
          '.cm-scroller':{fontFamily:'var(--ui-font,ui-monospace,SFMono-Regular,Menlo,Consolas,"DejaVu Sans Mono",monospace)',minHeight:'70px',maxHeight:'180px',overflow:'auto',lineHeight:'var(--ui-line,21px)'},
          '.cm-content':{padding:'6px 0',whiteSpace:'pre-wrap'},'.cm-line':{padding:'0'},
          '.cm-placeholder':{color:'var(--hl-comment,#919ca7)'},
          '&.cm-focused':{outline:'none'},'.cm-cursor, .cm-dropCursor':{borderLeftColor:'var(--hl-select,#a8c7b0)'},
          '.cm-vimMode .cm-fat-cursor':{background:'var(--hl-select,#a8c7b0)',color:'var(--hl-select-fg,#17251d)',border:'none'},
          '&.cm-focused .cm-selectionBackground,.cm-selectionBackground':{backgroundColor:'var(--hl-visual,#675578)'},
          '.cm-panels':{backgroundColor:'var(--hl-normal-nc,#191e24)',color:'var(--hl-fg,#d5dbdf)'},'.cm-panels input':{font:'inherit'}
        })
      ]})});
      record.view=view; view.contentDOM.id=this.options.inputId; this.views.set(key,record);
      getCM(view).on('vim-mode-change',()=>{
        this.host.dispatchEvent(new Event('editor-mode-change'));
        this.host.dispatchEvent(new Event('select'));
        if(!getCM(view).state.vim.insertMode) queueMicrotask(()=>view.dispatch({annotations:[isolateHistory.of('full'),Transaction.addToHistory.of(false)]}));
      });
      Vim.handleKey(getCM(view),'i','api');
    }
    this.host.replaceChildren(this.view.dom); this.setDisabled(this.disabled); this.host.dispatchEvent(new Event('select'));this.measure();
  }
  setDisabled(value) {this.disabled=Boolean(value); const r=this.views.get(this.id); if(r) r.view.dispatch({effects:r.editable.reconfigure(EditorView.editable.of(!this.disabled))});}
  setText(text) {if (this.view && text.length<=this.options.limit) this.view.dispatch({changes:{from:0,to:this.view.state.doc.length,insert:text},annotations:[Transaction.addToHistory.of(false),isolateHistory.of('full')]});}
  edit(text) {this.view.dispatch({changes:{from:0,to:this.view.state.doc.length,insert:text},annotations:isolateHistory.of('full')});}
  insert(append=false) {if(this.disabled)return; if(!this.state()?.insertMode) {Vim.handleKey(getCM(this.view),'<Esc>','api');Vim.handleKey(getCM(this.view),append?'a':'i','api');} this.view.focus();}
  normal() {if(this.state()?.insertMode) Vim.exitInsertMode(getCM(this.view),true); else Vim.handleKey(getCM(this.view),'<Esc>','api'); this.view.focus();}
  key(key) {if(this.view) Vim.handleKey(getCM(this.view),key,'api');}
  snapshot() {return this.view ? {selection:this.view.state.selection.toJSON(),mode:this.mode(),scroll:this.view.scrollDOM.scrollTop} : null;}
  restore(snapshot) {
    if(!snapshot || !this.view)return;
    const cm=getCM(this.view);
    if(this.mode()!==snapshot.mode) {
      Vim.handleKey(cm,'<Esc>','api');
      if(snapshot.mode==='insert') Vim.handleKey(cm,'i','api');
      else if(snapshot.mode.startsWith('visual')) Vim.handleKey(cm,snapshot.mode==='visual block'?'<C-v>':snapshot.mode==='visual line'?'V':'v','api');
    }
    const length=this.view.state.doc.length;
    this.view.dispatch({selection:EditorSelection.create(snapshot.selection.ranges.map(r=>EditorSelection.range(Math.min(r.anchor,length),Math.min(r.head,length))),snapshot.selection.main)});
    this.view.scrollDOM.scrollTop=snapshot.scroll;
  }
  replaceDoc(id,text,when) {
    const view=this.views.get(id)?.view;
    if(!view||!when(view.state.doc.toString().trim()))return false;
    view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text},selection:{anchor:text.length},annotations:[Transaction.addToHistory.of(false),isolateHistory.of('full')]});
    return true;
  }
  clearSent(id,text) {return this.replaceDoc(id,'',current=>current===text);}
  restoreUnsent(id,text) {return this.replaceDoc(id,text,current=>!current);}
  atFirstLine() {return Boolean(this.view)&&this.view.state.doc.lineAt(this.view.state.selection.main.head).number===1;}
  remove(id) {const record=this.views.get(id);if(!record)return;this.views.delete(id);record.view.destroy();if(this.id===id)this.id=null;}
}
globalThis.ComposerEngine={Controller,Vim,getCM,EditorSelection,undoDepth,setInsertEscapes,yankText,yankedText};
