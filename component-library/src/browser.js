// The real Firefly components and functions, in one bundle that the browser downloads when Firefly is first needed.
//
// Host apps do not import this file. They import the placeholders in `src/shell/`, which have the same names
// (`DataTable`, `dispatchTableSearch`). `loadFirefly()` in `src/shell/load.js` downloads this bundle, and each
// placeholder then uses the real component or function from it.
//
// It must load only in a browser: Firefly needs `window` and `document` as soon as it is imported, so importing this
// file on a host app's server fails.

export * from '../index.js';
export * as tables from './tables/index.js';
export * as charts from './charts/index.js';
export * as images from './images/index.js';
export {setFireflyTheme} from './theme.js';
export {FireflyRoot} from 'firefly/ui/FireflyRoot.jsx';
