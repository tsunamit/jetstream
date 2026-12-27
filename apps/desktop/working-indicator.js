(function(root){
  const INTERVAL=160,hosts=new Map(),motion=matchMedia('(prefers-reduced-motion: reduce)');
  const flicker=[.8,.23,.56,.14,.94,.68,.38,.84,.08,.52,.97,.44,.73,.12,.66];
  const flare=[.45,.96,.52,.22];
  const fullSquare=flicker.map((level,tick)=>Array.from({length:9},(_,i)=>{
    if(i===2||i===8)return 0;
    if(i===1||i===7)return flare[tick-(i===1?3:9)]??0;
    const base=i===3?.8:i===4?.64:i===5?.34:.38;
    const heat=.4*level+.6*flicker[(tick+i*4)%flicker.length];
    return base+(1-base)*heat;
  }).map(value=>Math.min(1,value/.75)));
  const wingtipOrder=[0,1,2,3,4,6];
  const wingtip=[6,5,4,3,2,1,0,1,2,3,4,5].map(count=>{
    const lit=wingtipOrder.slice(0,count);
    return Array.from({length:9},(_,i)=>!count&&i===0 ? .35 : Number(lit.includes(i)));
  });
  const fullSquareEnds=fullSquare.map((_,i)=>(i+1)*INTERVAL);
  const wingtipEnds=[240,330,390,440,490,560,660,790,890,980,1070,1200];
  const animation=style=>style==='wingtip'?wingtip:fullSquare;
  let current=fullSquare,frames=0;
  const stats={frames:()=>frames,hosts:()=>hosts.size,running:()=>[...hosts.values()].some(record=>record.timer)};
  function offsetFor(key){
    let hash=2166136261;
    for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);
    return hash>>>0;
  }
  function render(record,elapsed){
    const {host,dots}=record;
    const sequence=record.preview||current;
    const ends=sequence===wingtip?wingtipEnds:fullSquareEnds;
    const phase=elapsed%ends.at(-1);
    const index=ends.findIndex(end=>phase<end);
    const delay=ends[index]-phase;
    const frame=sequence[index];
    if(record.frame===frame)return delay;
    host.dataset.frame=index;
    frame.forEach((opacity,i)=>{
      if(record.frame?.[i]!==opacity)dots[i].setAttribute('opacity',opacity);
    });
    record.frame=frame;
    frames++;
    return delay;
  }
  function tick(record){
    const elapsed=performance.now()+record.offset;
    const delay=render(record,elapsed);
    record.timer=setTimeout(()=>tick(record),Math.ceil(delay));
  }
  function update(record){
    if(record.visible&&!document.hidden&&!motion.matches&&navigator.onLine){
      if(!record.timer)tick(record);
    }else{
      clearTimeout(record.timer);
      record.timer=0;
      if(motion.matches)render(record,0);
    }
  }
  function reconcile(){for(const record of hosts.values())update(record);}
  const observer=new IntersectionObserver(entries=>{
    for(const e of entries){
      const record=hosts.get(e.target);
      if(record){record.visible=e.isIntersecting;update(record);}
    }
  });
  function setStyle(style){
    current=animation(style);
    for(const record of hosts.values()){
      if(record.preview)continue;
      if(record.timer){
        clearTimeout(record.timer);
        tick(record);
      }else render(record,0);
    }
  }
  function mount(host,key='agent-phase',preview){
    if(hosts.has(host))return;
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 16 16');
    const dots=fullSquare[0].map((_,i)=>{
      const dot=document.createElementNS(svg.namespaceURI,'rect');
      dot.setAttribute('x',1.2+5*(i%3));
      dot.setAttribute('y',1.2+5*Math.floor(i/3));
      dot.setAttribute('width',3.6);
      dot.setAttribute('height',3.6);
      return dot;
    });
    svg.append(...dots);
    host.replaceChildren(svg);
    const record={host,dots,preview:preview&&animation(preview),offset:offsetFor(key),visible:false,timer:0};
    hosts.set(host,record);
    render(record,motion.matches?0:performance.now()+record.offset);
    observer.observe(host);
    if(!host.isConnected)queueMicrotask(()=>{if(!host.isConnected)unmount(host);});
  }
  function unmount(host){
    clearTimeout(hosts.get(host)?.timer);
    observer.unobserve(host);
    hosts.delete(host);
    delete host.dataset.frame;
    host.replaceChildren();
  }
  new MutationObserver(changes=>{
    if(changes.some(change=>change.removedNodes.length))for(const host of hosts.keys())if(!host.isConnected)unmount(host);
  }).observe(document.body,{childList:true,subtree:true});
  motion.addEventListener('change',reconcile);document.addEventListener('visibilitychange',reconcile);window.addEventListener('offline',reconcile);window.addEventListener('online',reconcile);
  root.WorkingSpinner={mount,unmount,setStyle,stats};
})(globalThis);
