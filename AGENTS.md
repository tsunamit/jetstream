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
