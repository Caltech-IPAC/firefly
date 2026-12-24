/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */

// The code of makeTblRequest and makeFileRequest, shared by Firefly (TableRequestUtil.js) and the component library.
// Import nothing from Firefly here: the component library loads this file before Firefly, and on a host app's server.

import {cloneDeep, isNil, merge, omit, omitBy, pickBy} from 'lodash';

/**
 * makeTblRequest (TableRequestUtil.js), with the function that makes a tbl_id.
 * @param {function(): string} newTblId called when options has no tbl_id
 * @param {string} id
 * @param {string} [title]
 * @param {object} [params]
 * @param {TableRequest} [options]
 * @returns {TableRequest}
 */
export function buildTblRequest(newTblId, id, title, params = {}, options = {}) {
    title = title ?? id;
    const tbl_id = options.tbl_id || newTblId();
    const META_INFO = cloneDeep({...options.META_INFO, title, tbl_id});
    options = omit(options, 'tbl_id');
    if (params.META_INFO) {     // if META_INFO is provided as params, merge it with the options.META_INFO
        merge(META_INFO, params.META_INFO);
    }
    return omitBy(Object.assign({startIdx: 0}, options, params, {META_INFO, tbl_id, id}), isNil);
}

/**
 * makeFileRequest (TableRequestUtil.js), with the function that makes a tbl_id.
 * @param {function(): string} newTblId called when options has no tbl_id
 * @param {string} [title]
 * @param {string} source
 * @param {string} [alt_source]
 * @param {TableRequest} [options]
 * @returns {TableRequest}
 */
export function buildFileRequest(newTblId, title, source, alt_source, options = {}) {
    const id = 'IpacTableFromSource';
    title = title ?? source;
    const tbl_id = options.tbl_id || newTblId();
    options = omit(options, 'tbl_id');
    const META_INFO = pickBy(Object.assign(options.META_INFO || {}, {title, tbl_id}));
    return omitBy(Object.assign({startIdx: 0}, options, {source, alt_source, META_INFO, tbl_id, id}), isNil);
}
