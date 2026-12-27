module.exports = {
  id:'claude', name:'Claude', command:'claude', login:'claude auth login', install:'https://code.claude.com/docs/en/overview', planned:true,
  create() { throw Error('Claude is not connected to Jetstream yet.'); }
};
