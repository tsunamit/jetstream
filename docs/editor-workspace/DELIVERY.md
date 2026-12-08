# Integrated delivery

The four implementation workstreams are combined on `capy/editor-workspace-rebuild`, targeting `main`. Source PRs are `tsunamit/jetstream#2` (attention), `jetstream#3` (commands), `jetstream#4` (reading), and `jetstream#5` (shell). The design remains in `jetstream#1`. No PR was merged.

## Integration changes

- Load all components through the production entrypoint, not injected test modules.
- Dock attention between conversation and reply; maximize it on very short screens without discarding draft or reading state.
- Derive attention statusline/focus and window movement from its actual input scope.
- Apply the shared highlight contract to every attention/activity surface.
- Restore polling anchors before explicit target/history restoration; retain their priority.
- Keep the global quick opener available in Live when historical results are unsupported; the picker falls back to available threads.
- Restore the pre-click tree cursor when mouse-opened search is canceled.
- Show grouped next-key continuations from configured, available bindings rather than a wall of full sequences.
- Keep the conversation title stable by placing the new-output action below the transcript.
- Distinguish open-buffer markers from current tree cursor; use active winbars/cursors instead of competing full-pane outlines.
- Keep at least 40px of transcript available in normal split layouts; retain clickable attention rows at high zoom.

## Evidence and verification

`workspace-integration-smoke.cjs` exercises the actual production entrypoint and captures six storyboard scenes: orient, find, read, discover, reply, and attention. Its transcript and attention entries are explicitly simulated Mock IPC fixtures. No production DOM/CSS/scripts are injected. It tests cancel-safe navigation, real polling hooks, folded output, mode-preserving window movement, zero send/create mutations, narrow layouts, and doubled zoom. It also checks short-screen attention maximization/restoration.

The full unit suite contains 133 passing tests. The production build and integrated workspace, shell, attention, windows, picker, keyboard-routing, activity, and splits hidden Electron smokes passed during integration. The visible Linux desktop client was also opened in a temporary Mock profile to inspect the shell, command picker, cancellation, and window movement.

## Verification limits

- Native macOS appearance/Keychain and authenticated Live API behavior were not verified.
- The legacy `layout-smoke.cjs` still asserts the former borderless-message and outlined-composer design. Its border assertion fails against the intentional message separators. It was not weakened or edited; the new workspace/shell tests cover the replacement visual contract.
- Branch-local fake-Live smokes are evidence for their individual source changes, not a blanket integrated-suite pass. Some old scripts directly click controls now inside action menus.
- On Linux, unchanged legacy tests using `Keymaps.defaults(true)` pass macOS Meta mappings to the Linux validator and fail before applying their intended remap. The clipboard synthetic-event check in `keymaps-smoke.cjs` also observes CodeMirror-owned Ctrl-C prevention on the untouched design base. These were reproduced and classified, not presented as product fixes.
- Screenshots prove Mock renderer behavior, not real release checks, real pending decisions, or server completion history.
