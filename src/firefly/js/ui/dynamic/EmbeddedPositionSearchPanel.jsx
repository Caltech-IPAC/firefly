import {Box, Sheet, Stack, Typography} from '@mui/joy';
import React, {useContext, useEffect, useMemo, useState} from 'react';
import PropTypes, {oneOf, bool, string, number, arrayOf, object, func, shape, elementType, node} from 'prop-types';
import {defaultsDeep, isString} from 'lodash';
import {SelectedShape} from '../../drawingLayers/SelectedShape';
import CoordinateSys from '../../visualize/CoordSys.js';
import {BOX_CHOICE_KEY, CONE_CHOICE_KEY, POINT_CHOICE_KEY, POLY_CHOICE_KEY, UPLOAD_CHOICE_KEY} from '../../visualize/ui/CommonUIKeys.js';
import {BoxSearchInputFields} from '../BoxSearchInputFields.jsx';
import {
    DEFAULT_INSTRUCTIONS_CIRCLE, DEFAULT_INSTRUCTIONS_RECT,
    DEFAULT_SELECTION_TEXT, SelectAreaForEmbedded
} from '../../visualize/ui/SelectAreaUIComponents';
import {HiPSTargetView} from '../../visualize/ui/TargetHiPSPanel.jsx';
import {showInfoPopup} from '../PopupUtil';
import {RadioGroupInputField} from '../RadioGroupInputField.jsx';
import {Slot, useFieldGroupRerender, useFieldGroupValue, useStoreConnector} from '../SimpleComponent.jsx';
import {SizeInputFields} from '../SizeInputField.jsx';
import {DEF_TARGET_PANEL_KEY, TargetPanel} from '../TargetPanel.jsx';
import {CONE_AREA_KEY} from './DynamicDef.js';
import {DEF_AREA_EXAMPLE, PolygonField} from './DynComponents.jsx';

import {UploadTableSelector, UploadTableSelectorPosCol} from 'firefly/ui/UploadTableSelector';
import {showUploadTableChooser} from 'firefly/ui/UploadTableChooser';
import {CollapsibleGroup, CollapsibleItem} from 'firefly/ui/panel/CollapsiblePanel';
import {FormPanel} from 'firefly/ui/FormPanel';
import {formatWorldPtToStringSimple} from 'firefly/visualize/ui/WorldPtFormat';
import {getFieldGroupResults} from 'firefly/fieldGroup/FieldGroupUtils';
import {FieldGroupCtx} from 'firefly/ui/FieldGroup';
import {getPreference} from 'firefly/core/AppDataCntlr';
import {MR_EQJ2000_HMS, MR_FIELD_HIPS_MOUSE_READOUT1} from 'firefly/visualize/MouseReadoutCntlr';
import {getEqTypeFromMR} from 'firefly/visualize/ui/MouseReadoutUIUtil';
import {toMaxFixed} from 'firefly/util/MathUtil';
import {Add, Remove} from '@mui/icons-material';
import {getComponentState} from 'firefly/core/ComponentCntlr';

const EMBEDDED_PANEL_KEY = 'embedSearchPanel';
const DEFAULT_FOV_DEG= 30;
const DEFAULT_HIPS= 'ivo://CDS/P/DSS2/color';
const DEFAULT_PLOT_ID= 'defaultHiPSTargetSearch';
const DEFAULT_TARGET_PANEL_WIDTH= '34rem';
const DEFAULT_SIZE_KEY= 'radius';
const DEFAULT_INIT_SIZE_VALUE= .005; //deg
const DEFAULT_MIN_SIZE_VALUE= 1/3600; // deg
const DEFAULT_MAX_SIZE_VALUE= 1; //deg
const DEFAULT_POLYGON_KEY= 'Polygon';
const DEFAULT_BOX_SIZE_X_KEY= 'boxSizeX';
const DEFAULT_BOX_SIZE_Y_KEY= 'boxSizeY';
const DEFAULT_BOX_ROTATION_KEY= 'boxRotation';

export const emptyHeaderSx = {
    paddingBlockStart: '0.5rem',
    paddingBlockEnd: '0.5rem',
    minBlockSize: '1rem',
    '&.Mui-expanded': {height: '1rem '},
    '& .MuiAccordionSummary-button': { minBlockSize: '1rem' },
    whiteSpace: 'normal',
};


/**
 * Shows a HiPS Image Panel with Position Search embedded in it.
 *
 * It's a complex component with several levels of state-dependent subcomponents. Many of them (but not all) can be
 * configured through `slotProps`. The following is a breakdown of slot names for those components:
 *
 * EmbeddedPositionSearchPanel - Stack of:
 *   - `hipsTargetView` slot - HiPSTargetView
 *   - `searchRoot` slot - embedded Sheet that contains a Collapsible, containing:
 *      - `formPanel` slot^ - FormPanel with CompleteBtn, containing:
 *          - *State: collapsible is open*:
 *              - `formTitle` slot - Typography
 *              - `spatialSearch` slot^ - a wrapper with radio options for search types:
 *                  - *State: Cone*:
 *                      - `targetPanel` slot - TargetPanel
 *                      - `sizeInput` slot - SizeInputFields
 *                  - *State: Box*:
 *                     - `targetPanel` slot - TargetPanel
 *                     - `boxSearchInput` slot - BoxSearchInputFields
 *                  - *State: Polygon*:
 *                      - `polygonField` slot - PolygonField
 *                  - *State: Upload*:
 *                      - `uploadTableSelector` slot^ - UploadTableSelectorPosCol
 *                      - `sizeInput` slot - SizeInputFields
 *              - `children` prop
 *          - *State: collapsible is closed*:
 *              - `searchSummary` slot^ - summary text
 *
 * Note: slots marked with `^` can be overridden by another component (also indicated by the `component` prop defined in
 * the `slotProps` of a corresponding component in `EmbeddedPositionSearchPanel.propTypes`).
 *
 * @param p
 * @param p.initArgs
 * @param p.initSelectToggle initially selected option in spatialSearch's radio toggle (cone, polygon or multi-object)
 * @param p.nullAllowed
 * @param p.insetSpacial
 * @param p.usePosition whether to use Cone search type in spatialSearch
 * @param p.useBox whether to use Box search type in spatialSearch
 * @param p.useUpload whether to use multi-object search type in spatialSearch
 * @param p.usePolygon whether to use Polygon search type in spatialSearch
 * @param p.slotProps props to control the slots mentioned above. See propTypes.slotProps for details.
 * @param p.doSearch function to execute when panel is submitted
 * @param p.formTitle title of the form panel when collapsible is open (optional)
 * @param p.children additional components to be wrapped inside the embedded search form (when collapsible is open)
 *
 */
export function EmbeddedPositionSearchPanel({
                                                initArgs={},
                                                initSelectToggle,
                                                nullAllowed= false,
                                                insetSpacial=true,
                                                usePosition= true,
                                                useUpload = false,
                                                usePolygon= true,
                                                useBox= false,
                                                slotProps={},
                                                doSearch,
                                                formTitle,
                                                children
                                            } ) {

    const {targetKey=DEF_TARGET_PANEL_KEY}= slotProps.targetPanel ?? {};
    const {polygonKey=DEFAULT_POLYGON_KEY, }= slotProps.polygonField ?? {};
    const {sizeKey= DEFAULT_SIZE_KEY, min=DEFAULT_MIN_SIZE_VALUE, max=DEFAULT_MAX_SIZE_VALUE, enabled:sizeEnabled=true}= slotProps.sizeInput ?? {};
    const {
        boxSizeXKey=DEFAULT_BOX_SIZE_X_KEY,
        boxSizeYKey=DEFAULT_BOX_SIZE_Y_KEY,
        boxRotationKey=DEFAULT_BOX_ROTATION_KEY,
        min:boxMin=DEFAULT_MIN_SIZE_VALUE*2, // since box size is length of its side so it corresponds to cone diameter (= radius * 2)
        max:boxMax=DEFAULT_MAX_SIZE_VALUE*2, // same as above
    }= slotProps.boxFields ?? {};

    const {groupKey}= useContext(FieldGroupCtx);
    const {searchTypeKey=CONE_AREA_KEY}= slotProps.spatialSearch ?? {};

    const initIsPanelOpen = true; // search panel is open initially
    const isPanelOpen = useStoreConnector(()=>(getComponentState(EMBEDDED_PANEL_KEY)?.isOpen ?? initIsPanelOpen));

    const [getSearchTypeOp, setSearchTypeOp] = useFieldGroupValue(searchTypeKey);
    const [, setPolygon] = useFieldGroupValue(polygonKey);
    const [, setSize] = useFieldGroupValue(sizeKey);
    const [getUploadInfo, setUploadInfo]= useFieldGroupValue('uploadInfo');
    const uploadInfo= getUploadInfo() || undefined;

    const [isHovered, setIsHovered] = useState(true);
    const [isSearchPanel, setIsSearchPanel] = useState(false);
    const {urlApi:{polygon:polygonInit,radiusInArcSec:radiusInArcSecInit}={}}= initArgs;

    useEffect(() => {
        if (polygonInit) {
            setSearchTypeOp(POLY_CHOICE_KEY);
            setPolygon(polygonInit);
        }
        if (radiusInArcSecInit) setSize(radiusInArcSecInit/3600);
    }, [polygonInit,radiusInArcSecInit]);

    //conditionally show UploadTableChooser only when uploadInfo is empty - TAP like behavior
    useEffect(() => {
        if (doGetSearchTypeOp() === UPLOAD_CHOICE_KEY) {
            if (!uploadInfo?.columns) showUploadTableChooser(setUploadInfo);
            else setUploadInfo(uploadInfo);
        }
    }, [uploadInfo]);

    const searchTypes = [
        {key: CONE_CHOICE_KEY, use: usePosition, label: 'Cone'},
        {key: BOX_CHOICE_KEY, use: useBox, label: 'Box'},
        {key: POLY_CHOICE_KEY, use: usePolygon, label: 'Polygon'},
        {key: UPLOAD_CHOICE_KEY, use: useUpload, label: 'Multi-object'},
    ];

    const enabledSearchTypes = searchTypes.filter((searchType)=>searchType.use);
    if (enabledSearchTypes.length===0) return false;
    const doToggle= enabledSearchTypes.length > 1;
    const initToggle= initSelectToggle ?? enabledSearchTypes[0].key;
    const searchTypeToggleOptions = enabledSearchTypes.map(({label, key:value})=>({label, value}));

    const doGetSearchTypeOp= () => {
        if (doToggle) return getSearchTypeOp() ?? initToggle;
        return initToggle;
    };


    if (useUpload && !sizeEnabled && enabledSearchTypes.length===2) {
        // because in this case, 'Cone' or 'Polygon' label won't make sense
        searchTypeToggleOptions[0].label = 'Single Object';
    }

    const {
        hipsUrl= DEFAULT_HIPS,
        hipsFOVInDeg = DEFAULT_FOV_DEG,
        plotId= DEFAULT_PLOT_ID,
        initCenterPt= undefined,
        mocList= undefined,
        sRegion= undefined,
        toolbarHelpId= undefined,
        showHelpLines=true,
        selectionHelpText= undefined,
        coordinateSys : csysStr = 'EQ_J2000',
        sx:hipsTargetViewSx={},
    }= slotProps.hipsTargetView ?? {};

    const defFormPanelProps= slotProps.formPanel ? {
        help_id: 'embeddedDefaultSearchPanelHelp',
        cancelText:'',
        completeText:'Search', groupKey,
        onError:() => showInfoPopup('Fix errors and search again', 'Error'),
    } : {};

    //makes formPanel's input slot (Stack of UI controls) scrollable when it becomes too tall
    const defFormPanelInputSx = {
        maxHeight: 'calc(100vh - 22.5rem)', //22.5rem is approx total height of all elements in viewport other than input slot
        overflow: 'auto',
    };

    const minSize = doGetSearchTypeOp()===BOX_CHOICE_KEY ? boxMin : min;
    const maxSize = doGetSearchTypeOp()===BOX_CHOICE_KEY ? boxMax : max;

    return (
        <Stack key='targetGroup' alignItems='center' height='100%' paddingBottom={insetSpacial ? 0 : 20}
           onMouseDown={() => {
               setIsHovered(isSearchPanel);
           }}
           sx={{alignSelf: 'stretch', position: 'relative'}}>
            <HiPSTargetView
                {...{
                    key: groupKey,
                    hipsUrl, centerPt:initCenterPt, hipsFOVInDeg, mocList,
                    coordinateSys: CoordinateSys.parse(csysStr) ?? CoordinateSys.EQ_J2000,
                    sRegion, plotId,
                    minSize, maxSize, toolbarHelpId, showHelpLines, selectionHelpText,
                    getWhichOverlay: doGetSearchTypeOp, setWhichOverlay: doToggle ? setSearchTypeOp : undefined,
                    targetKey,
                    sizeKey: sizeEnabled ? sizeKey : undefined, //to draw radius only when size input is enabled
                    polygonKey,
                    boxSizeXKey,
                    boxSizeYKey,
                    boxRotationKey,
                    sx: {minHeight: 300, alignSelf: 'stretch', flexGrow:1, ...hipsTargetViewSx}
                }}/>
            <Sheet
                onMouseEnter={() => {
                    setIsHovered(true);
                    setIsSearchPanel(true);
                }}
                onMouseLeave={() => {
                    setIsSearchPanel(false);
                }}
                {...{className:`FFepsp-content ${insetSpacial ? 'inset' : ''}`,
                    sx: (theme) => (
                        {
                            alignItems: 'center',
                            alignSelf: 'stretch',
                            borderRadius: '5px 5px 2px 2px',
                            border: `3px solid ${theme.vars.palette['neutral']?.softActiveBg}`,
                            position: 'absolute',
                            px: 1/2,
                            bottom: '1.5rem',
                            maxWidth: '50rem',
                            left: 3,
                            opacity: isHovered ? '100%' : '40%',
                            ...slotProps?.searchRoot?.sx
                        })
                }}>
                <CollapsibleGroup variant={'plain'}>
                    <CollapsibleItem {...{
                        componentKey: EMBEDDED_PANEL_KEY, isOpen: initIsPanelOpen, title:'Please select a search type',
                        header: (isOpen) => (<Header {...{
                            isOpen, doSearch, targetKey, sizeKey, polygonKey, searchTypeKey, searchTypeToggleOptions, slotProps,
                            boxSizeXKey, boxSizeYKey, boxRotationKey
                        }}/>),
                        slotProps: {
                            header: {
                                sx: emptyHeaderSx,
                                indicator: isPanelOpen ? <Remove/> : <Add/>,
                                slotProps: {
                                    button: {
                                        component:'div', // since we put a "Search" button inside it
                                    }
                                }
                            },
                            content: {
                                // '>' to prevent the style defined here from bleeding into child collapsibles
                                sx: { '>.MuiAccordionDetails-content.Mui-expanded': { padding: 0 } }
                            }
                        } }}>
                        <Slot component={slotProps.formPanel ? FormPanel : Box}
                              slotProps={defaultsDeep(slotProps.formPanel, {
                                  slotProps : {input: {sx : defFormPanelInputSx}}
                              })}
                              {...defFormPanelProps}
                        >
                            {formTitle && (
                                isString(formTitle)
                                    ? <Typography level='title-lg' color='neutral' mb={1}
                                                  sx={{textAlign: 'center', ...slotProps?.formTitle?.sx}}
                                                  {...slotProps?.formTitle}>
                                        {formTitle}
                                    </Typography>
                                    : formTitle
                            )}
                            <Slot component={SpatialSearch} slotProps={slotProps.spatialSearch}
                                  {...{rootSlotProps:slotProps,insetSpacial,uploadInfo, setUploadInfo, searchTypeOp:doGetSearchTypeOp(),
                                      doToggle,initToggle, nullAllowed, searchTypeToggleOptions}}
                            />
                            {children}
                        </Slot>
                    </CollapsibleItem>
                </CollapsibleGroup>
            </Sheet>
        </Stack>
    );
}


EmbeddedPositionSearchPanel.propTypes= {
    initSelectToggle: string,
    nullAllowed: bool,
    insetSpacial: bool,
    usePosition: bool,
    useBox: bool,
    usePolygon: bool,
    useUpload: bool,
    doSearch: func,
    formTitle: node,
    initArgs: shape({ searchParams: object, urlApi: object, }),
    slotProps: shape({ // all slotProps are optional except for formPanel.onSuccess
        formPanel : shape({
            onSuccess: func,  // note- onSuccess is required for this panel to function like a FormPanel
            component: elementType,
            ...FormPanel.props,
        } ),
        searchRoot: shape({
            sx: object,
        }),
        hipsTargetView: shape({
            plotId: string,
            hipsUrl: string,
            mocList: arrayOf(shape( { mocUrl: string, mocColor: string, title: string} )),
            hipsFOVInDeg: number,
            sRegion: string,
            toolbarHelpId: string,
            showHelpLines: bool,
            selectionHelpText: string,
            sx: object,
            initCenterPt: object,
            coordinateSys: oneOf(['EQ_J2000','GALACTIC']),
        }),
        formTitle: object,
        targetPanel: shape({
            targetKey: string,
            targetPanelExampleRow1: arrayOf(string),
            targetPanelExampleRow2: arrayOf(string),
            sx: object,
        }),
        polygonField: shape({
            polygonKey: string,
            polygonExampleRow1: arrayOf(string),
            polygonExampleRow2: arrayOf(string),
            selectButtonText: string, // empty string will disable button
            cancelSelectionText: string,
            sx: object,
        }),
        sizeInput : shape({
            sizeKey: string,
            min: number,
            max: number,
            initValue: number,
            selectButtonText: string, // empty string will disable button
            cancelSelectionText: string,
            sx: object,
        }),
        boxFields : shape({
            ...BoxSearchInputFields.propTypes,
        }),
        uploadTableSelector: shape({
            component: elementType,
            ...UploadTableSelector.propTypes
        }),
        searchSummary: shape({
            component: elementType,
        }),
        spatialSearch: shape({
            component: elementType,
            searchTypeKey: string,
            children: PropTypes.node,
            sx: object
        } )
    }),
};

const Header = function({
    isOpen, slotProps={}, targetKey, sizeKey, polygonKey, searchTypeKey, searchTypeToggleOptions,
    boxSizeXKey, boxSizeYKey, boxRotationKey
}) {
    const {groupKey} = useContext(FieldGroupCtx);
    const fields= useFieldGroupRerender([targetKey,sizeKey,polygonKey,searchTypeKey, searchTypeToggleOptions, boxSizeXKey, boxSizeYKey, boxRotationKey]);
    // getFieldGroupResults reads the store: referencing fields makes it recompute when they change (React Compiler)
    const reqObj = useMemo(() => fields && getFieldGroupResults(groupKey,true), [fields, groupKey]);

    return (
        isOpen ?
            <div/>:
            <Stack p={0} width={1}>
                <FormPanel
                    onSuccess={slotProps?.formPanel.onSuccess}
                    direction='row'
                    sx={{width:1, alignItems: 'center', justifyContent:'space-between', backgroundColor: 'transparent'}}
                    slotProps={{
                        searchBar: {p:0},
                    }}
                    completeText={slotProps?.formPanel.completeText}
                    cancelText=''>
                    <Stack {...{width:'100%', alignItems:'center'}}>
                        <Slot {...{component:SearchSummary, slotProps:slotProps.searchSummary, request:reqObj,
                            targetKey, sizeKey, polygonKey, searchTypeKey, searchTypeToggleOptions,
                            boxSizeXKey, boxSizeYKey, boxRotationKey}}/>
                    </Stack>
                </FormPanel>
            </Stack>
    );
};


function SearchSummary({
    request, targetKey, sizeKey, polygonKey, searchTypeKey, searchTypeToggleOptions, getSearchType,
    boxSizeXKey, boxSizeYKey, boxRotationKey
}) {
    let {value: searchTypeValue, label: searchTypeLabel} = getSearchType?.(request) ?? {};
    searchTypeValue ??= request?.[searchTypeKey];
    if (searchTypeToggleOptions.length === 1) searchTypeValue ??= searchTypeToggleOptions[0].value;
    if (!searchTypeValue) return false; //since searchTypeValue determines all the following summary info to be displayed

    searchTypeLabel ??= searchTypeToggleOptions.find(({value})=>value===searchTypeValue)?.label ?? searchTypeValue;

    const target = request?.[targetKey];
    const polyCoords = request?.[polygonKey];
    const coordPref = getPreference(MR_FIELD_HIPS_MOUSE_READOUT1, MR_EQJ2000_HMS);
    const coords = searchTypeValue === POLY_CHOICE_KEY ? polyCoords
        : formatWorldPtToStringSimple(target, getEqTypeFromMR(coordPref)); // for cone, point, etc.

    const radius = request?.[sizeKey]; // in degrees
    const boxSizeX = request?.[boxSizeXKey];
    const boxSizeY = request?.[boxSizeYKey];
    const boxRotation = request?.[boxRotationKey];
    const fileName = request?.uploadInfo?.fileName;
    const rows = request?.uploadInfo?.totalRows;

    const summaryFragments = [];
    if (searchTypeValue === CONE_CHOICE_KEY) {
        if (radius) summaryFragments.push(`${toMaxFixed(radius, 6).toString()}° at `);
        summaryFragments.push(coords);
    }
    if (searchTypeValue === POINT_CHOICE_KEY) {
        summaryFragments.push(coords);
    }
    if (searchTypeValue === POLY_CHOICE_KEY && coords) {
        summaryFragments.push(coords);
    }
    if (searchTypeValue === BOX_CHOICE_KEY && boxSizeX && boxSizeY) {
        summaryFragments.push(`${toMaxFixed(boxSizeX, 6).toString()}° x ${toMaxFixed(boxSizeY, 6).toString()}° at ${coords}`);
        if (boxRotation) {
            summaryFragments.push(` rotated by ${toMaxFixed(Number(boxRotation), 3).toString()}° E of N`);
        }
    }
    if (fileName && rows && searchTypeValue === UPLOAD_CHOICE_KEY) {
        summaryFragments.push(`${rows} rows in '${fileName}'`);
    }

    return (
        <Stack>
            <Typography color={'neutral'} level='body-md'>
                <Typography component='span' color={'primary'}>{searchTypeLabel}: </Typography>
                {summaryFragments.join('') || 'NIL'}
            </Typography>
        </Stack>
    );
}

SearchSummary.propTypes = {
    request: object,
    targetKey: string,
    sizeKey: string,
    polygonKey: string,
    boxSizeXKey: string,
    boxSizeYKey: string,
    boxRotationKey: string,
    searchTypeKey: string,
    searchTypeToggleOptions: arrayOf(shape({value: string, label: string})),
    getSearchType: func, // for customizing the logic of how searchType.value and searchType.label is determined
};


function SpatialSearch({rootSlotProps: slotProps, insetSpacial, uploadInfo, setUploadInfo, searchTypeOp, doToggle,
                           initToggle, nullAllowed, searchTypeToggleOptions}) {
    const { searchTypeKey=CONE_AREA_KEY, children, sx } = slotProps.spatialSearch ?? {};

    return (
        <Stack spacing={0.5} sx={{pt: insetSpacial ? 0 : 1, ...sx}}>
            {doToggle && <RadioGroupInputField {...{
                sx:{alignSelf: 'center'},
                fieldKey: searchTypeKey, orientation: 'horizontal',
                tooltip: 'Chose type of search', initialState: {value: initToggle},
                options: searchTypeToggleOptions
            }} />}
            {children}
            {searchTypeOp === CONE_CHOICE_KEY && <ConeOp {...{slotProps,nullAllowed}}/> }
            {searchTypeOp === BOX_CHOICE_KEY && <BoxOp {...{slotProps, nullAllowed}}/> }
            {searchTypeOp === POLY_CHOICE_KEY && <PolyOp {...{slotProps}}/> }
            {searchTypeOp === UPLOAD_CHOICE_KEY && <UploadOp {...{slotProps,uploadInfo,setUploadInfo}}/>}
        </Stack>
    );
}


function ConeOp({slotProps,nullAllowed}) {
    const {
        sizeKey= DEFAULT_SIZE_KEY,
        min= DEFAULT_MIN_SIZE_VALUE,
        max= DEFAULT_MAX_SIZE_VALUE,
        initValue= DEFAULT_INIT_SIZE_VALUE,
        enabled= true,
        sx={},
        selectButtonText= DEFAULT_SELECTION_TEXT,
        instructionsText= DEFAULT_INSTRUCTIONS_CIRCLE,
    }= slotProps.sizeInput ?? {};
    const {
        targetKey=DEF_TARGET_PANEL_KEY,
        inputFieldLabel,
        targetPanelExampleRow1,
        targetPanelExampleRow2,
    }= slotProps.targetPanel ?? {};

    return (
        <Stack>
            <TargetPanel {...{
                sx:{width:DEFAULT_TARGET_PANEL_WIDTH, ...slotProps.targetPanel?.sx},
                key:targetKey, inputFieldLabel,
                fieldKey:targetKey, nullAllowed,
                targetPanelExampleRow1, targetPanelExampleRow2,
                slotProps: {
                    feedback:{sx: {alignSelf:'center'} },
                }
            }}/>
            {enabled && <Stack direction='row' spacing={1}>
                <SizeInputFields {...{
                    fieldKey: sizeKey, showFeedback: true, nullAllowed: false,
                    label: 'Search Radius',
                    initialState: {unit: 'arcsec', value: initValue+'', min, max},
                    sx: {'.ff-Input': {width: 1}, ...sx},
                    slotProps: {
                        feedback:{sx: {alignSelf:'center'} },
                    }
                }} />
                {Boolean(selectButtonText) && <SelectAreaForEmbedded {...{selectButtonText,instructionsText,
                    shape:SelectedShape.cone,sx:{width:'13em'}}}/>}
            </Stack>}
        </Stack>
    );
}

function PolyOp({slotProps}) {
    const {
        polygonKey=DEFAULT_POLYGON_KEY,
        polygonExampleRow1= DEF_AREA_EXAMPLE,
        polygonExampleRow2,
        selectButtonText= DEFAULT_SELECTION_TEXT,
        instructionsText= DEFAULT_INSTRUCTIONS_RECT,
    }= slotProps.polygonField ?? {};


    return (
        <Stack spacing={1}>
            <PolygonField {...{
                hideHiPSPopupPanelOnDismount: false, fieldKey: polygonKey,
                targetDetails: {targetPanelExampleRow1: polygonExampleRow1, targetPanelExampleRow2:polygonExampleRow2},
                placeholder: 'Coordinates',
                manageHiPS:false,
            }} />
            {Boolean(selectButtonText) &&
                <SelectAreaForEmbedded {...{selectButtonText,instructionsText,shape:SelectedShape.rect}}/>}
        </Stack>
    );
}

function BoxOp({slotProps, nullAllowed}) {
    const {
        targetKey=DEF_TARGET_PANEL_KEY,
        inputFieldLabel,
        targetPanelExampleRow1,
        targetPanelExampleRow2,
    }= slotProps.targetPanel ?? {};

    return (
        <Stack>
            <TargetPanel {...{
                sx:{width:DEFAULT_TARGET_PANEL_WIDTH, ...slotProps.targetPanel?.sx},
                key:targetKey,
                inputFieldLabel,
                fieldKey:targetKey,
                nullAllowed,
                targetPanelExampleRow1,
                targetPanelExampleRow2,
                slotProps: {
                    feedback:{sx: {alignSelf:'center'} },
                }
            }}/>
            <BoxSearchInputFields {...{
                boxSizeXKey: DEFAULT_BOX_SIZE_X_KEY,
                boxSizeYKey: DEFAULT_BOX_SIZE_Y_KEY,
                boxRotationKey: DEFAULT_BOX_ROTATION_KEY,
                min: DEFAULT_MIN_SIZE_VALUE * 2,
                max: DEFAULT_MAX_SIZE_VALUE * 2,
                initSizeXState: {value: (DEFAULT_INIT_SIZE_VALUE * 2)+''},
                initSizeYState: {value: (DEFAULT_INIT_SIZE_VALUE * 2)+''},
                selectButtonText: DEFAULT_SELECTION_TEXT,
                instructionsText: DEFAULT_INSTRUCTIONS_RECT,
                ...slotProps.boxFields
            }} />
        </Stack>
    );
}

function UploadOp({slotProps, uploadInfo, setUploadInfo}) {
    const {
        sizeKey= DEFAULT_SIZE_KEY,
        min= 1 / 3600,
        max= 1,
        initValue= DEFAULT_INIT_SIZE_VALUE,
        enabled= true,
        sx,
    }= slotProps.sizeInput ?? {};

    return (
        <Stack pb={0.5}>
            <Slot component={UploadTableSelectorPosCol} //can be overridden by a custom component based on UploadTableSelector
                  {...{uploadInfo, setUploadInfo, ...slotProps?.uploadTableSelector}}/>
            {enabled && <SizeInputFields {...{
                fieldKey: sizeKey, showFeedback: true, nullAllowed: false,
                label: 'Search Radius',
                initialState: {unit: 'arcsec', value: initValue + '', min, max},
                sx: {'.ff-Input': {width: 1}, pt: 0.5, ...sx},
                slotProps: {
                    feedback: {sx: {alignSelf: 'center'}},
                }
            }} />}
        </Stack>
    );
}
