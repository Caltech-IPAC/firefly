/**
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 * Lijun
 * 4/14/16
 *
 * 05/02/17
 * DM-6501
 *   Add the Regrid and LinearInterpolator in the utility
 *   Use the Regrid to adding more gride lines and the number of the points in the line
 *   Rotate the labels based on the angles
 *   Cleaned up the codes
 *
 *  02/13/18
 *  IRSA-1391
 *  Add the Grid lines for HiPs map
 *  The HiPs map is very different from the regular image map.  The HiPs map has a huge range in longitude.
 *  In order to get finer grid calculation, I adjust the algorithm, instead of using 4 for the intervals when finding lines,
 *  I used interval = range/0.5.
 *
 *  For HiPs map, the range is calculated differently.  The range calculation for regular image is using the data width
 *  data height (which are the naxis1/naxis2).  But for HiPs, there are no data width and height.  Instead of using
 *  data width and height by walking four corners, I used the field view angles and center point.  If the angle is >=180,
 *  the image is sphere.  If the fov < 180, the ranges are calculated using four corners and two middle points along the
 *  center latitude and longitude.  The four corners are calculated using the plot viewDim.
 *
 *  For the grid lines calculation, all valid points are in the range, there is no need to check with the screen width.
 *
 *
 *  8/28/18
 *  Some detailed to be noted here:
 *  1. If any corner is null, it means the image is a sphere.  Thus, the range is longitude = [0:360] and latitude=[-90,90]
 *  2. If none corner is null, the image is cover the whole view dimension in the screen.  In this case, there are
 *  a few situations:
 *    For Latitude:
 *     1. If north pole is visible, the latitude will be [lowerLat,90], where the lowerLat is calculated using
 *        the four corners.
 *     2. If the south pole is visible, the latitude will be [-90, upperLat], where the upperLat is calculated using
 *        the four corners.
 *     3. If both poles are visible, the latitude will be [-90, 90]
 *     4. If no pole is visible, the latitude will be [lowerLat, upperLat], where lowerLat and upperLat are calculated
 *        using the four corners.
 *
 *    For Longitude:
 *       1. If either pole is visible, the longitude will be [0, 360]
 *       2. If prime median is visible, ie, any point on the longitude=0 great circle is visible, there is a
 *          discontinuity point (0, 360) in the image, the longitude range will be in two separated direction,
 *          0 increasing to a value_1, and the 360 decreasing to a value_2.  Using four corners can not determine
 *          value_1 and value_2 precisely.  In this case, we do a loop through to find the points in the range and
 *          on the plots.
 *
 *       3. If no pole and no pm point visible, the longitude range will be [lowerLon, upperLon], where lowerLon
 *          and upperLan are calculated by the four corners.
 *
 *
 *  In order to see the grid lines, the algorithm calculated fixed number of lines based on the viewable range no matter
 *  how small the physical range is.  It works different from FITs image.  FITS image uses fixed distance in lon/lat to
 *  calculate grid lines.  Thus, when the image is zoomed out, the physical size is smaller, the grid lines are out of
 *  view.
 *
 *  Labels:
 *    When the field view angle is very small, the image is zoomed out a lot, the numerical values in the labels are
 *    displayed up to 6 digit precision.  Otherwise, the labels are displayed up to 3 digit precision.
 *
 *
 */

import { makeWorldPt, makeImagePt,makeDevicePt} from '../visualize/Point.js';
import ShapeDataObj from '../visualize/draw/ShapeDataObj.js';
import CoordinateSys from '../visualize/CoordSys.js';
import { getDrawLayerParameters} from './WebGrid.js';
import {chooseLevels, formatLatLabel, formatLonLabel, getGridSteps} from './GridSpacing.js';
import {getPointMaxSide} from  '../visualize/HiPSUtil.js';
import {convertCelestial} from '../visualize/VisUtil.js';
import {getDevPixScaleDeg, isHiPS, isHiPSAitoff} from '../visualize/WebPlot.js';

const RANGE_THRESHOLD = 1.02;
const angleStepForHipsMap=4.0;
const EDGE_STEP_PIX= 16; // spacing used when walking the edges of the view to find the visible range
const TRACE_MARGIN= .05; // image grid lines are traced 5% past the visible range on each side
/**
 * This method does the calculation for drawing data array
 * @param plot - primePlot object
 * @param cc - the CoordinateSys object
 * @param useLabels - use Labels
 * @return a DrawData object
 */
const LABEL_GAP_PIX= 3; // distance between a label and its line

export function makeGridDrawData (plot,  cc, useLabels){


    if (!plot || !cc) return;
    const {width,height, screenWidth, csys, labelFormat} = getDrawLayerParameters(plot);
    const wpt = cc.getWorldCoords(makeImagePt(1, 1), csys);
    const aitoff = (!wpt);
    const {fov, centerWp}= getPointMaxSide(plot, plot.viewDim) ?? {};
    if (!centerWp || !fov) return;
    const centerWpt = convertCelestial(centerWp,csys);


    if (centerWpt && width > 0 && height >0) {
        // The image bounds remove the points on the back of a sphere. Aitoff has no back, and its image coordinates
        // go past the HiPS data width and height, so do not use the bounds there. Lines are clipped to the view when drawn.
        const bounds=  (isHiPS(plot) && isHiPSAitoff(plot))  ?
            undefined : new Rectangle(0, 0, width, height);

        const {xLines, yLines, worldLines, labels, levels} = plot.plotType==='hips'
            ? computeHipGridLines(cc, csys,screenWidth, labelFormat,plot, centerWpt)
            : computeImageGridLines(cc, csys, width,height,screenWidth, labelFormat,plot, centerWpt);

        return  drawLines(bounds, labels, xLines, yLines, worldLines, aitoff, screenWidth, useLabels, cc, plot,csys, centerWpt, levels);
    }
}

/**
 * Walk along the four side to get possible min/max values
 * The finer det is the better result will be gotten.  However, too small det will hurt performance
 * @param plot
 * @param csys
 * @param cc
 * @returns {Array.<*>}
 */
function getRangeFromFourSides(plot, csys,  cc, det=0.5){
    const {width, height} = plot.viewDim;
    //from bottom left to right (0,0) - (width, 0)
    var points1=[], points2=[], points3=[], points4=[],  x, y;
    var wLen, hLen;
    wLen = width/det;
    hLen = height/det;
    for (let i=0; i<wLen; i++){
        x=i*det;
        y=0;
        points1[i]= cc.getWorldCoords(makeDevicePt(x, y), csys);
    }
    //from 0,0 to 0, height: (0, 0) - (0, height)
    for (let i=0; i<hLen; i++){
        x=0;
        y=i*det;
        points2[i]= cc.getWorldCoords(makeDevicePt(x, y), csys);
    }

    //from (0, height) - (width, height)
    for (let i=0; i<wLen; i++){
        x=i*det;
        y=height;
        points3[i]= cc.getWorldCoords(makeDevicePt(x, y), csys);
    }

    //from (width, 0) - (width, height)
    //from 0,0 to 0, height: (0, 0) - (0, height)
    for (let i=0; i<hLen; i++){
        x=width;
        y=i*det;
        points4[i]= cc.getWorldCoords(makeDevicePt(x, y), csys);
    }
    return points1.concat(points2, points3, points4);
}

function getForCorners(plot, csys,  cc) {
    const {width, height} = plot.viewDim;

    const corners = [
        cc.getWorldCoords(makeDevicePt(0, 0), csys),
        cc.getWorldCoords(makeDevicePt(0, height), csys),
        cc.getWorldCoords(makeDevicePt(width, height), csys),
        cc.getWorldCoords(makeDevicePt(width, 0), csys),
        cc.getWorldCoords(makeDevicePt(width/2, 0), csys),
        cc.getWorldCoords(makeDevicePt(width/2, height), csys),
        cc.getWorldCoords(makeDevicePt(0, height/2), csys),
        cc.getWorldCoords(makeDevicePt(width, height/2), csys)

    ];

    return corners;
}
/**
 * Define a rectangle object
 * @param x - the x coordinate
 * @param y - the y coordinate
 * @param width - the width of the rectangle
 * @param height - the height of the rectangle
 * @constructor
 */
function Rectangle(x, y, width, height){
    this.x= x;
    this.y= y;
    this.width= width;
    this.height= height;
}
/**
 * walk around four corners to find the proper ranges
 * @param intervals
 * @param x0 - the starting x value of the corner
 * @param y0 - the starting y value of the corner
 * @param dx - the increment
 * @param dy - the increment
 * @param range - the x and y rangs
 * @param csys - the coordinate system the grid is drawing with
 * @param wrap - boolean value, true or false
 * @param cc - the CoordinateSys object
 */
function edgeRun (intervals,x0,  y0,dx, dy, range, csys, wrap, cc) {


    var  x = x0;
    var  y = y0;

    var i = 0;
    var vals = [];

    while (i <= intervals) {

        const wpt =cc.getWorldCoords(makeImagePt(x,y),csys);
        //look for lower and upper longitude and latitude
        if (wpt) {
            vals[0] = wpt.getLon();
            vals[1] = wpt.getLat();

            if (wrap && vals[0] > 180) vals[0] = vals[0]-360;
            if (wrap!=null //true and false
                || wrap==null && cc.pointInView(makeWorldPt(vals[0], vals[1], csys))//temporary solution to solve the problem reported.
                || csys===CoordinateSys.EQ_B2000
                || csys===CoordinateSys.EQ_J2000 ) {
                //assign the new lower and upper longitude if found
                if (vals[0] < range[0][0]) range[0][0] = vals[0];
                if (vals[0] > range[0][1]) range[0][1] = vals[0];

                //assign the new lower and upper latitude if found
                if (vals[1] < range[1][0]) range[1][0] = vals[1];
                if (vals[1] > range[1][1]) range[1][1] = vals[1];
            }
        }
        x += dx;
        y += dy;

        ++i;
    }

}
/**
 * get the ege value
 * @param intervals - the number of interval to look for the values
 * @param width - the width of the image
 * @param height - the height of the image
 * @param csys - the coordinate system the grid is drawing with
 * @param wrap - boolean value, true or false
 * @param cc - the CoordinateSys object
 * @returns the value at the edge of the image
 */
function  edgeVals(intervals, width, height, csys, wrap, cc) {

    var  range = [[1.e20, -1.e20],[1.e20, -1.e20]];
    var xmin=0;
    var ymin=0;
    var xmax= width;
    var ymax= height;
    var xdelta, ydelta, x, y;


    // four corners.
    // point a[xmin, ymax], the top left point, from here toward to right top point b[xmax, ymax], ie the line
    //   a-b
    y = ymax;
    x = xmin;
    xdelta = (width / intervals) - 1; //define an interval of the point in line a-b
    ydelta = 0; //no change in the y direction, so ydelta is 0, thus the points should be alone line a-b
    edgeRun(intervals, x, y, xdelta, ydelta, range, csys,wrap, cc);

    // Bottom: right to left
    y = ymin;
    x = xmax;
    xdelta = -xdelta;
    edgeRun(intervals, x, y, xdelta, ydelta, range, csys, wrap, cc);

    // Left.  Bottom to top.
    xdelta = 0;
    ydelta = (height / intervals) - 1;
    y = ymin;
    x = xmin;
    edgeRun(intervals, x, y, xdelta, ydelta, range, csys, wrap, cc);

    // Right. Top to bottom.
    ydelta = -ydelta;
    y = ymax;
    x = xmax;
    edgeRun(intervals, x, y, xdelta, ydelta, range, csys, wrap,cc);

    // grid in the middle
    xdelta = (width / intervals) - 1;
    ydelta = (height / intervals) - 1;
    x = xmin;
    y = ymin;
    edgeRun(intervals, x, y, xdelta, ydelta, range, csys, wrap,cc);


    return range;
}
/**
 * Test to see if the edge is a real one
 * @param xrange
 * @param trange
 * @returns {boolean}
 */
function  testEdge( xrange, trange)
{
    /* This routine checks if the experimental minima and maxima
     * are significantly changed from the old test minima and
     * maxima.  xrange and trange are assumed to be multidimensional
     * extrema of the form double[ndim][2] with the minimum
     * in the first element and the maximum in the second.
     *
     * Note that xrange is modified to have the most extreme
     * value of the test or old set of data.
     */

    /* Find the differences between the old data */
    var delta =trange.map( (t)=>{
        return Math.abs(t[1]-t[0]);
    });

    for (let i=0; i<trange.length; i += 1) {
        var  ndelta = Math.abs(xrange[i][1]-xrange[i][0]);
        /* If both sets have nil ranges ignore this dimension */
        if (ndelta <= 0. && delta[i] <= 0.){
            continue;
        }

        /* If the old set was more extreme, use that value. */
        if (xrange[i][0] > trange[i][0]) {
            xrange[i][0] = trange[i][0];
        }

        if (xrange[i][1] < trange[i][1])  {
            xrange[i][1] = trange[i][1];
        }

        /* If the previous range was 0 then we've got a
         * substantial change [but see above if both have nil range]
         */
        if (!delta[i]) {
            return false;
        }

        /* If the range has increased by more than 2% than */
        if ( Math.abs(xrange[i][1]-xrange[i][0])/delta[i] >
            RANGE_THRESHOLD) {
            return false;
        }
    }

    return true;
}

/**
 * Get the line ranges
 * @param  {object} csys - the coordinate system the grid is drawing with
 * @param  {double} width - the width of the image
 * @param  {double} height - the height of the image
 * @param  {object} cc - the CoordinateSys object
 * @returns the range array
 */
function getRange( csys, width, height, cc) {


    //using three state boolean wrap=true/false, the null, null for temporary solution to solve the problem reported.
    var range=[[0.,0.],[0.,0.]];
    var poles=0;  // 0 = no poles, 1=north pole, 2=south pole, 3=both

    /* Get the range of values for the grid. */
    /* Check for the poles.  We allow the poles to
     * be a pixel outside of the image and still consider
     * them to be included.
     */

    var wrap=false;	/* Does the image wrap from 360-0. */
    var  sharedLon= 0.0;
    var  sharedLat= 90.0;



    if (cc.pointInView(makeWorldPt(sharedLon, sharedLat, csys))){
        range[0][0] = -179.999;
        range[0][1] =  179.999;
        range[1][1] = 90;
        poles += 1;
        wrap = true;
    }

    sharedLon= 0.0;
    sharedLat= -90.0;
    if (cc.pointInView(makeWorldPt(sharedLon, sharedLat, csys))){
        range[0][0] = -179.999;
        range[0][1] =  179.999;
        range[1][0] = -90;
        poles += 2;
        wrap = true;
    }

    /* If both poles are included we can just return */
    if (poles == 3){
        return range;
    }

    /* Now we have to go around the edges to find the remaining
     * minima and maxima.
     */
    var  trange = edgeVals(1, width, height, csys, wrap,cc);
    if (!wrap) {
        /* If we don't have a pole inside the map, check
         * to see if the image wraps around.  We do this
         * by checking to see if the point at [0, averageDec]
         * is in the map.
         */

        sharedLon= 0.0;
        sharedLat= (trange[1][0] + trange[1][1])/2;

        //this block is modified to fix the issue reported that only one line is drawn in some case
        if (cc.pointInView(makeWorldPt(sharedLon, sharedLat, csys)))
        {
            wrap = true;

            // Redo min/max
            trange = edgeVals(1, width, height, csys,wrap,cc);
        }
        //this block was a temporary solution to solve the problem once found.  Comment it out for now in js version
        else if (csys===CoordinateSys.GALACTIC){
            trange=edgeVals(1, width, height, csys,null,cc);
            sharedLon = 0.0;
            sharedLat = (trange[1][0] + trange[1][1]) / 2;
            if (cc.pointInView(makeWorldPt(sharedLon, sharedLat,csys))) {
                wrap=true;
                // Redo min/max
                trange =edgeVals(1, width, height, csys,wrap,cc);
            }
        }

    }

    var  xrange = trange;
    var xmin= 0;
    var  adder=2;
    for (let  intervals = xmin+adder;
         intervals < width; intervals+= adder) {

        xrange = edgeVals(intervals, width, height, csys,wrap,cc);
        if (testEdge(xrange, trange)) {
            break;
        }
        trange = xrange;
        adder*= 2;
    }

    if (!poles && wrap){
        xrange[0][0] += 360;
    }
    else if (poles ===1) {
        range[1][0] = xrange[1][0];
        return range;
    }
    else if (poles === 2)  {
        range[1][1] = xrange[1][1];
        return range;
    }

    return xrange;

}

/**
 * Find the visible longitude and latitude ranges by walking the edges of the view.
 * The longitudes are unwrapped around the center longitude, so a range that crosses 0 has a negative
 * minimum (for example -10 to 10).  If a pole is visible the longitude range is the full circle.
 * @param {WebPlot} plot
 * @param {CoordinateSys} csys
 * @param {CysConverter} cc
 * @param {WorldPt} centerWpt - in csys
 * @return {{lonMin:number, lonMax:number, latMin:number, latMax:number, poles:number, fullSky:boolean}}
 *        fullSky is true when part of the view is off the sky (the whole sphere or ellipse is visible)
 */
function getVisibleRanges(plot, csys, cc, centerWpt) {
    const poles= getPoles(cc, csys, true);
    const corners= getForCorners(plot, csys, cc);
    if (corners.includes(null)) return {lonMin:0, lonMax:360, latMin:-90, latMax:90, poles, fullSky:true};
    const points= corners.concat(getRangeFromFourSides(plot, csys, cc, EDGE_STEP_PIX));
    const cLon= centerWpt.x;
    let lonMin= Infinity, lonMax= -Infinity, latMin= Infinity, latMax= -Infinity;
    for(const wp of points) {
        if (!wp) continue;
        const d= ((wp.x - cLon) % 360 + 540) % 360 - 180;
        if (d<lonMin) lonMin= d;
        if (d>lonMax) lonMax= d;
        if (wp.y<latMin) latMin= wp.y;
        if (wp.y>latMax) latMax= wp.y;
    }
    if (poles & 1) latMax= 90;
    if (poles & 2) latMin= -90;
    if (poles) return {lonMin:0, lonMax:360, latMin, latMax, poles, fullSky:false};
    return {lonMin:cLon+lonMin, lonMax:cLon+lonMax, latMin, latMax, poles, fullSky:false};
}

/**
 * Convert the range from getRange (image) to the same form as getVisibleRanges
 */
function imageRangeToVisible(range, poles) {
    const [[lMin,lMax],[latMin,latMax]]= range;
    const span= lMax>=lMin ? lMax-lMin : lMax-lMin+360;
    if (span>=359) return {lonMin:0, lonMax:360, latMin, latMax, poles, fullSky:false};
    const lonMin= lMax>=lMin ? lMin : lMin-360;
    return {lonMin, lonMax:lonMin+span, latMin, latMax, poles, fullSky:false};
}

/**
 * Intersect the visible range with the image range so the line count is based on the part of the image that is seen
 */
function intersectRanges(vis, img) {
    if (vis.fullSky) return img;
    const latMin= Math.max(vis.latMin, img.latMin);
    const latMax= Math.min(vis.latMax, img.latMax);
    let lonMin, lonMax;
    const visFull= vis.lonMax-vis.lonMin>=359;
    const imgFull= img.lonMax-img.lonMin>=359;
    if (imgFull) {
        [lonMin,lonMax]= [vis.lonMin, vis.lonMax];
    }
    else if (visFull) {
        [lonMin,lonMax]= [img.lonMin, img.lonMax];
    }
    else {
        const visMid= (vis.lonMin+vis.lonMax)/2;
        const shift= Math.round((visMid - (img.lonMin+img.lonMax)/2)/360)*360;
        lonMin= Math.max(vis.lonMin, img.lonMin+shift);
        lonMax= Math.min(vis.lonMax, img.lonMax+shift);
    }
    if (lonMin>=lonMax || latMin>=latMax) return img;
    return {lonMin, lonMax, latMin, latMax, poles:vis.poles, fullSky:false};
}

/**
 * The latitude used to scale the longitude step. Lines of longitude get closer together away from the equator,
 * so the step is chosen for the visible latitude closest to the pole, or the latitude farthest from the pole
 * when the pole is visible.
 */
function getRefLat(r, centerWpt) {
    if (r.fullSky || r.poles===3) return 0;
    if (r.poles===1) return r.latMin;
    if (r.poles===2) return r.latMax;
    return Math.min(Math.max(centerWpt.y, r.latMin), r.latMax);
}

/**
 * Make grid levels that fall on round values (like an atlas) with a spacing based on the zoom level.
 * @param {WebPlot} plot
 * @param {CoordinateSys} csys
 * @param {String} labelFormat - 'hms' or 'dcm'
 * @param {{lonMin:number, lonMax:number, latMin:number, latMax:number}} r - ranges to put lines in
 * @param {WorldPt} centerWpt
 * @return {{levels:Array.<Array.<number>>, labels:Array.<String>}} levels[0] is longitude, levels[1] is latitude,
 *         labels has the longitude labels followed by the latitude labels
 */
function makeGridLevels(plot, csys, labelFormat, r, centerWpt) {
    const sexagesimal= labelFormat==='hms' && (csys===CoordinateSys.EQ_J2000 || csys===CoordinateSys.EQ_B1950);
    const degPerPix= getDevPixScaleDeg(plot) || 1;
    const {lonStep, latStep}= getGridSteps({degPerPix, viewDim:plot.viewDim, refLat:getRefLat(r,centerWpt), sexagesimal});
    const lon= chooseLevels({min:r.lonMin, max:r.lonMax, step:lonStep, isLon:true, sexagesimal});
    const lat= chooseLevels({min:r.latMin, max:r.latMax, step:latStep, isLon:false, sexagesimal});
    const labels= [
        ...lon.levels.map( (v) => formatLonLabel(v, lon.step, sexagesimal)),
        ...lat.levels.map( (v) => formatLatLabel(v, lat.step, sexagesimal)),
    ];
    return {levels:[lon.levels, lat.levels], labels};
}

function findLine(cc,csys, direction, value, range, screenWidth, type='image'){

    var intervals;
    var x, dx, y, dy;

    const dLength=direction===0?range[1][1]-range[1][0]:range[0][1]-range[0][0];

    var nInterval = 4;
    if (type==='hips'){
       const n = parseInt(dLength/angleStepForHipsMap);
       nInterval = n>4?n:4;
    }

    if (!direction )  {// longitude lines
        x  = value;
        dx = 0;
        y  = range[1][0];
        dy = (range[1][1]-range[1][0])/nInterval;
    }
    else { // latitude lines

            y = value;
            dy = 0;
            x = range[0][0];
            dx = (range[0][1] - range[0][0]);
            dx = dx < 0 ? dx + 360 : dx;
            dx /= nInterval;

    }
    var opoints = findPoints(cc, csys,nInterval, x, y, dx, dy, null);
    if (type==='hips') return isHiPSAitoff(cc) ? opoints : fixPoints(opoints);

    //NO need to do this, but left here since it was here originally
    var  straight = isStraight(opoints);
    var npoints = opoints;
    intervals = 2* nInterval;
    var nstraight;
    var count=1;
    while (intervals < screenWidth  && count<10) { //limit longer loop
        dx /= 2;
        dy /= 2;
        npoints = findPoints(cc, csys, intervals, x, y, dx, dy, opoints);
        nstraight = isStraight(npoints);
        if (straight && nstraight) {
            break;
        }
        straight = nstraight;
        opoints = npoints;
        intervals *= 2;
        count++;
    }

    return fixPoints(npoints);


}


function isStraight(points){

    /* This function returns a boolean value depending
     * upon whether the points do not bend too rapidly.
     */
    const len = points[0].length;
    if (len < 3) return true;

    var dx0,  dy0,  len0;
    var  crossp;

    var dx1 = points[0][1]-points[0][0];
    var dy1 = points[1][1]-points[1][0];

    var len1 = (dx1*dx1) + (dy1*dy1);

    for (let i=1; i < len-1; i += 1)   {

        dx0 = dx1;
        dy0 = dy1;
        len0 = len1;
        dx1 = points[0][i+1]-points[0][i];
        dy1 = points[1][i+1]-points[1][i];

        if (dx1>=1.e20 || dy1>=1.e20) continue;
        len1 = (dx1*dx1) + (dy1*dy1);
        if (!len0  || !len1 ){
            continue;
        }
        crossp = (dx0*dx1 + dy0*dy1);
        var  cos_sq = (crossp*crossp)/(len0*len1);
        if (!cos_sq) return false;
        if (cos_sq >= 1) continue;

        var  tan_sq = (1-cos_sq)/cos_sq;
        if (tan_sq*(len0+len1) > 1) {
            return false;
        }
    }
    return true;
}

/**
 * For image map, the interval is hard coded as 4 in the original version (java).  I think that
 * since each image only covers a small stripe of the sky, the range of longitude usually less than 1 degree.
 * Howver for HiPs map, the range is whole sky (0-360).  The hard coded interval 4 is not good enough to find the
 * good points.
 *
 * For HiPs map, I use the interval = longitude-range/0.5, and interval = latitude-range/0.5.  Thus, more points
 * are checked and found for each line.
 *
 * @param cc
 * @param csys
 * @param intervals
 * @param x0
 * @param y0
 * @param dx
 * @param dy
 * @param opoints
 * @returns {*}
 */
function findPoints(cc,csys, intervals, x0, y0,dx, dy,  opoints){

    var  xpoints = [[],[]];
    var lon=[], lat=[];
    var i0, di;
    if (opoints)  {
        i0 = 1;
        di = 2;
        for (let i=0; i <= intervals; i += 2) {
            xpoints[0][i] = opoints[0][Math.trunc(i/2)];
            xpoints[1][i] = opoints[1][Math.trunc(i/2)];
            lon[i] = opoints.lon[Math.trunc(i/2)];
            lat[i] = opoints.lat[Math.trunc(i/2)];
        }
    }
    else {
        i0 = 0;
        di = 1;
    }

    var sharedLon, wpt, ip, xy,sharedLat,tx, ty;
    for (let i=i0; i <= intervals; i += di) {
        tx= x0+i*dx;
        tx = tx > 360?tx-360:tx;
        tx=tx<0?tx+360:tx;
        ty=y0+i*dy;
        ty=ty>90?ty-180:ty;
        ty=ty<-90?ty+180:ty;
        sharedLon= tx;
        sharedLat= ty;
        wpt= makeWorldPt(sharedLon, sharedLat, csys);
        xy = cc.getImageCoords(wpt);
        if (!xy) xy=makeImagePt(1.e20,1.e20);
        lon[i]= sharedLon;
        lat[i]=sharedLat;
        xpoints[0][i] = xy.x;
        xpoints[1][i] = xy.y;

    }
    xpoints.lon= lon; // the world point of each image point, used to find where a line wraps
    xpoints.lat= lat;
    return xpoints;
}

function fixPoints(points){

    // Convert points to fixed values.
    var len = points[0].length;
    for (let i=0; i < len; i += 1){
        if (points[0][i] < 1.e10) continue;
        points[0][i] = -10000;
        points[1][i] = -10000;

    }

    return points;
}

function isInBounds(bounds, x,y, i) {
    return (x[i] > -1000 && x[i+1] > -1000 &&
    ((x[i] >= bounds.x) && ((x[i] - bounds.x) < bounds.width) &&
        (y[i] >= bounds.y) && ((y[i]-bounds.y) < bounds.height) ||
        // bounds check on x[i+1], y[i+1]
        (x[i+1] >= bounds.x) && ((x[i+1] - bounds.x) < bounds.width) &&
        (y[i+1] >= bounds.y) && ((y[i+1]-bounds.y) < bounds.height)));

}


/**
 * Test if the segment from point i to i+1 of a traced line crosses the edge of a wrapping projection (Aitoff).
 * The test uses the world points the line was traced from: the segment wraps when its length on the screen is
 * much longer than its length on the sky.
 * @param {CysConverter} cc
 * @param {CoordinateSys} csys
 * @param {{lon:Array.<number>,lat:Array.<number>}} line
 * @param {number} i
 * @return {boolean}
 */
function segmentWraps(cc, csys, line, i) {
    if (!line?.lon) return false;
    return cc.coordsWrap(makeWorldPt(line.lon[i], line.lat[i], csys), makeWorldPt(line.lon[i+1], line.lat[i+1], csys));
}

function drawLabeledPolyLine (drawData, bounds,  label, labelPoint, slopAngle, isLonLine, x, y, worldLine, aitoff,screenWidth, useLabels,cc,plot,csys){



    //add the  draw line data to the drawData
    let ipt0, ipt1;
    if(!x) return;

    let pointCount=0;
    const plotType = plot.plotType;
    const hipsAitoff= isHiPSAitoff(plot);
    for (let i=0; i<x.length-1; i+=1) {
        //check the x[i] and y[i] are inside the image screen
        ipt0= makeImagePt(x[i],y[i]);
        ipt1= makeImagePt(x[i+1], y[i+1]);
        let inbounds;

        if (hipsAitoff) {
            inbounds= bounds ? isInBounds(bounds,x,y,i) : true;
            inbounds= inbounds && !segmentWraps(cc, csys, worldLine, i);
        }
        else {
            inbounds= bounds && isInBounds(bounds,x,y,i);
        }

        if (inbounds) {
            //For image, the ra/dec interval is 8, so the points needed to be checked if they are located within the interval
            //For hips, the range for ra is 360, so no check is needed.
            if ( plotType==='hips' ||
                 plotType==='image' && (!aitoff  ||  ((Math.abs(ipt1.x-ipt0.x)<screenWidth /8 ) && (aitoff))) ) {

                 const line= ShapeDataObj.makeLine(ipt0, ipt1);
                 if (hipsAitoff) line.drawEvenIfWrapping= true; // wrapping segments were already removed, skip the test when drawing
                 drawData.push(line);
                 pointCount++;
            }
        } //if
    } // for

    // add label location, text, and angle
    if (useLabels  &&  (plotType==='image' &&  pointCount>2  || plotType==='hips' &&  pointCount>1)  ){
       const textObj= ShapeDataObj.makeText(labelPoint, label, slopAngle+'deg', isLonLine );
       // centered on the label point, on the top side of the text (left of a vertical line, above a horizontal line)
       textObj.textAlign= 'center';
       textObj.textBaseline= 'alphabetic';
       textObj.textGap= LABEL_GAP_PIX;
       textObj.isDeviceAngle= true; // the angle is already the final on-screen angle, see getLabelPositionAndAngle
       drawData.push(textObj);
    }
}
/**
 * Make an angle in degrees readable: text along a line within 30 degrees of vertical reads from bottom to top,
 * otherwise from left to right. With this the top of the text is to the left of a vertical line and above
 * a horizontal line, and text is never turned more than 30 degrees past upright.
 * @param {number} angle - in degrees, any range
 * @return {number} angle in the range (-120, 60]
 */
function readableAngle(angle) {
    let a= ((angle % 360) + 540) % 360 - 180; // -180 to 180
    if (a>90) a-= 180;
    else if (a<=-90) a+= 180;  // now -90 to 90
    if (a>60) a-= 180; // close to vertical: read bottom to top
    return a;
}

/**
 * Find the value halfway between the two levels on each side of the center
 * @param {Array.<number>} levels
 * @param {number} center
 * @param {boolean} isLon - longitudes wrap at 360
 * @return {number|undefined} undefined if there is not a level on both sides
 */
function midCellValue(levels, center, isLon) {
    let below= -Infinity, above= Infinity;
    for(const v of levels) {
        const d= isLon ? ((v - center) % 360 + 540) % 360 - 180 : v-center;
        if (d<=0 && d>below) below= d;
        if (d>0 && d<above) above= d;
    }
    if (!isFinite(below) || !isFinite(above)) return undefined;
    return center + (below+above)/2;
}

/**
 * Find the value halfway between the two latitude levels closest to the center. Used when the center is beyond
 * the last level, for example when a pole is near the center of the view.
 * @param {Array.<number>} levels
 * @param {number} center
 * @return {number|undefined}
 */
function midNearestPair(levels, center) {
    if (!levels.length) return undefined;
    const sorted= [...levels].sort( (a,b) => Math.abs(a-center) - Math.abs(b-center));
    if (sorted.length===1) {
        const v= sorted[0];
        const halfToPole= ((v>=0 ? 90 : -90) - v)/2;
        return center>v===(v>=0) ? v+halfToPole : v-halfToPole;
    }
    return (sorted[0]+sorted[1])/2;
}

/**
 * Compute where to put the labels and the angle of each label.
 * The longitude labels are put halfway between the two latitude lines near the center of the view and the
 * latitude labels halfway between the two longitude lines near the center, so the labels do not sit on a crossing.
 * @param {Array.<Array.<number>>} levels - levels[0] longitude, levels[1] latitude
 * @param {CysConverter} cc
 * @param {CoordinateSys} csys
 * @param {WorldPt} centerWpt
 * @return {{lonLinePos: Array, lonLineAngles: Array, latLinePos: Array, latLineAngles: Array}}
 */
function getLabelPositionAndAngle(levels, cc, csys, centerWpt) {
    const [lonLevels, latLevels]= levels;
    const latStep= latLevels.length>1 ? Math.abs(latLevels[1]-latLevels[0]) : 1;
    const lonStep= lonLevels.length>1 ? Math.abs(((lonLevels[1]-lonLevels[0]) % 360 + 540) % 360 - 180) || 1 : 1;
    // when a pole is near the center there is no latitude line between the center and the pole, then use the two
    // latitude lines closest to the center, so the longitude labels are spread out on a ring around the pole
    const labelLat= midCellValue(latLevels, centerWpt.y, false) ?? midNearestPair(latLevels, centerWpt.y) ?? centerWpt.y;
    const labelLon= midCellValue(lonLevels, centerWpt.x, true) ?? centerWpt.x;
    const dLat= latStep/20;
    const dLon= lonStep/20;

    // the angle is measured in device coordinates, which include the rotation and flip of the plot view, so the
    // readable angle rule is applied to the angle the label will have on the screen
    const angleOf= (wp0, wp1) => {
        const p0= cc.getDeviceCoords(wp0);
        const p1= cc.getDeviceCoords(wp1);
        if (!p0 || !p1) return 0;
        return readableAngle(Math.atan2(p1.y-p0.y, p1.x-p0.x)*180/Math.PI);
    };

    const lonLinePos= [], lonLineAngles= [], latLinePos= [], latLineAngles= [];
    for(const lon of lonLevels) {
        const lat= Math.max(-89.9, Math.min(89.9, labelLat));
        lonLinePos.push(cc.getScreenCoords(makeWorldPt(lon, lat, csys)));
        lonLineAngles.push(angleOf(makeWorldPt(lon, Math.max(-90,lat-dLat), csys), makeWorldPt(lon, Math.min(90,lat+dLat), csys)));
    }
    for(const lat of latLevels) {
        latLinePos.push(cc.getScreenCoords(makeWorldPt(labelLon, lat, csys)));
        latLineAngles.push(angleOf(makeWorldPt(labelLon-dLon, lat, csys), makeWorldPt(labelLon+dLon, lat, csys)));
    }
    return {lonLinePos, lonLineAngles, latLinePos, latLineAngles};
}

function drawLines(bounds,  labels, xLines,yLines, worldLines, aitoff,screenWidth, useLabels,cc, plot, csys, centerWpt, levels) {
    // Draw the lines previously computed, the longitude lines are first, then the latitude lines
    const drawData=[];
    const lineCount = xLines.length;
    const lonLineCount = levels[0].length;

    const {lonLinePos, lonLineAngles, latLinePos, latLineAngles}= getLabelPositionAndAngle(levels, cc, csys, centerWpt);
    for (let i=0; i<lineCount; i++) {
        const isLonLine = i<lonLineCount;
        const labelPosition= isLonLine ? lonLinePos[i] : latLinePos[i-lonLineCount];
        const labelAngle= isLonLine ? lonLineAngles[i] : latLineAngles[i-lonLineCount];
        drawLabeledPolyLine(drawData, bounds, labels[i],labelPosition, labelAngle,isLonLine,
            xLines[i], yLines[i], worldLines[i], aitoff,screenWidth, useLabels,cc, plot, csys);
    }
    return drawData;
}

function traceLines(cc, csys, levels, range, screenWidth, type) {
    const xLines = [];
    const yLines = [];
    const worldLines = [];
    for (let i=0; i<2; i++) {
        for (const level of levels[i]) {
            const points= findLine(cc, csys, i, level, range, screenWidth, type);
            xLines.push(points[0]);
            yLines.push(points[1]);
            worldLines.push({lon:points.lon, lat:points.lat});
        }
    }
    return {xLines, yLines, worldLines};
}

/**
 * Make the range used to trace the lines from the range the levels were made for, with a margin so the lines
 * reach the edges of the view
 * @param {{lonMin:number, lonMax:number, latMin:number, latMax:number}} r
 * @return {Array.<Array.<number>>} [[lonMin,lonMax],[latMin,latMax]], the longitudes may be outside 0-360
 */
function makeTraceRange(r) {
    const lonSpan= r.lonMax-r.lonMin;
    const latPad= (r.latMax-r.latMin)*TRACE_MARGIN;
    const latRange= [Math.max(-90, r.latMin-latPad), Math.min(90, r.latMax+latPad)];
    if (lonSpan*(1+2*TRACE_MARGIN)>=360) return [[0,360], latRange];
    const lonPad= lonSpan*TRACE_MARGIN;
    return [[r.lonMin-lonPad, r.lonMax+lonPad], latRange];
}

function computeImageGridLines(cc, csys, width,height, screenWidth, labelFormat, plot, centerWpt) {
    const range = getRange(csys, width, height, cc);  // the range of the image
    const imageRange= imageRangeToVisible(range, getPoles(cc,csys));
    const r= intersectRanges(getVisibleRanges(plot, csys, cc, centerWpt), imageRange);
    const {levels, labels}= makeGridLevels(plot, csys, labelFormat, r, centerWpt);
    // Trace the lines only over the range that is seen, not the whole image. The number of points on a line
    // grows until the line is smooth, limit it by the size of the view, not the size of the zoomed image.
    const {width:vw=0, height:vh=0}= plot.viewDim ?? {};
    const maxIntervals= Math.min(screenWidth, Math.max(vw, vh, 64));
    const {xLines, yLines, worldLines}= traceLines(cc, csys, levels, makeTraceRange(r), maxIntervals, 'image');
    return {xLines, yLines, worldLines, labels, levels};
}

function computeHipGridLines(cc, csys,  screenWidth, labelFormat, plot, centerWp) {
    const r= getVisibleRanges(plot, csys, cc, centerWp);
    const {levels, labels}= makeGridLevels(plot, csys, labelFormat, r, centerWp);

    // the range used to trace the lines, with a margin so the lines reach the edges of the view
    const [lonRange, latRange]= makeTraceRange(r);
    const wraps= r.fullSky || r.poles || lonRange[1]-lonRange[0]>=359 || lonRange[0]<0 || lonRange[1]>360;
    const range= [ wraps ? [0,360] : lonRange, latRange];

    const {xLines, yLines, worldLines}= traceLines(cc, csys, levels, range, screenWidth, plot.plotType);
    return {xLines, yLines, worldLines, labels, levels};
}

/**
 * Find which poles are visible
 * @param {CysConverter} cc
 * @param {CoordinateSys} csys
 * @param {boolean} [onScreen] - for images: true to test the view, false to test the whole image.
 *                  HiPS always tests the view.
 * @return {number} 0: no pole, 1: north pole, 2: south pole, 3: both poles
 */
function getPoles(cc, csys, onScreen= false){
    const visible= (pt) => onScreen ? cc.isPointViewable(pt) : cc.pointInView(pt);
    let poles=0;
    if (visible(makeWorldPt(0, 90, csys))) poles +=1;
    if (visible(makeWorldPt(0, -90, csys))) poles +=2;
    return poles;
}
