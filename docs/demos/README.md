# README demos

This records the clips in the main README. It drives the real web app with sample data, then adds the large key labels on top. It needs no account and makes no Capy API calls.

You need `ffmpeg` and Chrome or Chromium. Set `CHROMIUM_PATH` if the browser isn't in a usual place.

```sh
cd apps/desktop
npm ci && npm run build
npm run record-demos                              # every clip, into docs/images
npm run record-demos -- marks keys                # only these clips
npm run record-demos -- marks --out=/tmp/demos    # somewhere else
```

Watch each clip before you commit it. The recorder stops if a thread or panel doesn't open, but it can't tell whether a clip is easy to follow.

## Files

| File | What it holds |
| --- | --- |
| `clips.cjs` | What happens in each clip, and its labels |
| `overlay.html` | How the key labels look |
| `sample-api.cjs` | Sample threads, replies and usage |
| `record.cjs` | Runs the app, records it and makes the files |

The app and the key labels use Iosevka Roomy. To change it, set `font` at the top of `record.cjs`.

## Style

1. Open with a short title that says what the clip shows.
2. Give each main step one plain label, like "Jump to mark 2", next to its keys.
3. Show the label about half a second before the keypress. `c.keys` and `c.chord` do this for you.
4. Use `c.quiet` for small moves, like `j` or `Esc`, that would only add clutter.
5. Keep the label off the thing people should be looking at. Set `place` to move it.
6. When you jump between marks, pass `marks` and `mark` so the label lists them.

The `keys` clip raises the key timeout to 3 seconds, the most the app allows. Keep each pause in it shorter than that, including the half second before the next key.
