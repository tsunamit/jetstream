const {ProviderError} = require('./provider.cjs');

function withAgents(base, host, emit) {
  host.attach(emit);
  const route = (name, own) => (id, ...args) => host.owns(id) ? own(id, ...args) : base[name](id, ...args);
  const agent = id => host.agents.has(id);
  return {
    ...base, agents:host.describe(),
    workspace:async () => {
      const [value, threads] = await Promise.all([base.workspace(), host.conversations()]);
      return {...value, projects:[...value.projects, ...host.projects()], threads:[...value.threads, ...threads], pinned:value.pinned && [...value.pinned, ...host.pinned()]};
    },
    projects:async () => { const page = await base.projects(); return {...page, items:[...page.items, ...host.projects()]}; },
    threads:async (id, cursor) => agent(id) ? {items:await host.conversations(id), cursor:null} : base.threads(id, cursor),
    messages:route('messages', (id, query) => host.page(id, query)),
    models:id => host.owns(id) || agent(id) ? host.models(id) : base.models(),
    create:input => agent(input?.projectId) ? host.create(input) : base.create(input),
    send:route('send', (id, text, clientKey, model, editOf) => {
      if (editOf) throw new ProviderError('unsupported', 'This message cannot be edited.');
      return host.send(id, text, clientKey, model);
    }),
    messageAction:input => host.owns(input?.threadId) ? host.messageAction(input) : base.messageAction(input),
    metadata:route('metadata', id => host.metadata(id)),
    readState:route('readState', async id => ({id, hasUnreads:host.conversation(await host.thread(id)).hasUnreads})),
    receipt:route('receipt', (id, action, eventId) => host.receipt(id, action, eventId)),
    manage:input => host.owns(input?.id) ? host.manage(input) : base.manage(input),
    context:async (kind, id) => host.owns(id) ? host.conversation(await host.thread(id)) : base.context(kind, id),
    attachment:route('attachment', () => { throw new ProviderError('unsupported', 'Attachments are not available here yet.'); }),
    agentList:() => host.list(),
    answer:input => host.answer(input),
    stream:(input, page) => {
      if (host.owns(input.id)) { base.stop(page); return host.stream(input, page); }
      host.stop(page); return base.stream(input, page);
    },
    ack:(token, sequence, page) => { base.ack(token, sequence, page); host.ack(token, sequence, page); },
    stop:page => { base.stop(page); host.stop(page); }
  };
}
module.exports = {withAgents};
