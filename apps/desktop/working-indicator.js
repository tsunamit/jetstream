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
  const cursor='M8 3h2v1h2v1h1v1h2v1h1v2h-1v1h-2v1h-1v1h-2v1H8v-2h1V9h1V7H9V5H8z';
  const sparkColors=['#1558ac','#198ad6','#31d1ef','#b3fff9','#749cff'];
  const pulse=[0,1,1,0,-1,0,1,0,-1,-1,0,0,1,1,0,-1];
  const sparkTrail=pulse.map((_,tick)=>{
    const paths=['','','','',cursor];
    const wave=d=>pulse[(tick-d+pulse.length)%pulse.length];
    for(let d=0;d<=8;d++){
      const pixel=(y,color)=>{paths[color]+=`M${8-d} ${y}h1v1h-1z`;};
      const hot=wave(d+4);
      for(let side=0;side<2;side++){
        const y=7+side,sign=side?1:-1,spread=sign*wave(d);
        if(d<=7+spread)pixel(y,d<=2+hot?3:d<=4+hot?2:d<=6?1:0);
        if(d>=1&&d<=3+spread)pixel(y+sign,d<3?2:1);
        const spark=(tick+side*4)%8;
        if(d===spark+3)pixel(y+sign*(spark>2?3:2),spark<=1?2:spark<4?1:0);
      }
    }
    return paths;
  });
  const sparkEnds=sparkTrail.map((_,i)=>(i+1)*100);
  function fleet(captain){
    const planes=captain?[[2,1],[2,11],[8,3]]:[[6,2],[6,10]];
    const layer=document.createElement('canvas');
    layer.width=layer.height=16;
    const ctx=layer.getContext('2d'),nose=new Path2D(cursor);
    const sequence=Array.from({length:32},(_,frame)=>{
      const canvas=layer.cloneNode(),out=canvas.getContext('2d');
      out.globalCompositeOperation='lighter';
      planes.forEach(([x,y],i)=>{
        const lead=i===2,mid=lead?8:y+2,len=Math.min(x,lead?6:4);
        ctx.clearRect(0,0,16,16);
        for(let d=0;d<len;d++){
          const heat=Math.cos((Math.floor(frame/2)+i*5-d)*Math.PI/4);
          ctx.fillStyle=sparkColors[Math.max(0,Math.min(3,Math.round(2.45-2.1*d/len+.83*heat)))];
          ctx.fillRect(x-1-d,mid-1,d===0?2:1,2);
        }
        ctx.fillStyle=lead?'#c3a3ff':sparkColors[4];
        if(lead)ctx.fill(nose);
        else{
          ctx.fillRect(x,y,1,1);
          ctx.fillRect(x+1,y+1,3,2);
          ctx.fillRect(x,y+3,1,1);
        }
        const delay=lead?0:(i+1)*200;
        const dy=(1-Math.cos((frame*50-delay)*Math.PI/800))/2;
        out.globalAlpha=1-dy;out.drawImage(layer,0,0);
        out.globalAlpha=dy;out.drawImage(layer,0,1);
      });
      return canvas;
    });
    return {sequence,ends:sequence.map((_,i)=>(i+1)*50)};
  }
  const trailRows=[6,7,8,9];
  const embers=[
    [[2,3], [0,7], [4], [0,4,5]],
    [[1,2,6], [6], [3], [3,4]],
    [[0,1,5], [5], [2], [2,3]],
    [[0,4], [4,8], [1], [1,2,6]],
    [[3,6], [7,8], [0,3], [0,1,5]],
    [[2,5], [6,7], [2], [0,4]],
    [[1,4], [5,6], [1], [3,6]],
    [[0,3], [4,5], [0], [2,5]],
    [[2,6], [3,4], [8], [1,4]],
    [[1,5,6], [2,3], [7], [0,3]],
    [[0,4,5], [1,2], [6], [2,6]],
    [[3,4], [0,1,8], [5], [1,5,6]]
  ].map(frame=>{
    let path=cursor;
    frame.forEach((pixels,row)=>{
      for(const x of pixels)path+=`M${x} ${trailRows[row]}h1v1h-1z`;
    });
    return [path];
  });
  const emberEnds=embers.map((_,i)=>(i+1)*110);
  const animations={
    'spark-trail':{sequence:sparkTrail,ends:sparkEnds,colors:sparkColors},
    embers:{sequence:embers,ends:emberEnds,colors:['currentColor']},
    wingtip:{sequence:wingtip,ends:wingtipEnds},
    'full-square':{sequence:fullSquare,ends:fullSquareEnds}
  };
  let current=animations['spark-trail'],frames=0;
  const stats={frames:()=>frames,hosts:()=>hosts.size,running:()=>[...hosts.values()].some(record=>record.timer)};
  function offsetFor(key){
    let hash=2166136261;
    for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);
    return hash>>>0;
  }
  function render(record,elapsed){
    const {host,svg}=record;
    const {sequence,ends,colors}=record.fixed||current;
    const phase=elapsed%ends.at(-1);
    const index=ends.findIndex(end=>phase<end);
    const delay=ends[index]-phase;
    const frame=sequence[index];
    if(record.frame===frame)return delay;
    host.dataset.frame=index;
    if(record.canvas){
      record.canvas.clearRect(0,0,16,16);
      record.canvas.drawImage(frame,0,0);
    }else if(colors){
      if(record.paths?.length!==colors.length){
        record.paths=colors.map(color=>{
          const path=document.createElementNS(svg.namespaceURI,'path');
          path.setAttribute('shape-rendering','crispEdges');
          path.setAttribute('fill',color);
          return path;
        });
        record.dots=null;
        svg.replaceChildren(...record.paths);
      }
      frame.forEach((path,i)=>{
        if(record.frame?.[i]!==path)record.paths[i].setAttribute('d',path);
      });
    }else{
      if(!record.dots){
        record.dots=makeDots(svg);
        record.paths=null;
        svg.replaceChildren(...record.dots);
      }
      frame.forEach((opacity,i)=>{
        if(record.frame?.[i]!==opacity)record.dots[i].setAttribute('opacity',opacity);
      });
    }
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
    current=animations[style]||animations['spark-trail'];
    for(const record of hosts.values()){
      if(record.fixed)continue;
      if(record.timer){
        clearTimeout(record.timer);
        tick(record);
      }else render(record,0);
    }
  }
  function makeDots(svg){
    return fullSquare[0].map((_,i)=>{
      const dot=document.createElementNS(svg.namespaceURI,'rect');
      dot.setAttribute('x',1.2+5*(i%3));
      dot.setAttribute('y',1.2+5*Math.floor(i/3));
      dot.setAttribute('width',3.6);
      dot.setAttribute('height',3.6);
      return dot;
    });
  }
  function mount(host,key='agent-phase',style){
    if(hosts.has(host)){
      if(hosts.get(host).style===style)return;
      unmount(host);
    }
    const record={host,style,offset:offsetFor(key),visible:false,timer:0};
    if(style==='escorts'||style==='crew-only'){
      record.fixed=animations[style]??=fleet(style==='escorts');
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=16;
      record.canvas=canvas.getContext('2d');
      host.replaceChildren(canvas);
    }else{
      record.fixed=animations[style];
      record.svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      record.svg.setAttribute('viewBox','0 0 16 16');
      host.replaceChildren(record.svg);
    }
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
