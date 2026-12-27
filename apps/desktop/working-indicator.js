(function(root){
  const INTERVAL=160,hosts=new Map(),motion=matchMedia('(prefers-reduced-motion: reduce)');
  const flicker=[.8,.23,.56,.14,.94,.68,.38,.84,.08,.52,.97,.44,.73,.12,.66];
  const flare=[.45,.96,.52,.22];
  const FRAMES=flicker.map((level,tick)=>Array.from({length:9},(_,i)=>{
    if(i===2||i===8)return 0;
    if(i===1||i===7)return flare[tick-(i===1?3:9)]??0;
    const base=i===3?.8:i===4?.64:i===5?.34:.38;
    const heat=.4*level+.6*flicker[(tick+i*4)%flicker.length];
    return base+(1-base)*heat;
  }).map(value=>Math.min(1,value/.75)));
  let timer=0,index=0,frames=0;
  const stats={frames:()=>frames,hosts:()=>hosts.size,running:()=>!!timer};
  function render(host,dots){
    host.dataset.frame=index;
    FRAMES[index].forEach((opacity,i)=>dots[i].setAttribute('opacity',opacity));
  }
  function paint(next){index=next;frames++;for(const [host,record] of hosts)render(host,record.dots);}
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
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 16 16');
    const dots=FRAMES[0].map((_,i)=>{
      const dot=document.createElementNS(svg.namespaceURI,'rect');
      dot.setAttribute('x',1.2+5*(i%3));
      dot.setAttribute('y',1.2+5*Math.floor(i/3));
      dot.setAttribute('width',3.6);
      dot.setAttribute('height',3.6);
      return dot;
    });
    svg.append(...dots);
    host.replaceChildren(svg);
    render(host,dots);
    hosts.set(host,{dots,visible:false,connected:host.isConnected});observer.observe(host);queueMicrotask(()=>{if(!host.isConnected)unmount(host);else reconcile();});reconcile();
  }
  function unmount(host){observer.unobserve(host);hosts.delete(host);delete host.dataset.frame;host.replaceChildren();reconcile();}
  new MutationObserver(reconcile).observe(document.body,{childList:true,subtree:true});
  motion.addEventListener('change',reconcile);document.addEventListener('visibilitychange',reconcile);window.addEventListener('offline',reconcile);window.addEventListener('online',reconcile);
  root.WorkingSpinner={mount,unmount,stats};
})(globalThis);
