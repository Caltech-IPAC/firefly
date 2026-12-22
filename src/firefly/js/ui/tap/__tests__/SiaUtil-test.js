/*eslint-env node, jest */

import {dispatchAddPreference} from '../../../core/AppDataCntlr.js';
import {addUserService, getSiaServices, getUserServiceAry} from '../SiaUtil.js';

describe('getSiaServices', () => {

    it('drops a user entered service that is already listed, so it is not shown twice', () => {
        const siaOptions= {services: [{label: 'IRSA', value: 'https://irsa.ipac.caltech.edu/SIA'}]};
        const userServices= [
            {label: 'User Entered', value: 'https://irsa.ipac.caltech.edu/SIA', userAdded: true},
            {label: 'User Entered - 1', value: 'https://example.org/sia', userAdded: true},
        ];
        expect(getSiaServices(siaOptions, userServices)).toEqual([
            {label: 'IRSA', value: 'https://irsa.ipac.caltech.edu/SIA'},
            {label: 'User Entered - 1', value: 'https://example.org/sia', userAdded: true},
        ]);
    });
});

describe('addUserService', () => {

    it('saves a new array, so the service list sees the change', () => {
        const before= [{label: 'User Entered', value: 'https://example.org/sia', userAdded: true}];
        dispatchAddPreference('SIAUserEnteredServices', before);

        addUserService('https://example.org/sia2');

        expect(getUserServiceAry()).not.toBe(before);
        expect(before).toHaveLength(1);
        expect(getUserServiceAry().map(({value}) => value)).toEqual(['https://example.org/sia', 'https://example.org/sia2']);
    });
});
