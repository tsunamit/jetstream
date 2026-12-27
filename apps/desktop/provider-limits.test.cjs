const test=require('node:test'),assert=require('node:assert/strict');
const {parseClaude,parseCodex,limits}=require('./provider-limits.cjs');
const {capacity,meters,service}=require('./conversation-settings.js');

test('Claude Code usage text becomes remaining windows with model scope',()=>{
  const windows=parseClaude('You are currently using your subscription\n\nCurrent session: 60% used · resets Aug 10 at 8:59pm (Asia/Seoul)\nCurrent week (all models): 96% used · resets Aug 13 at 7:59am (Asia/Seoul)\nCurrent week (Fable): 100% used · resets Aug 13 at 8am (Asia/Seoul)\nLast 24h · 507 requests');
  assert.deepEqual(windows.map(w=>[w.label,w.left,w.scope]),[['5h',40,null],['week',4,null],['week',0,'Fable']]);
  assert.equal(windows[0].resets,'Aug 10 at 8:59pm (Asia/Seoul)');
  assert.deepEqual(parseClaude('Estimated cost: $0.0000\nUsage: 0 input'),[]);
});
test('Claude Code usage lines may include progress through the window',()=>{
  const windows=parseClaude('Current session: 43% used · 3h 14m of 5h · resets Dec 13 at 1:50am (Europe/Warsaw)\nCurrent week (all models): 17.5% used · resets Dec 17 at 9am (Europe/Warsaw) · day 3 of 7\nCurrent week (Sonnet only): 20% used · day 3 of 7');
  assert.deepEqual(windows.map(w=>[w.label,w.left,w.scope,w.resets]),[['5h',57,null,'Dec 13 at 1:50am (Europe/Warsaw)'],['week',83,null,'Dec 17 at 9am (Europe/Warsaw)'],['week',80,'Sonnet',null]]);
});
test('Codex rate limits keep window lengths and model-specific limits apart',()=>{
  const main={limitId:'codex',primary:{usedPercent:25,windowDurationMins:300,resetsAt:1798761600},secondary:{usedPercent:90,windowDurationMins:10080}};
  const windows=parseCodex({rateLimits:main,rateLimitsByLimitId:{codex:main,other:{limitId:'other',normalModelSlug:'gpt-6-luna',primary:{usedPercent:50,windowDurationMins:1440}}}});
  assert.deepEqual(windows.map(w=>[w.label,w.left,w.scope]),[['5h',75,null],['week',10,null],['1d',50,'gpt-6-luna']]);
  assert.deepEqual(parseCodex(null),[]);
});
test('limits follow the selected model and the subscription that pays for it',()=>{
  const seat=(id,billing,route='member_seat')=>({id,name:id.split('/')[1],billing,route});
  assert.equal(service(seat('anthropic/claude-opus-5-6','Claude subscription')),'claude');
  assert.equal(service(seat('openai/gpt-6-sol','Codex')),'codex');
  assert.equal(service(seat('openai/gpt-6-sol','GitHub Copilot')),null);
  assert.equal(service(seat('openai/gpt-6-sol','OpenAI key','member_credential')),null);
  assert.equal(service(seat('anthropic/claude-opus-5-6','Capy API','capy')),null);
  const windows=[{label:'5h',left:40,scope:null},{label:'week',left:50,scope:null},{label:'week',left:3,scope:'Fable'}];
  const opus=capacity(seat('anthropic/claude-opus-5-6','Claude'),null,{windows});
  assert.deepEqual(opus.limits.map(l=>[l.label,l.left,l.low]),[['5h',40,false],['week',50,false]]);
  assert.deepEqual(meters(opus.limits).map(l=>[l.short,l.left,l.tightest]),[['5h',40,true],['wk',50,false]]);
  const fable=capacity(seat('anthropic/claude-fable-5','Claude'),null,{windows});
  assert.deepEqual(fable.limits.map(l=>l.label),['5h','week','Fable week']);
  assert.deepEqual(meters(fable.limits).map(l=>[l.short,l.left,l.low,l.tightest]),[['5h',40,false,false],['wk',3,true,true]]);
  assert.match(capacity(seat('anthropic/claude-opus-5-6','Claude'),null,{windows:[],error:'missing'}).note,/Install Claude Code/);
});
test('unknown usage sources never run a command',async()=>{await assert.rejects(limits('sh'),/Unknown usage source/);});
