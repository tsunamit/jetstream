const fs = require('node:fs/promises');
const path = require('node:path');
const {capyProvider} = require('./provider-capy.cjs');
const {ProviderSession, ProviderError, opaque} = require('./provider.cjs');
const {withAgents} = require('./provider-agents.cjs');
const {AgentHost} = require('./agent-host.cjs');
const {demo} = require('./demo.cjs');
const {isMarkdown} = require('./reference-targets.js');
const {MAX_BYTES, download, videoType, isHTML, isAudio, isVideo, Previews} = require('./media.cjs');
const changelog = require('./changelog.cjs');
const {LinkIndex} = require('./link-index.cjs');
const {CodeHosts, problems} = require('./code-host.cjs');
const {githubHost} = require('./code-host-github.cjs');
const {sampleHost} = require('./demo-pulls.cjs');
const {Pulls} = require('./pulls.cjs');
const WorkTree = require('./sidebar-state.js');
const TaskBoard = require('./task-board.js');
const Workspace = require('./workspace.cjs');
const ConversationSettings = require('./conversation-settings.js');

const writes = ['send','messageAction','createThread','createCaptain','threadReceipt','threadAction'];
const connectionSafe = ['status','changelog','hostStats','keymaps','saveKeymaps','copyText','notifyPermission','notify','zoomState','layoutState','saveLayout','userConfig','reloadConfig','saveConfig','openConfig','migrateToolActivity','migratePreferences','configText','saveConfigText','completeConfig'];
const errorCodes = ['unsupported','stale','invalid','unauthorized','forbidden','not-found','rate-limited',...Object.keys(problems)];
const linkSyncEvery = 30 * 60000, linkRetryAfter = 60000;
const redact = message => message.replace(/capy_[A-Za-z0-9_-]+/g, '[redacted]');

function createDesk({directory, restart, publish, saveFile, platform, onChange = () => {}, createAdapter = capyProvider, agents = new AgentHost({directory:path.join(directory, 'agents')}), codeHosts = [githubHost(), sampleHost()]}) {
  const provider = new ProviderSession();
  const previews = new Previews();
  const fixture = demo();
  const attachments = new Map(), creates = new Map(), sends = new Map(), sessionDrafts = new Map();
  const hosts = new CodeHosts(codeHosts);
  let connection, userConfig, workspaceRead, links, pulls;
  let readController = new AbortController(), transcriptController = new AbortController();
  let configWrite = Promise.resolve();

  const scopedPath = kind => path.join(directory, kind + '-' + (provider.adapter?.id === 'capy' ? Workspace.scope(connection.key, connection.demo) : provider.scope) + '.json');
  const treePath = () => scopedPath('workspace'), boardPath = () => scopedPath('board');
  async function writeScoped(destination, value) {
    configWrite = configWrite.catch(() => {}).then(async () => {
      await fs.mkdir(directory, {recursive:true});
      await fs.writeFile(destination + '.tmp', JSON.stringify(value), {mode:0o600});
      await fs.rename(destination + '.tmp', destination);
    });
    await configWrite;
  }
  function remember(id, items) {
    for (const attachment of Array.isArray(items) ? items : []) {
      const file = attachment?.file;
      if (typeof file?.fileId === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(file.fileId)) attachments.set(id + ':' + file.fileId, file);
    }
  }
  const linkable = () => provider.describe().capabilities.links;
  function linkSession() {
    const index = links, generation = provider.generation;
    const call = async (...args) => {
      if (generation !== provider.generation) throw new ProviderError('stale', 'Provider or account changed.');
      return provider.call(...args);
    };
    return {index, call, sync:maxAge => index.sync(() => call('linkMatches'), maxAge)};
  }
  async function resolveLink(code) {
    if (!opaque(code)) throw Error('Invalid thread code.');
    if (!linkable()?.supported) throw new ProviderError('unsupported', linkable()?.reason || 'This provider has no thread links.');
    const {index, call, sync} = linkSession();
    const known = async () => {
      const id = await index.get(code);
      if (!id) return;
      try {
        const item = await call('context', 'thread', id);
        if (!item.code || item.code === code) return item;
      } catch (error) { if (error.code !== 'not-found') throw error; }
      await index.forget(code, id);
    };
    const lookup = async () => {
      try {
        const item = await call('context', 'code', code);
        await index.learn([{code, id:item.id}]);
        return item;
      } catch (error) { if (error.code !== 'not-found') throw error; }
    };
    const item = await known() ?? await lookup() ?? await sync(linkRetryAfter).then(known, error => { if (error.code === 'stale') throw error; });
    return item ? {item} : {url:provider.describe().links?.url?.replace('{ref}', encodeURIComponent(code)) ?? null};
  }
  function abortReads() {
    provider.stop();
    previews.reset(true);
    readController.abort(); readController = new AbortController();
    workspaceRead = null;
  }
  function changed() {
    onChange();
    abortReads();
    const generation = provider.generation + 1;
    const emit = (batch, page) => {
      if (provider.generation !== generation) return;
      for (const frame of batch.events) if (frame.event === 'transcript') remember(batch.id, frame.data.attachments);
      publish({...batch, context:provider.scope}, page);
    };
    const adapter = createAdapter({key:connection.key, mock:connection.demo, fixture, signal:() => readController.signal, transcriptSignal:() => transcriptController.signal, emit});
    provider.use(connection.demo ? adapter : withAgents(adapter, agents, emit), Workspace.scope(connection.key, connection.demo));
    links = new LinkIndex(path.join(directory, 'links-' + provider.scope + '.json'));
    pulls = new Pulls({provider:(...args) => provider.call(...args), hosts});
    creates.clear(); sends.clear(); attachments.clear();
    return connection.status();
  }
  async function createOnce(method, capability, input) {
    if (!provider.describe().capabilities[capability]?.supported) return provider.call(method, input);
    if (!input || JSON.stringify(input).length > 34000) throw Error('Invalid creation request.');
    const fingerprint = JSON.stringify([method, input]), prior = creates.get(input.requestId);
    if (prior) { if (prior.fingerprint !== fingerprint) throw Error('Request ID already belongs to different options.'); return prior.promise; }
    if (creates.size > 100) throw Error('Creation limit for this session reached. ' + restart + ' to continue.');
    const promise = provider.call(method, input);
    creates.set(input.requestId, {fingerprint, promise});
    try { return await promise; } catch (error) { creates.delete(input.requestId); throw error; }
  }
  function attachment(id, fileId) {
    const generation = connection.generation, mock = connection.demo;
    const file = attachments.get(id + ':' + fileId);
    if (!file) throw Error('Open the message carrying this attachment first.');
    if (Number(file.sizeBytes) > 12 * 1024 * 1024) throw Error('File exceeds 12 MiB.');
    const load = async (signal = readController.signal) => {
      if (generation !== connection.generation) throw Error('Connection changed.');
      if (mock) {
        if (fileId === 'demo-image') return fs.readFile(path.join(__dirname, 'assets/release-preview.png'));
        if (fileId === 'demo-checklist') return Buffer.from('Release checklist\n1. Open the packaged app\n2. Run the smoke tests\n3. Confirm rollback steps\n');
        if (fileId === 'demo-markdown') return Buffer.from('# Release checklist\n\nRun these checks **before publishing** the new build.\n\n| Check | What to verify |\n| --- | --- |\n| Packaged app | Open the app and start a thread. |\n| Smoke tests | Run `npm run smoke`. |\n| Rollback | Confirm the previous build is available. |\n\n## If a check fails\n\nStop the release. Keep the last known-good build until all three checks pass.\n');
        throw Error('Sample attachment unavailable.');
      }
      const ticket = await provider.call('attachment', id, fileId, signal);
      const bytes = await download(ticket.url, {signal});
      if (generation !== connection.generation) throw Error('Connection changed.');
      return bytes;
    };
    return {file, load};
  }

  const shared = {
    providerInfo: () => provider.describe(),
    changelog: () => changelog.read(),
    conversationMetadata: async id => {
      if (!opaque(id)) throw Error('Invalid conversation ID.');
      return provider.call('metadata', id);
    },
    capacity: () => provider.call('capacity'),
    usage: () => provider.call('usage'),
    hostStats: () => require('./host-stats.cjs').read(),
    providerLimits: service => require('./provider-limits.cjs').limits(service),
    referenceContext: (kind, id) => provider.call('context', kind, id),
    resolveLink,
    pullRequests: (id, options = {}) => {
      if (!opaque(id)) throw Error('Invalid conversation ID.');
      if (!options || Object.entries(options).some(([key, value]) => !['all','refresh'].includes(key) || typeof value !== 'boolean')) throw Error('Invalid pull request options.');
      return pulls.list(id, options);
    },
    pullRequestDiff: id => {
      if (!opaque(id)) throw Error('Invalid pull request ID.');
      return pulls.diff(id);
    },
    threadReadState: async id => {
      if (!opaque(id)) throw Error('Invalid conversation ID.');
      const result = await provider.call('readState', id);
      if (result.id !== id || typeof result.hasUnreads !== 'boolean') throw Error('Read state unavailable.');
      return {id, hasUnreads:result.hasUnreads};
    },
    threadReceipt: async input => {
      if (!input || Object.keys(input).some(key => !['id','action','eventId'].includes(key)) || !opaque(input.id) || !['read','unread'].includes(input.action) || input.action === 'read' && !opaque(input.eventId)) throw Error('Invalid read receipt.');
      const result = await provider.call('receipt', input.id, input.action, input.eventId);
      if (result.id !== input.id || typeof result.hasUnreads !== 'boolean') throw Error('Read state unavailable.');
      return {id:result.id, hasUnreads:result.hasUnreads};
    },
    userConfig: () => userConfig.snapshot(),
    reloadConfig: () => userConfig.load(),
    saveConfig: (section, value, revision) => userConfig.update(section, value, revision),
    migrateToolActivity: value => userConfig.migrateToolActivity(value),
    migratePreferences: value => userConfig.migratePreferences(value),
    configText: () => userConfig.text(),
    saveConfigText: (text, revision) => userConfig.saveText(text, revision),
    completeConfig: text => userConfig.complete(text),
    layoutState: () => ({config:userConfig.config.layout, error:userConfig.error}),
    saveLayout: (value, revision) => userConfig.update('layout', value, revision).config.layout,
    keymaps: () => ({config:userConfig.config.keymaps, error:userConfig.error, repairConfig:null, path:userConfig.file, mac:userConfig.mac}),
    saveKeymaps: (config, revision) => userConfig.update('keymaps', config, revision),
    streamAck: (token, sequence, page) => {
      if (typeof token !== 'string' || !Number.isSafeInteger(sequence)) throw Error('Invalid stream acknowledgment.');
      provider.ack(token, sequence, page);
    },
    stream: (input, page) => {
      if (input === null) { provider.stop(page); return; }
      if (!input || Object.keys(input).some(key => !['id','token'].includes(key))) throw Error('Invalid stream request.');
      provider.stream(input, page);
    },
    threadAction: input => provider.call('manage', input),
    workspaceConfig: async () => {
      try {
        if ((await fs.stat(treePath())).size > WorkTree.maxBytes) throw Error('Configuration is too large.');
        return {config:WorkTree.config(JSON.parse(await fs.readFile(treePath(), 'utf8')))};
      } catch (error) { return {config:WorkTree.defaults(), error:error.code === 'ENOENT' ? '' : 'Saved work-tree settings were not changed: ' + error.message}; }
    },
    saveWorkspaceConfig: async value => {
      await writeScoped(treePath(), WorkTree.config(value));
    },
    taskBoard: async () => {
      const file = boardPath();
      try {
        if ((await fs.stat(file)).size > TaskBoard.maxBytes) throw Error('The file is too large.');
        return {board:TaskBoard.config(JSON.parse(await fs.readFile(file, 'utf8')))};
      } catch (error) { return {board:TaskBoard.defaults(), error:error.code === 'ENOENT' ? '' : 'Could not read the saved board, so it is locked. Fix or remove ' + path.basename(file) + ': ' + error.message}; }
    },
    saveTaskBoard: async value => {
      await writeScoped(boardPath(), TaskBoard.config(value));
    },
    workspace: () => {
      if (!workspaceRead) {
        const {index, sync} = linkSession();
        const read = provider.call('workspace').then(data => {
          if (linkable()?.supported) index.learn([...data.threads, ...data.captains]).then(() => sync(linkSyncEvery)).catch(() => {});
          return data;
        }).finally(() => { if (workspaceRead === read) workspaceRead = null; });
        workspaceRead = read;
      }
      return workspaceRead;
    },
    models: id => provider.call('models', id),
    agentList: () => provider.call('agentList'),
    answerApproval: input => provider.call('answer', input),
    creationOptions: () => provider.call('creationOptions'),
    createThread: input => createOnce('create', 'create', input),
    createCaptain: input => createOnce('createCaptain', 'captainCreation', input),
    activity: async () => {
      const data = await shared.workspace();
      if (connection.demo) return data;
      return {...data, activity:[...data.threads, ...data.captains].filter(row => row.status === 'working' || row.needsYou || row.owed).map(row => ({id:row.id, threadId:row.id, kind:row.needsYou || row.owed ? 'needs' : 'running', title:row.title || row.name || 'Untitled', detail:'Current API status · ' + WorkTree.status(row), minutes:Math.max(0, (Date.now() - Date.parse(row.lastActivityAt || row.updatedAt)) / 60000)}))};
    },
    status: () => ({...connection.status(), provider:provider.describe(), drafts:sessionDrafts.get(provider.scope) || [], dev:null}),
    stashDrafts: value => {
      if (!Array.isArray(value) || value.length > 100 || JSON.stringify(value).length > 3000000 || value.some(row => !Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || row[0].length > 256 || typeof row[1] !== 'string' || row[1].length > 30000)) throw Error('Invalid drafts.');
      sessionDrafts.set(provider.scope, value);
    },
    connect: async (candidate, save = true) => { await connection.connect(candidate, save); return changed(); },
    setMode: async mode => { const result = await connection.mode(mode); if (!result.needsKey) changed(); return result; },
    forgetKey: async () => { await connection.forget(); return changed(); },
    projects: () => provider.call('projects'),
    cancelMessages: () => { transcriptController.abort(); transcriptController = new AbortController(); previews.reset(); },
    threads: (id, cursor) => provider.call('threads', id, cursor),
    messages: async (id, query) => {
      const generation = connection.generation;
      const signal = AbortSignal.any([readController.signal, transcriptController.signal]);
      const page = await provider.call('messages', id, query);
      if (generation !== connection.generation || signal.aborted) throw Error('Connection or destination changed.');
      for (const item of page.items) remember(id, item.attachments);
      return page;
    },
    media: async (id, fileId, action, edits) => {
      if (typeof id !== 'string' || typeof fileId !== 'string' || !['preview','auto-preview','document','markdown','audio','video','save'].includes(action)) throw Error('Invalid media request.');
      const {file, load} = attachment(id, fileId);
      if (action === 'markdown' || action === 'save' && edits !== undefined) {
        if (!isMarkdown(file)) throw Error('This file is not Markdown.');
        if (action === 'save') {
          if (typeof edits !== 'string' || edits.length > 200000) throw Error('Invalid Markdown copy.');
          const name = (file.name || 'attachment').replace(/\.(md|markdown)$/i,'') + '-copy.md';
          return saveFile({id, fileId, file:{...file,name}, load:async()=>Buffer.from(edits), edited:true});
        }
        const text = new TextDecoder('utf-8',{fatal:true}).decode(await load());
        if (text.length > 200000) throw Error('Over 200,000 characters. Save the original to read it in full.');
        return {text};
      }
      if (action === 'save') return saveFile({id, fileId, file, load});
      if (action === 'document') {
        if (!isHTML(file)) throw Error('This file is not an HTML page.');
        return {html:new TextDecoder().decode(await load())};
      }
      if (action === 'audio') {
        if (!isAudio(file)) throw Error('This file is not audio.');
        return {data:'data:' + file.mediaType + ';base64,' + (await load()).toString('base64')};
      }
      if (action === 'video') {
        if (!isVideo(file)) throw Error('This file is not a clip.');
        if (file.sizeBytes > MAX_BYTES) throw Error('Clips over 12 MiB cannot play here.');
        const bytes = await load();
        return {data:'data:' + videoType(bytes) + ';base64,' + bytes.toString('base64')};
      }
      if (!/^image\/(png|jpeg|gif|webp)$/.test(file.mediaType)) throw Error('This file is not a supported raster image.');
      return previews.get(JSON.stringify([connection.generation, id, file]), action === 'auto-preview', load);
    },
    messageAction: input => provider.call('messageAction', input),
    send: (id, text, clientKey, model, editOf) => {
      if (typeof text !== 'string' || !text.trim() || text.length > 30000 || typeof clientKey !== 'string' || !/^[a-f0-9-]{36}$/.test(clientKey)) throw Error('Invalid message.');
      if (!opaque(id)) throw Error('Invalid conversation ID.');
      if (editOf != null && !opaque(editOf)) throw Error('Invalid message to edit.');
      const fingerprint = JSON.stringify([id, text.trim(), model, editOf]), prior = sends.get(clientKey);
      if (prior) { if (prior.fingerprint !== fingerprint) throw Error('Message ID already belongs to different text.'); return prior.promise; }
      if (sends.size >= 1000) throw Error('Send limit for this session reached. ' + restart + ' to continue.');
      const generation = connection.generation;
      const promise = (async () => {
        if (model) { const catalog = await shared.models(id); model = ConversationSettings.selection(model, catalog.items); }
        if (generation !== connection.generation) throw Error('Connection changed.');
        const receipt = await provider.call('send', id, text.trim(), clientKey, model, editOf);
        if (generation !== connection.generation) throw Error('Connection changed.');
        if (!receipt || typeof receipt.id !== 'string' || !opaque(receipt.id) || typeof receipt.deduped !== 'boolean') throw Error('Invalid send receipt. Delivery is uncertain; retry with the same message ID.');
        return receipt;
      })();
      sends.set(clientKey, {fingerprint, promise});
      promise.catch(() => { sends.delete(clientKey); });
      return promise;
    }
  };
  const operations = {...shared, ...platform(shared)};

  async function invoke(name, args, page) {
    try {
      const handler = Object.hasOwn(operations, name) && operations[name];
      if (!handler || !Array.isArray(args)) throw Error('Unknown operation.');
      args = [...args];
      const context = args.at(-1)?.providerContext;
      if (context) {
        args.pop();
        if (context.scope !== provider.scope || context.generation !== provider.generation) throw new ProviderError('stale', 'Provider or account changed. Reload this view.');
      }
      if (name === 'stream') args = [args[0], page];
      if (name === 'streamAck') args = [args[0], args[1], page];
      if (connection.busy && !connectionSafe.includes(name)) throw Error('Connection change in progress.');
      const write = writes.includes(name) || name === 'media' && args[2] === 'save';
      if (write) connection.activeWrites++;
      try {
        const value = await handler(...args);
        if (context && context.generation !== provider.generation) throw new ProviderError('stale', 'Provider or account changed. Reload this view.');
        return {value};
      } finally { if (write) connection.activeWrites--; }
    } catch (error) {
      return {error:redact(error instanceof Error ? error.message : 'Request failed.'), code:errorCodes.includes(error?.code) ? error.code : 'provider'};
    }
  }
  return {
    operations, provider, attachment, invoke, changed,
    otherDraftCount() {
      let count = 0;
      for (const [scope, rows] of sessionDrafts) {
        if (scope !== provider.scope) count += rows.filter(([,text]) => text.trim()).length;
      }
      return count;
    },
    useConnection(value) { connection = value; },
    useConfig(value) { userConfig = value; },
    dispose() { provider.stop(); agents.dispose(); },
    quiesce() { abortReads(); shared.cancelMessages(); }
  };
}
module.exports = {createDesk, redact};
