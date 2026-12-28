# Workspaces for several agents

**Status:** proposal. Nothing here is built. The screens are the real Jetstream UI with fake data.

**The idea:** a workspace is one agent working on one thing, such as `jetstream · Codex`. Every thread in it uses that agent. The same code can have several workspaces, and they sit next to each other in one list.

- **You switch workspaces, not agents.** `Space s` opens the list. Enter goes back to the last one.
- **One list shows everything that needs you,** from every workspace. It keeps its key, `Space n`.
- **Every thread shows where its work is:** a folder on this Mac, or Capy.
- **Jetstream warns you** before two threads change the same folder at once.

Read next: [the API proposal](api.md) · [decisions for Ryan](#decisions-for-ryan)

## What we're trying to do

Ryan's question: "right now we just assume everything is under capy and managed by capy. now there could be several providers and perhaps confusing unless we have some concept of workspaces".

So the goal is: **use any agent without having to remember where a chat is, who runs it, or what stops when you close the app.**

## The screens

### 1. A local workspace

![A Codex workspace](screens/01-workspace-codex.png)

- The project menu at the top left becomes the workspace menu.
- The title bar shows the folder and the computer. Two threads can use different folders, so this belongs to the thread.
- The status line names the workspace and counts what needs you.

### 2. A Capy workspace

![A Capy workspace](screens/02-workspace-capy.png)

- It is a Capy project, shown the way it is today. Captains appear only here.
- `dock studio` is the machine. Capy's API names a machine only when it's a dock, so other threads just say `in Capy`.

### 3. Switch workspace: `Space s`

![The workspace list](screens/03-switch-workspace.png)

- Workspaces for the same code stay together, in a fixed order. The agent has its own color.
- It opens on the last workspace you used, so `Space s` then Enter goes back and forth.
- Type to filter, such as `har cl`.
- A workspace opens to the thread you left.

### 4. Create a workspace

![Create a workspace](screens/04-new-workspace.png)

- Pick the agent once, here. New threads don't ask again.
- Each Capy project is already a workspace. If you pick Capy here, you choose one of your projects.

### 5. Start a thread

![Start a thread](screens/05-new-thread.png)

- There is no agent field, only the folder and the model.
- Two threads are already working in this folder. One is in a different workspace, `jetstream · Codex`. The folder line warns you either way.

### 6. Two agents, one folder: `Space o f`

![Choose a folder](screens/06-same-folder.png)

- You can still share the folder. Jetstream warns you, but doesn't block you.
- A git worktree gives the thread its own copy of the code and its own branch.

### 7. What needs you, everywhere: `Space n`

![Everything that needs you](screens/07-needs-you.png)

- The list exists today. New: the workspace name, the full request, and answering from here.
- You move into the preview before a number key works. That stops you from allowing something by accident.

### 8. An agent that isn't ready

![Claude signed out and Grok not installed](screens/08-agent-not-ready.png)

### 9. A workspace whose agent signed out

![A signed-out workspace](screens/09-signed-out-workspace.png)

- You can still read the chats and write a draft.
- Jetstream shows the command. It never signs in for you.

### Later: two agents side by side

![Codex and Claude side by side](screens/10-later-side-by-side.png)

**This is not in version one.** The page can hold only one open thread. Splits need each pane to have its own chat, reply and live updates. Until then, the web app can do this with two browser windows. The Mac app has one window.

## Compare: other main screens

**Mixed agents in one workspace.** One place per piece of work, with the agent as a label. This can come later without changing saved threads.

![Mixed agents in one workspace](screens/11-alternative-mixed-agents.png)

**What jetstream#118 does today.** Each agent is a project. This screen is the real branch, not a mockup. Look under Codex: `Fix MIDI import timing` is harmonize work, mixed in with jetstream work.

![jetstream#118 today](screens/12-today-pull-request-118.png)

## The options

| Option | Good | Bad | Pick |
| --- | --- | --- | --- |
| **By agent** (jetstream#118) | Already built | Mixes unrelated work under one agent | No |
| **One list of everything** | Nothing to set up | Gets long. No place for a folder or a saved view | No. `Space p f` already searches everything |
| **Workspace with one agent** | Small step from jetstream#118. Simple rules | Same code shows up more than once | **Version one** |
| **Workspace with any agent** | One place per piece of work | Every thread needs an agent label, and actions differ by row | Later |
| **Full tmux style** (sessions, windows, panes) | Powerful for two agents at once | Needs splits, which Jetstream doesn't have. More to learn | Take the switcher now, splits later |

### What one agent per workspace changes

- **Simpler:** no agent question for each thread, no agent labels in the sidebar, one sign-in state and one set of actions per workspace.
- **Cost:** three agents on one repository means three workspaces. Your view of that work is split, and a thread can't change agent.
- **Compared with jetstream#118:** close. It groups local threads by agent. This groups them by agent and folder. The sidebar already filters by one group, and the adapters don't change.

## What the UI has to do

**Ryan** = he asked for it. **Evidence** = the code or the adapter work showed it. **Assumption** = our guess.

| # | Requirement | Why | From |
| --- | --- | --- | --- |
| 1 | One agent per workspace, for now | "what if each workspace had to be declared under which type of agent harness (for now)" | Ryan |
| 2 | Switch workspaces by key and return to where you were | He compared it to tmux. The keys are our guess | Ryan |
| 3 | Talk to Codex, Claude and Grok using his subscriptions | "Yes subs are best please" | Ryan |
| 4 | Show where each thread runs and what stops on quit | Quitting Jetstream stops local agents. Capy threads don't depend on it | Evidence |
| 5 | Show agents that can't run, and the command that fixes it | Each has its own sign-in, version and billing checks | Evidence |
| 6 | Show the full request before you allow it | The first Claude and Grok adapters cut long requests and still offered Allow. Both are fixed on their branches, and the host now declines a request that's too long to show | Evidence |
| 7 | Show only actions the agent supports | Local threads have no Captain, web link or attachments | Evidence |
| 8 | One agent failing must not hide the others | Today, if Capy's list fails to load, local threads don't load either | Evidence |
| 9 | Local agents work without Capy | Today they need Live mode, which needs a Capy key | Evidence |
| 10 | Warn before two threads change one folder | Nothing stops this today | Evidence |
| 11 | One needs-you list for all workspaces | We think he'll run several at once | Assumption |
| 12 | Keep workspaces for the same code together | Otherwise the names are easy to mix up | Assumption |

Two things the screens don't show, but he should know:

- **Grok runs some commands without asking,** such as `touch`. Saying no ends its turn. The agent picker should say so.
- **Quitting needs a warning** when local agents are still working.

## Your workspace questions, checked against the code

1. **Two agents, one folder.** The risk is real, and jetstream#118 has no check for it. One host runs all local agents, so it can compare folders across workspaces. It can't see an agent you started in a terminal, or a Capy thread that uses the same folder.
2. **Where the work is.** True for local threads. For Capy, "on a cloud branch" isn't always right: a thread can also run on a dock or on your own computer. The API doesn't give the branch.
3. **A "General" workspace.** Drop it. It would need an agent, and local threads always have a folder. Capy threads with no project are the only gap, and Jetstream doesn't list those today either.
4. **Moving a thread.**
   - Local: moving never changes the folder. In version one you can move only between workspaces with the same agent.
   - Capy: this doesn't hold. A Capy workspace is a project, so moving changes the drives, MCP servers and tools the thread can use. Leave that to Capy for now.
   - Captains: a crew must stay in its Captain's project. Capy enforces that.
5. **Actions.** They can be set per workspace, with a few exceptions per thread. A Capy subagent is read-only, for example.

## If our guesses are wrong

- **He wants one place per piece of work:** move to mixed workspaces. Threads already record their agent, so only the workspace file changes.
- **He wants agents to work together:** splits aren't enough. We'd need a way to send one thread's result or changes to another, and to show that link. That's a separate design.

## Decisions for Ryan

One agent per workspace is already decided. These are open:

1. **Leave side by side out of version one?** *Pick: yes.* It's the biggest UI change, and everything else works without it.
2. **When a folder is in use, share it or make a worktree by default?** *Pick: share it, with the warning.* A worktree leaves out uncommitted changes, which would be a surprise.
3. **Answer requests from the needs-you list?** *Pick: yes,* after moving into the preview, and only with the full request on screen.
4. **Should local agents work without Capy connected?** *Pick: yes, in version one.* It means changing the connection screen.
5. **Change jetstream#118 before it merges, or after?** *Pick: before.* Then there are no saved threads to regroup. jetstream#115, jetstream#116 and jetstream#117 stay as they are.

## About the screens

`prototype/` runs the real web app and the real agent host from `local-agents`, with fake Capy and agent data. It changes the page only while a screenshot is taken. To make them again:

```sh
cd apps/desktop && npm ci && npm run build
node ../../docs/provider-workspaces/prototype/shots.cjs
```
