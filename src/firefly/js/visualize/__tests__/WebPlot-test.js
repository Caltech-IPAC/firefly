import {Band} from '../Band.js';
import CoordinateSys from '../CoordSys.js';
import {CysConverter} from '../CsysConverter.js';
import PlotState from '../PlotState.js';
import {makeImagePt, makeWorldPt} from '../Point.js';
import {ZoomType} from '../VisConst.js';
import {computeDistance, convertCelestial} from '../VisUtil.js';
import {
    BLANK_HIPS_URL, changeHiPSProjectionCenter, changeHiPSProjectionCenterAndType, clonePlotWithZoom,
    DEFAULT_BLANK_HIPS_TITLE, getDevPixScaleDeg, getFluxUnits, getHiPsTitleFromProperties, getPixScale,
    getPixScaleArcSec, getPixScaleDeg, getScreenPixScale, getScreenPixScaleArcSec, isBlankHiPSURL, isCelestialImage,
    isHiPS, isHiPSAitoff, isImage, isKnownType, makeHiPSScaleReferencePlot, processHeaderData, RDConst,
    replaceHiPSProjectionUsingProperties, replaceProjection, WebPlot
} from '../WebPlot.js';
import {WebPlotRequest} from '../WebPlotRequest.js';

const PIX_DEG= .001;
const WIDTH= 1000;
const HEIGHT= 500;
const HIPS_URL= 'https://example.com/hips/test';

/**
 * make a header in the form firefly uses, each key maps to {value,comment,idx}
 * @param {Object} entries - key to value
 * @return {Object}
 */
function makeHeader(entries) {
    return Object.fromEntries(Object.entries(entries).map( ([key,value], idx) => [key, {value:String(value), comment:'', idx}]));
}

/**
 * Header entries of a gnomonic (TAN) image of WIDTH x HEIGHT pixels of PIX_DEG degrees
 * @param {Object} [p]
 * @param {number} [p.ra]
 * @param {number} [p.dec]
 * @param {string} [p.alt] - alternate wcs letter for the keys
 * @return {Object}
 */
const tanEntries= ({ra=150, dec=30, alt=''}={}) => ({
    ['CTYPE1'+alt]: 'RA---TAN', ['CTYPE2'+alt]: 'DEC--TAN',
    ['CRPIX1'+alt]: WIDTH/2+.5, ['CRPIX2'+alt]: HEIGHT/2+.5,
    ['CRVAL1'+alt]: ra, ['CRVAL2'+alt]: dec,
    ['CDELT1'+alt]: -PIX_DEG, ['CDELT2'+alt]: PIX_DEG,
});

const IMAGE_BASE= {SIMPLE: 'T', BITPIX: -32, NAXIS: 2, NAXIS1: WIDTH, NAXIS2: HEIGHT};

/**
 * header entries for a cube with a linear wavelength axis
 * @param {number} crval3 - wavelength of the first plane
 * @return {Object}
 */
const waveEntries= (crval3) => ({NAXIS: 3, NAXIS3: 10, CTYPE3: 'WAVE', CUNIT3: 'um', CRPIX3: 1, CRVAL3: crval3, CDELT3: .1});

/**
 * Make a WebPlotInitializer like the server returns
 * @param {Object} [p]
 * @param {Array.<Object>} [p.headerAry] - header entries for each band
 * @param {boolean} [p.threeColor]
 * @param {Function} [p.setupRequest] - called with the WebPlotRequest
 * @param {Array.<RelatedData>} [p.relatedData]
 * @param {Object} [p.fitsData]
 * @return {WebPlotInitializer}
 */
function makeWpInit({headerAry=[{...IMAGE_BASE, ...tanEntries()}], threeColor=false, setupRequest,
                        relatedData, fitsData}={}) {
    const req= WebPlotRequest.makeURIPlotRequest('https://example.com/a.fits');
    req.setPlotId('plot1');
    setupRequest?.(req);
    const headers= headerAry.map( (h) => makeHeader(h));
    const bandState= {plotRequestSerialize: req.toString(), rangeValuesSerialize: undefined};
    return {
        plotState: {threeColor, bandStateAry: threeColor ? [bandState, bandState, bandState] : [bandState]},
        headerAry: headers,
        zeroHeaderAry: headers,
        dataWidth: WIDTH,
        dataHeight: HEIGHT,
        imageCoordSys: 'EQ_J2000',
        desc: 'a description',
        dataDesc: 'a data description',
        relatedData,
        fitsData,
    };
}

const makeImagePlot= (wpInitParams, makeParams) =>
    WebPlot.makeWebPlotData({plotId: 'plot1', wpInit: makeWpInit(wpInitParams), ...makeParams});

/**
 * @param {Object} [p]
 * @param {Object} [p.hipsProperties]
 * @param {string} [p.url]
 * @return {WebPlot}
 */
function makeHiPSPlot({hipsProperties={hips_frame: 'equatorial'}, url=HIPS_URL}={}) {
    const wpRequest= WebPlotRequest.makeHiPSRequest(url);
    return WebPlot.makeWebPlotDataHIPS('hips1', url, wpRequest, hipsProperties);
}

const centerOf= (plot) => makeWorldPt(plot.projection.header.crval1, plot.projection.header.crval2, plot.projection.coordSys);


describe('Test WebPlot plot type checks', () => {
    const imagePlot= makeImagePlot();
    const hipsPlot= makeHiPSPlot();
    test('isImage()', () => {
        expect(isImage(imagePlot)).toBe(true);
        expect(isImage(hipsPlot)).toBe(false);
        expect(isImage(undefined)).toBe(false);
    });
    test('isHiPS()', () => {
        expect(isHiPS(hipsPlot)).toBe(true);
        expect(isHiPS(imagePlot)).toBe(false);
        expect(isHiPS(undefined)).toBe(false);
    });
    test('isKnownType()', () => {
        expect(isKnownType(imagePlot)).toBe(true);
        expect(isKnownType(hipsPlot)).toBe(true);
        expect(isKnownType({plotType: 'other'})).toBe(false);
        expect(isKnownType(undefined)).toBe(false);
    });
    test('isCelestialImage()', () => {
        expect(isCelestialImage(imagePlot)).toBe(true);
        expect(isCelestialImage(hipsPlot)).toBe(false);
        expect(isCelestialImage(makeImagePlot({headerAry: [IMAGE_BASE]}))).toBe(false);
    });
    test('isHiPSAitoff()', () => {
        expect(isHiPSAitoff(hipsPlot)).toBe(false);
        expect(isHiPSAitoff(changeHiPSProjectionCenterAndType(hipsPlot, undefined, true))).toBe(true);
        expect(isHiPSAitoff(imagePlot)).toBe(false);
    });
});


describe('Test WebPlot HiPS helpers', () => {
    test('getHiPsTitleFromProperties()', () => {
        expect(getHiPsTitleFromProperties({obs_title: 'title', label: 'label'})).toBe('title');
        expect(getHiPsTitleFromProperties({label: 'label'})).toBe('label');
        expect(getHiPsTitleFromProperties({})).toBe('HiPS');
    });
    test('isBlankHiPSURL()', () => {
        expect(isBlankHiPSURL(BLANK_HIPS_URL)).toBe(true);
        expect(isBlankHiPSURL('Blank')).toBe(true);
        expect(isBlankHiPSURL(HIPS_URL)).toBe(false);
    });
});


describe('Test WebPlot.makeWebPlotDataHIPS()', () => {
    test('basic HiPS plot', () => {
        const plot= makeHiPSPlot({hipsProperties: {hips_frame: 'equatorial', obs_title: 'My HiPS', label: 'lab',
                hips_initial_ra: '83.6', hips_initial_dec: '22.0'}});
        expect(plot.plotType).toBe('hips');
        expect(plot.plotId).toBe('hips1');
        expect(plot.hipsUrlRoot).toBe(HIPS_URL);
        expect(plot.title).toBe('My HiPS');
        expect(plot.dataDesc).toBe('lab');
        expect(plot.blank).toBe(false);
        expect(plot.imageCoordSys).toBe(CoordinateSys.EQ_J2000);
        expect(plot.dataCoordSys).toBe(CoordinateSys.EQ_J2000);
        expect(plot.allWCSMap['']).toBe(plot.projection);
        expect(computeDistance(centerOf(plot), makeWorldPt(83.6, 22))).toBeLessThan(1e-9);
        expect(plot.screenSize.width).toBeCloseTo(plot.dataWidth*plot.zoomFactor, 6);
        expect(isHiPSAitoff(plot)).toBe(false);
        expect(plot.plotState.getWebPlotRequest().getHipsRootUrl()).toBe(HIPS_URL);
    });

    test('coordinate system from hips_frame', () => {
        expect(makeHiPSPlot({hipsProperties: {hips_frame: 'equatorial'}}).imageCoordSys).toBe(CoordinateSys.EQ_J2000);
        expect(makeHiPSPlot({hipsProperties: {hips_frame: 'galactic'}}).imageCoordSys).toBe(CoordinateSys.GALACTIC);
        expect(makeHiPSPlot({hipsProperties: {hips_frame: 'ecliptic'}}).imageCoordSys).toBe(CoordinateSys.ECL_B1950);
    });
    test('coordinate system from the old coordsys property', () => {
        expect(makeHiPSPlot({hipsProperties: {coordsys: 'C'}}).imageCoordSys).toBe(CoordinateSys.EQ_J2000);
        expect(makeHiPSPlot({hipsProperties: {coordsys: 'G'}}).imageCoordSys).toBe(CoordinateSys.GALACTIC);
        expect(makeHiPSPlot({hipsProperties: {coordsys: 'E'}}).imageCoordSys).toBe(CoordinateSys.ECL_B1950);
    });
    test('coordinate system defaults to galactic', () => {
        expect(makeHiPSPlot({hipsProperties: {}}).imageCoordSys).toBe(CoordinateSys.GALACTIC);
        expect(makeHiPSPlot({hipsProperties: {hips_frame: 'other', coordsys: 'C'}}).imageCoordSys)
            .toBe(CoordinateSys.GALACTIC);
    });

    test('tile formats', () => {
        const png= makeHiPSPlot({hipsProperties: {hips_tile_format: 'png jpeg'}});
        expect(png.hasFits).toBe(false);
        expect(png.hasFitsCube).toBe(false);
        const fits= makeHiPSPlot({hipsProperties: {hips_tile_format: 'jpeg fits'}});
        expect(fits.hasFits).toBe(true);
        expect(fits.hasFitsCube).toBe(false);
        const cube= makeHiPSPlot({hipsProperties: {hips_tile_format: 'png', custom_tile_format: 'fits-cube'}});
        expect(cube.hasFits).toBe(true);
        expect(cube.hasFitsCube).toBe(true);
    });

    test('cube depth and first frame', () => {
        const plot= makeHiPSPlot({hipsProperties: {hips_cube_depth: '12', hips_cube_firstframe: '5'}});
        expect(plot.cubeDepth).toBe(12);
        expect(plot.cubeIdx).toBe(5);
        const notCube= makeHiPSPlot();
        expect(notCube.cubeDepth).toBe(1);
        expect(notCube.cubeIdx).toBe(0);
    });

    test('blank HiPS ignores the initial position and title', () => {
        const plot= makeHiPSPlot({url: BLANK_HIPS_URL,
            hipsProperties: {hips_frame: 'equatorial', obs_title: 'x', hips_initial_ra: '83.6', hips_initial_dec: '22'}});
        expect(plot.blank).toBe(true);
        expect(plot.title).toBe(DEFAULT_BLANK_HIPS_TITLE);
        expect(computeDistance(centerOf(plot), makeWorldPt(0, 0))).toBeLessThan(1e-9);
    });
});


describe('Test WebPlot.makeWebPlotData()', () => {
    test('basic image plot', () => {
        const plot= makeImagePlot({fitsData: {fitsFileSize: 123}});
        expect(plot.plotType).toBe('image');
        expect(plot.plotId).toBe('plot1');
        expect(plot.dataWidth).toBe(WIDTH);
        expect(plot.dataHeight).toBe(HEIGHT);
        expect(plot.imageCoordSys).toBe(CoordinateSys.EQ_J2000);
        expect(plot.plotDesc).toBe('a description');
        expect(plot.dataDesc).toBe('a data description');
        expect(plot.projection.isSpecified()).toBe(true);
        expect(plot.allWCSMap['']).toBe(plot.projection);
        expect(plot.plotState.isThreeColor()).toBe(false);
        expect(plot.webFitsData).toEqual([{fitsFileSize: 123, dataMin: 0, dataMax: 0}]);
        expect(plot.cubeIdx).toBe(-1);
        expect(plot.totalImageHdusInFile).toBe(1);
        expect(plot.rawData.bandData.length).toBe(1);
        expect(computeDistance(CysConverter.make(plot).getWorldCoords(makeImagePt(WIDTH/2, HEIGHT/2)),
            makeWorldPt(150, 30))).toBeLessThan(1e-9);
    });

    test('missing fits data', () => expect(makeImagePlot().webFitsData).toEqual([{dataMin: 0, dataMax: 0}]));

    test('hdu number comes from the header', () => {
        const plot= makeImagePlot({headerAry: [{...IMAGE_BASE, ...tanEntries(), SPOT_EXT: 3}]});
        expect(plot.plotState.get(Band.NO_BAND).hduNumber).toBe(3);
    });

    test('color table from the request', () => {
        expect(makeImagePlot({setupRequest: (r) => r.setInitialColorTable(4)}).colorTableId).toBe('4');
    });

    test('related data gets an id', () => {
        const plot= makeImagePlot({relatedData: [{dataKey: 'mask', dataType: RDConst.IMAGE_MASK, band: 'NO_BAND'}]});
        expect(plot.relatedData[0].relatedDataId).toBe(`plot1-Related-mask-NO_BAND-${WIDTH}-${HEIGHT}`);
        expect(plot.relatedData[0].dataType).toBe(RDConst.IMAGE_MASK);
    });

    describe('initial zoom', () => {
        const viewDim= {width: 400, height: 300};
        test('without a view size the zoom level is used', () => {
            expect(makeImagePlot({setupRequest: (r) => r.setInitialZoomLevel(2)}).zoomFactor).toBe(2);
        });
        test('zoom level', () => {
            const plot= makeImagePlot({setupRequest: (r) => {
                    r.setZoomType(ZoomType.LEVEL);
                    r.setInitialZoomLevel(.5);
                }}, {viewDim});
            expect(plot.zoomFactor).toBe(.5);
            expect(plot.screenSize).toEqual({width: WIDTH*.5, height: HEIGHT*.5});
        });
        test('zoom to width', () => {
            const plot= makeImagePlot({setupRequest: (r) => r.setZoomType(ZoomType.TO_WIDTH)}, {viewDim});
            expect(plot.zoomFactor).toBeCloseTo(400/WIDTH, 9);
        });
        test('zoom to width and height', () => {
            const plot= makeImagePlot({setupRequest: (r) => r.setZoomType(ZoomType.TO_WIDTH_HEIGHT)}, {viewDim});
            expect(plot.zoomFactor).toBeCloseTo(Math.min(400/WIDTH, 300/HEIGHT), 9);
        });
        test('arcsec per screen pixel', () => {
            const plot= makeImagePlot({setupRequest: (r) => {
                    r.setZoomType(ZoomType.ARCSEC_PER_SCREEN_PIX);
                    r.setZoomArcsecPerScreenPix(1.8);
                }}, {viewDim});
            expect(plot.zoomFactor).toBeCloseTo(PIX_DEG*3600/1.8, 9);
        });
    });

    describe('alternate WCS', () => {
        test('all alternate projections are found', () => {
            const altLetters= ['A', 'Q', 'X', 'Z'];
            const header= {...IMAGE_BASE, ...tanEntries()};
            altLetters.forEach( (alt, idx) => Object.assign(header, tanEntries({ra: 10*(idx+1), alt})));
            const plot= makeImagePlot({headerAry: [header]});
            expect(Object.keys(plot.allWCSMap).sort()).toEqual(['', ...altLetters]);
            altLetters.forEach( (alt, idx) => expect(plot.allWCSMap[alt].header.crval1).toBe(10*(idx+1)));
        });
        test('an alternate projection is used when the primary is not specified', () => {
            const plot= makeImagePlot({headerAry: [{...IMAGE_BASE, ...tanEntries({ra: 20, alt: 'B'})}]});
            expect(plot.projection).toBe(plot.allWCSMap.B);
            expect(plot.allWCSMap['']).toBe(plot.allWCSMap.B);
            expect(plot.projection.header.crval1).toBe(20);
        });
    });

    test('three color plot', () => {
        const header= {...IMAGE_BASE, ...tanEntries()};
        const plot= makeImagePlot({threeColor: true, headerAry: [header, header, header]});
        expect(plot.plotState.isThreeColor()).toBe(true);
        expect(plot.rawData.bandData.length).toBe(3);
        expect(plot.rawData.bandData[0].nanPixelColor).toBeUndefined();
        expect(plot.headerAry.length).toBe(3);
    });
});


describe('Test WebPlot.replacePlotValues()', () => {
    test('zoom and screen size', () => {
        const plot= WebPlot.replacePlotValues({...makeImagePlot(), tileData: {}}, undefined, 2);
        expect(plot.zoomFactor).toBe(2);
        expect(plot.screenSize).toEqual({width: WIDTH*2, height: HEIGHT*2});
        expect(plot.tileData).toBeUndefined();
    });
    test('color table', () => {
        expect(WebPlot.replacePlotValues(makeImagePlot(), undefined, 1, undefined, 7).colorTableId).toBe('7');
    });
    test('bias, contrast and nan color', () => {
        const original= makeImagePlot();
        const plot= WebPlot.replacePlotValues(original, undefined, 1, undefined, undefined, .3, 2, [1, 2, 3, 255]);
        expect(plot.rawData.bandData[0]).toMatchObject({bias: .3, contrast: 2, nanPixelColor: [1, 2, 3, 255]});
        expect(original.rawData.bandData[0].bias).toBe(.5);    // the original is not changed
    });
    test('bias, contrast and nan color are kept when not passed', () => {
        const original= makeImagePlot();
        const plot= WebPlot.replacePlotValues(original, undefined, 1, undefined, undefined, undefined, 3, []);
        expect(plot.rawData.bandData[0].bias).toBe(.5);
        expect(plot.rawData.bandData[0].contrast).toBe(3);
        expect(plot.rawData.bandData[0].nanPixelColor).toEqual(original.rawData.bandData[0].nanPixelColor);
    });
    test('band use is only set for three color', () => {
        const header= {...IMAGE_BASE, ...tanEntries()};
        const threeColor= makeImagePlot({threeColor: true, headerAry: [header, header, header]});
        const args= [undefined, 1, undefined, undefined, undefined, undefined, undefined, true, false, true];
        expect(WebPlot.replacePlotValues(threeColor, ...args).rawData).toMatchObject({useRed: true, useGreen: false, useBlue: true});
        expect(WebPlot.replacePlotValues(makeImagePlot(), ...args).rawData.useGreen).toBe(true);
    });
    test('plot state from json', () => {
        const plot= makeImagePlot();
        const newPlot= WebPlot.replacePlotValues(plot, PlotState.convertToJSON(plot.plotState), 1);
        expect(newPlot.plotState).not.toBe(plot.plotState);
        expect(newPlot.plotState.getWebPlotRequest().getURL()).toBe('https://example.com/a.fits');
    });
});


describe('Test WebPlot projection changes', () => {
    test('replaceProjection() makes a new conversion cache', () => {
        const plot= makeImagePlot();
        const newPlot= replaceProjection(plot, plot.allWCSMap['']);
        expect(newPlot.conversionCache).not.toBe(plot.conversionCache);
        expect(newPlot.allWCSMap).toEqual({'': plot.projection});
    });

    test('replaceHiPSProjectionUsingProperties() changes the coordinate system', () => {
        const plot= makeHiPSPlot();
        const newPlot= replaceHiPSProjectionUsingProperties(plot, {hips_frame: 'galactic'}, makeWorldPt(10, 20));
        expect(newPlot.imageCoordSys).toBe(CoordinateSys.GALACTIC);
        expect(newPlot.dataCoordSys).toBe(CoordinateSys.GALACTIC);
        expect(newPlot.allWCSMap['']).toBe(newPlot.projection);
        expect(newPlot.projection.header.crval1).toBe(10);
        expect(newPlot.projection.header.crval2).toBe(20);
        expect(isHiPSAitoff(newPlot)).toBe(false);
        const aitoff= changeHiPSProjectionCenterAndType(plot, undefined, true);
        expect(isHiPSAitoff(replaceHiPSProjectionUsingProperties(aitoff, {hips_frame: 'galactic'}))).toBe(true);
    });

    test('replaceHiPSProjectionUsingProperties() does not use old conversions', () => {
        const plot= makeHiPSPlot();       // equatorial, centered on 0,0
        const wp= makeWorldPt(5, 5, CoordinateSys.EQ_J2000);
        const ipBefore= CysConverter.make(plot).getImageCoords(wp);
        // galactic, centered on wp
        const newPlot= replaceHiPSProjectionUsingProperties(plot, {hips_frame: 'galactic'},
            convertCelestial(wp, CoordinateSys.GALACTIC));
        const ipAfter= CysConverter.make(newPlot).getImageCoords(wp);
        expect(ipAfter.x).not.toBeCloseTo(ipBefore.x, 3);
        const expected= CysConverter.make(replaceProjection(newPlot, newPlot.projection)).getImageCoords(wp);
        expect(ipAfter.x).toBeCloseTo(expected.x, 6);
        expect(ipAfter.y).toBeCloseTo(expected.y, 6);
    });

    test('changeHiPSProjectionCenterAndType() moves the center and keeps the rest', () => {
        const plot= changeHiPSProjectionCenterAndType(makeHiPSPlot(), makeWorldPt(10, 20), true, 45);
        const moved= changeHiPSProjectionCenterAndType(plot, makeWorldPt(30, -40));
        expect(computeDistance(centerOf(moved), makeWorldPt(30, -40))).toBeLessThan(1e-5);
        expect(isHiPSAitoff(moved)).toBe(true);
        expect(moved.projection.header.hipsRoll).toBe(45);
        expect(moved.conversionCache).not.toBe(plot.conversionCache);
    });
    test('changeHiPSProjectionCenterAndType() without a point keeps the center', () => {
        const plot= changeHiPSProjectionCenterAndType(makeHiPSPlot(), makeWorldPt(10, 20));
        const changed= changeHiPSProjectionCenterAndType(plot, undefined, true, 180);
        expect(computeDistance(centerOf(changed), makeWorldPt(10, 20))).toBeLessThan(1e-9);
        expect(isHiPSAitoff(changed)).toBe(true);
        expect(changed.projection.header.hipsRoll).toBe(180);
    });
    test('changeHiPSProjectionCenterAndType() converts the point to the HiPS coordinate system', () => {
        const plot= makeHiPSPlot({hipsProperties: {hips_frame: 'galactic'}});
        const wp= makeWorldPt(150, 30, CoordinateSys.EQ_J2000);
        const moved= changeHiPSProjectionCenterAndType(plot, wp);
        expect(moved.projection.coordSys).toBe(CoordinateSys.GALACTIC);
        expect(computeDistance(centerOf(moved), convertCelestial(wp, CoordinateSys.GALACTIC))).toBeLessThan(1e-9);
    });
    test('changeHiPSProjectionCenterAndType() with no plot', () =>
        expect(changeHiPSProjectionCenterAndType(undefined, makeWorldPt(1, 1))).toBeUndefined());
    test('changeHiPSProjectionCenter()', () => {
        const plot= changeHiPSProjectionCenterAndType(makeHiPSPlot(), undefined, true, 30);
        const moved= changeHiPSProjectionCenter(plot, makeWorldPt(5, 6));
        expect(computeDistance(centerOf(moved), makeWorldPt(5, 6))).toBeLessThan(1e-5);
        expect(isHiPSAitoff(moved)).toBe(true);
        expect(moved.projection.header.hipsRoll).toBe(30);
    });
    test('makeHiPSScaleReferencePlot() is centered on 0,0 with north up', () => {
        const plot= changeHiPSProjectionCenterAndType(makeHiPSPlot(), makeWorldPt(10, 20), true, 70);
        const {refPlot, cc}= makeHiPSScaleReferencePlot(plot);
        expect(computeDistance(centerOf(refPlot), makeWorldPt(0, 0))).toBeLessThan(1e-9);
        expect(refPlot.projection.header.hipsRoll).toBe(0);
        expect(isHiPSAitoff(refPlot)).toBe(true);
        expect(cc).toBeInstanceOf(CysConverter);
    });
});


describe('Test WebPlot.clonePlotWithZoom()', () => {
    test('undefined plot', () => expect(clonePlotWithZoom(undefined, 2)).toBeUndefined());
    test('zoom and screen size', () => {
        const plot= makeImagePlot();
        const zoomed= clonePlotWithZoom(plot, 3);
        expect(zoomed.zoomFactor).toBe(3);
        expect(zoomed.screenSize).toEqual({width: WIDTH*3, height: HEIGHT*3});
        expect(plot.zoomFactor).toBe(1);
    });
});


describe('Test WebPlot pixel scale', () => {
    const imagePlot= makeImagePlot();
    const zoomedImage= clonePlotWithZoom(imagePlot, 2);

    test('image pixel scale', () => {
        expect(getPixScaleDeg(imagePlot)).toBeCloseTo(PIX_DEG, 9);
        expect(getPixScaleArcSec(imagePlot)).toBeCloseTo(PIX_DEG*3600, 6);
        expect(getPixScale(imagePlot)).toEqual({value: getPixScaleArcSec(imagePlot), unit: 'arcsec'});
        expect(getPixScaleDeg(zoomedImage)).toBeCloseTo(PIX_DEG, 9);
    });
    test('image screen pixel scale', () => {
        expect(getScreenPixScaleArcSec(zoomedImage)).toBeCloseTo(PIX_DEG*3600/2, 6);
        expect(getScreenPixScale(zoomedImage)).toEqual({value: getScreenPixScaleArcSec(zoomedImage), unit: 'arcsec'});
        expect(getDevPixScaleDeg(zoomedImage)).toBeCloseTo(PIX_DEG/2, 9);
    });
    test('no plot or unknown type', () => {
        [undefined, {plotType: 'other', projection: imagePlot.projection}].forEach( (p) => {
            expect(getPixScaleDeg(p)).toBe(0);
            expect(getScreenPixScaleArcSec(p)).toBe(0);
            expect(getDevPixScaleDeg(p)).toBe(0);
        });
    });

    test('HiPS pixel scale does not depend on the center or roll', () => {
        const plot= clonePlotWithZoom(makeHiPSPlot(), 1e-5);
        const scaleDeg= getPixScaleDeg(plot);
        expect(scaleDeg).toBeGreaterThan(0);
        [
            changeHiPSProjectionCenterAndType(plot, makeWorldPt(120, 80), undefined, 90),
            changeHiPSProjectionCenterAndType(plot, makeWorldPt(200, -89), undefined, 180),
            changeHiPSProjectionCenterAndType(plot, makeWorldPt(0, 0), true, 30),
        ].forEach( (p) => {
            expect(getPixScaleDeg(p)).toBeCloseTo(scaleDeg, 9);
            expect(getScreenPixScaleArcSec(p)).toBeCloseTo(getScreenPixScaleArcSec(plot), 6);
        });
        expect(getPixScaleArcSec(plot)).toBeCloseTo(scaleDeg*3600, 6);
    });
    test('HiPS screen pixel scale is the image pixel scale divided by the zoom', () => {
        const plot= clonePlotWithZoom(makeHiPSPlot(), 1e-5);
        expect(getScreenPixScaleArcSec(plot)).toBeCloseTo(getPixScaleArcSec(plot)/1e-5, 3);
        const zoomed= clonePlotWithZoom(plot, 2e-5);
        expect(getScreenPixScaleArcSec(zoomed)).toBeCloseTo(getScreenPixScaleArcSec(plot)/2, 6);
    });

    test('image without a celestial projection uses cdelt', () => {
        const plot= makeImagePlot({headerAry: [{...IMAGE_BASE, CTYPE1: 'LINEAR', CTYPE2: 'LINEAR',
                CRPIX1: 1, CRPIX2: 1, CRVAL1: 0, CRVAL2: 0, CDELT1: 2.5, CDELT2: 2.5, CUNIT1: 'mm', CUNIT2: 'mm'}]});
        expect(getPixScaleArcSec(plot)).toBeNaN();
        expect(getPixScale(plot)).toEqual({value: 2.5, unit: 'mm'});
        expect(getScreenPixScale(clonePlotWithZoom(plot, 2))).toEqual({value: 1.25, unit: 'mm'});
    });
});


describe('Test WebPlot.getFluxUnits()', () => {
    test('flux units from the header', () => {
        const plot= makeImagePlot({headerAry: [{...IMAGE_BASE, ...tanEntries(), BUNIT: 'Jy/beam'}]});
        expect(getFluxUnits(plot, Band.NO_BAND)).toBe('Jy/beam');
        expect(getFluxUnits(plot)).toBe('Jy/beam');
    });
    test('three color flux units for each band', () => {
        const h= {...IMAGE_BASE, ...tanEntries()};
        const plot= makeImagePlot({threeColor: true, headerAry: [{...h, BUNIT: 'r'}, {...h, BUNIT: 'g'}, {...h, BUNIT: 'b'}]});
        expect(getFluxUnits(plot, Band.RED)).toBe('r');
        expect(getFluxUnits(plot, Band.GREEN)).toBe('g');
        expect(getFluxUnits(plot, Band.BLUE)).toBe('b');
    });
    test('no plot or HiPS', () => {
        expect(getFluxUnits(undefined)).toBe('');
        expect(getFluxUnits(makeHiPSPlot())).toBe('');
    });
});


describe('Test WebPlot.processHeaderData()', () => {
    test('single band', () => {
        const wpInit= makeWpInit({headerAry: [{...IMAGE_BASE, ...tanEntries({ra: 33}), ...waveEntries(2)}]});
        const {processHeader, wlData, wlDataAry, wlTableRelatedAry}= processHeaderData(wpInit);
        expect(processHeader.crval1).toBe(33);
        expect(wlData).toBeDefined();
        expect(wlDataAry).toEqual([wlData]);
        expect(wlTableRelatedAry).toBeUndefined();
    });
    test('image without wavelength', () => {
        const {wlData}= processHeaderData(makeWpInit());
        expect(wlData).toBeUndefined();
    });
    test('three color has wavelength data for each band', () => {
        const h= {...IMAGE_BASE, ...tanEntries()};
        const wpInit= makeWpInit({threeColor: true,
            headerAry: [{...h, ...waveEntries(1)}, {...h, ...waveEntries(2)}, {...h, ...waveEntries(3)}]});
        const plotState= PlotState.makePlotStateWithJson(wpInit.plotState);
        const {wlDataAry}= processHeaderData(wpInit, plotState);
        expect(wlDataAry.length).toBe(3);
        wlDataAry.forEach( (wl) => expect(wl).toBeDefined());
        expect(wlDataAry[0]).not.toEqual(wlDataAry[2]);
    });
    test('wavelength table related data for the band', () => {
        const related= [
            {dataType: RDConst.WAVELENGTH_TABLE_RESOLVED, band: 'NO_BAND', dataKey: 'a'},
            {dataType: RDConst.WAVELENGTH_TABLE_RESOLVED, band: 'RED', dataKey: 'b'},
            {dataType: RDConst.TABLE, band: 'NO_BAND', dataKey: 'c'},
        ];
        const {wlTableRelatedAry}= processHeaderData(makeWpInit({relatedData: related}));
        expect(wlTableRelatedAry.map( (r) => r.dataKey)).toEqual(['a']);
    });
});
