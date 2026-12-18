import {
    convertFitsTableDataType, getAllValuesOfHeader, getBixPix, getBScale, getBZero, getExtName, getExtType,
    getHeader, getHeaderDesc, getNumberHeader, hasFloatingData, hduDimMatches, HdrConst,
    isFitsTableDataTypeArray, isFitsTableDataTypeNumeric, isFitsTableDataTypeSimpleNumeric,
    makeDoubleHeaderParse, makeHeaderParse
} from '../FitsHeaderUtil.js';

/**
 * make a header in the form firefly uses, each key maps to {value,comment,idx}, or an array of them for a repeated key
 * @param {Object} entries - key to value, a value that is an array makes a multi-value header
 * @return {Object}
 */
function makeHeader(entries) {
    let idx= 0;
    return Object.fromEntries(Object.entries(entries).map( ([key,value]) => [
        key,
        Array.isArray(value) ?
            value.map( (v) => ({value:v, comment:`${key} comment ${idx}`, idx:idx++})) :
            {value, comment:`${key} comment`, idx:idx++}
    ]));
}

const makeImagePlot= (header) => ({plotImageId:'id1', plotType:'image', header});
const makeHiPSPlot= (header) => ({plotImageId:'id2', plotType:'hips', header});


describe('Test FitsHeaderUtil header access', () => {

    const header= makeHeader({
        NAXIS:'2', NAXIS1:'1024', NAXIS2:'512', BITPIX:'16', BSCALE:'2.5', BZERO:'32768',
        EXTNAME:'SCI', EXTTYPE:'IMAGE', CRVAL1:'150.25', OBJECT:'m81', BLANKVAL:'',
        HISTORY:['first', 'second', 'third'],
    });

    test('getHeader() returns the value, or the default when the key is missing or empty', () => {
        expect(getHeader(header, 'OBJECT')).toBe('m81');
        expect(getHeader(header, 'NAXIS1')).toBe('1024');
        expect(getHeader(header, 'MISSING')).toBeUndefined();
        expect(getHeader(header, 'MISSING', 'def')).toBe('def');
        expect(getHeader(header, 'BLANKVAL', 'def')).toBe('def');
    });

    test('getHeader() handles missing arguments', () => {
        expect(getHeader(undefined, 'OBJECT', 'def')).toBe('def');
        expect(getHeader(header, undefined, 'def')).toBe('def');
    });

    test('getHeader() reads the header of an image plot, but not of a HiPS plot', () => {
        expect(getHeader(makeImagePlot(header), 'OBJECT')).toBe('m81');
        expect(getHeader(makeImagePlot(undefined), 'OBJECT', 'def')).toBe('def');
        expect(getHeader(makeHiPSPlot(header), 'OBJECT', 'def')).toBe('def');
    });

    test('a multi-value header returns the last value and the last comment', () => {
        expect(getHeader(header, 'HISTORY')).toBe('third');
        expect(getHeaderDesc(header, 'HISTORY')).toBe('HISTORY comment 13');
    });

    test('getHeaderDesc() returns the comment or an empty string', () => {
        expect(getHeaderDesc(header, 'OBJECT')).toBe('OBJECT comment');
        expect(getHeaderDesc(makeImagePlot(header), 'OBJECT')).toBe('OBJECT comment');
        expect(getHeaderDesc(header, 'MISSING')).toBe('');
    });

    test('getAllValuesOfHeader() always returns an array', () => {
        expect(getAllValuesOfHeader(header, 'HISTORY').map( (v) => v.value)).toEqual(['first', 'second', 'third']);
        expect(getAllValuesOfHeader(header, 'OBJECT').map( (v) => v.value)).toEqual(['m81']);
        expect(getAllValuesOfHeader(header, 'MISSING')).toEqual([{}]);
    });

    test('getNumberHeader() converts to a number, or returns the default', () => {
        expect(getNumberHeader(header, 'NAXIS1')).toBe(1024);
        expect(getNumberHeader(header, 'CRVAL1')).toBe(150.25);
        expect(getNumberHeader(header, 'OBJECT')).toBeNaN();
        expect(getNumberHeader(header, 'OBJECT', 7)).toBe(7);
        expect(getNumberHeader(header, 'MISSING', 7)).toBe(7);
        expect(getNumberHeader(header, 'BLANKVAL', 7)).toBe(7);
    });

    test('the named header functions read their header or use their default', () => {
        expect(getExtName(header)).toBe('SCI');
        expect(getExtType(header)).toBe('IMAGE');
        expect(getBixPix(header)).toBe(16);
        expect(getBScale(header)).toBe(2.5);
        expect(getBZero(header)).toBe(32768);

        const empty= makeHeader({});
        expect(getExtName(empty)).toBe('');
        expect(getExtType(empty)).toBe('');
        expect(getBixPix(empty)).toBe(-32);
        expect(getBScale(empty)).toBe(1);
        expect(getBZero(empty)).toBe(0);
        expect(getExtName(undefined)).toBe('');
    });

    test('hasFloatingData() is true only for BITPIX -32 and -64', () => {
        expect(hasFloatingData(makeHeader({BITPIX:'-32'}))).toBe(true);
        expect(hasFloatingData(makeHeader({BITPIX:'-64'}))).toBe(true);
        expect(hasFloatingData(makeHeader({}))).toBe(true); // BITPIX defaults to -32
        ['8', '16', '32', '64'].forEach( (bp) => expect(hasFloatingData(makeHeader({BITPIX:bp}))).toBe(false));
    });

    test('hduDimMatches() compares NAXIS, NAXIS1, NAXIS2 and NAXIS3', () => {
        const cube= {NAXIS:'3', NAXIS1:'100', NAXIS2:'200', NAXIS3:'10'};
        const refPlot= makeImagePlot(makeHeader(cube));
        expect(hduDimMatches(refPlot, makeImagePlot(makeHeader(cube)))).toBe(true);
        expect(hduDimMatches(refPlot, makeImagePlot(makeHeader({...cube, NAXIS3:'11'})))).toBe(false);
        expect(hduDimMatches(refPlot, makeImagePlot(makeHeader({...cube, NAXIS1:'101'})))).toBe(false);
        expect(hduDimMatches(refPlot, makeImagePlot(makeHeader({...cube, NAXIS:'2'})))).toBe(false);
        // a missing NAXIS3 is the same as a NAXIS3 of 1
        expect(hduDimMatches(makeImagePlot(makeHeader({NAXIS:'2', NAXIS1:'5', NAXIS2:'6'})),
            makeImagePlot(makeHeader({NAXIS:'2', NAXIS1:'5', NAXIS2:'6', NAXIS3:'1'})))).toBe(true);
    });

    test('HdrConst keys are the header names', () => {
        Object.entries(HdrConst).forEach( ([key,value]) => expect(value).toBe(key));
    });
});


describe('Test FitsHeaderUtil.makeHeaderParse()', () => {

    const header= makeHeader({
        NAXIS:'2', CRPIX1:'512.5', CRPIX2:'256.5', CDELT2:'-0.001', CTYPE1:'RA---TAN', CTYPE1A:'GLON-TAN',
        CRPIX1A:'10', CRPIX2A:'20', PC1_1:'1', PC1_2:'0',
    });

    test('getValue(), getIntValue() and getDoubleValue()', () => {
        const hp= makeHeaderParse(header);
        expect(hp.header).toBe(header);
        expect(hp.getValue('CTYPE1')).toBe('RA---TAN');
        expect(hp.getValue('MISSING')).toBe('');
        expect(hp.getValue('MISSING', 'def')).toBe('def');
        expect(hp.getIntValue('CRPIX1')).toBe(512);
        expect(hp.getIntValue('MISSING')).toBe(0);
        expect(hp.getIntValue('MISSING', 3)).toBe(3);
        expect(hp.getDoubleValue('CRPIX1')).toBe(512.5);
        expect(hp.getDoubleValue('CTYPE1', 9)).toBe(9);
        expect(hp.getDoubleValue('MISSING')).toBeNaN();
    });

    test('getDoubleOneOfValue() and getIntOneOfValue() use the first key with a number', () => {
        const hp= makeHeaderParse(header);
        expect(hp.getDoubleOneOfValue(['MISSING', 'CTYPE1', 'CDELT2', 'CRPIX1'])).toBe(-0.001);
        expect(hp.getDoubleOneOfValue(['MISSING', 'CTYPE1'])).toBe(0);
        expect(hp.getDoubleOneOfValue(['MISSING'], 5)).toBe(5);
        expect(hp.getIntOneOfValue(['MISSING', 'NAXIS'])).toBe(2);
        expect(hp.getIntOneOfValue(['MISSING'], 5)).toBe(5);
    });

    test('isDefinedHeaderList() uses the alternate WCS letter', () => {
        expect(makeHeaderParse(header).isDefinedHeaderList(['MISSING', 'CTYPE1'])).toBe(true);
        expect(makeHeaderParse(header).isDefinedHeaderList(['MISSING', 'CDELT1'])).toBe(false);
        expect(makeHeaderParse(header, 'A').isDefinedHeaderList(['CTYPE1'])).toBe(true);
        expect(makeHeaderParse(header, 'A').isDefinedHeaderList(['CDELT2'])).toBe(false);
    });

    test('getDoubleAry() reads a numbered range of keys', () => {
        const hp= makeHeaderParse(header);
        expect(hp.getDoubleAry('CRPIX', '', 1, 2)).toEqual([512.5, 256.5]);
        expect(hp.getDoubleAry('CRPIX', 'A', 1, 2)).toEqual([10, 20]);
        expect(hp.getDoubleAry('PC1_', '', 1, 3, -1)).toEqual([1, 0, -1]);
        expect(hp.getDoubleAry('CDELT', '', 1, 2)).toEqual([undefined, -0.001]);
        expect(hp.getDoubleAry('CRPIX', '', 3, 2, 'def')).toBe('def');
    });

    test('hasKeyStartWith()', () => {
        const hp= makeHeaderParse(header);
        expect(hp.hasKeyStartWith('PC1_')).toBe(true);
        expect(hp.hasKeyStartWith('CD1_')).toBe(false);
    });
});


describe('Test FitsHeaderUtil.makeDoubleHeaderParse()', () => {

    const header= makeHeader({CRPIX1:'100.5', OBJECT:'ext', CTYPE1:'RA---TAN', PC1_1:'1'});
    const zeroHeader= makeHeader({CRPIX1:'1.5', CRPIX2:'2.5', OBJECT:'primary', TELESCOP:'WISE', EQUINOX:'2000',
        CD1_1:'0.1', CRVAL1:'10', CRVAL2:'20'});

    test('values in the header are used first', () => {
        const dhp= makeDoubleHeaderParse(header, zeroHeader, '');
        expect(dhp.header).toBe(header);
        expect(dhp.zeroHeader).toBe(zeroHeader);
        expect(dhp.getValue('OBJECT')).toBe('ext');
        expect(dhp.getDoubleValue('CRPIX1')).toBe(100.5);
        expect(dhp.getIntValue('CRPIX1')).toBe(100);
        expect(dhp.getDoubleOneOfValue(['CRPIX2', 'CRPIX1'])).toBe(100.5);
        expect(dhp.getIntOneOfValue(['CRPIX1', 'EQUINOX'])).toBe(100.5);
    });

    test('values missing from the header come from the zero header', () => {
        const dhp= makeDoubleHeaderParse(header, zeroHeader, '');
        expect(dhp.getValue('TELESCOP')).toBe('WISE');
        expect(dhp.getDoubleValue('CRPIX2')).toBe(2.5);
        expect(dhp.getIntValue('EQUINOX')).toBe(2000);
        expect(dhp.getDoubleOneOfValue(['CRPIX2'])).toBe(2.5);
        expect(dhp.getIntOneOfValue(['EQUINOX'])).toBe(2000);
        expect(dhp.hasKeyStartWith('CD1_')).toBe(true);
        expect(dhp.isDefinedHeaderList(['CD1_1'])).toBe(true);
        expect(dhp.getDoubleAry('CRVAL', '', 1, 2)).toEqual([10, 20]);
    });

    test('getDoubleAry() uses the header when it has any of the values', () => {
        const dhp= makeDoubleHeaderParse(header, zeroHeader, '');
        expect(dhp.getDoubleAry('CRPIX', '', 1, 2, -1)).toEqual([100.5, -1]);
        expect(dhp.getDoubleAry('CRVAL', '', 1, 2, -1)).toEqual([10, 20]);
        expect(dhp.getDoubleAry('CRPIX', '', 2, 1, 'def')).toBe('def');
        expect(dhp.getDoubleAry('CRPIX', '', 1, 2)).toEqual([100.5, undefined]);
    });

    test('defaults are used when neither header has the key', () => {
        const dhp= makeDoubleHeaderParse(header, zeroHeader, '');
        expect(dhp.getValue('MISSING', 'def')).toBe('def');
        expect(dhp.getDoubleValue('MISSING', 4)).toBe(4);
        expect(dhp.getIntValue('MISSING', 4)).toBe(4);
        expect(dhp.getDoubleOneOfValue(['MISSING'], 4)).toBe(4);
        expect(dhp.getIntOneOfValue(['MISSING'], 4)).toBe(4);
        expect(dhp.getDoubleAry('CDELT', '', 1, 2, -1)).toBe(-1);
        expect(dhp.getDoubleAry('CDELT', '', 1, 2)).toBeUndefined();
        expect(dhp.hasKeyStartWith('PV')).toBe(false);
        expect(dhp.isDefinedHeaderList(['MISSING'])).toBe(false);
    });

    test('works without a zero header', () => {
        const dhp= makeDoubleHeaderParse(header, undefined, '');
        expect(dhp.getValue('OBJECT')).toBe('ext');
        expect(dhp.getValue('TELESCOP', 'def')).toBe('def');
        expect(dhp.getDoubleValue('CRPIX2', 4)).toBe(4);
        expect(dhp.getIntValue('CRPIX2', 4)).toBe(4);
        expect(dhp.getDoubleOneOfValue(['CRPIX2'], 4)).toBe(4);
        expect(dhp.getIntOneOfValue(['CRPIX2'], 4)).toBe(4);
        expect(dhp.getDoubleAry('CRVAL', '', 1, 2, -1)).toBe(-1);
        expect(dhp.getDoubleAry('CRVAL', '', 1, 2)).toBeUndefined();
        expect(dhp.hasKeyStartWith('CD1_')).toBe(false);
        expect(dhp.isDefinedHeaderList(['CD1_1'])).toBeFalsy();
    });
});


describe('Test FitsHeaderUtil FITS table data types', () => {

    test('convertFitsTableDataType() maps each TFORM type code', () => {
        const expected= {L:'boolean', X:'int', B:'int', I:'int', J:'int', K:'long', A:'string', E:'float',
            D:'double', C:'string', M:'string', P:'string', Q:'string'};
        Object.entries(expected).forEach( ([code,type]) => {
            expect(convertFitsTableDataType(code)).toBe(type);
            expect(convertFitsTableDataType(`1${code}`)).toBe(type);
            expect(convertFitsTableDataType(`3${code}`)).toBe(type);
        });
        expect(convertFitsTableDataType('1PE(200)')).toBe('string');
        expect(convertFitsTableDataType('10E')).toBe('float');
        expect(convertFitsTableDataType('20A')).toBe('string');
        expect(convertFitsTableDataType('100D')).toBe('double');
        expect(convertFitsTableDataType('Z')).toBeUndefined();
    });

    test('isFitsTableDataTypeArray() is true for a repeat count more than 1', () => {
        expect(isFitsTableDataTypeArray('E')).toBeFalsy();
        expect(isFitsTableDataTypeArray('1E')).toBeFalsy();
        expect(isFitsTableDataTypeArray('2E')).toBeTruthy();
        expect(isFitsTableDataTypeArray('9A')).toBeTruthy();
        expect(isFitsTableDataTypeArray('10E')).toBeTruthy();
        expect(isFitsTableDataTypeArray('100D')).toBeTruthy();
    });

    test('isFitsTableDataTypeNumeric() and isFitsTableDataTypeSimpleNumeric()', () => {
        ['B', 'I', 'J', 'K', 'E', 'D', 'X', '1J', '4D'].forEach( (t) => expect(isFitsTableDataTypeNumeric(t)).toBe(true));
        ['L', 'A', 'C', 'M', 'P', 'Q', '8A', 'Z'].forEach( (t) => expect(isFitsTableDataTypeNumeric(t)).toBe(false));
        ['J', '1J', 'E', '1D', 'K'].forEach( (t) => expect(isFitsTableDataTypeSimpleNumeric(t)).toBe(true));
        ['4D', '2E', '10E', 'A', '1L'].forEach( (t) => expect(isFitsTableDataTypeSimpleNumeric(t)).toBe(false));
    });
});
