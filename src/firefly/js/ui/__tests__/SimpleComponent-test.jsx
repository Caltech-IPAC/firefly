/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
/*eslint-env node, jest */

import React, {useEffect} from 'react';
import '@testing-library/jest-dom';
import {act, render, renderHook, screen} from '@testing-library/react';

import {
    dispatchMountComponent, dispatchMountFieldGroup, dispatchValueChange
} from '../../fieldGroup/FieldGroupCntlr.js';
import {useFieldGroupRerender} from '../SimpleComponent.jsx';

describe('useFieldGroupRerender', () => {
    const mountedGroupKeys= [];

    function mountFieldGroup(groupKey, initialValues) {
        dispatchMountFieldGroup(groupKey, true);
        Object.entries(initialValues).forEach(([fieldKey, value]) => dispatchMountComponent(groupKey, fieldKey, true, value));
        mountedGroupKeys.push(groupKey);
    }

    afterEach(() => act(() => {
        mountedGroupKeys.splice(0).forEach((groupKey) => dispatchMountFieldGroup(groupKey, false));
    }));

    it('gives a component the new value when a watched field changes', () => {
        mountFieldGroup('timing', {timeMode: 'since'});
        function TimeMode() {
            const fields= useFieldGroupRerender(['timeMode'], 'timing');
            return <span>{`mode: ${fields.timeMode?.value}`}</span>;
        }
        render(<TimeMode/>);
        expect(screen.getByText('mode: since')).toBeInTheDocument();

        act(() => dispatchValueChange({groupKey: 'timing', fieldKey: 'timeMode', value: 'range'}));

        expect(screen.getByText('mode: range')).toBeInTheDocument();
    });

    it('includes a value that a child field sets while mounting', () => {
        mountFieldGroup('timing', {});
        function TimeModeField() {
            useEffect(() => dispatchMountComponent('timing', 'timeMode', true, 'since'), []);
            return null;
        }
        function TimingPanel() {
            const fields= useFieldGroupRerender(['timeMode'], 'timing');
            return <div><span>{`mode: ${fields.timeMode?.value}`}</span><TimeModeField/></div>;
        }

        render(<TimingPanel/>);

        expect(screen.getByText('mode: since')).toBeInTheDocument();
    });

    it('returns the same object when only an unwatched field changes', () => {
        mountFieldGroup('timing', {timeMode: 'since', radius: 1});
        const {result}= renderHook(() => useFieldGroupRerender(['timeMode'], 'timing'));
        const fieldsBefore= result.current;

        act(() => dispatchValueChange({groupKey: 'timing', fieldKey: 'radius', value: 2}));

        expect(result.current).toBe(fieldsBefore);
    });

    it('watches every field in the group when no field names are given', () => {
        mountFieldGroup('timing', {timeMode: 'since', radius: 1});
        const {result}= renderHook(() => useFieldGroupRerender(undefined, 'timing'));

        act(() => dispatchValueChange({groupKey: 'timing', fieldKey: 'radius', value: 2}));

        expect(result.current.timeMode.value).toBe('since');
        expect(result.current.radius.value).toBe(2);
    });

    it('follows the new field group when the group key changes', () => {
        mountFieldGroup('timing', {timeMode: 'since'});
        mountFieldGroup('otherTiming', {timeMode: 'range'});
        const {result, rerender}= renderHook(({groupKey}) => useFieldGroupRerender(['timeMode'], groupKey),
            {initialProps: {groupKey: 'timing'}});

        rerender({groupKey: 'otherTiming'});
        expect(result.current.timeMode.value).toBe('range');

        act(() => dispatchValueChange({groupKey: 'otherTiming', fieldKey: 'timeMode', value: 'overlap'}));
        expect(result.current.timeMode.value).toBe('overlap');
    });
});
