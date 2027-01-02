# Spaces: one codebase, any agent

**Status:** proposal with a prototype you can use. The data is fake and nothing here is built into Jetstream yet.

**The idea:** a space is a codebase, such as `jetstream`. It holds every thread about that code, from Capy, Codex, Claude or Grok. Jetstream owns spaces. A Capy project gives you one, and so does a folder on your Mac.

- **Your Capy projects become spaces by themselves.** There's nothing to set up.
- **Claude, Codex and Grok need a folder.** Jetstream asks for it the first time you use one in a space.
- **Each thread has an agent and an environment.** Jetstream remembers your last choice in each space.
- **Captains stay.** Only Capy has them.

Read next: [the API proposal](api.md) · [decisions for Ryan](#decisions-for-ryan)

```mermaid
flowchart TD
  P[Capy project] -->|its repositories| S[Space: jetstream]
  F[Folder on this Mac] -->|its git remote| S
  S --> T1[Capy threads and Captains]
  S --> T2[Claude threads]
  S --> T3[Codex and Grok threads]
```

## Try it

```sh
cd apps/desktop && npm ci && npm run build && cd ../..
node docs/provider-workspaces/prototype/serve.cjs --port=4320
```

Open http://127.0.0.1:4320. It's the real Jetstream web app with fake Capy and agent data. Replies stream, and approvals work.

- **Start over:** `Space p p`, then type "start over".
- **See the first launch:** `Space p p`, then type "first launch".
- Claude asks for something in `harmonize` about 20 seconds after you open it.

## How many keys it takes

Counted by a script that presses the keys in the prototype. Typing the prompt isn't counted. `Ctrl+Enter` counts as one.

| What you do | Keys | Which |
| --- | --- | --- |
| First launch with your Capy projects | 0 | They're already spaces |
| First Claude thread in `jetstream` | 6 | `Space t a`, Enter, Enter, prompt, `Ctrl+Enter` |
| `jetstream` to `harmonize`, or back | 3 | `Space s`, Enter |
| Quick Claude question, folder is free | 4 | `Space t n`, prompt, `Ctrl+Enter` |
| Quick Claude question, folder is busy | 6 | The same, then Down, Enter to share |
| Answer Claude from another space | 4 | `Space n`, `Ctrl+l`, `1` |
| New space from a folder | 6 | `Space s`, `syn`, Enter |

## The screens

### 1. A space with mixed agents

![A space with mixed agents](screens/01-space.png)

- The agent is a quiet label on the right. A space with one agent has no labels.
- The title bar says who runs the thread, in which folder, on which branch.
- `Focus bugs` is a folder that holds two agents. It's only a picture of the idea: you can't make or edit folders in the prototype.

### 2. Switch space: `Space s`

![The space list](screens/02-switch-space.png)

- It opens on the last space you used, like alt-tab. You land on the thread you left.

### 3. The first Claude thread in a space

![Jetstream asks where the code is](screens/03-first-claude-thread.png)

- `Space t a` starts a thread and picks the agent first. It opens on the other agent you used last.
- Jetstream lists folders with the same code, so it's usually one Enter. Codex and Grok then use the same folder.

### 4. A space from a folder

![A new space from a folder](screens/04-space-from-folder.png)

- Type part of a folder name in the space list. If a space already has that code, the row says "add to" that space.

### 5. Start a thread: `Space t n`

![Start a thread](screens/05-new-thread.png)

- It uses your last agent and environment in this space.
- You see the repository, the branch and who else is working in that folder.

### 6. The folder is busy

![Share the folder, use a worktree, or cancel](screens/06-busy-folder.png)

- Jetstream asks before it starts. New worktree is first, because it can't overwrite anyone's files.
- If you already picked the busy folder yourself, it doesn't ask again.

### 7. Environments for Claude: `Space o e`

![Environments for Claude](screens/07-environment-claude.png)

- Codex and Grok get the same list. Switching between them keeps your choice.

### 8. Environments for Capy

![Environments for Capy](screens/08-environment-capy.png)

- It says "Capy default" because your organization can make a dock the default.

### 9. Claude needs you in another space

![A banner from another space](screens/09-claude-asks-elsewhere.png)

- The banner is the one Jetstream has today. It now names the space and the agent.
- The count at the bottom covers every space.

### 10. Answer from anywhere: `Space n`

![Every request, with its answers](screens/10-needs-you.png)

- `Ctrl+l` moves into the request. Only then do the number keys work, and only for that request. If it closes first, your key does nothing.
- Capy has no way to answer from here that I could find, so its requests open the thread.

### 11. A Capy project with the same code

![Add it to the space or keep it separate](screens/11-same-code.png)

- Jetstream suggests, you decide, and it asks once. It waits in the space list until you open it.

### 12. An agent that isn't ready

![Claude signed out and Grok not installed](screens/12-agent-not-ready.png)

### 13. The task board: `Space k`

![The task board with every space](screens/13-task-board.png)

- It stays as it is, across every space. Columns say how far along work is, and spaces say which code it's about.

### Today: jetstream#118

![jetstream#118 today](screens/14-today.png)

Each agent is its own project. `Fix MIDI import timing` is harmonize work, but it sits under Codex with jetstream work.

## What changed since the last version

- **The two space setup screens are gone.** You add a folder at the moment you need it.
- **`Space t a` is new.** Changing the agent meant leaving Insert, opening a field and going back.
- **Today's project menu becomes the space menu**, in the same place.
- **The six changes from the review are in the design, all as proposals:**
  1. Matching code suggests a space. It never joins two projects by itself.
  2. Each local thread remembers its space, even if its folder is deleted.
  3. A busy folder asks first.
  4. The environment stays when you switch agent.
  5. Approval keys only answer the request on screen.
  6. Being in a Captain's crew is separate from how rows nest.

The prototype shows 1, 3, 4 and 5. For 2, it remembers the space but has no screen for a missing folder. 6 is only in [the API](api.md#5-nesting-and-coordination).

## What still worries me

1. **The busy question could get annoying.** If you run many local threads in one space, you'll see it often. Picking "New worktree" once in the environment list makes it your default there, but then you have worktrees to clean up. There's no design for that yet.
2. **You could hear about a request a minute late.** Jetstream refreshes the list every 60 seconds. The prototype checks every 3. Local agents should tell Jetstream right away.
3. **Replies aren't covered in the prototype.** Replying to an old thread in a busy folder should ask too, once for each thread.

## Decisions for Ryan

1. **Can a space have several repositories?** *Pick: yes, but at most one Capy project for now.*
2. **Who owns sidebar folders?** *Pick: Jetstream.* They can mix agents. Your Capy pins stay, but your Capy folders wouldn't show up at first.
3. **What happens when a folder is busy?** *Pick: ask, with a new worktree first.*
4. **Should local agents work without Capy connected?** *Pick: yes.* It means changing the connection screen.
5. **Change jetstream#118 before it merges?** *Pick: yes.* It saves local threads by agent. Worktrees and folder search can come later.

Side by side chats stay out for now. The page can hold only one open thread.

## About the prototype

`prototype/` runs the real web app and agent host from this branch, which has `main` and `local-agents` merged in. It replaces parts of the page and the agents only while it runs.

- `serve.cjs` starts it, `walk.cjs` presses the keys and counts them, and `shots.cjs` makes the screens.
- Folders, branches and worktrees are made up. Nothing touches your disk.
- A draft keeps its text if you reload the page, but not its agent or environment. The real one should keep both.
