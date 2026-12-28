# API proposal: workspaces and harnesses

This is Jetstream's own interface, between the UI and the agents. [What we'd need from Capy's public API](#what-wed-need-from-capys-api) is listed separately. Back to [the proposal](README.md).

**In short:** Jetstream owns workspaces. Each agent sits behind one interface, called a harness. The shared host implements it for Codex, Claude and Grok, so their adapters don't change. Capy implements it directly.

```mermaid
flowchart LR
  UI[UI] -->|open, create, send| WS[Workspaces]
  WS -->|which agent, which folder or project| R[Harness list]
  R --> Capy[Capy harness]
  R --> Host[Shared host]
  Capy --> API[Capy API]
  Host --> A[Codex / Claude / Grok adapters]
```

## The types

```ts
type HarnessId = 'capy' | 'codex' | 'claude' | 'grok';

type Source =
  | {kind:'capy-project', projectId:string}
  | {kind:'folder', path:string};

// Owned by Jetstream.
interface Workspace {
  id:string;
  name:string;               // 'jetstream'. The UI adds the agent: 'jetstream · Codex'
  harness:HarnessId;
  source:Source;
  group:string;              // same code = same group. Keeps them together in the list
  layout:{openThread:string|null};
}

// What a harness returns. It knows nothing about workspaces.
interface HarnessThread {
  id:string;
  harness:HarnessId;
  source:Source;             // where it was started
  title:string;
  status:'working'|'waiting'|'idle'|'failed'|'archived'|'unknown';
  ask:Ask|null;              // not null = needs you
  work:WorkLocation;
  limits?:Partial<Capabilities>;   // only where this thread can do less than its harness
}

// What the UI gets.
interface Thread extends HarnessThread { workspaceId:string }

type WorkLocation =
  | {kind:'folder', host:string, path:string, branch:string|null, worktree:boolean}
  | {kind:'capy', dock:string|null};     // null = Capy doesn't say

type Ask =
  | {kind:'approval', id:string, title:string, detail:string, options:ApprovalOption[]}
  | {kind:'question', id:string, text:string}
  | {kind:'open-in-capy', id:string, text:string};   // credits, MCP access, a desktop step

type ApprovalOption = {id:string, label:string, kind:'allow-once'|'allow-always'|'reject-once'|'reject-always'};

interface Harness {
  id:HarnessId;
  name:string;
  onQuit:'stops'|'continues';
  capabilities:Capabilities;

  status():Promise<{state:'ready'|'missing'|'outdated'|'signed-out'|'api-key'|'error', detail:string, fix:string|null}>;
  models():Promise<ModelCatalog>;

  listThreads():Promise<HarnessThread[]>;
  createThread(source:Source, input:{text:string, requestId:string, model?:ModelChoice, folder?:string, captainId?:string, machineSize?:string}):Promise<HarnessThread>;
  messages(id:string, page?:PageQuery):Promise<MessagePage>;
  send(id:string, input:{text:string, clientKey:string, model?:ModelChoice, editOf?:string}):Promise<Receipt>;
  stop(id:string):Promise<void>;
  answer(id:string, askId:string, optionId:string):Promise<void>;
  subscribe(id:string, onBatch:(batch:Batch) => void):{ack(sequence:number):void, close():void};
  manage(id:string, action:'archive'|'unarchive'|'rename'|'pin'|'unpin', value?:string):Promise<HarnessThread>;
  markRead(id:string, cursor:string|null):Promise<void>;   // null = mark unread

  usage?():Promise<Usage>;   // credits for Capy, plan limits for local agents
  queued?(id:string, messageId:string, action:'cancel'|'send-now'):Promise<{outcome:string}>;
  attachment?(id:string, attachmentId:string):Promise<Attachment>;
  captains?:CaptainApi;      // Capy only
  links?:LinkApi;            // Capy only
  dispose():void;
}

type Capabilities = Record<
  'send'|'models'|'answer'|'rename'|'archive'|'attachments'|'edit'|'unsend'|'captains'|'links'|'worktrees'|'cloudSize',
  {supported:true} | {supported:false, reason:string}>;
```

`ModelCatalog`, `ModelChoice`, `PageQuery`, `MessagePage`, `Receipt`, `Batch`, `Usage` and `Attachment` keep the shapes in `apps/desktop/PROVIDERS.md`.

## Where the code changed the first sketch

| Sketch | Proposed | Why |
| --- | --- | --- |
| `state` includes `needs-you` | `status` and `ask` are separate | A Codex thread that asks is still `working`. Capy also treats needs-you as a separate flag |
| No `waiting` state | Keep `waiting` and `unknown` | Capy sends `waiting`. The UI must not show a new status as idle |
| `runsOn` on the harness | `onQuit` on the harness, `work` on the thread | Capy threads can run in the cloud, on a dock or on your computer |
| `models(source)` | `models()` | No agent lists models per folder or project today |
| `listThreads(source)` | `listThreads()` | Needs-you and search need every thread. Capy still loads one project at a time inside |
| `Thread.workspaceId` from the harness | Jetstream adds it | Harnesses stay simple, and moving a thread never touches the agent |
| `subscribe` | Also needs `ack` | Both streams wait for the UI to confirm each batch |
| Not listed | `messages`, `manage`, `markRead`, `dispose` | The UI uses all of them today |
| `answer` for every agent | A capability | I found no Capy endpoint that answers a request. You reply with a message or open Capy |
| The UI never checks for Capy | Mostly true | Replaces today's checks by thread ID. Captains and links stay optional parts that only Capy has |

## Which existing calls map to each method

| Harness method | Capy today | Local agents today |
| --- | --- | --- |
| `status` | `connection.status` | `AgentHost.status` |
| `models` | `models` | `AgentHost.models(agent)` |
| `listThreads` | `workspace` | `AgentHost.conversations` |
| `createThread` | `create` | `AgentHost.create`, where `projectId` is the agent |
| `messages` | `messages` | `AgentHost.page` |
| `send` | `send` | `AgentHost.send`, then the adapter's `prompt` |
| `stop` | `manage` with `interrupt` | `AgentHost.manage`, then the adapter's `interrupt` |
| `answer` | none | `AgentHost.answer`, then the adapter's `answer` |
| `subscribe` | `stream`, `ack`, `stop(page)` | the same three on `AgentHost` |
| `manage` | `manage` | `AgentHost.manage` |
| `markRead` | `receipt` | `AgentHost.receipt` |
| `usage` | `capacity`, `usage` | plan limits from `provider-limits.cjs` |
| `queued` | `messageAction` | `AgentHost.messageAction` |
| `attachment` | `attachment` | none |
| `captains` | `createCaptain`, `manage` with `assign` | none |
| `links` | `context`, `linkMatches` | none |

**Calls that go away:** `projects` and `threads` fold into `listThreads` and the workspace list. `metadata` and `readState` become thread fields. `creationOptions` splits into `models` and `captains`. `agentList` becomes `status` on each harness.

**Name clash:** `desk.provider.workspace()` already means "load everything", and `workspaceSettings` means sidebar settings. Rename them to `snapshot` and `sidebarSettings` first.

## Current and proposed

| | Now (jetstream#118) | Proposed |
| --- | --- | --- |
| A local thread's group | its agent | its workspace: agent and folder |
| Which agent runs a thread | the start of its ID, such as `codex_` | `thread.harness`. The IDs stay the same |
| Capabilities | Capy's, replaced for local threads | the harness's, minus `thread.limits` |
| Capy can't load | local threads don't load either | each harness loads and fails on its own |
| No Capy key | no local agents | local agents still work |
| Marks and sidebar order | saved per Capy key | local ones saved without the key |

## How each agent fits

| | Capy | Codex | Claude | Grok |
| --- | --- | --- | --- | --- |
| Source | project | folder | folder | folder |
| When you quit Jetstream | continues | stops | stops | stops |
| Approvals | in Capy | one at a time or for the session | the choices Claude gives | saying no ends the turn |
| Captains, web links | yes | no | no | no |
| Built by | a wrapper around `provider-capy.cjs` | shared host | shared host | shared host |

## One worked example

You have `jetstream · Codex` open and start a Claude thread on the same code.

```json
[
  {"id":"p1", "name":"jetstream", "harness":"capy", "source":{"kind":"capy-project", "projectId":"p1"}, "group":"tsunamit/jetstream", "layout":{"openThread":"jam_01"}},
  {"id":"ws_codex1", "name":"jetstream", "harness":"codex", "source":{"kind":"folder", "path":"/Users/ryan/code/jetstream"}, "group":"tsunamit/jetstream", "layout":{"openThread":"codex_a1"}},
  {"id":"ws_claude1", "name":"jetstream", "harness":"claude", "source":{"kind":"folder", "path":"/Users/ryan/code/jetstream"}, "group":"tsunamit/jetstream", "layout":{"openThread":null}}
]
```

1. **You open the list and pick `jetstream · Claude`.** The three share a `group`, so they are next to each other.
2. **You start a thread.** Jetstream looks for working threads whose folder is the same, or inside this one. It finds `codex_a1` and warns you.
3. **You pick a new worktree.** Jetstream runs `git worktree add`, then calls:

```js
claude.createThread(
  {kind:'folder', path:'/Users/ryan/code/jetstream'},
  {text:'Keep focus on the same row…', requestId:'…', folder:'/Users/ryan/code/jetstream-2'})
```

4. **The host saves the thread and returns it.** Jetstream adds `workspaceId`:

```json
{"id":"claude_b2", "workspaceId":"ws_claude1", "harness":"claude", "title":"Keep focus on the same row…", "status":"working", "ask":null,
 "source":{"kind":"folder", "path":"/Users/ryan/code/jetstream"},
 "work":{"kind":"folder", "host":"ryan-mbp", "path":"/Users/ryan/code/jetstream-2", "branch":"jetstream-2", "worktree":true}}
```

5. **Claude asks to edit a file.** `ask` is filled in, and `status` stays `working`. The needs-you list is every thread where `ask` isn't null.
6. **You press 1.** The UI calls `claude.answer('claude_b2', ask.id, 'allow')`, using an option ID that Claude gave.

## The one-agent rule can go away later

- **The rule lives in one place:** the check that creates or moves a thread compares `thread.harness` with `workspace.harness`.
- **Threads already record their agent,** so saved threads don't change.
- **Only `workspaces.json` changes.** One `harness` and `source` becomes a list with one entry.
- The UI then adds agent labels and an agent field for new threads.

## What happens to what you have

- **Capy projects:** each one shows up as a workspace with the same ID. Nothing is written to Capy. Jetstream saves only the layout.
- **Local threads from jetstream#118:** each pair of agent and folder becomes a workspace. `agents/threads.json` already has `agent` and `cwd`, so the old rows work without a rewrite. A moved thread gets a `workspaceId`.
- **Sidebar order, marks and drafts:** they use thread IDs, so they carry over. Model defaults saved under an agent start fresh.
- **Same code:** `group` is the git remote for a folder and the main repository for a Capy project. With no match, it's the workspace name. It affects only the order of the list.

## What stays, changes or goes

| Pull request | Stays | Changes | Goes |
| --- | --- | --- | --- |
| jetstream#115 Codex | all of it | nothing | nothing |
| jetstream#116 Claude | all of it | nothing | nothing |
| jetstream#117 Grok | all of it | nothing | nothing |
| jetstream#118 base | host, saved chats, queue, approval bar, process code, the adapter contract | the host groups by workspace and checks for shared folders. `provider-agents.cjs` becomes the harness list. The agent picker moves to "new workspace" | agents as projects, choosing an agent for each thread, routing by ID |

The new parts are `workspaces.json`, the switcher, "new workspace", the worktree step, and loading each harness on its own.

**Not tested:** Codex can write only inside its folder. A worktree keeps its git data in the main repository, so a commit there may need approval. Try this before building the worktree step.

## What we'd need from Capy's API

None of these block version one.

| Need | Today | Without it |
| --- | --- | --- |
| Where a thread runs: cloud, dock or device | only `dock` | we show `in Capy` |
| The branch or pull request with a thread's changes | not on the thread | you open the thread in Capy |
| Answer a request | `ask` can be read, and I found no way to answer it | reply with a message, or open Capy |
| List threads with no project | not clear from the docs | they stay hidden, as today |

Two useful fields already exist, but Jetstream drops them: the project's `repos`, for `group`, and `ask.kind`, for the needs-you list.
