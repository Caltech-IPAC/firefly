# irsa-ife Apps Test Plan

## Application Overview

The irsa-ife apps are built on Firefly. Each adds its own search forms, and some add their own results tools. Tables, charts and images are Firefly's own, so [firefly-test-plan.md](firefly-test-plan.md) covers those. This plan covers what each app adds.

See [README.md](README.md) for the tags and what **Checked** means. Everything here needs live archive data, so nothing is tagged `@pr`.

## Test Scenarios

### 1. Euclid

**Seed:** `tests/seed.spec.ts`

#### EUC-01 The search summary shows the uploaded table

`@archive` · Start: Euclid, **Inspect Q1 Objects** · Checked: in the app

Upload this as `upload-test.csv`:

```
ra,dec
269.73,66.02
269.80,66.05
269.90,66.10
```

**Steps:**
1. Choose **Multi-object** and upload the file.
2. Search, so that the form collapses to its summary.

**Expected Results:**
- The summary reads "Multi-object: 3 rows in 'upload-test.csv'".

**Catches:** the summary read "NIL".

#### EUC-02 Draw an area more than once

`@archive` · Start: Euclid, **Inspect Q1 Objects** · Checked: in the app

**Steps:**
1. Click **Draw Area Selection** and drag a circle on the form's sky view.
2. Run a search and click an image in **Results**.
3. Go back to the form, click **Draw Area Selection** and drag another circle.

**Expected Results:**
- The position and radius fill in from the circle both times.

**Catches:** the drawing tool attaching to the results image instead of the form. This already worked; the test keeps it that way.

### 2. SPHEREx

**Seed:** `tests/seed.spec.ts`

#### SPX-01 The search summary follows the form

`@archive` · Start: SPHEREx, **Spectral Image Search** · Checked: in the app

**Steps:**
1. Search with one position, and read the collapsed summary.
2. Open the form, change the position, and search again.
3. Repeat with an uploaded list of positions.

**Expected Results:**
- The summary always describes the search that was just run.

**Catches:** the summary kept an earlier search.

#### SPX-02 The cutout strip follows sorting and size

`@archive` `@slow` · Start: SPHEREx **Spectrophotometry Tool**, target `156.09324554 -41.64466099`, one or two detectors only · Checked: in the app

The search waits in a queue. Choosing one or two detectors keeps it small, but five or more rows are needed to fill the strip.

**Steps:**
1. In the photometry table, sort by `lambda`, then sort again.
2. On the cutout strip, click the cutout size button and choose **Show Full Image**.
3. Click the button again and choose **Show Cutout**.
4. Change the size and click **Update Cutout**.

**Expected Results:**
- The strip reads "Sorted by column: lambda ascending", then "descending", with nothing after it.
- The button reads "Off" for full images, then the size, then the new size.

**Catches:** the images changed but the note and the button didn't.

## Coverage checklist

One basic scenario per search is a good first goal: open the form, run a small search, and check that rows, an image and a chart appear. A tick means a scenario above covers that search.

| App | Its own searches | Shared searches |
|---|---|---|
| Euclid | [x] Inspect Q1 Objects<br>[ ] Q1 Images<br>[ ] Search by ID | [ ] IRSA Catalogs, [ ] VO TAP, [ ] NED, [ ] Upload, [ ] VO search |
| SPHEREx | [x] Spectral Image Search<br>[ ] Mosaic Tool<br>[x] Spectrophotometry Tool | [ ] IRSA Catalogs, [ ] VO TAP, [ ] NED, [ ] Upload, [ ] VO search |
| IRSA Viewer | [ ] Images<br>[x] Data Collections (TBL-05) | [ ] Catalogs, [ ] VO TAP, [ ] NED, [ ] Multi-archive searches, [ ] Upload |
| Finder Chart | [ ] Its own search | [ ] Catalogs, [ ] VO TAP, [ ] NED, [ ] Upload |
| Spitzer Heritage Archive | [ ] Its own search<br>[ ] Data Collections | [ ] Catalogs, [ ] VO TAP, [ ] NED, [ ] Upload |
| SOFIA | [ ] Its own search | [ ] Catalogs, [ ] VO TAP, [ ] NED, [ ] Upload |
| WISE | [ ] Its own search | [ ] Catalogs, [ ] VO TAP, [ ] NED, [ ] Upload |
| ZTF | [ ] Its own search | [ ] Catalogs, [ ] VO TAP, [ ] NED, [ ] Upload |

The shared searches use the same Firefly code in every app. Test each fully in one app, and only check that it opens in the others.

## Known issues, not covered above

| Where | What happens |
|---|---|
| SPHEREx cutout strip | "Center on this position" in the cutout size dialog moves the image that was active when the dialog opened, not the one active now. |
| SPHEREx image search | A URL with `execute=true` can search before the position is filled in. |
