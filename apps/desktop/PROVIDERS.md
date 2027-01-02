# Desktop provider boundary

The shell talks to `desk.provider`; only the main process selects a compiled-in adapter. The first production adapter is Capy. There is no plugin loader, provider URL field, renderer credential access or new network service. In Live mode, agents that run on this computer sit beside Capy; see [Agents on this computer](#agents-on-this-computer).

```mermaid
flowchart LR
  UX[Renderer UX] --> Preload[Bounded preload facade]
  Preload --> Session[Main ProviderSession]
  Session --> Capy[Built-in Capy adapter]
  Session --> Memory[In-memory test adapter]
```

## Contract in use

`preload.cjs` exposes named methods, not arbitrary RPC or HTTP. Native connection/key storage, clipboard, global appearance/keymap settings and media actions stay on `desk`. Account-scoped workspace settings use the context-bound facade but remain a native sidecar, not a backend adapter obligation. The original data-method aliases remain for compatibility with existing harnesses; production UX data entry points use `desk.provider`.

Preload transports plain `{value}` / `{error,code}` envelopes; the renderer's `client` reconstructs rejected Errors with stable codes. Throwing a custom Error directly across Electron's context bridge would lose its code. Stream listeners carry plain bounded batches.

| Value | Meaning |
| --- | --- |
| Provider context | `{id, name, scope, generation, capabilities}`. Scope is a hash of provider identity plus the existing account scope; it contains no credential. Every facade request carries scope/generation. Main rejects stale requests and late responses. |
| Identity/cursor | Opaque nonempty strings, at most 256 characters in the shell. Never infer timestamp/order/provider from an ID. Adapters enforce their narrower wire formats. Identity is `(provider scope, conversation ID)`; a cursor additionally belongs to that conversation and its operation. IDs are not rewritten or prefixed on the wire. |
| Project | `{id, name, code?}`. An optional exact project code supplies reference prefixes, never conversation identities. A provider can supply a single workspace group rather than inventing a backend project system. |
| Conversation | `{id, projectId?, title?, name?, code?, status, archived?, hasUnreads?, needsYou?, owed?, queuedAt?, createdAt?, updatedAt?, lastActivityAt?, lastModelId?}`. `status` is `working`, `waiting`, `idle`, `failed`, `archived`, or `unknown`; missing/new statuses do not become idle. |
| Optional hierarchy | `parentId`, `isCaptain`, and ask `{key,text}` are compatibility DTO fields for the `captain-crew` capability, not universal conversation concepts. Unsupported providers return an empty `captains` collection and no parent linkage. |
| Workspace | `{projects, threads, captains, activity}`. These collection keys retain the shell's existing names; their items are normalized DTOs, not Capy schemas. Offline activity retains the current sample fixture. Live observed activity remains a shell projection, not invented backend completion history. |
| Content | `{id?, source, text, createdAt?, callId?, clientKey?, tool?, model?, authorName?, attachments?, references?, sender?}`. Sources used today are `user`, `assistant`, `tool`; tool text is the public summary. The adapter projects allowed fields, never arguments, results, hidden reasoning, or arbitrary backend metadata. Legacy offline rows can lack an ID. |
| Content page | `{items, cursor?, beforeCursor?}`. `cursor` continues forward; `beforeCursor` loads older records. Cursors are opaque, not message IDs inferred from content. Existing pager limits/repeated-cursor detection are unchanged. `content(id, {latest:true, before?})` asks for the newest page instead of the oldest; the Capy adapter does this by reading back from the highest possible event ID. |
| Send | `send(id,text,clientKey,model?) → {id,deduped,accepted:true,delivery}`. `delivery` is `queue` for Capy, `local` for offline fixtures. Acceptance is not agent pickup, execution, or completion. A retry retains the original client key and model snapshot. |
| Model catalog | `{items:[{id,name,billing?,reasoningModes,fast?,pro?,ultrafast?}],default:{modelId}}`. Missing mode flags mean unsupported. The three named optional mode flags are the current compatibility vocabulary, not a claim every provider has them. |
| Capacity | `capacity() → {credits:{remaining,granted,unlimited,resetsAt}\|null,creditsError,docks:[{id,name,online}]}`. Credits are one organization balance, not a per-model limit. Own-key limits are not reported, so the status line says so. Claude and Codex subscription limits come from `provider-limits.cjs`, outside the Capy adapter: it runs `claude -p /usage` or `codex app-server` (`account/rateLimits/read`) on the computer running Jetstream, never reads their credentials, and caches for 60 seconds. They describe the account signed in there, which can differ from the one connected to Capy. |
| Usage | `usage() → {credits,included:[{feature,granted,remaining,resetsAt}]\|null,error,spend:{from,to,total,models,machines,images,items:[{label,tokens}]}\|null,docks}`. Each part fails on its own. Host RAM and disk come from `host-stats.cjs`, outside the adapter. |
| Model metadata | `metadata(id) → {id,lastModelId,dock?}`. `dock` is present only for threads on a dock; its absence does not mean cloud. Capy exposes a last-reported ID, not actual current reasoning/modes. Selection applies to the next sent message only. Runtime/machine movement remains unsupported and explicitly unknown. |
| Read | `readState(id)` and `markRead({id,action,eventId?}) → {id,hasUnreads}`. Mark read requires the actual caught-up committed stream cursor. Read state stays authoritative; an unsupported provider must not fabricate it. |
| Capability | `{supported:boolean, reason?:string}` for send, stream, read, models, create, hierarchy, attachments, activity history, links, subthreads and runtime; model selection/state add their semantics. The UX disables unsupported model/read actions, prevents creation submission, explains unavailable functions, and omits unsupported captain controls and fixture-only historical counts. Main independently enforces capabilities. |
| Links | Provider context has `links`, or `null`: `{id, code?, urls, url?}`. `id` and `code` are regular expression sources for conversation IDs and short codes; a `prefix` group in `code` is matched against project codes. `urls` match a web address without its query and name an `id` or `code` group. `url` is the web address with `{ref}` in place of the ID or code, used for copied links and the browser fallback. |
| Link lookup | `context(kind,id)` returns the conversation for a `thread`, `captain` or `code`, and throws `not-found` when there is none. `linkMatches() → [{code,id}]` supplies matches for the saved index. Return only pairs the backend states. Shared code owns the index, sync timing and opening. The facade's `resolveLink(code)` returns `{item}` or `{url}`. |
| Repositories | `repositories(conversationId) → {items:[{host,repo}]}`, capability `repositories`. Names the code a conversation works on, such as `{host:'github.com', repo:'owner/name'}`. Throw `unsupported` when there is none to name. |
| Pull request links | `linkPulls(conversationId, pulls) → {items:[{pullId,threadId?,threadCode?,threadTitle?,related}]}`, capability `pullLinks`. Says which of these pull requests belong to which conversation, by ID, or by code when that is all it knows. `related` is true for the conversation itself and, for a Captain, its crew. How to match is up to the provider: Capy reads the thread link in the description. Without this capability the list shows every open pull request and the provider's reason. |
| Subthreads | A provider with capability `subthreads` returns them from `context('thread', id)` with `readOnly:true` when they cannot take messages. The shell turns off Reply and keeps them out of the thread list. |
| Error | Bounded preload errors preserve a safe message and a code: `unsupported`, `stale`, `invalid`, `unauthorized`, `forbidden`, `not-found`, `rate-limited`, or generic `provider`. Existing actionable Capy validation errors remain intact; transport bodies and credentials are not exposed. |

Facade methods are `info`, `workspace`, `workspaceSettings`, `saveWorkspaceSettings`, `taskBoard`, `saveTaskBoard`, `projects`, `conversations`, `content`, `send`, `models`, `creationOptions`, `createConversation`, `createCaptain` (capability `captainCreation`), `metadata`, `capacity`, `readState`, `markRead`, `reference`, `resolveLink`, `pulls`, `pullDiff`, `activity`, `stream`, `ack`, `cancelContent`, and `onStream`.

## Code hosts

A code host lists a repository's open pull requests and returns their diffs. It knows nothing about conversations. An agent provider knows conversations, and nothing about how to read a pull request. `pulls.cjs` joins the two for the `pullRequests` and `pullRequestDiff` operations.

```mermaid
flowchart LR
  UI[Pull request view] --> Join[pulls.cjs]
  Join -->|repositories, linkPulls| Agent[Agent provider]
  Join -->|pulls, diff| Hosts[code-host.cjs]
  Hosts --> GitHub[code-host-github.cjs, runs gh]
  Hosts --> Memory[code-host-memory.cjs, samples and tests]
```

| Part | Contract |
| --- | --- |
| Host adapter | `{host, name, pulls(repo), diff(repo, number)}`. `host` is the address in `repositories`, such as `github.com`. Add one to `codeHosts` in `createDesk`. |
| `pulls(repo)` | `{items:[{number,title,branch,base,draft,fork,updatedAt,additions,deletions,fileCount,body,url?}], more?}`. Open ones only. `more` means the list was cut. `body` goes to `linkPulls` and never to the renderer. |
| `diff(repo, number)` | `{files:[{path,oldPath?,status,binary,additions,deletions,patch}]}`. `status` is `added`, `modified`, `deleted` or `renamed`. `patch` holds only the `@@` hunks. |
| Identity | `host/repo#number`, such as `github.com/owner/name#12`. Shared code builds and checks it. `repo` can have more than two parts. |
| Errors | `CodeHostError` with `not-installed`, `signed-out`, `no-access`, `rate-limited`, `offline`, `too-large`, `unsupported`, `not-found` or `failed`. The adapter writes the message, without raw tool output. |
| View | `pulls(conversationId, {all?,refresh?}) → {items,linked,all,total,repositories,notes}` and `pullDiff(id) → {id,files}`. Each item adds `threadId?`, `threadCode?` and `threadTitle?`. The renderer never looks at the provider or host. |

`pull-contract.test.cjs` runs the same checks on every provider and host. Add new ones to its two lists.

**Agents on this computer** fit without changing the contract. Their thread has a folder, so `repositories` reads that folder's `origin` remote and `linkPulls` matches pull requests on its current branch, skipping forks. The wrapper that sends calls to Capy or to an agent by thread ID needs one line for each method.

## Stream contract

`stream({id,token})` replaces the active subscription; `stream(null)` cancels it. Batches contain `{id,token,context,sequence?,events}`. `context` is the provider/account scope; the shell rejects mismatching scopes and subscription tokens. `ack(token,sequence)` acknowledges only the matching applied batch, never an unseen event.

Normalized internal frame vocabulary retains the established renderer reducers: `assistant` text fragments and `tool_call` summaries keyed by `callId`; `transcript` committed content plus an opaque resume/read `id`; `status`; optional `subagent`/`task` hierarchy updates; `run`/`turn` lifecycle; `connection`; `boundary`; `reset`; `heartbeat`; `error`; `done`. A committed assistant replaces its live call preview, tools reconcile by ID, and aborted/dropped turns discard previews without inventing a commit. Capy SSE parsing, reconnect/backoff, fixed-origin auth, bounded IPC and acknowledgment-driven resume cursors remain in `stream.cjs`, owned by the Capy adapter. A second adapter emits these frames without speaking Capy SSE.

## Agents on this computer

`provider-agents.cjs` wraps the Capy adapter in Live mode and sends each call to Capy or to `agent-host.cjs`, by thread ID (`codex_…`). Capy calls pass through unchanged. Demo mode has no agents.

```mermaid
flowchart LR
  Session[ProviderSession] --> Wrap[provider-agents]
  Wrap --> Capy[Capy adapter]
  Wrap --> Host[agent-host]
  Host --> Agent[agent-codex / agent-claude / agent-grok]
  Agent --> CLI[The CLI you installed]
```

- **Host:** owns the thread list, saved messages, the message queue, streaming, read state and approvals. Files are in `agents/` in Jetstream's data folder, readable only by your user account.
- **Adapters:** `agent-<id>.cjs` translates one CLI. `agents.cjs` lists them. `planned:true` hides one that isn't built. `agent-process.cjs` starts processes and removes API key variables from them.
- **Threads belong to their agent.** Each agent appears as a project. `agent.capabilities` in the provider context replaces Capy's capabilities for its threads.
- **Sign-in:** only `ready` can send. Jetstream shows the CLI's own sign-in command. It never reads credentials, and it refuses paid API keys.
- **Approvals:** the stream frame `agent` carries `{approvals, error}`, always the full current state. `answer({id, approvalId, optionId})` accepts only a listed option. A request too long to show in full is declined, not cut.
- **Lifetime:** `stop()` ends streaming only. `dispose()` stops the processes when Jetstream quits.
- **Extra facade methods:** `agents` and `answer`. `models(id)` takes a thread ID, and `metadata(id)` can include `folder`.

## Isolation and compatibility

Connection changes abort reads, stop streams, invalidate the provider generation, and clear send/create/attachment/workspace state. ProviderSession also discards delayed successes and failures after a switch. Facade context checks prevent an old renderer from starting a new-account request or delayed settings save with an old ID. Each renderer captures its context once; reading new provider metadata does not silently rebind it before reload. Stream callbacks capture the generation. Renderer reload clears navigation, transcripts, model choices and outgoing identities; only same-scope stashed drafts return. Alternate providers use separate workspace-settings and pin namespaces. Existing Capy workspace files and offline pin keys retain their paths; no persistence migration or credential/bundle identity change is introduced.

Credentials and network access remain main-only. `providerInfo` exposes no token, endpoint or executable path. The memory adapter is selected only by `--test-provider=memory` in the already restricted, unpackaged hidden demo harness with a temporary profile. It is not a provider-install interface.

## Validation and next bounded steps

Run `node --test provider.test.cjs`, `npm test`, `npm run dev-test`, `npm run build`, `npm run hidden-proof`, and `node provider-smoke.cjs [screenshot-directory]`. The provider smoke drives the actual hidden shell through memory-provider send/stream/model/navigation/read operations with non-Capy receipts/cursors, then switches to a mocked Capy account with colliding conversation IDs and back. Existing send, stream, connection, unread, creation and model suites cover the production adapter path.

This extraction deliberately leaves Capy-specific auth/key entry, known Drive-reference rendering, cloud creation options and safe native attachment downloads as explicit edges. Optional Dev checkpoint identity validation and native sidebar expansion/project-default settings still carry legacy identity-format/160-character bounds; reconcile those before advertising broader identities for a live second provider. Core content/receipt/read handling no longer assumes Capy event IDs. It does not generalize machine metadata, discover devices, implement model hot-swaps, add arbitrary mode keys, or offer a public provider picker. Next: extract provider-aware connection UI before adding another live adapter; migrate cloud creation and richer model options only when that adapter has concrete consumers. Do not make the shared UX infer captain/crew or machine semantics for it.

Capy mapping was checked against the local API docs for send-message, thread read, streaming and ThreadEncoded: queued admission/client-key deduplication, last-reported models, and distinct committed stream cursors remain unchanged.
