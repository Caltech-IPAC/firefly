// The Firefly chunk: everything in the library, with Firefly imported statically. Not an entry point of the package.
//
// Browser only. Importing this module evaluates Firefly, which needs `window`, `document` and friends, so it
// fails on a host app's server. The shell (`src/shell/load.js`) loads it with a dynamic import in the browser, and
// its stand-ins for components and functions take the real ones from it.

export * from '../index.js';
export * as tables from './tables/index.js';
export * as charts from './charts/index.js';
export * as images from './images/index.js';
export {setFireflyTheme} from './theme.js';
export {FireflyRoot} from 'firefly/ui/FireflyRoot.jsx';
