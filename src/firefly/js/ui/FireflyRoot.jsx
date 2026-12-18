import React, {useEffect} from 'react';
import {ScopedCssBaseline, extendTheme, CssVarsProvider, useColorScheme, GlobalStyles} from '@mui/joy';

import {isDefined, toBoolean} from '../util/WebUtil';
import {latexRootStyles, LatexProvider} from 'firefly/util/LatexUtil';
import {AppPropertiesCtx} from './AppPropertiesCtx.jsx';
import {useStoreConnector} from './SimpleComponent.jsx';
import {defaultTheme} from './ThemeSetup.js';
import {getAppOptions} from '../core/AppDataCntlr.js';
import {logger} from '../util/Logger.js';

import '@fontsource/inter/200.css'; // Lighter
import '@fontsource/inter/300.css'; // Light
import '@fontsource/inter/400.css'; // Regular
import '@fontsource/inter/500.css'; // Medium
import '@fontsource/inter/600.css'; // Semi-Bold
import '@fontsource/inter/700.css'; // Bold
import '@fontsource/inter/800.css'; // Bolder


/** The class of FireflyRoot's element. The component library limits global.css to it (component-library/vite.config.js). */
const ROOT_CLASS = 'firefly-root';

/**
 * The names MUI uses on the page for a theme: CSS variables, an attribute on <html>, and localStorage keys.
 * When Firefly is embedded in a host app (app option `embedded`), it uses its own names, so that Firefly's theme and
 * the host app's MUI theme do not overwrite each other. Otherwise this is empty and MUI's default names apply.
 * @param {string} prefix
 * @returns {{themeNames: object, providerNames: object}} options for extendTheme, and props for CssVarsProvider
 */
export function getPageNames(prefix = 'firefly') {
    if (!getAppOptions().embedded) return {themeNames: {}, providerNames: {}};
    return {
        themeNames: {cssVarPrefix: prefix},
        providerNames: {
            attribute: `data-${prefix}-color-scheme`,
            modeStorageKey: `${prefix}-mode`,
            colorSchemeStorageKey: `${prefix}-color-scheme`,
            storageWindow: null,    // browser tabs do not follow each other: each host page sets its own color mode
        }
    };
}

const getThemeOptions = () => {
    const {theme, embedded = false} = getAppOptions();
    return {customized: theme?.customized, colorMode: theme?.colorMode, embedded};
};

let builtTheme;     // the last theme built, with the options it was built from: {customized, cssVarPrefix, theme}

/**
 * Every FireflyRoot on the page reads the same theme options, so they share one theme object. Building one is slow,
 * and a host app's page can hold a FireflyRoot per component.
 * @param {Function} [customized]  the app option `theme.customized`
 * @param {object} themeNames      from getPageNames()
 * @returns {object} the theme for CssVarsProvider
 */
function getTheme(customized, themeNames) {
    const {cssVarPrefix} = themeNames;
    if (!builtTheme || builtTheme.customized !== customized || builtTheme.cssVarPrefix !== cssVarPrefix) {
        builtTheme = {customized, cssVarPrefix, theme: extendTheme({...(customized?.() || defaultTheme()), ...themeNames})};
    }
    return builtTheme.theme;
}

/** The variables and rules of global.css that depend on the theme. */
const themedCss = ({vars, palette}) => ({
    '--split-pane-resizer-color': vars.palette.neutral.outlinedDisabledColor,
    '--scrollbar-color-thumb': vars.palette.neutral.softActiveBg,
    '--scrollbar-color-track': vars.palette.background.surface,
    '--scrollbar-color-thumb-active': vars.palette.neutral.softDisabledColor, // one shade darker than softActiveBg
    ...(palette.mode === 'dark' && {'img.old-ff-icon-img': {filter: 'invert(1)'}}),
});

/**
 * The root of everything Firefly draws: the application, its dialogs, and each component of the component library.
 * It provides the theme from the app options `theme.customized` and `theme.colorMode`, and follows changes to them.
 * @param {object} props
 * @param {object} [props.sx]
 * @param {object} [props.style]
 * @param {object} [props.ctxProperties]  value of AppPropertiesCtx
 * @param {React.ReactNode} props.children
 */
export function FireflyRoot({sx, style, children, ctxProperties = {}}) {

    const {customized, colorMode, embedded} = useStoreConnector(getThemeOptions);
    const {themeNames, providerNames} = getPageNames();
    const theme = getTheme(customized, themeNames);

    const appOps= getAppOptions();
    if (isDefined(appOps.showUserInfo)) { // the showUserInfo option will override the property default
        ctxProperties= {...ctxProperties, showUserInfo:toBoolean(appOps.showUserInfo)};
    }

    return (
        <AppPropertiesCtx.Provider value={ctxProperties}>
            <CssVarsProvider defaultMode={(embedded && colorMode) || 'system'} theme={theme} {...providerNames}>
                {!embedded && <GlobalStyles styles={{html: {fontSize: '87.5%'}}}/>}
                <GlobalStyles styles={latexRootStyles}/>
                <GlobalStyles styles={(theme) => ({[embedded ? `.${ROOT_CLASS}` : ':root']: themedCss(theme)})}/>
                <ScopedCssBaseline className={ROOT_CLASS} style={style} sx={{
                    flexGrow:1,
                    height:1,
                    position:'relative',
                    fontSmooth: 'unset',
                    WebkitFontSmoothing: 'unset',
                    ...sx
                }}>
                    <LatexProvider>
                        <App colorMode={colorMode}>{children}</App>
                    </LatexProvider>
                </ScopedCssBaseline>
            </CssVarsProvider>
        </AppPropertiesCtx.Provider>
    );
}

function App({colorMode, children}) { // provide a way to experiment with light and dark theme

    // Firefly is setup to take the device's color mode
    // To set device mode on your mac; AppleMenu -> System Settings -> Appearance

    const { activeMode, setMode } = useColorMode();

    // if colorMode is set; must use this mode
    // To add mode switching; make sure colorMode is not set.
    // Then, add a component(Button) to trigger 'setMode'.
    // setMode store the value in localStorage.  It will use this mode
    // until that value is cleared or kill/restart browser.

    logger.info({activeMode, colorMode});

    useEffect(() => {
        // only setMode when colorMode is different from the current activeMode
        if (colorMode && colorMode !== activeMode) {
            setMode(colorMode);
        }
    }, [colorMode, activeMode]);
    return ( children );
}


/**
 * A wrapper around useColorScheme to return the current active mode, which should be either light or dark
 * @return {object}
 */
export function useColorMode() {
    const { mode, systemMode, ...rest } = useColorScheme();
    const activeMode = mode === 'system' ? systemMode : mode;
    return {activeMode, isDarkMode:activeMode==='dark', mode, systemMode, ...rest};

}

/**
 * @param {*} light The value to be returned when the color mode is light.
 * @param {*} dark The value to be returned when the color mode is dark.
 * @param {object} theme The current theme
 * @returns {*} returns the appropriate value based on the color mode (light or dark) of the theme.
 */
export function mode(light, dark, theme) {
    return theme?.palette?.mode === 'dark' ? dark : light;
}

