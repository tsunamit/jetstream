const {_electron}=require('./test-support.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');

(async()=>{
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'jetstream-workspace-'));
  const out=process.argv[2];
  let app;
  try{
    app=await _electron.launch({args:['.','--demo','--no-sandbox','--disable-gpu','--user-data-dir='+profile],env:{...process.env,CAPY_API_KEY:''}});
    const page=await app.firstWindow();
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1440,1000));
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.waitForFunction(()=>typeof keyReady!=='undefined'&&keyReady&&thread?.id==='t1'&&!messageBusy&&!navigating);
    assert.equal(await page.evaluate(()=>Boolean(window.WorkspaceShell&&window.CommandDiscovery&&window.ConversationBuffer&&window.AttentionList)),true,'Production entrypoint loads every workspace component without test injection');
    await app.evaluate(({ipcMain})=>{
      global.workspaceMutations=[];
      global.workspaceExtra=[];
      ipcMain.removeHandler('desk:messages');
      ipcMain.handle('desk:messages',(_event,id)=>({value:{items:[
        {id:'question-'+id,source:'user',text:'Put the packaged-app check first. Keep the rollback steps easy to find.',createdAt:'2026-12-08T03:00:00Z'},
        {id:'answer-'+id,source:'assistant',text:'## Release readiness\n\nThree checks catch the real problems. The packaged app comes first.\n\n- Packaged app — missing assets and startup errors\n- Smoke tests — broken navigation and replies\n- Rollback — unclear recovery path\n\n```sh\nnpm ci\nnpm run smoke\n```\n\nThis transcript is a simulated test fixture, not evidence of a real release.',createdAt:'2026-12-08T03:01:00Z'},
        {id:'tool-'+id,callId:'verification-'+id,source:'tool',text:'Simulated public tool output\n'+Array.from({length:16},(_,i)=>'Fixture output line '+(i+1)).join('\n'),createdAt:'2026-12-08T03:02:00Z'},
        ...workspaceExtra
      ],beforeCursor:null,cursor:null}}));
      ipcMain.removeHandler('desk:activity');
      ipcMain.handle('desk:activity',()=>({value:{projects:[{id:'p1',name:'Jetstream · simulated fixtures'}],captains:[],threads:[
        {id:'t1',projectId:'p1',code:'JET-104',title:'Review packaged-app evidence',status:'waiting',needsYou:true,ask:{key:'fixture-review',text:'Simulated attention entry. Open the conversation to inspect the evidence; opening does not approve anything.'}},
        {id:'t2',projectId:'p1',code:'JET-103',title:'Review the command palette',status:'working'},
        {id:'t3',projectId:'p1',code:'JET-102',title:'Refresh failed; last snapshot retained',status:'failed'}
      ]}}));
      for(const channel of ['desk:send','desk:createThread']){
        ipcMain.removeHandler(channel);
        ipcMain.handle(channel,()=>{workspaceMutations.push(channel);return {error:'Unexpected mutation in read-only workspace smoke'};});
      }
    });
    await page.evaluate(async()=>{
      messageCache.delete('t1');messageViews.delete('t1');
      await displayThread(thread);
      await setToolActivity(true);
      const fold=$('entries').querySelector('.conversation-fold');
      ConversationBuffer.setFold(fold,false);
      transcript.scrollTop=0;
      say('MOCK · simulated transcript and attention fixtures · no real API calls');
    });
    const shot=async name=>{
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const png=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().toString('base64'));
      if(out){await fs.mkdir(out,{recursive:true});await fs.writeFile(path.join(out,name+'.png'),Buffer.from(png,'base64'));}
    };
    const metrics=await page.locator('.markdown,.markdown h2,.markdown code,#draft .cm-scroller,#statusline,.workspace-winbar:not(#tree-winbar)').evaluateAll(nodes=>nodes.map(node=>({selector:node.className||node.id,size:getComputedStyle(node).fontSize,line:getComputedStyle(node).lineHeight})));
    assert.ok(metrics.length>5);
    assert.ok(metrics.every(m=>m.size==='14px'&&m.line==='21px'),JSON.stringify(metrics));
    assert.deepEqual(await page.locator('#threads li button').first().evaluate(node=>[getComputedStyle(node).fontSize,node.getBoundingClientRect().height]),['13px',24]);
    await page.evaluate(()=>focusWindow('navigator'));
    const title=await page.locator('#title').textContent();
    await page.keyboard.press('j');
    assert.equal(await page.locator('#title').textContent(),title,'Tree movement does not commit another buffer');
    await shot('01-orient-production-mock');
    const origin=await page.evaluate(()=>({thread:thread.id,history:history.length,scroll:transcript.scrollTop,mode:composer.mode(),text:draft.value,focus:document.activeElement.dataset.id}));
    await page.locator('#find').click();
    await page.locator('#picker[open]').waitFor();
    await page.locator('#picker-search').fill('checklist');
    await shot('02-find-production-mock');
    assert.equal(await page.evaluate(()=>thread.id),origin.thread);
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(()=>({thread:thread.id,history:history.length,scroll:transcript.scrollTop,mode:composer.mode(),text:draft.value,focus:document.activeElement.dataset.id})),origin);
    await page.evaluate(()=>{
      focusWindow('conversation');
      chatPosition=chatText().text.indexOf('Three checks');
      navigationTouched=true;paintChat(false);ConversationBuffer.pause();transcript.scrollTop=0;
    });
    const beforePoll=await page.evaluate(()=>({scroll:transcript.scrollTop,position:chatLocation(chatPosition)}));
    await app.evaluate(()=>workspaceExtra.push({id:'new-fixture',source:'assistant',text:'New simulated output arrived while the reader stayed on the earlier message.',createdAt:'2026-12-08T03:03:00Z'}));
    await page.evaluate(()=>loadMessages());
    assert.equal(await page.evaluate(()=>transcript.scrollTop),beforePoll.scroll,'Automatic polling hook preserves reading position');
    assert.deepEqual(await page.evaluate(()=>chatLocation(chatPosition)),beforePoll.position);
    assert.equal(await page.locator('#new-output').isVisible(),true);
    assert.equal(await page.locator('.conversation-fold').getAttribute('open'),null,'Fold survives polling');
    await shot('03-read-production-mock');
    await page.evaluate(async()=>{await saveKeymaps({...Keymaps.defaults(keyMac),timeout:3000});focusWindow('conversation');});
    await page.keyboard.type(' ');
    await page.locator('#command-prefix:not([hidden])').waitFor();
    await shot('04-discover-production-mock');
    await page.keyboard.press('Escape');
    await page.locator('#workspace-actions>summary').click();await page.locator('#command-entry').click();
    await page.locator('#picker[open]').waitFor();
    await page.locator('#picker-search').fill('sidebar');
    assert.match(await page.locator('#preview-title').textContent(),/sidebar/i);
    await page.keyboard.press('Escape');
    await page.evaluate(()=>{focusWindow('composer');composer.insert();});
    await page.locator('#draft .cm-content').fill('I checked the packaged app first.\nThe rollback steps are clear.');
    const draftState=await page.evaluate(()=>({text:draft.value,mode:composer.mode()}));
    await page.keyboard.press('Control+k');
    assert.equal(await page.evaluate(()=>composer.mode()),draftState.mode,'Window movement does not change editor mode');
    await page.keyboard.press('Control+j');
    assert.equal(await page.evaluate(()=>draft.value),draftState.text);
    await shot('05-reply-production-mock');
    await page.evaluate(()=>workActivity.openSplit('needs'));
    await page.locator('#attention-list:not([hidden])').waitFor();
    assert.equal(await page.locator('#mode').textContent(),'ATTENTION');
    assert.match(await page.locator('#status-position').textContent(),/Needs me/);
    const layout=await page.evaluate(()=>{
      const bounds=id=>{const r=$(id).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right};};
      return {attention:bounds('attention-list'),conversation:bounds('conversation'),reply:bounds('composer'),status:bounds('statusline')};
    });
    assert.ok(layout.attention.top>=layout.conversation.bottom-1,JSON.stringify(layout));
    assert.ok(layout.attention.bottom<=layout.reply.top+1,JSON.stringify(layout));
    assert.ok(layout.reply.bottom<=layout.status.top+1,JSON.stringify(layout));
    await shot('06-attention-production-mock');
    await page.keyboard.press('Control+k');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'conversation','Window up leaves attention for the visible conversation, not a stale underlying pane');
    await page.evaluate(()=>workActivity.attention.focus());
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(()=>({text:draft.value,mode:composer.mode()})),draftState);
    await page.evaluate(()=>workActivity.openSplit('needs'));
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>thread?.id==='t1'&&!messageBusy);
    assert.deepEqual(await app.evaluate(()=>workspaceMutations),[],'Attention opening, picker use and window movement never send or create');
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(720,800));
    await page.evaluate(()=>focusWindow('conversation'));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(await page.locator('.markdown').first().evaluate(node=>getComputedStyle(node).fontSize),'14px');
    await app.evaluate(({BrowserWindow})=>{
      const window=BrowserWindow.getAllWindows()[0];
      window.setMinimumSize(300,300);window.setContentSize(1440,1200);window.webContents.setZoomFactor(2);
    });
    await page.waitForFunction(()=>innerWidth===720);
    await page.evaluate(()=>workActivity.openSplit('needs'));
    const row=page.locator('.attention-row').first();
    const visibleHeight=await row.evaluate(node=>{
      const r=node.getBoundingClientRect(),b=document.getElementById('attention-board').getBoundingClientRect();
      return Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top);
    });
    await shot('07-attention-zoom-production-mock');
    const zoomLayout=await page.evaluate(()=>({
      visibleHeight:Math.min(document.querySelector('.attention-row').getBoundingClientRect().bottom,$('attention-board').getBoundingClientRect().bottom)-Math.max(document.querySelector('.attention-row').getBoundingClientRect().top,$('attention-board').getBoundingClientRect().top),
      main:document.querySelector('main').getBoundingClientRect().height,
      attention:$('attention-list').getBoundingClientRect().height,
      board:$('attention-board').getBoundingClientRect().height,
      rows:getComputedStyle($('attention-list')).gridTemplateRows
    }));
    assert.ok(visibleHeight>=21,'Attention retains a full clickable row at 720px / 200% zoom: '+JSON.stringify(zoomLayout));
    await page.keyboard.press('Control+k');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'conversation','Window movement returns from attention at doubled zoom');
    await page.evaluate(()=>workActivity.openSplit('needs'));
    await row.click();
    assert.equal(await page.locator('#attention-list').isVisible(),false);
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1440,800));
    await page.waitForFunction(()=>innerHeight<=400);
    await page.evaluate(()=>workActivity.openSplit('needs'));
    assert.equal(await page.locator('#conversation').isVisible(),false,'Short screens maximize attention without discarding the conversation');
    await page.keyboard.press('Control+k');
    assert.equal(await page.locator('#conversation').isVisible(),true);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'conversation');
    assert.deepEqual(errors,[]);
    console.log('PASS integrated production Mock: entrypoint wiring, shared 14px/21px metrics, tree/open-buffer distinction, cancel-safe picker, automatic polling anchors/folds, prefix and command discovery, mode-preserving window movement, docked attention/status scope, zero mutations, narrow layout; six real renderer captures');
  }finally{
    await app?.close();
    await fs.rm(profile,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
