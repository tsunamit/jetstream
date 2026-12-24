(function(root){
  const FRAMES='|/-\\',INTERVAL=125,hosts=new Map(),motion=matchMedia('(prefers-reduced-motion: reduce)');
  let timer=0,index=0,frames=0;
  const stats={frames:()=>frames,hosts:()=>hosts.size,running:()=>!!timer};
  function paint(next){index=next;frames++;for(const host of hosts.keys())host.dataset.frame=FRAMES[index];}
  function prune(){for(const [host,record] of hosts)if(host.isConnected)record.connected=true;else if(record.connected){observer.unobserve(host);hosts.delete(host);}}
  function eligible(){
    if(document.hidden||motion.matches||!navigator.onLine)return false;
    for(const record of hosts.values())if(record.visible)return true;
    return false;
  }
  function reconcile(){
    prune();
    if(eligible()){if(!timer)timer=setInterval(()=>paint((index+1)%FRAMES.length),INTERVAL);}
    else {clearInterval(timer);timer=0;if(motion.matches&&index)paint(0);}
  }
  const observer=new IntersectionObserver(entries=>{for(const e of entries){const record=hosts.get(e.target);if(record)record.visible=e.isIntersecting;}reconcile();});
  function mount(host){
    if(hosts.has(host))return;
    host.replaceChildren();host.dataset.frame=FRAMES[index];hosts.set(host,{visible:false,connected:host.isConnected});observer.observe(host);queueMicrotask(()=>{if(!host.isConnected)unmount(host);else reconcile();});reconcile();
  }
  function unmount(host){observer.unobserve(host);hosts.delete(host);delete host.dataset.frame;host.replaceChildren();reconcile();}
  new MutationObserver(reconcile).observe(document.body,{childList:true,subtree:true});
  motion.addEventListener('change',reconcile);document.addEventListener('visibilitychange',reconcile);window.addEventListener('offline',reconcile);window.addEventListener('online',reconcile);
  root.WorkingSpinner={mount,unmount,stats};
})(globalThis);
