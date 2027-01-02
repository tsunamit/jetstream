# API proposal: spaces and harnesses

This is Jetstream's own interface, between the UI and the agents. Back to [the proposal](README.md).

**In short:** Jetstream owns spaces and folders. A harness owns threads, environments and nesting. The one thing to untangle is `projectId`, which means three things today: the Capy project, the sidebar group, and which agent runs a thread.

## Where the sketch was wrong

| Sketch | Proposed | Why |
| --- | --- | --- |
| A link per local harness, each with `folder` | One folder list for the space, saved per computer | Codex, Claude and Grok use the same folder. Three links would repeat it and could disagree |
| `computer` on each link | Leave it out for now | Local agents run only on the computer running Jetstream, and `spaces.json` is saved there too |
| `kind: 'worktree'` | `place` and `copy` are separate | A worktree is a separate copy on this computer, not another place |
| `environments(link)` | `environments(space)`, async | Docks come from a Capy call that isn't tied to a project. Local choices need the space's folders |
| `discover()` returns a list | It's async and includes repositories | Capy sends them, and [provider-shapes.cjs:17](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/provider-shapes.cjs#L17) drops them |
| `Thread.environment` always set | It can be `null` | Capy names only docks. Other threads may run in the cloud or on a paired device |
| `Thread.spaceId` from the harness | Jetstream works it out | A harness knows its project or folder, not our spaces |
| `Thread.folder` | Renamed: `environment.folder` is on disk, `groupId` is the sidebar folder | One word meant two things |
| `nesting: boolean` | `{supported, reason}` | Matches today's capabilities, and the UI shows the reason |
| No status or request | `status` and `ask` | A Codex thread that asks is still working, so they're separate |

What held up: Jetstream owning spaces, links to native spaces, the harness deciding environments, `parentId`, and a coordinator role.

## The types

```ts
type HarnessId = 'capy' | 'codex' | 'claude' | 'grok';

// spaces.json: what a space is. It would mean the same on any computer.
type Space = {
  id:string;
  name:string;
  repos:string[];        // 'github.com/tsunamit/jetstream'. Empty = no git remote
  links:{harness:HarnessId, account:string, projectId:string}[];   // at most one per harness. Only Capy has these today
  separate:{harness:HarnessId, account:string, projectId:string}[];   // same code, but you said "Keep separate"
};

// spaces-local.json: what is true only on this computer.
type LocalSpaces = {
  folders:Record<string, string[]>;        // space ID to copies of its code
  threads:Record<string, string>;          // local thread ID to space ID. Saved at creation, never worked out again
  last:Record<string, {threadId:string | null, harness:HarnessId, environment:Partial<Record<'capy' | 'local', string>>}>;
};
type Group = {id:string, spaceId:string, name:string, threadIds:string[]};   // a sidebar folder

// What a harness reports.
type NativeSpace = {projectId:string, name:string, repos:string[]};   // main repositories only

type Environment = {
  id:string;
  name:string;
  place:'cloud' | 'dock' | 'this-computer';
  copy:'fresh' | 'shared' | 'worktree';
  folder:string | null;
  onQuit:'stops' | 'continues';
  repo:string | null;
  branch:string | null;      // null = the harness doesn't say
  busy:string[];             // thread IDs working in this folder now
  state:'ready' | 'missing'; // missing = the folder is gone
};

type HarnessThread = {
  id:string;
  harness:HarnessId;
  origin:{projectId:string} | {folder:string} | null;   // Jetstream turns this into spaceId
  title:string;
  status:'working' | 'waiting' | 'idle' | 'failed' | 'archived' | 'unknown';
  ask:Ask | null;                    // not null = needs you
  environment:Environment | null;    // null = the harness doesn't say
  parentId:string | null;            // how rows nest. null = top level
  coordinatorId:string | null;       // whose crew it's in. Changing it can change access
  role:'thread' | 'coordinator';     // coordinator = Captain
};
type Thread = HarnessThread & {spaceId:string | null, groupId:string | null};

interface Harness {
  id:HarnessId;
  name:string;
  capabilities:Record<string, {supported:true} | {supported:false, reason:string}>;   // adds nesting, coordinates

  discover():Promise<NativeSpace[]>;                    // empty for Codex, Claude and Grok
  environments(space:Space):Promise<Environment[]>;     // the harness decides, the user picks
  status():Promise<{state:'ready'|'missing'|'outdated'|'signed-out'|'api-key'|'error', detail:string}>;
  models():Promise<ModelCatalog>;

  listThreads():Promise<HarnessThread[]>;
  createThread(space:Space, input:{text:string, requestId:string, environmentId:string, model?:ModelChoice,
    projectId?:string, parentId?:string, machineSize?:string}):Promise<HarnessThread>;
  createCoordinator?(space:Space, input:{name:string, brief?:string, requestId:string, projectId?:string, model?:ModelChoice}):Promise<HarnessThread>;
  setCoordinator?(id:string, coordinatorId:string | null):Promise<void>;   // there is no call to change parentId
  onChange(listener:(thread:HarnessThread) => void):void;                  // tells Jetstream at once, no 60 second wait

  // The same jobs as today: messages, send, stop, answer, subscribe and ack, manage, markRead,
  // queued messages, attachments, usage, dispose.
}
```

`ModelCatalog` and `ModelChoice` keep the shapes in `apps/desktop/PROVIDERS.md`. `Ask` is an approval with its choices, a question, or something to do in Capy. I found no Capy endpoint that answers a request, so `answer` is a capability that Capy lacks.

## 1. How a space is made

**From a Capy project, by itself:**

1. Jetstream lists the projects. Each has `repos`, marked `primary` or `lazy`.
2. A project that is already linked keeps its space, even if its name or repositories change.
3. Otherwise, it gets its own space.
4. If another space has the same primary repositories, Jetstream offers "Add to" that space or "Keep separate". It asks once, when you open the project, and saves the answer.
5. Projects with no repositories never match anything.

Two projects can share code but use different branches, credentials or access, so matching only suggests. A space has at most one Capy project for now. Joining two can come later.

**From a folder:**

1. Find the top of the git checkout, and read `origin` with `git config --get remote.origin.url`. Don't use `git remote get-url`: it applies the user's rewrite rules and can return a different address. I saw that happen here.
2. Turn the address into `host/owner/name`, so SSH and HTTPS match. Capy sends only `owner/name`; I assume GitHub.
3. Look for spaces with this repository, and show the result before you press Enter: "add to website" or "new space".
4. If several spaces match, show one row for each.

**Finding folders:** the prototype lists folders with the same code. The real one could look for git folders next to the ones you already use, and in the usual places like `~/code`. It would read only each folder's git settings. Until that exists, you type the path.

**No git remote:** the space has no repositories and is matched by its folder. Codex, Claude and Grok work. Capy isn't offered. If you add a remote later, Jetstream offers to match it. A folder that isn't in git also works, but without worktrees.

## 2. Awkward cases

| Case | What happens |
| --- | --- |
| **Capy project with several repositories** | One space with all its primary repositories. Lazy ones don't count for matching. You add a folder for each repository you use locally, and a local thread works in one folder |
| **Capy project with no repositories** | A space with only the Capy link |
| **Two Capy projects, same main repositories** | Two spaces. If one of them has no Capy project yet, Jetstream offers to join them once |
| **A worktree or folder was deleted** | The thread stays in its space and you can read it. Jetstream offers to find the folder. It never uses another one by itself |
| **Two projects that share only some repositories** | Two spaces. A folder for a shared repository goes to the space with only that repository, or Jetstream asks |
| **Fork** | `origin` decides, so a fork is its own codebase. If `upstream` matches a space, Jetstream offers that space instead |
| **Same repository, two computers** | Each computer saves its own folders. The Capy link gives both the same space. Names and sidebar folders don't sync |
| **Two copies on one computer** | One space with two folders. Both show up as environments |
| **Captain or thread with no Capy project** | Listed under "No space". Captains can load today; for threads, the docs don't say how to list them |

## 3. Where the code assumes a space is a Capy project

Line numbers are from `b10005f` on this branch, which has `main` and `local-agents` merged in.

**What belongs to whom**

| Jetstream | Harness |
| --- | --- |
| Spaces, their names, repositories and folders | Its native spaces and their IDs |
| Which space a thread is in | Which project or disk folder a thread came from |
| Sidebar folders, order, last open thread | Threads, messages, status, requests |
| Making a git worktree, asking about a busy folder | Which environments it can start in |
| Showing nesting | Who the parent is, and coordinators |

**What to untangle**

| Assumption | Where | Change |
| --- | --- | --- |
| **An agent is a project.** The host reports each agent as one | [agent-host.cjs:105](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/agent-host.cjs#L105), [160](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/agent-host.cjs#L160), [provider-agents.cjs:11](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/provider-agents.cjs#L11), [13](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/provider-agents.cjs#L13) | Report `harness` and `origin` |
| **The project says who runs a new thread** | [provider-agents.cjs:17](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/provider-agents.cjs#L17), [agent-host.cjs:182](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/agent-host.cjs#L182), [190](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/agent-host.cjs#L190), [new-thread.js:12](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/new-thread.js#L12), [41](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/new-thread.js#L41), [52](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/new-thread.js#L52), [219](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/new-thread.js#L219), [306](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/new-thread.js#L306) | Send `harness` and `environmentId` |
| **The start of the thread ID says who runs it** | [agent-host.cjs:34](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/agent-host.cjs#L34), [35](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/agent-host.cjs#L35), [renderer.js:7](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/renderer.js#L7), [8](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/renderer.js#L8) | Read `thread.harness`. The IDs stay |
| **A Capy project is only a name.** Its repositories are dropped | [provider-shapes.cjs:17](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/provider-shapes.cjs#L17) | Keep them |
| **Capy threads load by project, along with everything else.** If Capy fails, local threads don't load | [workspace.cjs:30](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/workspace.cjs#L30), [provider-agents.cjs:10](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/provider-agents.cjs#L10) | Load each harness on its own |
| **The open space is a project** | [renderer.js:274](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/renderer.js#L274), [281](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/renderer.js#L281), [303](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/renderer.js#L303), [344](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/renderer.js#L344), [351](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/renderer.js#L351), [393](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/renderer.js#L393), [reference-view.js:345](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/reference-view.js#L345), [reload-view.js:97](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/reload-view.js#L97), [recent-views.js:30](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/recent-views.js#L30) | Use `spaceId` |
| **The sidebar filters and groups by project** | [sidebar-state.js:70](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/sidebar-state.js#L70), [75](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/sidebar-state.js#L75), [91](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/sidebar-state.js#L91), [98](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/sidebar-state.js#L98), [sidebar.js:99](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/sidebar.js#L99), [204](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/sidebar.js#L204), [237](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/sidebar.js#L237), [new-thread.js:29](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/new-thread.js#L29) | Use `spaceId`, and add folders |
| **Lists and notifications look up a project name** | [sidebar.js:175](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/sidebar.js#L175), [picker.js:446](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/picker.js#L446), [472](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/picker.js#L472), [central-search.js:28](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/central-search.js#L28), [notifications.js:65](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/notifications.js#L65), [activity-state.js:52](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/activity-state.js#L52), [activity-view.js:195](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/activity-view.js#L195) | Look up the space, and add the agent |
| **Model defaults are saved by project** | [new-thread.js:69](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/new-thread.js#L69), [338](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/new-thread.js#L338) | Save by space and harness |
| **Settings files are named after the Capy key** | [desk-operations.cjs:37](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/desk-operations.cjs#L37) | `spaces.json` has no key in its name. Links record the Capy account |
| **Local agents need Live mode, so they need a Capy key** | [desk-operations.cjs:101](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/desk-operations.cjs#L101), [provider.cjs:23](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/provider.cjs#L23) | Start local harnesses without Capy |

**These should keep using the Capy project:** picking a Captain and assigning crew ([workspace.cjs:58](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/workspace.cjs#L58), [tree-actions.js:113](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/tree-actions.js#L113), [295](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/tree-actions.js#L295)), and creating Capy threads ([workspace.cjs:54](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/workspace.cjs#L54)). They're Capy's own rules, so they move behind the Capy harness.

**Name clash:** the call named `workspace` already means "load everything". Rename it to `snapshot`.

## 4. Environments

**What Jetstream can start**

| Harness | Today | Small addition |
| --- | --- | --- |
| Capy | A machine Capy chooses, with a size | **A dock.** Capy's create call accepts `dock`, and Jetstream already lists docks. [workspace.cjs:52](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/workspace.cjs#L52) refuses the field |
| Codex, Claude, Grok | A folder on this computer, sent as `cwd` | **A git worktree** that Jetstream makes, then sends as `cwd`. The adapters don't change |

**What the providers have, but Jetstream can't use yet**

| Provider | It has | Why not yet |
| --- | --- | --- |
| Capy | Threads on your own computer | The create call accepts a device, but the API has no call that lists devices |
| Claude | [Cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web) with `claude --cloud` | Jetstream could start one but not chat with it. A follow-up exits without waiting for the reply, and streaming output isn't supported there |
| Codex | Cloud tasks, with a [`--cloud` option](https://github.com/openai/codex/blob/main/codex-rs/exec/src/cli.rs) in its command line | Our adapter uses Codex's app server, whose guide shows no way to start one. Not tried |
| Grok | [Cloud agents](https://docs.grok.com/build/agents-window/subagents) in its desktop app | Our adapter uses the command line. I found no cloud option there |
| Claude, Codex, Grok | Their own worktree options | They differ. Claude starts from the default branch, and Grok [copies uncommitted changes](https://docs.grok.com/build/features/worktrees). One Jetstream worktree step works the same for all three |

**Rules**

- The harness returns only what it can start now. The UI adds nothing.
- A draft keeps its environment when you change the agent. Codex, Claude and Grok share one choice, and Capy has its own. If a choice no longer works, Jetstream asks.
- A new draft starts with the last choice you made in that space.
- **A busy folder asks first:** new worktree, share, or cancel. Jetstream checks the top of the git checkout, in every space, each time a turn starts. That includes queued replies. A thread you already said can share isn't asked about again until the folder is free.
- A worktree separates files. It doesn't limit what an agent can do.
- An environment is fixed once the thread starts.
- Capy's dock list doesn't say which projects may use a dock. Capy can refuse, and the draft stays.
- A dock can be your organization's default. When one is, Jetstream shouldn't promise "New cloud machine" for the first choice.

**Test first:** Codex may write only inside its folder, but a worktree keeps its git data in the main copy. A commit there may need approval.

## 5. Nesting and coordination

- **Top level by default.** A thread nests only when its harness gives a `parentId`.
- **Coordinator is a role.** Captains fill it, and the UI still says "Captain". `capabilities.coordinates` decides whether "New Captain" shows.
- **A crew is Capy only.** A Captain can't lead a Codex thread. Capy's crew call takes a Capy thread.

**Subagents, and what the adapters get now**

| Harness | What arrives | Show now | Later |
| --- | --- | --- | --- |
| Codex | A tool step when it starts a subagent, plus the child's ID and parent. The adapter drops the child's messages but passes on its approvals | A `Subagent` row in the parent's chat. Approvals show on the parent | Nested, read-only threads. Codex can list children by parent, but that's marked experimental |
| Claude | The child's messages, marked with the parent step. The adapter drops them but passes on approvals | A tool row in the parent's chat | The child's work inside that row. Its text needs `--forward-subagent-text`. It isn't a separate chat |
| Grok | Updates for the main session. The adapter ignores any other session | A tool row, if Grok sends one. Not tested | Unknown |
| Capy | Subagents open from a link, read-only | The same as today | Nested and read-only. Capy documents `GET /threads/{threadId}/subagents`. Not tried |

I wouldn't show Codex or Claude subagents as top-level threads. They are steps in a thread, and you can't usefully reply to them here.

**Crews and nesting are separate.** Today [tree-actions.js](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/tree-actions.js) treats joining a crew like moving a row. Joining a crew can change who has access, and a read-only subagent can't join one. So `parentId` only says how rows nest, and `coordinatorId` says whose crew it is.

## 6. Requests

- **An answer names its request:** `answer({threadId, askId, optionId})`. The host already refuses an answer to a request that closed.
- **The list must carry the whole request.** Today [agent-host.cjs](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/agent-host.cjs) sends only its title. `Space n` needs the details, the choices and how many are waiting.
- **The UI pins the request when you move into it.** If it changes, the number keys stop until you look again. After each answer you're back in the list, so a second press can't answer the next one.
- **Local agents should push changes.** [sidebar.js](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/sidebar.js) refreshes every 60 seconds, so a request from another space can show up a minute late.

**A bug to fix first:** when a live update arrives, [stream-view.js:151](https://github.com/tsunamit/jetstream/blob/b10005f/apps/desktop/stream-view.js#L151) puts the list selection back by thread ID. Rows that aren't threads jump to the top, so Enter can open the wrong one. The command list has this today, and a space list would too.

## 7. Folders

**Pick: Jetstream owns them.** One folder belongs to one space, and a thread is in one folder at most. Filing a Captain takes its crew along.

- **Why not use Capy's folders?** They can span projects, a thread can be in several, some are shared with your organization, and they can't hold Codex threads.
- **Why not both?** Two kinds of folder in one sidebar is hard to follow. A one-time "copy my Capy folders" can come later.
- **Pins stay as they are.** Capy threads pin in Capy, and local ones pin in Jetstream.

## 8. What stays, changes and goes

| Pull request | Stays | Changes | Goes |
| --- | --- | --- | --- |
| jetstream#115 Codex | all of it | nothing | nothing |
| jetstream#116 Claude | all of it | nothing | nothing |
| jetstream#117 Grok | all of it | nothing | nothing |
| jetstream#118 base | host, saved chats, queue, approval bar, process code, adapter contract, agent choice for each thread | `projectId` becomes `harness` and `origin`. The folder field becomes the environment field. Each harness loads on its own | agents as projects, routing by project |

**New:** `spaces.json` and `spaces-local.json`, matching by repository, the space list, `Space t a`, sidebar folders, docks for Capy, and the worktree step.

**What you have now carries over:**

- Each Capy project becomes a space.
- Local threads already save their agent and folder. Jetstream uses that once to pick a space, then saves the answer.
- Thread order and pins use thread IDs, so they stay. New drafts are saved by project and Captain, so they need their own ID, agent and environment. A Capy project's model defaults can move to its space. Ones saved for a local agent start fresh.

**A safe order to build it:**

1. Add `harness` and `origin` to threads. Nothing looks different.
2. Load each harness on its own.
3. Add spaces and matching, then switch the sidebar to `spaceId`.
4. Add the environment field, then docks and worktrees.
5. Add folders.

## One worked example

The space, with a Capy project. Its folder, `/Users/ryan/code/jetstream`, is in `spaces-local.json`:

```json
{"id":"sp_1", "name":"jetstream", "repos":["github.com/tsunamit/jetstream"],
 "links":[{"harness":"capy", "account":"a1b2", "projectId":"p1"}], "separate":[]}
```

1. You press `Space t a` and pick Claude.
2. Jetstream calls `claude.environments(space)` and shows the folder, a new worktree, and any other copies.
3. You pick the worktree. Jetstream makes it, then calls:

```js
claude.createThread(space, {text:'Keep focus on the same row…', requestId:'…', environmentId:'worktree:/Users/ryan/code/jetstream-2'})
```

4. Claude's harness returns the thread. Jetstream saves which space it's in and adds the last two fields:

```json
{"id":"claude_b2", "harness":"claude", "origin":{"folder":"/Users/ryan/code/jetstream-2"}, "title":"Keep focus on the same row…",
 "status":"working", "ask":null, "parentId":null, "coordinatorId":null, "role":"thread",
 "environment":{"id":"worktree:/Users/ryan/code/jetstream-2", "name":"jetstream-2", "place":"this-computer", "copy":"worktree",
   "folder":"/Users/ryan/code/jetstream-2", "onQuit":"stops",
   "repo":"github.com/tsunamit/jetstream", "branch":"jetstream-2", "busy":[], "state":"ready"},
 "spaceId":"sp_1", "groupId":null}
```

## What we'd need from Capy's API

None of these block the first version.

| Need | Today |
| --- | --- |
| List your paired computers | Accepted when creating a thread, but not listed |
| Where a thread runs, and its branch | Only `dock` |
| Which projects may use a dock | Left out of the dock list on purpose |
| Answer a request | It can be read, but I found no way to answer it |
| List threads with no project | I found no clear way |
