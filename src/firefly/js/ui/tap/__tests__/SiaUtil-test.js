/*eslint-env node, jest */

import {getSiaServices} from '../SiaUtil.js';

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
