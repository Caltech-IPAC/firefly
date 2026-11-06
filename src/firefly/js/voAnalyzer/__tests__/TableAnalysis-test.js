import {MetaConst} from '../../data/MetaConst.js';
import CoordinateSys from '../../visualize/CoordSys.js';
import {getSearchTarget, isDataProductsTable, obsCoreTableHasOnlyImages} from '../TableAnalysis.js';

// an ObsCore table, filtered by the request filters
const makeTable = (filters, enumVals) => ({
    tbl_id: 'obscore-tbl',
    tableMeta: {},
    tableData: {
        columns: [
            {name: 'obs_collection', type: 'char'},
            {name: 'dataproduct_type', type: 'char', ...(enumVals ? {enumVals} : {})},
            {name: 'calib_level', type: 'int'},
        ],
        data: [],
    },
    request: filters ? {filters} : {},
});

describe('obsCoreTableHasOnlyImages', () => {
    test.each([
        [`"dataproduct_type" IN ('image')`, true],
        [`"dataproduct_type" IN ('image','cube')`, true],
        [`"dataproduct_type" IN ('image', 'cube')`, true],             // a space after the comma
        [`"dataproduct_type" in ('IMAGE')`, true],
        [`"dataproduct_type" = 'image'`, true],
        [`"obs_collection" IN ('APASS') _AND_ "dataproduct_type" IN ('image')`, true],  // the reported case
        [`"dataproduct_type" IN ('image') _AND_ "obs_collection" IN ('APASS')`, true],
        [`"obs_collection" IN ('APASS') and "dataproduct_type" IN ('image')`, true],
        [`"calib_level" > 1 _AND_ "obs_collection" IN ('APASS','DSS') _AND_ "dataproduct_type" IN ('cube')`, true],
        [`"dataproduct_type" IN ('image') or "dataproduct_type" = 'cube'`, true],
        [`"obs_collection" IN ('APASS')`, false],
        [`"dataproduct_type" IN ('image','spectrum')`, false],
        [`"dataproduct_type" NOT IN ('image')`, false],
        [`"dataproduct_type" NOT IN ('spectrum')`, false],               // could still be a timeseries
        [`"dataproduct_type" LIKE '%image%'`, false],
        [`"obs_collection" IN ('APASS') or "dataproduct_type" IN ('image')`, false], // an APASS spectrum passes
        [`"dataproduct_type" IN ('image') or "dataproduct_type" = 'spectrum'`, false],
        [`"obs_collection" IN ('image')`, false],                          // image in another column
        ['', false],
    ])('filters %s: %p', (filters, expected) => {
        expect(obsCoreTableHasOnlyImages(makeTable(filters))).toBe(expected);
    });

    test('an enum of only images and cubes needs no filter', () => {
        expect(obsCoreTableHasOnlyImages(makeTable(undefined, 'image,cube'))).toBe(true);
        expect(obsCoreTableHasOnlyImages(makeTable(undefined, 'image,spectrum'))).toBe(false);
    });

    test('a table with no dataproduct_type column', () => {
        const table = makeTable(`"dataproduct_type" IN ('image')`);
        table.tableData.columns = table.tableData.columns.filter((c) => c.name !== 'dataproduct_type');
        expect(obsCoreTableHasOnlyImages(table)).toBe(false);
    });
});

const expectPt = (wp, x, y, csys = CoordinateSys.EQ_J2000) => {
    expect(wp).toBeDefined();
    expect(wp.x).toBeCloseTo(x, 10);
    expect(wp.y).toBeCloseTo(y, 10);
    expect(wp.cSys.toString()).toBe(csys.toString());
};

describe('getSearchTarget: the order the sources are tried', () => {
    const request = {UserTargetWorldPt: '1;2;EQ_J2000'};
    const table = {tableMeta: {[MetaConst.OVERLAY_POSITION]: '3;4;EQ_J2000'}, request};

    test('a search target string is used first', () =>
        expectPt(getSearchTarget(request, table, '5;6;EQ_J2000', '7;8;EQ_J2000'), 5, 6));
    test('then an overlay position string', () =>
        expectPt(getSearchTarget(request, table, undefined, '7;8;EQ_J2000'), 7, 8));
    test('then the table OverlayPosition meta', () =>
        expectPt(getSearchTarget(request, table), 3, 4));
    test('the OverlayPosition meta key is not case sensitive', () =>
        expectPt(getSearchTarget(request, {tableMeta: {overlayposition: '3;4;EQ_J2000'}}), 3, 4));
    test('then the request UserTargetWorldPt', () =>
        expectPt(getSearchTarget(request, {tableMeta: {}}), 1, 2));
    test('with no request, the table request is used', () =>
        expectPt(getSearchTarget(undefined, {tableMeta: {}, request}), 1, 2));
    test('UserTargetWorldPt is used before QUERY', () =>
        expectPt(getSearchTarget({...request, QUERY: `SELECT * FROM t WHERE CONTAINS(POINT('ICRS', s_ra, s_dec), CIRCLE('ICRS', 10, 20, 0.1))=1`}), 1, 2));
    test('a search target in galactic keeps its coordinate system', () =>
        expectPt(getSearchTarget(undefined, undefined, '120;-30;GAL'), 120, -30, CoordinateSys.GALACTIC));
});

describe('getSearchTarget: nothing to find', () => {
    test('no request and no table', () => expect(getSearchTarget()).toBeUndefined());
    test('a request with none of the target parameters', () =>
        expect(getSearchTarget({source: 'https://example.org/data.tbl'})).toBeUndefined());
    test('a search target string that is not a point', () =>
        expect(getSearchTarget(undefined, undefined, 'not a point')).toBeUndefined());
});

describe('getSearchTarget: from an ADQL QUERY', () => {
    test('a CIRCLE gives its center', () =>
        expectPt(getSearchTarget({QUERY:
                `SELECT * FROM ivoa.obscore WHERE CONTAINS(POINT('ICRS', s_ra, s_dec), CIRCLE('ICRS', 10.684, 41.269, 0.05))=1`}),
            10.684, 41.269));
    test('a lower case circle with spaces and a negative dec', () =>
        expectPt(getSearchTarget({QUERY:
                `select * from t where 1=contains(point('ICRS',ra,dec), circle( 'ICRS' , 202.48 , -47.48 , 0.1 ))`}),
            202.48, -47.48));
    test('a POINT gives its position', () =>
        expectPt(getSearchTarget({QUERY:
                `SELECT * FROM t WHERE CONTAINS(POINT('ICRS', 83.63, 22.01), s_region)=1`}), 83.63, 22.01));
    test('the coordinate system of the circle is used', () =>
        expectPt(getSearchTarget({QUERY:
                `SELECT * FROM t WHERE CONTAINS(POINT('GALACTIC', glon, glat), CIRCLE('GALACTIC', 120.5, -30.25, 1))=1`}),
            120.5, -30.25, CoordinateSys.GALACTIC));
    test('a query with no position', () =>
        expect(getSearchTarget({QUERY: `SELECT * FROM ivoa.obscore WHERE obs_collection='APASS'`})).toBeUndefined());
    test('a circle with column names instead of numbers', () =>
        expect(getSearchTarget({QUERY: `SELECT * FROM t WHERE CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', s_ra, s_dec, 1))=1`}))
            .toBeUndefined());
});

describe('getSearchTarget: from the circle in a source URL', () => {
    test('an ADQL parameter', () => {
        const adql = `SELECT * FROM ivoa.obscore WHERE CONTAINS(POINT('ICRS', s_ra, s_dec), CIRCLE('ICRS', 150.1, 2.2, 0.1))=1`;
        expectPt(getSearchTarget({source: `https://example.org/tap/sync?LANG=ADQL&ADQL=${encodeURIComponent(adql)}`}), 150.1, 2.2);
    });
    test('an SIA POS parameter', () =>
        expectPt(getSearchTarget({source: 'https://example.org/sia/query?POS=CIRCLE+150.1+2.2+0.1&FORMAT=all'}), 150.1, 2.2));
    test('an encoded POS parameter', () =>
        expectPt(getSearchTarget({source: 'https://example.org/sia/query?POS=CIRCLE%20150.1%20-2.2%200.1'}), 150.1, -2.2));
    test('a lower case circle in another parameter', () =>
        expectPt(getSearchTarget({source: 'https://example.org/sia/query?REGION=circle+10+20+0.5'}), 10, 20));
    test('POS is used before another parameter with a circle', () =>
        expectPt(getSearchTarget({source: 'https://example.org/q?REGION=circle+10+20+0.5&POS=CIRCLE+30+40+0.5'}), 30, 40));
    test('a POS that is not a circle', () =>
        expect(getSearchTarget({source: 'https://example.org/q?POS=RANGE+10+20+30+40&ID=circle'})).toBeUndefined());
    test('a relative source with circle in its name does not throw', () =>
        expect(getSearchTarget({source: '/data/circle-search.tbl'})).toBeUndefined());
    test('a circle without numbers', () =>
        expect(getSearchTarget({source: 'https://example.org/q?REGION=circle+a+b+1'})).toBeUndefined());
});

describe('isDataProductsTable', () => {
    const CATALOG_COLUMNS = ['ra', 'dec', 'w1mpro', 'w2mpro'];
    const OBSCORE_COLUMNS = ['obs_collection', 'dataproduct_type', 's_ra', 's_dec', 'access_url', 'access_format'];

    /**
     * A table with rows, the given columns and meta.
     * @param {Array.<String>} colNames
     * @param {Object} [tableMeta]
     * @param {Object} [extra] - other table properties, e.g. totalRows or resources
     * @return {TableModel}
     */
    const makeTbl = (colNames, tableMeta = {}, extra = {}) => ({
        tbl_id: 'dp-tbl', totalRows: 3, tableMeta,
        tableData: {columns: colNames.map((name) => ({name, type: 'char'})), data: []},
        ...extra,
    });

    // a DataLink service descriptor resource, as a TAP service sends with an ObsCore table
    const DATALINK_RESOURCE = {
        type: 'meta', utype: 'adhoc:service', ID: 'dl-svc',
        params: [
            {name: 'standardID', value: 'ivo://ivoa.net/std/DataLink#links-1.1'},
            {name: 'accessURL', value: 'https://example.org/datalink/links'},
        ],
        groups: [{name: 'inputParams', params: [{name: 'ID', type: 'char', ref: 'obs_publisher_did'}]}],
    };

    describe('what makes a data products table', () => {
        test('an ObsCore table: access_url, access_format and dataproduct_type', () =>
            expect(isDataProductsTable(makeTbl(OBSCORE_COLUMNS))).toBe(true));
        test('an ImageSourceId meta entry', () =>
            expect(isDataProductsTable(makeTbl(CATALOG_COLUMNS, {[MetaConst.IMAGE_SOURCE_ID]: 'wise'}))).toBe(true));
        test('the deprecated datasetInfoConverterId meta entry', () =>
            expect(isDataProductsTable(makeTbl(CATALOG_COLUMNS, {[MetaConst.DATASET_CONVERTER]: 'wise'}))).toBe(true));
        test('a DataSource meta entry naming a column', () =>
            expect(isDataProductsTable(makeTbl([...CATALOG_COLUMNS, 'fits_path'], {[MetaConst.DATA_SOURCE]: 'fits_path'})))
                .toBe(true));
        test('the DataSource meta key is not case sensitive', () =>
            expect(isDataProductsTable(makeTbl([...CATALOG_COLUMNS, 'fits_path'], {dAtASouRCE: 'fits_path'}))).toBe(true));
        test('a DataSource meta entry listing columns, one of them in the table', () =>
            expect(isDataProductsTable(makeTbl([...CATALOG_COLUMNS, 'file_url'],
                {[MetaConst.DATA_SOURCE]: '[url, file_url, data_url]'}))).toBe(true));
        test.each(['FILE', 'fits', 'Data', 'source', 'url', 'image_url', 'ACCESS_URL'])(
            'a column whose name is a guess at a data source: %s', (colName) =>
                expect(isDataProductsTable(makeTbl([...CATALOG_COLUMNS, colName]))).toBe(true));
        test('a service descriptor', () =>
            expect(isDataProductsTable(makeTbl(CATALOG_COLUMNS, {}, {resources: [DATALINK_RESOURCE]}))).toBe(true));
        test('an s_region column', () =>
            expect(isDataProductsTable(makeTbl([...CATALOG_COLUMNS, 's_region']))).toBe(true));
    });

    describe('what does not', () => {
        test('no table', () => {
            expect(isDataProductsTable(undefined)).toBe(false);
            expect(isDataProductsTable({})).toBe(false);
        });
        test('a table id that is not loaded', () => expect(isDataProductsTable('no-such-table')).toBe(false));
        test('a catalog', () => expect(isDataProductsTable(makeTbl(CATALOG_COLUMNS))).toBe(false));
        test('a table with no rows', () =>
            expect(isDataProductsTable(makeTbl(OBSCORE_COLUMNS, {}, {totalRows: 0}))).toBe(false));
        test('a table with no meta', () =>
            expect(isDataProductsTable(makeTbl(OBSCORE_COLUMNS, undefined, {tableMeta: undefined}))).toBe(false));
        test('half of ObsCore: access_url, but no access_format or dataproduct_type', () => {
            // access_url is also a data source column guess, so use a name that is only ObsCore
            const cols = OBSCORE_COLUMNS.filter((c) => c !== 'access_format' && c !== 'dataproduct_type');
            expect(isDataProductsTable(makeTbl(cols.map((c) => c === 'access_url' ? 'access_estsize' : c)))).toBe(false);
        });
        test('a DataSource meta entry naming a column the table does not have', () =>
            expect(isDataProductsTable(makeTbl(CATALOG_COLUMNS, {[MetaConst.DATA_SOURCE]: 'fits_path'}))).toBe(false));
        test('a resource that is not a service descriptor', () =>
            expect(isDataProductsTable(makeTbl(CATALOG_COLUMNS, {},
                {resources: [{...DATALINK_RESOURCE, utype: 'other'}]}))).toBe(false));
    });

    describe('turning it off', () => {
        test.each(['false', 'FALSE', 'False'])('DataSource %s turns off even an ObsCore table', (value) =>
            expect(isDataProductsTable(makeTbl(OBSCORE_COLUMNS, {[MetaConst.DATA_SOURCE]: value}))).toBe(false));
        test.each(['false', 'FALSE'])('ImageSourceId %s turns off even an ObsCore table', (value) =>
            expect(isDataProductsTable(makeTbl(OBSCORE_COLUMNS, {[MetaConst.IMAGE_SOURCE_ID]: value}))).toBe(false));
        test('the meta keys that turn it off are not case sensitive', () => {
            expect(isDataProductsTable(makeTbl(OBSCORE_COLUMNS, {datasource: 'false'}))).toBe(false);
            expect(isDataProductsTable(makeTbl(OBSCORE_COLUMNS, {IMAGESOURCEID: 'false'}))).toBe(false);
        });
        test('a service descriptor with DataSource false', () =>
            expect(isDataProductsTable(makeTbl(CATALOG_COLUMNS, {[MetaConst.DATA_SOURCE]: 'false'},
                {resources: [DATALINK_RESOURCE]}))).toBe(false));
    });

    test('the meta keys that turn it on are not case sensitive', () => {
        expect(isDataProductsTable(makeTbl(CATALOG_COLUMNS, {imagesourceid: 'wise'}))).toBe(true);
        expect(isDataProductsTable(makeTbl(CATALOG_COLUMNS, {DATASETINFOCONVERTERID: 'wise'}))).toBe(true);
    });
});
