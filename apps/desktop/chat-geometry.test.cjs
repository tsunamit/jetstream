const {test}=require('node:test');
const assert=require('node:assert/strict');
const {adjacent,reveal,pan}=require('./chat-geometry.js');
test('visual rows search neighboring geometry, not logical paragraphs, with logarithmic probes',()=>{
 let probes=0;
 const rect=p=>{probes++;return {top:Math.floor(p/40)*20,bottom:Math.floor(p/40)*20+18,left:p%40*8,right:p%40*8+8};};
 assert.deepEqual(adjacent(1000000,7,1,rect),{from:40,to:79,rect:{top:20,bottom:38,left:0,right:8}});
 assert.ok(probes<70,probes);
 probes=0;
 assert.deepEqual(adjacent(1000000,47,-1,rect),{from:0,to:39,rect:{top:0,bottom:18,left:312,right:320}});
 assert.ok(probes<70,probes);
 assert.equal(adjacent(80,40,1,rect),null);
 assert.equal(adjacent(80,0,-1,rect),null);
 assert.equal(adjacent(0,0,1,rect),null);
});
test('revealing a row keeps it whole and leaves a readable tall object in place',()=>{
 const view={top:100,bottom:400};
 assert.equal(reveal({top:120,bottom:140},view),0);
 assert.equal(reveal({top:500,bottom:520},view),300);
 assert.equal(reveal({top:350,bottom:600},view),200,'An object that fits is shown whole');
 assert.equal(reveal({top:380,bottom:1000},view,1),280);
 assert.equal(reveal({top:-600,bottom:120},view,-1),-280);
 assert.equal(reveal({top:200,bottom:1000},view,1),0);
 assert.equal(reveal({top:0,bottom:0},view),0,'Text without a box never scrolls');
});
test('a tall object scrolls by half a view until its edge shows',()=>{
 const view={top:100,bottom:400};
 assert.equal(pan({top:100,bottom:800},view,1),150);
 assert.equal(pan({top:-200,bottom:500},view,1),100);
 assert.equal(pan({top:-300,bottom:400},view,1),0);
 assert.equal(pan({top:-300,bottom:400},view,-1),-150);
 assert.equal(pan({top:350,bottom:600},view,1),0);
 assert.equal(pan({top:500,bottom:1200},view,1),0);
});
