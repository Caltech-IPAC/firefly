import {getCutoutAwareWorldPtFromTableRow} from '../TableAnalysis.js';
import CoordinateSys from '../../visualize/CoordSys.js';

const SEARCH_RA = 183.8;
const SEARCH_DEC = -16.4;
const FRAME_RA = 183.638654;
const FRAME_DEC = -16.53184;

// A table shaped like the one the server returns for a WISE image search by position: CENTER_COLUMN names the
// image's reference position columns, and in_ra/in_dec hold the search position.
const makeIbeTable = ({subsize, inRa = SEARCH_RA, inDec = SEARCH_DEC} = {}) => ({
    tbl_id: 'ibe',
    request: {subsize},
    highlightedRow: 1,
    totalRows: 2,
    tableMeta: {CENTER_COLUMN: 'crval1;crval2;EQ_J2000'},
    tableData: {
        columns: [{name: 'in_ra'}, {name: 'in_dec'}, {name: 'band'}, {name: 'crval1'}, {name: 'crval2'}],
        data: [
            [inRa, inDec, 1, 10.5, 20.5],
            [inRa, inDec, 1, FRAME_RA, FRAME_DEC],
        ],
    },
});

describe('getCutoutAwareWorldPtFromTableRow:', () => {

    test('cutout table: the search position in in_ra/in_dec', () => {
        const wp = getCutoutAwareWorldPtFromTableRow(makeIbeTable({subsize: 0.1667}));
        expect(wp.x).toBeCloseTo(SEARCH_RA, 10);
        expect(wp.y).toBeCloseTo(SEARCH_DEC, 10);
        expect(wp.cSys).toBe(CoordinateSys.EQ_J2000);
    });

    test('cutout table: subsize and cell values given as strings', () => {
        const wp = getCutoutAwareWorldPtFromTableRow(makeIbeTable({subsize: '0.1667', inRa: '183.8', inDec: '-16.4'}));
        expect(wp.x).toBeCloseTo(SEARCH_RA, 10);
        expect(wp.y).toBeCloseTo(SEARCH_DEC, 10);
    });

    test('no subsize: the center columns of the highlighted row', () => {
        const wp = getCutoutAwareWorldPtFromTableRow(makeIbeTable());
        expect(wp.x).toBeCloseTo(FRAME_RA, 10);
        expect(wp.y).toBeCloseTo(FRAME_DEC, 10);
    });

    test.each([
        ['null', null],
        ['empty text', ''],
        ['only spaces', '  '],
    ])('cutout table with %s in_ra/in_dec: the center columns of the highlighted row', (desc, empty) => {
        const wp = getCutoutAwareWorldPtFromTableRow(makeIbeTable({subsize: 0.1667, inRa: empty, inDec: empty}));
        expect(wp.x).toBeCloseTo(FRAME_RA, 10);
        expect(wp.y).toBeCloseTo(FRAME_DEC, 10);
    });

    test.each([
        ['scanId', {scanId: '01690r'}],
        ['coaddId', {coaddId: '1838m167_ac51'}],
        ['refSourceId', {refSourceId: '1838m167_ac51-000001'}],
    ])('cutout table whose request has a %s: the center columns of the highlighted row', (desc, idParam) => {
        const table = makeIbeTable({subsize: 0.1667});
        table.request = {...table.request, ...idParam};
        const wp = getCutoutAwareWorldPtFromTableRow(table);
        expect(wp.x).toBeCloseTo(FRAME_RA, 10);
        expect(wp.y).toBeCloseTo(FRAME_DEC, 10);
    });

    test('catalog table: the ra/dec of the highlighted row', () => {
        const table = {
            tbl_id: 'cat',
            request: {UserTargetWorldPt: `${SEARCH_RA};${SEARCH_DEC};EQ_J2000`},
            highlightedRow: 1,
            totalRows: 2,
            tableMeta: {},
            tableData: {
                columns: [{name: 'ra'}, {name: 'dec'}],
                data: [[1.5, 2.5], [3.5, 4.5]],
            },
        };
        const wp = getCutoutAwareWorldPtFromTableRow(table);
        expect(wp.x).toBeCloseTo(3.5, 10);
        expect(wp.y).toBeCloseTo(4.5, 10);
    });

    test('no position columns: undefined', () => {
        const table = {
            tbl_id: 'none', request: {}, highlightedRow: 0, totalRows: 1, tableMeta: {},
            tableData: {columns: [{name: 'band'}], data: [[1]]},
        };
        expect(getCutoutAwareWorldPtFromTableRow(table)).toBeUndefined();
    });
});
