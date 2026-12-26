<div align="center">

# Jetstream

**nvim agent orchestration experience**

Read, reply, and jump between threads without leaving the keyboard.

<a href="docs/images/hero.mp4"><img src="docs/images/hero.gif" alt="Marking a thread, opening the marks list, jumping between marks with Space 1, 2 and 3, then finding another thread, replying with Vim keys, and jumping back to mark 1" width="100%"></a>

<sub>Real app, sample data. The large key labels are added to the video. Click for full quality.</sub>

</div>

## Your muscle memory works here

### Jump straight to your marked threads

The fastest way back to the threads you use most. `Space` `a` marks one, then `Space` `1`–`4` jumps to it from any project. `Space` `h` opens the list to reorder it.

<img src="docs/images/marks.gif" alt="Marking a thread, jumping between three marks with Space 1, 2 and 3, then opening the list and moving one to the top" width="100%">

<sub>Inspired by <a href="https://github.com/ThePrimeagen/harpoon">Harpoon</a> by ThePrimeagen.</sub>

### Fuzzy find any thread

`Space` `p` `f` searches every project. `Ctrl` + `n` / `p` moves, `Enter` opens.

<img src="docs/images/search.gif" alt="Typing webhook in the finder, moving through three results, and opening one" width="100%">

### Edit replies in Vim

Motions, text objects, registers, macros, and dot repeat.

<img src="docs/images/vim.gif" alt="Reordering lines with dd and p, repeating an edit with dot, undoing, and changing a word with ciw" width="100%">

### Move by window and jump list

`Ctrl` + `h` `j` `k` `l` switches windows. `Ctrl` + `o` / `i` goes back and forward through threads.

<img src="docs/images/panes.gif" alt="Moving between the tree, chat, and reply box, then going back and forward through three threads" width="100%">

### Start a thread with `:wq`

`Space` `t` `n` opens a new thread as a buffer. Write the prompt, pick a Captain, then `:wq`.

<img src="docs/images/create.gif" alt="Writing a prompt, assigning it to the Payments Captain, and creating the thread with :wq" width="100%">

### Fold tool output

`zo` and `zc` for one group. `zR` and `zM` for all of them.

<img src="docs/images/folds.gif" alt="Opening and closing folded tool output in a chat" width="100%">

### Forget a key? Pause.

Press `Space` and Jetstream shows what comes next. You can [remap every key](apps/desktop/CONFIG.md).

<img src="docs/images/keys.gif" alt="A popup listing the keys available after Space, then after Space t" width="100%">

## Supported agents

| Agent | Status |
| --- | --- |
| [Capy](https://capy.ai) | Works today |
| Claude Code | Planned |
| Codex | Planned |
| OpenCode | Planned |

## Try it

You need Node 22.12 or newer. The demo uses sample data, so you don't need an account.

```sh
git clone https://github.com/tsunamit/jetstream.git
cd jetstream/apps/desktop
npm ci
npm run build
npm run demo
```

Prefer a browser? Run `npm run web`, then open http://127.0.0.1:4310.

[Full docs](apps/desktop/README.md) · [Settings](apps/desktop/CONFIG.md) · [Development](apps/desktop/DEV.md)
