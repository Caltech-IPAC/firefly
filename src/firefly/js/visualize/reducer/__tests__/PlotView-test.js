import {makePlotView, replacePlots} from '../PlotView.js';
import {ExpandType} from '../../VisConst.js';
import {WebPlot} from '../../WebPlot.js';
import {WebPlotRequest} from '../../WebPlotRequest.js';
import {RangeValues} from '../../RangeValues.js';

const PLOT_ID= 'aPlot';

const makeHeader= (width, height, hduNumber) => Object.fromEntries(
    Object.entries({
        BITPIX:-32, NAXIS:2, NAXIS1:width, NAXIS2:height, SPOT_EXT:hduNumber,
        CTYPE1:'RA---TAN', CTYPE2:'DEC--TAN', CRPIX1:1, CRPIX2:1, CRVAL1:10, CRVAL2:20, CDELT1:-.001, CDELT2:.001
    }).map( ([key,value], idx) => [key, {value:String(value), comment:'', idx}]));

const makeImagePlot= (width, height, hduNumber) => WebPlot.makeWebPlotData({
    plotId: PLOT_ID,
    viewDim: {width:100, height:100},
    wpInit: {
        imageCoordSys: 'EQ_J2000', dataWidth:width, dataHeight:height, zeroHeaderAry: [{}],
        headerAry: [makeHeader(width, height, hduNumber)],
        plotState: {
            ctxStr:'ctx',
            bandStateAry: {
                plotRequestSerialize: WebPlotRequest.makeFilePlotRequest('file.fits').toString(),
                rangeValuesSerialize: RangeValues.makeSimple('percent', 1, 99, 'linear').toJSON(),
                workingFitsFileStr: 'file.fits'
            }
        }
    }
});

describe('replacePlots', () => {
    const makePvWithThreePlots= () => {
        const pv= {...makePlotView(PLOT_ID, WebPlotRequest.makeFilePlotRequest('file.fits'), {}),
            viewDim:{width:100, height:100}};
        return replacePlots(pv, [makeImagePlot(40,30,1), makeImagePlot(40,30,2), makeImagePlot(20,10,3)],
            undefined, ExpandType.COLLAPSE, true);
    };
    const getImageIds= (pv) => pv.plots.map( (p) => p.plotImageId);

    test('cropping one image keeps the plotImageId of the others, so their loaded data is still found', () => {
        const pv= makePvWithThreePlots();
        const idsBefore= getImageIds(pv);
        const plotAry= [pv.plots[0], makeImagePlot(10,10,0), pv.plots[2]];

        const idsAfter= getImageIds(replacePlots(pv, plotAry, undefined, ExpandType.COLLAPSE, false));

        expect(idsAfter[0]).toBe(idsBefore[0]);
        expect(idsAfter[2]).toBe(idsBefore[2]);
        expect(idsBefore).not.toContain(idsAfter[1]);
        expect(new Set(idsAfter).size).toBe(3);
    });

    test('cropping all the images gives each a new plotImageId', () => {
        const pv= makePvWithThreePlots();
        const idsBefore= getImageIds(pv);
        const plotAry= [makeImagePlot(10,10,1), makeImagePlot(10,10,2), makeImagePlot(10,10,3)];

        const idsAfter= getImageIds(replacePlots(pv, plotAry, undefined, ExpandType.COLLAPSE, false));

        expect(new Set([...idsBefore, ...idsAfter]).size).toBe(6);
    });
});
