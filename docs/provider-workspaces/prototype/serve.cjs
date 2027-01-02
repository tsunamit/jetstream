'use strict';
const {spawn} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const app = path.resolve(__dirname, '../../../apps/desktop');
const option = (name, fallback) => process.argv.find(arg => arg.startsWith('--' + name + '='))?.slice(name.length + 3) ?? fallback;

function start({port, scene = 'settled', env = {}}) {
  let child, data, stopped = false;
  const run = name => {
    data = fs.mkdtempSync(path.join(os.tmpdir(), 'jetstream-spaces-'));
    child = spawn(process.execPath, ['-r', path.join(__dirname, 'fixture.cjs'), path.join(app, 'web/server.cjs'), '--port=' + port, '--data=' + data], {
      stdio:['ignore', 'inherit', 'inherit'],
      env:{PATH:process.env.PATH, HOME:'/Users/ryan', SPACES_DATA:data, SPACES_SCENE:name, CAPY_API_KEY:'capy_' + 'x'.repeat(43), ...env}
    });
    const own = data;
    child.on('exit', code => {
      fs.rmSync(own, {recursive:true, force:true});
      if (!stopped) setTimeout(run, [10, 11].includes(code) ? 0 : 1000, code === 11 ? 'fresh' : code === 10 ? 'settled' : name);
    });
  };
  run(scene);
  return () => { stopped = true; child.kill(); };
}
module.exports = {start};
if (require.main === module) {
  const stop = start({port:Number(option('port', 4320)), scene:option('scene', 'settled')});
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stop(); setTimeout(() => process.exit(0), 300); });
}
