import {makeGridDrawData} from 'firefly/drawingLayers/ComputeWebGridData.js';
import CoordinateSys from 'firefly/visualize/CoordSys.js';
import {CysConverter} from 'firefly/visualize/CsysConverter.js';
import {makeTransform} from 'firefly/visualize/PlotTransformUtils.js';
import {makeWorldPt} from 'firefly/visualize/Point.js';
import {changeHiPSProjectionCenterAndType, clonePlotWithZoom, getPixScaleDeg, WebPlot} from 'firefly/visualize/WebPlot.js';
import {WebPlotRequest} from 'firefly/visualize/WebPlotRequest.js';

import * as WebGrid from 'firefly/drawingLayers/WebGrid.js';

// the grid reads the coordinate system and label format from the user preferences through WebGrid
let mockGridCsys= CoordinateSys.EQ_J2000;
let mockGridLabelFormat= 'hms';
const mockDrawLayerParameters= (plot) => ({
    width: plot.dataWidth, height: plot.dataHeight, screenWidth: plot.screenSize.width,
    csys: mockGridCsys, labelFormat: mockGridLabelFormat
});

const VIEW_DIM= {width: 800, height: 600};
const HIPS_URL= 'https://example.com/hips/test';

/**
 * Make a HiPS plot as the plot view does: centered on lon,lat, zoomed to the field of view, with the view transform
 * @param {Object} p
 * @param {number} p.lon - center longitude, equatorial
 * @param {number} p.lat - center latitude, equatorial
 * @param {number} p.fov - field of view across the width of the view, degrees
 * @param {number} [p.roll] - rotation of the view, 0 is north up
 * @param {boolean} [p.aitoff] - true for an Aitoff projection
 * @return {WebPlot}
 */
function makeHiPSPlot({lon, lat, fov, roll= 0, aitoff= false}) {
    const wpRequest= WebPlotRequest.makeHiPSRequest(HIPS_URL);
    let plot= WebPlot.makeWebPlotDataHIPS('gridTest', HIPS_URL, wpRequest, {hips_frame: 'equatorial'});
    plot= changeHiPSProjectionCenterAndType(plot, makeWorldPt(lon, lat, CoordinateSys.EQ_J2000), aitoff, roll);
    // zoom so the width of the view covers about fov degrees
    const zoom= getPixScaleDeg(plot) * VIEW_DIM.width / fov; // degrees per image pixel / degrees per screen pixel
    plot= clonePlotWithZoom(plot, zoom);
    const scrollX= plot.screenSize.width/2 - VIEW_DIM.width/2;
    const scrollY= plot.screenSize.height/2 - VIEW_DIM.height/2;
    return {...plot, affTrans: makeTransform(0, 0, scrollX, scrollY, 0, false, false, VIEW_DIM), viewDim: VIEW_DIM};
}

function computeGrid(plot) {
    const drawData= makeGridDrawData(plot, CysConverter.make(plot), true);
    const labels= drawData.filter( (d) => d.text);
    return {
        lines: drawData.filter( (d) => !d.text),
        labels,
        raLabels: labels.filter( (d) => d.isLonLine),
        decLabels: labels.filter( (d) => !d.isLonLine),
    };
}

const angleOf= (label) => parseFloat(label.rotationAngle);

/**
 * convert a label like 0h40m or 0h39m58s to degrees
 * @param {String} text
 * @return {number}
 */
function raLabelToDeg(text) {
    const [, h, m= 0, s= 0]= text.match(/^(\d+)h(?:(\d+)m)?(?:([\d.]+)s)?$/).map( (v) => Number(v) || 0);
    return (h + m/60 + s/3600) * 15;
}

/**
 * convert a label like +40°, -0°30' or +0°00'20" to degrees
 * @param {String} text
 * @return {number}
 */
function decLabelToDeg(text) {
    const [, sign, d, m= 0, s= 0]= text.match(/^([+-]?)(\d+)°(?:(\d+)')?(?:([\d.]+)")?$/);
    const v= Number(d) + Number(m)/60 + Number(s)/3600;
    return sign==='-' ? -v : v;
}

/**
 * the smallest step between the sorted values
 * @param {Array.<number>} values
 * @return {number}
 */
const stepOf= (values) => {
    const sorted= [...values].sort( (a,b) => a-b);
    return Math.min(...sorted.slice(1).map( (v,i) => v - sorted[i]));
};

const isMultipleOf= (v, step) => Math.abs(v/step - Math.round(v/step)) < 1e-6;

describe('ComputeWebGridData.makeGridDrawData()', () => {

    beforeEach( () => {
        mockGridCsys= CoordinateSys.EQ_J2000;
        mockGridLabelFormat= 'hms';
        jest.spyOn(WebGrid, 'getDrawLayerParameters').mockImplementation(mockDrawLayerParameters);
    });

    afterEach( () => jest.restoreAllMocks());

    test('returns nothing without a plot or a converter', () => {
        expect(makeGridDrawData(undefined, undefined, true)).toBeUndefined();
        const plot= makeHiPSPlot({lon: 10, lat: 40, fov: 20});
        expect(makeGridDrawData(plot, undefined, true)).toBeUndefined();
    });

    test('draws lines and labels that fall on round values', () => {
        const {lines, raLabels, decLabels}= computeGrid(makeHiPSPlot({lon: 10, lat: 40, fov: 20}));
        expect(lines.length).toBeGreaterThan(0);
        expect(raLabels.length).toBeGreaterThanOrEqual(3);
        expect(decLabels.length).toBeGreaterThanOrEqual(3);

        raLabels.forEach( (l) => expect(l.text).toMatch(/^\d+h\d\dm$/));     // whole minutes of time at 20 degrees
        decLabels.forEach( (l) => expect(l.text).toMatch(/^[+-]?\d+°$/));   // whole degrees

        const raStep= stepOf(raLabels.map( (l) => raLabelToDeg(l.text)));
        const decStep= stepOf(decLabels.map( (l) => decLabelToDeg(l.text)));
        raLabels.forEach( (l) => expect(isMultipleOf(raLabelToDeg(l.text), raStep)).toBe(true));
        decLabels.forEach( (l) => expect(isMultipleOf(decLabelToDeg(l.text), decStep)).toBe(true));
        expect([30,15,10,5,2,1]).toContain(decStep);
        expect([30,15,7.5,5,3.75,2.5,1.25,.5,.25]).toContain(Number(raStep.toFixed(4))); // 2h ... 1m of time
    });

    test('the spacing gets finer as the field of view gets smaller', () => {
        const wide= computeGrid(makeHiPSPlot({lon: 10, lat: 0, fov: 20}));
        const narrow= computeGrid(makeHiPSPlot({lon: 10, lat: 0, fov: 1}));
        const tiny= computeGrid(makeHiPSPlot({lon: 10, lat: 0, fov: .02}));

        const decStep= (g) => stepOf(g.decLabels.map( (l) => decLabelToDeg(l.text)));
        expect(decStep(narrow)).toBeLessThan(decStep(wide));
        expect(decStep(tiny)).toBeLessThan(decStep(narrow));

        narrow.decLabels.forEach( (l) => expect(l.text).toMatch(/'$/));   // arc minutes at 1 degree
        tiny.decLabels.forEach( (l) => expect(l.text).toMatch(/"$/));     // arc seconds at .02 degrees
        tiny.raLabels.forEach( (l) => expect(l.text).toMatch(/s$/));      // seconds of time
    });

    test('labels are centered on the line with a gap, vertical labels read bottom to top', () => {
        const {labels, raLabels, decLabels}= computeGrid(makeHiPSPlot({lon: 10, lat: 0, fov: 20}));
        labels.forEach( (l) => {
            expect(l.textAlign).toBe('center');
            expect(l.textGap).toBeGreaterThan(0);
            expect(l.isDeviceAngle).toBe(true);
            const a= angleOf(l);
            expect(a).toBeGreaterThan(-120);  // never more than 30 degrees past upright
            expect(a).toBeLessThanOrEqual(60);
        });
        // at the equator, north up: RA lines are vertical, Dec lines are horizontal
        raLabels.forEach( (l) => expect(Math.abs(angleOf(l)+90)).toBeLessThan(5));
        decLabels.forEach( (l) => expect(Math.abs(angleOf(l))).toBeLessThan(5));
    });

    test('with a pole at the center the RA labels are spread around the pole', () => {
        const plot= makeHiPSPlot({lon: 0, lat: 89.5, fov: 40});
        const {raLabels}= computeGrid(plot);
        expect(raLabels.length).toBeGreaterThanOrEqual(12);
        const cc= CysConverter.make(plot);
        const pole= cc.getScreenCoords(makeWorldPt(0, 90, CoordinateSys.EQ_J2000));
        raLabels.forEach( (l) => {
            const d= Math.hypot(l.pts[0].x-pole.x, l.pts[0].y-pole.y);
            expect(d).toBeGreaterThan(20);  // not piled up on the pole
        });
    });

    test('a full sky Aitoff view uses 2 hour and 30 degree steps', () => {
        const {lines, raLabels, decLabels}= computeGrid(makeHiPSPlot({lon: 10, lat: 20, fov: 360, aitoff: true}));
        expect(lines.length).toBeGreaterThan(0);
        expect(decLabels.map( (l) => l.text).sort()).toEqual(['+30°', '+60°', '-30°', '-60°', '0°'].sort());
        raLabels.forEach( (l) => expect(l.text).toMatch(/^\d*[02468]h$/));
    });

    test('a view with north down still gets a grid', () => {
        const up= computeGrid(makeHiPSPlot({lon: 10, lat: 40, fov: 20}));
        const down= computeGrid(makeHiPSPlot({lon: 10, lat: 40, fov: 20, roll: 180}));
        expect(down.lines.length).toBeGreaterThan(0);
        expect(down.labels.map( (l) => l.text).sort()).toEqual(up.labels.map( (l) => l.text).sort());
        // the labels are still upright
        down.labels.forEach( (l) => expect(angleOf(l)).toBeGreaterThan(-120));
    });

    test('decimal labels for a decimal coordinate system', () => {
        mockGridCsys= CoordinateSys.GALACTIC;
        mockGridLabelFormat= 'dcm';
        const {raLabels, decLabels}= computeGrid(makeHiPSPlot({lon: 10, lat: 40, fov: 20}));
        [...raLabels, ...decLabels].forEach( (l) => expect(l.text).toMatch(/^-?\d+(\.\d+)?°$/));
        const lonValues= raLabels.map( (l) => parseFloat(l.text));
        const step= stepOf(lonValues);
        expect([30,15,10,5,2,1]).toContain(step);
        lonValues.forEach( (v) => expect(isMultipleOf(v, step)).toBe(true));
    });
});
