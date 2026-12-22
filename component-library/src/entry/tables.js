// '@ipac/firefly-components/tables'. Safe to import on a host app's server.
import {buildFileRequest, buildTblRequest} from 'firefly/tables/TableRequestBuilders.js';
import {lazyComponent} from './FireflyProvider.jsx';
import {lazyFunction} from './load.js';

export const DataTable  = lazyComponent('DataTable',  (ff) => ff.tables.DataTable, 'panel');
export const TableGroup = lazyComponent('TableGroup', (ff) => ff.tables.TableGroup, 'panel');

// ─── Functions ───────────────────────────────────────────────────────────────

// The request builders need no running Firefly: they can be called anywhere, also during render and on a server.
// A request built without a tbl_id gets one that is unique on the page.
let tblCount = 0;
const pageTblId = () => `tbl_id-lib-${++tblCount}`;

// The same as makeTblRequest and makeFileRequest in src/firefly/js/tables/TableRequestUtil.js, apart from the ID.
export const makeTblRequest  = (id, title, params, options) => buildTblRequest(pageTblId, id, title, params, options);
export const makeFileRequest = (title, source, alt_source, options) =>
    buildFileRequest(pageTblId, title, source, alt_source, options);

// These need a running Firefly, and throw until it has started.
export const dispatchTableSearch   = lazyFunction('dispatchTableSearch',   (ff) => ff.tables.dispatchTableSearch);
export const dispatchTableAddLocal = lazyFunction('dispatchTableAddLocal', (ff) => ff.tables.dispatchTableAddLocal);
export const getTblById            = lazyFunction('getTblById',            (ff) => ff.tables.getTblById);
export const getColumnIdx          = lazyFunction('getColumnIdx',          (ff) => ff.tables.getColumnIdx);
export const getColumnValues       = lazyFunction('getColumnValues',       (ff) => ff.tables.getColumnValues);
export const onTableLoaded         = lazyFunction('onTableLoaded',         (ff) => ff.tables.onTableLoaded);
