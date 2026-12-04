# Firefly Release Notes

- You can find Firefly builds and the notes for running Firefly on the [Docker Page](https://hub.docker.com/r/ipac/firefly).
- See Firefly Docker guidelines [here](firefly-docker.md).
- To Access current (unstable) development—(Version _next_, unreleased) 
  - use docker tag: `nightly`
  - [Notes on the next version](next-release-details.md)

---

## Version 2026.4
- 2026.4.2 — (Dec 4, 2026), _Docker tag_: `2026.4.2`, `2026.4`, `latest`
- 2026.4.1 — (Nov 19, 2026), _Docker tag_: `2026.4.1`
- 2026.4.0 — (Nov 4, 2026), _Docker tag_: `2026.4.0`

This release adds HiPS data extraction, direct download of job results from the Job Monitor, more accurate HiPS rendering near the poles,
redesigned table tooltips, and many bug fixes.

#### General Features
- HiPS: extraction from HiPS with underlying FITS — cube (drill), line, and point — Firefly-1960 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2049))
- HiPS: improved accuracy around the poles — Firefly-2122 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2050))
- Job Monitor: direct download of job results, including multiple results — Firefly-2032 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2048))
- Job Monitor: show the job title in the Job Info popup — Firefly-2125 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2051))
- DataLink: send fixed-value service descriptor parameters (needed for Euclid DR1) — IRSA-8038 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2047))
- Charts: spectral lines: x-axis no longer stretches to fit spectral lines outside the data range — Firefly-2117 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2040))
- Tables: redesigned column tooltips — Firefly-2119 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2042))

#### Infrastructure Updates
- ESLint: added a PR lint workflow and initial config — Firefly-2112 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2028))
- ESLint: fixed identified errors — Firefly-2110 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2029)), Firefly-2100 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2024))
- Added AGENTS.md and a skills directory for AI coding agents — ([PR](https://github.com/Caltech-IPAC/firefly/pull/2043))
- Expanded unit test coverage (multiple PRs)

#### Bug Fixes
- Fixed: Firefly overly dependent on CDS MOC/HiPS service — Firefly-2148 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2053))
- Fixed: sensitive information (credentials) printed in server logs — Firefly-2157 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2058))
- Fixed: SPHEREx image sets identified incorrectly on pages after the first — Firefly-2149 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2057))
- Fixed: Euclid app freezing when switching back to a DR1 Stacked Frames tab, and search-by-ID jobs not loading — Firefly-2153, Firefly-2154 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2056))
- Fixed: multi-chart views freezing the app when plotting spectral lines — Firefly-2155 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2055))
- Fixed: charts not showing for table/chart IDs containing a period — Firefly-2076 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2054))
- Fixed: tooltips duplicating or overlapping on scroll or focus change — Firefly-2119 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2042))
- Fixed: copying cells from tables in Firefox — Firefly-453 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2052))
- Fixed: VOTable with a `.fits` extension recognized incorrectly on Linux — IRSA-8042 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2041))
- Fixed: reverse axis not working when axis limits are set — Firefly-2103 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2036))
- Fixed: grammar and spelling errors in messages — Firefly-2095 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2035))

### _Patches 2026.4_

#### 2026.4.2
- Downloads: new `downloadFileNameTemplate` option can name downloaded files without changing product titles — Firefly-2132 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2071))
- SIAv2: calibration level be set from default values supplied by the service — Firefly-2197 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2076))
- Fixed: download file names wrong when a template column is non-string (e.g. `ra`) or a cell is blank — Firefly-2132 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2071))
- Fixed: IPAC tables: columns with no declared type are now typed from the first data row — Firefly-2182 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2070))
- Fixed: FITS tables: reader not recognizing "byte" type — ([PR](https://github.com/Caltech-IPAC/firefly/pull/2069))
- Fixed: TAP Object ID Search put quotes around numeric IDs for numeric ID columns — Firefly-2187 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2075))
- Fixed: DataLink: a DL single row whose data downloaded showed "No data available" instead of the download options — Firefly-2197 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2076))

#### 2026.4.1
- HiPS: HiPS grid can now be turned on and off from a drop-down, like the coordinate grid — Firefly-2175 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2065))
- FITS Images: Updated nom.tam.fits to 1.23.1 — Firefly-2174 ([commit](https://github.com/Caltech-IPAC/firefly/commit/539c44fdb7076e9170e75a432da35b059403dee0))
- MOC: changed the depth at which auto mode switches to outline only (6 to 7), better for large MOCs such as Euclid DR1 coverage — ([commit](https://github.com/Caltech-IPAC/firefly/commit/a2aef60c674f8cc649f2e64fe6fd7936f69d16e2))
- Charts: added Euclid primary and additional spectral line lists, and a help link in the Spectral Lines popup — Firefly-2163, Firefly-2170 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2067))
- Docker, standalone: run Java with `-XX:-UseBASE64Intrinsics`; standalone now uses Java 21.0.13  (for CVE-2026-114938/"Java4Shell" hack) — Firefly-2184 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2068))
- Admin: Java runtime version added to `admin/status` — ([commit](https://github.com/Caltech-IPAC/firefly/commit/a6b7d931dfc899e34f42c6ed797c93294ec97551))
- Fixed: TAP: an expired capabilities failure causes the next service to show an error — Firefly-2167 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2059))
- Fixed: TAP forgetting that position search was turned off — Firefly-2164 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2061))
- Fixed: Result tabs slowly shifting and losing the drop-down — Firefly-2165 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2060))
- Fixed: MultiProduct view hits exception in grid table row mode — Firefly-2159 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2062))
- Fixed: HiPS search screen not measuring distances — Firefly-2151 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2063))
- Fixed: possibly wrong mask overlay on first load, and color swatch missing for drill extractions — Firefly-2173, Firefly-2168 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2064))
- Fixed: spectrum extraction choosing the wrong uncertainty column when an HDU has no EXTNAME — Firefly-2140 ([commit](https://github.com/Caltech-IPAC/firefly/commit/65f212c2a29af7690411988d5c12cb2a0511edb6))
- Fixed: coverage HiPS in `firefly.html` now set with an `ivo://` ID — ([commit](https://github.com/Caltech-IPAC/firefly/commit/c9e191690bbc80b6ae6fae4be8a94f838cbbdd5a))
- Fixed: TAP Object ID Search keeping the previous table's Object ID column when switching tables — Firefly-2166 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2067))

##### _Pull Requests in this Release_

- [All Bug Fixes](https://github.com/caltech-ipac/firefly/pulls?q=is%3apr+milestone%3a2026.4+label%3abug)
- [All PRs](https://github.com/caltech-ipac/firefly/pulls?q=is%3apr++milestone%3a2026.4+)

---

## Version 2026.3
- 2026.3.3 — (Oct 21, 2026), _Docker tag_: `2026.3.3`, `2026.3`
- 2026.3.2 — (Oct 20, 2026), _Docker tag_: `2026.3.2`
- 2026.3.1 — (Oct 8, 2026), _Docker tag_: `2026.3.1`
- 2026.3.0 — (Sept 25, 2026), _Docker tag_: `2026.3.0`

This release moves the standalone installation out of beta, adds spectral line plotting and color grouping by column to Charts,
and includes FITS compression reading fixes.

#### General Features
- Firefly standalone is out of beta — Firefly-2099 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2013))
- HiPS: handling underlying FITS — Firefly-2058 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2002))
- Charts: color grouping based on column value — Firefly-2006 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1992)), Firefly-2094 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2003))
- Charts: spectral line plotting — Firefly-2066 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2015)), Firefly-1971 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1985))
- Tables: query optimization — Firefly-2059 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1982))
- Tables: improve CSV, TSV table reading, better recognizes data — Firefly-2108 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2020))
- Multiple nom.tam.fits updates and related bug fixes — Firefly-2006, Firefly-2074 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1992)), ([nom-tam-fits releases](https://github.com/nom-tam-fits/nom-tam-fits/releases/))
- DCE: support for MOC configuration — Firefly-2024 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1995))
- UWS: improved recognition of ipac:MultiSpectrum format — IRSA-7890 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1991))
- Downloads: Improve downloading system — Firefly-2064 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2023))
- HiPS: rendering HiPS more accurately — Firefly-2020 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2022))


#### Infrastructure Updates
- Docker, K8s deployments: Refactor cleanup.sh to improve configuration and maintainability — Firefly-2077 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2014))

#### Bug Fixes
- Fixed: Use Image Search (ObsTAP) toggle not turning off — Firefly-2072 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1999))
- Fixed: Statistics dialog fails to come up when selected region contains only NaNs — Firefly-2079 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1997))
- Fixed: bug in reading tables with TZERO — Firefly-2048 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1994))
- Fixed: better handling of VOTable errors — Firefly-2091 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2021))
- Fixed: Charts: dialog fails to load values on certain tables — Firefly-2107 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2019))
- Fixed: Column coordinate guesser is not using UCDs — Firefly-2118 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2018))
- Fixed: Table header scroll bug — Firefly-1259 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2017))
- Fixed: bug expanding charts from Multi-product Viewer — Firefly-2101 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2012))
- Fixed: Time series — period field is a required input field, drag/drop broken — Firefly-2080 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2007))
- Fixed: disable contextual font ligatures — Firefly-2057 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2001))


### _Patches 2026.3_

#### 2026.3.3
- Fixed: Conflicts in HiPS cache — Firefly-2146 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2046))

#### 2026.3.2
- Docker, K8s deployments: more advanced cleanup script ([Documentation in script](https://github.com/Caltech-IPAC/firefly/blob/dev/docker/cleanup.sh)) — Firefly-2143 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2044), [PR](https://github.com/Caltech-IPAC/firefly/pull/2045))
  - now supports an optional maximum size for the work area and the shared work area (`CLEANUP_WORKAREA_MAX`, `CLEANUP_SHARED_MAX`, as a size or a percentage of the filesystem)
  - replicas now take turns cleaning the shared work area

#### 2026.3.1
- Fixed: Spectral lines app config not propagating — Firefly-2066 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2026))
- Fixed: tab navigation skipping to MathJax labels in spectrum options — IRSA-7359 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2025))
- Fixed: Pinned charts no showing — Firefly-2102 ([commit](https://github.com/Caltech-IPAC/firefly/commit/f08cd43d084280dd45650a574518bc049e7d21a0))
- Fixed: Spectrophotometry Prepare Download bug — Firefly-2127 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2037))
- Fixed: missing help icons for multiple tabbed tables — Firefly-1508 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2034))
- Fixed: Email notification not sent when background job completes — Firefly-2082 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2033))
- Fixed: Wavelength tooltip issue in charts — Firefly-2044 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2032))
- Fixed: SPHEREx "optional target name required" bug — Firefly-2029 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2031))
- Fixed: Standalone: use a non-OpenSSL version of Redis — Firefly-2137 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2039))
- Updated text of HiPS extraction and periodogram warnings — Firefly-2123 ([PR](https://github.com/Caltech-IPAC/firefly/pull/2030))

##### _Pull Requests in this Release_

- [All Bug Fixes](https://github.com/caltech-ipac/firefly/pulls?q=is%3apr+milestone%3a2026.3+label%3abug)
- [All PRs](https://github.com/caltech-ipac/firefly/pulls?q=is%3apr++milestone%3a2026.3+)


---

## Version 2026.2
- 2026.2.1 — (Aug 4, 2026), _Docker tag_: `2026.2.1`, `2026.2`
- 2026.2.0 — (July 22, 2026), _Docker tag_: `2026.2.0`

This stability release includes numerous bug fixes and introduces the first end-user installable version of Firefly (in beta).

#### General Features
- Updated Standalone Firefly application landing page — Firefly-1981 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1959))
- Change default menus and tabs for standalone Firefly application — Firefly-2028 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1967))
- Added support for end-user installation of Firefly (in beta) — Firefly-1980 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1962))
- URL API: added SIA support and cleaned up of `hipsPanel` command — Firefly-2026 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1973))
- Fits Images: Give an error or sometimes silently skip an unsupported 4d+ HDU — Firefly-2049 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1976))
- MOC: Added support for MOC 2.0, with `ORDERING=NUNIQ` — Firefly-2049 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1976))
- Tables: Optimize FITS table reading performance — Firefly-2049 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1976))
- Tables: improve slow loading of wide tables — Firefly-1746 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1980))


#### Infrastructure Updates
- Improved application security and configuration hardening — Firefly-1864 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1955))
- Upgraded react split pane — Firefly-1854 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1957))


#### Bug Fixes
- Improve duckdb memory usage — Firefly-2017 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1960))
- Fixed: WCS Match so east-right images align correctly — Firefly-2055 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1978))
- Fixed: GPU array overflow and optimized color lookup performance — Firefly-2056 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1979))
- MultiProductViewer: Multi Bug fixes found in Rubin testing — Firefly-2062 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1983))

### _Patches 2026.2_
#### 2026.2.1
- Fixed: Update nom.tam.fits (1.22.2) to fixed a decompression issue — Firefly-2071 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1989))
- Fixed: Ensure only single local result file are used — Firefly-2070 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1988))
- Fixed: table init scrolling half line off — Firefly-2065 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1987))
- Fixed: product not showing obs_title — ([commit](https://github.com/Caltech-IPAC/firefly/commit/a017d1f5fff41b37d60c19c246700e64db454d2d))
- Fixed: overwrite an empty directory in the HiPS cache — ([commit](https://github.com/Caltech-IPAC/firefly/commit/6fbb9334fc3fabf8faecaa105a49a23c8b1f963d))


##### _Pull Requests in this Release_

- [All Bug Fixes](https://github.com/caltech-ipac/firefly/pulls?q=is%3apr+milestone%3a2026.2+label%3abug)
- [All PRs](https://github.com/caltech-ipac/firefly/pulls?q=is%3apr++milestone%3a2026.2+)

---

## Version 2026.1
- 2026.1.5 — (June 23, 2026), _docker tag_: `2026.1.5`, `2026.1`,
- 2026.1.4 — (June 17, 2026), _docker tag_: `2026.1.4`
- 2026.1.3 — (June 11, 2026), _docker tag_: `2026.1.3`
- 2026.1.2 — (May 26, 2026), _docker tag_: `2026.1.2`
- 2026.1.1 — (May 20, 2026), _docker tag_: `2026.1.1`
- 2026.1.0 — (May 7, 2026), _docker tag_: `2026.1.0`

This release includes Alert viewer, significant image and HiPS updates, alpha ASDF file support,
background monitor and UWS improvements, major infrastructure updates, a new drawing layer, and many bug fixes.

#### General Features

- Alert Viewer (Rubin only so far) — Firefly-1935 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1916), [PR](https://github.com/Caltech-IPAC/firefly/pull/1917)), Firefly-1964 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1934), [PR](https://github.com/Caltech-IPAC/firefly/pull/1939)), Firefly-1997 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1943)), Firefly-2003 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1947))
- Improved Firefly on iPad and iPhone — Firefly-1947 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1913))
- New box mode for Search Select tool (currently only used with SPHEREx) — Firefly-1942 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1925))

#### Images and HiPS

- Use new WebGPU when available to process images or HiPS — Firefly-1897 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1890))
- Images: Optimized tile generation, transfer, and memory usage — Firefly-1926 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1900)), Firefly-1949 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1918))
- Images: Support mask cubes — Firefly-1921 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1897))
- Images: Support Rubin v2 mask header format — Firefly-1974 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1932))
- Images: ASDF files (alpha support) — Firefly-1931 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1905)), Firefly-1963 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1926))
- HiPS: Add Ecliptic coordinate system — Firefly-1973 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1929))
- Add legend support — Firefly-1924 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1920))

#### Background Monitor & UWS

- Background Monitor: Move `pct_complete` to `progress` under `uws:jobInfo` — Firefly-1770 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1912))
- Background Monitor: Handle non-table results — Firefly-1919 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1907))
- Background Monitor: Fixed dark mode/light mode bug — IRSA-7544 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1902))
- Background Monitor: small UI improvements — IRSA-7687 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1944))
- UWS Client: Allow `errorSummary` to exist even when the phase is not `ERROR` — IRSA-7589 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1914))
- UWS Client: Apply destruction time for job cleanup and update job retention policy — Firefly-1830 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1898))
- UWS Client: Fixed handling of ZIP encoding — Firefly-1976 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1931))

#### Infrastructure Updates

- Added GitHub Actions to build and publish to GHCR — Firefly-1951 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1915))
- Added GitHub Actions to build Helm charts — Firefly-1966 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1927))
- Security: Upgraded Java packages and fixed high and critical CVEs — Firefly-1982 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1942))
- `firefly_client` integration: Added version endpoint for validation — Firefly-1931 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1936))
- Use `MessagePack` for Redis storage — Firefly-1925 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1901))
- Improved detection of Firefly running in AWS — Firefly-1975 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1930))

#### Bug Fixes

- Fixed MultiProductViewer: improved handling of calibration files — IRSA-7247 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1909))
- Fixed MultiProductViewer: improved titling — Firefly-1936 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1909))
- Fixed MultiProductViewer: cutout UI rounding error — Firefly-1995 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1941))
- Fixed TAP: VizieR uploads now work — Firefly-1978 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1935))
- Fixed Tables: column resizing after multiple sorts — Firefly-1945 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1924))
- Fixed Tables: not able to filter some access_url columns — Firefly-2002 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1949))
- Fixed Chart: heatmap plotting failure with `bigint` data — Firefly-1959 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1921))
- Fixed Images: parsing of certain target types causing crashes; improved parsing — Firefly-1996 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1941))
- Fixed Images: mask should be read as long not float — Firefly-1999 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1944))
- Fixed Images: network issue: certain Rubin images not loading — Firefly-1946 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1911))
- Fixed `firefly_client` integration: functions did not switch to Results tab when another tab was selected — Firefly-1833 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1906))
- Fixed non-datalink service descriptor parsing; ZTF light curves not displaying — Firefly-1978 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1935))
- Fixed precision handling for SizeInputField — IRSA-7653 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1928))
- Fixed URL parsing for some legacy formats — Firefly-1958 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1923))
- Fixed failed circular websocket reconnection attempts — Firefly-1990 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1946))
- Fixed Upload panel should not show a column checked filter — Firefly-1977 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1948))

### _Patches 2026.1_
#### 2026.1.5
- Fixed DCE SIA upload: collection was not passed in certain cases  ([commit](https://github.com/Caltech-IPAC/firefly/commit/e4ab5d4b1dfdf82b5ff7db6c760bcb4d40301def))
- Fixed regression error, `MP_` style mask plane layer display — Firefly-2026 ([commit](https://github.com/Caltech-IPAC/firefly/commit/aa95f3c4a8b40bfcb0cd1c2eb228426a5998a932))
#### 2026.1.4
- Support for cross-origin session affinity cookies — Firefly-2038 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1971))
- Prevent runaway websocket connections — Firefly-2045 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1972))
- Fixed regression error target panel parsing with two word coordinate sys  ([commit](https://github.com/Caltech-IPAC/firefly/commit/c48df775afd3469e8c5b5b74178e00b2e4b80501))
#### 2026.1.3
- Webgpu disabled for linux, use webgl instead — Firefly-2037 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1968))
- Fixed properly initialize jobs, distinguishing between — Firefly-2007 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1966))
- Fixed tap area coordinates not populated in "Search Area: image or visible" mode ([commit](https://github.com/Caltech-IPAC/firefly/commit/81b21c2bf69223e156791f649c77c3517a50a4d1))
- When UWS job fails, display (i) icon — Firefly-2012 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1964))
- Alert viewer user feedback updates — Firefly-2031 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1969))
#### 2026.1.2
- Fixed Prepare Download button sometimes not appearing  — Firefly-2023 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1965))
#### 2026.1.1
- Fixed coverage overlays: color and naming issues — Firefly-2015 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1963))
- Fixed fix embed panel collapse bug — Firefly-2009 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1958))
- Fixed SizeInputField not getting correct props — IRSA-7677 ([PR](https://github.com/Caltech-IPAC/firefly/pull/1957))
- Removed -XX:+UseZGC; may be the cause of oomkill— ([commit](https://github.com/Caltech-IPAC/firefly/commit/4f67324df8e66bf45bedde463a82089606d4d6af))

##### _Pull Requests in this Release_

- [All Bug Fixes](https://github.com/caltech-ipac/firefly/pulls?q=is%3apr+milestone%3a2026.1+label%3abug)
- [All PRs](https://github.com/caltech-ipac/firefly/pulls?q=is%3apr++milestone%3a2026.1+)

---

# Older Release notes 2019 - 2024
- [2025](old-release-notes/older-release-notes-2025.md)
- [2024](old-release-notes/older-release-notes-2024.md)
- [2023](old-release-notes/older-release-notes-2023.md)
- [2022](old-release-notes/older-release-notes-2022.md)
- [2019-2021](old-release-notes/older-release-notes-2019-2021.md)
