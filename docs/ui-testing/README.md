# UI testing

**Status: planning.** No UI tests run yet. This folder holds test scenarios written so they can be turned into automated tests later.

**Goal:** every pull request runs a browser test suite over Firefly and the IRSA apps built on it, so a broken search, table, chart or image tool is caught before merge.

| File | What it holds |
|---|---|
| [firefly-test-plan.md](firefly-test-plan.md) | Scenarios for Firefly itself |
| [irsa-ife-test-plan.md](irsa-ife-test-plan.md) | Scenarios for the irsa-ife apps, plus a checklist of the searches in each app that still need one |

The first scenarios come from FIREFLY-1970 (turning on React Compiler), where hand testing found bugs that lint and Jest didn't. They are a starting point, not full coverage.

## Adding a scenario

When you fix a UI bug or add something users can see, add a scenario in the same pull request. No test code is needed yet.

- **With Claude Code:** run `/ui-test-scenario` on your branch, or say what to cover, for example `/ui-test-scenario the Layers badge didn't update`. It drafts the scenario, tries it if your local build is running, and shows you the result. The instructions are in `.agents/skills/ui-test-scenario/`.
- **By hand:** copy the template below into the right plan file, under the matching group, with the next free ID.

```markdown
#### TBL-09 Short name of the behavior

`@pr` · Start: **WISE table** · Checked: as written

Optional: one or two lines of setup or data the steps need.

**Steps:**
1. Click **Table Options**.
2. ...

**Expected Results:**
- What the user sees, in exact words where possible.

**Catches:** what went wrong, in one line.
```

- **ID:** never reuse or renumber one that is on `dev`. If two pull requests pick the same ID, the second to merge changes its own. Put it in the test title so a failing test leads back here.
- **Tag:** `@pr` if it needs only files in this repo, `@archive` if it needs a live search. Add `@slow` if it waits in a job queue.
- **Checked** says how far the scenario has been proven:
  - `as written`: these exact steps were run in the app.
  - `in the app`: the behavior was checked by hand, but with other data or slightly different steps.
  - `code only`: found by reading code, never reproduced on screen.
- **Catches:** `as written` only means the steps work in the fixed app, not that they would fail without the fix. If nobody has seen them fail, end this line with "Not seen failing."
- **Names:** for an icon button, use its tooltip, cut short with "…" if it is long. For anything with visible text, use that text.

### Steps that hide a bug

Many of these bugs showed the right value first and then never updated. A step that redraws that part of the page refreshes the value, and the test passes even with the bug.

- **Change something twice**, so the second change has to update a value already on screen.
- **Avoid these between the change and the check**, unless they are what you are testing: reloading, switching tabs, opening **Upload** or another search, changing the layout, and closing and reopening a dialog.

The scenarios from FIREFLY-1970 were partly rewritten to use small files, and most of the new steps were run only in the fixed app. When automating one, check once that it fails without the fix.

## Recommended tool: Playwright

[Playwright](https://playwright.dev) drives a real browser.

- It waits for elements to be ready, which suits an app where results arrive at different times.
- It can upload files, so tests can start from small files in the repo instead of an archive search.
- When a test fails in CI, it can save a trace: screenshots, network calls and console output for each step.
- Its [test agents](https://playwright.dev/docs/test-agents) turn a Markdown plan into test code, and work with Claude Code. The plans here follow the format those agents read.

Jest stays the right place for logic and single components. Use a UI test when the bug only shows up in the running app.

## How it could run

| Tag | Data | When it runs |
|---|---|---|
| `@pr` | Files already in this repo | Every pull request; must pass to merge |
| `@archive` | Live searches against IRSA and other archives | Nightly, or on demand |
| `@slow` | Searches that wait in a job queue | On demand |

Archive searches stay out of the pull request run because an archive outage would block unrelated work. Playwright can fake browser requests, but here the Firefly **server** contacts the archives, so faking them in the browser doesn't replace a real search.

For a pull request, a new job next to the ones in `.github/workflows/test.yml` would start the `firefly` service from `compose.yml`, run the `@pr` tests, and upload the report. A repo admin then marks that job as a required check in the branch rules.

## How developers share it

1. **The plans and tests live in Git.** Everyone gets them with the code, and they change in the same pull request as the feature.
2. **A required GitHub check will enforce them** once it is set up, whether or not the developer uses Claude.
3. **A Claude skill helps people add scenarios, but doesn't enforce anything.** See [Adding a scenario](#adding-a-scenario).

irsa-ife is a separate private repo, so testing a Firefly change against its apps needs a workflow that can access both repos and build irsa-ife with that Firefly branch.

## Finding things on the page

- **Buttons:** most toolbar buttons take their accessible name from their tooltip, so `getByRole('button', {name: 'Pin this chart'})` works. Tooltips are therefore part of the tests: changing one can break a test.
- **Menu items and top tabs** with a tooltip are named by it too, not by their visible text. **Pan by table row** is "Center coverage or pinned images position of the highlighted row". **Tables (TAP)** is "General TAP search for any TAP server".
- **On/off state:** `aria-pressed` is correct for **Show single chart** and **Show all charts as tiles**. It is *not* correct for the image layer buttons, such as the coordinate grid: they stay `false` and only change color.
- **Images and charts:** images are drawn on a canvas, so tests can't read them. Check the text around them: badges, titles, legends, table rows. Charts are Plotly; count `.js-plotly-plot` elements or read their titles. Keep screenshot comparisons to a few.

## Before the first test

- [ ] Give names to the buttons that have none, including the ☰ menu button, the side menu's close button and the legend's **More…**.
- [ ] Make `aria-pressed` follow the on/off state in `SimpleLayerOnOffButton`.
- [ ] Add a small light curve file. For spectra, try `src/firefly/html/demo/SPITZER_S5_3539456_01_merge.tbl` first.
- [ ] Start each test with clean browser storage. Grid coordinates, distance units and user-entered services are remembered.
- [ ] Fail a test on uncaught errors and on "Maximum update depth" in the console. Review existing console errors first; there are some today.
- [ ] Block or ignore the sky background under Coverage. It comes from an outside server.

## Suggested order

1. Set up Playwright and one test, `TBL-01`, running locally.
2. Automate the other `@pr` scenarios.
3. Add the CI job, and make it required once it has been stable for a while.
4. Add the `@archive` scenarios as a nightly run.
5. Repeat for the irsa-ife apps, starting with one search per app.

Playwright's setup command for Claude Code is `npx playwright init-agents --loop=claude`. It expects plans in a `specs/` folder, so either move these files there or point the agents here.

## Still to decide

- Which repo runs the irsa-ife tests, and how it gets access to the other one.
- Whether irsa-ife's plan should move to that repo.
- Who looks at nightly failures.
