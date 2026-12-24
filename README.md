<div align="center">

# Jetstream

**[Capy](https://capy.ai), with nvim keys.**

Browse threads, read agent output, and reply without leaving the keyboard.

<img src="docs/images/workspace.png" alt="Jetstream with a thread list on the left, a conversation with two lines of code selected in Visual mode, and a reply box below" width="100%">

</div>

## Keys you already know

<img src="docs/images/keys.gif" alt="Moving through threads with j and k, finding a thread with Space p f, then editing a reply with Vim keys" width="100%">

| Keys | What they do |
| --- | --- |
| `j` `k` | Move up and down |
| `Ctrl` + `h` `j` `k` `l` | Switch windows |
| `Space` `p` `f` | Find a thread |
| `Space` `q` | See what needs you |
| `{` `}` | Jump between messages |
| `v` `V` `y` | Select and copy |
| `i` | Write a reply |
| `Ctrl` + `o` / `i` | Go back / forward |

Press `?` to see every shortcut. You can [remap them](apps/desktop/CONFIG.md).

## Find any thread

`Space` `p` `f` searches every project and previews as you move.

<img src="docs/images/find.png" alt="Search window with three matching threads and a preview" width="100%">

## Forget a key? Press Space.

Pause after `Space` and Jetstream shows what you can press next.

<img src="docs/images/which-key.png" alt="Popup listing the keys available after Space" width="100%">

## Reply in Vim

The reply box has motions, text objects, registers, and macros. `Ctrl` + `Enter` sends.

<img src="docs/images/reply.png" alt="A multi-line reply being edited in Normal mode" width="100%">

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
