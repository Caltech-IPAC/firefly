/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.util.FileLoader;
import org.asdfformat.asdf.Asdf;
import org.asdfformat.asdf.AsdfFile;
import org.junit.Test;

import java.io.File;
import java.util.List;
import java.util.Objects;

import static edu.caltech.ipac.util.asdf.AsdfCommon.AsdfAsFitsHeaderEntry;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

/**
 * The Roman G2DP 2-D spectra model.
 * <p>
 * Test files are in firefly_test_data/edu/caltech/ipac/util/asdf, both hand-written:
 * g2dp_2d_spectra_str_keys.asdf has the 2-D spectra layout with one source, keyed by a string id, and two 3 x 2
 * cutouts, meta with unit_flux;
 * g2dp_2d_spectra_int_keys.asdf has integer source ids and spectrum_orig and wavelength cutouts, meta with unit_flux and unit_wl;
 * g2dp_locationtable_tag_only.asdf is used here only for its meta, which has unit_wl but no unit_flux.
 */
public class G2dp2dSpectraModelTest extends ConfigTest {

    private static final String G2DP_2D_SPECTRA_STR_KEYS = "g2dp_2d_spectra_str_keys.asdf";
    private static final String G2DP_2D_SPECTRA_INT_KEYS = "g2dp_2d_spectra_int_keys.asdf";
    private static final String G2DP_LOCATION_TABLE = "g2dp_locationtable_tag_only.asdf";

    @Test
    public void getUnitHeaders() throws Exception {
        try (AsdfFile asdfFile = open(G2DP_2D_SPECTRA_STR_KEYS)) {
            var metaNode = asdfFile.getTree().get("roman", "meta");

            // flux unit for the cutouts in flux units only
            for (String fluxCutout : List.of("spectrum", "spectrum_decon", "contamination")) {
                List<AsdfAsFitsHeaderEntry> headers = G2dp2dSpectraModel.getUnitHeaders(metaNode, fluxCutout);
                assertEquals(fluxCutout, 1, headers.size());
                assertEquals(fluxCutout, "BUNIT", headers.getFirst().key());
                assertEquals(fluxCutout, "DN/s", headers.getFirst().value());
            }
            assertTrue(G2dp2dSpectraModel.getUnitHeaders(metaNode, "variance").isEmpty());
            assertTrue(G2dp2dSpectraModel.getUnitHeaders(metaNode, "trace").isEmpty());
        }
    }

    @Test
    public void getUnitHeadersOrigAndWavelength() throws Exception {
        try (AsdfFile asdfFile = open(G2DP_2D_SPECTRA_INT_KEYS)) {
            var metaNode = asdfFile.getTree().get("roman", "meta");

            for (String fluxCutout : List.of("spectrum", "spectrum_orig", "contamination")) {
                List<AsdfAsFitsHeaderEntry> headers = G2dp2dSpectraModel.getUnitHeaders(metaNode, fluxCutout);
                assertEquals(fluxCutout, List.of("W m**(-2) nm**(-1)"),
                        headers.stream().map(AsdfAsFitsHeaderEntry::value).toList());
            }
            List<AsdfAsFitsHeaderEntry> wavelengthHeaders = G2dp2dSpectraModel.getUnitHeaders(metaNode, "wavelength");
            assertEquals(1, wavelengthHeaders.size());
            assertEquals("BUNIT", wavelengthHeaders.getFirst().key());
            assertEquals("nm", wavelengthHeaders.getFirst().value());
            // unit_flux squared, which the file doesn't state
            assertTrue(G2dp2dSpectraModel.getUnitHeaders(metaNode, "variance").isEmpty());
            assertTrue(G2dp2dSpectraModel.getUnitHeaders(metaNode, "profile").isEmpty());
        }
    }

    @Test
    public void getUnitHeadersWithoutFluxUnit() throws Exception {
        assertTrue(G2dp2dSpectraModel.getUnitHeaders(null, "spectrum").isEmpty());
        try (AsdfFile asdfFile = open(G2DP_LOCATION_TABLE)) {
            var metaWithoutUnits = asdfFile.getTree().get("roman", "meta");
            assertTrue(G2dp2dSpectraModel.getUnitHeaders(metaWithoutUnits, "spectrum").isEmpty());
        }
    }

    private static AsdfFile open(String fileName) throws Exception {
        return Asdf.open(testFile(fileName).toPath());
    }

    private static File testFile(String fileName) {
        // resolveFile returns null only if it fails to build the path
        return Objects.requireNonNull(FileLoader.resolveFile(G2dp2dSpectraModelTest.class, fileName));
    }
}
