/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
/*eslint-env node, jest */

import React from 'react';
import {renderHook} from '@testing-library/react';

import {ConstraintContext} from '../Constraints.js';
import {makePanelConstraintResult, usePanelConstraintFragment} from '../TableSearchHelpers.jsx';

describe('makePanelConstraintResult', () => {

    it('joins the ADQL constraints of an active panel', () => {
        const result= makePanelConstraintResult({
            panelActive: true, panelTitle: 'Timing',
            constraints: {valid: true, errAry: [], adqlConstraintsAry: ['t_min > 1', 't_max < 2']},
        });
        expect(result.adqlConstraint).toBe('t_min > 1 AND t_max < 2');
        expect(result.constraintErrors).toEqual([]);
        expect(result.simpleError).toBe('');
    });

    it('gives no constraints and no search errors for an inactive panel', () => {
        const result= makePanelConstraintResult({
            panelActive: false, panelTitle: 'Timing',
            constraints: {valid: false, errAry: ['bad time'], adqlConstraintsAry: ['t_min > 1']},
        });
        expect(result.adqlConstraint).toBe('');
        expect(result.constraintErrors).toEqual([]);
    });

    it('names the panel in the error when an active panel has an invalid field', () => {
        const result= makePanelConstraintResult({
            panelActive: true, panelTitle: 'Timing',
            constraints: {valid: false, errAry: ['bad time'], adqlConstraintsAry: []},
        });
        expect(result.adqlConstraint).toBe('');
        expect(result.constraintErrors).toEqual(['Error processing Timing constraints: bad time']);
        expect(result.simpleError).toBe('bad time');
    });

    it('uses the default message when an active panel has nothing entered', () => {
        const result= makePanelConstraintResult({
            panelActive: true, panelTitle: 'Timing', defErrorMessage: 'Enter a time',
            constraints: {valid: true, errAry: [], adqlConstraintsAry: []},
        });
        expect(result.constraintErrors).toEqual(['Enter a time']);
    });

    it('uses the SIA constraints for an SIAv2 search', () => {
        const result= makePanelConstraintResult({
            panelActive: true, panelTitle: 'Timing', useSIAv2: true,
            constraints: {valid: true, errAry: [], adqlConstraintsAry: [], siaConstraints: ['TIME=1 2']},
        });
        expect(result.siaConstraints).toEqual(['TIME=1 2']);
        expect(result.constraintErrors).toEqual([]);
    });
});

describe('usePanelConstraintFragment', () => {

    it('replaces the constraint when it changes, and removes it only on unmount', () => {
        const setConstraintFragment= jest.fn();
        const wrapper= ({children}) => (
            <ConstraintContext.Provider value={{setConstraintFragment}}>{children}</ConstraintContext.Provider>);
        const firstResult= {adqlConstraint: 't_min > 1'};
        const secondResult= {adqlConstraint: 't_min > 5'};

        const {rerender, unmount}= renderHook(({constraintResult}) => usePanelConstraintFragment('timing', constraintResult),
            {wrapper, initialProps: {constraintResult: firstResult}});
        rerender({constraintResult: secondResult});
        expect(setConstraintFragment.mock.calls).toEqual([['timing', firstResult], ['timing', secondResult]]);

        unmount();
        expect(setConstraintFragment).toHaveBeenCalledTimes(3);
        expect(setConstraintFragment).toHaveBeenLastCalledWith('timing', '');
    });
});
