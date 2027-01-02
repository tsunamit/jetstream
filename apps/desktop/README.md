# Jetstream

A keyboard-first Electron client for Capy. It browses projects, threads, and conversations; it does not run a shell.

## Editor workspace

The work tree, conversation, and reply are windows. An outline marks the active window. The conversation winbar shows only the title, **Reload** and a **⋯** menu for its details and actions; the statusline shows the project and thread code. A dot marks the open conversation; moving the tree cursor does not open another thread. Enter commits navigation. Typography uses one 14px/21px monospace grid across Markdown, controls, pickers, and CodeMirror; existing zoom still applies.

- **Sidebar:** The compact work tree uses 13px text and 24px rows. Switch projects in the header and open **⋯** for filters, refresh, marks and activity. In the sample workspace, choose **⋯ → Work tree** to try the hierarchy. Use `j`/`k` or Ctrl-N/P to move, `h`/`l` to fold or expand, and Enter to open a conversation. The Mac and web apps share this layout.
- **Workspace menu:** there is no top button row. **☰** in the sidebar header lists New thread, New Captain, Commands, Usage, Settings, Connection, Shortcuts and Hide sidebar with their keys. `Space v s` opens Settings. When the sidebar is hidden, **☰** in the conversation winbar brings it back.
- **Find:** `Space p f` or **Find** in the sidebar header opens thread search with results and a provisional preview. Escape restores the originating window/cursor; Enter opens the result.
- **Commands:** `Space p p` or **☰ → Commands** opens available actions for the current window. Pause after a prefix for which-key-style next-key groups. Labels and bindings come from the configured action registry, including remaps/unmaps.
- **Read:** `{` / `}` and `[n` / `]n` move between messages. Public tool output can fold with `Space c z` at its message or by clicking its summary. Folds start expanded, preserve their contents/state, and expose a visible header anchor. Search covers loaded visible text; expand a fold to search its body. Existing `[m` / `]m` still load history pages.
- **Follow:** an open conversation follows the latest output. Scrolling up, moving the chat cursor, or selecting text holds your place. Scrolling back to the bottom, pressing `G` in chat, or sending a message follows again. A changed-message action appears below the transcript; click it or use `Space c f` to follow latest. Clear a native/Visual selection first; following never silently discards it.
- **Reply:** the reply remains a CodeMirror Vim buffer. Window movement preserves editing mode and draft. Enter is a newline; sending still requires the explicit queue action or configured send chord.
- **Subthreads:** a Captain chat has a pane at the top that lists its subthreads with their status icons. Working subthreads and ones that need input come first; the rest follow the sidebar order. Go up from the chat (`Ctrl+K` or `Ctrl+W k`) to enter it and down to leave. `j`/`k`, `gg`/`G` and half pages move, Enter or `gd` opens a thread, and `za` folds the list. It hides when the Captain has no subthreads, and leaves out archived ones.
- **Task board:** `Space k` opens every open thread as one line in a column. Threads without a label are in the first column (Inbox), with ones that need you first. The rest start as Next, Doing, Review and Done.
  - `h/j/k/l`, `gg`/`G`, `0`/`$` and `Ctrl+d`/`Ctrl+u` select. `H`/`L` (or Shift+arrows) move the thread to the next column, `J`/`K` reorder it, and `u` undoes. Reordering Inbox keeps your order from then on; new threads go on top.
  - `a`, `r` and `D` add, rename and remove a column. Removing one returns its threads to Inbox. `/` finds, Enter opens, and `q` or Escape closes.
  - Jetstream saves labels per account in `board-<scope>.json` in its data folder and never sends them to Capy. The Mac app and each web host keep their own board. If the file cannot be read, the board locks instead of replacing it.
- **Attention:** `Space q` opens a quickfix-like split with Needs me / Running / Recent / All contexts lenses and a preview. Enter/click opens context only, never approves, retries, sends, or creates. Escape restores origin; window chords leave the list. Very short screens maximize attention temporarily and restore the other windows when it closes.
- **Usage:** `Space v u` opens gauges for connected subscriptions, Capy credits and machine minutes, device RAM and disk, and top models. Limits and credits drain like a fuel tank; RAM and disk fill as they are used. `r` refreshes. RAM and disk are measured only on the computer running Jetstream; the Capy API does not report them for docks, paired devices or cloud machines, so those say unknown.
- **Pull requests (prototype):** `Space v p` lists open pull requests for the thread at the tree cursor or the open thread. For a Captain it adds its crew's. `c` switches between a thread and its Captain. Enter opens the diff.
  - `v` changes the view and keeps the file and line: **Two panes** (`g1`), **One scroll** (`g2`) and **Side by side** (`g3`).
  - `]c`/`[c` move by hunk and continue into the next file. `]f`/`[f` move by file. `za`, `zo`, `zc`, `zM` and `zR` fold. `/`, `n` and `N` find. `V` selects lines, `y` yanks and `Space y` copies. `zl`/`zh` scroll sideways. `?` lists every key, and `q` goes back.
  - Live mode shows what each thread's work machine reports. See [Diffs from work machines](#diffs-from-work-machines). Mock mode uses samples. The samples in `samples/` come from past commits in this repository. `npm run pulls-smoke -- /path/to/screenshots` checks all three views.
- **Changelog:** `Space v c` opens a pane with changes, newest first. Times are local Git commit times, not deployment times. Hover for the original timestamp and offset. `j/k` move, Enter opens the commit on GitHub, `y` yanks its hash, Escape returns you to where you were. Notes are files in `../../changelog/`; `../../AGENTS.md` says how to add one. A source checkout reads first-parent Git history each time the pane opens and uses the commit subject for missing notes. `npm run build` saves a copy for the packaged app. Use a full checkout for complete history.

Recent attention entries are observed turns/local replies from this app session, not a server completion feed. Unknown, failed, and stale states remain explicit. Secondary connection and conversation controls are under their action menus; Keymaps stays in the bottom message strip. Mouse controls remain available.

The design storyboard lives in `../../docs/editor-workspace/`. It is a synthetic prototype, separate from the actual desktop client. Run `npm test`, `npm run build`, and `xvfb-run -a npm run workspace-smoke -- /path/to/screenshots` on Linux for the integrated Mock workflow and six production-renderer captures. The smoke uses temporary profiles and labeled simulated transcripts/attention data; it makes no real API calls and verifies no send/create occurs.

## Run locally on Mac

Canonical development folder: `/Users/ryan/Developer/jetstream`. Use Node 22.12+ on this Mac:

```sh
cd ~/Developer/jetstream
npm ci
npm run demo
```

Use `/opt/homebrew/bin` on PATH if Node is not active in your shell. Tower is no longer required for implementation or deployment.

Mock mode uses sample data and makes no API calls, even with a saved credential. Click the connection text in the status line, or choose **☰ → Connection**, to open the **Mode: Live / Mock** selector. It switches without restarting the app. Live uses the current session credential, otherwise the environment credential or saved key, and opens **Connect** if none exists. Validation failure keeps the previous mode and data. Replies in Mock stay local; real sends still require explicit submit and use queued delivery.

## Web client (desktop browsers and iPad)

The same renderer runs in a browser. `web/server.cjs` is a small Node host that replaces Electron's preload/IPC bridge: `web/desk.js` exposes the same `window.desk` surface over same-origin HTTP POST, and provider streams, config changes and source updates arrive over one Server-Sent Events connection. Both hosts get their operations (load, send, create, read status, settings) from `desk-operations.cjs`; `main.cjs` and `web/server.cjs` add only what depends on their platform. `npm run parity-smoke` checks that both apps lay out the same.

```sh
npm ci && npm run build
npm run web                      # http://127.0.0.1:4310, Mock unless CAPY_API_KEY is set
JETSTREAM_WEB_TOKEN=<24+ chars> npm run web   # then, for iPad: tailscale serve 4310
```

Other devices need HTTPS. Over plain `http://<LAN address>` the browser withholds APIs the renderer needs, and composing and sending do not work. Keep the host on localhost and put an HTTPS proxy such as `tailscale serve` in front of it. Use one device at a time: the host keeps a single live stream and one connection for all clients.


### Diffs from work machines

`web/work-helper.cjs` runs on a Capy cloud machine, reads its git checkout and sends the diff to Jetstream. Jetstream never clones or checks out a branch.

```
work machine: work-helper.cjs  --diff + signed Capy token-->  Jetstream web host, port 4311  -->  saved diffs  -->  web app and Mac app
```

- **What it sends:** the checked-out branch against its merge base, then uncommitted and untracked files. It also sends other local branches that have an open pull request, read from git's stored objects. Files are marked **not pushed**, **not committed** or **untracked**. Pull request titles and numbers come from `gh` on the machine.
- **What it leaves out:** the text of files over 400 KB, and of uncommitted or untracked files whose names look like secrets, such as `.env` or `*.pem`. The name check is a safety net, not a secret scanner. Ignored files are never read.
- **Sign-in:** each request carries the machine's Capy Generic OIDC token. Jetstream checks its signature, organization, audience and expiry, and takes the thread and machine from it.
- **Machine states:** *live* means it reported in the last 45 seconds. After that, Jetstream shows the last known diff with its age. It says *asleep* if Capy reports the thread is not working, and *not reachable* if it is. Capy's API does not report machine sleep, so this is inferred.
- **Saved diffs:** plain JSON in `~/.config/jetstream/work-machines` (or `JETSTREAM_WORK_DIR`), readable only by your user. Jetstream keeps at most 200 MB and 14 days, and drops the machine heard from longest ago first.
- **Mac app:** it reads the same folder, so it shows these diffs only on the computer that runs the receiving web host. Elsewhere, use the web app.
- **Not covered:** threads on your own computers, because Capy gives them no token.

On the web host, set the address to one private address such as the computer's Tailscale IP. The receiver has its own port so work machines never need access to Jetstream itself.

```sh
JETSTREAM_WORK_HOST=<tailscale ip> JETSTREAM_WORK_ISSUER=https://api.capy.ai/oidc/orgs/<org id> npm run web   # audience: jetstream, port: 4311
```

On the work machine:

```sh
node work-helper.cjs --to=http://<tailscale ip>:4311 --checkout=/workspace/<repo> --detach
```

Don't give the helper's Setup entry a `port`: Capy publishes those as previews. `npm run work-smoke` runs the real helper and receiver against this checkout, with a stand-in token issuer and Capy API.

- **Updates without rebuilding:** `--watch` serves files straight from this folder. CSS changes swap in place; renderer changes show **Reload now**. Drafts are stashed in host memory before reload and on page hide, so typing survives. Host (`.cjs`) changes need a host restart.
- **Live safety:** on localhost Live works as on the Mac. Beyond localhost, Live and Connect are refused unless `JETSTREAM_WEB_TOKEN` is set; then every request needs the token cookie (open `/?token=...` once per device). A key entered in Connect stays in host memory for the session; it is never returned to the browser or written to disk.
- **Keyboard:** Space leader, Ctrl-P/Ctrl-N, CodeMirror Vim and pickers are the desktop bindings. The web host adds `Ctrl-[` as Escape outside the editor (iPad keyboards often lack Escape; the editor already maps it) and keeps Ctrl-P/Ctrl-S from reaching print/save. Apple devices, including iPad, use Mac modifier semantics and the Mac send default. Return always inserts a newline; **Cmd-Return** or **Ctrl-Return** queues the reply. **Ctrl-S** (also **Cmd-S** on Apple devices) sends without Return unless your keymaps already use it. The Send button shows the active shortcuts. Ctrl/Cmd chords that arrive marked as IME input (keyCode 229) are read from the physical key; unmodified IME keys are left alone. Open the page with `#keys` to see what a keyboard actually delivers. The host config stays portable: Apple clients add the Mac default locally and strip it when saving, so custom Meta chords can't be saved from the web yet.
- **Browser limits:** Chrome on Windows/Linux reserves Ctrl-N, Ctrl-T and Ctrl-W; pages cannot intercept them. Use the picker-scoped Ctrl-N/P or j/k there, or install the page as an app. Safari and iPadOS reserve some Cmd shortcuts (Cmd-Tab, Cmd-Space, Cmd-H, Cmd-W). On iPad, remap Caps Lock to Escape under Settings → General → Keyboard → Hardware Keyboard → Modifier Keys, or use `jk`/`Ctrl-[`. Add to Home Screen for a full-screen standalone window.
- **Not in the browser:** Open config (use **Settings → Edit settings file** instead), Electron zoom (use browser zoom), saving the API key and Dev renderer checkpoints.

`npm run web-smoke -- /path/to/screenshots` starts an isolated Mock host and drives Chromium (`CHROMIUM_PATH` if not at a standard path): j/k vs Enter, Ctrl-P/N in tree and picker, Space p f, Ctrl-[, Insert typing, drafts across thread switches and reloads, a Mock send, iPad platform detection, request guards, and keydown-to-paint timings.

## Fonts

**Settings → Appearance → Font** offers JetBrains Mono, Iosevka Term, Iosevka Roomy (default) and System. The choice is saved in the settings file. Both apps load the bundled files from `fonts/`; each font's SIL OFL 1.1 license is next to it.

To add a font, put regular and bold `.woff2` files and the license in `fonts/`, add its `@font-face` rules and a `[data-font="<id>"]` rule to `fonts.css`, then add it to `fonts` in `preferences.js` and to `font` in `config.schema.json`.

Iosevka Roomy is a custom Iosevka Term: 548 units wide instead of 500, with the same letter shapes. To rebuild it, copy `fonts/iosevka-roomy.toml` to `private-build-plans.toml` in the Iosevka source and run `npm run build -- ttf-unhinted::IosevkaRoomy`. It uses the license in `fonts/iosevka-term-OFL.txt`.

Both Iosevka fonts are version 34.9.2, cut down to Latin, Greek, punctuation, arrows, math, box drawing and common symbols. Other characters use the system font.

`npm run fonts-smoke -- [capture-directory]` checks the setting in both apps. On Linux, put `xvfb-run -a` first.

## Sound effects

**Settings → Sound effects** has one volume slider for every sound, and lists each action that can have one. Choices are saved in the settings file. Everything is set up at the top of `sounds.js`:

- **Add a sound:** put `sounds/<id>.wav` in place and add `<id>:'Name'` to `library` and to `config.schema.json`. It appears in every menu.
- **Add an action:** add an entry to `actions` and to `config.schema.json`, then call `Sounds.play('<action>')` where the action happens. It starts at None unless the entry has a `sound`.

- **Add a menu:** add its selector to `menus`. It must be a `<dialog>` or `<details>`.

A sound plays only when something changes: marking a thread that is already marked, or switching to the thread already open, is silent. Repeats restart the sound instead of stacking it. `node sounds/generate.cjs` makes Tap, Flick, Bump, Lift, Settle and Chime from sine waves. Kunai keeps its first id, `straight`, so saved choices still work.

**Menus:** `sounds.js` watches the elements in `menus`, so a menu needs no sound code of its own. The close sound waits a moment for your choice to play its own sound, so opening a mark plays only Flick. The picker yields once before it draws a thread, so the close sound still comes before the drawing. Going from one menu to another, including between pickers, plays only the open sound. If pressing a button closes a menu, the close sound waits for the release, in case that button opens another menu. Dialogs such as Settings and Usage are silent.

**Notification** plays with the banner described in [Notifications](#notifications), once however many arrive together. It uses its own player (`overlap` in `actions`), so it never cuts off another sound. It plays while the window is hidden too. It is silent when the banner is catching you up: at launch, after a failed refresh or going offline, and after a gap of more than 3.5 minutes, such as sleep. Turning off a banner turns off its sound. A browser also keeps it silent until you click or press a key in the page.

**Volume:** 100% plays each file as it is, and 0% is silent. Releasing the slider, or pressing an arrow key on it, plays a sound at the new level. Sounds played through `Sounds.play` follow it with no extra work. Safari on iPhone ignores `audio.volume`, so when a browser ignores it, `sounds.js` sets the level with a Web Audio gain node instead.

Loudness between sounds is balanced in the files. Match new sounds to Tap: its loudest 50 ms measures -24.5 dB, K-weighted. Lift and Settle are 6 and 8 dB softer on purpose, because menus open often. Chime is 3 dB softer, because it lasts longer and plays unprompted. Chutter is 2.5 dB softer.

`xvfb-run -a npm run sounds-smoke -- /path/to/screenshots` checks marking, switching, menus, notifications, system notifications, a hidden window, Preview, None, volume and a restart in both apps. It runs muted, with a hidden Electron window and a stand-in for system notifications.

## Notifications

A banner slides in across the top when a chat finishes, fails or needs you. It shows the thread, its project and the start of the last reply. The newest banner is on top. Each one slides out after 8 seconds, or 12 when a chat failed or needs you, and the rest close up. Pointing at the stack holds it open. At most four show at once; a larger batch ends with a count.

| Keys | Action |
| --- | --- |
| `Space r n` | Open the notification list |
| `Space r o` | Open the newest unseen one; repeat to work through the rest |
| `Space r x` | Clear the banners |

The list is a normal picker: newest first, with the chat in the preview. Unseen rows are bold and say `new`, so typing `new`, `failed` or `needs` filters to them. Opening a thread marks its notifications as seen. The last 200 are kept per account in this browser or desktop profile, without message text.

**Settings → Notifications** has two switches, both on by default and saved in the settings file: **Banners**, and **Crew thread banners** for threads that belong to a captain. The list records every one either way.

**System notifications** is a third switch, off by default and saved on this device only. Turning it on asks for permission. macOS doesn’t tell Jetstream your answer: Electron reports a notification as shown even when macOS hides it. So the Mac app only says the switch is on, and offers **Send test**. If no test appears, allow Jetstream in System Settings → Notifications. When Jetstream isn’t focused, each event then also shows a notification from macOS or the browser, with the thread title and Finished, Needs you or Failed. It never includes message text. Click it to open the thread. It is always silent, because Jetstream plays its own sound. Turning off banners turns these off too. The Mac app must be code-signed; an ad-hoc signature is meant to be enough. iPad and iPhone show notifications only from an installed page that uses push, which Jetstream doesn’t have.

- **Timing.** Other threads are read by the 60-second workspace refresh, so a banner can be up to a minute late. Refresh continues while the window is hidden, without drawing: the sound and system notification come right away, and the banner waits for you to return. Hidden refreshes back off to 10 minutes after errors and stop while offline. Several hidden browser tabs share one refresh. Nothing runs once the app or page is closed; after a restart, chats that finished in the meantime appear as banners.
- **What counts.** Finished means a working or waiting chat became idle, or an idle chat gained an unread reply between two refreshes. It is a finished turn, not a claim that the task is complete. A chat that is waiting, queued or archived does not count. The chat you are looking at is recorded as seen, with no banner.

`npm run notifications-smoke -- /path/to/screenshots` drives this in the web host against a fake live API. The rules are in `notification-state.js`.

## Icon

The master SVGs are in [`docs/icon`](../../docs/icon). The 16, 24, 32 and 64 px versions are separate drawings, because the lines blur when the large one is scaled down. The Mac app uses `assets/icon.icns` when packaged and `assets/icon.png` in the Dock when run from source. The web app uses the icon files in `web/`. The mark in the empty chat pane takes its color from the theme. `start-mark.js` holds the moving version, and `index.html` has the still one for reduced motion.

## macOS standalone preview

On an Apple Silicon Mac with Node 22.12+, run `npm ci && npm run pack`. This creates and ad-hoc signs `dist/Jetstream-darwin-arm64/Jetstream.app`. First launch starts in Mock; later launches restore the selected mode from `connection.json` under Electron userData. Live startup validates its credential before showing connected data. This is a local preview, not notarized or published. `--demo` always overrides to Mock; otherwise `--live` or `CAPY_API_KEY` overrides to Live. At startup, environment takes precedence over a saved key but is never saved automatically. A manually entered key becomes the active session credential. Do not package over a running session’s bundle: package in fresh staging and exchange whole bundles, retaining the old one until that session exits.

**Local alpha updates.** Install this build once at `~/Applications/Jetstream.app`. In the sidebar, choose **☰ → Update from main**. Jetstream needs GitHub HTTPS access, Xcode Command Line Tools and Node/npm (Homebrew, `/usr/local/bin` or `~/.nvm`). It runs code from `tsunamit/jetstream` main and its locked dependencies as your user. Nothing checks for updates in the background.

Follow the build in the update window. Press `q` or `Esc` to hide it and `⌘⇧U` to reopen it. Once Jetstream verifies the build, click **Restart** or press `r` to apply it. You can choose **Later** and keep working. Quitting instead discards the staged build.

Drafts don't block the build. Open a draft row to review it, then return with `⌘⇧U`. Other accounts and modes show only a count. Switch back to review those drafts. **Force restart** (`f`) asks for confirmation before losing session drafts and local outbox records across all accounts. Cancel is the default. Active sends still need to finish, and Live requires a saved key. If macOS rejects the launch, Jetstream tries to restore the previous app. After a successful launch it removes the old copy once it’s no longer in use.

### Rename compatibility

The canonical source folder is `/Users/ryan/Developer/jetstream`; the former `/Users/ryan/Developer/capy-terminal` path remains a compatibility symlink for existing launch paths and active Dev sessions. Source-folder naming is separate from profile identity: stable uses `~/Library/Application Support/Capy Terminal` for both userData and sessionData on macOS, explicitly set before startup. Jetstream Dev retains `~/Library/Application Support/Capy Terminal Dev/profiles/<name>` and never reads stable's profile. Explicit temporary test profiles remain isolated. No config, history, model selection, drafts, encrypted credential files, or Keychain entries are copied or rewritten by the rename.

`product-identity.cjs` keeps the legacy runtime name until Electron initializes encryption, then changes the visible app/menu/About/window name at ready. This ordering is security-sensitive: in pinned Electron 45.4.1, [`PostEarlyInitialization`](https://github.com/electron/electron/blob/v45.4.1/shell/browser/electron_browser_main_parts.cc) loads and joins application code before `PostCreateMainMessageLoop` captures `Browser::Get()->GetName()` as the Keychain account and the service suffix ` Safe Storage`. Thus stable still uses account `Capy Terminal` and service `Capy Terminal Safe Storage`; Dev still uses `Capy Terminal Dev` and `Capy Terminal Dev Safe Storage`. Re-audit that lifecycle before upgrading Electron. Jetstream no longer reads these Keychain items; see [Secure connection](#secure-connection-and-mode-isolation). The application bundle identifier remains `local.ryan.capy-terminal`, including its existing helper identifiers, and signing stays ad-hoc (`codesign --sign -`). Changing an ad-hoc executable can still trigger macOS access-policy prompts; the rename does not bypass those policies or test against a real Keychain.

Lazy encryption initialization keeps those same names: pinned [Chromium 156.0.8078.100 `KeychainPassword`](https://github.com/chromium/chromium/blob/156.0.8078.100/components/os_crypt/common/keychain_password_mac.mm) stores service/account in static strings; `GetPassword()` later reads those strings, not the current application name. Electron's [`Browser::SetName`](https://github.com/electron/electron/blob/v45.4.1/shell/browser/browser.cc) updates only the overridden name and user agent, not those storage strings. No eager Keychain read is needed for the rename.

Packaging creates a new `Jetstream.app` with a `Jetstream` executable, rather than renaming a signed bundle in place. The integration owner alone stages and verifies signatures/resources, installs the branded target, and atomically replaces the former launch location with a compatibility symlink while retaining its previous bundle. Retain every archive backing a running process; do not start a second stable process during that swap. The old launch location can resolve to Jetstream without discarding an active session. Reload the installed release by quitting and reopening when convenient.

Run `npm test && npm run dev-test && npm run branding-smoke && npm run dev-smoke` for mocked profile/crypto migration checks and hidden, temporary-profile UI regressions. These checks never unlock real credentials. See [DEV.md](DEV.md) for the explicit **Jetstream Dev.command** launcher; nothing auto-starts.

## Secure connection and mode isolation

Connect validates a manually entered key before changing the session or saved credential. **Remember on this Mac** is checked by default. The main process saves the key as plain text in `credential.bin` under userData, with mode 0600, and replaces the file atomically. Programs running as your user can read it, and so can anyone with an unencrypted backup. We don't use the Keychain: macOS ties an ad-hoc app's approval to one exact build, so every update asked for the login password again. A key saved by an older build can't be read; enter it once more. There is no config/localStorage/environment write, shell command or renderer-returned key. Where saving is off (browser, hidden tests), the badge/dialog identify a session-only connection. Unchecking Remember also leaves an older saved key unchanged. Decryption, corruption or rejected-key failures offer reconnect/forget recovery without echoing credentials. **Forget saved key and disconnect** removes local ciphertext and the active key and enters Mock; it does not revoke the API key at Capy.

Mode/account changes reload only the renderer after main commits the connection, discarding old polling, catalogs, attachment caches, visits, view history and creation forms. Main aborts old reads and rejects stale attachment results. Mock and each API-key identity have separate workspace settings and draft text; rotating a key gets a separate scope. Up to 100 thread drafts per scope survive mode switches in main-process memory, not app quit. Editor undo/selection and navigation history reset on a mode change; keymaps stay independent. Switch/reconnect/forget is blocked during sends, creation and attachment operations, and never automatically retries a POST. The native mode select is keyboard accessible without a competing Vim shortcut.

## Automatic conversation history

Threads stay chronological and land at the newest loaded message. The API returns the oldest page first. Jetstream asks for 200 events per page, the API maximum, and follows forward cursors automatically in batches of up to five requests, including sparse or tool-only pages. History loads quietly. If a cursor repeats or cycles, Jetstream retries once after a second, then offers **Retry** in the activity bar. After 200 pages, use **Reload** to continue.

The active account/mode renderer caches up to 30 transcripts in memory. Reopening shows cached history immediately and checks the tail. Visible live threads check for updates every 15 seconds (60 seconds while the live stream is healthy), independently of sidebar refreshes. Errors retain the previous complete batch and retry up to three times with exponential backoff or the server’s numeric Retry-After, then offer explicit retry. Thread/mode changes and hidden windows cancel/discard stale loads. Existing message nodes, semantic selections and scroll positions stay stable; appends follow only while already at the bottom without a Visual selection. Earlier/Newer buttons remain exception/retry tools, not the normal path.

`npm run long-thread-smoke` checks order, live updates, reconnects, edits and reload in a 650-message thread. `npm run thread-load-bench` times first open, reopen and restart against a simulated API; `--events`, `--latency`, `--mbps`, `--runs` and `--no-stream` change the setup.

`node connection-smoke.cjs` and `node autoload-smoke.cjs` exercise isolated fake-API lifecycle/history behavior. Credential units test saving and restart, permissions, corruption, rejection, unavailability and forget. Hidden app tests turn saving off. Authenticated API behavior and native OS focus are not verified.

## Work tree and new threads

Live sessions use a dedicated work-tree sidebar. **Filters** expands its controls; the **Tree / Activity** selector and **Refresh / retry** stay visible. Sort by activity timestamp, name or status. Filter the current project, all accessible projects, one project, status or text. Archive visibility, counts, section visibility/order and expanded Captain IDs persist. Captains join crew through the API's `captain.jamId`, never title matching. `j/k` moves rows, `h/l` collapses/expands, and Enter or clicking toggles a Captain and opens its conversation. Crew Enter opens the actual thread. The old paged demo navigator stays available; **Work tree** enables the component on sample data.

**Tree actions** work on the focused row, or on every selected row. Press **m** (or right-click) for a searchable menu that shows each shortcut. All keys can be changed in Keymaps.

| Key | Action |
|---|---|
| `m` | Open the action menu |
| `p` | Pin / unpin |
| `J` / `K`, or drag the row | Move down / up |
| `d` / `u` | Archive or unarchive / undo |
| `r` | Rename |
| `v` | Select the row and move on; `Esc` clears |
| `c` / `C` | Assign to a captain / move out of its captain |
| `gx` | Open the thread in Capy |
| `s` | Stop the agent |
| `y` | Yank the Capy link; `Space y` copies it to the system clipboard |
| `S` | Change sort |
| `H` | Show / hide archived |
| `E` / `W` | Expand / collapse all |

Pins, archive, rename, stop and captain changes are written to Capy. Threads stay where they are by default (**My order**): new threads go to the top, newest first, and activity never moves a row. Move rows with `J` / `K` or by dragging within one list; dragging a selected row moves the whole selection. `S` switches to Recent activity, Name or Status, and moving a row there switches back to My order. Settings saved before this default change from Recent activity to My order once. My order and the order of pins are saved with the work-tree settings on this host because the Capy API has no reorder endpoint. Archiving asks first when an agent is working or the row is a Captain, because archiving stops agents and takes the crew along. Undo restores the thread but does not restart its agent. Stop asks first and has no undo. `npm run tree-actions-smoke -- <capture-directory>` drives all of this in Chromium against a fake API.

The main process reads every thread page for every accessible project and every Captain page, then swaps in a complete snapshot. It never silently substitutes a truncated page: repeated cursors, more than 200 pages per collection or a 30-second refresh budget produce an explicit stale/error state (an already-running request can take up to another 15 seconds). While visible, the sidebar refreshes at most once every 60 seconds, without overlapping reads. Hidden windows stop scheduled polls. Manual refresh and reconnect retry remain available. Failed reads retain last-known statuses marked **STALE**, not idle. A two-minute **just finished turn** label appears only after observing working → idle/waiting/failed during this session, not for historical idle threads or across a disconnected/hidden interval. It is not a task-completion claim.

Threads and Captains are written in a draft buffer that covers the conversation and reply windows. The draft shows in the work tree where it will land.

| Keys | Action |
| --- | --- |
| `a` / `A` in the tree | New thread at the cursor / new Captain in that project |
| `Space t n` / `Space t c` | The same from chat, reply Normal or the tree. Outside the tree, a thread joins the open conversation's Captain and project |
| `Space o p/c/m/s` | Change project, Captain, model or cloud size. `k` from line 1 walks the same rows |
| `Ctrl+Enter` | Create and open |
| `:wq` or `ZZ` | Create and go back |
| `:w` | Keep the draft; creates nothing |
| `:q` / `:q!` or `ZQ` | Close and keep / discard the draft |

A Captain draft reads like a commit message: line 1 is its name (up to 100 characters), the rest is its optional first message. Drafts live in host memory and survive a renderer reload, not a restart; option choices reset to defaults. Creation uses the documented `requestId` dedupe contract: unchanged retries reuse the ID, simultaneous submits are blocked in the renderer and host, and errors keep the prompt and options. Thread model and size choices persist per project. Mock creates sample conversations in host memory and starts no agent.

The public API accepts explicit device targets, but documents no paired-device/linked-folder discovery or availability endpoint. **Paired device** and **This Mac/current checkout** are disabled rather than guessing IDs, paths or connection state. The model catalog does not advertise daybreak, so that mode is unavailable here. No cost estimate is invented. This client does not promote threads to Captains, attach existing threads to a crew, provision local folders or move machines. Live threads/running/needs-you/session-visited Captains now share the actual API source with pickers; historical turn results and persistent live pins remain unavailable. In live mode the results quick opener opens real threads and labels the historical-result limitation.

Work-tree configuration is a separate validated `workspace-<scope>.json` file under Electron userData. Demo has its own scope; live scopes use a SHA-256-derived API-key identity, so a different key gets separate settings even for the same principal. No key or prompt is written. Invalid configuration falls back without rewriting the original; explicit settings changes save atomically. Existing keymaps keep their version, custom leader, overrides and unmaps. A conflict with the new default `tn` activates the existing non-destructive Keymaps repair flow.

`node worktree-smoke.cjs /path/to/screenshots` runs the real API/IPC/renderer lifecycle against an isolated, main-process fake fetch backend, never a real account. It covers hierarchy, paging, filters, activity/stale state, model modes, all cloud sizes, rejected/duplicate/retried creates, history, settings reload, unavailable models and modal input safety. It uses the same hidden/no-activation harness as other suites. Authenticated API and native macOS semantics are not claimed.

## Keyboard

- The reply editor is its own window directly below chat; the navigator is on the left. `Space w h/j/k/l` moves left/down/up/right with the default Space leader. `Ctrl+W`, then `h/j/k/l` remains an alias. Direct `Ctrl+h/j/k/l` moves between these windows, including from composer Insert; it deliberately takes precedence over those editing chords there. Boundaries do nothing. Window navigation preserves the editor's mode, draft and selection instead of sending an implicit Escape. `Space w w` and `gt/gT` cycle navigator → subthreads (when shown) → chat → reply, including from idle composer Normal. Unmatched non-leader editor prefixes return to Vim, so `gg` still works.
- `j` / `k`: focus a thread in the navigator. In chat, they move through actual wrapped screen rows and retain the desired horizontal column. A count such as `3j` moves three rows. `Enter` opens the focused thread or current chat image/diagram source.
- `i` focuses the composer in insert mode. Typing `jk` in Insert returns to Normal without leaving `jk` in the draft; an unmatched `j`, a timed-out pair, paste, unrelated fields and prompts keep their text. The escape timing uses the configured sequence timeout (900 ms by default). `Esc` enters composer normal without moving the draft cursor; further `Esc` cancels a pending command/selection or does nothing, retaining composer focus. Use `Ctrl+W`, then `l`, to focus chat. Navigation keys type normally in composer insert.
- `Ctrl+Enter` or `⌘+Enter` queues a reply. `?` opens the shortcuts.
- `Ctrl+O` / `Ctrl+I` go back / forward through committed views in chat, the navigator, and the composer's Insert and idle Normal modes. In composer Visual mode or during a pending Vim command they stay with Vim. They replace Vim's Insert one-shot `Ctrl+O` and its jump-list keys there. `Alt+Left` / `Alt+Right` do the same, except that Alt+arrows keep native word movement in composer Insert. Tab (including Ctrl+Tab) remains focus navigation; terminals that report Ctrl+I as Tab should use the alternative.

View history keeps the last 100 locations for this renderer session, each one once: opening a view again moves it to the newest spot. An exact message or file counts as its own location, and a file leaves the list with the view it was opened from. At either end, going further plays a sound and shows a short toast. History includes exact result targets, loaded message pages and scroll. Going back or forward always puts focus in the chat pane, wherever you pressed it, so repeated presses do not move between panes. Drafts stay independent per thread. Picker previews and cancellation do not add history; a new destination after going back replaces the forward branch. History and drafts are not saved on quit. Restoring a view uses cached messages and checks for updates in the background; scroll is best-effort if content changed.

## Verify

Context and focus commit before remote reads. Opening a known thread immediately changes its title, selection, reply buffer and history; transcript/sidebar hydration follows independently. Cold destinations show a loading shell, cached destinations disclose that their history is cached until checked. Refresh cancels/replaces a hung transcript request without changing focus. Stale pages, errors and rendered media cannot commit into a newer destination. Replies can be drafted while history loads; only explicit submit queues them. Mode/account transitions keep their separate guarded security boundary.

Chat focus preserves reading scroll and chooses a visible body cursor when the saved cursor is offscreen. Enter opens the current image/diagram; Esc returns from a rich-content control to its semantic chat anchor. Window chords also work from non-editable chat controls. The footer follows the effective input scope, including native dialogs and Vim prompts, rather than advertising underlying chat commands. Native fields retain ordinary text and Tab behavior.

In picker Query or Browse, Ctrl+PageDown / Ctrl+PageUp changes collection (remappable in Keymaps). Each collection retains its query, stable selected item and scroll within that picker session; unavailable Live collections are skipped. Enter alone commits. Navigator restrictions have a persistent summary and Clear filters action. Creation opens in the draft editor before model options arrive; Connect opens at API key. Minimum-width chrome reserves at least 200 CSS pixels of transcript with a one-line draft; Chat actions holds secondary controls and the picker keeps query, selection, bounded preview and action footer visible.

`node latency-smoke.cjs` holds IPC promises unresolved to assert destination/focus/history/draft changes before completion, stale render/error ownership, cache, retry and cancellation. `node ux-smoke.cjs` covers the keyboard audit, minimum layout and selected-result contrast. Both use the same isolated hidden/no-activation harness as existing suites. These checks cover renderer focus and fixture APIs, not native OS shortcut delivery or authenticated network latency.

`npm test` runs unit tests. All Electron regression scripts use `test-support.cjs`, which adds explicit `--test-hidden` and an isolated temporary profile. Hidden mode uses `show:false`, a prohibited macOS activation policy and no native focus; tests use renderer-only CDP focus emulation. `node hidden-proof.cjs` verifies the window remains invisible/unfocused and `capturePage` returns varied rendered pixels with real transcript text. This is not native Mac focus, Dock, OS shortcut, IME or assistive-technology coverage. Never launch visible test windows while someone uses this Mac.

## Central search

Space p f (`<leader>pf`, configurable as Search captains and threads) or the main Jump button opens focused Search immediately, before workspace loading finishes. Empty Search shows captain conversations and standalone threads: explicit `needsYou`/active asks first, server unread next, then session visits and API activity. Waiting, queued and `owed` alone do not mean a direct request. Reasons are Needs input, Unread or Recent, not invented urgency or message counts.

Typing fuzzy-matches titles, Captain names, available codes and project metadata locally. Results with the typed words in the title come first, then words found in other metadata, then scattered-letter matches; the empty-query order breaks ties. Matching crew threads appear with their actual Captain-ID breadcrumb; they stay out of the empty-query top level. Captain rows are deduplicated by ID. Enter opens the actual context/project; browsing previews does not navigate, mark read or change history/drafts. Esc restores the prior focus; Query-from-Browse Esc first restores the prior query/selection. Refresh keeps the selected identity when it still matches.

The preview shows the active ask, a loaded message or a local accepted send when available. Otherwise it shows the thread details. It does not fetch transcripts on keystrokes or claim global message search. Live Search refreshes the API workspace on opening, displays loading/stale state and reuses authoritative unread state. No credentials, query, snippets or visit history are persisted by Search. Existing collection aliases, global opener, Query/Browse controls, per-collection state and custom unmaps remain available.

Run `node central-search-smoke.cjs /path/to/screenshots` for the isolated fake-API hidden interaction suite; `npm test` includes hierarchy/ranking and custom-map coverage.

## Picker views and marks

Every collection shares fuzzy search, keyboard selection and a preview. Enter opens a result; Esc cancels without changing your thread or draft. An icon tells Captains (wheel) from threads (speech bubble).

Recent, Captains and Marks open in Normal (Browse) mode: `j` / `k` moves and `/` filters. Other views open in the filter.

Type in the bottom prompt to filter. Use arrows or `Ctrl+n` / `Ctrl+p` to move, or `Ctrl+g` for Normal (Browse) mode and `j` / `k`. Use `i` or `/` to edit the filter again; Esc restores the previous filter. `Ctrl+/` (also `?` in Normal) shows the picker list and active keys. Use `j` / `k` and Enter there to switch, or Esc to return. Leader shortcuts shown there work outside the picker.

| Keys | View |
| --- | --- |
| `Space r t` | Everything, ordered by your last message |
| `Space r c` | Captains only, ordered by your last message |
| `Space r v` | View stack: the Ctrl+O / Ctrl+I history and where you are in it |
| `Space h` | Marks list |
| `Space a` | Mark the open thread |
| `Space 1`–`4` | Jump to a mark |
| `Space r n` | Notifications: chats that finished, failed or needed you |
| `Space r r` / `Space n` | Running / Needs me |
| `Space r d` | Recent results (demo only) |

**Recent.** The Capy API reports a thread's last activity, not when you last wrote. Jetstream records the time when you send or create here, and when an opened thread's loaded history contains a message from a person. Agent messages do not count. The API does not say which person is you, so a teammate's message in a shared thread counts too. Threads with no known message follow, by last activity; rows say `you` or `active` to show which time they use. Archived threads are left out.

In Recent and Captains, the preview is the chat itself, scrolled to the end of the latest reply. When the chat is longer than the preview, the first lines of your last message stay pinned at the top. When you stop on a row, Jetstream reads that thread's newest messages. It does not open the thread or mark it read. Rows you scroll past are not fetched. Links and buttons in the preview are off; press Enter to open the thread.

In any picker, `Ctrl+l` focuses the preview. There, `j` / `k`, `Ctrl+d` / `Ctrl+u`, `gg` and `G` scroll, and earlier messages load as you near the top. `Ctrl+h` or Esc goes back to the list. `/` filters and Enter opens.

**View stack.** Newest is on top, with the current view selected. `+1` is one Ctrl+I away and `−1` one Ctrl+O away. Enter moves there and keeps the whole stack.

**Marks.** Inspired by [Harpoon](https://github.com/ThePrimeagen/harpoon) by ThePrimeagen. In Normal, `dd` cuts, `p` / `P` pastes below / above, `J` / `K` moves, `u` undoes. `/` or `i` filters; reordering waits until the filter is clear. The preview has buttons for the same moves. All keys are remappable. Marks are separate from Capy pins in the tree.

Marks and sent times live in this browser or desktop profile, per connected account. They do not sync between devices.

`npm run picker-views-smoke -- /path/to/screenshots` drives these views against a fake live API.

In demo mode, Command+K on Mac or Ctrl+Shift+K on Linux opens Recent results; Ctrl+K is reserved for window-up navigation. Recent results represent individual turns, not completed tasks, and jump to the exact update. No transcript full-text search is implemented.

Run `node picker-smoke.cjs /path/to/screenshots` in a graphical session to verify the pickers.
Run `node history-smoke.cjs /path/to/screenshots` to verify the view-history return path, branching, boundaries, restoration, and input safety.

## Keymaps and leader

Open **Keymaps** below the status line (default: `<leader>,`). To use Space, enter `<Space>` in the **Leader** field and click **Save keymaps**. Press the keys consecutively: **Space r d**, **Space r t**, **Space r c**. Command+K (Mac) / Ctrl+Shift+K (Linux) is a separate global quick opener, not the leader; it also works from composer insert. Change the leader, sequence timeout, or any action's alternatives, then **Save keymaps**. Changes apply immediately and survive restarts. Empty mapping fields unmap an action; **Reset defaults** repairs everything even if all keys are unmapped. **☰** menu items, **Edit reply**, **Chat cursor**, **Select text**, **Copy selection**, and standard Tab/Enter activation remain usable without mappings. Help and shortcut hints are generated from active mappings.

This is declarative configuration, not executable Vim/Lua/JavaScript. All settings and keymaps share the editable `~/.config/jetstream/config.json`. Press `Space v f` to edit it here with Vim keys; Dev uses a separate `~/.config/jetstream-dev/profiles/<name>/config.json`. Keymaps shows its exact path and Open config / Reload config controls. Valid saved edits apply live. Invalid files remain untouched and keep the last valid settings active (defaults on a cold start). See [CONFIG.md](CONFIG.md), [config.example.json](config.example.json) and [config.schema.json](config.schema.json) for migration, validation and file-versus-UI conflict rules. Legacy credential/profile roots have not moved.

The `keymaps` section has the shape `{ "version": 3, "leader": "<Space>", "timeout": 900, "mappings": { "reply": ["e"], "up": [] } }`. Omitted actions inherit defaults; an empty array unmaps. Existing legacy version 1/2 keymaps use the existing version 3 migration rules when creating an absent config file: exact former defaults inherit the current alternatives, while custom leaders, alternatives and unmaps stay intact. Conflicts stop migration and identify the old file to fix; legacy files are never rewritten. Actions have fixed scopes defined in the registry, not a persisted global normal mode. The settings form writes only the actions you change; reset restores keymap inheritance only. Malformed config JSON must be fixed in the file before a bounded UI save can preserve its other settings.

Supported notation:

- Literal character sequences, including case: `gt`, `gT`, `gg`, `dd`, `?`, and `<leader>rd`. The leader is one unmodified printable key, default Space. There is no localleader because there are no buffer-local mapping consumers yet.
- `<C-j>`, `<A-Left>`, `<C-w>h`, `<C-S-j>`; C is Ctrl, A is Alt, S is Shift, M is Meta on macOS, D is the platform primary modifier (Ctrl on Linux, Meta on macOS). Modified Shift remains distinct from the unshifted chord.
- Named keys: `<Space>`, `<Esc>`, `<Enter>`, `<Left>`, `<Right>`, `<Up>`, `<Down>`, `<Backspace>`, `<Delete>`, `<Home>`, `<End>`, `<PageUp>`, `<PageDown>`, F1–F12 where not reserved. Use `|` between alternatives in the UI. Sequences are at most eight keys; angle brackets and a literal pipe mapping are not supported by the UI.

Duplicate bindings and exact-prefix ambiguities are rejected in overlapping scopes, including leader-expanded conflicts. The last valid config remains active when validation or saving fails. Native editing/window shortcuts, Tab, known OS/application chords (including F5/F11/F12), and Linux Meta/Super mappings are rejected with feedback rather than claimed to work. Other system-wide shortcuts can still be intercepted by the user's desktop environment; these are not OS-global registrations.

Navigation mappings apply in navigator/chat and idle composer Normal. Recognized app mappings take precedence there, including configured leader actions, window cycling, pickers and help. Default `i/o/a` remain Vim Insert-entry commands inside the editor; an explicit custom reply mapping is an app binding. Apart from `Space y`, Visual, counts, pending operators/registers/literal keys keep unmodified input engine-owned. Modified window shortcuts and explicit global/send chords remain available without changing editor mode. Back/forward mapped to a single Ctrl+character chord (default Ctrl+O/I) also work in Insert. Chat-only `gd` is never an app reference command in the editor. Window commands never capture unrelated input fields, editor search/Ex prompts, dialogs, IME or AltGraph. Picker mappings apply only inside the picker. Dialog Escape and standard button activation remain safety affordances. Held editor keys stay with Vim unless an explicit app binding consumes them; app sends, toggles, leader/multikey commands and pin changes never auto-repeat. An unfinished sequence expires after 250–3000 ms (default 900), or cancels on Escape, mode/context/focus change, pointer interaction, composition, blur, or visibility change. Consumed app leader prefixes are discarded on mismatch/timeout, except in composer Visual, where they return to Vim; ambiguous printable non-leader prefixes return to Vim so unbound commands are not lost.

## Pane-local keyboard prototype

The status bar distinguishes **CHAT NORMAL**, **CHAT VISUAL**, **COMPOSER NORMAL**, **COMPOSER INSERT**, and **NAVIGATOR**. There is no separate app-wide normal mode.

The highlighted bottom status line shows mode, focus, project/context, logical line/column or navigator row, pending keys and demo/connection state. For an open live thread it also shows the model, usage left with a small meter for each limit, and the device. Click the model or press `Space t m` to change the model for your next message to an open thread or Captain. This is the same picker as in a new thread: type words like `opus high fast` and press Enter. It also shows every limit and its reset time. Insert is blue, visual is lavender, normal is mint. Long contexts truncate and segments wrap at minimum width. Chat Ctrl P/N, arrows and configured vertical actions move one wrapped screen row, including when held. Composer motions remain engine-owned; navigator/picker move one focused row. The position label still reports semantic logical line/column, not a synthetic newline for each wrap.

Chat navigation projects only semantic Markdown body text. Headers, timestamps, role labels, code toolbars and media controls never become keyboard cursor targets. Synthetic separators connect paragraphs, list items, cells and messages; character motions skip separator-only gaps. Diagrams/images are atomic objects, not SVG labels. Explicitly opening diagram source adds that source text to navigation. Keyboard visual mode paints one CSS Highlight range per body text node, so metadata between messages is never highlighted or yanked; native mouse selection is unchanged. Live media insertion preserves the current body-node anchor, and session/history snapshots restore a matching body text/object anchor within the same message when possible, falling back to a clamped offset if content changed.

- **Chat:** `h/l` move by Unicode grapheme; `j/k` move through wrapped screen rows using neighboring DOM Range geometry and the desired horizontal column. Geometry is fresh on every move; layout/text changes reset that column. No wrap characters are inserted into the projection or copied text. `w/b` move through whitespace-delimited words, `0/$` to logical line boundaries, `gg/G` to the beginning/end, and `{`/`}` to message boundaries. A mint cursor marks the current character. `v` selects characters; `V` selects logical lines; motions extend the selection. `y` yanks plain text to the default register, then leaves visual mode. `p` pastes that register into the reply after its cursor. Escape cancels visual selection. `/` opens a scoped text-search dialog; `n/N` repeat forward/backward with wraparound.
- **Rich chat:** code and table cell text participate in cursor movement. Images and rendered diagrams are opaque, outlined objects, not fake editable text. Enter on an image opens its preview; Enter on a diagram opens and focuses its source disclosure. Copy skips object markers and toolbar labels. Native mouse selection, links, media buttons, and Copy code still work. **Copy selection** also supports mouse-selected transcript text.
- **Composer:** CodeMirror 6 with locally bundled `@replit/codemirror-vim` 6.4.0 owns editing. It supports standard small/big-word and line/buffer motions, counts, character find/till/repeats, operator-motion combinations, text objects, character/line/block Visual modes, forward/backward search and n/N, named registers, linewise paste, macros, coherent undo/redo, dot repeat and Insert entry forms. Escape stays in composer Normal; Edit reply enters Insert. Ctrl+R/D/U belong to the engine here, not transcript paging; Ctrl+O/I move through app view history from Insert and idle Normal. Ctrl+Enter/Command+Enter explicitly send from any editor mode; Enter in an Ex/search prompt cannot implicitly send the form.

Each thread retains one editor, including its buffer, undo/redo, marks, selection, mode and scroll. View history restores cursor/mode snapshots without rewinding the current draft. Sending clears the reply immediately, so text typed during an asynchronous send belongs to the next message. State is session-only, not restart persistence. The 30,000-character limit rejects oversized edits/pastes atomically. Native copy/paste events remain; ordinary yanks do not copy to the system clipboard. Reading the system clipboard with `"+p` depends on Chromium permissions.

Every pane shares Vim's default register. `y` in chat, the tree, the changelog, or on mouse-selected read-only text fills it, and `p` in any editor's Normal mode pastes it. `Space y` (`yankSystem`) does the same and also copies to the system clipboard. In composer Visual it yanks the selection; in composer Normal it waits for a motion, so `Space y y` copies the line. `p` in the tree still pins.

The engine is Vim emulation, not a Vim/Neovim runtime: no Lua, plugins, executable configuration or filesystem/shell access. Local Ex substitution, options, mappings and macros are engine-owned; file/window/script commands report unavailable or unsupported. Ex commands cannot send messages. App keymaps remain declarative version 3. The **Reply: enter composer normal** action configures Escape and literal Insert escape mappings (default `jk`); remap to `jj`, or remove the literal mapping to disable it. Engine handling preserves normal typing when a prefix does not match or times out. Window actions use `<leader>w…`, so changing the leader changes window controls too. Retired custom textarea motion defaults no longer appear in settings; explicit legacy draft mappings remain aliases to engine commands. Custom maps, leaders, timeouts and unmaps are retained. Conflicts with new half-page defaults activate the non-destructive repair form without overwriting the saved file.

**Half-page navigation:** Ctrl+D/U move chat Normal/Visual down/up by half the current visible transcript height, including wrapped rows; the body-only cursor and viewport move together, Visual selection extends and boundaries clamp. Navigator and picker have separate half-page actions using their visible height. All six actions can be remapped/unmapped with active help labels. They are not full-page PageDown/PageUp shortcuts. Ctrl+N/P move wrapped chat rows or navigator/picker rows. These app half-page actions never apply to composer editing, unrelated inputs or dialogs.

Run `node composer-smoke.cjs` and `node halfpage-smoke.cjs` for the new surfaces; all existing regression scripts remain available in hidden mode. No native Mac or authenticated live API coverage is claimed. Quit/reopen the existing installed app when convenient to load an updated build.

## Tests

`npm test` checks the API request contract. `npm run smoke` launches Electron in demo mode with an isolated profile and tests navigation and replies. Pass an existing output directory as `npm run smoke -- /path/to/screenshots` to capture three screenshots.

## Rich conversations

The transcript renders headings, emphasis, lists, quotes, tables, HTTPS links, inline code and fenced code with **Copy code**. Mermaid diagrams render locally with expandable source. Click a diagram, or use `gd` on it, to open it full size: `+` / `-` zoom, `0` fits, and `h` `j` `k` `l` or the arrow keys move. Titles, line breaks and class arrows work; custom colors are left out so diagrams match the theme. Invalid or restricted diagrams retain their source instead of breaking the conversation. Raw HTML is shown as text, not executed. The shell, picker previews and view history are unchanged.

Message attachments use the documented `attachments[].file` fields. Inline images resolve only against that message's exact file ID, `capy-file:fileId`, or sourcePath; a path is never filesystem access. Supported PNG/JPEG/GIF/WebP attachments load automatically near the transcript viewport, through the authenticated fixed-origin attachment-ticket endpoint and the existing public-DNS-pinned, redirect-blocked, 12 MiB download path. Arbitrary remote URLs remain explicit browser-open actions, not automatic tracking requests. Unsupported files keep Save file; failed or budget-limited images expose Load image · retry. Auto loading never opens a native save dialog.

Preview downloads coalesce by account-generation/thread/file metadata. Main permits two concurrent downloads, at most 32 queued requests and 24 automatic attempts per destination; automatic work stops after 24 MiB completed bytes (with at most one extra 12 MiB in-flight response). Main's preview cache is capped at 32 entries/32 MiB of data URLs. Navigation/refresh cancels outstanding previews; account or mode changes also clear the cache. Near-viewport image decoding preserves body selection, scroll intention and focus. Chat's configurable **open current image / diagram source** action (Enter by default) opens the current semantic image object; Esc closes and restores its cursor/selection and scroll. Each image shows the active open binding and close hint. External links stay disabled in Mock mode.

`node images-smoke.cjs [capture-directory]` covers automatic images, exact refs, duplicate inline display, semantic keyboard overlay, Visual/scroll/history preservation, stale destination discard and committed streaming images. Unit tests cover coalescing, cache limits, concurrency, request budgets and account cancellation; rich/security suites retain hostile URL, private network, redirect and sandbox checks.

**Clips.** MP4, WebM and MOV attachments show **Play clip** with their size, and play in the message. Clips up to 2 MiB also show their first frame, loaded one at a time as you scroll near them and up to 24 MiB per thread visit; larger ones download only when you press play. Nothing plays by itself. Clips use the same 12 MiB download path; a larger one says so and is not fetched. The file's first bytes must match a video format. Only one clip stays loaded: starting another closes the first and frees its memory. Opening the attachment's name plays it in a larger view. Whether a MOV plays depends on its codec.

**Save file…** uses a native destination picker, without executing or automatically opening files. Allowed extensions are txt, md, csv, json, pdf, png, jpg/jpeg, gif, webp and zip. Downloads are limited to 12 MiB. The authenticated fixed-origin Capy download endpoint returns a presigned URL; only main fetches that URL, without the API key. HTTPS, public pinned DNS and no redirects are enforced on that second request. Keys and presigned URLs never reach the renderer. Unsupported or unavailable media shows a retry/fallback rather than blocking the transcript.

This is not full Capy rich-embed parity: no Drive browser/version links, issue/PR/thread chips, interactive embeds, SVG previews, PDF viewers, math, or arbitrary local files. Code blocks get syntax colors when the fence names one of highlight.js's common languages and the block is at most 20,000 characters; other blocks stay plain. Mermaid configuration directives, custom CSS, remote images and clickable nodes are intentionally unsupported. HTTPS links open only from an explicit click, not transcript navigation or diagram actions.

Renderer dependencies are pinned and bundled locally. Run `npm run build` after changing `rich-entry.js` or renderer dependencies; `npm run pack` rebuilds automatically. `npm run rich-smoke -- /path/to/screenshots` verifies rendering, code copy, image enlargement, save, hostile fixtures and 640×600 layout. Run routine Electron suites through the verified hidden Mac harness, never on the visible desktop.

In the default Compact layout, all turns share the transcript content width, left edge and padding. Your messages use subtly tinted square rows; assistant and agent rows are transparent, without decorative borders. Messages that are not in Capy's transcript yet never appear here; they wait in the dimmed area above Reply. The shell, conversation text, controls, code, shortcut hints and Mermaid diagrams use the system monospace font stack. Timestamps stay subtle, with message roles available to assistive technology. Keyboard focus and text selection remain distinct from the role surface.

**Chat layouts:** `Space v l` or Settings switches between Compact, Bubbles (default), Cards and Page. The last three add space between your messages, the agent's reply and its work. Tools and the notes the agent writes between them are dimmed beside a line. The styles are in `chat-layout.css`; `npm run chat-layout-smoke -- /path/to/screenshots` checks them.

`npm run layout-smoke -- /path/to/screenshots` checks shared full-width alignment and padding, distinct role surfaces, square borderless rows, rich blocks/composer, keyboard focus, and root/transcript overflow at the 640×600 minimum and 50–200% zoom (including long code, tokens and tables). It captures compact and rich sample conversations through the real renderer, plus the minimum-width view. These screenshot fixtures replace messages only inside the isolated test process; normal demo data is unchanged.
# Live conversation streaming

**Tool activity** is shown by default, inline in the scrollable transcript. Chat actions or the configurable Space v t shortcut toggles public live tool summaries and committed tool messages. The preference is a local layout boolean, independent of accounts and credentials. It does not fetch history, discard records or change stream acknowledgments. Assistant replies and images remain visible. The toggle preserves the nearest surviving body anchor; hiding a selected tool clears that selection with a notice. A quiet header note indicates hidden tools. This is not private thinking: no private reasoning, tool arguments or hidden results are requested or exposed. `node tools-smoke.cjs` checks default/persistence/remapping, local toggling, public-summary-only rendering, assistant image retention, live/commit reconciliation and tool-only sparse pagination.

**Unsent messages:** the chat shows only messages that are in Capy's transcript. Everything else waits in a dimmed area above Reply, with its state: Waiting, Sending, Queued, Picked up, Not sent or Not confirmed. A row leaves when the transcript shows that message, matched by clientKey or receipt ID. A validated `{id,deduped}` receipt means Queued; it does not confirm that the agent has started.

- **Unsend** takes a queued message off Capy's queue and puts its text back in Reply, after any draft already there. During a send it waits for the receipt, then cancels. If the agent already picked the message up, Jetstream says so and changes nothing.
- **Send now** interrupts the current step so the agent reads the message next.
- **Retry** reuses the same clientKey, so the message cannot arrive twice. No POST is retried automatically. Failed text stays in its row; **Edit** moves it to Reply.
- `Space u` opens these actions from the keyboard. Messages sent from other clients are not listed, because the API does not report the queue.

Reply clears on submit and accepts the next message right away; messages submitted during a send go out in order. Waiting rows and an edit in progress are stored with drafts in host memory, so they survive a renderer reload but not an app or web host restart. After a restart, check the thread before resending an unconfirmed message. Records are bounded to 1,000 per session.

**Message actions:** `m` on a message, right-click, or its `⋯` button. Every message can be copied, quoted in Reply or forked. Your own can also be edited and resent, which rewinds the thread to that point; the replaced messages leave the chat. `:q` in Reply or Cancel edit keeps the original and restores your other draft. Messages with attachments must be edited in Capy. Fork opens a new-thread draft with the message quoted and a link to the original thread, because the Capy API has no fork call; the history is not copied. `npm run messages-smoke -- <capture-directory>` drives all of this in Chromium against a fake API.

Live fragments paint while POST and history requests are still pending. An exact delivery-call commit replaces its preview even if older replay has no known HTTP boundary yet; hovering that message's time says history syncing, without adding it to the HTTP pager. Unpositioned replay remains retained and triggers history fallback rather than being silently hidden by a healthy connection. Read receipts stay disabled until that boundary is resolved. An ended connection no longer suppresses polling, and an explicit send replaces an ended stream, without adding another subscription beside a healthy or reconnecting one. Sending and background updates do not move focus or pull a reader away from an existing selection/scroll position.

The visible conversation uses one authenticated SSE fetch in the main process. It stays open across explicit sends. Navigation, hiding the app, account/mode changes and shutdown cancel it; returning resumes the last acknowledged transcript event ID for that account/thread. There is no project or organization feed. Other sidebar rows use the existing bounded 60-second visible polling, not a connection for every row. The current UI does not select subagent conversations; thread streams request `frames=subagent` to show observed lifecycle counts, not subagent replies or a claim that work is complete.

Committed transcript entries are authoritative. Live text and tool summaries are previews, reconciled by delivery call ID/tool ID, and discarded after dropped/aborted turns or run end. Links, message images and Mermaid diagrams become active only after commit; incomplete live Markdown never triggers diagram rendering or remote image loading. Reading above the tail keeps scroll/Visual selection and shows a small Latest button over the transcript's bottom corner; it does not take a row. The reply editor is independent.

**Typing:** live replies type out character by character. `live-markdown.js` holds the two rules and `live-text.js` paints them.

1. **Pace.** The speed follows how much text is waiting, aiming to stay about a third of a second behind, and changes gradually. Uneven chunks come out evenly. A backlog over 2,000 characters is skipped to its end. When the committed reply arrives, the rest finishes within 300ms before the swap.
2. **Unfinished Markdown.** Open bold, italics, code and links are closed for display, a table shows from its first row, and a line that is only a marker (`#`, `-`, `1.`) waits for its text. A wrong guess corrects itself as more text arrives.

Only the last block is parsed again on each frame; earlier blocks stay as they are. A single block over 20,000 characters shows as plain source until commit. With the system's reduced motion setting, updates appear at once without typing. `npm run typing-smoke -- <capture-directory>` checks this in Chromium; set `HISTORY=600` to try a long thread.

**Agent activity:** a strip between the transcript and Reply shows what the open thread's agent is doing and for how long: Thinking, Running tool (with its public summary), Writing reply, Working between steps, or its resting status. Thinking means a model turn has started and no reply text or tool call has arrived; it is inferred from `turn` frames, never from reasoning text. The right side shows the age of the last server frame. Capy sends a heartbeat every 15 seconds, so after 25 seconds without any frame the strip stops counting, turns amber and says No signal with the last known phase. Reconnecting and offline states do the same at once. A `+` after the time means the step was already running when this view connected, so the time is a minimum. The strip is hidden in Mock. `npm run agent-phase-smoke -- <capture-directory>` drives the web host in Chromium against a fake API.

**Reload** in the conversation header (or configurable **Space t r**) re-reads the newest history, restarts the live stream, and refreshes the sidebar. It keeps your draft. It does not reload the app.

In the web client, each open page has its own live stream. A page restarts its stream when its connection to the web host returns, and retries failed stream acknowledgments. `npm run live-updates-smoke` checks this against a local fake API.

The compact stream label distinguishes live, reconnecting, offline and polling fallback. A healthy stream slows the active transcript poll from every 15 seconds to every 60 seconds, as a backup for missed updates; historical oldest-first pagination continues independently, retaining its cycle/200-page safeguards. Cold stream replay is merged with those pages by message ID; it can show committed content sooner, but does not invent a newest-page cursor or claim history has finished paging. HTTP 429/503 honor server Retry-After, EOF resumes with server retry/backoff/jitter, and a 45-second heartbeat stall reconnects. HTTP 401/403 or in-stream access revocation stops retries and requires explicit account reconnection. Refresh history remains available. Stream cursors are main-process session memory, bounded to 200 scoped thread cursors; cold app restart reloads history/replays again.

The main process fixes the origin to `https://api.capy.ai`, refuses redirects, validates subscriptions, allowlists public event fields, excludes tool arguments/results and error bodies, and sends one acknowledged IPC batch at a time with at most 1 MiB queued behind it. Frames are capped at 512 KiB; previews have at most eight active delivery calls and 200,000 characters per call. Over-limit previews wait for the committed transcript rather than rendering unbounded text. Replay records stop at 3,000 entries or 6 MB per cached conversation; oversized/protocol-invalid frames and replay budget limits visibly fall back to paginated history/polling instead of reconnecting forever. The existing HTTP pager keeps its separate 200-page safeguard. Partial streamed records disclose that they are incomplete and trigger full HTTP hydration. The renderer has no network permission or API key. Mock mode never contacts the API. `npm run demo -- --demo-stream` opts into a labeled local SSE fixture through the same parser/IPC/projection path; it is not real activity.

The pager contains HTTP records only. A separate bounded stream record is retained before acknowledging its event cursor, and its projection merges at actual shared message IDs or at the committed message associated with a saved resume cursor. Disjoint replay is deferred until that boundary exists; timestamps and tool call IDs are not invented ordering cursors. Navigation and hide/show cannot discard an acknowledged record before its scheduled paint. HTTP copies remain authoritative over intentionally partial stream copies. Forbidden access blocks only the affected thread; unauthorized blocks the account until explicit reconnection.

**Sidebar:** Space e (`<leader>e`) toggles visibility immediately. The button shows the active custom binding and works without a keymap. Visibility is saved locally independently of account/mode; context/history/drafts are unchanged. Hiding a focused sidebar returns to the chat cursor. Showing restores the last appropriate navigator row. Window cycling skips a hidden sidebar; Window left explicitly reveals it. Known working rows have a fixed-width animated indicator, with a static reduced-motion equivalent. Disconnected/stale rows retain their status text without pretending to have fresh progress.

`npm test` includes SSE parser, replay/reconciliation, reconnect/auth/rate-limit/cancellation and Mock tests. `npm run stream-smoke -- <capture-directory>` uses only the verified hidden/no-activation temporary-profile harness and a fake main-process backend. It covers the full fetch-to-renderer path, rich commit, no duplicate send subscription, resume cursor, access loss, stale A/B/C navigation, mode isolation and persisted/remapped sidebar controls. It does not validate real API timing, credentials or native foreground shortcuts.

### Working motion and account unread state

Settings → Appearance → Working spinner controls the 16px indicator in the sidebar, tree, pins, picker, activity views and agent activity strip. Full square (default) flickers like an afterburner. Wingtip lights three squares across the top, two in the middle and one at the bottom, then turns them off in reverse order. The choice is saved in the settings file.

Each visible spinner has its own clock. Full square steps every 160 ms. Wingtip unfolds slowly, holds at full span, then folds quickly. Both pause offscreen, when the document is hidden or when the app is offline. Reduced motion holds the first frame. A fresh workspace poll can keep known working rows animated through reconnect; stale/offline observations retain the static diamond and last-known label.

`node working-smoke.cjs [capture-directory]` checks actual hidden rendering, freshness/status parity, the fixed footprint, shared-clock/instance cleanup, offscreen stopping, reduced motion and zoom. The unread suite also samples native rendered pixels and saves an enlarged frame contact sheet. Math unit tests cover rigid rotations, quarter-turn permutations, depth crossings/occlusion, bounds and period continuity.

Unread comes from the API's `hasUnreads` boolean, not local visit history or an invented message count. Bold titles and an Unread dot/label distinguish rows; the unread filter retains captain ancestry, and captains aggregate known loaded unread crew. Counts mean unread threads, not messages or mentions. Other threads still refresh on the existing 60-second visible poll. Committed selected-thread stream events coalesce a server read-state refresh, at most once per five seconds; live fragments and outgoing drafts never invent account unread state. “New output” remains a separate viewport cue.

The Read/Unread button in the conversation’s ⋯ menu opens explicit actions. Defaults Space m r / Space m u are configurable in Keymaps and use the current navigator row when applicable. Mark read needs the selected thread's actual loaded SSE event cursor, never a tool/message ID substituted for a cursor. If the stream cannot supply one, the action stays unavailable rather than guessing. Automatic read additionally requires a focused, visible document, conversation focus, no open dialog or Visual selection, completed current HTTP hydration, and the caught-up tail. Selecting a sidebar row, picker preview, loading/cached history, or reading above new output does not clear unread. Mark unread holds until leaving and deliberately revisiting the thread, or explicitly marking read; the same active-view loop cannot clear it.

Main sends only allowlisted fixed-origin authenticated GET/PUT requests. The renderer receives only thread ID and unread boolean. Receipts are serialized per thread and automatic attempts are deduplicated per event cursor; failed writes require explicit retry rather than an offline retry loop. Revision checks protect returned read state from older in-flight polls and receipts. Account/mode changes reload isolated session metadata and cancel requests; restart starts from server state. No new cursor/message/credential preferences are persisted. The safeguards use actual renderer visibility/focus, not a claim of native OS focus validation.

`node unread-smoke.cjs [capture-directory]` verifies the fake API-to-main-to-renderer read contract in isolated hidden windows, including visible pixel differences between animation samples, static reduced motion, stale polling races, explicit unread/revisit, unseen commits, own-send behavior, scope/reload isolation and failure dedupe.

### Pane sizes, reading width and navigator hierarchy

Scrollbars are hidden throughout the app. Moving the chat cursor, selected navigator/picker row, or reply caret reveals its content; wheel and trackpad scrolling still work. Tab reaches code, tables and previews. Arrow keys scroll focused content; in code and tables, Home/End reaches the horizontal bounds. Escape returns from chat content to the body cursor. Background output and refreshed previews don't pull you away from your reading position.

Drag the thin sidebar/chat boundary to change sidebar width, or the boundary above Reply to change reply height. Tab can focus either separator: Left/Right adjusts sidebar width, Up/Down adjusts reply height, Shift uses 40-pixel steps instead of 10, and Home/End selects the current bounds. Escape cancels an active drag; releasing or losing a cancelled touch/pointer capture cleans up selection suppression. Double-click a separator to reset its size. Keymaps → View layout has a Reset pane sizes button, and the unbound Reset pane sizes command can be mapped without replacing existing window navigation. These keys belong to the separator only; reply editor arrows stay with Vim/CodeMirror.

Preferred sizes are stored in the config file's `layout` section, separately from accounts, API credentials and zoom, with atomic writes at drag completion or after a short keyboard debounce. Existing `layout.json` preferences migrate only when creating an absent config file. The normal minimum sidebar width is 180 CSS pixels, the minimum reply height is 100 and the reserved chat height is 160; compact zoomed viewports reduce those to fit, down to a 95-pixel sidebar and 72-pixel reply. The sidebar maximum is 640 and the reply maximum is 1200, additionally clamped to available room. Viewport changes clamp effective sizes without overwriting preferred sizes, so widening the window recovers the chosen sizes. Hiding the sidebar also retains its preference. Invalid config files are not overwritten by layout changes.

Centered reading width is on by default, including profiles without the setting. The keyboard-accessible checkbox is in Keymaps → View layout. Conversation heading/actions, message content and reply heading/editor/footer share one inset based on the actual conversation pane width. Narrow panes use small 8–24px gutters; beyond 800px the enabled setting adds space gradually, capped at 80px per side. There is no abrupt breakpoint or fixed 900px text cap when **Limit reader width** is off. That setting is on by default (`Space v w` or Settings → Appearance) and widens the same inset so the column stays within your chosen maximum. `npm run reader-width-smoke -- /path/to/screenshots` checks it. A roughly 1400px pane keeps about 1268px for content instead of squeezing it into the old 900px column. Disabling the setting keeps the common alignment with only the small gutters. User backgrounds remain square, full-width rows; assistant/tool/pending/live messages share content alignment. Panel surfaces, separators, global header and sidebar are not narrowed. Code and tables scroll locally, and diagrams/images remain bounded. Resizing and toggling retain semantic body cursor/Visual selection, text selection, relative reading line and follow-tail state.

The reply pane grows with measured CodeMirror content height, including wrapped text, explicit newlines and paste, and shrinks again when text is deleted, sent or a shorter draft is selected. Manual resizing sets the persisted minimum/preferred baseline; automatic growth is transient and never writes that preference on each keystroke. Growth stops at 45% of the available main height (or the chosen manual baseline if it is larger), additionally bounded to leave the existing minimum chat area. Beyond that, the editor scrolls internally and keeps the focused caret visible. While dragging, the handle directly controls the baseline; releasing it restores content-driven growth above that baseline. The separator's minimum reflects the current content-driven floor. Geometry is read through CodeMirror's measurement phase and coalesced through animation frames; unchanged height does not rescan the transcript or change layout. Width, gutter, zoom and thread changes remeasure without replacing the editor document, undo history, selection, Insert mode or composition state.

The navigator's saved Tree view now distinguishes Project, Captain, Crew thread and standalone Thread rows with disclosure triangles and branch guides. Optional Project roots group the existing Project → Captain → crew relationships; Activity remains flat. The public workspace contract supplies crew ownership through `captain.jamId`; no deeper subagent conversations or IDs are invented. Right/l expands a branch, then moves to its first child; Left/h collapses an open branch, otherwise moves to its parent. Enter opens a real conversation without changing expansion; use the disclosure triangle or h/l to expand. Project roots are grouping nodes, not conversations. Filtering retains and opens matching crew's ancestors without changing saved expansion, and sorting applies within siblings. Counts describe matching loaded data; unread and working crew summaries describe known loaded threads, never a server-wide total. Refresh restores focus by identity or nearest surviving ancestor independently of the active conversation.

`npm test` includes layout/config/tree units. `node splits-smoke.cjs [capture-directory]` runs isolated hidden Mac coverage for mouse and touch/cancel resizing, keyboard bounds/reset, editor and body selection, live output during drag, reading gutters/anchor/tail behavior, persisted reload/restart/mode state, hide/show, 50–200% viewport bounds and project/Captain/crew tree navigation/filter/sort/refresh persistence. `node reply-growth-smoke.cjs [capture-directory]` adds shared title/body/reply alignment, smooth gutter changes, newline/paste/wrap growth, delete/send/thread shrink, unchanged saved baseline, caret/internal-scroll caps, undo/Insert and synthetic composition coverage. Native OS focus, real IME and assistive technology delivery still require separate foreground validation with permission.

### Explore chat references

Put the chat body cursor on an underlined reference and use `gd` or Enter to open it. If the cursor is not on one, both open the next reference after it on the same line. Tab can focus links; Enter or a click opens the same target. Chat keys pressed on a focused link return to the chat cursor at that link. Keymaps → Chat: open reference remaps or unmaps `gd`. Ctrl-O goes back and Ctrl-I goes forward through the existing view history, including explicitly opened images, delivered attachment copies and diagram source. Return restores the source conversation, loaded message anchor, body cursor/Visual state, draft, source link focus and scroll where the source is still loaded. Native editing keeps its own keys. The contextual status hint follows the configured mapping.

Supported identities are structured message senders, exact available workspace code mappings, explicit `capy://thread/<id>` / `capy://captain/<id>` links, and `capy://message/<id>` links to messages loaded in the current conversation. These `capy://` routes are local client link syntax, not official Capy web URLs. Unknown exact `jam_` IDs use the documented thread/Captain GET endpoint while the destination loads; missing, inaccessible, ambiguous or wrong-type references never invent an ID. `https://capy.ai/thread/<id or code>` and `https://capy.ai/captain/<id or code>` links open in the app; other web links open in the browser.

Bare codes are recognized from exact workspace mappings or numeric tokens with a known workspace project prefix. Prefixes come from project `code` data or exact mapped codes, never Captain titles or a hardcoded project name. Recognition spans inline emphasis but not code, existing links, URLs, paths, or block boundaries. Confirmed mappings use solid accent underlines; unresolved or ambiguous candidates use muted dotted underlines. Mouse, Enter and `gd` all re-check the current workspace map, including when the semantic cursor is inside a token split across markup. In Mock an unresolved candidate only explains the limitation. In Live, opening one looks it up (see below). Unknown prefixes stay plain text.

Opening a code in Live goes through the provider (`resolveLink`), in this order:

1. The saved code index, checked against the live thread before it opens. An entry whose thread is gone, or now reports another code, is dropped.
2. `GET /threads/<code>`, which counts only if the answer has a thread ID. A hit is saved.
3. A sync, unless one ran in the last minute.
4. The browser, at the provider's own URL for the code.

The index is one file per provider and account, `links-<scope>.json`, in Jetstream's data folder. It holds codes and thread IDs only. It syncs after a workspace refresh, at most every 30 minutes. If two answers in one sync disagree about a code, that code is not used.

**What Capy can supply (public OpenAPI checked on 2026-12-27):** threads, Captains, messages and streams still have no code field. The Issues API does: an issue's thread assignees carry both ID and code. The sync reads the issue list, up to the 5,000 most recently updated issues. Threads never assigned an issue are therefore not covered. Whether the live API accepts a code at `GET /threads/<code>` is not documented and has not been verified. The client never derives an ID from a code's number and never guesses by title.

A link or message sender that is a subagent opens as a read-only thread with its messages and live stream. It is not added to the thread list.

Finding codes in text stays local, bounded to the existing 200,000-character rendered body and 1,000 decorated tokens. The code and URL formats come from the provider's `links` description.

`capy-file:<fileId>` links resolve only to attachments carried by that message. A `drive://<location>/<path>` link resolves only through the message's exact structured Drive reference and its attached copy. It opens the delivered copy, not live Drive browsing. Raster images have an internal view; other files show an honest unsupported-viewer message and the existing explicit Save file action. Diagram `gd` and its Open diagram source link open read-only source. Existing image-click/Enter previews and diagram Enter inline inspection remain transient previews: Escape returns without adding history. The attachment name link or `gd` explicitly commits an exploration view.

All reference types share one target resolver and view history; object entries contain IDs and labels, never image bytes or presigned download URLs. Leaving a loading view cancels/discards stale results, and old responses cannot take focus. Raw HTML, executable schemes, arbitrary local paths and unmatched Drive paths never become filesystem reads. Remote images are not auto-fetched. Automatic attachment previews, streaming body projection and read-receipt guards remain unchanged; an object preview cannot automatically mark a thread read.

`node references-smoke.cjs [capture-directory]` uses isolated hidden fixture windows to cover exact thread/Captain/code/message targets, mouse and remapped keyboard jumps, source and object history, semantic Visual/draft return, delayed/error recovery, unsafe links and editor key ownership. This does not verify real account permissions, authenticated remote file downloads, native OS shortcut delivery or a packaged foreground window.

`npm run link-sync-smoke` runs the web client against a fake live API: a crew thread known only from the sync, restart, stale recovery, a subagent and the browser fallback.

`npm run links-smoke` runs the web client against a local fake live API: codes, capy.ai links, same-line lookup, return, keys after a click, external links and missing codes.

`node bare-references-smoke.cjs [capture-directory]` additionally covers bare-token inline boundaries/exclusions, unresolved feedback, cursor positions inside split tokens, exact cross-project destinations, map changes/ambiguity and source history restoration. `node --test bare-references.test.cjs` checks prefix policy, opaque mappings, account-snapshot isolation, Unicode boundaries and matching limits.
