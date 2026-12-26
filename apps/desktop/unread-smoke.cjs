const {_electron}=require('./test-support.cjs');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'capy-unread-'));let app;
 try{
  app=await _electron.launch({args:['.','--demo','--force-device-scale-factor=2','--user-data-dir='+profile],env:{...process.env,CAPY_API_KEY:''}});const page=await app.firstWindow();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.waitForFunction(()=>typeof readState!=='undefined'&&keyReady&&!messageBusy);
  await app.evaluate(()=>{
   global.receipts=[];global.unreads={a:true,b:true,c:false};global.connections=new Map();global.failWrites=false;global.gateThreads=false;global.gateMessages=false;global.gets=0;
   global.fetch=async(url,init)=>{
    const u=new URL(url),parts=u.pathname.split('/'),id=parts.at(-2);if(u.origin!=='https://api.capy.ai'||init.redirect!=='error')throw Error('Unsafe request');
    if(u.pathname.endsWith('/stream')){let controller;const body=new ReadableStream({start(c){controller=c;}});connections.set(id,controller);init.signal.addEventListener('abort',()=>{try{controller.close();}catch{}if(connections.get(id)===controller)connections.delete(id);},{once:true});return new Response(body,{headers:{'Content-Type':'text/event-stream'}});}
    if(init.method==='PUT'){receipts.push({id,action:parts.at(-1),body:init.body&&JSON.parse(init.body)});if(failWrites)return new Response('',{status:503});unreads[id]=parts.at(-1)==='unread';return Response.json({id,hasUnreads:unreads[id]});}
    if(init.method==='POST')return Response.json({queued:true});
    if(u.pathname.endsWith('/projects'))return Response.json({items:[{id:'p',name:'Unread fixture'}]});
    if(u.pathname.endsWith('/captains'))return Response.json({items:[{id:'c',projectId:'p',title:'Captain fixture',status:'working',hasUnreads:unreads.c}],cursor:null});
    if(u.pathname.endsWith('/threads')){const items=['a','b'].map(id=>({id,projectId:'p',title:'Conversation '+id,status:'working',hasUnreads:unreads[id],captain:{jamId:'c'}}));if(gateThreads)await new Promise(r=>global.releaseThreads=r);return Response.json({items,cursor:null});}
    if(u.pathname.endsWith('/messages')){if(gateMessages)await new Promise(r=>global.releaseMessages=r);return Response.json({items:[{id:'history-'+id,source:'assistant',text:Array.from({length:50},(_,i)=>'History '+id+' line '+i).join('\n'),createdAt:'2026-11-24T12:00:00Z'}],cursor:null,beforeCursor:null});}
    const threadId=parts.at(-1);if(Object.hasOwn(unreads,threadId)){gets++;return Response.json({id:threadId,hasUnreads:unreads[threadId]});}throw Error('Unknown fixture route '+u.pathname);
   };
  });
  await page.locator('#workspace-actions summary').click();
  await page.locator('#connect').click();await page.locator('#key').fill('capy_'+'x'.repeat(43));await page.locator('#remember-key').uncheck();await page.locator('#save-key').click();await page.waitForFunction(()=>!demoMode&&workTree.state.data.threads.length===2);
  const count=()=>app.evaluate(()=>receipts.length);
  const mark=async action=>{
    if(!await page.locator('#read-status').isVisible())await page.getByLabel('Conversation actions',{exact:true}).click();
    await page.locator('#read-status').click();await page.locator('#mark-'+action).click();await page.waitForFunction(()=>!readState.model.get(thread.id).pending);await page.evaluate(()=>readControls.close());
  };
  const push=async(id,event,data,cursor)=>app.evaluate((_,{id,event,data,cursor})=>connections.get(id).enqueue(new TextEncoder().encode((cursor?'id: '+cursor+'\n':'')+'event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n')),{id,event,data,cursor});
  const open=async(id,focus='navigator')=>{await page.evaluate(({id,focus})=>openThread(workTree.state.data.threads.find(i=>i.id===id),{focus}),{id,focus});await page.waitForFunction(id=>thread?.id===id&&!messageBusy&&liveStream.state==='streaming',id);};
  const cursor='01J00000000000000000000001';
  await open('a');assert.equal(await page.locator('#mark-read').isDisabled(),true,'Message IDs alone are not receipt cursors');await push('a','status',{threadId:'a',status:'working'});await push('a','transcript',await page.evaluate(()=>messageState.items[0]),cursor);await page.waitForTimeout(1100);assert.equal(await count(),0,'Sidebar selection is not read');
  await page.evaluate(()=>{$('conversation').focus();transcript.scrollTop=0;});await page.waitForTimeout(400);assert.equal(await count(),0,'Reading above tail is not read');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});transcript.scrollTop=transcript.scrollHeight;readState.schedule();});await page.waitForTimeout(400);assert.equal(await count(),0,'Hidden views are not read');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>false});readState.schedule();});await page.waitForTimeout(400);assert.equal(await count(),0,'Unfocused documents are not read');await page.evaluate(()=>delete document.hasFocus);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});$('conversation').focus();transcript.scrollTop=transcript.scrollHeight;readState.schedule();});await page.waitForFunction(()=>readState.model.get('a').value===false);assert.equal(await count(),1);assert.equal((await app.evaluate(()=>receipts[0])).body.eventId,cursor);
  await mark('unread');await page.waitForFunction(()=>readState.model.get('a').hold&&!readState.model.get('a').pending);await page.evaluate(()=>{$('conversation').focus();readState.schedule();});await page.waitForTimeout(700);assert.equal(await count(),2,'Explicit unread remains held');
  await page.evaluate(()=>openThread(thread,{focus:'conversation'}));await page.waitForTimeout(400);assert.equal(await count(),2,'Same-context loop cannot release explicit unread');
  await open('b');await open('a','conversation');await page.evaluate(()=>{transcript.scrollTop=transcript.scrollHeight;readState.schedule();});await page.waitForFunction(()=>readState.model.get('a').value===false);assert.equal(await count(),3,'Deliberate revisit releases explicit unread');
  await app.evaluate(()=>global.gateThreads=true);await page.evaluate(()=>{globalThis.staleRead=workTree.refresh(true);});await app.evaluate(async()=>{while(!global.releaseThreads)await new Promise(r=>setTimeout(r,10));});
  await page.evaluate(()=>{$('navigator').focus();});await mark('unread');await page.waitForFunction(()=>readState.model.get('a').hold&&!readState.model.get('a').pending);
  await app.evaluate(()=>{global.gateThreads=false;global.releaseThreads();});await page.evaluate(()=>staleRead);assert.equal(await page.evaluate(()=>readState.model.get('a').value),true,'Stale poll cannot overwrite explicit unread');
  await page.evaluate(()=>{workTree.config.expanded=['c'];workTree.render();});assert.equal(await page.locator('[data-id="a"].thread-unread').count(),1);assert.match(await page.locator('[data-id="c"]').textContent(),/2 unread crew/);
  await page.evaluate(()=>{workTree.config.status='unread';workTree.render();});assert.equal(await page.locator('[data-id="a"]').count(),1);assert.equal(await page.locator('[data-id="b"]').count(),1);
  await page.evaluate(()=>{workTree.config.mode='activity';workTree.render();});assert.equal(await page.locator('[data-id="c"]').count(),0);
  await page.evaluate(()=>{workTree.config.mode='activity';workTree.config.status='all';workTree.render();});assert.equal(await page.locator('#threads .working').count(),3,'Activity view animates every known working context');await page.evaluate(()=>{workTree.config.mode='tree';workTree.render();});assert.equal(await page.locator('#threads .working').count(),3,'Captain and crew animate in tree');
  await page.evaluate(()=>{$('conversation').focus();transcript.scrollTop=0;});const beforeFragments=await count();await push('a','assistant',{callId:'preview',text:'Uncommitted preview'});await page.waitForTimeout(400);assert.equal(await count(),beforeFragments);
  await push('a','transcript',{id:'answer',source:'assistant',callId:'preview',text:'Committed unseen answer',createdAt:'2026-11-24T12:01:00Z'},'01J00000000000000000000002');await page.waitForFunction(()=>document.querySelector('[data-message-id="answer"]'));assert.equal(await page.locator('#new-output').isVisible(),true);assert.equal(await count(),beforeFragments);
  await mark('read');await page.waitForFunction(()=>readState.model.get('a').value===false);assert.equal((await app.evaluate(()=>receipts.at(-1))).body.eventId,'01J00000000000000000000002');
  await page.evaluate(()=>{$('conversation').focus();transcript.scrollTop=0;});await app.evaluate(()=>unreads.a=true);
  const beforeNew=await count();await push('a','transcript',{id:'unseen',source:'assistant',text:'New committed output below the viewport',createdAt:'2026-11-24T12:02:00Z'},'01J00000000000000000000003');await page.waitForFunction(()=>readState.model.get('a').value===true);assert.equal(await count(),beforeNew,'Unseen committed output remains unread');
  await page.evaluate(()=>{transcript.scrollTop=transcript.scrollHeight;readState.schedule();});await page.waitForFunction(()=>readState.model.get('a').value===false);assert.equal((await app.evaluate(()=>receipts.at(-1))).body.eventId,'01J00000000000000000000003');
  await push('a','transcript',{id:'own-send',source:'user',clientKey:'fixture-own-send',text:'My queued message',createdAt:'2026-11-24T12:03:00Z'},'01J00000000000000000000004');await page.waitForFunction(()=>document.querySelector('[data-message-id="own-send"]'));await page.evaluate(()=>readState.refresh('a'));assert.equal(await page.evaluate(()=>readState.value(thread)),false,'Own send does not fabricate account unread');
  await app.evaluate(()=>global.failWrites=true);await mark('unread');await page.waitForFunction(()=>readState.model.get('a').error);const failedCount=await count();await page.waitForTimeout(900);assert.equal(await count(),failedCount,'Failed receipt never loops');await app.evaluate(()=>global.failWrites=false);await mark('unread');await page.waitForFunction(()=>readState.model.get('a').value===true&&!readState.model.get('a').pending);
  await page.evaluate(()=>{workTree.state.stale=false;workTree.state.updated=Date.now();liveStream.state='reconnecting';liveStream.health();});assert.equal(await page.locator('[data-id="a"] .working').count(),1,'Fresh poll remains animated through reconnect');
  await page.evaluate(()=>{workTree.state.fail(Error('Offline'));workTree.render();});assert.equal(await page.locator('[data-id="a"] .working').count(),0,'Stale data is static');
  await page.evaluate(()=>{workTree.state.stale=false;workTree.state.updated=Date.now();workTree.render();workTree.focus('a');});
  const sample=async()=>app.evaluate(async({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];if(w.isVisible()||w.isFocused())throw Error('Test window visible');return(await w.capturePage()).toPNG().toString('base64');});
  const indicator=page.locator('[data-id="a"] .work-indicator');
  assert.match(await indicator.getAttribute('data-frame'),/^(?:[0-9]|1[0-4])$/);
  const dimensions=await indicator.boundingBox();
  await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>!WorkingSpinner.stats.running()&&document.querySelector('[data-id="a"] .work-indicator').dataset.frame==='0');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const ticks=[0,4,8,10],frames=[await sample()];
  await page.emulateMedia({reducedMotion:'no-preference'});
  for(const tick of ticks.slice(1)){
    await page.waitForFunction(t=>document.querySelector('[data-id="a"] .work-indicator').dataset.frame===String(t),tick);
    frames.push(await sample());assert.deepEqual(await indicator.boundingBox(),dimensions);
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  const rect=await indicator.evaluate(n=>{const p=n.getBoundingClientRect();return {x:Math.floor(p.x),y:Math.floor(p.y),width:16,height:16};});
  const motion=await app.evaluate(({nativeImage,BrowserWindow},{frames,rect})=>{const size=BrowserWindow.getAllWindows()[0].getContentSize(),img=nativeImage.createFromBuffer(Buffer.from(frames[0],'base64')),factor=img.getSize().width/size[0];const r=Object.fromEntries(Object.entries(rect).map(([k,v])=>[k,Math.round(v*factor)]));const bits=frames.map(f=>nativeImage.createFromBuffer(Buffer.from(f,'base64')).crop(r).toBitmap());return bits.slice(1).map(b=>b.reduce((n,v,i)=>n+(Math.abs(v-bits[0][i])>40?1:0),0));},{frames,rect});assert.ok(motion.every(n=>n>50),'Spinner must change visible pixels: '+motion);
  const resumeFrame=await page.evaluate(()=>WorkingSpinner.stats.frames());
  await page.emulateMedia({reducedMotion:'no-preference'});await page.waitForFunction(frame=>WorkingSpinner.stats.running()&&WorkingSpinner.stats.frames()>frame,resumeFrame);
  await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>!WorkingSpinner.stats.running()&&document.querySelector('[data-id="a"] .work-indicator').dataset.frame==='0');
  await page.waitForTimeout(300);assert.equal(await indicator.getAttribute('data-frame'),'0');
  await page.emulateMedia({reducedMotion:'no-preference'});
  if(process.argv[2]){
    await fs.mkdir(process.argv[2],{recursive:true});await fs.writeFile(path.join(process.argv[2],'working-unread.png'),Buffer.from(frames[0],'base64'));
    const crops=await app.evaluate(({nativeImage,BrowserWindow},{frames,rect})=>{const factor=nativeImage.createFromBuffer(Buffer.from(frames[0],'base64')).getSize().width/BrowserWindow.getAllWindows()[0].getContentSize()[0];const r=Object.fromEntries(Object.entries(rect).map(([k,v])=>[k,Math.round(v*factor)]));return frames.map(f=>nativeImage.createFromBuffer(Buffer.from(f,'base64')).crop(r).toDataURL());},{frames,rect});
    const sheet=await page.evaluate(async ({crops,ticks})=>{const canvas=document.createElement('canvas');canvas.width=512;canvas.height=160;const ctx=canvas.getContext('2d');ctx.fillStyle='#1b1d1f';ctx.fillRect(0,0,512,160);ctx.fillStyle='#e7e8e9';ctx.font='13px monospace';for(let i=0;i<crops.length;i++){const image=new Image();image.src=crops[i];await image.decode();ctx.imageSmoothingEnabled=false;ctx.drawImage(image,i*128,10,120,120);ctx.fillText(ticks[i],i*128+30,150);}return canvas.toDataURL().split(',')[1];},{crops,ticks});
    await fs.writeFile(path.join(process.argv[2],'working-motion-contact.png'),Buffer.from(sheet,'base64'));
  }
  await page.evaluate(()=>showPicker('threads'));assert.equal(await count(),failedCount+1);assert.ok(await page.locator('#picker-list .unread-dot').count()>0);assert.ok(await page.locator('#picker-list .working').count()>0);await page.locator('#close-picker').click();
  await page.reload();await page.waitForFunction(()=>typeof readState!=='undefined'&&keyReady&&workTree.state.data.threads.length===2);assert.equal(await page.evaluate(()=>thread?.id??null),null);assert.equal(await page.evaluate(()=>readState.value(workTree.state.data.threads.find(i=>i.id==='a'))),true,'Reload starts from authoritative server unread');
  const scopedCount=await count();await page.evaluate(()=>changeConnection(()=>desk.setMode('mock')));await page.waitForFunction(()=>typeof readState!=='undefined'&&keyReady&&demoMode);assert.equal(await count(),scopedCount);assert.equal(await page.evaluate(()=>readState.model.items.has('a')),false,'Mock cannot inherit live receipts');
  await app.evaluate(()=>unreads.a=false);await page.evaluate(()=>changeConnection(()=>desk.connect('capy_'+'y'.repeat(43),false)));await page.waitForFunction(()=>typeof readState!=='undefined'&&keyReady&&!demoMode&&workTree.state.data.threads.length===2);assert.equal(await page.evaluate(()=>readState.value(workTree.state.data.threads.find(i=>i.id==='a'))),false,'Replacement account uses server read state');assert.equal(await count(),scopedCount);assert.deepEqual(errors,[]);
  await app.evaluate(()=>{unreads.a=true;gateMessages=true;});await page.evaluate(()=>workTree.refresh(true));await page.evaluate(()=>{globalThis.loading=openThread(workTree.state.data.threads.find(i=>i.id==='a'),{focus:'conversation'});});await page.waitForFunction(()=>messageBusy&&liveStream.state==='streaming');await push('a','transcript',{id:'history-a',source:'assistant',text:'Loading history'},'01J00000000000000000000005');await page.waitForTimeout(400);assert.equal(await count(),scopedCount,'Loading and streamed preview cannot mark read');await app.evaluate(()=>{gateMessages=false;releaseMessages();});await page.evaluate(()=>loading);await page.waitForFunction(()=>readState.model.get('a').value===false);assert.equal(await count(),scopedCount+1);
  console.log('PASS unread server receipts, selection/hidden/tail/explicit hold/revisit, cursor safety, hierarchy/filter, failures and motion pixels',JSON.stringify(motion));
 }finally{await app?.close();await fs.rm(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
