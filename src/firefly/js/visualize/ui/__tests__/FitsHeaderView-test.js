import PlotState from '../../PlotState.js';
import {getHeaderWording} from '../FitsHeaderView.jsx';

const FITS_BAND= {plotRequestSerialize:'type=FILE', fileType:'FITS'};
const ASDF_BAND= {plotRequestSerialize:'type=FILE', fileType:'ASDF'};

const FITS_WORDING= {title:'FITS Header', tip:'Show FITS header'};
const ASDF_WORDING= {title:'ASDF Metadata', tip:'Show ASDF metadata'};
const MIXED_WORDING= {title:'FITS and ASDF Metadata', tip:'Show FITS and ASDF metadata'};

const wordingFor= (threeColor, bandStateAry) =>
    getHeaderWording({plotState: PlotState.makePlotStateWithJson({threeColor, bandStateAry})});

describe('getHeaderWording', () => {
    test('single band plots', () => {
        expect(wordingFor(false, [FITS_BAND])).toEqual(FITS_WORDING);
        expect(wordingFor(false, [ASDF_BAND])).toEqual(ASDF_WORDING);
    });

    test('three-color plots with one file type', () => {
        expect(wordingFor(true, [FITS_BAND, FITS_BAND, FITS_BAND])).toEqual(FITS_WORDING);
        expect(wordingFor(true, [ASDF_BAND, ASDF_BAND, ASDF_BAND])).toEqual(ASDF_WORDING);
    });

    test('three-color plots mixing file types, in either order', () => {
        expect(wordingFor(true, [FITS_BAND, ASDF_BAND, FITS_BAND])).toEqual(MIXED_WORDING);
        expect(wordingFor(true, [ASDF_BAND, FITS_BAND, FITS_BAND])).toEqual(MIXED_WORDING);
    });

    test('an unused red band is ignored', () => {
        expect(wordingFor(true, [null, ASDF_BAND, ASDF_BAND])).toEqual(ASDF_WORDING);
        expect(wordingFor(true, [null, FITS_BAND, ASDF_BAND])).toEqual(MIXED_WORDING);
    });

    test('no plot', () => {
        expect(getHeaderWording(undefined)).toEqual(FITS_WORDING);
    });
});
