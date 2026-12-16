import PlotState from '../../visualize/PlotState.js';
import {Band} from '../../visualize/Band.js';
import {getSaveFileExt} from '../FitsDownloadDialog.jsx';

const FITS_BAND= {plotRequestSerialize:'type=FILE', fileType:'FITS'};
const ASDF_BAND= {plotRequestSerialize:'type=FILE', fileType:'ASDF'};

const makePlot= (plotType, threeColor, bandStateAry) =>
    ({plotType, plotState: PlotState.makePlotStateWithJson({threeColor, bandStateAry})});

describe('getSaveFileExt', () => {
    test('the source file keeps its own type', () => {
        expect(getSaveFileExt(makePlot('image', false, [FITS_BAND]), Band.NO_BAND, 'fits')).toBe('fits');
        expect(getSaveFileExt(makePlot('image', false, [ASDF_BAND]), Band.NO_BAND, 'fits')).toBe('asdf');
    });

    test('PNG and region files do not depend on the source file', () => {
        expect(getSaveFileExt(makePlot('image', false, [ASDF_BAND]), Band.NO_BAND, 'png')).toBe('png');
        expect(getSaveFileExt(makePlot('image', false, [ASDF_BAND]), Band.NO_BAND, 'reg')).toBe('reg');
    });

    test('the selected band of a three-color plot decides', () => {
        const plot= makePlot('image', true, [FITS_BAND, ASDF_BAND]);
        expect(getSaveFileExt(plot, Band.RED, 'fits')).toBe('fits');
        expect(getSaveFileExt(plot, Band.GREEN, 'fits')).toBe('asdf');
        expect(getSaveFileExt(plot, 'Green', 'fits')).toBe('asdf'); // the dialog's field value
    });
});
