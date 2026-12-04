import {Skeleton, Stack, Typography} from '@mui/joy';
import React, {useContext, useEffect, useState} from 'react';
import {FieldGroupCtx} from 'firefly/ui/FieldGroup';
import {ConstraintContext} from 'firefly/ui/tap/Constraints';
import {useFieldGroupRerender, useFieldGroupValue, useFieldGroupWatch} from 'firefly/ui/SimpleComponent';
import {
    DebugObsCore, getPanelPrefix, makeCollapsibleCheckHeader, makeFieldErrorList, makePanelStatusUpdater
} from 'firefly/ui/tap/TableSearchHelpers';
import {
    makeFullyQualifiedColumn, ADQL_LINE_LENGTH, getTableNameAlias, makeUploadSchema, tapHelpId
} from 'firefly/ui/tap/TapUtil';
import {bool,string,object} from 'prop-types';
import validator from 'validator';
import {ColsShape, getColValidator} from 'firefly/charts/ui/ColumnOrExpression';
import {CheckboxGroupInputField} from '../CheckboxGroupInputField.jsx';
import {InputAreaFieldConnected} from '../InputAreaField.jsx';
import {RadioGroupInputField} from '../RadioGroupInputField.jsx';
import {SingleCol, UploadSingleColumn, UploadTableSelectorSingleCol} from 'firefly/ui/UploadTableSelector';
import {makeFileRequest, MAX_ROW} from 'firefly/tables/TableRequestUtil';
import {COL_TYPE, doFetchTable, isOfType} from 'firefly/tables/TableUtil';

const ObjectIDColumn = 'objectIDColumn';
const tapPanelTitle = 'Object ID Search';
const siaPanelTitle = 'Observation ID Search';
const panelValue = 'ObjectIDMatch';
const TAB_COLUMNS_MSG = 'This will be matched against Object ID(s) entered or uploaded above';
const defaultTblId = 'singleColTable';
const tapEnterList= 'Enter list of object IDs';
const siaEnterList= 'Enter list of observation IDs';
const tapFromTable= 'Load object IDs from a table';
const siaFromTable= 'Load observation IDs from a table';

const SELECT_IN_TOOLTIP=(
        <Typography width='50rem'>
            This option builds the ADQL select statement using a adql 'where IN' instead of using TAP upload.
            Some TAP servers have trouble with upload so using this option may be preferred.
            The results could be slightly different since upload creates more columns.
        </Typography>
);
const panelPrefix = getPanelPrefix(panelValue);
const ENTRY_TYPE='entryType';
const OBJ_ID_ENTRY='objIdEntry';
const ENTER= 'enter';
const UPLOAD= 'upload';

const checkHeaderCtl= makeCollapsibleCheckHeader(getPanelPrefix(panelValue));
const {CollapsibleCheckHeader, collapsibleCheckHeaderKeys}= checkHeaderCtl;

const fldListAry= [UploadSingleColumn, ObjectIDColumn, OBJ_ID_ENTRY,ENTRY_TYPE];
let savedFileName;

export function ObjectIDSearch({cols, capabilities, tableName, columnsModel, useSIAv2}) {
    const [getUploadInfo, setUploadInfo]=  useFieldGroupValue('uploadInfoObjectID');
    const [getSelectInObjList, setSelectInObjList]=  useFieldGroupValue('selectInObjList');
    const [getUseSelectIn, setUseSelectIn]=  useFieldGroupValue('useSelectIn');
    // hidden fields to tell a user-picked Object ID column apart from one set automatically on a table switch
    const [getAutoObjectIDCol, setAutoObjectIDCol]=  useFieldGroupValue('objectIDAutoDefault'); // current table's default
    const [getLastSetObjectIDCol, setLastSetObjectIDCol]=  useFieldGroupValue('objectIDLastSet'); // what this panel last set
    const [getUserPickedObjectIDCol, setUserPickedObjectIDCol]=  useFieldGroupValue('objectIDUserPicked');
    const entryType=  useFieldGroupValue(ENTRY_TYPE)[0]();
    const objIdEntry=  useFieldGroupValue(OBJ_ID_ENTRY)[0]();
    const [working,setWorking]= useState(false);
    const {setConstraintFragment, doingUpload:anotherComponentUpload}= useContext(ConstraintContext);
    const {canUpload=false}= capabilities ?? {};
    const [openMsg, setOpenMsg]= useState(TAB_COLUMNS_MSG);
    const {setVal,getVal,makeFldObj}= useContext(FieldGroupCtx);

    const objIdEntryType = [
        {label: useSIAv2 ? siaEnterList : tapEnterList, value: ENTER},
        {label: useSIAv2 ? siaFromTable : tapFromTable, value: UPLOAD}
    ];

    useFieldGroupRerender([...fldListAry, ...collapsibleCheckHeaderKeys]); // force rerender on any change

    const uploadInfo= getUploadInfo() || undefined;
    const [constraintResult, setConstraintResult] = useState({});
    const posOpenKey= 'objectID-column-selected-table';

    const updatePanelStatus= makePanelStatusUpdater(checkHeaderCtl.isPanelActive(), useSIAv2? 'Observation ID' : 'Object ID');

    useFieldGroupWatch([UploadSingleColumn, OBJ_ID_ENTRY],
        ([uploadCol,objIdEntry],isInit) => {
            if (isInit) return;
            if (uploadCol||objIdEntry) checkHeaderCtl.setPanelActive(true);
        }
    );

    useEffect(() => {
        if (canUpload && getUseSelectIn()==='use') return;
        setUseSelectIn(!canUpload ? 'use' : '');
    },[canUpload]);

    useEffect(() => {
        if (uploadInfo?.columns && savedFileName!==uploadInfo.fileName) {
            checkHeaderCtl.setPanelActive(true);
            savedFileName= uploadInfo.fileName;
        }
    }, [uploadInfo]);

    useEffect(() => {
        if (entryType===UPLOAD) return;
        const ids= objIdEntry?.split(/[,;\s]/).map( (id) => id.trim()).filter( (id) => id);
        setSelectInObjList(ids?.length ? ids : undefined);
    }, [entryType,objIdEntry]);

    useEffect(() => {
        let isActive = false;
        if (useSIAv2) {
            if (checkHeaderCtl.isPanelActive()) isActive = true;
            return;
        }
        const errMsg= 'Object ID searches require identifying a table column containing an Object ID.  Please provide a column name.';
        const prevObjectIDcol = getVal(ObjectIDColumn);
        const defaultObjectIDcol = getDefaultObjectIDval(cols);
        let userPickedCol = getUserPickedObjectIDCol();
        // if the field changed since we last set it, the user picked it (picking the table's default clears the pick)
        if (prevObjectIDcol !== getLastSetObjectIDCol()) {
            userPickedCol = prevObjectIDcol && prevObjectIDcol !== getAutoObjectIDCol() ? prevObjectIDcol : undefined;
            setUserPickedObjectIDCol(userPickedCol);
        }
        // the user's pick stays remembered across tables, and is used wherever this table has that column
        const objectIDcol = userPickedCol && cols.some((col) => col.name === userPickedCol) ? userPickedCol : defaultObjectIDcol;
        setAutoObjectIDCol(defaultObjectIDcol);
        setLastSetObjectIDCol(objectIDcol);
        if (checkHeaderCtl.isPanelActive()) isActive = true;
        setVal(ObjectIDColumn, objectIDcol, {validator: getColValidator(cols, true, false, errMsg), valid: true});
        if (!isActive) checkHeaderCtl.setPanelActive(false); //set PanelActive to false, if it was false before the setVal call above
    }, [columnsModel]);

    useEffect(() => {
        const constraints= makeObjectIDConstraints(makeFldObj(fldListAry), uploadInfo, tableName, cols, canUpload,
            getSelectInObjList(), getUseSelectIn()==='use', anotherComponentUpload,useSIAv2);
        updatePanelStatus(constraints, constraintResult, setConstraintResult,useSIAv2);
    });

    useEffect(() => {
        setConstraintFragment(panelPrefix, constraintResult);
        return () => setConstraintFragment(panelPrefix, '');
    }, [constraintResult]);

    return (
        <CollapsibleCheckHeader title={useSIAv2 ? siaPanelTitle : tapPanelTitle}
                                helpID={tapHelpId(panelPrefix)}
                                message={constraintResult?.simpleError??''} initialStateOpen={false}>
            <Stack {...{mt: 1/2, spacing:1, position:'relative'}}>
                {working &&  <Skeleton/>}

                <Typography level='body-xs'>Performs an exact match on the ID(s) provided, not a spatial search in the neighborhood of the designated objects.</Typography>
                {!canUpload && !useSIAv2 && <Typography level='body-xs'>This search uses "Select IN" style SQL as this service does not support uploads.</Typography>}
                <RadioGroupInputField {...{
                    fieldKey:ENTRY_TYPE, options:objIdEntryType, initialState:{value: 'enter'},
                    orientation:'horizontal', tooltip:`Enter object ID's as list or load from a table`, // eslint-disable-line @stylistic/js/quotes
                }} />

                {entryType===ENTER ?
                    <InputAreaFieldConnected {...{ fieldKey:OBJ_ID_ENTRY, placeholderHighlight: true,
                        placeholder:`Enter one or more object id's separated by commas, semi-colon or space`, // eslint-disable-line @stylistic/js/quotes
                    }}/> :
                    <UploadTableSelectorObjectID {...{uploadInfo,setUploadInfo, setSelectInObjList, getUseSelectIn, setWorking}}/>
                }
                {!useSIAv2 && <SingleCol {...{
                    singleCol: getVal(ObjectIDColumn), cols,
                    openKey: posOpenKey,
                    headerPostTitle: '(from the selected table on the right)',
                    openPreMessage:openMsg,
                    colKey: ObjectIDColumn,
                    colTblId: `${defaultTblId}-${tableName}`, // per-table id, else the popup can show the previous table's columns (same fix as posCol in UploadTableSelector)
                    colName: 'Object ID',
                }} />}
                {canUpload && entryType===UPLOAD && <CheckboxGroupInputField
                    fieldKey='useSelectIn' alignment='horizontal' initialState={{ value: canUpload ? '' : 'use' }}
                    tooltip={SELECT_IN_TOOLTIP}
                    options={[{label:'Use "select IN" style SQL instead of TAP Upload', value:'use'}]}
                />}
                <DebugObsCore {...{constraintResult}}/>
            </Stack>
        </CollapsibleCheckHeader>
    );
}

ObjectIDSearch.propTypes = {
    cols: ColsShape,
    useSIAv2: bool,
    capabilities: object,
    tableName: string,
    columnsModel: object
};

function getDefaultObjectIDval(cols) {
    const colsWithMetaID = cols.filter((col) => { if (col.ucd) {return col.ucd.includes('meta.id');}  });
    if (colsWithMetaID.length === 0) return '';
    const colWithMetaMain = colsWithMetaID.filter((col) => col.ucd.includes('meta.main'));
    //return first instance of meta.id if meta.id;meta.main doesn't exist
    return colWithMetaMain.length === 0 ? colsWithMetaID[0].name : colWithMetaMain[0].name;
}

/**
 * IDs can be written unquoted in the ADQL only when the Object ID column is numeric and every ID is a number,
 * otherwise, they stay as string literals in quotes
 * @param {Array<{name:string, type:string}>} cols - columns of the selected TAP table
 * @param {string} objectIDColName - name of the Object ID column
 * @param {Array<string|number>} ids - the list of ID(s)
 * @returns {boolean}
 */
export function canUnquoteIDs(cols, objectIDColName, ids) {
    const datatype= cols?.find((col) => col.name===objectIDColName)?.type;
    let isValidID;
    if (isOfType(datatype, COL_TYPE.INT)) isValidID= validator.isInt;
    else if (isOfType(datatype, COL_TYPE.FLOAT)) isValidID= validator.isFloat;
    else return false;
    return ids.every((id) => isValidID(String(id)));
}

/**
 * Format the IDs as the comma-separated list inside an ADQL IN clause, wrapping onto new lines when long
 * @param {Array<string|number>} objAry - the IDs
 * @param {boolean} [quoteValues] - false for a numeric column, so IDs are written as number literals
 * @returns {string}
 */
export function makeColsLines(objAry, quoteValues=true) {
    const formatID= (id) => quoteValues ? `'${id}'` : `${id}`;
    const colSingleLine= objAry.map(formatID).join(',') ?? '';
    if (colSingleLine.length < ADQL_LINE_LENGTH) return colSingleLine;

    let multiLineCols = '';
    let line = `\n           ${formatID(objAry[0])}`;
    const objCopy = objAry.slice(1);
    objCopy.forEach((id) => {
        if (id) line+=',';
        if ((line + id).length > ADQL_LINE_LENGTH){
            multiLineCols+= line + '\n';
            line = '           ';
        }
        line += formatID(id);
    });
    multiLineCols += line;
    return multiLineCols;
}

export function UploadTableSelectorObjectID({uploadInfo, setUploadInfo, setSelectInObjList, getUseSelectIn, setWorking}) {
    const [getSingleCol,] = useFieldGroupValue(UploadSingleColumn);
    const [allowColSelection, setAllowColSelection] = useState(true);

    useEffect(() => {
        if (getUseSelectIn() === 'use') {
            setAllowColSelection(false);
            loadTableColumn(getSingleCol(), uploadInfo.serverFile, setSelectInObjList, setWorking);
        }
        else setAllowColSelection(true);
    }, [getSingleCol, getUseSelectIn]);

    return (
        <UploadTableSelectorSingleCol uploadInfo={uploadInfo} setUploadInfo={setUploadInfo}
                                      allowUploadColumnsSelection={allowColSelection}/>
    );
}

async function getColumnFromUploadTable(tableOnServer, columnName) {
    const params= { startIdx : 0, pageSize : MAX_ROW, inclCols : `"${columnName}"` };
    const tableModel= await doFetchTable(makeFileRequest('',tableOnServer,undefined,params));
    return tableModel?.tableData?.data?.map( ([d]) => d);
}

const loadedColumns= new Map();

function loadTableColumn(singleCol,serverFile,setSelectInObjList,setWorking) {
    if (singleCol && serverFile) {
        const cachedCol = loadedColumns.get(serverFile + '---' + singleCol);
        if (cachedCol) {
            setSelectInObjList(cachedCol);
        } else {
            setTimeout(
                async () => {
                    try {
                        setWorking(true);
                        const list = await getColumnFromUploadTable(serverFile, singleCol);
                        loadedColumns.set(serverFile + '---' + singleCol, list);
                        setSelectInObjList(list);
                        setWorking(false);
                    } catch (e) { // eslint-disable-line no-unused-vars
                        setWorking(false);
                        setSelectInObjList(undefined);
                    }
                }, 5);
        }

    } else {
        setSelectInObjList(undefined);
    }
}


function makeObjectIDConstraints(fldObj, uploadInfo, tableName, cols, canUpload, selectInObjList,
                                 useSelectIn, anotherComponentUpload, useSIAv2) {
    const {fileName,serverFile, columns:uploadColumns, totalRows, fileSize}= uploadInfo ?? {};
    const { [UploadSingleColumn]:uploadObjectIDCol, [ObjectIDColumn]:objectIDCol, [ENTRY_TYPE]:entryType }= fldObj;
    const errList= makeFieldErrorList();
    let adqlConstraint;
    let siaConstraints= [];
    const uploadedObjectID = uploadObjectIDCol?.value;
    const objectID = objectIDCol?.value;
    const type= entryType?.value;

    if (type===UPLOAD) {
        errList.checkForError(uploadObjectIDCol);
        errList.checkForError(objectIDCol);
        if (!uploadedObjectID && !objectID) errList.addError('The Uploaded Table and Selected Table Object IDs are not set.');
        else if (!uploadedObjectID) errList.addError('Uploaded Table Object ID is not set');
        else if (!useSIAv2 && !objectID) errList.addError('Selected Table (on the right) Object ID is not set');
    }
    else if (!useSIAv2) {
        if (!objectID) errList.addError('Selected Table (on the right) Object ID is not set');
        else if (!selectInObjList?.length) errList.addError(`Object id's are not set`); // eslint-disable-line @stylistic/js/quotes
    }

    if (useSelectIn || type===ENTER) {

        const preFix= anotherComponentUpload ? getTableNameAlias(tableName) : '';
        const objectIdCol= makeFullyQualifiedColumn(preFix,objectID);
        if (selectInObjList?.length) {
            const str= makeColsLines(selectInObjList, !canUnquoteIDs(cols, objectID, selectInObjList));
            adqlConstraint = `${objectIdCol} IN (${str})`;
            siaConstraints= selectInObjList.map( (id) => `ID=${encodeURIComponent(id)}`);
        }
        else {
            errList.addError(`Enter at least one ${useSIAv2?'observation ID':'object ID'}`);
        }
    }
    else if (!useSIAv2) {
        const preFix= (serverFile && canUpload) ? getTableNameAlias(tableName) : '';
        adqlConstraint = `(ut.${uploadedObjectID} = ${makeFullyQualifiedColumn(preFix,objectID)})`;
    }

    const errAry= errList.getErrors();
    return {
        valid: errAry.length === 0, errAry,
        adqlConstraintsAry: adqlConstraint ? [adqlConstraint] : [],
        siaConstraints,
        TAP_UPLOAD: (useSelectIn || type===ENTER) ? undefined : makeUploadSchema(fileName, serverFile, uploadColumns, totalRows, fileSize),
        uploadFile: fileName
    };
}