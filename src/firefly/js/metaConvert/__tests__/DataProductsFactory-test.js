import {MetaConst} from '../../data/MetaConst.js';
import {getDataServiceOptionByTable} from '../../ui/tap/DataServicesOptions.js';
import {DEFAULT_CONVERTER_ID, DEFAULT_DATA_PRODUCTS_COMPONENT_KEY, NO_LIMIT} from '../DataProductConst.js';
import {
    getFactoryTemplateOptions, makeDataProductsConverter, removeAllButSingleConverter, setFactoryTemplateOptions
} from '../DataProductsFactory.js';

// the data service options come from the app options; each test sets what it needs
jest.mock('../../ui/tap/DataServicesOptions.js', () => ({
    ...jest.requireActual('../../ui/tap/DataServicesOptions.js'),
    getDataServiceOptionByTable: jest.fn(),
}));
// The converters' product functions are not called here. Loading their modules pulls in UI components whose
// dependencies (validator/es) Jest does not transform, so they are replaced with stubs.
jest.mock('../AnalysisUtils.js', () => ({
    makeAnalysisGetGridDataProduct: jest.fn(),
    makeAnalysisGetSingleDataProduct: jest.fn(),
    makePngEntry: jest.fn(),
    uploadAndAnalyze: jest.fn(),
}));
jest.mock('../vo/DataLinkProcessor.js', () => ({
    createDataLinkSingleRowItem: jest.fn(),
    createGuessDataType: jest.fn(),
}));
jest.mock('../vo/DatalinkProducts.js', () => ({
    createGridResult: jest.fn(),
    datalinkDescribeThreeColor: jest.fn(),
    getDatalinkRelatedImageGridProduct: jest.fn(),
    getDatalinkSingleDataProduct: jest.fn(),
    getObsCoreRelatedDataProductByFilter: jest.fn(),
    makeDlUrl: jest.fn(),
}));
jest.mock('../vo/ServDescProducts.js', () => ({
    createServDescMenuRet: jest.fn(),
}));
jest.mock('../../templates/lightcurve/LcConverterFactory.js', () => ({  // the SHA and ZTF requests use it
    addCommonReqParams: jest.fn(),
}));

// The factory keeps its options and converter lists by factory key for the life of the module, so each test uses
// its own factory key. The tests of the defaults load a fresh copy of the module.
let keyCnt = 0;
const newFactoryKey = () => `test-factory-${keyCnt++}`;

/**
 * A fresh copy of the factory module, with nothing set yet.
 * @return {Object} the module exports
 */
function freshFactory() {
    let factory;
    jest.isolateModules(() => factory = require('../DataProductsFactory.js'));
    return factory;
}

/**
 * A table with rows and the given columns and meta.
 * @param {Array.<String>} colNames
 * @param {Object} [tableMeta]
 * @param {Object} [extra] - other table properties, e.g. tbl_id or resources
 * @return {TableModel}
 */
const makeTbl = (colNames, tableMeta = {}, extra = {}) => ({
    tbl_id: 'dp-tbl', totalRows: 3, highlightedRow: 0, tableMeta,
    tableData: {columns: colNames.map((name) => ({name, type: 'char'})), data: []},
    ...extra,
});

const CATALOG_COLUMNS = ['ra', 'dec', 'w1mpro'];
const OBSCORE_COLUMNS = ['obs_collection', 'dataproduct_type', 's_ra', 's_dec', 'access_url', 'access_format'];
const DATALINK_COLUMNS = ['ID', 'access_url', 'service_def', 'error_message', 'semantics', 'description',
    'content_type', 'content_length'];
const DATALINK_RESOURCE = {
    type: 'meta', utype: 'adhoc:service', ID: 'dl-svc',
    params: [
        {name: 'standardID', value: 'ivo://ivoa.net/std/DataLink#links-1.1'},
        {name: 'accessURL', value: 'https://example.org/datalink/links'},
    ],
    groups: [{name: 'inputParams', params: [{name: 'ID', type: 'char', ref: 'obs_publisher_did'}]}],
};
// the atlas template is a plain one: simpleCreate returns it with the options applied
const atlasTable = (tableMeta = {}) => makeTbl(CATALOG_COLUMNS, {[MetaConst.IMAGE_SOURCE_ID]: 'atlas', ...tableMeta});

beforeEach(() => {
    jest.clearAllMocks();
    getDataServiceOptionByTable.mockReturnValue({});
});

describe('getDefaultFactoryOptions', () => {
    test('the defaults', () => {
        expect(freshFactory().getDefaultFactoryOptions()).toMatchObject({
            dataProductsComponentKey: DEFAULT_DATA_PRODUCTS_COMPONENT_KEY,
            limitViewerDisplay: NO_LIMIT,
            tableIdList: [], chartIdList: [],
            datalinkTblRequestOptions: {},
            paramNameKeys: [], ucdKeys: [], utypeKeys: [],
        });
    });
    test('is the same object every call', () => {
        const factory = freshFactory();
        expect(factory.getDefaultFactoryOptions()).toBe(factory.getDefaultFactoryOptions());
    });
});

describe('setFactoryTemplateOptions and getFactoryTemplateOptions', () => {
    test('the options set are added over the defaults', () => {
        const key = newFactoryKey();
        setFactoryTemplateOptions(key, {maxPlots: 6, dataProductsComponentKey: 'my-dp'});
        expect(getFactoryTemplateOptions(key)).toMatchObject({maxPlots: 6, dataProductsComponentKey: 'my-dp',
            limitViewerDisplay: NO_LIMIT});
    });
    test('setting them again replaces the options set before', () => {
        const key = newFactoryKey();
        setFactoryTemplateOptions(key, {maxPlots: 6, canGrid: true});
        setFactoryTemplateOptions(key, {maxPlots: 2});
        const options = getFactoryTemplateOptions(key);
        expect(options.maxPlots).toBe(2);
        expect(options.canGrid).toBeUndefined();
    });
    test('each factory key has its own options', () => {
        const key1 = newFactoryKey();
        const key2 = newFactoryKey();
        setFactoryTemplateOptions(key1, {maxPlots: 6});
        setFactoryTemplateOptions(key2, {maxPlots: 2});
        expect(getFactoryTemplateOptions(key1).maxPlots).toBe(6);
        expect(getFactoryTemplateOptions(key2).maxPlots).toBe(2);
    });
    test('the default dataProductsComponentKey becomes the factory key', () => {
        const key = newFactoryKey();
        setFactoryTemplateOptions(key, {maxPlots: 6});
        expect(getFactoryTemplateOptions(key).dataProductsComponentKey).toBe(key);
    });
    test('with no factory key, the DEFAULT_FACTORY options keep the default dataProductsComponentKey', () => {
        const factory = freshFactory();
        factory.setFactoryTemplateOptions(undefined, {maxPlots: 7});
        expect(factory.getFactoryTemplateOptions()).toMatchObject({maxPlots: 7,
            dataProductsComponentKey: DEFAULT_DATA_PRODUCTS_COMPONENT_KEY});
        expect(factory.getFactoryTemplateOptions('DEFAULT_FACTORY').maxPlots).toBe(7);
    });
    test('a factory key with no options gets the defaults', () => {
        const factory = freshFactory();
        expect(factory.getFactoryTemplateOptions()).toBe(factory.getDefaultFactoryOptions());
    });
    test('a factory key with no options does not change the defaults', () => {
        const factory = freshFactory();
        expect(factory.getFactoryTemplateOptions('viewer-1').dataProductsComponentKey).toBe('viewer-1');
        expect(factory.getFactoryTemplateOptions('viewer-2').dataProductsComponentKey).toBe('viewer-2');
        expect(factory.getDefaultFactoryOptions().dataProductsComponentKey).toBe(DEFAULT_DATA_PRODUCTS_COMPONENT_KEY);
    });
});

describe('makeDataProductsConverter: the converter for a table', () => {
    test.each([
        ['wise', {[MetaConst.IMAGE_SOURCE_ID]: 'wise'}, '3a'],             // the wise converter needs a known tbl_id
        ['atlas', {[MetaConst.IMAGE_SOURCE_ID]: 'ATLAS'}],                 // the id is matched in any case
        ['twomass', {[MetaConst.DATASET_CONVERTER]: 'twomass'}],            // the deprecated meta key
        ['ztf', {[MetaConst.IMAGE_SOURCE_ID]: 'ztf'}],
    ])('a mission table: %s', (converterId, tableMeta, tbl_id = 'dp-tbl') => {
        expect(makeDataProductsConverter(makeTbl(CATALOG_COLUMNS, tableMeta, {tbl_id}), newFactoryKey()).converterId)
            .toBe(converterId);
    });
    test('a DataLink table', () =>
        expect(makeDataProductsConverter(makeTbl(DATALINK_COLUMNS, {}, {tbl_id: 'dl-1'}), newFactoryKey()).converterId)
            .toBe('DatalinkStandalone-dl-1'));
    test('an ObsCore table', () =>
        expect(makeDataProductsConverter(makeTbl(OBSCORE_COLUMNS, {}, {tbl_id: 'obs-1'}), newFactoryKey()).converterId)
            .toBe('ObsCore-obs-1'));
    test('a table with a DataLink service descriptor', () =>
        expect(makeDataProductsConverter(makeTbl(CATALOG_COLUMNS, {}, {tbl_id: 'sd-1', resources: [DATALINK_RESOURCE]}),
            newFactoryKey()).converterId).toBe('ServiceDef-sd-1'));
    test('a table with a data source column gets the default converter', () =>
        expect(makeDataProductsConverter(makeTbl([...CATALOG_COLUMNS, 'url']), newFactoryKey()).converterId)
            .toBe(DEFAULT_CONVERTER_ID));
    test('the first template that matches is used: a mission id before ObsCore', () =>
        expect(makeDataProductsConverter(makeTbl(OBSCORE_COLUMNS, {[MetaConst.IMAGE_SOURCE_ID]: 'atlas'}),
            newFactoryKey()).converterId).toBe('atlas'));
    test('a table no template matches', () =>
        expect(makeDataProductsConverter(makeTbl(CATALOG_COLUMNS), newFactoryKey())).toBeUndefined());
    // e.g. makeWiseViewCreate for a tbl_id it does not know
    test('no converter when the template create returns nothing', () =>
        expect(makeDataProductsConverter(makeTbl(CATALOG_COLUMNS, {[MetaConst.IMAGE_SOURCE_ID]: 'wise'}),
            newFactoryKey())).toBeUndefined());
    test('a table still loading does not match a mission id', () =>
        expect(makeDataProductsConverter({...atlasTable(), isFetching: true}, newFactoryKey())).toBeUndefined());
});

describe('makeDataProductsConverter: the options', () => {
    test('the template values are used when no option is set', () => {
        const converter = makeDataProductsConverter(atlasTable(), newFactoryKey());
        expect(converter).toMatchObject({canGrid: true, maxPlots: 5, hasRelatedBands: true, threeColor: false,
            initialLayout: 'single'});
    });
    test('the factory key is the dataProductsComponentKey', () => {
        const key = newFactoryKey();
        const converter = makeDataProductsConverter(atlasTable(), key);
        expect(converter.dataProductsComponentKey).toBe(key);
        expect(converter.options.dataProductsComponentKey).toBe(key);
    });
    test('the factory options override the template', () => {
        const key = newFactoryKey();
        setFactoryTemplateOptions(key, {canGrid: false, maxPlots: 2, initialLayout: 'gridRelated', threeColor: true,
            hasRelatedBands: false, relatedGridImageOrder: ['b', 'a']});
        expect(makeDataProductsConverter(atlasTable(), key)).toMatchObject({canGrid: false, maxPlots: 2,
            initialLayout: 'gridRelated', threeColor: true, hasRelatedBands: false, relatedGridImageOrder: ['b', 'a']});
    });
    test('the data service options override the factory options', () => {
        const key = newFactoryKey();
        setFactoryTemplateOptions(key, {maxPlots: 2, initialLayout: 'gridRelated'});
        getDataServiceOptionByTable.mockReturnValue({maxPlots: 4});
        const table = atlasTable();
        const converter = makeDataProductsConverter(table, key);
        expect(getDataServiceOptionByTable).toHaveBeenCalledWith(MetaConst.DATA_PRODUCTS_FACTORY_OPTIONS, table, {});
        expect(converter).toMatchObject({maxPlots: 4, initialLayout: 'gridRelated'});
    });
    test('the table meta options override the data service options', () => {
        const key = newFactoryKey();
        getDataServiceOptionByTable.mockReturnValue({maxPlots: 4, threeColor: true});
        const table = atlasTable({[MetaConst.DATA_PRODUCTS_FACTORY_OPTIONS]: JSON.stringify({maxPlots: 9})});
        expect(makeDataProductsConverter(table, key)).toMatchObject({maxPlots: 9, threeColor: true});
    });
    test('table meta options can also be set one by one', () => {
        const table = atlasTable({[`${MetaConst.DATA_PRODUCTS_FACTORY_OPTIONS}_maxPlots`]: '3'});
        expect(makeDataProductsConverter(table, newFactoryKey()).maxPlots).toBe(3);
    });
    test('string values from the table meta are converted', () => {
        const table = atlasTable({[MetaConst.DATA_PRODUCTS_FACTORY_OPTIONS]:
                JSON.stringify({maxPlots: '7', canGrid: 'false', threeColor: 'true'})});
        expect(makeDataProductsConverter(table, newFactoryKey())).toMatchObject({maxPlots: 7, canGrid: false,
            threeColor: true});
    });
    test('the converter gets all the combined options', () => {
        const key = newFactoryKey();
        setFactoryTemplateOptions(key, {tableIdBase: 'my-tbl'});
        getDataServiceOptionByTable.mockReturnValue({chartIdBase: 'my-chart'});
        const {options} = makeDataProductsConverter(atlasTable(), key);
        expect(options).toMatchObject({tableIdBase: 'my-tbl', chartIdBase: 'my-chart', limitViewerDisplay: NO_LIMIT});
    });
});

describe('removeAllButSingleConverter', () => {
    test('only the converter kept is used', () => {
        const key = newFactoryKey();
        removeAllButSingleConverter('atlas', key);
        expect(makeDataProductsConverter(atlasTable(), key).converterId).toBe('atlas');
        expect(makeDataProductsConverter(makeTbl(OBSCORE_COLUMNS), key)).toBeUndefined();
        expect(makeDataProductsConverter(makeTbl([...CATALOG_COLUMNS, 'url']), key)).toBeUndefined();
    });
    test('other factories keep all their converters', () => {
        removeAllButSingleConverter('atlas', newFactoryKey());
        expect(makeDataProductsConverter(makeTbl(OBSCORE_COLUMNS, {}, {tbl_id: 'obs-1'}), newFactoryKey()).converterId)
            .toBe('ObsCore-obs-1');
    });
    test('an id no converter has leaves none', () => {
        const key = newFactoryKey();
        removeAllButSingleConverter('no-such-converter', key);
        expect(makeDataProductsConverter(atlasTable(), key)).toBeUndefined();
    });
    test('with no factory key, nothing changes', () => {
        const factory = freshFactory();
        factory.removeAllButSingleConverter('atlas');
        expect(factory.makeDataProductsConverter(makeTbl([...CATALOG_COLUMNS, 'url'])).converterId)
            .toBe(DEFAULT_CONVERTER_ID);
        expect(factory.makeDataProductsConverter(atlasTable()).converterId).toBe('atlas');
    });
});
