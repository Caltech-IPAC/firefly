
import {DialogTitle, Divider, Drawer, IconButton, ModalClose, Stack, Typography} from '@mui/joy';
import {object, bool, number, oneOfType, string} from 'prop-types';
import React, {isValidElement, useContext, useState} from 'react';
import {dispatchHideDialog, isDialogVisible, SIDE_BAR_ID} from '../core/ComponentCntlr.js';
import {AppPropertiesCtx} from './AppPropertiesCtx.jsx';
import {useColorMode} from './FireflyRoot.jsx';
import {ListBoxInputFieldView} from './ListBoxInputField.jsx';
import {SideBarMenu} from './Menu.jsx';
import {AccordionPanelView} from './panel/AccordionPanel.jsx';
import {useStoreConnector} from './SimpleComponent.jsx';
import {VersionInfo} from './VersionInfo.jsx';
import DialogRootContainer from 'firefly/ui/DialogRootContainer';



export function AppConfigDrawer({containerElement, drawerWidth= '20rem', allowMenuHide= true, useSideBarMenu=true, children, sx, ...props}) {

    const {appTitle, appIcon} = useContext(AppPropertiesCtx);
    const visible= useStoreConnector(() => isDialogVisible(SIDE_BAR_ID));
    const closeSideBar= () => dispatchHideDialog(SIDE_BAR_ID);
    const drawerTitleSx = {m: '0.25rem', p: 0, height: '3rem', width: '3rem'};

    const appIconEl = appIcon && isValidElement(appIcon) ? React.cloneElement(appIcon, { sx: drawerTitleSx }) : undefined;

    return (
        <Drawer container={containerElement} open={visible} onClose={() => closeSideBar()} sx={{ '--Drawer-horizontalSize': drawerWidth, ...sx}} {...props} >
            <Stack direction='horizontal' justifyContent='space-between' sx={{pt:.25}}>
                <DialogTitle level='h4' sx={(theme) => ({m: drawerTitleSx.m, color: theme.vars.palette.text.tertiary, fontWeight: theme.vars.fontWeight.md})}>
                    <Stack direction='row' spacing={.5} sx={{alignItems:'center'}}>
                        <IconButton onClick={() => closeSideBar()}>
                            {appIconEl}
                        </IconButton>
                        <span>{appTitle}</span>
                    </Stack>
                </DialogTitle>
                <Stack justifyContent='center' sx={{mr:1}}>
                    <ModalClose sx={{position:'relative', top:'unset', right:'unset'}}/>
                </Stack>
            </Stack>

            {/* Drawer content --- */}
            <Stack justifyContent='space-between' height={1}>
                {useSideBarMenu && <SideBarMenu closeSideBar={closeSideBar} allowMenuHide={allowMenuHide}/>}
                <Stack divider={<Divider orientation='horizontal'/>}>
                    {React.Children.map(children,(c) => React.cloneElement(c, {closeSideBar}))}
                    <SideBarColorModeUI closeSideBar={closeSideBar}/>
                    <Stack p='0.75rem' //0.75 rem is the left padding used by accordions
                           alignItems='center'>
                        <VersionInfo asButton={false} includeBuiltOnDate={true} includeBuildType={false}
                                     onClick={closeSideBar}/>
                    </Stack>
                </Stack>
            </Stack>
        </Drawer>
    );
}

AppConfigDrawer.propTypes = {
    drawerWidth: oneOfType([string,number]),
    allowMenuHide: bool,
    useSideBarMenu: bool,
    containerElement: object
};


function SideBarColorModeUI({closeSideBar}) {
    const { mode, setMode } = useColorMode();
    const [ panelOpen, setPanelOpen ] = useState(true);

    return (
        <AccordionPanelView
            header={<Typography level='h4'>Appearance</Typography>}
            expanded={panelOpen}
            onChange={(v) => setPanelOpen(v)} >
            <ListBoxInputFieldView {...{
                onChange: (ev, newValue) => {
                    setMode(newValue);
                    DialogRootContainer.refreshDialogs(newValue);//forces a re-render of open dialogs to update their color mode
                    closeSideBar();
                },
                slotProps:{label: {sx: {width: '7rem'}}},
                value:mode,
                sx:{mt:1},
                label:'Theme',
                tooltip:'set dark mode, light mode, or lock mode to the system',
                options:[
                    {value: 'dark', label:'Dark'},
                    {value: 'light', label:'Light'},
                    {value: 'system', label:'System'},
                ]
            }}/>
        </AccordionPanelView>
    );


}