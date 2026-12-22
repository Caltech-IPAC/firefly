/*eslint-env node, jest */

import {dispatchAddPreference} from '../../../core/AppDataCntlr.js';
import {addUserService, getTapServices, getUserServiceAry, USER_SERVICE_PREFS} from '../TapUtil.js';

describe('getTapServices', () => {

    it('lists the configured services, then the user entered ones', () => {
        const tapOptions= {services: [{label: 'IRSA', value: 'https://irsa.ipac.caltech.edu/TAP'}]};
        const userServices= [{label: 'User Entered', value: 'https://example.org/tap', userAdded: true}];
        expect(getTapServices(tapOptions, userServices).map(({value}) => value))
            .toEqual(['https://irsa.ipac.caltech.edu/TAP', 'https://example.org/tap']);
    });

    it('drops a user entered service that is already listed, so it is not shown twice', () => {
        const tapOptions= {services: [{label: 'IRSA', value: 'https://irsa.ipac.caltech.edu/TAP'}]};
        const userServices= [
            {label: 'User Entered', value: 'https://irsa.ipac.caltech.edu/TAP', userAdded: true},
            {label: 'User Entered - 1', value: 'https://example.org/tap', userAdded: true},
        ];
        expect(getTapServices(tapOptions, userServices)).toEqual([
            {label: 'IRSA', value: 'https://irsa.ipac.caltech.edu/TAP'},
            {label: 'User Entered - 1', value: 'https://example.org/tap', userAdded: true},
        ]);
    });

    it('drops a user entered service that matches one added by tap.additional', () => {
        const tapOptions= {
            services: [{label: 'IRSA', value: 'https://irsa.ipac.caltech.edu/TAP'}],
            additional: {services: [{label: 'NED', value: 'https://ned.ipac.caltech.edu/tap/'}]},
        };
        const userServices= [{label: 'User Entered', value: 'https://ned.ipac.caltech.edu/tap/', userAdded: true}];
        expect(getTapServices(tapOptions, userServices).map(({label}) => label)).toEqual(['NED', 'IRSA']);
    });

    it('keeps a user entered url that only differs from a listed one, e.g. by a trailing slash', () => {
        const tapOptions= {services: [{label: 'IRSA', value: 'https://irsa.ipac.caltech.edu/TAP'}]};
        const userServices= [{label: 'User Entered', value: 'https://irsa.ipac.caltech.edu/TAP/', userAdded: true}];
        expect(getTapServices(tapOptions, userServices).map(({label}) => label)).toEqual(['IRSA', 'User Entered']);
    });
});

describe('addUserService', () => {

    it('saves a new array, so the service list sees the change', () => {
        const before= [{label: 'User Entered', value: 'https://example.org/tap', userAdded: true}];
        dispatchAddPreference(USER_SERVICE_PREFS, before);

        addUserService('https://example.org/tap2');

        expect(getUserServiceAry()).not.toBe(before);
        expect(before).toHaveLength(1);
        expect(getUserServiceAry().map(({value}) => value)).toEqual(['https://example.org/tap', 'https://example.org/tap2']);
    });
});
