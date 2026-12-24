<div align="center">

# Jetstream

**[Capy](https://capy.ai), with nvim keys.**

Read, reply, and jump between threads without leaving the keyboard.

<a href="docs/images/demo.mp4"><img src="docs/images/demo.gif" alt="Reading a thread, jumping between panes, switching threads, searching, replying in Vim, and creating a Captain and a thread, all from the keyboard" width="100%"></a>

<sub>Real app, sample data. Click for the full-quality video.</sub>

</div>

## Keys you already know

| Keys | What they do |
| --- | --- |
| `Ctrl` + `h` `j` `k` `l` | Jump between panes |
| `j` `k` `Enter` | Pick and open a thread |
| `Ctrl` + `o` / `i` | Go back / forward |
| `Space` `p` `f` | Find any thread or Captain |
| `{` `}` | Jump between messages |
| `i` | Reply in a Vim editor |
| `Space` `t` `n` | New thread |
| `Space` `t` `c` | New Captain |

Forget one? Press `Space` and wait. You can [remap them all](apps/desktop/CONFIG.md).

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
