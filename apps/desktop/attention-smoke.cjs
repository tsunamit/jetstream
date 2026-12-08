const {_electron}=require('./test-support.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
(async()=>{
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'jetstream-attention-'));let app;
  try{
    app=await _electron.launch({args:['.','--demo','--test-provider=memory','--user-data-dir='+profile],env:{...process.env,CAPY_API_KEY:''}});
    const page=await app.firstWindow();page.setDefaultTimeout(10000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.waitForFunction(()=>typeof workActivity!=='undefined'&&keyReady&&thread&&!messageBusy&&!navigating);
    assert.equal(await page.evaluate(()=>providerInfo.capabilities.activityHistory.supported),false);
    assert.equal(await page.evaluate(()=>providerInfo.capabilities.runtime.supported),false);
    await app.evaluate(({ipcMain})=>{
      global.attentionMutations=[];
      for(const channel of ['desk:send','desk:createThread']){
        ipcMain.removeHandler(channel);ipcMain.handle(channel,()=>{attentionMutations.push(channel);return {error:'Unexpected mutation'};});
      }
      ipcMain.removeHandler('desk:activity');ipcMain.handle('desk:activity',()=>({value:{projects:[{id:'p1',name:'Mock API / simulated events'}],captains:[],threads:[
        {id:'t2',projectId:'p1',code:'JET-102',title:'Mock: explicit decision context',needsYou:true,status:'waiting',ask:{key:'fixture-decision',text:'Simulated API ask: choose a candidate in the conversation. Opening does not choose.'}},
        {id:'t1',projectId:'p1',code:'JET-101',title:'Mock: working context',status:'working'},
        {id:'t3',projectId:'p1',title:'Mock: failure reported by provider',status:'failed'},
        {id:'t4',projectId:'p1',title:'Mock: provider state unknown',status:'unknown'}
      ]}}));
    });
    await page.locator('#conversation').focus();await page.keyboard.press('i');await page.locator('#draft .cm-content').fill('Keep this draft and selection');await page.keyboard.press('Escape');
    await page.evaluate(()=>{composer.view.dispatch({selection:{anchor:5,head:12}});});
    const capture=()=>page.evaluate(()=>({id:thread.id,draft:draft.value,selection:composer.view.state.selection.toJSON(),mode:composer.mode(),history:history.length,index:historyIndex,focus:document.activeElement.className}));
    const before=await capture();
    await page.evaluate(()=>workActivity.openSplit('needs'));await page.locator('#attention-list:not([hidden])').waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'attention-board');
    assert.match(await page.locator('.attention-preview').innerText(),/Simulated API ask/);
    assert.equal(await page.evaluate(()=>workActivity.model.finished.size),0);
    await page.keyboard.type(' gg i');assert.equal(await page.evaluate(()=>document.activeElement.id),'attention-board');
    assert.deepEqual(await app.evaluate(()=>attentionMutations),[]);
    await page.keyboard.press('Escape');assert.deepEqual(await capture(),before);
    assert.equal(await page.evaluate(()=>workActivity.timer),null);
    await page.evaluate(()=>workActivity.openSplit('recent'));
    assert.match(await page.locator('#attention-board').innerText(),/not server history/);
    await page.evaluate(()=>{
      workActivity.model.frame('t1',{event:'turn',data:{phase:'start'}});
      workActivity.model.frame('t1',{event:'transcript',data:{id:'mock-result',source:'assistant',text:'Simulated stream result, observed in this test only.'}});
      workActivity.model.frame('t1',{event:'turn',data:{phase:'end',outcome:'settled'}});
      workActivity.attention.render();
    });
    assert.match(await page.locator('.attention-preview').innerText(),/Observed turn/);
    const screenshot=async name=>{
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const proof=await app.evaluate(({BrowserWindow})=>{const window=BrowserWindow.getAllWindows()[0];return {visible:window.isVisible(),focused:window.isFocused()};});
      assert.equal(proof.visible,false);assert.equal(proof.focused,false);
      const png=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().toString('base64'));
      if(process.argv[2]){await fs.mkdir(process.argv[2],{recursive:true});await fs.writeFile(path.join(process.argv[2],name+'.png'),Buffer.from(png,'base64'));}
    };
    await page.evaluate(()=>workActivity.attention.setLens('needs'));await screenshot('attention-production-mock');
    await app.evaluate(({ipcMain})=>{ipcMain.removeHandler('desk:activity');ipcMain.handle('desk:activity',()=>({error:'Simulated API unavailable'}));});
    await page.locator('#attention-list').getByRole('button',{name:'Refresh',exact:true}).click();await page.waitForFunction(()=>!workActivity.loading);
    assert.match(await page.locator('.attention-health').innerText(),/Stale.*Simulated API unavailable/);
    assert.match(await page.locator('.attention-state').innerText(),/stale \/ needs-me/);
    await page.evaluate(()=>workActivity.attention.setLens('all'));
    assert.ok((await page.locator('.attention-state').allTextContents()).some(text=>text.includes('failed')));
    assert.ok((await page.locator('.attention-state').allTextContents()).some(text=>text.includes('unknown')));
    await screenshot('attention-stale-production-mock');
    await app.evaluate(({BrowserWindow})=>{const window=BrowserWindow.getAllWindows()[0];window.setMinimumSize(300,300);window.setContentSize(1440,1200);window.webContents.setZoomFactor(2);});
    await page.waitForFunction(()=>innerWidth===720);
    assert.equal(await page.locator('#attention-list').evaluate(element=>getComputedStyle(element).fontSize),'14px');
    const bounds=await page.locator('#attention-list').evaluate(element=>{const r=element.getBoundingClientRect();return {left:r.left,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight};});
    assert.ok(bounds.left>=0&&bounds.right<=bounds.width&&bounds.bottom<=bounds.height);
    await page.evaluate(()=>workActivity.attention.focus());await page.keyboard.press('Shift+ArrowRight');
    assert.ok(await page.locator('#attention-board').evaluate(element=>element.scrollLeft>0));
    await page.keyboard.press('Shift+ArrowLeft');
    await screenshot('attention-720-zoom-production-mock');
    await page.evaluate(()=>workActivity.attention.setLens('needs'));
    await page.keyboard.press('Enter');await page.waitForFunction(()=>thread?.id==='t2'&&!navigating&&!messageBusy);
    assert.equal(await page.evaluate(()=>workActivity.attention.element.hidden),true);
    assert.deepEqual(await app.evaluate(()=>attentionMutations),[]);
    assert.equal(await page.evaluate(()=>workActivity.model.sent.size),0);
    await page.evaluate(()=>workActivity.openSplit('needs'));await page.locator('.attention-row').click();
    assert.equal(await page.evaluate(()=>thread.id),'t2');assert.equal(await page.evaluate(()=>workActivity.attention.element.hidden),true);
    assert.deepEqual(await app.evaluate(()=>attentionMutations),[]);
    assert.deepEqual(errors,[]);
    console.log('PASS production attention: real hidden Electron, Mock API/stream fixtures, source/status/location, unknown/failed/stale, session-only Recent, origin mode/selection/draft/history, 720px at 200%, Enter/click navigation without send/create');
  }finally{await app?.close();await fs.rm(profile,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
