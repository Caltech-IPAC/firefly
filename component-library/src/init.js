import { firefly } from 'firefly/Firefly.js';
import { dispatchOnAppReady } from 'firefly/core/AppDataCntlr.js';
import { setRootURL } from 'firefly/util/WebUtil.js';

const DEFAULT_SERVER_URL = 'http://localhost:8080/firefly/';

let started;        // the page's one startup promise
let startedUrl;     // the server URL it was started with, resolved

/**
 * Starts Firefly in the browser. The package root's `initFirefly()` and `<FireflyProvider>` (`src/shell/load.js`)
 * call this after the browser has loaded the Firefly chunk.
 *
 * Firefly starts once per page: every call returns the same promise. It resolves when Firefly is ready, and rejects
 * if the connection to the server fails, with an Error whose `cause` is what Firefly reported. A failed startup
 * cannot be retried without reloading the page. A later call with another server URL logs a warning and is ignored.
 *
 * @param {object}  [options]
 * @param {string}  [options.serverUrl]    URL of the Firefly server. Defaults to http://localhost:8080/firefly/.
 *                                         It can be a path on the page's own site, such as `/firefly/`.
 * @param {object}  [options.appOptions]   Additional app options passed to Firefly's store.
 * @returns {Promise<void>}
 */
export function initFirefly({ serverUrl = DEFAULT_SERVER_URL, appOptions = {} } = {}) {
    if (typeof window === 'undefined') return Promise.resolve();
    // Firefly builds other addresses from this one (the help link, the websocket) and needs it absolute,
    // so a path such as `/firefly/` is resolved against the page's address.
    const rootUrl = new URL(serverUrl, window.location.href).href;
    if (started) {
        if (withSlash(rootUrl) !== withSlash(startedUrl)) {
            console.warn(`Firefly was already started with the server ${startedUrl}; ${rootUrl} is ignored. ` +
                'A page connects to one Firefly server.');
        }
        return started;
    }
    startedUrl = rootUrl;
    started = (async () => {
        setRootURL(rootUrl);
        try {
            await firefly.bootstrap({}, { serverUrl: rootUrl, ...appOptions, embedded: true });
        } catch (cause) {
            // Firefly rejects with whatever its websocket reported, usually a DOM Event with no message.
            throw new Error(`Could not connect to the Firefly server at ${rootUrl}`, { cause });
        }
        await new Promise((resolve) => dispatchOnAppReady(() => resolve()));
    })();
    return started;
}

// Firefly adds the trailing slash itself (setRootURL), so `/firefly` and `/firefly/` are the same server.
const withSlash = (url) => url.endsWith('/') ? url : url + '/';
