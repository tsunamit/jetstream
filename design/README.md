# Jetstream design board

Open [index.html](index.html) in a browser from a checkout. No build, account or running app required. Drag the timeline to pause on a frame. Play resumes from there. System reduced motion starts the preview paused.

The board covers app-defined status marks, navigation glyphs, branding and motion. It excludes native browser controls, keyboard notation and message content. Cards enlarge the marks for inspection. The sample rows show default desktop sizes, not a screenshot of a live session.

## Updating the board

- Edit `groups` in [board.js](board.js) with each scenario, trigger and source under `apps/desktop/`. Add reusable marks to `marks` and combinations to `rows`. Keep proposals separate from shipped behavior.
- Check [workIndicator](../apps/desktop/sidebar.js) when badge priority changes. The work tree, quick jumps, picker and activity cards share it, but pass different freshness checks. [Unread state](../apps/desktop/unread-view.js) is independent.
- The board loads [cube geometry](../apps/desktop/working-cube.js) and the [web icon](../apps/desktop/web/icon.svg) directly. Its playback controls simulate the [app clock](../apps/desktop/working-indicator.js) so you can inspect the loop without live data. In the app, animation stops when hidden, offline or outside the viewport.
- Glyphs, scenarios, timing and token values are curated. Compare them with [desktop styles](../apps/desktop/style.css) and the [workspace theme](../apps/desktop/workspace-theme.css) when changing the renderer. Check both the magnified and actual-size previews.
