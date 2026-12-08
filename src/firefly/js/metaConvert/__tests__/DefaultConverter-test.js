/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
/*eslint-env node, jest */

import {MetaConst} from '../../data/MetaConst.js';
import CoordinateSys from '../../visualize/CoordSys.js';
import {makeWorldPt} from '../../visualize/Point.js';
import {RequestType} from '../../visualize/RequestType.js';
import {TitleOptions, WPConst} from '../../visualize/WebPlotRequest.js';
import {findADataSourceColumn, makeRequestForUnknown} from '../DefaultConverter.js';

const IMAGE_URL = 'https://irsa.ipac.caltech.edu/data/example/image-1.fits';

/**
 * A table model with one row per data array.
 * @param {Object} tableMeta
 * @param {Array<string>} columnNames
 * @param {Array<Array>} data
 * @return {TableModel}
 */
const makeTable = (tableMeta, columnNames, data) => ({
    tbl_id: 'tbl-unknown', tableMeta, totalRows: data.length,
    tableData: {columns: columnNames.map((name) => ({name})), data},
});

describe('findADataSourceColumn', () => {
    test('finds nothing for no table, a table still loading, or a table with no columns', () => {
        expect(findADataSourceColumn(undefined)).toBe(false);
        expect(findADataSourceColumn({isFetching: true, tableData: {columns: [{name: 'url'}]}})).toBe(false);
        expect(findADataSourceColumn({tableMeta: {}, tableData: {}})).toBe(false);
    });

    test('uses the column the DATA_SOURCE meta names, ignoring case', () => {
        const table = makeTable({[MetaConst.DATA_SOURCE]: 'Product_Link'}, ['url', 'product_link'], []);
        expect(findADataSourceColumn(table)).toEqual({name: 'product_link'});
    });

    test('uses the first column of a DATA_SOURCE list that the table has', () => {
        const table = makeTable({[MetaConst.DATA_SOURCE]: '[missing_col,product_link]'}, ['product_link'], []);
        expect(findADataSourceColumn(table)).toEqual({name: 'product_link'});
    });

    test('a DATA_SOURCE list may have spaces after its commas', () => {
        const table = makeTable({[MetaConst.DATA_SOURCE]: '[missing_col, product_link]'}, ['product_link'], []);
        expect(findADataSourceColumn(table)).toEqual({name: 'product_link'});
    });

    test('DATA_SOURCE false means no column, even when one would be guessed', () => {
        const table = makeTable({[MetaConst.DATA_SOURCE]: 'false'}, ['url'], []);
        expect(findADataSourceColumn(table)).toBe(false);
    });

    test('with no DATA_SOURCE meta, guesses from the usual column names, ignoring case', () => {
        expect(findADataSourceColumn(makeTable({}, ['ra', 'Access_Url'], []))).toEqual({name: 'Access_Url'});
        expect(findADataSourceColumn(makeTable({}, ['FITS'], []))).toEqual({name: 'FITS'});
        expect(findADataSourceColumn(makeTable({}, ['ra', 'dec'], []))).toBeUndefined();
    });
});

describe('makeRequestForUnknown', () => {
    test('makes nothing for a table with no data source column', () => {
        expect(makeRequestForUnknown(makeTable({}, ['ra', 'dec'], [['10', '20']]), 0, true, true)).toEqual({});
    });

    test('makes a single and a standard URL request for the row, with the URL as plot id', () => {
        const table = makeTable({}, ['url'], [['https://example.com/other.fits'], [IMAGE_URL]]);
        const {single, standard, highlightPlotId} = makeRequestForUnknown(table, 1, true, true);
        expect(single.getRequestType()).toBe(RequestType.URI);
        expect(single.getURL()).toBe(IMAGE_URL);
        expect(single.getPlotId()).toBe(IMAGE_URL);
        expect(single.getTitleOptions()).toBe(TitleOptions.FILE_NAME);
        expect(single.getExpectStaticFile()).toBe(true);
        expect(single.getOverlayPosition()).toBeNull();
        expect(standard.map((request) => request.getURL())).toEqual([IMAGE_URL]);
        expect(highlightPlotId).toBe(IMAGE_URL);
    });

    test('makes only the requests asked for', () => {
        const table = makeTable({}, ['url'], [[IMAGE_URL]]);
        expect(Object.keys(makeRequestForUnknown(table, 0, true, false))).toEqual(['single']);
        expect(Object.keys(makeRequestForUnknown(table, 0, false, true))).toEqual(['standard', 'highlightPlotId']);
    });

    test('a column named file makes a request for a server file', () => {
        const table = makeTable({}, ['File'], [['/irsa/data/example/image-1.fits']]);
        const {single} = makeRequestForUnknown(table, 0, true, false);
        expect(single.getRequestType()).toBe(RequestType.FILE);
        expect(single.getFileName()).toBe('/irsa/data/example/image-1.fits');
        expect(single.getPlotId()).toBe('/irsa/data/example/image-1.fits');
        expect(single.getParam(WPConst.INIT_ZOOM_LEVEL)).toBeUndefined();
    });

    test('the overlay position comes from the position columns, then the center columns, then the position meta', () => {
        const columnNames = ['url', 'ra', 'dec', 'glon', 'glat'];
        const data = [[IMAGE_URL, '10.5', '-20.25', '120', '30']];
        const positionColsTable = makeTable({[MetaConst.POSITION_COORD_COLS]: 'ra;dec;EQ_J2000',
            [MetaConst.CENTER_COLUMN]: 'glon;glat;GAL'}, columnNames, data);
        expect(makeRequestForUnknown(positionColsTable, 0, true, false).single.getOverlayPosition())
            .toEqual(makeWorldPt(10.5, -20.25, CoordinateSys.EQ_J2000));

        const centerColsTable = makeTable({[MetaConst.CENTER_COLUMN]: 'glon;glat;GAL'}, columnNames, data);
        expect(makeRequestForUnknown(centerColsTable, 0, true, false).single.getOverlayPosition())
            .toEqual(makeWorldPt(120, 30, CoordinateSys.GALACTIC));

        const positionMetaTable = makeTable({[MetaConst.POSITION_COORD]: '15;25;EQ_J2000'}, columnNames, data);
        expect(makeRequestForUnknown(positionMetaTable, 0, true, false).single.getOverlayPosition())
            .toEqual(makeWorldPt(15, 25, CoordinateSys.EQ_J2000));
    });

    test('a row with blank position cells gets no overlay position', () => {
        const table = makeTable({[MetaConst.CENTER_COLUMN]: 'ra;dec;EQ_J2000'}, ['url', 'ra', 'dec'],
            [[IMAGE_URL, '', null]]);
        expect(makeRequestForUnknown(table, 0, true, false).single.getOverlayPosition()).toBeNull();
    });

    test('an S3 location in the cloud_access column is added to the request', () => {
        const cloudAccess = JSON.stringify({aws: {region: 'us-west-2', bucket_name: 'example-bucket',
            key: 'data/image-1.fits'}});
        const table = makeTable({}, ['url', 'cloud_access'], [[IMAGE_URL, cloudAccess]]);
        const {single} = makeRequestForUnknown(table, 0, true, false);
        expect(single.getURL()).toBe(IMAGE_URL);
        expect(single.getS3Region()).toBe('us-west-2');
        expect(single.getS3Bucket()).toBe('example-bucket');
        expect(single.getS3Key()).toBe('data/image-1.fits');
    });
});
