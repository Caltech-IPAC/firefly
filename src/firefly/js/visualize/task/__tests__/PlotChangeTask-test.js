import {addOtherPlots} from '../PlotChangeTask.js';
import * as VisStoreRoots from '../../VisStoreRoots.js';

const PLOT_ID= 'aPlot';
const makePlot= (name, attributes={}) => ({plotId:PLOT_ID, plotImageId:name, attributes});
const makePv= (plots, primeIdx) => ({plotId:PLOT_ID, plots, primeIdx});
const mockStore= (pv) => jest.spyOn(VisStoreRoots, 'visRoot').mockReturnValue({plotViewAry:[pv], activePlotId:PLOT_ID});

describe('addOtherPlots', () => {
    afterEach(() => jest.restoreAllMocks());

    test('the other images come from the store, where the selection was removed while the server cropped', () => {
        const selected= {SELECTION:{pt0:1, pt1:2}};
        const pvAtCrop= makePv([makePlot('a', selected), makePlot('b', selected), makePlot('c', selected)], 1);
        const pvNow= makePv(pvAtCrop.plots.map( (p) => ({...p, attributes:{}})), 1);
        mockStore(pvNow);
        const cropped= makePlot('cropped');

        const plotAry= addOtherPlots(pvAtCrop, [cropped]);

        expect(plotAry).toEqual([pvNow.plots[0], cropped, pvNow.plots[2]]);
    });

    test('the cropped image replaces the one that was displayed at the crop, even if another is displayed now', () => {
        const pvAtCrop= makePv([makePlot('a'), makePlot('b'), makePlot('c')], 0);
        mockStore({...pvAtCrop, primeIdx:2});
        const cropped= makePlot('cropped');

        expect(addOtherPlots(pvAtCrop, [cropped]).map( (p) => p.plotImageId)).toEqual(['cropped', 'b', 'c']);
    });

    test('several new images replace all of them', () => {
        const pvAtCrop= makePv([makePlot('a'), makePlot('b')], 0);
        mockStore(pvAtCrop);
        const newPlotAry= [makePlot('x'), makePlot('y')];

        expect(addOtherPlots(pvAtCrop, newPlotAry)).toBe(newPlotAry);
    });
});
