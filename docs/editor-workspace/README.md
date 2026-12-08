# Editor workspace rebuild

## Goal

Jetstream is an editor workspace for agent conversations, not a dashboard with Vim shortcuts. Keep Electron, existing API/security boundaries, CodeMirror Vim, and the navigation/state machinery. Rebuild the UX around buffers, windows, pickers, folds, diagnostics, and commands.

`storyboard.html` is an interactive design prototype with synthetic data, not the production client. Its six scenes specify the target experience. Serve the repository over HTTP and open `/docs/editor-workspace/storyboard.html`. Buttons, result selection, folds, reply typing, scene navigation, and Escape work locally. No API calls or sends occur.

## Design contract

- One monospace family, 14px font, 21px line height by default. Inherit these values in CodeMirror, Markdown, controls, floats, and metadata. Support the existing app zoom. No smaller typography at narrow widths.
- Use semantic highlight tokens: Normal, NormalNC, WinBar, WinBarNC, WinSeparator, CursorLine, PmenuSel, Visual, Search, CurSearch, Comment, NonText, DiagnosticError/Warn/Info, StatusLine. These are CSS semantics, not a claim that a Neovim runtime is embedded.
- Flat surfaces; one-pixel separators; no pill/card hierarchy. Heading hierarchy uses weight, color, markers, and whitespace, not enlarged type.
- Three windows: work tree, conversation, reply. Active winbar names the key receiver. Inactive windows remain readable. Persistent context belongs in winbars/statusline; transient feedback belongs in a message area.
- Current tree cursor and open conversation are distinct. Moving a row does not open it. Enter commits. Existing Captain expand/open behavior must remain explicit and accessible.
- Thread identity is a buffer identity. Switching preserves draft, Vim mode, cursor/selection, reading position, and explicit tail-follow state. Picker preview never commits navigation. Escape cancels and restores origin.
- Normal/Visual/Insert retain their real scope. Window movement does not silently change editor mode. Never intercept native editable-field input, Vim Ex/search prompts, or reserved OS shortcuts.
- Search, running, needs-me, and recent are lenses over the same catalog, respecting actual provider capabilities. Never fabricate historical results, diagnostics, machine information, or server state.
- Commands have stable IDs, labels, availability, handler, and mapping metadata. Picker/menu/which-key derive from the same source; do not create a second action implementation.
- A delayed which-key-style panel displays only valid continuations for the current prefix and effective scope, using configured mappings. Escape cancels. Unmatched keys retain existing routing.
- Conversation is a navigable read-only document. Visible speaker/time boundaries, same-size Markdown, foldable public tool output, explicit reference actions, and next/previous-message commands complement existing character/line motions.
- Existing `[m` / `]m` load history pages; do not repurpose them silently for message motions. Add nonconflicting configurable commands.
- Fold state is per thread/message and does not discard content. Search behavior for collapsed output must be defined and tested. Restoring a hidden anchor resolves to a visible fold header.
- New output follows only at the tail with no active reading selection. Otherwise show a count/action without moving the reader.
- Reply is an editable buffer, not a chat bubble. Explicit queue action and existing send chord remain. Enter inserts a newline; Escape changes mode/cancels scope, never sends.
- Needs-me/failures/stale state use a quickfix-like list with source and location. Enter opens context; it must not acknowledge, approve, retry, or send. Only actual provider data is actionable.
- Keep accessible click/menu equivalents, proper roles, visible focus, text alongside state colors, keyboard-reachable overflow, and cancel-safe dialogs. Small screens collapse optional windows/columns instead of shrinking text.
- Keep connection/account isolation, encrypted credentials, profile compatibility, explicit creation/sending, request deduplication, and honest loading/error/stale state unchanged.

## Storyboard

1. **Orient:** Work tree + conversation + reply. The tree cursor differs from the open-buffer marker; active winbar and statusline agree.
2. **Find:** Telescope-style query/results/preview float. Preview selection is provisional; Enter opens and Escape restores.
3. **Read:** Conversation focus, message boundary marker, same-grid Markdown, folded tool output, and paused tail-follow.
4. **Discover:** Which-key-style continuations after a leader prefix. Contextual commands replace permanent shortcut/toolbars.
5. **Reply:** Reply window in Insert; unsent draft indicator and explicit queue chord. Reading position survives window movement.
6. **Resolve:** Quickfix-style attention list beneath the conversation. Source, severity, and title identify the target; opening context is not taking action.

## Implementation workstreams

### A — Foundation and shell

Own `workspace-theme.css`, `workspace-shell.js`, CodeMirror theme changes, and the integration points in `index.html` and `layout-view.js`. Own the production shell/winbars/message area. Preserve existing DOM IDs and controls where tests or handlers depend on them; relocate controls rather than deleting functionality. Do not hide essential actions without a reachable replacement. Avoid a giant override cascade: remove superseded declarations where safe.

Link `workspace-theme.css` after existing styles. Expose a narrow shell API, `window.WorkspaceShell`, with `setWindow(name)` and `announce(text, level)`; it may be used optionally by other workstreams. Derive actual focus from existing state, not an independent competing focus model. Other streams should not require this API to exist to run their own tests.

Own shared typography/highlight tokens. CSS contract: `--ui-font`, `--ui-size`, `--ui-line`, `--hl-normal`, `--hl-normal-nc`, `--hl-fg`, `--hl-comment`, `--hl-border`, `--hl-cursorline`, `--hl-select`, `--hl-select-fg`, `--hl-visual`, `--hl-search`, `--hl-current-search`, `--hl-error`, `--hl-warn`, `--hl-info`. Provide sensible fallback values in independently developed components.

### B — Commands, picker, discovery

Own `keymaps.js`, `keyboard.js`, `picker.js`, `central-search.js`, new `command-discovery.js` and `command-discovery.css`. Extend existing action registry/routing; add a command lens and scoped prefix assistance. Preserve custom mappings, migration/repair behavior, input ownership, provider limitations, origin restoration, and committed-navigation semantics.

Create component DOM from the new module so this stream need not edit `index.html`. Integration owner will add script/style tags. Existing keymap IDs remain stable. Coordinate with C before choosing message-navigation mappings; do not silently overwrite page-load bindings.

### C — Conversation buffers and reading

Own `panes.js`, `transcript.js`, `rich-entry.js` if present, `stream-view.js`, `navigation-frames.js`, new `conversation-buffer.js` and `conversation-buffer.css`. Implement message boundaries/motions, folds, restoration, and tail-follow behavior against existing transcript identity/state. Reuse existing buffer/history/draft machinery rather than replacing it.

If global action registration is needed, supply exact action descriptors/handlers to B; B owns changes to keymaps/keyboard. Do not change sending semantics or account storage. Audit existing behavior first: implement gaps and retain already-correct functionality.

### D — Attention and activity

Own `activity-view.js`, `activity-state.js`, `activity.css`, new `attention-list.js` and `attention-list.css`. Replace dashboard/card emphasis with a quickfix-like list/preview over real capabilities and existing activity data. Keep Running/Needs-me/Recent as lenses, not new stores. Opening a row is navigation only; actionable decisions must be explicit and supported.

Create DOM from the module where practical; do not edit shared `index.html` or global keymaps. Supply wiring requirements to integration.

### E — Integration and verification

Integrate A–D only after reviewing their diffs. Own final script/style wiring, cross-component consistency, end-to-end regression fixes, production storyboard captures, and a single combined delivery PR. Do not merge source PRs or the integration PR without Ryan's explicit instruction. Integration may merge implementation branches into its own delivery branch.

## Verification and delivery

Implementation threads: **JETS-53** (A: shell/theme), **JETS-54** (B: commands/discovery), **JETS-55** (C: conversation buffers), **JETS-56** (D: attention/activity). **JETS-52** owns design and integration. Each implementation thread reports its scoped PR and interface requirements back to JETS-52; the final combined PR targets `main`. The design PR is `tsunamit/jetstream#1`; implementation PRs initially target its `capy/design-the-neovim-style` branch. No PR merge is authorized by the rebuild request.

Each stream adds focused tests without weakening existing tests, runs relevant suites and build, opens a ready PR through the project tools, and reports its branch/head SHA and wiring requirements. Do not call prototype screenshots proof of production behavior.

Integration must run `npm test`, `npm run build`, and relevant hidden Electron smoke suites with temporary profiles and Mock/fake API only. Linux may require `xvfb-run` and `--no-sandbox`; keep these test-harness choices out of production security defaults.

Required end-to-end cases:

1. Tree j/k does not change the open buffer; Enter does. Cursor/open markers remain distinct.
2. Picker query/selection/preview then Escape returns to the same pane, cursor, scroll, draft, and editor mode. Enter commits exactly once.
3. Draft text, selection, undo and mode survive thread/window switching. No implicit send or mode transition.
4. Prefix help reflects remapped/unmapped bindings and effective scope. It does not appear over unrelated text fields or steal Vim prompts.
5. Message navigation and folded output have stable anchors across refresh, pagination, and streaming. Search/fold interaction is explicit.
6. New output while reading/Visual does not jump the viewport. Explicit follow resumes tail-follow.
7. Attention Enter opens the right thread/context without approving, retrying, or sending anything.
8. Narrow layout at 720px and 200% zoom keeps text size, visible focus, essential controls, and overflow access.
9. Account/mode switches do not leak transcript, draft, attention, or navigation state.
10. Screenshot all six scenes using actual production Mock/fake-API state, labeling simulated server events. Report macOS/Live verification separately.

## References

- Neovim built-in highlight groups, windows, buffers, jumplist, folds, and quickfix
- https://github.com/nvim-telescope/telescope.nvim
- https://github.com/nvim-neo-tree/neo-tree.nvim
- https://github.com/folke/which-key.nvim
- https://github.com/nvim-lualine/lualine.nvim
- https://github.com/MeanderingProgrammer/render-markdown.nvim
