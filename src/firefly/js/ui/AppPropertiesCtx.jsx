import React from 'react';

export const AppPropertiesCtx = React.createContext( {
    appTitle: undefined,
    template: undefined,
    landingPage: undefined,
    emptyResultsPage: undefined,
    enableLandingPageTab: undefined,
    footer: undefined,
    showUserInfo: false,
    fileDropEventAction: 'FileUploadDropDownCmd',
});
