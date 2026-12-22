/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
/*eslint-env node, jest */

import React from 'react';
import {act, render} from '@testing-library/react';

import {CompleteButton, NONE} from '../CompleteButton.jsx';

describe('CompleteButton getDoOnClickFunc', () => {

    it('gives the parent a click function that calls the current onSuccess', async () => {
        const firstOnSuccess= jest.fn();
        const currentOnSuccess= jest.fn();
        let clickFunc;
        // the same function on every render, as React Compiler makes a parent's inline one
        const getDoOnClickFunc= (func) => { clickFunc= func; };

        const {rerender}= render(
            <CompleteButton groupKey={NONE} onSuccess={firstOnSuccess} getDoOnClickFunc={getDoOnClickFunc}/>);
        rerender(
            <CompleteButton groupKey={NONE} onSuccess={currentOnSuccess} getDoOnClickFunc={getDoOnClickFunc}/>);
        await act(async () => clickFunc());

        expect(currentOnSuccess).toHaveBeenCalledTimes(1);
        expect(firstOnSuccess).not.toHaveBeenCalled();
    });
});
