const {CodeHostError} = require('./code-host.cjs');

function memoryHost({host, name, pulls, diff}) {
  return {
    host, name,
    async pulls(repo) { return {items:(await pulls(repo)).map(item => ({body:'', fork:false, draft:false, ...item}))}; },
    async diff(repo, number) {
      const files = await diff(repo, number);
      if (!files) throw new CodeHostError('not-found', name + ' no longer has this pull request. Refresh the list.');
      return {files};
    }
  };
}
module.exports = {memoryHost};
