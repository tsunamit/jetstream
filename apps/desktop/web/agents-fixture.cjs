'use strict';
require('./create-fixture.cjs');
let turn = 0;
require('../agents.cjs').splice(0, Infinity, ...['codex', 'claude'].map(id => ({
  id, name:id === 'codex' ? 'Codex' : 'Claude', command:id, login:id + ' login', install:'https://example.com',
  create({emit}) {
    const open = new Map();
    return {
      status:async () => id === 'claude' ? {state:'signed-out'} : {state:'ready', account:'you@example.com'},
      models:async () => ({items:[{id:'big', name:'Big', reasoningModes:['low','high']}], default:'big'}),
      async prompt(thread, {text, model}) {
        const call = 'c' + ++turn;
        process.send?.({agent:id, cwd:thread.cwd, sessionId:thread.sessionId, text, model});
        emit(thread.id, {type:'session', sessionId:'native-' + id});
        emit(thread.id, {type:'text', callId:call, text:'I will check '});
        emit(thread.id, {type:'text', callId:call, text:'the folder.'});
        if (!text.includes('ask first')) return;
        emit(thread.id, {type:'approval', approval:{id:'0', title:'Run a command', detail:'rm -rf build', options:[{id:'yes', label:'Allow once', kind:'allow-once'}, {id:'no', label:'Decline', kind:'reject-once'}]}});
        open.set(thread.id, call);
      },
      async answer(thread, approvalId, optionId) {
        const call = open.get(thread.id);
        emit(thread.id, {type:'message', callId:call, source:'assistant', text:'I will check the folder.', model:'big'});
        emit(thread.id, {type:'message', callId:call + '-tool', source:'tool', text:'rm -rf build', tool:'Shell'});
        emit(thread.id, {type:'message', callId:call + '-end', source:'assistant', text:'You chose ' + optionId + '.', model:'big'});
        emit(thread.id, {type:'turn-end', outcome:'settled'});
      },
      async interrupt(thread) { emit(thread.id, {type:'turn-end', outcome:'interrupted'}); },
      dispose() {}
    };
  }
})));
