/*eslint-env node, jest */

import {canUnquoteIDs, makeColsLines} from '../ObjectIDSearch.jsx';

describe('canUnquoteIDs', () => {

    it('is true for an integer column when every ID is an integer', () => {
        expect(canUnquoteIDs([{name: 'diaObjectId', type: 'long'}], 'diaObjectId', ['170600262592890406', '-42'])).toBe(true);
        // IDs loaded from a table arrive as numbers, or BigInt when too large for a JS number to hold exactly
        expect(canUnquoteIDs([{name: 'diaObjectId', type: 'long'}], 'diaObjectId', [170600262592890406n, 42])).toBe(true);
    });

    it('is false (keep quotes) for an integer column when any ID is not an integer', () => {
        expect(canUnquoteIDs([{name: 'cntr', type: 'long'}], 'cntr', ['1772772', 'abc'])).toBe(false);
        expect(canUnquoteIDs([{name: 'cntr', type: 'long'}], 'cntr', ['1.5'])).toBe(false);
    });

    it('is true for a floating point column when every ID is a number', () => {
        expect(canUnquoteIDs([{name: 'ra', type: 'double'}], 'ra', ['52.98', '-0.5', '.5', '52', '1.5e3'])).toBe(true);
        expect(canUnquoteIDs([{name: 'ra', type: 'float'}], 'ra', [52.98])).toBe(true);
    });

    it('is false (keep quotes) for a floating point column when any ID is not a number', () => {
        expect(canUnquoteIDs([{name: 'ra', type: 'double'}], 'ra', ['52.98', 'abc'])).toBe(false);
        expect(canUnquoteIDs([{name: 'ra', type: 'double'}], 'ra', ['NaN'])).toBe(false);
    });

    it('is false (keep quotes) for a string column, even with numeric-looking IDs', () => {
        expect(canUnquoteIDs([{name: 'designation', type: 'char'}], 'designation', ['1772772'])).toBe(false);
    });

    it('is false (keep quotes) when the column or its type is unknown', () => {
        expect(canUnquoteIDs([{name: 'objid'}], 'objid', ['123'])).toBe(false);
        expect(canUnquoteIDs([{name: 'objid', type: 'long'}], 'otherCol', ['123'])).toBe(false);
        expect(canUnquoteIDs(undefined, 'objid', ['123'])).toBe(false);
    });
});

describe('makeColsLines', () => {

    it('quotes IDs by default', () => {
        expect(makeColsLines(['abc', '123'])).toBe(`'abc','123'`);
    });

    it('writes IDs unquoted, with every digit kept, when quoteValues is false', () => {
        expect(makeColsLines(['170600262592890406', '170600262592890407'], false))
            .toBe('170600262592890406,170600262592890407');
    });

    it('wraps a long list onto multiple lines without quotes when quoteValues is false', () => {
        const ids = Array.from({length: 12}, (_, idx) => `17060026259289040${idx}`);
        const result = makeColsLines(ids, false);
        expect(result).toContain('\n');
        expect(result).not.toContain(`'`);
        expect(result.split(',').map((id) => id.trim())).toEqual(ids);
    });
});
