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

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/**
 * Discovery and pairing of images and gwcs objects in ASDF files.
 * <p>
 * Test files are in firefly_test_data/edu/caltech/ipac/util/asdf; its README.md describes each one. The Roman files are
 * Roman commissioning files from MAST with their image arrays replaced by zeros (make_roman_fixtures.py, which keeps
 * the YAML tree byte for byte); the generic ones are small synthetic files with a gwcs and no "roman" key
 * (make_generic_fixtures.py); asdf_standard_1.6.0_exploded.asdf is reference_files/1.6.0/exploded.asdf from
 * asdf-format/asdf-standard.
 */
public class AsdfDiscoveryTest extends ConfigTest {

    private static final String ROMAN_L2 = "roman_l2_wfi16_cal_zeros.asdf";
    private static final String ROMAN_L3 = "roman_l3_coadd_zeros.asdf";
    private static final String ROMAN_WCS_ONLY = "roman_l2_wfi16_wcs.asdf";  // 54 YAML aliases
    private static final String SAME_SUBTREE = "generic_same_subtree.asdf";
    private static final String SEPARATE_WCS = "generic_separate_wcs.asdf";
    private static final String ROOT_DATA = "generic_root_data.asdf";
    private static final String EXTERNAL_ARRAY = "asdf_standard_1.6.0_exploded.asdf"; // array data in another file

    @Test
    public void romanL2PairsScienceArraysOnly() throws Exception {
        AsdfDiscovery.Result result = discover(ROMAN_L2);

        assertEquals(1, result.wcsList().size());
        AsdfDiscovery.WcsEntry wcs = result.wcsList().getFirst();
        assertEquals("roman/meta/wcs", wcs.path());
        assertArrayEquals(new long[]{4088, 4088}, wcs.pixelSize());
        assertFalse(wcs.fitsImagingOnly());
        assertTrue(wcs.isUsable());
        assertEquals(17, result.images().size());

        List<AsdfDiscovery.Pairing> pairings = result.pair(null);
        assertEquals("roman/meta/wcs", findPairing(pairings, "roman/data").wcs().path());
        assertEquals("WCS in the same subtree", findPairing(pairings, "roman/data").reason());
        AsdfDiscovery.Pairing referencePixels = findPairing(pairings, "roman/amp33");
        assertNull(referencePixels.wcs());
        assertEquals("WCS roman/meta/wcs covers 4088 x 4088 pixels, image is 128 x 4096", referencePixels.reason());
        assertEquals(7, pairings.stream().filter(p -> p.wcs() != null).count());
    }

    @Test
    public void romanL3IsFitsImaging() throws Exception {
        AsdfDiscovery.Result result = discover(ROMAN_L3);

        AsdfDiscovery.WcsEntry wcs = result.wcsList().getFirst();
        assertTrue(wcs.fitsImagingOnly());
        assertArrayEquals(new long[]{5000, 5000}, wcs.pixelSize());
        assertEquals(6, result.images().size());
        assertTrue(result.pair(null).stream().allMatch(p -> wcs == p.wcs()));
    }

    @Test
    public void romanWcsFileOpensDespiteManyAliases() throws Exception {
        AsdfDiscovery.Result result = discover(ROMAN_WCS_ONLY);

        assertEquals(List.of("roman/wcs_l2", "roman/wcs_l1"),
                result.wcsList().stream().map(AsdfDiscovery.WcsEntry::path).toList());
        assertArrayEquals(new long[]{4096, 4096}, result.wcsList().get(1).pixelSize());
        assertTrue(result.images().isEmpty());
    }

    @Test
    public void genericFilePairsBySubtreeAndReportsMismatch() throws Exception {
        List<AsdfDiscovery.Pairing> pairings = discover(SAME_SUBTREE).pair(null);

        assertEquals("science/meta/wcs", findPairing(pairings, "science/image").wcs().path());
        AsdfDiscovery.Pairing thumbnail = findPairing(pairings, "preview/thumbnail");
        assertNull(thumbnail.wcs());
        assertEquals("WCS science/meta/wcs covers 40 x 30 pixels, image is 10 x 10", thumbnail.reason());
    }

    @Test
    public void requestedWcsUsedWhenOtherRulesGiveNone() throws Exception {
        List<AsdfDiscovery.Pairing> pairings = discover(SAME_SUBTREE).pair("science/meta/wcs");

        AsdfDiscovery.Pairing thumbnail = findPairing(pairings, "preview/thumbnail");
        assertEquals("science/meta/wcs", thumbnail.wcs().path());
        assertEquals("requested WCS", thumbnail.reason());
        assertEquals("WCS in the same subtree", findPairing(pairings, "science/image").reason());
    }

    @Test
    public void genericFilePairsOnlyWcsBySize() throws Exception {
        AsdfDiscovery.Result result = discover(SEPARATE_WCS);

        assertEquals(List.of("images/sci"), result.images().stream().map(AsdfDiscovery.ImageEntry::path).toList());
        assertArrayEquals(new long[]{40, 30}, result.wcsList().getFirst().pixelSize()); // from pixel_shape
        AsdfDiscovery.Pairing science = result.pair(null).getFirst();
        assertEquals("calibration/wcs", science.wcs().path());
        assertEquals("only WCS in the file, covers the image size", science.reason());
    }

    @Test
    public void rootDataPairsWithMetaWcsAndSkipsTables() throws Exception {
        AsdfDiscovery.Result result = discover(ROOT_DATA);

        assertEquals(List.of("data"), result.images().stream().map(AsdfDiscovery.ImageEntry::path).toList());
        AsdfDiscovery.Pairing data = result.pair(null).getFirst();
        assertEquals("meta/wcs", data.wcs().path());
        assertEquals("WCS in the same subtree", data.reason());
    }

    @Test
    public void unreadableArrayIsSkipped() throws Exception {
        // asdf-java can't read arrays stored in another file; discovery skips them instead of failing for the whole file
        AsdfDiscovery.Result result = discover(EXTERNAL_ARRAY);

        assertTrue(result.images().isEmpty());
        assertTrue(result.wcsList().isEmpty());
    }

    @Test
    public void ownerPathSkipsMeta() {
        assertEquals("roman", AsdfDiscovery.ownerPath("roman/meta/wcs"));
        assertEquals("roman", AsdfDiscovery.ownerPath("roman/wcs_l2"));
        assertEquals("", AsdfDiscovery.ownerPath("meta/wcs"));
        assertEquals("", AsdfDiscovery.ownerPath("wcs"));
    }

    private static AsdfDiscovery.Result discover(String fileName) throws Exception {
        try (AsdfFile asdfFile = Asdf.open(testFile(fileName).toPath())) {
            return AsdfDiscovery.discover(asdfFile.getTree());
        }
    }

    private static AsdfDiscovery.Pairing findPairing(List<AsdfDiscovery.Pairing> pairings, String imagePath) {
        return pairings.stream().filter(p -> p.image().path().equals(imagePath)).findFirst().orElseThrow();
    }

    private static File testFile(String fileName) {
        // resolveFile returns null only if it fails to build the path
        return Objects.requireNonNull(FileLoader.resolveFile(AsdfDiscoveryTest.class, fileName));
    }
}
