const {createHash} = require('node:crypto');

class ProviderError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const opaque = value => typeof value === 'string' && value.length > 0 && value.length <= 256;
const methods = ['workspace','projects','threads','messages','send','messageAction','models','creationOptions','create','createCaptain','metadata','capacity','usage','readState','receipt','manage','context','linkMatches','attachment','agentList','answer','repositories','linkPulls'];
const required = {send:'send',messageAction:'unsend',models:'models',capacity:'capacity',usage:'capacity',creationOptions:'create',create:'create',createCaptain:'captainCreation',receipt:'read',manage:'manage',readState:'read',context:'links',linkMatches:'links',attachment:'attachments',repositories:'repositories',linkPulls:'pullLinks'};

class ProviderSession {
  constructor() { this.generation = 0; this.adapter = null; }
  use(adapter, accountScope) {
    this.adapter?.stop();
    this.generation++;
    this.adapter = adapter;
    this.scope = createHash('sha256').update(JSON.stringify([adapter.id,accountScope])).digest('hex').slice(0,24);
  }
  describe() {
    return {id:this.adapter.id, name:this.adapter.name, scope:this.scope, generation:this.generation, capabilities:this.adapter.capabilities, links:this.adapter.links ?? null, agents:this.adapter.agents ?? []};
  }
  async call(method, ...args) {
    if (!methods.includes(method)) throw new ProviderError('invalid','Unknown provider operation.');
    if (['agentList','answer'].includes(method) && !this.adapter.agents) throw new ProviderError('unsupported','Agents on this computer need Live mode.');
    const adapter = this.adapter, generation = this.generation, capability = required[method];
    if (capability && !adapter.capabilities[capability]?.supported) throw new ProviderError('unsupported',adapter.capabilities[capability]?.reason || 'This operation is unavailable.');
    if(method==='send' && args[3] && !adapter.capabilities.modelSelection.supported)throw new ProviderError('unsupported',adapter.capabilities.modelSelection.reason);
    if(method==='send' && args[4] && !adapter.capabilities.edit?.supported)throw new ProviderError('unsupported',adapter.capabilities.edit?.reason || 'Editing is unavailable.');
    if(['create','createCaptain'].includes(method))for(const [field,cap] of [['model','createModel'],['captainId','createCaptain'],['machineSize','createMachineSize']]){
      if(args[0]?.[field] && !adapter.capabilities[cap]?.supported)throw new ProviderError('unsupported',adapter.capabilities[cap]?.reason || 'This creation option is unavailable.');
    }
    try {
      const result = await adapter[method](...args);
      if (generation !== this.generation) throw new ProviderError('stale','Provider or account changed.');
      return result;
    } catch (error) {
      if (generation !== this.generation) throw new ProviderError('stale','Provider or account changed.');
      throw error;
    }
  }
  stream(input, page) {
    if (!input) { this.stop(page); return; }
    if (!this.adapter.capabilities.stream.supported) throw new ProviderError('unsupported',this.adapter.capabilities.stream.reason);
    if(!opaque(input.id) || !opaque(input.token))throw new ProviderError('invalid','Invalid stream subscription.');
    this.adapter.stream(input,page);
  }
  ack(token, sequence, page) { this.adapter.ack(token,sequence,page); }
  stop(page) { this.adapter?.stop(page); }
}
module.exports = {ProviderSession,ProviderError,opaque};
