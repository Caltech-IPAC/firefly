/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
import {makeWorldPt, toNum} from '../../visualize/Point.js';
import CoordinateSys from '../../visualize/CoordSys.js';

/**
 * Make a function that returns the position a row's cutout is requested around, read from the row's image request.
 * Returns undefined when the row is shown as a full image.
 * @param {Function} makeReq a mission's plot request maker, e.g. makeWisePlotRequest.
 *                   form: makeReq(table,row,includeSingle): {single: WebPlotRequest}
 * @return {function(TableModel, number): WorldPt|undefined}
 */
export const makeIbeGetCutoutCenter = (makeReq) => (table, row) => {
    let req;
    try {
        req = makeReq(table, row, true)?.single;
    } catch {
        return undefined;
    }
    // subsize, in_ra and in_dec are parameters of the server's IBE image retrieval: it cuts out subsize around in_ra,in_dec
    if (!req || !(Number(req.getParam('subsize')) > 0)) return undefined;
    const ra = toNum(req.getParam('in_ra'));
    const dec = toNum(req.getParam('in_dec'));
    if (isNaN(ra) || isNaN(dec)) return undefined;
    return makeWorldPt(ra, dec, CoordinateSys.EQ_J2000);
};
