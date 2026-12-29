# Spaces: one codebase, any agent

**Status:** proposal. Nothing here is built. The screens are the real Jetstream UI with fake data and mocked-up new parts.

**The idea:** a space is a codebase, such as `jetstream`. It holds every thread about that code, from Capy, Codex, Claude or Grok. Jetstream owns spaces. A Capy project is one way to get one, and a folder on your Mac is another.

- **Capy projects become spaces by themselves.** You set nothing up.
- **For Codex, Claude and Grok, you point the space at a folder.** Jetstream reads its git remote to find the right space.
- **You pick the agent and the environment for each thread.** Each agent offers its own environments.
- **Captains stay.** They're a "coordinator" role that only Capy fills today.

Read next: [the API proposal](api.md) · [decisions for Ryan](#decisions-for-ryan)

```mermaid
flowchart TD
  P[Capy project] -->|its repositories| S[Space: jetstream]
  F[Folder on this Mac] -->|its git remote| S
  S --> T1[Capy threads and Captains]
  S --> T2[Codex threads]
  S --> T3[Claude threads]
  S --> T4[Grok threads]
```

## The screens

### 1. A space with mixed agents

![A space with mixed agents](screens/01-space.png)

- The agent is a quiet label on the right, so titles still line up. Working, unread and needs-you marks look the same for every agent.
- `Focus bugs` is a folder. It can hold threads from any agent.
- `Release` is a Captain, with its crew nested under it. Only Capy has Captains, so those rows need no label.
- A space that uses one agent shows no labels at all.
- The title bar names the agent and where this thread runs.

### 2. Switch space: `Space s`

![The space list](screens/02-switch-space.png)

- It opens on the last space you used, so `Space s` then Enter goes back and forth.
- A space opens to the thread you left.

### 3. A space from a Capy project

![A space made from a Capy project](screens/03-space-from-capy.png)

- The space already exists. This screen is only for adding a folder, so local agents can work there too.
- Nothing is written to Capy.

### 4. A space from a folder

![A new space from a folder](screens/04-space-from-folder.png)

- If a space already has this code, Jetstream adds the folder to it. It doesn't make a second space.
- A folder without a git remote works too. It gets its own space, without Capy.

### 5. Start a thread

![Start a thread](screens/05-new-thread.png)

- The space is already known. You pick the agent, then the environment.
- The warning counts every local thread in that folder, whichever agent it uses.

### 6. Environments for Capy: `Space o e`

![Environments for Capy](screens/06-environment-capy.png)

- Docks are new here. Capy's API accepts one, but Jetstream doesn't send it today.

### 7. Environments for Claude

![Environments for Claude](screens/07-environment-claude.png)

- Codex and Grok get the same list.
- Claude, Codex and Grok also have their own clouds. Jetstream can't use those yet. [Here's why](api.md#4-environments).

### 8. An agent that isn't ready

![Claude signed out and Grok not installed](screens/08-agent-not-ready.png)

### 9. What needs you, in every space: `Space n`

![Everything that needs you](screens/09-needs-you.png)

- The list exists today. New: the space and agent, the full request, and answering from here.
- You move into the preview before a number key works, so you can't allow something by accident.

### Today: jetstream#118

![jetstream#118 today](screens/10-today-pull-request-118.png)

Each agent is its own project. Under Codex, `Fix MIDI import timing` is harmonize work mixed in with jetstream work. Spaces fix that.

## What you asked for, and where it is

| You said | In this proposal |
| --- | --- |
| "jet stream needs its own concept of spaces" | Jetstream saves spaces itself, not Capy |
| "pretty compatible with every providers' concept" | Each harness says how it knows a codebase: a Capy project or a folder |
| "might be nested or further organized into folders" | Captains nest their crew. Folders belong to Jetstream and hold any agent |
| "tied to a codebase" | A space is matched by its repositories |
| "people should be able to choose their env" | An environment field on every new thread. The harness decides the list |
| "no concept of nested or subagents then ... top level threads" | A thread is top level unless its harness names a parent |
| "we can still use captains concept for now" | A coordinator role that only Capy supports |

## What this costs

- **More to read in each row.** Mixed agents need a label, which shortens long titles.
- **More work than one agent per space.** The sidebar, new threads and saved settings all assume a Capy project today. [The full list](api.md#3-where-the-code-assumes-a-space-is-a-capy-project).
- **Setup for local agents.** Each space needs a folder once.

## Decisions for Ryan

1. **How big can a space be?** *Pick: it can have several repositories, and two Capy projects with the same main repositories share one space.* That fits "something bigger". The catch: a new Capy thread there also asks which project.
2. **Who owns folders?** *Pick: Jetstream.* They can mix agents. Your Capy folders wouldn't show up at first, but your pins still would.
3. **When a folder is in use, share it or make a worktree by default?** *Pick: share it, with the warning.* A worktree leaves out uncommitted changes, which would be a surprise.
4. **Should spaces and local agents work without Capy connected?** *Pick: yes.* If not, Capy still sits at the center. It means changing the connection screen.
5. **Change jetstream#118 before it merges, or after?** *Pick: before.* It saves local threads by agent, so changing it later means regrouping saved threads. jetstream#115, jetstream#116 and jetstream#117 don't need changes for this.

Side by side panes stay out for now. The page can hold only one open thread.

## About the screens

`prototype/` runs the real web app and the real agent host from `local-agents`, with fake Capy and agent data. It changes the page only while a screenshot is taken. To make them again:

```sh
cd apps/desktop && npm ci && npm run build
node ../../docs/provider-workspaces/prototype/shots.cjs
```
