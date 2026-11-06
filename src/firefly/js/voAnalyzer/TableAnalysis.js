/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
import {get, intersection, isEmpty, isNaN, isString, isUndefined} from 'lodash';
import {MetaConst} from '../data/MetaConst.js';
import {defDataSourceGuesses} from '../metaConvert/DefaultConverter.js';
import {COND_SEP, FILTER_SEP, parseInput} from '../tables/FilterInfo.js';
import {getCornersColumns} from '../tables/TableInfoUtil.js';
import {
    getBooleanMetaEntry, getCellValue, getColumn, getColumns, getMetaEntry, isTableUsingRadians
} from '../tables/TableUtil.js';
import {isDefined} from '../util/WebUtil.js';
import CoordinateSys from '../visualize/CoordSys.js';
import {makeAnyPt, makeWorldPt, parseWorldPt, toNum} from '../visualize/Point.js';
import {isTableExclusiveToPlot} from '../visualize/saga/CatalogWatcher';
import {convertCelestial, convertToJ2000} from '../visualize/VisUtil.js';
import {
    ACCESS_FORMAT, ACCESS_URL, CLOUD_ACCESS, DATALINK_COL_NAMES, DEFAULT_TNAME_OPTIONS, obsPrefix, OBSTAP_CNAMES,
    S_REGION, SSA_COV_UTYPE, SSA_TITLE_UTYPE, UCDCoord
} from './VoConst.js';
import {getObsTabColEntry, getTableModel} from './VoCoreUtils.js';
import {getServiceDescriptors, hasServiceDescriptors, isDataLinkServiceDesc} from './VoDataLinkServDef.js';
import {VoTableRecognizer} from './VoTableRecognizer.js';


export function isOrbitalPathTable(tableOrId) {
    const table = getTableModel(tableOrId);
    if (!table) return false;
    return getBooleanMetaEntry(table, MetaConst.ORBITAL_PATH, false);
}

/**
 * find the center column base on the table model of catalog or image metadata
 * Investigate table metadata a return a CoordColsDescription for two columns that represent and object in the row
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param {boolean} acceptArrayCol - if true then allow of a single column with an array entry for RA and Dec
 * @return {CoordColsDescription|null|undefined}
 */
export function findTableCenterColumns(tableOrId, acceptArrayCol = false) {
    const table = getTableModel(tableOrId);
    const tblRecog = get(table, ['tableData', 'columns']) && VoTableRecognizer.newInstance(table);
    return tblRecog && tblRecog.getCenterColumns(acceptArrayCol);
}

/**
 * find the equatorial J2000 center columns, for a caller that uses the column values as ra/dec without converting them.
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param {boolean} acceptArrayCol - true to also accept a position stored in one column as [ra, dec], instead of in two columns
 * @return {CoordColsDescription|undefined} undefined if no pair is found or it is not EQ_J2000
 */
export function findTableEqCenterColumns(tableOrId, acceptArrayCol = false) {
    const table = getTableModel(tableOrId);
    const tblRecog = get(table, ['tableData', 'columns']) && new VoTableRecognizer(table, UCDCoord.eq.key);
    const cenCols = tblRecog && tblRecog.getCenterColumns(acceptArrayCol);
    return cenCols?.csys === CoordinateSys.EQ_J2000 ? cenCols : undefined;
}

export const isRowTargetCapable= (tbl_id) => Boolean(findTableCenterColumns(tbl_id));

export function findImageCenterColumns(tableOrId) {
    const table = getTableModel(tableOrId);
    const tblRecog = get(table, ['tableData', 'columns']) && VoTableRecognizer.newInstance(table);
    return getMetaEntry(table, MetaConst.IMAGE_COLUMN) && tblRecog?.getImagePtColumnsOnMeta();
}

/**
 * If there are center columns defined with this table then return a WorldPt.
 * A world point is always J2000: a galactic or ecliptic row position is converted, because callers read x and y as
 * ra and dec.
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param row
 * @return {WorldPt|undefined} a J2000 world point or undefined it no center columns exist
 */
export function makeWorldPtUsingCenterColumns(tableOrId, row) {
    const table = getTableModel(tableOrId);
    if (!table || isUndefined(row)) return;
    const cen = findTableCenterColumns(table);
    if (!cen) return;
    const lon= getCellValue(table, row, cen.lonCol);
    const lat= getCellValue(table, row, cen.latCol);
    if (!cen || isUndefined(lon) || isUndefined(lat)) return;
    return convertCelestial(makeWorldPt(lon, lat, cen.csys));
}
/**
 * find ObsCore defined 's_region' column
 * @param table
 * @return {RegionColDescription|null}  return ObsCore defined s_region column
 */
export function findTableRegionColumn(table) {
    const tblRecog = get(table, ['tableData', 'columns']) && VoTableRecognizer.newInstance(table);
    return tblRecog && tblRecog.getRegionColumn();
}

/**
 * @summary check if there is center column or corner columns defined, if so this table has coverage information
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @returns {boolean} True if there  is coverage data in this table
 */
export function hasCoverageData(tableOrId) {
    const table = getTableModel(tableOrId);
    if (!getBooleanMetaEntry(table, MetaConst.COVERAGE_SHOWING, true)) return false;
    if (!table) return false;
    if (!table.totalRows) return false;
    if (isTableExclusiveToPlot(table)) return false;
    return !isEmpty(findTableRegionColumn(table)) || !isEmpty(findTableCenterColumns(table, true)) || !isEmpty(getCornersColumns(table));
}

/**
 * Test to see it this is a catalog. A catalog must have one of the following:
 *  - CatalogOverlayType meta data entry defined and not equal to 'FALSE' and we must be able to find the columns
 *                            either by meta data or by guessing
 *  - We find the columns by some vo standard
 *
 *  Note- if the CatalogOverlayType meta toUpperCase === 'FALSE' then we will treat it as not a catalog no matter how the
 *  vo columns might be defined.
 *
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @return {boolean} True if the table is a catalog
 * @see MetaConst.CATALOG_OVERLAY_TYPE
 */
export function isCatalog(tableOrId) {
    const table = getTableModel(tableOrId);

    if (!table) return false;
    if (isTableWithRegion(table)) return false;
    const {tableMeta, tableData} = table;
    if (!get(tableData, 'columns') || !tableMeta) return false;
    // if (getBooleanMetaEntry(table,MetaConst.COVERAGE_SHOWING,false)) return false;

    if (isOrbitalPathTable(table)) return false;

    const catOverType = getMetaEntry(table, MetaConst.CATALOG_OVERLAY_TYPE)?.toUpperCase();
    if (catOverType === 'FALSE') return false;
    if (isString(catOverType)) {
        if (catOverType === 'IMAGE_PTS') return Boolean(findImageCenterColumns(table));
        else return Boolean(VoTableRecognizer.newInstance(table).getCenterColumns());
    } else {
        return Boolean(VoTableRecognizer.newInstance(table).getVODefinedCenterColumns());
    }
}

export function isTableWithRegion(tableOrId) {
    const table = getTableModel(tableOrId);
    if (!table) return false;

    return Boolean(VoTableRecognizer.newInstance(table).getVODefinedRegionColumn());
}

export function getTableRegionColumn(tableOrId) {
    const table = getTableModel(tableOrId);
    if (!table) return;
    return VoTableRecognizer.newInstance(table).getVODefinedRegionColumn();
}




function getObsCoreTableColumn(tableOrId, name) {
    const entry = getObsTabColEntry(name);
    if (!entry) return;
    const table = getTableModel(tableOrId);
    if (!entry.utype) return getColumn(table, name);
    const tblRec = VoTableRecognizer.newInstance(table);
    let cols = tblRec.getTblColumnsOnUType(entry.utype);
    if (cols.length) {
        if (cols.length === 1) return cols[0];
        const prefUtype = cols.find((c) => c.name === name);
        return prefUtype ? prefUtype : cols[0];
    }
    cols = tblRec.getTblColumnsOnDefinedUCDValue(entry.ucd);
    if (cols.length) {
        if (cols.length === 1) return cols[0];
        const prefUcd = cols.find((c) => c.name === name);
        return prefUcd ? prefUcd : cols[0];
    }
    return getColumn(table, name);
}

/**
 * Return the dataproduct_type column
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @return {TableColumn}
 */
export const getObsCoreProdTypeCol = (tableOrId) => getObsCoreTableColumn(tableOrId, 'dataproduct_type');

/**
 * Return true this table can be access as ObsCore data
 * @param {TableModel|String} tableOrId
 * @return {boolean}
 */
export function hasObsCoreLikeDataProducts(tableOrId) {
    const table = getTableModel(tableOrId);
    const hasUrl = getObsCoreTableColumn(table, ACCESS_URL);
    const hasFormat = getObsCoreTableColumn(table, ACCESS_FORMAT);
    const hasProdType = getObsCoreProdTypeCol(table);
    return Boolean(hasUrl && hasFormat && hasProdType);
}

/**
 * Return true if this table has a datalink service descriptor (treat it like obscore-type table in this case)
 * @param {TableModel|String} tableOrId
 * @return {boolean}
 */
export function hasDataLinkSvcDesc(tableOrId) {
    const table = getTableModel(tableOrId);
    const serDefs  = getServiceDescriptors?.(table) ?? [];
    return serDefs && serDefs.some(isDataLinkServiceDesc);
}


export function isDatalinkTable(tableOrId) {
    const columns = getTableModel(tableOrId)?.tableData?.columns?.map( (c) => c?.name?.toLowerCase() ?? '') ?? [];
    return DATALINK_COL_NAMES.every((cname) => columns.includes(cname));
}

function columnMatches(table, cName) {
    if (!table || !cName) return undefined;
    if (getColumn(table, cName)) return cName;
    const cUp = cName.toUpperCase();
    const col = table.tableData.columns.find((c) => cUp === c.name.toUpperCase());
    return col && col.name;
}

/**
 * Find the data source column if it is defined in the metadata and a column exists with that name.
 * The metadata entry 'DataSource' is case-insensitive matched.
 * The column name is also match case-insensitive.
 * The metadata entry can have two forms 'abc' or '[abc,efe,hij]' if it is the second form then the first
 * entry in the array to match a column is returned. The second form is useful when the code defining the DataSource
 * entry is handling a set of table where the data source could be one of several name such
 * as '[url,fileurl,file_url,data_url,data]'
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @return {boolean|undefined|string} the column name if it exists, if the metadata is not included,
 *                                             false if defined but set to 'false' (case-insensitive)
 */
export function getDataSourceColumn(tableOrId) {
    const table = getTableModel(tableOrId);
    if (!table || !get(table, 'tableData.columns') || !table.tableMeta) return undefined;
    const dsCol = getMetaEntry(table, MetaConst.DATA_SOURCE, '').trim();
    if (!dsCol) return undefined;
    if (dsCol.toLocaleLowerCase() === 'false') return false;

    if (dsCol.startsWith('[') && dsCol.endsWith(']')) {
        const colNames= dsCol.substring(1, dsCol.length - 1).split(',').map((s) => s.trim());
        return columnMatches(table, colNames.find((colName) => columnMatches(table, colName)));
    } else {
        return columnMatches(table, dsCol);
    }
}

/**
 * Guess if this table contains image metadata. It contains image metadata if IMAGE_SOURCE_ID is defined
 * or a DATA_SOURCE column name is defined, or it is an obscore table, or it has service descriptors
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @return {boolean} true if there is image metadata
 * @see MetaConst.DATA_SOURCE
 * @see MetaConst.IMAGE_SOURCE_ID
 */
export function isDataProductsTable(tableOrId) {
    const table = getTableModel(tableOrId);
    if (isEmpty(table)) return false;
    const {tableMeta, totalRows} = table;
    if (!tableMeta || !totalRows) return false;

    const dataSourceColumn = getDataSourceColumn(table);
    if (dataSourceColumn === false) return false;  // DataSource metadata may be specifically set to false, if so disable all metadata processing

    const checkFalse = getMetaEntry(table, MetaConst.IMAGE_SOURCE_ID)?.toUpperCase();
    if (checkFalse === 'FALSE') return false;

    return Boolean(
        getMetaEntry(table, MetaConst.IMAGE_SOURCE_ID) ||
        getMetaEntry(table, MetaConst.DATASET_CONVERTER) ||
        dataSourceColumn ||
        hasObsCoreLikeDataProducts(table) ||
        hasServiceDescriptors(table) ||
        hasGuessedDataProductsColumn(table) ||
        isTableWithRegion(tableOrId));
}


function hasGuessedDataProductsColumn(table) {
    const columns= table?.tableData?.columns ?? [];

    const found= defDataSourceGuesses.some( (n) => columns
        .some( (c) => c.name.toUpperCase()===n));
    return found;
}

/**
 * find the ObsCore defined 'access_url' column
 * @param table
 * @return {TableColumn|null} return ObsCore defined access_url column
 */
export function findTableAccessURLColumn(table) {
    const urlCol = getObsCoreTableColumn(table, ACCESS_URL);
    return isEmpty(urlCol) ? undefined : urlCol;
}

/**
 * return access_format cell data
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param rowIdx
 * @return {string}
 */
export const getObsCoreAccessFormat = (tableOrId, rowIdx) => getObsCoreCellValue(tableOrId, rowIdx, ACCESS_FORMAT);
/**
 * return s_region cell data
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param rowIdx
 * @return {string}
 */
export const getObsCoreSRegion = (tableOrId, rowIdx) => getObsCoreCellValue(tableOrId, rowIdx, S_REGION);
/**
 * return obs_title cell data
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param rowIdx
 * @return {string}
 */
export const getObsTitle = (tableOrId, rowIdx) => {
    return getObsCoreCellValue(tableOrId, rowIdx, 'obs_title');
};

export const getObsReleaseDate = (tableOrId, rowIdx) => {
    const table= getTableModel(tableOrId);
    if (!table) return '';
    return getCellValue(table,rowIdx,'obs_release_date');
};



/**
 * return access_url cell data
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param rowIdx
 * @return {string}
 */
export const getObsCoreAccessURL = (tableOrId, rowIdx) => getObsCoreCellValue(tableOrId, rowIdx, ACCESS_URL);


/**
 * return the cloud access object in the cloud_access column
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param rowIdx
 * @return {CloudAccessData|undefined} the parsed cloud access object
 */
export function getObsCoreCloudAccess(tableOrId, rowIdx) {
    const caStr= getObsCoreCellValue(tableOrId, rowIdx, CLOUD_ACCESS);
    if (!caStr) return;
    try {
        return JSON.parse(caStr);
    }
    catch (e) {} // eslint-disable-line
}

/**
 * return dataproduct_type cell data.
 * and
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param rowIdx
 * @param alwaysLowerCaseString - if data is defined then always return data as a lowercase string
 * @return {string}
 */
export function getObsCoreProdType(tableOrId, rowIdx, alwaysLowerCaseString = true) {
    const v = getObsCoreCellValue(tableOrId, rowIdx, 'dataproduct_type');
    return (isDefined(v) && alwaysLowerCaseString) ? (v + '').toLowerCase() : v;
}

export function getProdTypeGuess(tableOrId, rowIdx) {
    const table = getTableModel(tableOrId);
    if (getObsCoreProdType(table, rowIdx)) {
        return getObsCoreProdType(table, rowIdx) ?? getCellValue(table, rowIdx, 'dataset_type') ?? '';
    } else if (getColumn(table, 'dataset_type')) {
        return getCellValue(table, rowIdx, 'dataset_type') ?? '';
    }
    return '';
}

/**
 * Guess if this table has enough ObsCore attributes to be considered an ObsCore table.
 * - any column contains utype with 'obscore:' prefix
 * - matches 3 or more of ObsCore column names
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @returns {boolean}
 */
export function isObsCoreLike(tableOrId) {
    const tableModel= getTableModel(tableOrId);
    if (!tableModel) return false;
    const cols = getColumns(tableModel);
    if (cols.findIndex((c) => get(c, 'utype', '').startsWith(obsPrefix)) >= 0) {
        return true;
    }
    const v = intersection(cols.map((c) => c.name), OBSTAP_CNAMES);
    return v.length > 2;
}

/**
 * check to see if dataproduct_type cell a votable
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param rowIdx
 * @return {boolean}
 */
export const isFormatVoTable = (tableOrId, rowIdx) => getObsCoreAccessFormat(tableOrId, rowIdx).toLowerCase().includes('votable');

/**
 * check to see if dataproduct_type is a datalink
 * @param {TableModel|String} tableOrId - a table model or a table id
 * @param rowIdx
 * @return {boolean}
 */
export function isFormatDataLink(tableOrId, rowIdx) {
    const accessFormat = getObsCoreAccessFormat(tableOrId, rowIdx).toLowerCase();
    return accessFormat.includes('votable') && accessFormat.includes('content=datalink');
}

export function isFormatPng(tableOrId, rowIdx) {
    const accessFormat = getObsCoreAccessFormat(tableOrId, rowIdx).toLowerCase();
    return accessFormat.includes('jpeg') || accessFormat.includes('jpg') || accessFormat.includes('png');
}

/**
 * Return the position of the highlighted row.
 * A world point is always J2000: a galactic or ecliptic row position is converted, because callers read x and y as
 * ra and dec.
 * @param {TableModel} table
 * @return {WorldPt|Point|undefined}
 */
export function getWorldPtFromTableRow(table) {
    const centerColumns = findTableCenterColumns(table,true);
    if (!centerColumns) return undefined;
    const {lonCol, latCol, csys} = centerColumns;
    let ra, dec, usingRad=false;

    // toNum, not Number: an empty cell (null or '') becomes NaN instead of 0, and the row gets no position
    if (lonCol===latCol) {
        const latlonAry= getCellValue(table,table.highlightedRow, lonCol);
        ra = toNum(latlonAry[0]);
        dec = toNum(latlonAry[1]);
    }
    else {
        ra = toNum(getCellValue(table, table.highlightedRow, lonCol));
        dec = toNum(getCellValue(table, table.highlightedRow, latCol));
        usingRad = isTableUsingRadians(table, [lonCol, latCol]);
    }
    if (isNaN(ra) || isNaN(dec)) return undefined;
    const raDeg = usingRad ? ra * (180 / Math.PI) : ra;
    const decDeg = usingRad ? dec * (180 / Math.PI) : dec;
    return convertToJ2000(makeAnyPt(raDeg, decDeg, csys || CoordinateSys.EQ_J2000));
}

function getObsCoreTableColumnName(tableOrId,name) {
    const col = getObsCoreTableColumn(tableOrId,name);
    return col ? col.name : '';
}

export function getObsCoreCellValue(tableOrId, rowIdx, obsColName) {
    const table= getTableModel(tableOrId);
    if (!table) return '';
    return getCellValue(table, rowIdx, getObsCoreTableColumnName(table, obsColName)) || '';
}
// moved from java, if we decide to use it this is what we had before
export const findTargetName = (columns) => columns.find( (c) => DEFAULT_TNAME_OPTIONS.includes(c));


export function isSSATable(tableOrId) {
    const table= getTableModel(tableOrId);
    if (!table) return false;
    const foundParts= table.tableData.columns
        .filter((c) => {
            if (c?.utype?.toLowerCase().includes(SSA_COV_UTYPE)) return true;
            if (c?.utype?.toLowerCase().includes(SSA_TITLE_UTYPE )) return true;
        });
    return foundParts.length>=2;
}


export function getSearchTargetFromTable(tableOrId) {
    const table= getTableModel(tableOrId);
    if (!table) return;
    const wpFromMeta= parseWorldPt(getMetaEntry(table, MetaConst.SEARCH_TARGET, undefined));
    if (wpFromMeta) return wpFromMeta;
    return getSearchTarget(table?.request, table);
}

export function getSearchTarget(r, tableModel, searchTargetStr, overlayPositionStr) {
    if (!r) r = tableModel?.request;
    if (searchTargetStr) return parseWorldPt(searchTargetStr);
    if (overlayPositionStr) return parseWorldPt(overlayPositionStr);
    const pos = getMetaEntry(tableModel, MetaConst.OVERLAY_POSITION);
    if (pos) return parseWorldPt(pos);
    if (!r) return;
    if (r.UserTargetWorldPt) return parseWorldPt(r.UserTargetWorldPt);
    if (r.QUERY) return extractWorldPtFromADQL(r.QUERY);
    if (r.source?.toLowerCase()?.includes('circle')) return extractCircleFromUrl(r.source);
}

function extractCircleFromUrl(url) {
    let params;
    try {
        params = new URL(url).searchParams;
    } catch {
        return; // not an absolute URL, e.g. a file path with circle in its name
    }
    if (params.has('ADQL')) return extractWorldPtFromADQL(params.get('ADQL'));
    if (params.has('POS')) return extractCircleFromPOS(params.get('POS'));
    const pts = [...params.entries()]
        .map(([, v]) => v)
        .filter((v) => v.toLowerCase()?.includes('circle'))
        .map((cStr) => extractCircleFromPOS(cStr))
        .filter((wp) => wp);
    return (pts.length > 0) ? pts[0] : undefined;
}

function extractCircleFromPOS(circleStr) {
    const c = circleStr?.toLowerCase();
    if (!c?.startsWith('circle')) return;
    const cAry = c.split(' ').filter((s) => s);
    const raNum = cAry[1];
    const decNum = cAry[2];
    if (isNaN(raNum) || isNaN(decNum)) return;
    return makeWorldPt(raNum, decNum);
}

function extractWorldPtFromADQL(adql) {
    // the coordinate system is matched up to its closing quote only: '.*?' could run on to a later quote, e.g. from
    // POINT('GALACTIC', glon, glat) to CIRCLE('GALACTIC', 120.5, -30.25, 1)
    //for case-insensitive capturing of CIRCLE('<cStr>', <lonStr>, <latStr>, <radius>) or POINT('<cStr>', <lonStr>, <latStr>)
    const regExp = /(CIRCLE|POINT)\(\s*'([^']*)'\s*,\s*([\d.-]+)\s*,\s*([\d.-]+).*?\)/i;

    const match = adql.match(regExp);
    if (!match) return;

    const [, , cStr, lonStr, latStr] = match;
    if (!isNaN(Number(lonStr)) && !isNaN(Number(latStr))) {
        return makeWorldPt(lonStr, latStr, CoordinateSys.parse(cStr));
    }
}

/**
 *
 * @param {TableModel} table
 * @param {Array.<DatalinkData>} dataLinkData - if defined, drill down to see if each datalink is an image
 * @return {boolean}
 */
export function obsCoreTableHasOnlyImages(table, dataLinkData=undefined) {
    if (!table) return false;

    if (dataLinkData?.length) {
        const imDatalink= dataLinkData.every( (dl) => dl.dlAnalysis.maybeImage);
        if (!imDatalink) return false;
    }

    const propTypeCol = getObsCoreProdTypeCol(table);
    if (!propTypeCol) return false;
    if (propTypeCol.enumVals) {
        const pTypes = propTypeCol.enumVals.split(',');
        if (pTypes.every((s) => s.toLowerCase() === 'image' || s.toLowerCase() === 'cube')) return true;
    }

    return filtersAllowOnlyImages(table.request?.filters, propTypeCol.name);
}

const IMAGE_PROD_TYPES= ['image', 'cube'];

/**
 * Do the table filters only let image or cube rows through? The filter groups, separated by _AND_, are all applied,
 * so one group that only allows images is enough. In a group, conditions joined only by 'and' need one that allows
 * only images; when there is an 'or' every condition must allow only images.
 * @param {String} filters - the table request filters
 * @param {String} prodTypeColName - the dataproduct_type column name
 * @return {boolean}
 */
function filtersAllowOnlyImages(filters, prodTypeColName) {
    if (!filters) return false;
    return filters.split(FILTER_SEP).some( (group) => {
        const parts= group.split(COND_SEP); // conditions with the ' and ' or ' or ' between them
        const conditions= parts.filter( (p,i) => i%2===0);
        const hasOr= parts.some( (p,i) => i%2===1 && p.trim().toLowerCase()==='or');
        const imageOnly= conditions.map( (c) => isImageOnlyCondition(c, prodTypeColName));
        return hasOr ? imageOnly.every(Boolean) : imageOnly.some(Boolean);
    });
}

/**
 * @param {String} condition - one condition, e.g. "dataproduct_type" IN ('image','cube')
 * @param {String} prodTypeColName
 * @return {boolean} true if the condition only allows images or cubes
 */
function isImageOnlyCondition(condition, prodTypeColName) {
    const [cname, op, val]= parseInput(condition, {removeQuotes:true});
    if (cname.toLowerCase()!==prodTypeColName.toLowerCase()) return false;
    const opL= op.toLowerCase();
    const values= opL==='in' ? val.replace(/^\(|\)$/g, '').split(',') : opL==='=' ? [val] : []; // not NOT IN, LIKE...
    return values.length>0 &&
        values.every( (v) => IMAGE_PROD_TYPES.includes(v.trim().replace(/^'(.*)'$/, '$1').toLowerCase()));
}
