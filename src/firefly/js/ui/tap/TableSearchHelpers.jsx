import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import KeyboardDoubleArrowDown from '@mui/icons-material/KeyboardDoubleArrowDown';

import KeyboardDoubleArrowUp from '@mui/icons-material/KeyboardDoubleArrowUp';
import {Box, IconButton, Stack, Typography} from '@mui/joy';
import HelpIcon from 'firefly/ui/HelpIcon';
import {SwitchInputFieldView} from 'firefly/ui/SwitchInputField';
import {isNil} from 'lodash';
import Prism from 'prismjs';
import PropTypes from 'prop-types';
import React, {useContext, useEffect, useRef} from 'react';
import {CheckboxGroupInputField} from '../CheckboxGroupInputField.jsx';
import {FieldGroupAccordionPanel} from '../panel/AccordionPanel.jsx';
import {RadioGroupInputFieldView} from '../RadioGroupInputFieldView.jsx';
import {useFieldGroupValue} from '../SimpleComponent.jsx';
import {FieldGroupCtx} from '../FieldGroup.jsx';
import {getFieldVal, setFieldValue} from '../../fieldGroup/FieldGroupUtils.js';
import {ConstraintContext} from './Constraints.js';
import {getDataServiceOption} from './DataServicesOptions';
import {showResultTitleDialog} from './ResultTitleDialog';
import {ADQL_QUERY_KEY, makeTapSearchTitle, USER_ENTERED_TITLE} from './TapUtil';
import {InitArgsCtx} from 'firefly/templates/common/InitArgsCtx';

export const HeaderFont = {fontSize: 12, fontWeight: 'bold', alignItems: 'center'};

// Style Helpers
export const LabelWidth = 110;
export const LableSaptail = 65;
export const SpatialWidth = 520;
export const Width_Column = 175;
export const SmallFloatNumericWidth = 12;
export const Width_Time_Wrapper = Width_Column + 30;
export const SpatialPanelWidth = Math.max(Width_Time_Wrapper * 2, SpatialWidth) + LabelWidth + 10;

const DEF_ERR_MSG= 'Constraints Error';


/**
 * make a FieldErrorList object
 * @returns {FieldErrorList}
 */
export const makeFieldErrorList = () => {
    const errors= [];
    const checkForError= ({valid=true, message=''}= {}) => !valid && errors.push(message);
    const addError= (message) => errors.push(message);
    const getErrors= () => [...errors];
    return {checkForError,addError,getErrors};
};

export const getPanelPrefix = (panelTitle) => panelTitle[0].toLowerCase() + panelTitle.substr(1);


function getPanelAdqlConstraint(panelActive, panelTitle,constraintsValid,adqlConstraintsAry,siaConstraints, firstMessage, defErrorMessage=DEF_ERR_MSG, useSIAv2=false) {
    if (!panelActive) return {adqlConstraint:'',constraintErrors:[], siaConstraints:[]};

    if (useSIAv2 && constraintsValid && siaConstraints?.length) {
        return {adqlConstraint: adqlConstraintsAry.join(' AND '), constraintErrors: [], siaConstraints};
    }
    else if (!useSIAv2 && constraintsValid && adqlConstraintsAry?.length) {
        return {adqlConstraint:adqlConstraintsAry.join(' AND '),constraintErrors:[], siaConstraints};
    }
    else {
        const msg= (!constraintsValid && firstMessage) ?
            `Error processing ${panelTitle} constraints: ${firstMessage}` : defErrorMessage;
        return {adqlConstraint:'',constraintErrors:[msg], siaConstraints:[]};
    }
}

export function makeEmptyConstraints() {
    return {
        adqlConstraintsAry: [],
        constraintErrors: [],
        simpleError: '',
    };
}

export function makeConstraintEntry(constraints = {}) {
    return {
        ...constraints,
        constraintErrors: [...(constraints.errAry ?? [])],
        simpleError: constraints.errAry?.[0] ?? '',
    };
}

/**
 * Build the constraint result a panel contributes to the search (see ConstraintContext.setConstraintFragment).
 * This is a pure function: call it during render, from values that are reactive (props, state, field values
 * from hooks), so it is recomputed whenever they change.
 *
 * @param {Object} props
 * @param {boolean} props.panelActive - an inactive panel contributes no constraints and no errors
 * @param {String} props.panelTitle - used in error messages
 * @param {InputConstraints} props.constraints - the panel's constraints, as its make...Constraints function returns them
 * @param {boolean} [props.useSIAv2] - SIA searches use siaConstraints, others use adqlConstraintsAry
 * @param {String} [props.defErrorMessage] - message when the panel is active but has no usable constraint
 * @returns {ConstraintResult}
 */
export function makePanelConstraintResult({panelActive, panelTitle, constraints, useSIAv2=false, defErrorMessage}) {
    const {valid:constraintsValid, errAry=[], adqlConstraintsAry, cutoutType= undefined, uploadFile, TAP_UPLOAD}= constraints;
    const simpleError= constraintsValid ? '' : (errAry[0]|| defErrorMessage || '');
    const {adqlConstraint, constraintErrors, siaConstraints}=
        getPanelAdqlConstraint(panelActive,panelTitle, constraintsValid,adqlConstraintsAry,constraints.siaConstraints,
            errAry[0], defErrorMessage, useSIAv2);
    return { adqlConstraint, constraintErrors, siaConstraints, simpleError, uploadFile, TAP_UPLOAD, cutoutType};
}

/**
 * Publish a panel's constraint result to the search panel (ConstraintContext.setConstraintFragment).
 * The fragment is replaced in place on each change and removed only when the panel unmounts: removing it on every
 * change left a moment when it was missing, and a field change from another panel's effect in that moment
 * let the URL API auto-search run without this panel's constraints.
 * @param {String} panelPrefix - key of the fragment
 * @param {ConstraintResult} constraintResult
 */
export function usePanelConstraintFragment(panelPrefix, constraintResult) {
    const {setConstraintFragment}= useContext(ConstraintContext);
    // setConstraintFragment is a new function on each search panel render, so it is not a dependency
    useEffect(() => {
        setConstraintFragment?.(panelPrefix, constraintResult);
    }, [panelPrefix, constraintResult]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => setConstraintFragment?.(panelPrefix, ''), [panelPrefix]); // eslint-disable-line react-hooks/exhaustive-deps
}



function Header({title, helpID='', checkID, message, enabled=false, panelValue=undefined}) {
    const tooltip = title + ' search is included in the query if checked';
    return (
        <Stack spacing={1} alignItems='center' direction='row'>
            <div onClick={(e) => e.stopPropagation()} title={tooltip}>
                <CheckboxGroupInputField key={checkID} fieldKey={checkID}
                                         initialState={{ value: enabled ? panelValue || title:'', label: '' }}
                                         options={[{label:'', value: panelValue || title}]}
                                         orientation='horizontal'  />
            </div>
            <Typography {...{color:'primary'}}>{title}</Typography>
            <HelpIcon helpId={helpID} component='div' />
            <Typography {...{level:'body-sm', color:'warning'}}>{message}</Typography>
        </Stack>
    );
}

Header.propTypes = {
    title: PropTypes.string,
    helpID: PropTypes.string,
    checkID: PropTypes.string,
    message: PropTypes.string,
    panelValue: PropTypes.string,
    enabled: PropTypes.bool
};

function InternalCollapsibleCheckHeader({sx, title, helpID, children, fieldKey, checkKey, message, initialState, initialStateChecked, panelValue}) {

    return (
        <FieldGroupAccordionPanel header={<Header title={title} helpID={helpID}
                                               enabled={initialStateChecked}
                                               checkID={checkKey} message={message} panelValue={panelValue}/>}
                                  sx={{'& .MuiAccordionDetails-content>.check-header-content': { ml: 3, }, ...sx}}
                                          initialState={initialState} fieldKey={fieldKey} headerStyle={HeaderFont}>
            <Box className='check-header-content'>
                {children}
            </Box>
        </FieldGroupAccordionPanel>

    );
}

// maps the base (or panelId) to a key that can be used in the url api for the initial active state of the panel
export const isPanelActiveInitArg = (base) => `${base}-isPanelActiveInitArg`;

/**
 * Make a collapsible panel header with a checkbox that turns the panel's constraints on or off.
 * Read or set the panel's state from the panel component with useCheckHeaderPanel.
 * @param {String} base - panel id, used to build the field keys
 * @return {{CollapsibleCheckHeader: Function, collapsibleCheckHeaderKeys: Array.<String>,
 *          panelKey: String, panelCheckKey: String, panelValue: String}}
 */
export function makeCollapsibleCheckHeader(base) {
    const panelKey= base+'-panelKey';
    const panelCheckKey= base+'-panelCheckKey';
    const panelValue= base+'-panelEnabled';

    function CollapsibleCheckHeader({sx, title,helpID,message,initialStateOpen, initialStateChecked,children}) {
        const [getPanelActive, setPanelActive] = useFieldGroupValue(panelCheckKey);
        const setPanelOpenStatus = useFieldGroupValue(panelKey)[1];

        // handle the case when url api controls the active state of the panel
        const {initArgs} = useContext(InitArgsCtx);
        const isInitPanelActive = initArgs?.urlApi?.[isPanelActiveInitArg(base)];
        useEffect(() => {
            if (!isNil(isInitPanelActive)) {
                setPanelActive(isInitPanelActive ? panelValue : '');
                setPanelOpenStatus(isInitPanelActive);
            }
        }, [isInitPanelActive]);

        const isActive= getPanelActive() === panelValue;
        return (
            <InternalCollapsibleCheckHeader {...{sx, title, helpID, checkKey:panelCheckKey, fieldKey:panelKey,
                                            message: isActive ? message:'', initialStateChecked, panelValue,
                                            initialState:{value: initialStateOpen}}} >
                {children}
            </InternalCollapsibleCheckHeader>
        );
    }

    return {CollapsibleCheckHeader, collapsibleCheckHeaderKeys: [panelKey,panelCheckKey], panelKey, panelCheckKey, panelValue};
}

/**
 * Read and set the state of a panel whose header was made by makeCollapsibleCheckHeader.
 * Use panelActive during render; it updates when the header's checkbox changes.
 * isPanelActive() reads the current value at call time, for use inside effects and callbacks.
 * @param {Object} checkHeaderCtl - the object returned by makeCollapsibleCheckHeader
 * @param {String} checkHeaderCtl.panelKey - field key of the panel's open/closed state
 * @param {String} checkHeaderCtl.panelCheckKey - field key of the panel's checkbox
 * @param {String} checkHeaderCtl.panelValue - the checkbox value when the panel is active
 * @return {{panelActive: boolean, isPanelActive: Function, setPanelActive: Function, setPanelOpen: Function}}
 */
export function useCheckHeaderPanel({panelKey, panelCheckKey, panelValue}) {
    const {groupKey}= useContext(FieldGroupCtx);
    const panelActive= useFieldGroupValue(panelCheckKey)[0]() === panelValue;
    return {
        panelActive,
        isPanelActive: () => getFieldVal(groupKey, panelCheckKey) === panelValue,
        setPanelActive: (active) => setFieldValue(groupKey, panelCheckKey, active ? panelValue : ''),
        setPanelOpen: (open) => setFieldValue(groupKey, panelKey, open),
    };
}


export function NavButtons({setServicesShowing, servicesShowing, currentPanel, setNextPanel, lockService=false}) {

    return (
        <Stack {...{direction:'column', justifyContent:'center', spacing:.5, alignItems:'flex-end', mr:.2,
            sx:{ 'button': {width:'80px', maxHeight:22 } }
        }}>
            {!lockService && <ShowServicesButton {...{setServicesShowing,servicesShowing}}/>}
            <GotoPanelButton {...{setNextPanel,currentPanel}}/>
        </Stack>

        // <div style={{display:'flex', flexDirection:'column', margin:'5px 5px 0 60px'}}>
        //     <ShowServicesButton {...{setServicesShowing,servicesShowing}/>
        //     <GotoPanelButton {...{sx:{mt:1/2}, setNextPanel,currentPanel}}/>
        // </div>
    );
}

export const ADQL= 'adql';
export const SINGLE= 'basic';
export const OBSCORE= 'obscore';
export const ANY= 'any';
const HIDE='HIDE';
const SHOW='SHOW';

function ShowServicesButton({setServicesShowing, servicesShowing }) {
    const currState= servicesShowing ? SHOW : HIDE;
    const options= [
        {label:'Show', startDecorator: <KeyboardDoubleArrowUp/>, value:SHOW, tooltip:'Show other TAP services'},
        {label:'Hide', startDecorator: <KeyboardDoubleArrowDown/>, value:HIDE, tooltip:'Hide other TAP services'}
    ];

    return (
            <RadioGroupInputFieldView {...{
                options, value:currState, label:'TAP Services: ', orientation:'horizontal', buttonGroup:true,
                slotProps: {button: {sx: {'--Button-minHeight' : 22, '--Button-gap': '.2rem', }}},
                onChange:() => setServicesShowing(!servicesShowing)
            }}/>
    );
}

function GotoPanelButton({currentPanel, setNextPanel}) {
    const options= [ {label:'UI assisted', value:SINGLE}, {label:'Edit ADQL', value:ADQL}];
    const tooltip= 'Please select an interface type to use';

    return (
            <RadioGroupInputFieldView {...{
                options, value:currentPanel,
                label:'View: ', orientation:'horizontal', tooltip, buttonGroup:true, inline:true,
                onChange: () => setNextPanel(currentPanel===SINGLE ? ADQL : SINGLE)
            }}/>
    );
}

export function TableTypeButton({sx, lockToObsCore, setLockToObsCore}) {
    const tooltip= lockToObsCore ? 'Selected an image Search' : 'Selected search for catalog or other tables';

    return (
        <SwitchInputFieldView  {...{
            sx,
            slotProps: {
                input: {
                    sx:{ '--Switch-trackWidth': '20px', '--Switch-trackHeight': '12px', }
                }
            },
            size:'sm',
            endDecorator: 'Use Image Search (ObsTAP)',
            tooltip, value: lockToObsCore,
            onChange: () => setLockToObsCore(!lockToObsCore)
        }}/>
    );
}

export function DebugObsCore({constraintResult, includeSia=true}) {

    const {current:divElementRef}= useRef({divElement:undefined});

    useEffect(() => {
        divElementRef.divElement&& Prism.highlightAllUnder(divElementRef.divElement);// highlight help text/code snippets
    });
    if (!getDataServiceOption('debug')) return false;

    const siaFrag= (
        <>
            <span style={{fontStyle: 'italic', fontSize: 'smaller'}}>sia: </span>
            <code style={{fontSize: 'smaller'}}>
                { constraintResult?.siaConstraints?.join('&')}
            </code>
        </>
    );

    const adqlFrag = (
        <code className='language-sql' style={{background: 'none'}}>
            {constraintResult?.adqlConstraint}
        </code>
    );

    return (
        <div ref={(c) => divElementRef.divElement = c} style={{marginTop: 5}}>
            <span style={{fontStyle: 'italic', fontSize: 'smaller'}}>adql: </span>
            <span>
                {constraintResult?.adqlConstraint ? adqlFrag : <span>&#8709;</span>}
            </span> <br/>
            {includeSia && siaFrag}
        </div> );
}



export function TitleCustomizeButton({groupKey, defaultTitle}) {
    const [getUserTitle,setUserTitle]= useFieldGroupValue(USER_ENTERED_TITLE,groupKey);

    const onClick = () => {
        const defTitle = defaultTitle;
        showResultTitleDialog(getUserTitle(), defTitle, (newTitle) =>
            setUserTitle(newTitle === defTitle ? undefined : newTitle)
        );
    };

    const title = getUserTitle() || defaultTitle;
    if (!title) return null;

    return (
            <Stack direction='row' alignItems='center' sx={{pl:3}}>
                <IconButton onClick={onClick} sx={{minWidth:0}}>
                    <EditOutlinedIcon/>
                </IconButton>
                <Typography
                    {...{
                        level: 'body-sm',
                        sx: {
                            textAlign:'left',
                            width: '13rem',
                            textWrap: 'nowrap',
                            textOverflow: 'ellipsis',
                            overflow: 'hidden'
                        }
                    }}
                >
                    <Typography level='title-md'>Title: </Typography>
                    {title}
                </Typography>

            </Stack>
    );
}

export function TapTitleCustomizeButton({groupKey, tapBrowserState, selectBy}) {
    const [getADQL,] = useFieldGroupValue(ADQL_QUERY_KEY, groupKey);

    const defaultTitle =
        selectBy === 'adql'
            ? makeTapSearchTitle(getADQL(), tapBrowserState.serviceUrl)
            : makeTapSearchTitle(undefined, tapBrowserState.serviceUrl, tapBrowserState.tableName);

    return (
        <TitleCustomizeButton
            groupKey={groupKey}
            defaultTitle={defaultTitle}
        />
    );
}





/**
 * @typedef {Object} FieldErrorList
 * @prop {Function} addError - add a string error message, addError(string)
 * @prop {Function} checkForError - check and FieldGroupField for errors and add if found, checkForError(field)
 * @prop {Function} getErrors - return the arrays of errors, const errAry= errList.getErrors()
 */

/**
 * @typedef {Object} InputConstraints
 *
 * @prop {boolean} valid
 * @prop {Array.<String>} errAry
 * @props {Array.<String>} adqlConstraintsAry
 * @props {Array.<String>} siaConstraints
 * @props {Array.<String>} constraintErrors
 */

/**
 * @typedef {Object} ConstraintResult
 *
 * @prop {String} adqlConstraint
 * @props {Array.<String>} adqlConstraintErrors
 * @props {Array.<String>} siaConstraints
 * @props {Array.<String>} siaConstraintErrors
 * @prop {String} simpleError
 * @prop {boolean } upload
 * @prop {Array.<String>} uploadColumns
 * @prop {Object} TAP_UPLOAD
 * @prop {String} uploadFile
 */
