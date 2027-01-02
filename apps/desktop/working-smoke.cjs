const {_electron}=require('./test-support.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
(async()=>{
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'capy-working-'));let app;
  try{
    app=await _electron.launch({args:['.','--demo','--user-data-dir='+profile],env:{...process.env,CAPY_API_KEY:''}});
    const page=await app.firstWindow(),errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.getByRole('heading',{name:'Tighten the release checklist'}).waitFor();await page.waitForFunction(()=>keyReady&&!navigating&&!messageBusy);
    await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>!WorkingSpinner.stats.running());
    await page.evaluate(()=>{
      document.querySelectorAll('.work-indicator').forEach(node=>WorkingSpinner.unmount(node));$('threads').replaceChildren();
      globalThis.fixtureRows=new Map();
      globalThis.fixtureRow=(id,item,fresh=true)=>{
        const li=document.createElement('li'),button=document.createElement('button'),meta=document.createElement('span'),name=document.createElement('span');
        button.className='tree-row thread-unread';button.dataset.id=id;button.setAttribute('aria-current',String(id==='fresh'));meta.className='thread-meta';meta.textContent=item.status;name.className='thread-name';name.textContent=id==='fresh'?'Checking the release package':id+' fixture';button.append(meta,name);li.append(button);
        const before=JSON.stringify(item);workIndicator(button,item,fresh);if(JSON.stringify(item)!==before)throw Error('Indicator mutated status/unread metadata');$('threads').append(li);fixtureRows.set(id,{li,button,item});return button;
      };
      fixtureRow('fresh',{status:'working',hasUnreads:true});fixtureRow('stale',{status:'working',hasUnreads:true},false);fixtureRow('idle',{status:'idle',hasUnreads:true});fixtureRow('archived',{status:'working',archived:true,hasUnreads:true});
      Object.defineProperty(navigator,'onLine',{configurable:true,value:false});fixtureRow('offline',{status:'working',hasUnreads:true});delete navigator.onLine;
    });
    await page.waitForFunction(()=>WorkingSpinner.stats.hosts()===1);
    assert.equal(await page.locator('.work-indicator.working').count(),1);
    assert.equal(await page.locator('[data-id="fresh"] .work-indicator[data-frame]').count(),1);
    for(const id of ['stale','archived','offline']){assert.equal(await page.locator('[data-id="'+id+'"] .work-indicator').innerText(),'◇');assert.match(await page.locator('[data-id="'+id+'"] .work-indicator').getAttribute('title'),/Last known/);}
    assert.equal(await page.locator('[data-id="idle"] .work-indicator').isHidden(),true);
    assert.equal(await page.locator('[data-id="fresh"] .work-indicator').getAttribute('aria-hidden'),'true');
    const native=await page.locator('[data-id="fresh"] .work-indicator').boundingBox();assert.equal(native.width,16);assert.equal(native.height,16);
    const ember=page.locator('[data-id="fresh"] .work-indicator path');
    const sparkFrame=await ember.evaluateAll(paths=>paths.map(path=>[path.getAttribute('fill'),path.getAttribute('d')]));
    assert.deepEqual(sparkFrame.map(([fill])=>fill),['#1558ac','#198ad6','#31d1ef','#b3fff9','#749cff']);
    await page.evaluate(()=>$('open-settings').click());
    const embers=page.getByRole('radio',{name:'Embers'}),fullSquare=page.getByRole('radio',{name:'Full square'}),wingtip=page.getByRole('radio',{name:'Wingtip'});
    assert.equal(await page.getByRole('radio',{name:'Spark Trail'}).isChecked(),true);
    assert.deepEqual(await page.locator('#spinner-options label:has(input[value="spark-trail"]) path').evaluateAll(paths=>paths.map(path=>[path.getAttribute('fill'),path.getAttribute('d')])),sparkFrame);
    await embers.check();
    assert.equal(await embers.isChecked(),true);
    const firstFrame=await ember.getAttribute('d');
    assert.equal(await page.locator('#spinner-options label:has(input[value="embers"]) path').getAttribute('d'),firstFrame);
    await fullSquare.check();
    const grid=await page.locator('[data-id="fresh"] .work-indicator').evaluate(n=>({frame:n.dataset.frame,text:n.textContent,dots:[...n.querySelectorAll('rect')].map(dot=>['x','y','width','height','opacity'].map(key=>Number(dot.getAttribute(key))))}));
    assert.equal(grid.frame,'0');assert.equal(grid.text,'');
    assert.deepEqual(grid.dots.map(dot=>dot.slice(0,4)),Array.from({length:9},(_,i)=>[1.2+i%3*5,1.2+Math.floor(i/3)*5,3.6,3.6]));
    assert.deepEqual(grid.dots.map(dot=>dot[4]),[1,0,0,1,1,1,1,0,0]);
    assert.equal(await fullSquare.isChecked(),true);
    await wingtip.check();
    const dots=selector=>page.locator(selector+' rect').evaluateAll(nodes=>nodes.map(node=>Number(node.getAttribute('opacity'))));
    const wing=[1,1,1,1,1,0,1,0,0];
    assert.deepEqual(await dots('[data-id="fresh"] .work-indicator'),wing);
    assert.deepEqual(await dots('#spinner-options label:has(input[value="full-square"])'),grid.dots.map(dot=>dot[4]));
    assert.deepEqual(await dots('#spinner-options label:last-child'),wing);
    assert.equal(await page.evaluate(()=>WorkingSpinner.stats.running()),false);
    await embers.check();
    assert.equal(await ember.getAttribute('d'),firstFrame);
    await fullSquare.check();
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>WorkingSpinner.stats.hosts()===1);
    await settle();await capture('working-spinner.png');
    if(process.argv[2]){const png=await app.evaluate(async({BrowserWindow},rect)=>{const w=BrowserWindow.getAllWindows()[0],image=await w.capturePage(),factor=image.getSize().width/w.getContentSize()[0];return image.crop(Object.fromEntries(Object.entries(rect).map(([key,value])=>[key,Math.round(value*factor)]))).toPNG().toString('base64');},native);await fs.writeFile(path.join(process.argv[2],'spinner-native.png'),Buffer.from(png,'base64'));}
    await page.emulateMedia({reducedMotion:'no-preference'});await page.waitForFunction(()=>WorkingSpinner.stats.running());
    await page.waitForFunction(()=>document.querySelector('[data-id="fresh"] .work-indicator rect:nth-child(2)').getAttribute('opacity')==='0.6');
    await page.evaluate(()=>{for(let i=0;i<80;i++)fixtureRow('many-'+i,{status:'working',hasUnreads:false});});await page.waitForFunction(()=>WorkingSpinner.stats.hosts()===81);
    await settle();
    const sample=await page.evaluate(async()=>{
      const icons=[...document.querySelectorAll('.work-indicator[data-frame]')];
      const times=icons.map(()=>[]),start=performance.now();
      const observer=new MutationObserver(changes=>{
        for(const change of changes)times[icons.indexOf(change.target)].push(performance.now()-start);
      });
      observer.observe($('threads'),{subtree:true,attributes:true,attributeFilter:['data-frame']});
      await new Promise(resolve=>setTimeout(resolve,800));
      observer.disconnect();
      const active=times.filter(t=>t.length);
      const phases=new Set(icons.filter((_,i)=>times[i].length).map(icon=>icon.dataset.frame));
      return {elapsed:performance.now()-start,counts:active.map(t=>t.length),phases:phases.size,
        spread:Math.max(...active.map(t=>t[0]))-Math.min(...active.map(t=>t[0])),last:times.at(-1).length};
    });
    console.log('Independent clock sample',JSON.stringify(sample));
    assert.ok(sample.counts.length>1&&sample.phases>1&&sample.spread>30);
    assert.ok(sample.counts.every(n=>n>=3&&n<=Math.ceil(sample.elapsed/160)+1));
    assert.equal(sample.last,0);
    await page.waitForFunction(()=>Number(fixtureRows.get('fresh').button.querySelector('.work-indicator').dataset.frame)>1);
    assert.ok(await page.evaluate(()=>{
      const {button,item}=fixtureRows.get('fresh'),icon=button.querySelector('.work-indicator');
      const before=Number(icon.dataset.frame);
      icon.remove();
      workIndicator(button,item);
      const after=Number(button.querySelector('.work-indicator').dataset.frame);
      return after===before||after===(before+1)%15;
    }));
    await page.evaluate(()=>{for(const [id,row]of fixtureRows)if(id.startsWith('many-'))row.li.remove();});await page.waitForFunction(()=>WorkingSpinner.stats.hosts()===1);
    await page.evaluate(()=>{fixtureRows.get('fresh').li.style.transform='translateY(2000px)';});await page.waitForFunction(()=>!WorkingSpinner.stats.running());
    const offscreen=await page.evaluate(()=>WorkingSpinner.stats.frames());await page.waitForTimeout(220);assert.equal(await page.evaluate(()=>WorkingSpinner.stats.frames()),offscreen);
    await page.evaluate(()=>{fixtureRows.get('fresh').li.style.transform='';});await page.waitForFunction(()=>WorkingSpinner.stats.running());
    await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:false});window.dispatchEvent(new Event('offline'));});await page.waitForFunction(()=>!WorkingSpinner.stats.running());
    const offline=await page.evaluate(()=>WorkingSpinner.stats.frames());await page.waitForTimeout(220);assert.equal(await page.evaluate(()=>WorkingSpinner.stats.frames()),offline);
    await page.evaluate(()=>{delete navigator.onLine;window.dispatchEvent(new Event('online'));});await page.waitForFunction(()=>WorkingSpinner.stats.running());
    await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>!WorkingSpinner.stats.running()&&document.querySelector('[data-id="fresh"] .work-indicator').dataset.frame==='0');const reduced=await clockState();await page.waitForTimeout(220);assert.deepEqual(await clockState(),reduced);await capture('working-static.png');
    await page.evaluate(()=>{const {button,item}=fixtureRows.get('fresh');workIndicator(button,{...item,status:'idle'},true);});assert.equal(await page.locator('[data-id="fresh"] .work-indicator').isHidden(),true);assert.equal(await page.locator('[data-id="fresh"]').evaluate(n=>n.classList.contains('thread-unread')),true);assert.equal(await page.evaluate(()=>WorkingSpinner.stats.hosts()),0);
    await page.emulateMedia({reducedMotion:'no-preference'});assert.equal(await page.evaluate(()=>WorkingSpinner.stats.running()),false);
    await page.evaluate(()=>{const {button,item}=fixtureRows.get('fresh');workIndicator(button,item,true);});await page.waitForFunction(()=>WorkingSpinner.stats.running());await page.evaluate(()=>fixtureRows.get('fresh').li.remove());await page.waitForFunction(()=>WorkingSpinner.stats.hosts()===0&&!WorkingSpinner.stats.running());
    await page.evaluate(()=>fixtureRow('zoom',{status:'working',hasUnreads:false}));
    await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>!WorkingSpinner.stats.running());
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(640,600));
    for(const zoom of [.5,1,2]){
      await app.evaluate(({BrowserWindow},zoom)=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(zoom),zoom);await settle();
      const rect=await page.locator('[data-id="zoom"] .work-indicator').boundingBox();assert.equal(rect.width,16);assert.equal(rect.height,16);
      if(zoom===1){await page.locator('[data-id="zoom"]').scrollIntoViewIfNeeded();await settle();await capture('spinner-minimum.png');}
      assert.deepEqual(await page.evaluate(()=>({x:scrollX,y:scrollY,w:document.documentElement.scrollWidth<=innerWidth,h:document.documentElement.scrollHeight<=innerHeight})),{x:0,y:0,w:true,h:true});
    }
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1));
    await page.evaluate(()=>{
      const captain={id:'cap',isCaptain:true,title:'Flight',status:'waiting',hasUnreads:true,projectId:'p'};
      const threads=['one','two'].map(id=>({id,title:id,parentId:'cap',projectId:'p',status:'working'}));
      workTree.enabled=true;
      workTree.config={...WorkTree.defaults(),project:'all',sections:['captains'],mode:'tree'};
      workTree.state.accept({projects:[{id:'p',name:'Test'}],captains:[captain],threads,activity:[]});
      workTree.controls();
      workTree.render();
    });
    const captain=page.locator('#threads button[data-id="cap"]');
    assert.equal(await captain.locator('.fleet:not(.working)[data-frame="0"] canvas').count(),1);
    assert.equal(await captain.locator('[data-state="waiting"]').count(),1);
    const corner=await captain.locator('.unread-dot').boundingBox();
    await page.evaluate(()=>{workTree.state.data.captains[0].status='working';workTree.render();});
    assert.equal(await captain.locator('.fleet.working canvas').count(),1);
    assert.deepEqual(await captain.locator('.unread-dot').boundingBox(),corner);
    await page.evaluate(()=>{workTree.state.updated-=120000;workTree.render();});
    assert.equal(await captain.locator('.fleet').count(),0);
    await page.evaluate(()=>{workTree.state.updated=Date.now();workTree.state.data.threads[0].archived=true;workTree.render();});
    assert.equal(await captain.locator('.working svg').count(),1);
    await page.evaluate(()=>$('open-settings').click());
    await wingtip.check();
    await page.reload();
    await page.evaluate(()=>$('open-settings').click());
    assert.equal(await wingtip.isChecked(),true);
    await page.evaluate(()=>{
      const icon=document.createElement('span');
      icon.id='persisted-spinner';
      $('app-settings').prepend(icon);
      WorkingSpinner.mount(icon,'fixture');
    });
    assert.deepEqual(await dots('#persisted-spinner'),wing);
    assert.deepEqual(errors,[]);console.log('PASS working indicator: fresh/stale/offline/archived/settled parity, unread/aria preservation, independent visible clocks across 81 rows, remount continuity, removal/offscreen stop, reduced motion, 16px footprint and 50–200% minimum-window root bounds');
    async function clockState(){return page.evaluate(()=>({frames:WorkingSpinner.stats.frames(),frame:document.querySelector('[data-id="fresh"] .work-indicator').dataset.frame}));}
    async function settle(){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
    async function capture(name){if(!process.argv[2])return;await fs.mkdir(process.argv[2],{recursive:true});const png=await app.evaluate(async({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];if(w.isVisible()||w.isFocused())throw Error('Visible test window');return(await w.capturePage()).toPNG().toString('base64');});await fs.writeFile(path.join(process.argv[2],name),Buffer.from(png,'base64'));}
  }finally{await app?.close();await fs.rm(profile,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
