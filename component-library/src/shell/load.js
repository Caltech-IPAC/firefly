/**
 * Loads and starts Firefly in the browser.
 *
 * The shell entry points must stay importable on a host app's server, where Firefly cannot run, so nothing in
 * `src/shell/` imports Firefly statically. The browser fetches the Firefly chunk (`src/browser.js`) through the
 * dynamic import below, the first time a FireflyProvider mounts or the host app calls `initFirefly()`.
 * `initFirefly()` in `src/init.js` makes sure Firefly starts only once per page.
 */

let loaded;         // the Firefly module, once it has started

/**
 * @param {object} p
 * @param {string} [p.serverUrl]   URL of the Firefly server
 * @param {object} [p.appOptions]  Firefly app options
 * @returns {Promise<object>} resolves with the Firefly module (`src/browser.js`) once Firefly has started
 */
export async function loadFirefly({serverUrl, appOptions} = {}) {
    const firefly = await import('../browser.js');
    await firefly.initFirefly({serverUrl, appOptions});
    loaded = firefly;
    return firefly;
}

/** @returns {object|undefined} the Firefly module if it has already started on this page */
export const getLoadedFirefly = () => loaded;

/**
 * Starts Firefly in the browser, for code that does not render a `<FireflyProvider>`: scripts, non-React pages, or
 * a React app that needs Firefly before the provider mounts. Every call on the page shares one startup; a
 * `<FireflyProvider>` rendered later uses the Firefly started here, and its `serverUrl` should be the same.
 *
 * On a host app's server it resolves at once and does nothing.
 *
 * @param {object} [p]
 * @param {string} [p.serverUrl]   URL of the Firefly server. Defaults to http://localhost:8080/firefly/.
 * @param {object} [p.appOptions]  Firefly app options, read once at startup.
 * @returns {Promise<void>} resolves when Firefly has started; rejects if it cannot connect to the server.
 */
export async function initFirefly({serverUrl, appOptions} = {}) {
    if (typeof window === 'undefined') return;
    await loadFirefly({serverUrl, appOptions});
}

/**
 * Makes the shell's stand-in for one Firefly function that needs a running Firefly.
 *
 * @param {string} name
 * @param {(firefly: object) => Function} getFunction  returns the real function from the Firefly module
 * @returns {Function} calls the real function and returns its result; throws if Firefly has not started yet
 */
export function lazyFunction(name, getFunction) {
    return (...args) => {
        if (!loaded) {
            throw new Error(`${name}() needs Firefly, which has not started yet. Call it once \`ready\` from ` +
                'useFirefly() is true, or after initFirefly() has resolved.');
        }
        return getFunction(loaded)(...args);
    };
}
