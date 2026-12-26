# Mac and web apps

The Mac app and the web app are one app in two shells. Keep them that way: a change should reach both unless it depends on the platform. Paths here are in `apps/desktop/`.

| What you are changing | Where it goes |
| --- | --- |
| UI: layout, styles, themes, keys, panes | The shared files that `index.html` loads |
| App logic: load, send, create, read status, settings | `desk-operations.cjs` |
| Capy API and streaming | `provider*.cjs`, `api.cjs`, `stream.cjs` |
| Mac only: window, menus, native zoom, Keychain, file dialogs | `main.cjs`, `preload.cjs` |
| Web only: HTTP host, access token, browser and iPad fixes | `web/` |

1. Don't put shared UI in `web/`. The Mac build leaves that folder out, so the Mac app would miss the change.
2. Don't copy logic between `main.cjs` and `web/server.cjs`. Put it in `desk-operations.cjs`. If one shell needs something different, override only that operation in its `platform` option.
3. When you add an operation, add its name to both bridges: `preload.cjs` and `web/desk.js`. `npm test` fails if they differ.
4. If a difference between the apps is intentional, say why in the pull request.
5. Before you open a pull request, run `npm test`. If you changed the UI, a shell or `desk-operations.cjs`, also run `npm run build`, `npm run parity-smoke` and `npm run web-smoke`. On Linux, put `xvfb-run -a` before `npm run parity-smoke`.

# Changelog

Every pull request, or direct commit to `main`, that changes what Jetstream does adds a changelog note. Jetstream lists the notes in its Changelog pane (`Space v c`).

1. Add one new file, `changelog/YYYY-MM-DD-short-slug.md`, in the same commit as the change.
2. Write one short, plain statement of what changed for the person using Jetstream, under 120 characters. No heading, no list. Example: `Reload a thread with Space t r when live updates go missing.`
3. Leave the commit hash out. Jetstream finds the commit that added the file, including after a squash merge.

- Use one note per pull request. If the work changes before it merges, edit the same note.
- Don't edit or rename notes that are already on `main`, except to fix a mistake.
- Skip the note only when nothing changes for the person using Jetstream (tests, docs, refactors), and say so in the pull request.
- If you are asked to commit and the note is missing, write it from the diff and show it with the commit.
- To record an older commit, add a last line `Commit: <full 40-character hash>`.
