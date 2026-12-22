---
name: ui-test-scenario
description: Add or update UI test scenarios in docs/ui-testing for the current Firefly branch, written so they can become Playwright tests later. Use when the user asks to add UI test steps, a UI test scenario or test case, or to record a UI bug that was just fixed, or invokes /ui-test-scenario.
---

Turn the UI behavior changed on this branch into test scenarios in `docs/ui-testing/`. These are written instructions for now: don't add test code, Playwright or a CI job.

`docs/ui-testing/README.md` defines the format, tags and `Checked` labels. Read it first and follow it; this file only covers the workflow.

## Steps

1. **Find what changed for users.** If the user described the behavior or bug, start from that. Otherwise compare the branch with its base (`origin/dev`, or the `origin/rc-*` branch it came from): `git log <base>..HEAD --oneline`, `git diff <base>...HEAD`, and any uncommitted changes. Keep only what a user can see or do. If nothing qualifies, say so and stop.

2. **Look for an existing scenario.** Search the plan files for the feature and its button names. Update a scenario whose steps or labels changed instead of adding a near copy.

3. **Pick the file.**
   - Firefly behavior goes in `firefly-test-plan.md`.
   - Something only an irsa-ife app has goes in `irsa-ife-test-plan.md`. Tick its line in the coverage checklist too.

4. **Write the scenario.**
   - Cover one behavior. One to three scenarios is normal for a PR.
   - Use the next free ID in its group. Look at this branch and at `git show origin/dev:docs/ui-testing/<file>`.
   - Prefer a start point from the plan's table or another small file in the repo, so it can be tagged `@pr`. Use `@archive` only when it needs a live search.
   - Copy button names and messages from the code or the running app. Don't write them from memory.

5. **Make sure it would catch the bug.** Read the old code and work out which step would show the wrong result, and that nothing before it refreshes the stale value (see "Steps that hide a bug" in the README). If someone has watched these steps fail without the fix, fine. If not, end **Catches** with "Not seen failing." Don't rebuild or switch branches to find out unless the user agrees.

6. **Check it in the app** if a local build is running and you have a browser tool.
   - Ask the user whether that build includes the change, unless you can tell.
   - Use a window at least 1280 px wide; some tabs are off screen below that.
   - Follow the steps exactly as written, fix any that don't match, and set `Checked` to what really happened.
   - If you can't run it, don't use `as written`; list the steps for the user to try.

7. **Show the user** the new or changed scenarios, how each was checked, and anything left out. Don't commit unless asked.

## When something doesn't fit

- **The described bug doesn't match the code or the app:** after a couple of tries, stop and tell the user what you saw. Ask where they saw it. Don't quietly write a scenario for a different bug.
- **A shared start point or an existing step is wrong:** fix it and mention it.

## Keep out of the docs

Firefly is a public repo. Describe only what a public user can see: no unreleased features, internal host names, private data, credentials, local paths, or code from irsa-ife.
