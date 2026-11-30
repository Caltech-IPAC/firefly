// the ZTF converter imports this UI module, which jsdom can't load; building a request doesn't use it
jest.mock('firefly/templates/lightcurve/LcResult.jsx', () => ({}));

import {makeIbeGetCutoutCenter} from '../IbeCutoutCenter.js';
import {makeWisePlotRequest} from '../WiseRequestList.js';
import {makeZtfPlotRequest} from '../ZtfRequestList.js';

const SEARCH_RA = 183.8;
const SEARCH_DEC = -16.4;
const FRAME_RA = 183.638654;
const FRAME_DEC = -16.53184;

const makeTable = ({tbl_id = 't1', columns, row, request, tableMeta = {}}) => ({
    tbl_id, totalRows: 1, highlightedRow: 0, request, tableMeta,
    tableData: {columns: columns.map((name) => ({name})), data: [row]},
});

// the microscope's position for row 0, and the center of the image request the converter builds for row 0
const targetAndRequest = (makeReq, table) => {
    const req = makeReq(table, 0, true).single;
    return {wp: makeIbeGetCutoutCenter(makeReq)(table, 0), reqRa: Number(req.getParam('in_ra')), reqDec: Number(req.getParam('in_dec'))};
};

describe('microscope search position on a WISE table', () => {

    const columns = ['scan_id', 'frame_num', 'band', 'in_ra', 'in_dec', 'crval1', 'crval2'];
    const row = ['01690r', '160', '1', `${SEARCH_RA}`, `${SEARCH_DEC}`, `${FRAME_RA}`, `${FRAME_DEC}`];
    const positionSearch = {UserTargetWorldPt: `${SEARCH_RA};${SEARCH_DEC};EQ_J2000`, subsize: 600, sizeUnit: 'arcsec'};
    const tableMeta = {subsize: '0.1667'};

    test('the microscope uses the searched position when WISE images are cutouts', () => {
        const {wp, reqRa, reqDec} = targetAndRequest(makeWisePlotRequest, makeTable({columns, row, tableMeta, request: positionSearch}));
        expect(wp.x).toBeCloseTo(SEARCH_RA, 10);
        expect(wp.y).toBeCloseTo(SEARCH_DEC, 10);
        expect([wp.x, wp.y]).toEqual([reqRa, reqDec]);
    });

    test('the microscope uses the image center when a WISE search named one image', () => {
        const request = {...positionSearch, coaddId: '1839m167_ac51'};
        const {wp, reqRa, reqDec} = targetAndRequest(makeWisePlotRequest, makeTable({columns, row, tableMeta, request}));
        expect(wp.x).toBeCloseTo(FRAME_RA, 10);
        expect(wp.y).toBeCloseTo(FRAME_DEC, 10);
        expect([wp.x, wp.y]).toEqual([reqRa, reqDec]);
    });

    test('the microscope uses the moving object position on a WISE moving object table', () => {
        const table = makeTable({
            columns: [...columns, 'ra_obj', 'dec_obj'], row: [...row, '10.5', '20.5'],
            tableMeta: {...tableMeta, DataType: 'MOS'}, request: {subsize: 0.1},
        });
        const {wp, reqRa, reqDec} = targetAndRequest(makeWisePlotRequest, table);
        expect(wp.x).toBeCloseTo(10.5, 10);
        expect(wp.y).toBeCloseTo(20.5, 10);
        expect([wp.x, wp.y]).toEqual([reqRa, reqDec]);
    });

    test('the converter gives no position when WISE images are not cutouts', () => {
        const request = {UserTargetWorldPt: positionSearch.UserTargetWorldPt};
        expect(makeIbeGetCutoutCenter(makeWisePlotRequest)(makeTable({columns, row, request}), 0)).toBeUndefined();
    });
});

describe('microscope search position on a ZTF table', () => {

    const columns = ['in_ra', 'in_dec', 'field', 'ccdid', 'qid', 'filtercode', 'filefracday', 'expid', 'rfid', 'crval1', 'crval2'];
    const row = [`${SEARCH_RA}`, `${SEARCH_DEC}`, 695, 11, 4, 'zg', '20200101123456', 1, 2, `${FRAME_RA}`, `${FRAME_DEC}`];
    const makeZtfTable = (props) => makeTable({tbl_id: 'sci', columns, row, ...props});

    test('the microscope uses the searched position when ZTF images are cutouts', () => {
        const {wp, reqRa, reqDec} = targetAndRequest(makeZtfPlotRequest, makeZtfTable({request: {size: 0.05, subsize: 0.05}}));
        expect(wp.x).toBeCloseTo(SEARCH_RA, 10);
        expect(wp.y).toBeCloseTo(SEARCH_DEC, 10);
        expect([wp.x, wp.y]).toEqual([reqRa, reqDec]);
    });

    test('the converter gives no position when a ZTF row has no searched position', () => {
        const emptyPos = [null, null, ...row.slice(2)];
        expect(makeIbeGetCutoutCenter(makeZtfPlotRequest)(makeZtfTable({row: emptyPos, request: {size: 0.05, subsize: 0.05}}), 0)).toBeUndefined();
    });
});

describe('microscope search position when the converter fails', () => {

    test('the converter gives no position when it fails to build an image request', () => {
        expect(makeIbeGetCutoutCenter(() => undefined)({}, 0)).toBeUndefined();
        expect(makeIbeGetCutoutCenter(() => ({}))({}, 0)).toBeUndefined();
        expect(makeIbeGetCutoutCenter(() => { throw new Error('bad row'); })({}, 0)).toBeUndefined();
    });
});
