import {isEmpty} from 'lodash';
import {MetaConst} from '../data/MetaConst.js';
import {getCellValue, getColumn} from '../tables/TableUtil.js';
import {isNumeric} from '../util/WebUtil.js';
import {getDataSourceColumn, getObsCoreCloudAccess} from '../voAnalyzer/TableAnalysis.js';
import CoordinateSys from '../visualize/CoordSys.js';
import {makeWorldPt, parseWorldPt} from '../visualize/Point.js';
import {TitleOptions, WebPlotRequest} from '../visualize/WebPlotRequest.js';

const FILE = 'FILE';

/**
 * Support data that we don't know about
 * @param table
 * @param row
 * @param includeSingle
 * @param includeStandard
 * @return {{}}
 */
export function makeRequestForUnknown(table, row, includeSingle, includeStandard) {

    const {tableMeta: meta} = table;

    const dataSource = findADataSourceColumn(table);
    const cloudAccess= getObsCoreCloudAccess(table,row);
    if (!dataSource) return {};


    let positionWP = null;

    let sAry = meta[MetaConst.POSITION_COORD_COLS] && meta[MetaConst.POSITION_COORD_COLS].split(';');
    if (!sAry) sAry = meta[MetaConst.CENTER_COLUMN] && meta[MetaConst.CENTER_COLUMN].split(';');

    if (!isEmpty(sAry)) {
        const lon = getCellValue(table, row, sAry[0]);
        const lat = getCellValue(table, row, sAry[1]);
        // a row with blank position cells gets no overlay, rather than one at 0,0
        if (isNumeric(lon) && isNumeric(lat)) positionWP = makeWorldPt(Number(lon), Number(lat), CoordinateSys.parse(sAry[2]));
    } else if (meta[MetaConst.POSITION_COORD]) {
        positionWP = parseWorldPt(meta[MetaConst.POSITION_COORD]);
    }



    const retval = {};
    if (includeSingle) {
        retval.single = makeRequest(table, dataSource.name, positionWP, row, cloudAccess);
    }

    if (includeStandard) {
        retval.standard = [makeRequest(table, dataSource.name, positionWP, row, cloudAccess)];
        retval.highlightPlotId = retval.standard[0].getPlotId();
    }

    return retval;

}

// moving objects - never used - keep around for now 11-25-2026
// export function makeRequestSimpleMoving(table, row, includeSingle, includeStandard) {
//
//     const {tableMeta: meta} = table;
//
//
//     const dataSource = findADataSourceColumn(table);
//
//     if (!dataSource) return {};
//
//
//     const sAry = meta[MetaConst.POSITION_COORD_COLS].split(';');
//     if (!sAry || sAry.length !== 3) return [];
//
//     let positionWP = null;
//     if (!isEmpty(sAry)) {
//         const lon = Number(getCellValue(table, row, sAry[0]));
//         const lat = Number(getCellValue(table, row, sAry[1]));
//         const csys = CoordinateSys.parse(sAry[2]);
//         positionWP = makeWorldPt(lon, lat, csys);
//     }
//
//     const retval = {};
//     if (includeSingle) {
//         retval.single = makeMovingRequest(table, row, dataSource.name, positionWP, 'simple-moving-single-' + (row % 24));
//     }
//
//     if (includeStandard) {
//         retval.standard = [makeMovingRequest(table, row, dataSource.name, positionWP, 'simple-moving-single')];
//         retval.highlightPlotId = retval.standard[0].getPlotId();
//     }
//
//     return retval;
//
// }
//
// function makeMovingRequest(table, row, dataSource, positionWP, plotId) {
//     const url = getCellValue(table, row, dataSource);
//     const r = WebPlotRequest.makeURIPlotRequest(url, 'Fits Image');
//     r.setTitleOptions(TitleOptions.FILE_NAME);
//     r.setZoomType(ZoomType.TO_WIDTH_HEIGHT);
//     r.setPlotId(plotId);
//     r.setInitialRangeValues(RangeValues.make2To10SigmaLinear());
//     r.setOverlayPosition(positionWP);
//     return r;
// }

export const defDataSourceGuesses = ['FILE', 'FITS', 'DATA', 'SOURCE', 'URL', 'IMAGE_URL', 'ACCESS_URL'];

export function findADataSourceColumn(table) {
    if (!table || table.isFetching) return false;
    const columns = table?.tableData?.columns;
    if (!columns) return false;
    const dsCol = getDataSourceColumn(table);
    if (dsCol) return getColumn(table, dsCol);
    if (dsCol === false) return false;
    // if dsCol is undefined then start guessing
    const guesses = defDataSourceGuesses.map((g) => g.toUpperCase());
    return columns.find((c) => guesses.includes(c.name.toUpperCase()));
}


/**
 *
 * @param {TableModel} table
 * @param {String} dataSource
 * @param {WorldPt} positionWP
 * @param {number} row
 * @param {CloudAccessData} cloudAccess
 * @return {*}
 */
function makeRequest(table, dataSource, positionWP, row, cloudAccess) {
    if (!table || !dataSource) return null;

    let r;
    const source = getCellValue(table, row, dataSource);
    if (dataSource.toLocaleUpperCase() === FILE) {
        r = WebPlotRequest.makeFilePlotRequest(source);
    } else {
        const {region,bucket_name,key}= cloudAccess?.aws ?? {};
        r = WebPlotRequest.makeNetReferencePlotRequest(source, region, bucket_name, key, 'Data Product');
    }

    r.setTitleOptions(TitleOptions.FILE_NAME);
    r.setPlotId(source);
    r.setExpectStaticFile(true);
    if (positionWP) r.setOverlayPosition(positionWP);

    return r;
}