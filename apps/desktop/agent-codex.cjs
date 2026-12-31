module.exports = {
  id:'codex', name:'Codex', command:'codex', login:'codex login', install:'https://learn.chatgpt.com/docs/codex/cli', planned:true,
  create() { throw Error('Codex is not connected to Jetstream yet.'); }
};
