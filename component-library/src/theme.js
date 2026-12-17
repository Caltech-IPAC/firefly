import {isValidElement} from 'react';
import {isPlainObject, mergeWith} from 'lodash';
import {dispatchAppOptions} from 'firefly/core/AppDataCntlr.js';
import {defaultTheme} from 'firefly/ui/ThemeSetup.js';

// Merge plain objects key by key; any other host value replaces Firefly's.
const replaceUnlessPlainObject = (ours, theirs) => (isPlainObject(theirs) && !isValidElement(theirs)) ? undefined : theirs;

/**
 * Sets the theme of everything Firefly draws on the page: its components, dialogs and expanded view.
 * @param {object} [overrides]  Joy UI theme options, merged onto Firefly's own theme
 * @param {'light'|'dark'|'system'} [colorScheme]
 */
export function setFireflyTheme(overrides, colorScheme = 'light') {
    const customized = () => mergeWith(defaultTheme(), overrides, replaceUnlessPlainObject);
    dispatchAppOptions({theme: {customized, colorMode: colorScheme}});
}
