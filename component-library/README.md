# Firefly Component Library

A React component library for astronomical data visualization, built on
[Firefly](https://github.com/Caltech-IPAC/firefly), the web visualization
framework from [Caltech/IPAC](https://www.ipac.caltech.edu/).

The library provides ready-to-use components for displaying catalog tables, 
interactive charts, and astronomical imagery, including FITS and HiPS sky images, 
that integrate with a running Firefly server.

---

## How it works

Firefly is an application, and these components are views onto it. They do not each hold their own state
the way the components of a typical library do. Three facts follow from that, and they explain most of what
is on this page:

- **One Firefly per page.** `FireflyProvider` starts a single Firefly application in the browser, with one
  store and one connection to one Firefly server. It starts once and cannot be restarted or pointed at
  another server without reloading the page. No component renders until that connection is made.
- **The data lives in Firefly, not in the component.** A table, chart or image is an entry in Firefly's store
  under an ID such as `tbl_id`. A component shows that entry. Code can load, change or remove the entry
  without going through the component, and the entry can outlive the component.
- **IDs are shared by the whole page.** Two components given the same `tbl_id` show the same table: its rows,
  sort, filters, selection and highlighted row. A chart follows a table the same way, by its `tbl_id`. (`Coverage`
  follows a table group instead.) It also means an ID used twice by accident is one table,
  not two.

---

## Installation

```bash
yarn add @ipac/firefly-components
```

### Peer dependencies

The host app provides these packages:

```bash
yarn add "react@^19.0.0" "react-dom@^19.0.0"
```

Firefly's UI is built with MUI (Joy UI). The library includes its own copy, so your app does not install MUI for it. If
your app uses MUI itself, any version works.

---

## Setup

Import the library's stylesheet once, and wrap the part of your app that uses Firefly components in
**`FireflyProvider`**:

```jsx
import { FireflyProvider } from '@ipac/firefly-components';
import '@ipac/firefly-components/styles';

<FireflyProvider serverUrl='https://your-firefly-server/firefly/'>
    <App />
</FireflyProvider>
```

The provider starts Firefly once per page: it downloads the Firefly code in the browser, connects to the
Firefly server, and gives Firefly's components their theme. There is nothing to `await` and nothing else to
wrap. Each Firefly component shows the provider's `fallback` until Firefly has started. If startup fails, or a
Firefly component throws, that component shows `errorFallback` and your app keeps running.

| Prop | Purpose |
|---|---|
| `serverUrl` | URL of the Firefly server. A page connects to one server. |
| `appOptions` | Firefly app options, read once at startup. To set the theme, use the `theme` and `colorScheme` props: the provider overrides `appOptions.theme`. |
| `theme` | Joy UI theme options, merged onto Firefly's own theme (see [Theme](#theme)). |
| `colorScheme` | `'light'` (default), `'dark'` or `'system'`. |
| `fallback` | Shown by each Firefly component until Firefly has started. Default: nothing. |
| `errorFallback` | `(error) => node`, shown in place of a Firefly component that cannot start or draw. Default: a short message. |

### The Firefly server

The `serverUrl` is the base URL of a running
[Firefly server](https://github.com/Caltech-IPAC/firefly). The server is
responsible for:

- Fetching and processing FITS image tiles
- Running catalog queries (IRSA, TAP, VO services)
- Computing chart data (histograms, scatter aggregation)
- Handling large table uploads and filters

| Environment | Typical URL |
|---|---|
| Local development | `http://localhost:8080/firefly/` |
| Shared dev server | `https://dev.server.example.edu/firefly/` |
| Production | `https://prod.server.example.edu/firefly/` |
| Behind your own site's proxy | `/firefly/` |

The trailing slash is optional. A path such as `/firefly/` is taken from the page's own site. The default
(if you omit `serverUrl`) is `http://localhost:8080/firefly/`.

### Theme

With no theme props, Firefly's components use Firefly's own theme. Your app does not wrap anything in a
`CssVarsProvider` for them.

```jsx
const theme = { colorSchemes: { dark: { palette: { primary: { solidBg: '#7b1fa2' } } } } };

<FireflyProvider serverUrl={url} colorScheme='dark' theme={theme}>
```

- `theme` takes [Joy UI theme options](https://mui.com/joy-ui/customization/approaches/). They are merged onto
  Firefly's theme, so you override only what you want to change. Define the object outside your component, or
  memoize it: each new object themes Firefly again.
- `theme` and `colorScheme` can change while the app runs; Firefly's components, dialogs and expanded view follow them.
- Every Firefly component paints Firefly's background. To show yours through it, set the theme's
  `palette.background.body` to `'transparent'`.
- `sx` on a table, chart or image sizes and places it in your layout. `sx` on an input styles the input. `sx` must
  be an object.
- The theme styles Firefly's components only. If your app uses MUI, your own components keep your theme, even inside a
  Firefly component such as a table's toolbar.

**If your app has its own Joy UI theme,** Firefly does not pick it up by itself, because the library has its own copy of
MUI. To give Firefly the same look, pass the same options to both:

```jsx
const myTheme = { colorSchemes: { light: { palette: { primary: { solidBg: '#7b1fa2' } } } } };
const joyTheme = extendTheme(myTheme);

<CssVarsProvider theme={joyTheme}>
    <FireflyProvider serverUrl={url} theme={myTheme}>
        <App />
    </FireflyProvider>
</CssVarsProvider>
```

Pass `FireflyProvider` the plain options, not the result of `extendTheme`. Its light or dark setting is separate from
your app's: set it with `colorScheme`.

### Server-rendered apps (Next.js)

Import the library the ordinary way, in server or client components. The entry points `@ipac/firefly-components`,
`/tables`, `/charts` and `/images` import nothing that needs a browser, so importing them on your server is safe.
Firefly itself is downloaded in the browser when a `FireflyProvider` first mounts.

Every file of the library is marked `'use client'`. A server component can render the library's components, but it
cannot call its functions: in a React Server Component, a function imported from a `'use client'` module is only a
reference. Call Firefly's functions in the code of client components. Client components also render on your server
first, and there the functions that need no running Firefly (below) work as they do in the browser.

### Firefly's functions

Import Firefly's functions from the same entry points as the components:

```jsx
import { DataTable, makeFileRequest, dispatchTableSearch } from '@ipac/firefly-components/tables';
```

There are two kinds:

- **Functions that need no running Firefly**: the request builders (`makeFileRequest`, `makeTblRequest`,
  `WebPlotRequest`) and the validators (`emailValidator` and the others). Call them anywhere, also while rendering.
- **Functions that need a running Firefly**, such as `dispatchTableSearch` and `getTblById`. Called before Firefly has
  started, they throw an error that says so. In a component, call them once `ready` from `useFirefly()` is true:

```jsx
import { useEffect } from 'react';
import { useFirefly } from '@ipac/firefly-components';
import { TableGroup, makeFileRequest, dispatchTableSearch } from '@ipac/firefly-components/tables';

function Results({ url }) {
    const { ready } = useFirefly();     // also `error`, if Firefly could not start
    useEffect(() => {
        if (ready) dispatchTableSearch(makeFileRequest('Results', url, null, { tbl_id: 'results' }));
    }, [ready, url]);
    return <TableGroup sx={{ height: 400 }}/>;
}
```

Give a request a `tbl_id` when you build it while rendering. Without one, each call makes a new ID, and a `DataTable`
given a new ID loads the table again.

### Forms

Inputs such as `ValidationField` and `TargetPanel` keep their values in Firefly, under the `groupKey` of the `FieldGroup`
around them. Read the values when the user submits: `validateFieldGroup` checks the fields and waits for a target name
that is still being looked up, then `getFieldGroupResults` returns the values by `fieldKey`.
An empty field is valid unless its `initialState` has `nullAllowed: false`.

```jsx
import { FieldGroup, ValidationField, TargetPanel, floatValidator,
         validateFieldGroup, getFieldGroupResults } from '@ipac/firefly-components';

function SearchForm({ onSearch }) {
    const submit = async () => {
        if (!await validateFieldGroup('search')) return;        // the fields that are not valid say why
        const { radius, target } = getFieldGroupResults('search');
        onSearch({ radius: Number(radius), target });           // target: 'ra;dec;EQ_J2000;...'
    };
    return (
        <FieldGroup groupKey='search'>
            <ValidationField fieldKey='radius' label='Radius'
                             initialState={{ value: '1', validator: floatValidator(0, 10, 'Radius'), nullAllowed: false }}/>
            <TargetPanel fieldKey='target' initialState={{ nullAllowed: false }}/>
            <button onClick={submit}>Search</button>
        </FieldGroup>
    );
}
```

### Without React

Scripts and non-React pages start Firefly with `initFirefly`, and then call Firefly's functions:

```js
import { initFirefly } from '@ipac/firefly-components';
import { dispatchTableSearch, makeFileRequest } from '@ipac/firefly-components/tables';

await initFirefly({ serverUrl: 'https://your-firefly-server/firefly/' });

dispatchTableSearch(makeFileRequest('WISE', url, null, { tbl_id: 'wise' }));
```

`initFirefly` downloads Firefly in the browser and starts it. It resolves when Firefly is ready, and rejects if it
cannot connect to the server. On a server it does nothing. A React app can call it too, to start Firefly before a
`FireflyProvider` mounts; the provider then uses the Firefly already started, so give both the same `serverUrl`.
Firefly starts once per page: a later `initFirefly` or provider with another `serverUrl` logs a warning and is ignored.

To show a table on the page you still need React: these are React components.

---

## Available components and functions

**`@ipac/firefly-components`** has `FireflyProvider`, form inputs and field group components. Functions:
`useFirefly`, `initFirefly`, the validators `emailValidator`, `urlValidator`, `intValidator`, `floatValidator`,
`dateValidator`, `textValidator` and `NotBlank`, and, needing a running Firefly, `validateFieldGroup` and
`getFieldGroupResults` (see [Forms](#forms)).

**`@ipac/firefly-components/tables`** has `DataTable` (one table) and `TableGroup` (several tables as tabs).
Functions: `makeFileRequest` and `makeTblRequest`, and, needing a running Firefly, `dispatchTableSearch`,
`dispatchTableAddLocal`, `getTblById`, `getColumnIdx`, `getColumnValues` and `onTableLoaded`.

**`@ipac/firefly-components/charts`** has `ChartPanel`, `ScatterChart` and `HistogramChart`, which draw from
table data.

**`@ipac/firefly-components/images`** has `ImagePlot` (FITS images) and `Coverage` (a sky view of
where a table's rows are), and `WebPlotRequest`, which builds an image request.

```js
import { FireflyProvider }                  from '@ipac/firefly-components';
import { DataTable, makeFileRequest }       from '@ipac/firefly-components/tables';
import { HistogramChart }                   from '@ipac/firefly-components/charts';
import { ImagePlot, WebPlotRequest }        from '@ipac/firefly-components/images';
```

---

## Try it locally

This walks through creating a minimal React app that renders three linked components: 
a survey map (HiPS) viewer on the left, a scatter chart on the right, and a catalog table at the bottom, 
all driven by the same WISE dataset.

### 1. Clone Firefly

```bash
git clone https://github.com/Caltech-IPAC/firefly.git
cd firefly
```

### 2. Run a Firefly server

Build Firefly and deploy it to your local Tomcat:

```bash
./gradlew :firefly:buildAndDeploy
```

Check that `http://localhost:8080/firefly/` opens.

### 3. Pack the library

```bash
./gradlew componentLibrary:pack
```

This writes `build/firefly-components-v<version>.tgz`.

### 4. Create the app

Create it next to the `firefly` folder, not inside it:

```bash
cd ..
yarn create vite test-firefly-comp-lib --template react
cd test-firefly-comp-lib
```

### 5. Install the library

```bash
yarn add ../firefly/build/firefly-components-v<version>.tgz
```

### 6. Set up the entry point

Replace `src/main.jsx`:

```jsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { FireflyProvider } from '@ipac/firefly-components';
import '@ipac/firefly-components/styles';
import { App } from './App';

ReactDOM.createRoot(document.getElementById('root')).render(
    <FireflyProvider serverUrl='http://localhost:8080/firefly/' fallback={<p>Loading Firefly…</p>}>
        <App />
    </FireflyProvider>
);
```

### 7. Create the welcome page

Create `src/App.jsx`:

```jsx
import React from 'react';
import {DataTable, makeFileRequest} from '@ipac/firefly-components/tables';
import {ScatterChart} from '@ipac/firefly-components/charts';
import {Coverage} from '@ipac/firefly-components/images';

const TABLE_URL = 'https://web.ipac.caltech.edu/staff/roby/demo/WiseDemoTable.tbl';
const TBL_ID = 'wise-demo';

export function App() {
    // A request builder needs no running Firefly, so the request can be built while rendering.
    const request = makeFileRequest('WISE Table', TABLE_URL, null, {tbl_id: TBL_ID});

    return (
        <div style={{display: 'flex', flexDirection: 'column', height: '100vh', padding: 8, gap: 8}}>
            <h2 style={{margin: 0}}>Firefly Component Library Demo</h2>
            <div style={{display: 'flex', gap: 8, flex: 1, minHeight: 0}}>
                <Coverage sx={{flex: 1}}/>
                <ScatterChart tbl_id={TBL_ID} x_axis='crval1' y_axis='crval2' sx={{flex: 1}}/>
            </div>
            <DataTable source={request} sx={{flex: '0 0 280px'}}/>
        </div>
    );
}
```

Selecting or filtering rows in the table highlights the corresponding points in the scatter chart,
because the chart is given the table's `tbl_id`. The coverage image marks the same rows, because the table is
in the group `'main'`.

### 8. Run it

```bash
yarn dev
```

Open `http://localhost:5173`.

