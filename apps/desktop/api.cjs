const base = 'https://api.capy.ai/api/v1/';

const newestEvent = '7' + 'Z'.repeat(25);
function api(key, fetcher = fetch, signal) {
  async function request(path, query = {}, body, method = body ? 'POST' : 'GET') {
    if (!key) throw new Error('Connect an API key first.');
    const url = new URL(path, base);
    for (const [name, value] of Object.entries(query)) {
      if (value != null) url.searchParams.set(name, value);
    }
    const headers = { Authorization: 'Bearer ' + key };
    if (body) headers['Content-Type'] = 'application/json';
    signal?.throwIfAborted();
    const response = await fetcher(url, {
      method, headers, redirect: 'error',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000), body: body && JSON.stringify(body)
    });
    if (!response.ok) {
      if(body && path.endsWith('/message') && response.status===400){
        const error=await response.json().catch(()=>({}));
        if(error._tag==='ModelSelection.Rejected'&&error.health?.state==='usage_exhausted'){
          const resets=new Date(error.health.resetsAt);
          throw Error('Usage limit reached for this model.'+(error.health.resetsAt&&!Number.isNaN(resets.getTime())?' Resets '+resets.toLocaleString()+'.':'')+' Choose another model or wait. Your draft and next-message choice are preserved.');
        }
        if(error._tag==='ModelSelection.Rejected')throw Error('Selected model was rejected. Reload models and choose again. Your draft and next-message choice are preserved.');
      }
      if(body && path.endsWith('/message') && response.status===409){
        const error=await response.json().catch(()=>({}));
        const reasons={not_settled:'This message cannot be edited yet. Wait for the agent to finish with it.',not_author:'Only the person who sent this message can edit it.',inherited:'This message came from another thread, so it cannot be edited here.',not_version:'This version of the message is no longer available. Reload the thread.',live:'This version is already the current one.'};
        throw Error('Edit refused. '+(reasons[error.reason]||'Capy did not allow it.'));
      }
      if (response.status === 429 && !body) {
        const seconds = Number(response.headers.get('retry-after'));
        throw Object.assign(Error('Capy API rate limited. Retry after ' + (Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) : 5) + ' seconds.'),{code:'rate-limited'});
      }
      if(body && ['threads','captains'].includes(path)) {
        const error=await response.json().catch(()=>({}));
        const reasons={'ModelSelection.Rejected':'Selected model is unavailable. Refresh models or choose the account default.','capy/ProjectNotFound':'Project is no longer available.','capy/PaidFeatureUnavailable':'This choice requires a paid feature.','capy/RateLimited':'Rate limited. Wait before retrying with the same request ID.','capy/InvalidRequest':'The server rejected these options. Review project, model and cloud size.','capy/Forbidden':'Your API principal cannot create this thread.','capy/CrewRefused':'Captain access refused.'};
        if(reasons[error._tag]) throw Error(reasons[error._tag]);
      }
      if(response.status===409 && /^captains\/[^/]+\/crew/.test(path)) {
        const error=await response.json().catch(()=>({}));
        const reasons={archived:'The thread or Captain is archived.',cross_project:'The Captain is in another project.',narrowing:'This would change who can see the thread. Assign it in Capy to review that.',widening:'This would change who can see the thread. Assign it in Capy to review that.',owner_outside:'The thread owner cannot access this Captain.',moved:'The thread already moved to another Captain. Refresh and try again.',not_in_crew:'The thread is no longer in this crew. Refresh and try again.'};
        throw Error(reasons[error.reason] || 'Capy refused this crew change.');
      }
      throw Object.assign(new Error('Capy API returned HTTP ' + response.status + '.'),{code:response.status===401?'unauthorized':response.status===403?'forbidden':response.status===404?'not-found':response.status===429?'rate-limited':'provider',status:response.status});
    }
    return response.json();
  }
  function messages(id) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Invalid thread ID.');
    return 'threads/' + id;
  }
  return {
    projects: () => request('projects'),
    captains: cursor => request('captains', {limit:30, cursor}),
    captain: id => request('captains/' + messages(id).slice(8)),
    crew: id => request('captains/' + messages(id).slice(8) + '/crew'),
    models: () => request('models'),
    balance: () => request('usage/balance'),
    docks: () => request('docks'),
    usage: () => request('usage'),
    create: body => request('threads', {}, body),
    createCaptain: body => request('captains', {}, body),
    threads: (projectId, cursor) => request('threads', { projectId, cursor, limit: 30 }),
    thread: id => request(messages(id)),
    subagent: id => request('subagents/' + messages(id).slice(8)),
    subagentMessages: (id, after) => request('subagents/' + messages(id).slice(8) + '/messages', {after, limit:30}),
    issues: cursor => request('issues', {status:'all', order:'updated', direction:'desc', limit:200, cursor}),
    receipt: (id, action, eventId) => {
      if (!['read','unread'].includes(action) || action === 'read' && (typeof eventId !== 'string' || !/^[A-Za-z0-9]{26}$/.test(eventId))) throw Error('Invalid read receipt.');
      return request(messages(id) + '/' + action, {}, action === 'read' ? {eventId} : undefined, 'PUT');
    },
    archive: id => request(messages(id) + '/archive', {}, undefined, 'POST'),
    unarchive: id => request(messages(id) + '/unarchive', {}, undefined, 'POST'),
    interrupt: id => request(messages(id) + '/interrupt', {}, undefined, 'POST'),
    rename: (id, title) => request(messages(id), {}, {title}, 'PATCH'),
    pin: async (id, pinned) => {
      messages(id);
      const {outcomes} = await request('threads/' + (pinned ? 'pin' : 'unpin'), {}, {threadIds:[id]});
      const outcome = outcomes?.find(item => item.threadId === id)?.outcome;
      if (outcome !== 'ok') throw Error(outcome === 'not_allowed' ? 'Capy did not allow this pin change.' : 'Capy could not find this thread to change its pin.');
    },
    addCrew: (captainId, id) => { messages(id); return request('captains/' + messages(captainId).slice(8) + '/crew', {}, {threadId:id}); },
    removeCrew: (captainId, id) => request('captains/' + messages(captainId).slice(8) + '/crew/' + messages(id).slice(8), {}, undefined, 'DELETE'),
    folders: () => request('folders'),
    folderThreads: (id, after) => request('folders/' + messages(id).slice(8) + '/threads', {after, limit:100}),
    messages: (id, page) => {
      const query=typeof page==='string'?{before:page}:page??{};
      if(query.before&&query.after)throw Error('Choose one transcript direction.');
      return request(messages(id) + '/messages', { before:query.before ?? (query.latest ? newestEvent : undefined), after:query.after, limit:query.latest ? 100 : 200 });
    },
    attachment: (id, fileId) => {
      if (typeof fileId !== 'string' || !/^[a-zA-Z0-9_-]{1,160}$/.test(fileId)) throw new Error('Invalid file ID.');
      return request(messages(id) + '/attachments/' + fileId + '/download');
    },
    queued: (id, eventId, action) => {
      if (typeof eventId !== 'string' || !/^[A-Za-z0-9]{13,26}$/.test(eventId) || !['cancel','send-now'].includes(action)) throw Error('Invalid queued message.');
      return request(messages(id) + '/messages/' + eventId + '/' + action, {}, undefined, 'POST');
    },
    send: (id, text, clientKey, model, editOf) => {
      if (editOf && !/^[A-Za-z0-9]{13,26}$/.test(editOf)) throw Error('Invalid message to edit.');
      return request(messages(id) + '/message', {}, { text, delivery: 'queue', clientKey, ...(model?{model}:{}), ...(editOf?{editOf}:{}) });
    }
  };
}
module.exports = { api };
