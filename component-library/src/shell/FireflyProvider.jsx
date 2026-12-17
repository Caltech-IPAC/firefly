import React, {Component, createContext, useContext, useEffect, useLayoutEffect, useMemo, useState} from 'react';
import {getLoadedFirefly, loadFirefly} from './load.js';

const FireflyContext = createContext(null);

const panelSx = {flexGrow: 0, width: 1, minWidth: 0, minHeight: 0};
const inlineSx = {flexGrow: 0, height: 'auto'};

/**
 * Connects the app to a Firefly server. Render it once, around every Firefly component.
 *
 * It is safe to render on a host app's server: Firefly itself is fetched and started in the browser, after the
 * provider mounts. Children always render. Until Firefly has started, each Firefly component inside shows
 * `fallback`; a `FieldGroup` shows it in place of everything inside the group. If startup fails, or a Firefly
 * component throws, that component shows `errorFallback(error)`; the host app keeps running.
 *
 * @param {object} props
 * @param {string} [props.serverUrl]  URL of the Firefly server, e.g. `https://your-server/firefly/`, or a path on
 *                                    your own site, e.g. `/firefly/`. A page connects to one server: later
 *                                    changes to this prop are ignored.
 * @param {object} [props.appOptions] Firefly app options, read once at startup.
 * @param {object} [props.theme]      Joy UI theme options, merged onto Firefly's own theme. Define the object
 *                                    outside the component, or memoize it: a new object re-themes Firefly.
 *                                    It styles Firefly's components only, never the host app's.
 * @param {'light'|'dark'|'system'} [props.colorScheme='light']  Color scheme of Firefly's components.
 *                                    'system' follows the device setting.
 * @param {import('react').ReactNode} [props.fallback=null]  Shown by each Firefly component until Firefly has started.
 * @param {(error: Error) => import('react').ReactNode} [props.errorFallback]  Shown in place of a Firefly
 *                                    component that cannot start or draw. Defaults to a short message.
 * @param {import('react').ReactNode} [props.children]
 */
export function FireflyProvider({serverUrl, appOptions, theme, colorScheme = 'light', fallback = null, errorFallback, children}) {
    const [firefly, setFirefly] = useState(getLoadedFirefly);
    const [error, setError] = useState();
    const [ready, setReady] = useState(false);

    useEffect(() => {
        let mounted = true;
        loadFirefly({serverUrl, appOptions}).then(
            (loaded) => mounted && setFirefly(loaded),
            (reason) => mounted && setError(reason),
        );
        return () => { mounted = false; };
    }, []); // Firefly starts once per page, so later changes to serverUrl or appOptions are not picked up

    // Set the theme before `ready`: Firefly's components wait for `ready`, so they never flash the default theme first.
    useLayoutEffect(() => {
        if (!firefly) return;
        firefly.setFireflyTheme(theme, colorScheme);
        setReady(true);
    }, [firefly, theme, colorScheme]);

    const value = useMemo(() => ({ready, error, firefly: ready ? firefly : undefined, fallback, errorFallback}),
        [ready, error, firefly, fallback, errorFallback]);
    return <FireflyContext.Provider value={value}>{children}</FireflyContext.Provider>;
}

function useFireflyContext(caller) {
    const ctx = useContext(FireflyContext);
    if (!ctx) throw new Error(`${caller} must be rendered inside <FireflyProvider>.`);
    return ctx;
}

/**
 * Firefly's startup state. Firefly's functions that need a running Firefly, such as `dispatchTableSearch`, throw
 * until `ready` is true.
 *
 * @returns {{ready: boolean, error: (Error|undefined)}}
 */
export function useFirefly() {
    const {ready, error} = useFireflyContext('useFirefly()');
    return {ready, error};
}

/**
 * Makes the shell's stand-in for one Firefly component. The stand-in holds no Firefly code: it renders the
 * provider's fallback until the browser has loaded and started Firefly, then renders the real component.
 *
 * @param {string} displayName
 * @param {(firefly: object) => import('react').ComponentType} getComponent  returns the real component from the Firefly module
 * @param {'panel'|'inline'|'none'} [root='inline']  the FireflyRoot drawn around the component.
 *   panel: the host's `sx` and `style` size the root, and the component fills it (tables, charts, images).
 *   inline: the root takes the component's own size (inputs).
 *   none: for a component that only holds the host app's content, which must keep the host app's theme.
 * @returns {import('react').ComponentType}
 */
export function lazyComponent(displayName, getComponent, root = 'inline') {
    const defaultErrorFallback = (error) => (
        <div role='alert'>{`Firefly cannot show <${displayName}>: ${error?.message ?? error}`}</div>
    );

    function Lazy(props) {
        const {ready, firefly, error, fallback, errorFallback = defaultErrorFallback} = useFireflyContext(`<${displayName}>`);
        // Without Firefly, the host app's content in a FieldGroup still shows; the Firefly inputs in it show the error.
        if (error) return root === 'none' ? props.children : errorFallback(error);
        if (!ready) return fallback;

        const FireflyComponent = getComponent(firefly);
        const {FireflyRoot} = firefly;
        let content;
        if (root === 'none') {
            return <FireflyComponent {...props}/>;    // no ErrorBoundary: an error in the host's content goes to the host
        } else if (root === 'panel') {
            const {sx, style, ...rest} = props;
            content = <FireflyRoot sx={{...panelSx, ...sx}} style={style}><FireflyComponent {...rest}/></FireflyRoot>;
        } else {
            content = <FireflyRoot sx={inlineSx}><FireflyComponent {...props}/></FireflyRoot>;
        }
        return <ErrorBoundary errorFallback={errorFallback}>{content}</ErrorBoundary>;
    }
    Lazy.displayName = displayName;
    return Lazy;
}

/** Keeps an error thrown by a Firefly component from unmounting the host app. Tries again when the host renders again. */
class ErrorBoundary extends Component {
    state = {failed: false};

    static getDerivedStateFromError(error) {
        return {failed: true, error};
    }

    componentDidUpdate(prevProps) {
        if (this.state.failed && prevProps.children !== this.props.children) this.setState({failed: false});
    }

    render() {
        const {errorFallback, children} = this.props;
        return this.state.failed ? errorFallback(this.state.error) : children;
    }
}
