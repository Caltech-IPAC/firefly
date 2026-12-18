/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */

import InsightsIcon from '@mui/icons-material/Insights';
import QuizOutlinedIcon from '@mui/icons-material/QuizOutlined';
import {
    Badge, Chip, CircularProgress, Divider, IconButton, ListItemDecorator, Sheet, Stack, Tab, TabList, Tabs, Tooltip,
    Typography
} from '@mui/joy';
import {tabClasses} from '@mui/joy/Tab';
import {logout} from 'firefly/rpc/CoreServices';
import {useColorMode} from 'firefly/ui/FireflyRoot.jsx';
import {debounce, isFunction} from 'lodash';
import React, {useCallback, useContext, useEffect, useRef, useState} from 'react';
import shallowequal from 'shallowequal';
import {
    COMMAND, dispatchAddPreference, dispatchSetMenu, getAppOptions, getMenu, getPreference, getSelectedMenuItem,
    getUserInfo
} from '../core/AppDataCntlr.js';
import {LANDING_PAGE_ACTION} from '../core/CoreConst';
import {
    dispatchHideDropDown, dispatchShowDropDown, dispatchUpdateHintAnchorNodes, getHintAnchorNodes, getLayouInfo,
    getResultCounts, isResultsViewDropdown, resultsViewDropdown,
} from '../core/LayoutCntlr.js';
import {flux} from '../core/ReduxFlux.js';
import {AppPropertiesCtx} from './AppPropertiesCtx.jsx';
import {useStoreConnector} from './SimpleComponent.jsx';
import {ToolbarButton} from './ToolbarButton.jsx';

const UploadCmd= 'FileUploadDropDownCmd';
const TapCmd= 'TAPSearch';
const ResultCmd= 'result';
const MENU_PREF_ROOT='menu-visibility-';
const HELP_ACTION='app_data.helpLoad';

const isSearchTab= (item) => isItemEnabled(item) && item.action!==LANDING_PAGE_ACTION;

function menuHandleAction (menuItem) {

    if (menuItem.type === COMMAND) {
        flux.process({ type: menuItem.action, payload: (menuItem.payload ?? {}) });
    } else {
        dispatchShowDropDown( {view: menuItem.action, menuItem});
    }
}

function onClickHandler(clickHandler,menuItem) {
    clickHandler ??= menuHandleAction;
    clickHandler(menuItem);
}

export const menuTabsBorderSx = (theme) => ({
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: theme.vars.palette.neutral.outlinedBorder //if we need blue accent, can use primary.outlinedBorder or primary.outlinedActiveBg (lighter)
});

export function Menu() {
    const [ready,setReady]= useState(false);
    const [,setWindowWidth]= useState(window?.innerWidth??1000);
    const {appTitle, showUserInfo} = useContext(AppPropertiesCtx);
    const menu= useStoreConnector(() => getMenu());
    const {menuItems=[]} = menu;
    const dropDown=  useStoreConnector(() => getLayouInfo()?.dropDown ?? {});
    const selected= getSelectedMenuItem(menu,dropDown);

    useEffect(() => {
        const doResize= () => setWindowWidth(window.innerWidth);
        const browserResizeCallback= debounce(doResize,20);
        window.addEventListener('resize', browserResizeCallback);
        return () => {
            window.removeEventListener('resize', browserResizeCallback);
        };
    },[]);

    useEffect(() => {
        if (!ready) setReady(true);
        const pref= getPreference(MENU_PREF_ROOT+appTitle);
        if (!pref) return;
        if (!menu.menuItems) return;
        const menuItems= menu.menuItems.map( (mi) => ({...mi, visible: pref[mi.action]}) );
        dispatchSetMenu({...menu, menuItems});
    }, []);// eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => { // make sure the selected item is visible
        if (!selected) return;
        const selectedItem= menuItems.find(({action}) => (action===selected));
        if (!selectedItem) return;
        const isVisible= itemVisible(selectedItem);
        if (!isVisible && selected === selectedItem.action) {
            const newMenuItems= menuItems.map( (mi) => mi===selectedItem ? {...mi, visible:true} : mi);
            updateMenu(appTitle, {...menu, menuItems:newMenuItems, selected});
        }
    }, [selected,ready]);// eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        // if layoutInfo.dropdown in the store updated to results view, set selected menu tab to '' (results)
        if (isResultsViewDropdown(dropDown) && menu?.selected !== '') dispatchSetMenu({...menu, selected: ''});
    }, [dropDown]);// eslint-disable-line react-hooks/exhaustive-deps

    if (!ready) return <div/>;

    const menuTabItems = menuItems
        ?.filter(({action,type}) => (action!==HELP_ACTION && type!=='COMMAND'))
        ?.filter(itemVisible)
        ?.filter((item) => item.type!=='COMMAND');

    const helpItem= menuItems?.find(({action,type}) => (action===HELP_ACTION && type==='COMMAND'));

    return (<AdjustableMenu
            {...{menuTabItems,helpItem,selected,dropDown, showUserInfo}}/>
    );
}

/* eslint-disable react-hooks/refs */
function AdjustableMenu({menuTabItems, helpItem, selected, dropDown, showUserInfo}) {
    const [maskTestRender,setMaskTestRender]= useState(false);
    const [tabCount,setTabCount]= useState(-1); // use for forcing re-renders, don't start tracking until we know the tab bar element
    const {current:tbarElement}= useRef({element:undefined});
    const {current:tabRenderedInfo}= useRef({tabWidths:{}});
    const {current:lastButtonSize}= useRef({size:'lg'});

    const storedHintAnchorNodes = useStoreConnector(getHintAnchorNodes);
    const tabNodesRef = useRef({first: undefined, last: undefined, upload: undefined});

    const showHelp= Boolean(helpItem);
    const searchTabItems= menuTabItems.filter(isSearchTab);
    const hasLandingTab= menuTabItems.some(({action}) => action===LANDING_PAGE_ACTION);

    useEffect(() => { // eslint-disable-line react-hooks/exhaustive-deps
        // force a rerender the first time size is small
        if (lastButtonSize.size!=='sm' && maskTestRender) setMaskTestRender(false);
        if (lastButtonSize.size==='sm' && !maskTestRender) setMaskTestRender(true);
    } );

    useEffect(() => {
        if (!tbarElement.element) return;
        setTabCount(menuTabItems.length); // force a rerender if number of tabs change
    }, [menuTabItems.length]);// eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const newTabNodes = Object.fromEntries(Object.entries(tabNodesRef.current).filter(
            ([k, node])=> storedHintAnchorNodes?.[k] !== node));
        if (Object.keys(newTabNodes).length > 0) {
            dispatchUpdateHintAnchorNodes(newTabNodes);
        }
    });

    const setTabBarElement= useCallback((ts) => {
        tbarElement.element= ts;
        if (ts && tabCount===-1) setTabCount(menuTabItems.length); // force a rerender when we know the HTML element of the tab bar
    },[]);// eslint-disable-line react-hooks/exhaustive-deps

   
    const setElement= useCallback( (key,el,action,isLast=false) => {
        if (!el) return;

        // save first, last, and upload tab elements as anchors for app hints
        // note: isLast is computed by MenuTabBar against the tabs actually rendered, since some menu items
        // (e.g. the landing page item or disabled items) are in menuTabItems but do not render as a search tab
        if (key==='0') tabNodesRef.current['first'] = el;
        if (isLast) tabNodesRef.current['last'] = el;
        if (action===UploadCmd) tabNodesRef.current['upload'] = el;

        const {tabWidths}= tabRenderedInfo;
        tabWidths[key]= Math.trunc(el.getBoundingClientRect()?.width ?? 0);
        Object.keys(tabWidths).forEach( (key) => {
            if (Number(key)>=searchTabItems.length) tabWidths[key]= undefined;
        });
    }, [searchTabItems.length]);// eslint-disable-line react-hooks/exhaustive-deps

    // tab widths in render order: fixed tabs (landing, results) first, then the search tabs.
    // Object.values(tabWidths) can't be used for this: integer-like keys always come before string keys
    const fixedTabKeys= hasLandingTab ? ['landing-tab ', 'results-tab '] : ['results-tab '];
    const {tabWidths}= tabRenderedInfo;

    const orderedWidths= [
        ...fixedTabKeys.map((k) => tabWidths[k]),
        ...searchTabItems.map((item,idx) => tabWidths[idx+'']),
    ];
    const searchIdx= searchTabItems.findIndex( ({action}) => action===selected);
    const selectedIdx= searchIdx<0 ? -1 : searchIdx+fixedTabKeys.length;
    const {size,displayMask}= getTabDisplayInfo(selectedIdx, orderedWidths, tbarElement.element,
        lastButtonSize.size, showHelp,showUserInfo);

    lastButtonSize.size= size;

    const divider= <Divider {...{orientation:'vertical', sx:{ ':first-of-type':  {ml:0}, mx:0.5, mt: 1.25, mb:3/4} }}/>;

    return (
        <Stack direction='row' justifyContent={'space-between'} alignItems='flex-end' ref={(c) => setTabBarElement(c) }>
            <MenuTabBar {...{menuTabItems,searchTabItems,size,selected,dropDown, displayMask, setElement}}/>
            <Stack {...{direction:'row', alignItems:'center', alignSelf:'center', divider}} >
                {size==='lg' && <React.Fragment/>}
                {showHelp && <AppHelpButton {...{ menuItem:helpItem,size}}/>}
                {showUserInfo && <UserInfo/>}
            </Stack>
        </Stack>
    );
}

function tabDivider(size, placeAtEnd=true) {
    return {
        '&[aria-selected="false"]': {            // add pipes after non-selected tabs
            [`&::${placeAtEnd ? 'after' : 'before'}`]: {
                content: '""',
                display: 'block',
                position: 'absolute',
                height: 0.6,
                width: 1,
                [placeAtEnd ? 'right' : 'left']: -3,
                zIndex: 1,                      //zIndex necessary so the hover does not cover pipe
                [placeAtEnd ? 'borderRight': 'borderLeft']: '1px solid var(--joy-palette-divider)',
            },
        }
    };
}

function setupTabCss(theme,size) {
    return {
        ml:'1px',
        whiteSpace: 'nowrap',
        borderRadius: `${theme.radius[size]} ${theme.radius[size]} 0 0`,
        borderBottomWidth:0,
        height: 1,
        backgroundColor: 'transparent'
    };
}


function MenuTabBar({menuTabItems=[], searchTabItems=[], size, selected, displayMask, setElement}) {
    const tabSelected= selected || ResultCmd;
    const variant='soft';
    const color='primary';
    const landPageItem= menuTabItems?.find(({action}) => (action===LANDING_PAGE_ACTION));
    const adjustedDisplayMask= displayMask?.slice(landPageItem ? 2 : 1); // mask only applies to search tabs, drop the fixed tabs

    const tabItems= [
        <ResultsTab {...{key:'results-tab', size, color, variant, first: !landPageItem,ref: (el) => setElement('results-tab ', el)}}/>,
        ...searchTabItems
            .map(({action,label,TabRenderer,title}, idx) =>
            {
                const tabProps = {key: idx, value:action, disableIndicator:true, color, variant,
                    ref: (el) => setElement(idx + '', el, action, idx===searchTabItems.length-1),
                    sx: (theme) => ({ ...setupTabCss(theme,size) })
                };
                const tab= TabRenderer ? <TabRenderer {...tabProps} /> : <Tab {...tabProps}> {label}</Tab>;
                const tip= getTip(title,action);
                return tip ? <Tooltip key={idx} title={tip}>{tab}</Tooltip> : tab;
            }
            )
            .filter((item,idx) => adjustedDisplayMask?.[idx] ?? true)
    ];


    landPageItem && tabItems.unshift(
        <LandingTab {...{key:'landing-tab', size, text:landPageItem.label,
            color, variant, ref: (el) => setElement('landing-tab ', el)}}/>
    );

    return (
        <Tabs {...{size, value:tabSelected,
            sx: {minHeight: '2.5rem', height:1, mt:0, backgroundColor: 'transparent'}, onChange: (ev,action) => doTabChange(action,menuTabItems) }} >
            <TabList {...{
                sx: (theme) => ( {
                    boxShadow: 'none', //hide the default underline created by TabList as inset box-shadow
                    paddingBottom:0,
                    height: 1,
                    transform: 'translate(0px, 1px)', //to overlap banner's bottom border to create bleeding effect; 0.25 * (py of banner)
                    [`& .${tabClasses.root}`]: {
                        ...tabDivider(size),
                        '&[aria-selected="true"]': { // apply to selected tab
                            background: theme.vars.palette.background.surface,
                            fontWeight: 'md',
                            zIndex: 2,
                            ...menuTabsBorderSx(theme),
                            borderBottomColor: 'transparent', //don't show border at bottom to let active tab's background bleed into tab panel
                            // boxShadow: '0px -2px 8px -2px rgba(0 0 0 / 0.24)', //theme.shadow.md
                        }
                    }
                })
            }}>
                {tabItems}
            </TabList>
        </Tabs>
    );
}

function itemVisible(menuItem) {
     const {visible, type} = menuItem;
     if (type==='COMMAND') return true;
     if (menuItem.action===LANDING_PAGE_ACTION) return true;
    return Boolean(visible ?? isItemPrimary(menuItem));
}

function isItemEnabled(item={}) {
    const {enabled=true}= item;
    return isFunction(enabled) ? Boolean(enabled(item)) : enabled;
}

function isItemPrimary(item={}) {
    const {primary=false}= item;
    return isFunction(primary) ? Boolean(primary(item)) : primary;
}

function updateMenu(appTitle, menu) {
    const pref= menu.menuItems.map( (mi)  => [mi.action, itemVisible(mi)] );
    dispatchAddPreference(MENU_PREF_ROOT+appTitle, Object.fromEntries(pref));
    dispatchSetMenu(menu);
}

function getTabBarRealWidth(tabBarElement) {
    const {left: tabBarLeft, width: tabBarWidth} = tabBarElement.getBoundingClientRect() ?? {width: 0, left: 0};
    const docWidth= Math.min(document.documentElement.clientWidth, window.innerWidth);
    const tabBarRealWidth = (docWidth < (tabBarLeft + tabBarWidth)) ? docWidth - tabBarLeft : tabBarWidth;
    return tabBarRealWidth;
}


function getTabDisplayInfo(selectedIdx,tabWidths,tabBarElement,lastButtonSize,showHelp,showUserInfo) {
    const size= getButtonSize(tabWidths,tabBarElement,lastButtonSize,showHelp,showUserInfo);
    const displayMask= size==='sm' && lastButtonSize==='sm' ?
        getButtonDisplayMask(tabWidths, tabBarElement, selectedIdx, showHelp,showUserInfo) : undefined;
    return {size,displayMask};
}

const sumAry= (ary) => ary.reduce( (total,num) => num ? total+num : total,0);

function getButtonSize(tabWidths,tabBarElement,lastButtonSize, showHelp,showUserInfo) {
    if (!tabBarElement) return 'lg';

    const tabBarRealWidth =  getTabBarRealWidth(tabBarElement);
    const sumTabWidth= sumAry(Object.values(tabWidths));

    const bTotal= sumTabWidth + (showHelp?50:0) + (showUserInfo?50:0);

    if (lastButtonSize==='lg') {
        if (bTotal < tabBarRealWidth) return 'lg';
        if ((bTotal*.87) < tabBarRealWidth) return 'md';
    }
    else if (lastButtonSize==='md') {
        if ( (bTotal*1.30) < tabBarRealWidth) return 'lg';
        if ( (bTotal) < tabBarRealWidth) return 'md';
    }
    else {
        if ( (bTotal*1.3) < tabBarRealWidth) return 'lg';
        if ( (bTotal*1.18) < tabBarRealWidth) return 'md';
    }
    return 'sm';
}



function getButtonDisplayMask(tabWidths,tabBarElement,selectedTabIdx, showHelp,showUserInfo) {
    const usedWith= (showHelp?50:0) + (showUserInfo?50:0);
    const tabBarRealWidth =  getTabBarRealWidth(tabBarElement) - usedWith;
    const sizeAry= Object.values(tabWidths);
    const maskAry= sizeAry.map( () => true);

    for(let i=sizeAry.length; (i>0); i--) {
        const tstAry= sizeAry.filter( (item,idx) => maskAry[idx]);
        if (i-1!==selectedTabIdx && sumAry(tstAry)>tabBarRealWidth) maskAry[i-1]=false;
    }
    return maskAry;
}

function AppHelpButton({menuItem,sx,size='lg'}) {
    const {isDarkMode} = useColorMode();
    menuItem.payload = {...menuItem.payload, isDarkMode};// eslint-disable-line react-hooks/immutability
    const onClick = useCallback(() => {
        menuHandleAction(menuItem);
    }, []);// eslint-disable-line react-hooks/exhaustive-deps

    return (
        <IconButton {...{sx, size, variant:'plain', color:'neutral', onClick}}>
            <QuizOutlinedIcon/>
        </IconButton>
    );
}


const UserInfo= () => {
    const userInfo = useStoreConnector(() => getUserInfo() ?? {});

    const {loginName='Guest', firstName='', lastName='', login_url, logout_url} = userInfo;
    const isGuest = loginName === 'Guest';
    const onLogin = () => login_url && (window.location = login_url);
    const onLogout = () => {
        if (logout_url) window.location = logout_url;
        void logout();
    };

    const fn= (firstName && firstName.trim().toLowerCase()!=='null') ? firstName : '';
    const ln= (lastName && lastName.trim().toLowerCase()!=='null') ? lastName : '';
    const displayName = (fn || ln) ? `${fn} ${ln}` : loginName;

    return (
        <Stack spacing={1/4}
               px='0.75rem' //0.75rem px is used by BG monitor button
               justifyContent='center'
               alignItems='center'>
            <Typography level='body-xs' title={displayName}>{displayName}</Typography>
            {!isGuest && <Chip onClick={onLogout}>Logout</Chip>}
            {isGuest && <Chip onClick={onLogin}>Login</Chip>}
        </Stack>
    );
};



export function SideBarMenu({closeSideBar, allowMenuHide}) {
    const {appTitle} = useContext(AppPropertiesCtx);
    const menu= useStoreConnector(() => getMenu());
    const {haveResults}= useStoreConnector(getCounts);
    const uploadItem= menu.menuItems?.find(({action}) => action===UploadCmd);
    const menuItems= menu.menuItems?.filter(({type,action}) => type !== COMMAND && action!==UploadCmd);
    const {dropDown=resultsViewDropdown}= getLayouInfo() ?? {};
    const selected= getSelectedMenuItem(menu,dropDown);
    const categoryList= menuItems ? [...new Set(menuItems.map( (mi) => mi.category ?? ''))] : [];

    return (
        <SideBarView {...{menu,appTitle, closeSideBar,haveResults,selected,dropDown,
            uploadItem,menuItems,categoryList, allowMenuHide}}/>
    );
}


function SideBarView({menu,appTitle,closeSideBar,haveResults,selected,dropDown,
                         uploadItem,menuItems,categoryList,allowMenuHide}) {
    const sideBarItems= menuItems?.filter(isSearchTab) ?? []; // enabled items, without the landing page item
    const noCatItems= sideBarItems.filter( ({category}) => !category);
    const itemLayoutSx = {alignItems:'center', justifyContent:'space-between', '.MuiChip-root': {ml: 1.5, height:'1.5rem'}};
    const itemMinWidth = '13.5rem';
    const groupSpacingY = 0.5;
    const showReset= allowMenuHide && tabsUpdated(menu);

    return (
        <Stack mt={1/2}>
            <Divider orientation='horizontal'/>
            <Sheet variant='soft'>
                <Stack direction='row' sx={{py: '.25rem', px:'.75rem',...itemLayoutSx}}>
                    <Typography level='h4' sx={{minWidth: itemMinWidth}}>Tab Selection</Typography>
                    {showReset &&
                        <Tooltip title={'Reset visibility of all the tabs to default'}>
                            <Chip
                                sx={{mr:1/2}}
                                variant='outlined'
                                onClick={() => {
                                    const newMI= menu.menuItems.map( (mi) => ({...mi, visible: undefined}) );
                                    const selected= newMI.find( (m) => m.action===menu.selected && isItemPrimary(m))?.action;
                                    if (!selected) dispatchHideDropDown();
                                    updateMenu(appTitle, {...menu, selected, menuItems: newMI});
                                }}>
                                Reset All
                            </Chip>
                        </Tooltip>
                    }
                </Stack>
            </Sheet>

            <Stack
                   sx={{pt:1, pl: '0.75rem', pr: '1rem', //0.75 rem is the left padding used by accordions
                       '& .ff-toolbar-button' : {minWidth: itemMinWidth, justifyContent:'flex-start', fontWeight: 'initial'}
                   }}>

                <Stack spacing={2} >
                    {/* No-category Group */}
                    <Stack spacing={groupSpacingY}>
                        {/* Results */}
                        <ResultsTip>
                            <ToolbarButton {...{
                                pressed: !selected && !dropDown.visible,
                                text: (
                                    <Stack direction='row' spacing={.5} alignItems='center'>
                                        <InsightsIcon color='success'/>
                                        <Stack direction='row' spacing={1} alignItems='baseline'>
                                            <Typography color='success' /*sx={{color:'unset'}}*/>Results</Typography>
                                            {!haveResults && <Typography level='body-xs'>(No results yet)</Typography>}
                                        </Stack>
                                    </Stack>
                                ),
                                onClick: () => {
                                    dispatchHideDropDown();
                                    closeSideBar();
                                },
                                sx:(theme) =>( {
                                        '& .ff-toolbar-button': {color:theme.vars.palette.success.solidBg },}
                                )
                            }} />
                        </ResultsTip>

                        {/* Upload */}
                        {uploadItem &&
                            <SideBarItem {...{key:'UPLOAD', item:uploadItem,selected,
                                menu,closeSideBar,allowMenuHide, sx:itemLayoutSx}}/>
                        }

                        {/* Other no-category items, if any */}
                        {noCatItems.map( (item) => (<SideBarItem {...{key:item.label, item,selected,menu,closeSideBar, allowMenuHide, sx:itemLayoutSx}}/>) )}
                    </Stack>

                    {/* Category Groups */}
                    {categoryList.map((cat) => (
                        <Stack key={cat} spacing={groupSpacingY}>
                            {Boolean(cat) && <Typography key={cat} level='title-sm'>{cat}</Typography>}
                            {
                                sideBarItems
                                    .filter( ({category}) => category===cat )
                                    .map( (item) => (<SideBarItem {...{key:item.label, item,selected,menu,closeSideBar, allowMenuHide, sx:itemLayoutSx}}/>) )
                            }
                        </Stack>
                    ))}
                </Stack>
            </Stack>
        </Stack>
    );
}

function tabsUpdated(menu) {
    if (!menu?.menuItems) return false;
    return menu.menuItems.some( (mi) => {
        return (mi.visible??isItemPrimary(mi))!==isItemPrimary(mi);
    });
}

function getTip(title, action) {
    if (title) return title;
    if (action===UploadCmd) return  'Upload catalogs, tables, FITS, MOCs, or UWS job file';
    if (action===TapCmd) return 'General TAP search for any TAP server';
    return undefined;
}

function doTabChange(action,menuTabItems) {
    if (action===ResultCmd) {
        dispatchHideDropDown();
    }
    else {
        const clickItem= menuTabItems?.find( (i) => i.action===action) ;
        if (clickItem) onClickHandler(clickItem.clickHandler,clickItem);
    }
}


export const workingIndicator= (
    <CircularProgress
        color='success'
        sx={{
            '--CircularProgress-size': '18px',
            '--CircularProgress-progressThickness': '2px',
            '--CircularProgress-trackThickness': '2px',
            '--CircularProgress-circulation': '1.2s linear 0s infinite normal none running',
        }}
        style= {{
            '--CircularProgress-percent': '35', // for some reason joyUI put this in style and this is the only way to override
        }}
    />);

function LandingTab({size, text, color, variant,ref}) {
    const {appIcon} = useContext(AppPropertiesCtx);
    return (
        <Tab {...{color, variant, value:LANDING_PAGE_ACTION, disableIndicator:true, ref,
            sx: (theme) => {
                return ({
                    ...setupTabCss(theme,size),
                    ...tabDivider(size,true), //add a divider at start too
                    // color: theme.vars.palette.success.plainColor,
                    px: appIcon ? 1 : undefined,
                    py: appIcon ? 0 : undefined,
                    // '&[aria-selected="true"]': { // apply this to the selected tab
                    //     // color: theme.vars.palette.success.plainColor,
                    // }
                });
            } }}>
            {text || appIcon || 'Landing'}
        </Tab>
    );
}

function ResultsTab({size, color, variant,ref, first}) {
    const {tableLoadingCnt, imageLoadingCnt}= useStoreConnector(getCounts);
    const loading= (tableLoadingCnt+imageLoadingCnt)>0;


    const tab= (
        <Tab {...{color, variant, value:ResultCmd, disableIndicator:true, ref,
            sx: (theme) => {
                return ({
                    ...setupTabCss(theme,size),
                    ...tabDivider(size,!first), //add a divider at start too
                    color: theme.vars.palette.success.plainColor,
                    '&[aria-selected="true"]': { // apply this to the selected tab
                        color: theme.vars.palette.success.plainColor,
                    }
                });
            } }}>
            <ListItemDecorator>
                {loading ? workingIndicator: <InsightsIcon/>}
            </ListItemDecorator>
            Results
        </Tab>
    );

    return <ResultsTip>{tab}</ResultsTip>;
}

function ResultsTip({useBadge=false,children}) {
    const {haveResults,tableCnt,tableLoadingCnt, imageCnt, imageLoadingCnt, bgTableCnt, pinChartCnt}= useStoreConnector(getCounts);
    const badgeCnt=useBadge && tableCnt+imageCnt+pinChartCnt;
    if (!haveResults) return children;
    const jobHistoryLabel = getAppOptions()?.background?.history?.label;
    const ttWrap= (
        <Tooltip
            followCursor={true}
            title={(
                <Stack>
                    {imageCnt>0 && <Typography>{`${imageCnt} image${imageCnt>1?'s':''}`}</Typography>}
                    {imageLoadingCnt>0 && <Typography>{`${imageLoadingCnt} image${imageLoadingCnt>1?'s':''} still loading`}</Typography>}
                    {tableCnt>0 && <Typography>{`${tableCnt} table${tableCnt>1?'s':''}`}</Typography>}
                    {tableLoadingCnt>0 && <Typography>{`${tableLoadingCnt} table${tableLoadingCnt>1?'s':''} still loading`}</Typography>}
                    {pinChartCnt>0 && <Typography>{`${pinChartCnt} pinned chart${pinChartCnt>1?'s':''}`}</Typography>}
                    {bgTableCnt>0 && <Typography>{`${bgTableCnt} table${bgTableCnt>1?'s':''} in ${jobHistoryLabel}`}</Typography>}
                </Stack> )}>
            {children}
        </Tooltip>
    );
    return !badgeCnt ? ttWrap :
        <Badge {...{badgeContent:badgeCnt, sx:{'& .MuiBadge-badge': {top:12, right:11, zIndex:2}}  }}>
            {ttWrap}
        </Badge>;
}


function SideBarItem({item,selected,menu,closeSideBar,allowMenuHide,icon,sx}) {
    const {appTitle} = useContext(AppPropertiesCtx);

    const onClick= (menuItem) => {
        const newMenuItems= menu.menuItems.map( (mi) => mi===menuItem ? {...mi, visible:true} : mi);
        updateMenu(appTitle, {...menu, menuItems:newMenuItems});
        onClickHandler(menuItem.clickHandler, menuItem);
        closeSideBar();
    };

    if (!item) return <div>missing</div>;
    const {title,action,label}= item;
    return (
        <Stack direction='row' sx={sx}>
            <ToolbarButton tip={getTip(title,action)} icon={icon} text={label}
                           pressed={selected===action} onClick= {() => onClick(item)}  />
            {(allowMenuHide && itemVisible(item)) &&
                <Chip {...{
                    className: 'hideTab',
                    onClick:() => {
                        const newMenuItems= menu.menuItems.map( (mi) => mi===item ? {...mi, visible:false} : mi);
                        const current= selected===action;
                        updateMenu(appTitle, {...menu, menuItems:newMenuItems, selected:  current ? undefined : selected });
                        if (current) dispatchHideDropDown();
                    }
                }}>
                    Hide Tab
                </Chip>
            }
        </Stack>
    );
}

function getCounts(prev={}) {
    const results= getResultCounts();
    if (prev && shallowequal(prev,results)) return prev;
    return results;
}

