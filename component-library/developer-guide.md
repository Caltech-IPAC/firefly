# Developer Guide

This document covers the internal design of the Firefly Component Library and special cases that required non-obvious solutions.

---

## Architecture

### Repository layout

The component library lives inside the main Firefly monorepo at `component-library/`. It depends directly on Firefly source files under `src/firefly/js/` rather than maintaining copies.

```
firefly/
  src/firefly/js/       # Firefly source, shared with main app
  component-library/
    src/                # Library-specific wrappers and entry points
      entry/            # What a host app imports: FireflyProvider, initFirefly, a stand-in per component and
                        # per function that needs a running Firefly, and the functions that do not. Runs on a server.
      browser.js        # The Firefly chunk: everything, with Firefly imported statically. Runs only in a browser.
      charts/
      images/
      tables/
      theme.js          # Sets Firefly's theme from FireflyProvider's props
      init.js           # initFirefly() implementation
    stories/            # Storybook stories
    index.js            # Core exports (inputs, FieldGroup, initFirefly), re-exported by browser.js
    vite.config.js      # Build config
    .storybook/         # Storybook config
    build.gradle        # Gradle tasks for this subproject
```

### Subpath packages

The library is published with four entry points (`src/entry/`), plus the stylesheet (`/styles`). Firefly itself is not an
entry point: it is the chunk built from `src/browser.js`, which the entry points load in the browser.

| Subpath | Entry file | Contents |
|---|---|---|
| `@ipac/firefly-components` | `src/entry/index.js` | `FireflyProvider`, `useFirefly`, `initFirefly`, stand-ins for the inputs and FieldGroup, the validators, `validateFieldGroup`, `getFieldGroupResults` |
| `.../tables` | `src/entry/tables.js` | Stand-ins for `DataTable`, `TableGroup`; `makeFileRequest`, `makeTblRequest`, `dispatchTableSearch`, `dispatchTableAddLocal`, `getTblById`, `getColumnIdx`, `getColumnValues`, `onTableLoaded` |
| `.../charts` | `src/entry/charts.js` | Stand-ins for `ChartPanel`, `ScatterChart`, `HistogramChart` |
| `.../images` | `src/entry/images.js` | Stand-ins for `ImagePlot`, `Coverage`; `WebPlotRequest` |

Each of these files lists its exports by name, so the package's API is what the four of them say.

### Entry points and browser.js

Firefly cannot be imported on a server: it needs `window` and `document`. A server-rendering host (Next.js) imports its pages on the server first, so nothing in `src/entry/` imports Firefly statically.

- `FireflyProvider` (`src/entry/FireflyProvider.jsx`) and the root's `initFirefly()` both call `loadFirefly()` (`src/entry/load.js`), which loads `browser.js` with a dynamic `import()` in the browser and then starts Firefly through `initFirefly()` in `src/init.js`. That function is the one guard that starts Firefly once per page; a later call with another server URL gets a warning there.
- A stand-in for a component, made by `lazyComponent()`, renders the provider's `fallback` until Firefly has started, then the real component from the loaded module, inside a `FireflyRoot`.
- A stand-in for a function, made by `lazyFunction()` (`src/entry/load.js`), throws until Firefly has started, then calls the real function from the loaded module.
- A function that needs no running Firefly, such as a request builder or a validator, is exported by the entry point itself. Its module, and everything that module imports, ends up in the host app's first download and runs on the host's server, so it must not import Firefly's store, MUI, React components or anything that touches `window` when it loads. `makeFileRequest` and `makeTblRequest` live in `src/firefly/js/tables/TableRequestBuilders.js` for this reason: it imports only lodash. After changing such a function, build the library and check the entry points' chunks (below).
- A new component needs two things: the real component exported from its area's `index.js`, and a one-line stand-in in the matching `src/entry/` file. The stand-in's last argument says how the component is laid out: `'panel'` fills the size the host gives it, the default takes its own size.
- A new function that needs a running Firefly also needs two things: the real function exported from its area's `index.js` (or the root `index.js`), and a one-line `lazyFunction()` stand-in in the matching `src/entry/` file.
- Functions run in the browser's code, which in Next.js means client components. Every built file is marked `'use client'`, so in a React Server Component a function imported from the library is only a reference and cannot be called.

Storybook does not use the entry points. Stories import from `src/` directly, and `.storybook/preview.jsx` calls `initFirefly()` in `beforeAll` and renders each story in a `FireflyRoot`.

### Theme

Everything Firefly draws is inside a `FireflyRoot` (`src/firefly/js/ui/FireflyRoot.jsx`): the Firefly application, its dialogs and expanded view, and each component of this library. It renders one element with Firefly's theme, font, text color and background.

- `FireflyRoot` takes the theme from Firefly's app options, `theme.customized` and `theme.colorMode`, and follows changes to them. `FireflyProvider` sets both from its `theme` and `colorScheme` props (`src/theme.js`).
- `initFirefly()` sets the app option `embedded`. `FireflyRoot` then passes MUI its own names for everything a theme writes on the page: `--firefly-*` CSS variables, the `data-firefly-color-scheme` attribute and the `firefly-*` storage keys. It also leaves the page's font size alone. Firefly source must therefore read the theme (`theme.vars.palette...`, or `sx` tokens) and never name a `--joy-*` variable.
- The library build bundles its own copy of MUI and Emotion. React passes a theme down to every MUI component inside it, so with a shared copy a host app's MUI components placed inside Firefly's would get Firefly's theme, and could crash.
- `scopeGlobalCss` (`vite.config.js`) limits Firefly's `global.css` to the `FireflyRoot` element.

### Inputs

Store-connected inputs (`ValidationField`, `TargetPanel`, `ListBoxInputField`, `AutoCompleteInput`, etc.) use `useFieldGroupConnector` and require both Firefly to have started and a parent `FieldGroup` component to provide the group context.

---

## Development setup

### Prerequisites

- Node.js v26 and yarn installed
- Firefly monorepo cloned
- Gradle (for build tasks that inject global properties)

### Install dependencies

```bash
./gradlew componentLibrary:installDeps
```

Dependencies are installed automatically before any build task, so this step is rarely needed explicitly.

---

## Modes

### 1. Storybook dev server

```bash
./gradlew componentLibrary:dev
```

Starts a live-reload dev server at `http://localhost:6006`. Stories load directly from Firefly source files — no `dist/` build step is needed. Changes to source files or stories are reflected immediately.

Global properties (browser version targets, build env, etc.) from `config/app.config` are injected automatically via Gradle.

---

### 2. Static Storybook build

```bash
./gradlew componentLibrary:buildStories
```

Produces a fully self-contained static site in `build/war/component-library/` inside the `:firefly` subproject. To include it in the Firefly WAR file:

```bash
./gradlew firefly:warAll
```

This runs the full build: `componentLibrary:buildStories` → `war` → `buildJsDoc` → `onlinehelp`.

---

### 3. Library build

```bash
./gradlew componentLibrary:buildLib
```

Compiles the library into `component-library/dist/` with both ES module (`*.js`) and CommonJS (`*.cjs`) outputs, one small file per entry point (`index`, `tables`, `charts`, `images`), small chunks they share (the provider, lodash, and the modules of the functions that need no running Firefly, such as the request builders and the validators; Rollup names these chunks after one of the modules in each, and the name can change from one build to the next), and two large chunks, Firefly (`browser`) and Plotly. Every file starts with a `'use client'` banner, so a Next.js host treats the components as client components. This is what gets published to npm.

Both builds of each entry point, `.js` and `.cjs`, must load in plain Node, and must load only the small chunks statically. For that reason lodash is bundled, not external: Node cannot take named imports from a CommonJS package such as lodash. Firefly's source and the library's own find lodash in two `node_modules` folders, so `resolve.dedupe` in `vite.config.js` makes them share one copy. Any other external package that an entry point's chunk imports by name must be an ES module.

---

### 4. Pack for local testing

```bash
./gradlew componentLibrary:pack
```

Builds the library then produces a tarball at `build/firefly-components-v<version>.tgz`. Use it to test the built package in a consuming project without publishing:

```bash
# in the consuming project
yarn add /absolute/path/to/build/firefly-components-v<version>.tgz
```

This is the only way to exercise `FireflyProvider` and the entry points: Storybook imports from `src/` and skips both. Check a change to `src/entry/` in a host app that server-renders (Next.js) and has React StrictMode on.

> **Yarn cache gotcha.** Yarn caches `.tgz` installs by version number. If you rebuild and repack without bumping the version in `package.json`, consumers will silently get the cached copy. Either bump the version before repacking, or clear the cache first:
> ```bash
> yarn cache clean @ipac/firefly-components
> yarn add /path/to/package.tgz
> ```

---

### 5. Publish to registry

```bash
./gradlew componentLibrary:publishLib
```

Builds the library then publishes to the npm registry in one step. `yarn pack` is not needed before publishing.

---

## Global properties and Gradle

The `vite.config.js` reads build-time constants (browser version targets, `BUILD_ENV`, etc.) from environment variables injected by Gradle. These originate from `config/app.config` and are forwarded as `FF___`-prefixed env vars by Gradle's `NODE` task.

`vite.config.js` collects them via `getGradleProps()` and merges them into `__PROPS__` with hardcoded defaults as fallback:

```js
__PROPS__: {
    MIN_SAFARI_VERSION: '17',   // default — overridden by FF___MIN_SAFARI_VERSION if set
    ...getGradleProps(),
}
```

When running `yarn storybook` or `yarn build` directly (without Gradle), the hardcoded defaults apply. When running via `./gradlew componentLibrary:dev` or `componentLibrary:buildLib`, values from `app.config` override the defaults.

---

## Storybook: source mode

Storybook loads directly from Firefly source files rather than from the built `dist/` bundle. This avoids the 9+ MB monolith bundle that would otherwise be loaded for every story.

The `viteFinal` config in `.storybook/main.js` sets up aliases so that bare `firefly/...` imports resolve into `src/firefly/js/`:

```js
resolve: {
    alias: {
        firefly: `${root}/src/firefly/js`,
        html:    `${root}/src/firefly/html`,
        ...
    },
}
```

### TDZ (Temporal Dead Zone) crash in dist mode

A TDZ crash appears as a `ReferenceError: Cannot access 'X' before initialization` at runtime after `yarn build`. It is a Rollup bundling artifact caused by circular imports. Rollup statically concatenates modules into a single file and must pick an evaluation order. When two modules depend on each other, one is always evaluated first, and the other's `const` or `let` bindings are in the TDZ at that point.

Native ES modules use live bindings and defer resolution until the binding is actually accessed, so the crash only appears in the built bundle, not in Storybook source mode.

**How to fix it:**

1. Find the binding named in the error message.
2. Identify which file declares it and which files import it, forming the cycle.
3. Extract that binding (typically a constant, enum, or type) into a new file that has no imports from the circular chain.
4. Update all affected files to import from the new file instead.

A constants file has no imports of its own, so it cannot be part of any cycle. Rollup can always evaluate it before anything else, guaranteeing its values are initialized before any other module reads them.

---

## Why Vite instead of webpack

The main Firefly application is built with webpack. The component library uses Vite instead for three reasons.

**Library build mode.** Vite's `build.lib` configuration is designed specifically for publishing npm packages. It produces clean ES module and CJS outputs, handles multiple entry points (subpath packages) naturally, and marks peer dependencies as external without extra configuration. The existing Firefly webpack config is tuned for application bundling: it inlines everything, outputs a single chunk, and has no concept of library consumers. Adapting it to produce a proper publishable library with multiple entry points would require significant rework.

**Storybook performance.** `@storybook/react-vite` serves stories through Vite's native ES module dev server. Each story loads only its own imports on demand, so the dev server starts immediately and individual stories load in milliseconds. A webpack-based Storybook must build an upfront bundle before any story can render, which in this codebase produces a 9+ MB bundle.

**Inline Web Worker.** Firefly loads one of its workers using webpack's `worker-loader` import convention. Vite handles the equivalent case natively via the `?worker&inline` query suffix. A small transform plugin in `vite.config.js` rewrites the webpack-style import to the Vite form, keeping the Firefly source unchanged while making the worker work correctly in the library build.

---

## Story conventions

Each story should satisfy three requirements.

### 1. Docs with parameter descriptions and example code

The global `DocsPage` in `.storybook/preview.jsx` renders a `<Source />` block on the Docs tab. This block requires `docs.source.code` to be set in the story's `parameters`, otherwise the entire Docs page fails to render.

Define `EXAMPLE_CODE` at module level and wire it into `parameters`:

```js
const EXAMPLE_CODE = `\
import { ValidationField, FieldGroup } from '@ipac/firefly-components';

() => (
    <FieldGroup groupKey='my-form'>
        <ValidationField fieldKey='email' label='Email' ... />
    </FieldGroup>
)`;

export default {
    ...
    parameters: {
        docs: { source: { code: EXAMPLE_CODE } },
    },
};
```

`EXAMPLE_CODE` is documentation, not story code, so it may live at module level.

Write `EXAMPLE_CODE` the way a host app would: import only what the package's entry points export (`src/entry/`), each from its own entry point, e.g. `makeFileRequest` from `@ipac/firefly-components/tables`. Call a function that needs a running Firefly, such as `dispatchTableSearch`, only once `ready` from `useFirefly()` is true. The story itself imports from `src/`, where Firefly has already started.

### 2. Code tab that shows complete, runnable code

Storybook's Code tab renders the source of the story function itself. Do not define shared module-level variables (option arrays, URLs, helper functions) and reference them from multiple stories. Inline everything inside each story so the Code tab shows a complete, runnable example without requiring the reader to find shared state elsewhere in the file.

### 3. Disable Controls and Actions when not applicable

Most stories in this library do not use Storybook's auto-generated Controls or Actions panels. Disable them explicitly so the tabs do not appear and confuse readers:

```js
parameters: {
    controls: { disable: true },
    actions:  { disable: true },
},
```

---

### `FieldGroup` decorator with unique `groupKey`

Store-connected input stories wrap each story in a `FieldGroup`. Use `ctx.id` as the `groupKey` so that each story gets its own isolated Redux state, even when multiple stories are rendered on the same docs page:

```jsx
decorators: [
    (Story, ctx) => (
        <FieldGroup groupKey={ctx.id}>
            <Story />
        </FieldGroup>
    ),
],
```
