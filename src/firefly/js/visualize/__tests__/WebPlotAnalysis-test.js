import {SelectedShape} from '../../drawingLayers/SelectedShape.js';
import CoordinateSys from '../CoordSys.js';
import {CysConverter} from '../CsysConverter.js';
import {makePointDataObj} from '../draw/PointDataObj.js';
import {updateTransform} from '../PlotTransformUtils.js';
import {primePlot} from '../PlotViewUtil.js';
import {makeDevicePt, makeImagePt, makeWorldPt} from '../Point.js';
import {GNOMONIC, makeProjectionNew} from '../projection/Projection.js';
import {makePlotView} from '../reducer/PlotView.js';
import {computeDistance} from '../VisUtil.js';
import {
    computeBoundingBoxInDeviceCoordsForPlot, getCenterPtOfPlot, getRotationAngle, getSelectedPts,
    getTopmostVisiblePoint, isCsysDirMatching, isEastLeftOfNorth, isFullyOnScreen, isImageCoveringArea,
    isPlotNorth, isPlotRotatedNorth
} from '../WebPlotAnalysis.js';
import {WebPlotRequest} from '../WebPlotRequest.js';

const VIEW_DIM= {width: 800, height: 600};
const SIZE= 1000;           // image is SIZE x SIZE pixels
const PIX_DEG= .001;        // pixel size in degrees

/**
 * Make a plot of a gnomonic (TAN) image, 1000x1000 pixels of .001 degrees, with its transform for the view
 * @param {Object} [p]
 * @param {number} [p.ra] - ra of the image center
 * @param {number} [p.dec] - dec of the image center
 * @param {number} [p.crota2] - rotation of the image on the sky
 * @param {boolean} [p.eastLeft] - false to make an image with east to the right of north
 * @param {number} [p.zoom]
 * @param {number} [p.rotation] - rotation of the view
 * @param {boolean} [p.flipY] - view flipped
 * @param {number} [p.scrollX]
 * @param {number} [p.scrollY]
 * @return {WebPlot}
 */
function makeImagePlot({ra=150, dec=30, crota2=0, eastLeft=true, zoom=1, rotation=0, flipY=false,
                           scrollX=100, scrollY=200}={}) {
    const header= {maptype: GNOMONIC, crpix1: SIZE/2+.5, crpix2: SIZE/2+.5, crval1: ra, crval2: dec,
        cdelt1: eastLeft ? -PIX_DEG : PIX_DEG, cdelt2: PIX_DEG, crota2, using_cd: false, map_distortion: false};
    const projection= makeProjectionNew(header, CoordinateSys.EQ_J2000);
    const plot= {plotId: 'img', plotImageId: 'img-1', plotType: 'image', dataWidth: SIZE, dataHeight: SIZE,
        zoomFactor: zoom, imageCoordSys: CoordinateSys.EQ_J2000, dataCoordSys: CoordinateSys.EQ_J2000,
        projection, allWCSMap: {'': projection}, conversionCache: new Map(), viewDim: VIEW_DIM,
        screenSize: {width: SIZE*zoom, height: SIZE*zoom}};
    const pv= makePlotView(plot.plotId, WebPlotRequest.makeURIPlotRequest('http://example.com/a.fits'));
    return primePlot(updateTransform(
        {...pv, plots: [plot], primeIdx: 0, viewDim: VIEW_DIM, rotation, flipY, scrollX, scrollY}));
}

const expectPtsClose= (pt, expected, digits=6) => {
    expect(pt).toBeTruthy();
    expect(pt.x).toBeCloseTo(expected.x, digits);
    expect(pt.y).toBeCloseTo(expected.y, digits);
};


describe('Test WebPlotAnalysis.isPlotNorth()', () => {
    test('undefined plot', () => expect(isPlotNorth(undefined)).toBe(false));
    test('image with north up', () => expect(isPlotNorth(makeImagePlot())).toBe(true));
    test('image with north up at several zoom levels and declinations', () => {
        [.37, 1.7, 3.3].forEach( (zoom) => [0, 60, 85].forEach( (dec) =>
            expect(isPlotNorth(makeImagePlot({zoom, dec}))).toBe(true)));
    });
    test('image rotated on the sky', () => expect(isPlotNorth(makeImagePlot({crota2: 30}))).toBe(false));
    test('image with east to the right', () => expect(isPlotNorth(makeImagePlot({eastLeft: false}))).toBe(true));
    test('the view rotation is not considered', () => expect(isPlotNorth(makeImagePlot({rotation: 30}))).toBe(true));
});


describe('Test WebPlotAnalysis.isPlotRotatedNorth()', () => {
    test('undefined plot', () => expect(isPlotRotatedNorth(undefined)).toBe(false));
    test('image with north up', () => expect(isPlotRotatedNorth(makeImagePlot())).toBe(true));
    test('image rotated on the sky', () => expect(isPlotRotatedNorth(makeImagePlot({crota2: 30}))).toBe(false));
    test('view rotated', () => {
        expect(isPlotRotatedNorth(makeImagePlot({rotation: 30}))).toBe(false);
        expect(isPlotRotatedNorth(makeImagePlot({rotation: 180}))).toBe(false);
    });
    test('view rotated to undo the image rotation on the sky', () => {
        const northRotations= [30, 330].filter( (rotation) => isPlotRotatedNorth(makeImagePlot({crota2: 30, rotation})));
        expect(northRotations.length).toBe(1);
    });
    test('view flipped', () => expect(isPlotRotatedNorth(makeImagePlot({flipY: true}))).toBe(true));
});


describe('Test WebPlotAnalysis.getCenterPtOfPlot()', () => {
    test('undefined plot', () => expect(getCenterPtOfPlot(undefined)).toBeUndefined());
    test('center of the image is the projection center', () => {
        const wp= getCenterPtOfPlot(makeImagePlot({ra: 150, dec: 30}));
        expect(wp.type).toBe('WorldPt');
        expect(computeDistance(wp, makeWorldPt(150, 30))).toBeLessThan(1e-9);
    });
    test('the view does not change the center', () => {
        const wp= getCenterPtOfPlot(makeImagePlot({ra: 10, dec: -45, rotation: 70, zoom: 2.5, scrollX: -40}));
        expect(computeDistance(wp, makeWorldPt(10, -45))).toBeLessThan(1e-9);
    });
});


describe('Test WebPlotAnalysis.getRotationAngle()', () => {
    test('undefined plot', () => expect(getRotationAngle(undefined)).toBe(0));
    test('image with north up', () => expect(getRotationAngle(makeImagePlot())).toBeCloseTo(0, 6));
    test('image rotated on the sky', () => {
        expect(getRotationAngle(makeImagePlot({crota2: 30}))).toBeCloseTo(330, 6);
        expect(getRotationAngle(makeImagePlot({crota2: -30}))).toBeCloseTo(30, 6);
    });
    test('the view rotation is not considered', () =>
        expect(getRotationAngle(makeImagePlot({crota2: 30, rotation: 45}))).toBeCloseTo(330, 6));
    test('angle measured at a world point', () => {
        const plot= makeImagePlot({crota2: 30});
        const angle= getRotationAngle(plot, makeWorldPt(150.2, 30.2));
        expect(angle).toBeGreaterThan(330);      // north turns a little away from the center of a TAN projection
        expect(angle).toBeLessThan(331);
    });
    test('a world point that does not project uses the center of the image', () => {
        const plot= makeImagePlot({crota2: 30});
        expect(getRotationAngle(plot, makeWorldPt(330, -30))).toBeCloseTo(getRotationAngle(plot), 9);
    });
});


describe('Test WebPlotAnalysis.isEastLeftOfNorth()', () => {
    test('undefined plot or plot without a projection', () => {
        expect(isEastLeftOfNorth(undefined)).toBe(true);
        expect(isEastLeftOfNorth({dataWidth: 10, dataHeight: 10})).toBe(true);
    });
    test('projection that is not specified or not implemented', () => {
        const projection= {isSpecified: () => false, isImplemented: () => true, coordSys: CoordinateSys.EQ_J2000};
        expect(isEastLeftOfNorth({projection})).toBe(true);
        expect(isEastLeftOfNorth({projection: {...projection, isSpecified: () => true, isImplemented: () => false}}))
            .toBe(true);
    });

    const SKY_ROTATIONS= [0, 77, 200];
    const DECLINATIONS= [-60, 0, 60, 89, -89];
    const POLE_DECLINATIONS= [90, 89.99999, 89.999, 89.99, -90, -89.99999, -89.999, -89.99];

    test('east left at any declination and image rotation', () => {
        DECLINATIONS.forEach( (dec) => SKY_ROTATIONS.forEach( (crota2) =>
            expect(isEastLeftOfNorth(makeImagePlot({dec, crota2}))).toBe(true)));
    });
    test('east right at any declination and image rotation', () => {
        DECLINATIONS.forEach( (dec) => SKY_ROTATIONS.forEach( (crota2) =>
            expect(isEastLeftOfNorth(makeImagePlot({dec, crota2, eastLeft: false}))).toBe(false)));
    });
    test('image centered on or very near a pole', () => {
        POLE_DECLINATIONS.forEach( (dec) => SKY_ROTATIONS.forEach( (crota2) => {
            expect(isEastLeftOfNorth(makeImagePlot({dec, crota2}))).toBe(true);
            expect(isEastLeftOfNorth(makeImagePlot({dec, crota2, eastLeft: false}))).toBe(false);
        }));
    });
    test('the view rotation and flip are not considered', () => {
        expect(isEastLeftOfNorth(makeImagePlot({rotation: 120}))).toBe(true);
        expect(isEastLeftOfNorth(makeImagePlot({flipY: true}))).toBe(true);
    });
});


describe('Test WebPlotAnalysis.isCsysDirMatching()', () => {
    test('matching', () => {
        expect(isCsysDirMatching(makeImagePlot(), makeImagePlot({crota2: 90, dec: -10}))).toBe(true);
        expect(isCsysDirMatching(makeImagePlot({eastLeft: false}), makeImagePlot({eastLeft: false}))).toBe(true);
    });
    test('not matching', () => expect(isCsysDirMatching(makeImagePlot(), makeImagePlot({eastLeft: false}))).toBe(false));
});


describe('Test WebPlotAnalysis.computeBoundingBoxInDeviceCoordsForPlot()', () => {
    test('undefined plot', () => expect(computeBoundingBoxInDeviceCoordsForPlot(undefined)).toBeUndefined());
    test('image moved by the scroll', () => {
        const box= computeBoundingBoxInDeviceCoordsForPlot(makeImagePlot({scrollX: 100, scrollY: 200}));
        expect(box.x).toBeCloseTo(-100, 6);
        expect(box.y).toBeCloseTo(-200, 6);
        expect(box.w).toBeCloseTo(SIZE, 6);
        expect(box.h).toBeCloseTo(SIZE, 6);
    });
    test('image size changes with zoom', () => {
        const box= computeBoundingBoxInDeviceCoordsForPlot(makeImagePlot({zoom: .3, scrollX: -100, scrollY: -100}));
        expect(box.x).toBeCloseTo(100, 6);
        expect(box.y).toBeCloseTo(100, 6);
        expect(box.w).toBeCloseTo(300, 6);
        expect(box.h).toBeCloseTo(300, 6);
    });
    test('box of a rotated view holds the rotated image', () => {
        const box= computeBoundingBoxInDeviceCoordsForPlot(makeImagePlot({rotation: 30}));
        const expectedSize= SIZE * (Math.cos(Math.PI/6) + Math.sin(Math.PI/6));
        expect(box.w).toBeCloseTo(expectedSize, 6);
        expect(box.h).toBeCloseTo(expectedSize, 6);
    });
});


describe('Test WebPlotAnalysis.isFullyOnScreen()', () => {
    test('image larger than the view', () => expect(isFullyOnScreen(makeImagePlot(), VIEW_DIM)).toBe(false));
    test('small image in the view', () =>
        expect(isFullyOnScreen(makeImagePlot({zoom: .3, scrollX: -100, scrollY: -100}), VIEW_DIM)).toBe(true));
    test('image the height of the view', () =>
        expect(isFullyOnScreen(makeImagePlot({zoom: .6, scrollX: -100, scrollY: 0}), VIEW_DIM)).toBe(true));
    test('small image partly off the view', () =>
        expect(isFullyOnScreen(makeImagePlot({zoom: .3, scrollX: 100, scrollY: -100}), VIEW_DIM)).toBe(false));
    test('undefined plot', () => expect(isFullyOnScreen(undefined, VIEW_DIM)).toBe(false));
});


describe('Test WebPlotAnalysis.isImageCoveringArea()', () => {
    // image is at device x -100 to 900, y -200 to 800
    const plot= makeImagePlot();
    test('undefined point', () => expect(isImageCoveringArea(plot, undefined, 10, 10)).toBe(false));
    test('area on the image', () => {
        expect(isImageCoveringArea(plot, makeDevicePt(10, 10), 100, 100)).toBe(true);
        expect(isImageCoveringArea(plot, makeDevicePt(0, 0), VIEW_DIM.width, VIEW_DIM.height)).toBe(true);
    });
    test('area given as an image point', () =>
        expect(isImageCoveringArea(plot, makeImagePt(500, 500), 50, 50)).toBe(true));
    test('area off the image', () => expect(isImageCoveringArea(plot, makeDevicePt(-300, 10), 100, 100)).toBe(false));
    test('area partly off the image', () =>
        expect(isImageCoveringArea(plot, makeDevicePt(850, 10), 100, 100)).toBe(false));
});


describe('Test WebPlotAnalysis.getTopmostVisiblePoint()', () => {
    const X_OFF= 55;
    const Y_OFF= 120;

    test('offset point on the image is returned', () => {
        const pt= getTopmostVisiblePoint(makeImagePlot(), VIEW_DIM, X_OFF, Y_OFF);
        expect(pt.type).toBe('DevicePt');
        expectPtsClose(pt, makeDevicePt(X_OFF, Y_OFF));
    });

    test('image edge crossing the top of the view is used, offset into the image', () => {
        const plot= makeImagePlot({scrollX: -300, scrollY: 50});    // image top left corner at 300,-50
        const pt= getTopmostVisiblePoint(plot, VIEW_DIM, X_OFF, Y_OFF);
        expect(pt.type).toBe('DevicePt');
        expectPtsClose(pt, makeDevicePt(300 + X_OFF, Y_OFF));
    });

    test('image below the top of the view uses the top left corner, offset into the image', () => {
        [
            {zoom: 1, scrollX: -300, scrollY: -100},
            {zoom: 2, scrollX: -300, scrollY: -100},
            {zoom: 1, scrollX: 500, scrollY: 550, rotation: 180},
        ].forEach( (viewParams) => {
            const plot= makeImagePlot(viewParams);
            const box= computeBoundingBoxInDeviceCoordsForPlot(plot);
            expect(box.x).toBeGreaterThan(X_OFF);
            expect(box.y).toBeGreaterThan(0);
            const pt= getTopmostVisiblePoint(plot, VIEW_DIM, X_OFF, Y_OFF);
            // the corners tried are up to 1 image pixel in from the image edge
            expect(Math.abs(pt.x - (box.x + X_OFF))).toBeLessThanOrEqual(viewParams.zoom + 1e-6);
            expect(Math.abs(pt.y - (box.y + Y_OFF))).toBeLessThanOrEqual(viewParams.zoom + 1e-6);
        });
    });

    test('image off the view', () =>
        expect(getTopmostVisiblePoint(makeImagePlot({scrollX: 200, scrollY: -700}), VIEW_DIM, X_OFF, Y_OFF))
            .toBeUndefined());
});


describe('Test WebPlotAnalysis.getSelectedPts()', () => {
    const plot= makeImagePlot({scrollX: 0, scrollY: 0});
    const cc= CysConverter.make(plot);
    const wpAtDev= (x, y) => cc.getWorldCoords(makeDevicePt(x, y));
    // select the device area 100,100 to 300,300
    const selection= {pt0: cc.getScreenCoords(makeDevicePt(100, 100)), pt1: cc.getScreenCoords(makeDevicePt(300, 300))};
    const objList= [
        makePointDataObj(wpAtDev(200, 200)),   // 0: center
        makePointDataObj(wpAtDev(110, 110)),   // 1: in a corner of the rectangle, outside the circle
        makePointDataObj(wpAtDev(400, 200)),   // 2: outside
        makePointDataObj(wpAtDev(200, 290)),   // 3: near the bottom, inside both
        makePointDataObj(wpAtDev(50, 50)),     // 4: outside
    ];

    test('rectangle selection', () =>
        expect(getSelectedPts(selection, plot, objList, SelectedShape.rect.key)).toEqual([0, 1, 3]));
    test('rectangle is the default shape', () =>
        expect(getSelectedPts(selection, plot, objList, undefined)).toEqual([0, 1, 3]));
    test('selection points in either order', () =>
        expect(getSelectedPts({pt0: selection.pt1, pt1: selection.pt0}, plot, objList, SelectedShape.rect.key))
            .toEqual([0, 1, 3]));
    test('circle selection', () =>
        expect(getSelectedPts(selection, plot, objList, SelectedShape.circle.key)).toEqual([0, 3]));
    test('nothing to select', () => {
        expect(getSelectedPts(selection, plot, [], SelectedShape.rect.key)).toEqual([]);
        expect(getSelectedPts(undefined, plot, objList, SelectedShape.rect.key)).toEqual([]);
        expect(getSelectedPts(selection, undefined, objList, SelectedShape.circle.key)).toEqual([]);
    });
});
