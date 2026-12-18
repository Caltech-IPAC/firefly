import {plotMove} from '../PlotMove.js';
import CoordinateSys from '../CoordSys.js';
import {CysConverter} from '../CsysConverter.js';
import {makeTransform, updateTransform} from '../PlotTransformUtils.js';
import {getCenterOfProjection, primePlot} from '../PlotViewUtil.js';
import {makeDevicePt, makeScreenPt, makeWorldPt} from '../Point.js';
import {GNOMONIC, makeProjectionNew} from '../projection/Projection.js';
import {makePlotView} from '../reducer/PlotView.js';
import {computeDistance} from '../VisUtil.js';
import {changeHiPSProjectionCenterAndType, clonePlotWithZoom, getPixScaleDeg, WebPlot} from '../WebPlot.js';
import {WebPlotRequest} from '../WebPlotRequest.js';

const VIEW_DIM= {width: 800, height: 600};
const HIPS_URL= 'https://example.com/hips/test';
const IMAGE_SIZE= 1000;

/**
 * Make a PlotView with one plot and the transform for its scroll, rotation and flip
 * @param {WebPlot} plot
 * @param {Object} [pvChanges] - rotation, flipY, scrollX, scrollY
 * @param {Object} [pvChanges.plotViewCtx] - changes to plotViewCtx
 * @return {PlotView}
 */
function makePv(plot, {plotViewCtx={}, ...pvChanges}={}) {
    const pv= makePlotView(plot.plotId, WebPlotRequest.makeURIPlotRequest('http://example.com/a.fits'));
    return updateTransform({...pv, plots:[plot], primeIdx:0, viewDim:VIEW_DIM,
        plotViewCtx:{...pv.plotViewCtx, ...plotViewCtx}, ...pvChanges});
}

/**
 * A 1000x1000 pixel gnomonic (TAN) image of 1 degree, centered on the view
 * @param {Object} [p]
 * @param {number} [p.rotation]
 * @param {boolean} [p.flipY]
 * @return {PlotView}
 */
function makeImagePv({rotation=0, flipY=false}={}) {
    const header= {maptype: GNOMONIC, crpix1: IMAGE_SIZE/2+.5, crpix2: IMAGE_SIZE/2+.5, crval1: 150, crval2: 30,
        cdelt1: -.001, cdelt2: .001, crota2: 0, using_cd: false, map_distortion: false};
    const projection= makeProjectionNew(header, CoordinateSys.EQ_J2000);
    const plot= {plotId: 'img', plotImageId: 'img-1', plotType: 'image', dataWidth: IMAGE_SIZE, dataHeight: IMAGE_SIZE,
        zoomFactor: 1, imageCoordSys: CoordinateSys.EQ_J2000, dataCoordSys: CoordinateSys.EQ_J2000,
        projection, allWCSMap: {'': projection}, viewDim: VIEW_DIM, screenSize: {width: IMAGE_SIZE, height: IMAGE_SIZE}};
    return makePv(plot, {rotation, flipY,
        scrollX: IMAGE_SIZE/2 - VIEW_DIM.width/2, scrollY: IMAGE_SIZE/2 - VIEW_DIM.height/2});
}

/**
 * A HiPS centered on lon,lat and zoomed so the width of the view covers about fov degrees
 * @param {Object} p
 * @param {number} p.lon
 * @param {number} p.lat
 * @param {number} p.fov
 * @param {boolean} [p.lockPoles]
 * @param {number} [p.roll]
 * @return {PlotView}
 */
function makeHiPSPv({lon, lat, fov, lockPoles= true, roll= 0}) {
    const wpRequest= WebPlotRequest.makeHiPSRequest(HIPS_URL);
    let plot= WebPlot.makeWebPlotDataHIPS('hips', HIPS_URL, wpRequest, {hips_frame: 'equatorial'});
    plot= changeHiPSProjectionCenterAndType(plot, makeWorldPt(lon, lat, CoordinateSys.EQ_J2000), false, roll);
    plot= clonePlotWithZoom(plot, getPixScaleDeg(plot) * VIEW_DIM.width / fov);
    const scrollX= plot.screenSize.width/2 - VIEW_DIM.width/2;
    const scrollY= plot.screenSize.height/2 - VIEW_DIM.height/2;
    plot= {...plot, viewDim: VIEW_DIM, affTrans: makeTransform(0, 0, scrollX, scrollY, 0, false, false, VIEW_DIM)};
    return makePv(plot, {scrollX, scrollY, plotViewCtx: {hipsLockPoles: lockPoles}});
}

const ccOf= (pv) => CysConverter.make(primePlot(pv));

/**
 * Start a drag the way the viewer does: at a device point, with the current scroll
 * @param {PlotView} pv
 * @param {DevicePt} startPt
 * @return {Function}
 */
function startDrag(pv, startPt) {
    return plotMove(startPt.x, startPt.y, makeScreenPt(pv.scrollX, pv.scrollY), ccOf(pv).getScreenCoords(startPt), pv);
}

/**
 * apply the result of a HiPS drag step to the plot view, the way the reducer does
 * @param {PlotView} pv
 * @param {Object} move - result of a plotMove step
 * @param {WorldPt} move.wp - new center of projection
 * @param {number} move.roll
 * @return {PlotView}
 */
const applyHiPSMove= (pv, {wp, roll}) =>
    ({...pv, plots: [changeHiPSProjectionCenterAndType(primePlot(pv), wp, undefined, roll)]});

const devDist= (p1, p2) => Math.hypot(p1.x-p2.x, p1.y-p2.y);
const normRoll= (r) => ((r % 360) + 360) % 360;


describe('Test PlotMove.plotMove() with an image', () => {

    // the image point under the mouse when the drag started must still be under the mouse
    const checkPointFollowsMouse= (pv, startPt, endPt) => {
        const startImagePt= ccOf(pv).getImageCoords(startPt);
        const scrollPt= startDrag(pv, startPt)(endPt.x, endPt.y);
        const movedPv= updateTransform({...pv, scrollX: scrollPt.x, scrollY: scrollPt.y});
        const endImagePt= ccOf(movedPv).getImageCoords(endPt);
        expect(endImagePt.x).toBeCloseTo(startImagePt.x, 6);
        expect(endImagePt.y).toBeCloseTo(startImagePt.y, 6);
    };

    test('returns a screen point that scrolls by the drag distance', () => {
        const pv= makeImagePv();
        const scrollPt= startDrag(pv, makeDevicePt(400, 300))(430, 280);
        expect(scrollPt.type).toBe('ScreenPt');
        expect(scrollPt.x).toBeCloseTo(pv.scrollX - 30, 9);
        expect(scrollPt.y).toBeCloseTo(pv.scrollY + 20, 9);
    });

    test('a drag of zero distance does not scroll', () => {
        const pv= makeImagePv();
        const scrollPt= startDrag(pv, makeDevicePt(400, 300))(400, 300);
        expect(scrollPt.x).toBeCloseTo(pv.scrollX, 9);
        expect(scrollPt.y).toBeCloseTo(pv.scrollY, 9);
    });

    test('the image point under the mouse follows the mouse', () => {
        checkPointFollowsMouse(makeImagePv(), makeDevicePt(400, 300), makeDevicePt(430, 280));
        checkPointFollowsMouse(makeImagePv(), makeDevicePt(100, 500), makeDevicePt(250, 120));
    });

    test('the image point under the mouse follows the mouse when the view is flipped', () => {
        checkPointFollowsMouse(makeImagePv({flipY: true}), makeDevicePt(400, 300), makeDevicePt(430, 280));
    });

    test('the image point under the mouse follows the mouse when the view is rotated', () => {
        checkPointFollowsMouse(makeImagePv({rotation: 30}), makeDevicePt(400, 300), makeDevicePt(430, 280));
    });
});


describe('Test PlotMove.plotMove() with a HiPS', () => {

    test('returns the new center of projection and roll', () => {
        const pv= makeHiPSPv({lon: 150, lat: 20, fov: 30});
        const result= startDrag(pv, makeDevicePt(400, 300))(440, 275, pv);
        expect(result.wp.type).toBe('WorldPt');
        expect(Number.isFinite(result.roll)).toBe(true);
    });

    test('a drag of zero distance does not move the center', () => {
        const pv= makeHiPSPv({lon: 150, lat: 20, fov: 30});
        const {wp}= startDrag(pv, makeDevicePt(400, 300))(400, 300, pv);
        expect(computeDistance(wp, getCenterOfProjection(primePlot(pv)))).toBeLessThan(1e-9);
    });

    test('the sky point under the mouse follows the mouse', () => {
        const pv= makeHiPSPv({lon: 150, lat: 20, fov: 30});
        const startPt= makeDevicePt(400, 300);
        const startWp= ccOf(pv).getWorldCoords(startPt, CoordinateSys.EQ_J2000);
        const endPt= makeDevicePt(440, 275);
        const movedPv= applyHiPSMove(pv, startDrag(pv, startPt)(endPt.x, endPt.y, pv));
        expect(devDist(ccOf(movedPv).getDeviceCoords(startWp), endPt)).toBeLessThan(.5);
    });

    test('each step moves from the last step', () => {
        let pv= makeHiPSPv({lon: 150, lat: 20, fov: 30});
        const startPt= makeDevicePt(400, 300);
        const startWp= ccOf(pv).getWorldCoords(startPt, CoordinateSys.EQ_J2000);
        const move= startDrag(pv, startPt);
        [[420, 290], [440, 280], [460, 270]].forEach( ([x,y]) => pv= applyHiPSMove(pv, move(x, y, pv)) );
        expect(devDist(ccOf(pv).getDeviceCoords(startWp), makeDevicePt(460, 270))).toBeLessThan(1);
    });

    test('with the poles locked north stays up when dragging sideways near a pole', () => {
        const pv= makeHiPSPv({lon: 150, lat: 80, fov: 30, lockPoles: true});
        const {roll}= startDrag(pv, makeDevicePt(400, 300))(550, 300, pv);
        expect(normRoll(roll)).toBeCloseTo(0, 6);
    });

    test('with the poles locked dragging over a pole turns north down', () => {
        const pv= makeHiPSPv({lon: 150, lat: 89, fov: 10, lockPoles: true});
        const result= startDrag(pv, makeDevicePt(400, 300))(400, 500, pv);  // down 2.5 degrees, past the pole
        expect(normRoll(result.roll)).toBeCloseTo(180, 6);
        expect(result.wp.y).toBeLessThan(90);
        expect(Math.abs(((result.wp.x - 150 + 540) % 360) - 180)).toBeGreaterThan(179); // the other side of the pole
    });

    test('with the poles unlocked dragging sideways near a pole turns the view', () => {
        const pv= makeHiPSPv({lon: 150, lat: 80, fov: 30, lockPoles: false});
        const {roll}= startDrag(pv, makeDevicePt(400, 300))(550, 300, pv);
        const r= normRoll(roll);
        expect(Math.min(r, 360-r)).toBeGreaterThan(1);
    });

    test('a drag near a pole in a wide view moves the center less', () => {
        const fov= 40;
        const degPerPix= fov / VIEW_DIM.width;
        const pv= makeHiPSPv({lon: 150, lat: 89, fov});
        const center= getCenterOfProjection(primePlot(pv));
        const {wp}= startDrag(pv, makeDevicePt(400, 300))(400, 380, pv);
        const moved= computeDistance(center, wp) / (80*degPerPix);
        expect(moved).toBeGreaterThan(1/8 * .7);
        expect(moved).toBeLessThan(1/8 * 1.3);
    });

    test('returns null when the drag starts off the sky', () => {
        const pv= makeHiPSPv({lon: 150, lat: 20, fov: 250});
        expect(ccOf(pv).getWorldCoords(makeDevicePt(2, 2))).toBeFalsy();
        expect(startDrag(pv, makeDevicePt(2, 2))(30, 30, pv)).toBeNull();
    });
});
