# Firefly Test Plan

## Application Overview

Firefly shows astronomy images, tables and charts that stay linked: selecting a table row highlights it on the image and in the chart. Users get data from archive searches, uploads or a URL, then work with it in the **Results** tab.

See [README.md](README.md) for the tags, what **Checked** means, and how to find things on the page.

### Start points

Paths are relative to the Firefly server, for example `http://localhost:8080`. `<server>` is that same address.

| Name | How to get there | What you should see |
|---|---|---|
| **WISE table** | `/firefly/?api=table&source=<server>/firefly/demo/WiseQuery.tbl&title=WiseQuery` | 80 rows, footprints on Coverage, a one-point chart |
| **2MASS table** | `/firefly/?api=table&source=<server>/firefly/demo/fp_2mass.fp_psc29179.tbl&title=2MASS` | 24 rows, points on Coverage, a scatter chart |
| **M31 image** | **Upload** tab, choose `src/firefly/test/python/data/wise-m31-3a-1.fits`, click **Load Image** | One image, Layers badge **2** |
| **M101 search** | `/firefly/?api=tap&service=https://irsa.ipac.caltech.edu/TAP&execute=true&adql=` followed by the URL-encoded query below | 50 rows, Coverage and a chart |

```sql
SELECT TOP 50 ra,dec,designation,w1mpro,w2mpro FROM allwise_p3as_psd
WHERE CONTAINS(POINT('ICRS',ra,dec),CIRCLE('ICRS',210.80227,54.34895,0.03))=1
```

## Test Scenarios

### 1. Charts

**Seed:** `tests/seed.spec.ts`

#### CHT-01 Renaming a trace updates every trace menu

`@pr` · Start: **WISE table** · Checked: as written

**Steps:**
1. Click **Chart options and tools**, choose **Overplot New Trace**, set X to `crval1` and Y to `crval2`, and click **OK**.
2. Click **Chart options and tools** again. Set **Name** to `centers` and click **Apply**. Leave the dialog open.

**Expected Results:**
- After step 1, a trace menu showing `trace 1` appears in the chart toolbar.
- After step 2, both the toolbar's trace menu and the dialog's **Choose Trace** show `centers`.

**Catches:** the menus kept the old name until another trace was picked.

#### CHT-02 Remove Active Trace names the chosen trace

`@pr` · Start: **WISE table** · Checked: in the app

**Steps:**
1. Do both steps of CHT-01.
2. In the dialog, choose **Remove Active Trace**.
3. Change **Choose Trace** to the first trace.

**Expected Results:**
- After step 2, the dialog asks "Remove centers (active trace) of the chart?"
- After step 3, the question names the first trace instead.

**Catches:** the wrong trace named just before a delete. This already worked; the test keeps it that way.

#### CHT-03 Chart dialogs keep opening after the options dialog

`@pr` · Start: **WISE table** · Checked: as written

**Steps:**
1. Click **Chart options and tools**, then **Close**.
2. On the chart toolbar, click **Save this chart**, then **Cancel**.
3. On the chart toolbar, click **Show/edit filters**.

**Expected Results:**
- Each dialog opens, and there are no uncaught errors in the console.

**Catches:** a crash in the scatter options that stopped every later dialog from opening.

#### CHT-04 Pinned charts switch between one chart and tiles

`@pr` · Start: **WISE table** · Checked: as written

**Steps:**
1. Click **Pin this chart**, go back to **Active Chart**, and click **Pin this chart** again.
2. Open **Pinned Charts**. The tab's badge reads 2.
3. Click **Show single chart**, then **Show all charts as tiles**.

**Expected Results:**
- **Show single chart** shows one chart, and that button is the pressed one.
- **Show all charts as tiles** shows two charts, and the pressed button switches.

**Catches:** the buttons did nothing, or the highlight stayed on the first one.

#### CHT-05 Deleting an expanded pinned chart

`@pr` · Start: **WISE table** · Checked: as written

**Steps:**
1. Pin two charts as in CHT-04 and open **Pinned Charts**.
2. Click **Expand this panel to take up a larger area** on the chart panel, then **Show single chart**.
3. Click **Delete this chart**.
4. Click **Close**.

**Expected Results:**
- After step 3, the other pinned chart shows, and the single/tiles buttons and the chart pager are gone.
- After step 4, the normal Results layout is back and the **Pinned Chart** badge reads 1.

**Catches:** the deleted chart stayed in the title and pager, and closing left the wrong layout.

#### CHT-06 An expanded chart's title follows a rename

`@pr` · Start: **WISE table** · Checked: as written

**Steps:**
1. Pin two charts, open **Pinned Charts**, expand the panel and click **Show single chart**.
2. Click **Chart options and tools**, open **Chart Options**, set **Chart title** to `Renamed`, click **Apply** and close the dialog.
3. Go to the next chart with the pager.

**Expected Results:**
- After step 2, the title at the top reads `Renamed`.
- After step 3, the title reads `WiseQuery`, and the pager names its neighbor `Renamed`.

**Catches:** the expanded view kept the old title.

#### CHT-07 Group By is remembered

`@pr` · Start: **WISE table** · Checked: as written

**Steps:**
1. Click **Chart options and tools**, set **Group by** to `band` and click **Apply**.
2. Close the dialog and open it again.

**Expected Results:**
- The chart's legend lists bands 1 to 4.
- The reopened dialog still shows `band`.

**Catches:** stale options in a reopened dialog. This already worked; the test keeps it that way.

#### CHT-08 Filters open for the active trace's table

`@archive` · Start: two uploaded spectrum tables · Checked: code only

**Steps:**
1. Upload two spectrum tables and pin each one's chart.
2. In **Pinned Charts**, click **Combine charts (that are pinned)**, tick the other chart and click **OK**.
3. Choose each trace in turn and click **Show/edit filters** after each.

**Expected Results:**
- The filter dialog is for the table the active trace came from.

**Catches:** filters always opened for the first table. Not seen failing. Could move to `@pr` if the Spitzer spectrum in `src/firefly/html/demo/` works here, uploaded twice.

### 2. Tables

**Seed:** `tests/seed.spec.ts`

#### TBL-01 The Advanced Filter mark follows the filter

`@pr` · Start: **2MASS table** · Checked: as written

**Steps:**
1. Click **Table Options** and open **Advanced Filter**.
2. Type `"j_m" < 14` and click **Apply**. Leave the dialog open.
3. Clear the text and click **Apply**.

**Expected Results:**
- After step 2, the table has 2 rows and the **Advanced Filter** tab gets a corner mark. Its tooltip starts with "Advanced filter applied."
- After step 3, the table has 24 rows and the mark is gone.

**Catches:** the mark only changed after the dialog was closed and reopened.

#### TBL-02 Column filters are listed in Advanced Filter

`@pr` · Start: **2MASS table** · Checked: in the app

**Steps:**
1. In the filter box under `j_m`, type `< 14` and press Enter.
2. Click **Table Options** and open **Advanced Filter**.
3. Open **Column Options**, clear the `j_m` filter, and go back to **Advanced Filter**.

**Expected Results:**
- After step 2, the column filter is listed and the label reads "Additional Constraints (SQL):".
- After step 3, the list is gone and the label reads "Constraints (SQL):".

**Catches:** a removed filter still being listed. This already worked; the test keeps it that way.

#### TBL-03 An added column can still be edited after a rename

`@pr` · Start: **2MASS table** · Checked: as written

**Steps:**
1. Click **Add a column**. Set **Name** to `jh` and **Expression** to `j_m - h_m`, and click **Add Column**.
2. Click **Table Options** and scroll to `jh`, the last row.
3. Click its pencil, change **Name** to `jh2` and click **Update**.

**Expected Results:**
- The options list and the table header both show `jh2`.
- `jh2` still has a pencil.

**Catches:** the pencil disappeared after a rename.

#### TBL-04 The table tab follows its layer's color

`@archive` · Start: two catalog searches at M101, 100″: AllWISE (`allwise_p3as_psd`) and 2MASS (`fp_psc`) · Checked: in the app

**Steps:**
1. On Coverage, open the Layers dialog (**Manipulate overlay display…**).
2. Change the color of the catalog whose table tab is showing.
3. Change it once more.

**Expected Results:**
- The square on that table's tab changes both times, without switching tabs.

**Catches:** the tab kept the old color.

#### TBL-05 Only one Data Help button

`@archive` · Start: IRSA Viewer, Data Collections, 2MASS Images, target `m81` · Checked: in the app

**Steps:**
1. Sort a column, filter and clear the filter, go to page 2 and back.
2. Expand the table and close it again.
3. Run a second search and switch between the two table tabs.

**Expected Results:**
- There is exactly one **Data Help** button after each step.

**Catches:** a toolbar button added again on each redraw. This never showed on screen; the test guards against it.

### 3. Layout and side menu

**Seed:** `tests/seed.spec.ts`

#### LAY-01 The layout picker matches the layout

`@pr` · Start: **WISE table** · Checked: as written

**Steps:**
1. Open the side menu (☰). Under **Results Layout**, pick the layout with only Coverage and Charts. The menu closes itself.
2. Open the menu again and read the picker.
3. Pick the layout with Coverage and Charts above Tables, and open the menu once more.

**Expected Results:**
- The table goes away in step 1 and comes back in step 3.
- The picker shows the current layout every time, and is never empty.

**Catches:** the picker stayed on the old layout and then went blank.

#### LAY-02 The side menu highlights the current tab

`@pr` · Start: **WISE table** · Checked: as written

**Steps:**
1. Open the side menu and close it.
2. Click **Images (SIAv2)**, and open the menu.
3. Close it, click **Results**, and open the menu.

**Expected Results:**
- The highlighted item is the current tab each time.

**Catches:** the highlight stuck on an earlier tab. This already worked; the test keeps it that way.

#### LAY-03 Result tabs come and go with the data

`@pr` · Start: **WISE table** · Checked: as written

**Steps:**
1. Click **Pin this chart**.
2. Click **Remove table** (the × on the table's tab).

**Expected Results:**
- After step 1, a **Pinned Chart** tab appears.
- After step 2, all the result tabs are gone and the start page shows.

**Catches:** leftover or missing tabs. This already worked; the test keeps it that way.

### 4. Images

**Seed:** `tests/seed.spec.ts`

#### IMG-01 The Layers badge counts layers

`@pr` · Start: **M31 image** · Checked: as written

**Steps:**
1. Open the Tools menu (**Tools drop down…**) and click **Add coordinate grid layer to the image**.
2. Do the same again to turn it off.

**Expected Results:**
- The Layers badge goes from 2 to 3, then back to 2, with no other click needed.

**Catches:** the badge only caught up after the Layers dialog was opened.

#### IMG-02 The grid keeps the chosen coordinates

`@pr` · Start: **M31 image** · Checked: in the app

**Steps:**
1. Turn on the coordinate grid and open the Layers dialog.
2. Change the grid's menu from "Equatorial J2000 HMS" to "Galactic".
3. Change it to "Ecliptic J2000".

**Expected Results:**
- The menu shows each choice as it is made.

**Catches:** the grid changed but the menu went back to its first value.

#### IMG-03 The distance tool keeps the chosen unit

`@pr` · Start: **M31 image** · Checked: in the app

**Steps:**
1. In the Tools menu, click **Select, then click and drag to measure a distance on the image**, and drag a line.
2. Open the Layers dialog. In the distance tool's **Unit** row, choose a different unit, then another.

**Expected Results:**
- The selected unit stays where it was put each time.

**Catches:** the label on the image changed but the selected unit went back.

#### IMG-04 Select Area shows that it is on

`@pr` · Start: **M31 image** · Checked: in the app

**Steps:**
1. Open **Select drop down…** and choose the rectangle.
2. Drag a box on the image.
3. Click the same button to turn it off.

**Expected Results:**
- The button changes to the chosen shape's icon while it is on, and changes back when it is off.

**Catches:** the button never looked turned on.

#### IMG-05 Deleting an image while Rotate is open

`@pr` · Start: **M31 image** · Checked: as written

**Steps:**
1. In the Tools menu, click **Rotate the image to any angle**.
2. With **Rotate Image** open, click **Remove Image**.
3. Click **Version Info** at the bottom of the page.

**Expected Results:**
- The Rotate dialog closes, the start page shows, and the version dialog opens.
- There are no uncaught errors.

**Catches:** a crash when the image went away, after which no dialog would open.

#### IMG-06 Expanded view: tiles, one image, scrolling

`@archive` · Start: SIAv2 search at M101, with three images pinned and expanded · Checked: in the app

**Steps:**
1. Switch between one image and tiles, and back to tiles.
2. Turn **Scroll Images** on, then off.
3. Switch to one image and use next and previous.

**Expected Results:**
- The highlighted button always matches the view.
- The switch reads "Scrolling 3 images" when on and "Scroll Images" when off.
- The image title and position change with each step.

**Catches:** Scroll Images turned on but never off, and the highlight didn't move.

#### IMG-07 The color lock acts on the active image

`@archive` · Start: a search showing both Coverage and a data product image · Checked: in the app

**Steps:**
1. Click Coverage, open **Color drop down…** and pop it out into its own dialog.
2. Click the data product image, then click the "Color, stretch & overlays…" lock.
3. Click Coverage.

**Expected Results:**
- After step 2, the lock's label flips between "locked" and "unlocked".
- After step 3, Coverage still has its original state.

**Catches:** the lock always changed the image that was active when the dialog opened.

#### IMG-08 The data product pager follows the page

`@archive` · Start: an SIAv2 search with more images than fit on one page, shown as tiles · Checked: in the app

**Steps:**
1. Click next twice, then previous, then first.

**Expected Results:**
- The page number reads 2, 3, 2, 1.

**Catches:** the page number stayed at 1, so First did nothing.

#### IMG-09 Data product view follows the row

`@archive` · Start: the TAP query below, on IRSA · Checked: in the app

```sql
SELECT TOP 20 * FROM ivoa.obscore WHERE obs_collection = 'euclid_DpdSirCombinedSpectra'
```

**Steps:**
1. Click the first row and open the **Data Product** tab.
2. Switch from **Spectrum** to **Table** and note the first non-zero values in the `SIGNAL` column.
3. Click a different row.

**Expected Results:**
- The `SIGNAL` values change to the new row's.
- The Table and Spectrum choices stay available and both follow the row.

**Catches:** data from an earlier row. This already worked; the test keeps it that way.

#### IMG-10 Coverage warning has its own title

`@archive` `@slow` · Start: the TAP query below, on IRSA · Checked: in the app

```sql
SELECT TOP 35000 obs_id, s_ra, s_dec, s_region FROM ivoa.obscore WHERE obs_collection = 'spherex_dr1'
```

**Steps:**
1. Hover over the warning icon on Coverage, then click it.

**Expected Results:**
- The tooltip starts with "Coverage warning for table:".
- The dialog's title is "Coverage Warnings".

**Catches:** a generic "Warnings" title. The warning needs more than 30,000 footprints.

### 5. Time series

Start: on `/firefly/ts.html`, upload a light curve and choose its mission. The repo has no light curve file yet. For now, use the result of a small `allwise_p3as_mep` search around RR Lyr, saved as an IPAC table, with mission **WISE/NEOWISE**. Move these to `@pr` once a small one is added.

**Seed:** `tests/seed.spec.ts`

#### TS-01 The period slider moves

`@archive` · Checked: in the app

**Steps:**
1. Click **Period Finder...**.
2. Drag the period slider.
3. Type a different period in **Enter manually**.
4. Change the period's minimum and maximum.

**Expected Results:**
- The slider and the typed value always agree, and the slider's range follows step 4.
- The time and value column names are shown.

**Catches:** the slider was frozen at its first position.

#### TS-02 The image toolbar follows its settings

`@archive` · Checked: in the app

**Steps:**
1. Change **Image Count** to 3, then 5.
2. Turn **Target Match** off and on.
3. Sort the table by a column, then sort it the other way.

**Expected Results:**
- The number of images and the selected count both change.
- The switch follows each click.
- The toolbar reads "Sorted by column: …" with ascending, then descending.

**Catches:** the images changed but all three controls kept their first values.

### 6. Searches

**Seed:** `tests/seed.spec.ts`

#### SRCH-01 Add and remove your own TAP service

`@archive` · Start: **Tables (TAP)** tab with clean browser storage · Checked: in the app

The added address is fake on purpose; an error about loading its tables is expected.

**Steps:**
1. Turn on **Enter my URL**, type `https://example.org/tap` and press Enter.
2. Add `https://example.org/tap2` the same way.
3. In the service list, delete the one that isn't selected.
4. Delete the selected one.
5. Reload the page.

**Expected Results:**
- Each service is selected and listed as soon as it is added, first as "User Entered", then "User Entered - 1".
- Step 3 leaves the selection alone.
- Step 4 leaves "Select a TAP Service".
- After step 5, neither service is back, and no built-in service is listed twice.

**Catches:** changes to the list only showed after a reload. Repeat for **Images (SIAv2)**, and for the LSDB panel at `/firefly/?api=lsdb&enable=true`.

#### SRCH-02 Constraint panels go in and out of the query

`@archive` · Start: **Tables (TAP)**, IRSA, table `ivoa.obscore` · Checked: in the app

Run once for each panel: **Location**, **Object ID**, **Observation Type and Source**, **Timing** and **Spectral Coverage**.

**Steps:**
1. Fill in the panel and click **Populate and edit ADQL**.
2. Go back, uncheck the panel, and populate again.
3. Check it and populate once more.

**Expected Results:**
- Typing in an unchecked panel checks it.
- The constraint is in the query, then gone, then back.
- There is no "Maximum update depth" error in the console.

**Catches:** the query kept an earlier state of the panel.

#### SRCH-03 Only checked panels are validated

`@archive` · Start: as SRCH-02 · Checked: in the app

**Steps:**
1. Enter a valid position. In **Timing**, enter a value that isn't valid.
2. Uncheck **Timing** and search.
3. Go back and check **Timing**.

**Expected Results:**
- The search in step 2 runs.
- In step 3 the **Timing** header shows the error.

**Catches:** a hidden error blocking the search, or a real one being missed.

#### SRCH-04 Timing switches between its two modes

`@archive` · Start: as SRCH-02 · Checked: in the app

**Steps:**
1. In **Timing**, choose "Completed in the Last…", enter a value, and populate the ADQL.
2. Go back, choose "Overlapping specified range", enter a range, and populate again.

**Expected Results:**
- The inputs change with the mode.
- The time part of the query matches the mode on screen.

**Catches:** inputs or query left over from the other mode.

#### SRCH-05 Switch between one position and an uploaded list

`@archive` · Start: **Tables (TAP)**, IRSA, table `allwise_p3as_psd` · Checked: in the app

**Steps:**
1. Search around `m101`.
2. Go back, switch to multi-object, upload a small table with `ra` and `dec` columns, and search.
3. Go back, change the radius, and search again.
4. Switch back to a single position and search.

**Expected Results:**
- Steps 2 and 3 both use the uploaded table.
- Step 4 doesn't mention the upload in its query.

**Catches:** the upload was lost when another field changed.

#### SRCH-06 A search from a URL runs once, with every constraint

`@archive` · Start: the **M101 search** URL · Checked: as written

**Steps:**
1. Open the URL.

**Expected Results:**
- The search runs without a click and gives one table with 50 rows.
- Every constraint in the URL is in the query.

**Catches:** the automatic search ran with values from before the form was filled in.

## Known issues, not covered above

These were seen while testing and are not fixed. If a test runs into one, mark it with `test.fixme()` rather than expecting the wrong result.

| Where | What happens |
|---|---|
| Time series | Opening `ts.html` with `?api=lc&…&execute=true` shows the upload form but never loads the data. |
| Catalog search | The **Active Chart** tab can be empty after an IRSA catalog search. |
| Job Monitor | A table loaded from a finished job has no color square on its tab. |
| Charts | Drawing a selection box while a heatmap trace is active switches to another trace. |
| LSDB panel | **Enter my URL** goes away after the last service is deleted. |

## Good next scenarios

- **Pan by table row** in the image center menu should be on only while a table is loaded. In the main viewer other updates hide the bug; it was reproduced on `slate.html` by removing a table.
- `src/firefly/html/test/` has pages that test the JavaScript API by eye, with "expected" next to "actual". Each is close to a ready-made scenario.
- The **Side-By-Side** / **As Tabs** button for pinned charts had the same kind of bug, but the main viewer doesn't show it. It needs an app or API page that does.
- Not covered yet: saving and downloading, region files, extracting from an image, HiPS search, workspace, and Job Monitor.
