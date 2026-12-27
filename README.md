# Jetstream

Lightweight agent orchestration client/wrapper built for nvim power users who miss nvim.

I used to be a neovim user. So with all these new agent clients, I found myself missing the ease and speed of zipping around the interface using keybinds. This project is my way of rebuilding that familiar neovim experience over agent orchestration instead of the traditional code/text editor.

<a href="docs/images/hero.mp4"><img src="docs/images/hero.gif" alt="Marking a thread, opening the marks list, jumping between marks with Space 1, 2 and 3, then finding another thread, replying with Vim keys, and jumping back to mark 1" width="100%"></a>

<sub>Real app, sample data. The large key labels are added to the video. Click for full quality.</sub>

Customizable platform with familiar nvim keybinds to manage your agents and navigate the new agent interfaces.

Jetstream wraps your preferred providers (that have APIs). Use their coding agents, cloud compute, or bring your own compute. [Capy](https://capy.ai) is the only provider supported today.

## Features

- **Tree:** [nvim-tree](https://github.com/nvim-tree/nvim-tree.lua) experience catered to threads and leaders/captains
- **Panes:** navigate and manage window panes
- **Marks:** [harpoon](https://github.com/ThePrimeagen/harpoon) (cred ThePrimeagen). Mark threads and jump quickly to them with keybinds
- **Search:** fuzzy find threads across every project, with a preview
- **Jump list:** go back and forward through threads with `Ctrl` + `o` / `i`
- **Vim replies:** motions, text objects, registers, macros and dot repeat
- **New threads:** write a thread or captain in a buffer, `:wq` to create it
- **Message actions:** copy, quote or fork from any message, edit and resend your own
- **Notifications:** a banner when a thread finishes, fails or needs you
- **Usage:** subscription limits, cloud usage, and device RAM and disk
- **Customization:** [remap every key](apps/desktop/CONFIG.md), and pick themes, fonts, chat layouts and sounds
- **Mac and web:** same app and keybinds in both

## Demo clips

### Marks

`Space` `a` marks a thread. `Space` `1`–`4` jumps to it from any project. `Space` `h` opens the list, where `J` / `K` reorders it.

<img src="docs/images/marks.gif" alt="Marking a thread, jumping between three marks with Space 1, 2 and 3, then opening the list and moving one to the top" width="100%">

### Search

`Space` `p` `f` searches threads in every project. `Ctrl` + `n` / `p` moves through results with a preview, `Enter` opens one.

<img src="docs/images/search.gif" alt="Typing webhook in the finder, moving through three results, and opening one" width="100%">

### Panes and jump list

`Ctrl` + `h` `j` `k` `l` moves between the tree, chat and reply. `Ctrl` + `o` / `i` goes back and forward through threads.

<img src="docs/images/panes.gif" alt="Moving between the tree, chat, and reply box, then going back and forward through three threads" width="100%">

### Vim replies

The reply box is a Vim buffer. The clip shows `dd`, `p`, `A`, `.`, `u` and `ciw`.

<img src="docs/images/vim.gif" alt="Reordering lines with dd and p, repeating an edit with dot, undoing, and changing a word with ciw" width="100%">

### New thread

`Space` `t` `n` opens a new thread as a buffer. Write the prompt, pick a captain with `Space` `o` `c`, then `:wq` to create it.

<img src="docs/images/create.gif" alt="Writing a prompt, assigning it to the Payments Captain, and creating the thread with :wq" width="100%">

### Folds

`zo` and `zc` open and close one group of tool output. `zR` and `zM` do all of them.

<img src="docs/images/folds.gif" alt="Opening and closing folded tool output in a chat" width="100%">

### Key hints

Press `Space` and pause to see the next keys.

<img src="docs/images/keys.gif" alt="A popup listing the keys available after Space, then after Space t" width="100%">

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

## Future work

- Build a more comprehensive API interface
- Support for Claude Code
- Support for Codex
- Support for Antigravity
