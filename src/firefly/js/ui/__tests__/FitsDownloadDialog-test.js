import PlotState from '../../visualize/PlotState.js';
import {Band} from '../../visualize/Band.js';
import {PlotAttribute} from '../../visualize/PlotAttribute.js';
import {getOriginalPlotState} from '../../visualize/PlotViewUtil.js';
import {getSaveFileExt, getStateToSave} from '../FitsDownloadDialog.jsx';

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

const makeBand= (fileType, workingFitsFileStr, originalFitsFileStr) =>
    ({plotRequestSerialize:'type=FILE', fileType, workingFitsFileStr, originalFitsFileStr});

const makeFilePlot= (threeColor, ops, bandStateAry, attributes) =>
    ({plotType:'image', attributes, plotState: PlotState.makePlotStateWithJson({threeColor, ops, bandStateAry})});

// the attribute is set the same way as in makeCroppedPlot
const cropPlot= (oldPlot, threeColor, bandStateAry) =>
    makeFilePlot(threeColor, ['CROP'], bandStateAry, {[PlotAttribute.PRE_CROP_STATE]: getOriginalPlotState(oldPlot).toJson()});

describe('getStateToSave', () => {
    const asdfPlot= makeFilePlot(false, [], [makeBand('ASDF', 'image---from-asdf.fits', 'image.asdf')]);
    const cropped= cropPlot(asdfPlot, false, [makeBand('FITS', 'crop1.fits')]);

    test('a plot that is not cropped saves its own state, whatever the choice', () => {
        expect(getStateToSave(asdfPlot)).toBe(asdfPlot.plotState);
        expect(getStateToSave(asdfPlot, 'fileTypeCrop')).toBe(asdfPlot.plotState);
    });

    test('a cropped plot saves the state from before the crop or the cropped state', () => {
        expect(getStateToSave(cropped, 'fileTypeOrig').toJson()).toBe(asdfPlot.plotState.toJson());
        expect(getStateToSave(cropped, 'fileTypeCrop')).toBe(cropped.plotState);
        expect(getSaveFileExt(cropped, 'NO_BAND', 'fits', 'fileTypeOrig')).toBe('asdf');
        expect(getSaveFileExt(cropped, 'NO_BAND', 'fits', 'fileTypeCrop')).toBe('fits');
    });

    test('the original is still the first state after a second crop', () => {
        const croppedTwice= cropPlot(cropped, false, [makeBand('FITS', 'crop2.fits')]);
        expect(getStateToSave(croppedTwice, 'fileTypeOrig').toJson()).toBe(asdfPlot.plotState.toJson());
        expect(getStateToSave(croppedTwice, 'fileTypeCrop')).toBe(croppedTwice.plotState);
    });

    test('each band of a three-color plot keeps its own file type', () => {
        const threeColorPlot= makeFilePlot(true, [],
            [makeBand('FITS', 'image.fits'), makeBand('ASDF', 'image---from-asdf.fits', 'image.asdf')]);
        const croppedThreeColor= cropPlot(threeColorPlot, true,
            [makeBand('FITS', 'cropRed.fits'), makeBand('FITS', 'cropGreen.fits')]);
        expect(getSaveFileExt(croppedThreeColor, 'Red', 'fits', 'fileTypeOrig')).toBe('fits');
        expect(getSaveFileExt(croppedThreeColor, 'Green', 'fits', 'fileTypeOrig')).toBe('asdf');
        expect(getSaveFileExt(croppedThreeColor, 'Green', 'fits', 'fileTypeCrop')).toBe('fits');
    });

    test('a state left from an earlier crop is ignored when the plot is not cropped', () => {
        const otherPlot= makeFilePlot(false, [], [makeBand('FITS', 'image.fits')], cropped.attributes);
        expect(getStateToSave(otherPlot)).toBe(otherPlot.plotState);
    });
});
