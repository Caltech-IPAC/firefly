import PlotState from '../../visualize/PlotState.js';
import {Band} from '../../visualize/Band.js';
import {PlotAttribute} from '../../visualize/PlotAttribute.js';
import {getOriginalFiles} from '../../visualize/PlotViewUtil.js';
import {getImageFileToSave, getSaveFileExt} from '../FitsDownloadDialog.jsx';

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

const ASDF_FILE= {file:'image.asdf', fileType:'ASDF'};
const FITS_FILE= {file:'image.fits', fileType:'FITS'};

const makeBand= (fileType, workingFitsFileStr, originalFitsFileStr) =>
    ({plotRequestSerialize:'type=FILE', fileType, workingFitsFileStr, originalFitsFileStr});

const makeFilePlot= (threeColor, ops, bandStateAry, attributes) =>
    ({plotType:'image', attributes, plotState: PlotState.makePlotStateWithJson({threeColor, ops, bandStateAry})});

// the attribute is set the same way as in makeCroppedPlot
const cropPlot= (oldPlot, threeColor, bandStateAry) =>
    makeFilePlot(threeColor, ['CROP'], bandStateAry, {[PlotAttribute.PRE_CROP_FILES]: getOriginalFiles(oldPlot)});

describe('getImageFileToSave', () => {
    const asdfPlot= makeFilePlot(false, [], [makeBand('ASDF', 'image---from-asdf.fits', 'image.asdf')]);
    const cropped= cropPlot(asdfPlot, false, [makeBand('FITS', 'crop1.fits')]);

    test('a plot that is not cropped saves the original, whatever the choice', () => {
        expect(getImageFileToSave(asdfPlot, Band.NO_BAND)).toEqual(ASDF_FILE);
        expect(getImageFileToSave(asdfPlot, Band.NO_BAND, 'fileTypeCrop')).toEqual(ASDF_FILE);
        // the original is left out when it is the working file
        const fitsPlot= makeFilePlot(false, [], [makeBand('FITS', 'image.fits')]);
        expect(getImageFileToSave(fitsPlot, Band.NO_BAND)).toEqual(FITS_FILE);
    });

    test('a cropped plot saves the file from before the crop or the cropped file', () => {
        expect(getImageFileToSave(cropped, Band.NO_BAND, 'fileTypeOrig')).toEqual(ASDF_FILE);
        expect(getImageFileToSave(cropped, Band.NO_BAND, 'fileTypeCrop')).toEqual({file:'crop1.fits', fileType:'FITS'});
        expect(getSaveFileExt(cropped, 'NO_BAND', 'fits', 'fileTypeOrig')).toBe('asdf');
        expect(getSaveFileExt(cropped, 'NO_BAND', 'fits', 'fileTypeCrop')).toBe('fits');
    });

    test('the original is still the first file after a second crop', () => {
        const croppedTwice= cropPlot(cropped, false, [makeBand('FITS', 'crop2.fits')]);
        expect(getImageFileToSave(croppedTwice, Band.NO_BAND, 'fileTypeOrig')).toEqual(ASDF_FILE);
        expect(getImageFileToSave(croppedTwice, Band.NO_BAND, 'fileTypeCrop').file).toBe('crop2.fits');
    });

    test('each band of a three-color plot has its own original', () => {
        const threeColorPlot= makeFilePlot(true, [],
            [makeBand('FITS', 'image.fits'), makeBand('ASDF', 'image---from-asdf.fits', 'image.asdf')]);
        const croppedThreeColor= cropPlot(threeColorPlot, true,
            [makeBand('FITS', 'cropRed.fits'), makeBand('FITS', 'cropGreen.fits')]);
        expect(getImageFileToSave(croppedThreeColor, 'Red', 'fileTypeOrig')).toEqual(FITS_FILE);
        expect(getImageFileToSave(croppedThreeColor, 'Green', 'fileTypeOrig')).toEqual(ASDF_FILE);
        expect(getImageFileToSave(croppedThreeColor, 'Green', 'fileTypeCrop').file).toBe('cropGreen.fits');
    });

    test('files left from an earlier crop are ignored when the plot is not cropped', () => {
        const otherPlot= makeFilePlot(false, [], [makeBand('FITS', 'image.fits')], cropped.attributes);
        expect(getImageFileToSave(otherPlot, Band.NO_BAND)).toEqual(FITS_FILE);
    });
});
