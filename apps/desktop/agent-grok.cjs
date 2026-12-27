module.exports = {
  id:'grok', name:'Grok', command:'grok', login:'grok login', install:'https://docs.grok.com/build/overview', planned:true,
  create() { throw Error('Grok is not connected to Jetstream yet.'); }
};
