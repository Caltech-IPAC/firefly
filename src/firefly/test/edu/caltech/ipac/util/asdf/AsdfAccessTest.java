/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.core.FileAnalysisReport;
import edu.caltech.ipac.firefly.util.FileLoader;
import edu.caltech.ipac.table.DataGroup;
import edu.caltech.ipac.table.DataType;
import nom.tam.fits.BasicHDU;
import nom.tam.fits.Fits;
import nom.tam.fits.Header;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.stream.IntStream;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/**
 * File analysis and FITS conversion of ASDF files, through the model ModelFactory picks.
 * <p>
 * Test files are in firefly_test_data/edu/caltech/ipac/util/asdf; see {@link AsdfDiscoveryTest} for how the Roman and
 * generic ones were made. g2dp_2d_spectra_str_keys.asdf is hand-written: the G2DP 2-D spectra layout with one source,
 * keyed by a string id, and two 3 x 2 cutouts. g2dp_2d_spectra_int_keys.asdf and g2dp_1d_spectra_int_keys.asdf are hand-written
 * with sources keyed by integer id. g2dp_locationtable_tag_only.asdf is hand-written: the G2DP
 * location table's pydantic tag over one small array.
 */
public class AsdfAccessTest extends ConfigTest {

    private static final String ROMAN_L3 = "roman_l3_coadd_zeros.asdf";
    private static final String ROMAN_WCS_ONLY = "roman_l2_wfi16_wcs.asdf";
    private static final String SAME_SUBTREE = "generic_same_subtree.asdf";
    private static final String G2DP_2D_SPECTRA_STR_KEYS = "g2dp_2d_spectra_str_keys.asdf";
    private static final String G2DP_LOCATION_TABLE = "g2dp_locationtable_tag_only.asdf";
    private static final String G2DP_2D_SPECTRA_INT_KEYS = "g2dp_2d_spectra_int_keys.asdf";
    private static final String G2DP_1D_SPECTRA_INT_KEYS = "g2dp_1d_spectra_int_keys.asdf";

    // createFitsFromAsdfFile writes the FITS file next to its input, so convert a copy
    @Rule
    public TemporaryFolder tempFolder = new TemporaryFolder();

    @Test
    public void analyzeReportsUnmodelledPydanticTag() throws Exception {
        // its arrays are not images, so it must not fall back to the generic model
        FileAnalysisReport report = analyze(G2DP_LOCATION_TABLE);

        assertNull(report.getParts());
        assertEquals("ASDF model asdf://asdf-pydantic/examples/tags/g2dp-locationtable-1.0.0 is not yet supported",
                report.getMessage());
    }

    @Test
    public void analyzeNamesG2dpCutoutsBySource() throws Exception {
        FileAnalysisReport report = analyze(G2DP_2D_SPECTRA_STR_KEYS);

        assertEquals(List.of("402849/spectrum (2 x 3)", "402849/variance (2 x 3)"),
                report.getParts().stream().map(FileAnalysisReport.Part::getDesc).toList());
        FileAnalysisReport.Part spectrum = report.getParts().get(0);
        assertEquals("402849", findDetailsValue(spectrum, "f::OBJECT"));
        assertEquals("10.292518850190305", findDetailsValue(spectrum, "f::RA_OBJ"));
        assertEquals("-0.27216955563068784", findDetailsValue(spectrum, "f::DEC_OBJ"));
        assertEquals("DN/s", findDetailsValue(spectrum, "f::BUNIT"));
        FileAnalysisReport.Part variance = report.getParts().get(1);
        assertEquals("402849", findDetailsValue(variance, "f::OBJECT"));
        assertNull(findDetailsValue(variance, "f::BUNIT"));
    }

    @Test
    public void analyzeListsGenericImages() throws Exception {
        FileAnalysisReport report = analyze(SAME_SUBTREE);

        assertEquals(List.of("preview/thumbnail (10 x 10)", "science/image (40 x 30)"),
                report.getParts().stream().map(FileAnalysisReport.Part::getDesc).toList());
    }

    @Test
    public void analyzeShowsWcsPairingInDetails() throws Exception {
        FileAnalysisReport report = analyze(SAME_SUBTREE);

        FileAnalysisReport.Part thumbnail = report.getParts().get(0);
        assertEquals("none: WCS science/meta/wcs covers 40 x 30 pixels, image is 10 x 10",
                findDetailsValue(thumbnail, "wcs"));
        assertNull(findDetailsValue(thumbnail, "wcs type"));
        FileAnalysisReport.Part science = report.getParts().get(1);
        assertEquals("science/meta/wcs (WCS in the same subtree)", findDetailsValue(science, "wcs"));
        // the 13 distinct tags in the WCS's YAML, less the gwcs wcs tag itself
        assertEquals("general gwcs (12 tag types)", findDetailsValue(science, "wcs type"));
    }

    @Test
    public void analyzeExplainsWcsOnlyFile() throws Exception {
        FileAnalysisReport report = analyze(ROMAN_WCS_ONLY);

        assertNull(report.getParts());
        assertEquals("No images or tables found in this ASDF file; it has only WCS: roman/wcs_l2, roman/wcs_l1",
                report.getMessage());
    }

    @Test
    public void analyzeKeepsRomanImageNames() throws Exception {
        FileAnalysisReport report = analyze(ROMAN_L3);

        List<String> imageDescriptions = report.getParts().stream()
                .filter(part -> part.getType() == FileAnalysisReport.Type.Image)
                .map(FileAnalysisReport.Part::getDesc).toList();
        assertEquals(6, imageDescriptions.size());
        assertTrue(imageDescriptions.contains("data (5000 x 5000)"));
        assertEquals("WFI", findDetailsValue(report.getParts().getFirst(), "f::INSTRUME")); // from meta.instrument.name
    }

    @Test
    public void createFitsFromAsdfFileWritesG2dpCutouts() throws Exception {
        File fitsFile = createFitsFromAsdfFile(G2DP_2D_SPECTRA_STR_KEYS);

        try (Fits fits = new Fits(fitsFile)) {
            BasicHDU<?>[] hdus = fits.read();
            assertEquals(3, hdus.length); // empty primary HDU, then one per cutout in image-list order

            Header spectrum = hdus[1].getHeader();
            assertEquals("402849/spectrum", spectrum.getStringValue("EXTNAME"));
            assertEquals("402849", spectrum.getStringValue("OBJECT"));
            assertEquals("10.292518850190305", spectrum.getStringValue("RA_OBJ"));
            assertEquals("-0.27216955563068784", spectrum.getStringValue("DEC_OBJ"));
            assertEquals("DN/s", spectrum.getStringValue("BUNIT"));
            assertArrayEquals(new double[][]{{1, 2}, {3, 4}, {5, 6}}, (double[][]) hdus[1].getKernel());

            Header variance = hdus[2].getHeader();
            assertEquals("402849/variance", variance.getStringValue("EXTNAME"));
            assertEquals("402849", variance.getStringValue("OBJECT"));
            assertNull(variance.getStringValue("BUNIT"));
        }
    }

    @Test
    public void analyzeNamesG2dpCutoutsByIntegerSourceId() throws Exception {
        FileAnalysisReport report = analyze(G2DP_2D_SPECTRA_INT_KEYS);

        assertEquals(List.of("1598/profile_extraction/profile (2 x 3)", "1598/spectrum (2 x 3)",
                        "1598/spectrum_orig (2 x 3)", "1598/variance (2 x 3)", "1598/wavelength (2 x 3)"),
                report.getParts().stream().map(FileAnalysisReport.Part::getDesc).toList());
        FileAnalysisReport.Part profile = report.getParts().get(0);
        assertEquals("1598", findDetailsValue(profile, "f::OBJECT"));
        assertNull(findDetailsValue(profile, "f::BUNIT"));
        FileAnalysisReport.Part spectrum = report.getParts().get(1);
        assertEquals("269.834729316", findDetailsValue(spectrum, "f::RA_OBJ"));
        assertEquals("66.041318447", findDetailsValue(spectrum, "f::DEC_OBJ"));
        assertEquals("W m**(-2) nm**(-1)", findDetailsValue(spectrum, "f::BUNIT"));
        assertEquals("WFI", findDetailsValue(spectrum, "f::INSTRUME")); // meta.instrument is a string here
        assertEquals("W m**(-2) nm**(-1)", findDetailsValue(report.getParts().get(2), "f::BUNIT"));
        assertNull(findDetailsValue(report.getParts().get(3), "f::BUNIT"));
        assertEquals("nm", findDetailsValue(report.getParts().get(4), "f::BUNIT"));
    }

    @Test
    public void createFitsFromAsdfFileWritesG2dpCutoutsWithIntegerSourceId() throws Exception {
        File fitsFile = createFitsFromAsdfFile(G2DP_2D_SPECTRA_INT_KEYS);

        try (Fits fits = new Fits(fitsFile)) {
            BasicHDU<?>[] hdus = fits.read();
            assertEquals(6, hdus.length); // empty primary HDU, then one per cutout in image-list order
            assertEquals("1598/profile_extraction/profile", hdus[1].getHeader().getStringValue("EXTNAME"));
            Header spectrum = hdus[2].getHeader();
            assertEquals("1598/spectrum", spectrum.getStringValue("EXTNAME"));
            assertEquals("1598", spectrum.getStringValue("OBJECT"));
            assertEquals("WFI", spectrum.getStringValue("INSTRUME"));
            assertEquals("from asdf file", spectrum.findCard("INSTRUME").getComment()); // shared cards, any model
            assertEquals("from asdf file unit_flux", spectrum.findCard("BUNIT").getComment()); // model's own comment
            assertArrayEquals(new double[][]{{1, 2}, {3, 4}, {5, 6}}, (double[][]) hdus[2].getKernel());
            assertEquals("1598/wavelength", hdus[5].getHeader().getStringValue("EXTNAME"));
            assertEquals("nm", hdus[5].getHeader().getStringValue("BUNIT"));
        }
    }

    @Test
    public void analyzeListsG2dp1dTableByIntegerSourceId() throws Exception {
        FileAnalysisReport report = analyze(G2DP_1D_SPECTRA_INT_KEYS);

        // only the 1-D arrays are columns; scalars and meta_spectrum are left out
        assertEquals(List.of("1599 (3 cols x 3 rows)"),
                report.getParts().stream().map(FileAnalysisReport.Part::getDesc).toList());
        // details list the columns, name first, like other table analyzers: the client reads column 0 as names
        DataGroup details = report.getParts().getFirst().getDetails();
        assertEquals("name", details.getDataDefinitions()[0].getKeyName());
        assertEquals(List.of("flux", "flux_error", "wl"),
                IntStream.range(0, details.size()).mapToObj(row -> details.getData("name", row)).toList());
    }

    @Test
    public void convertAsdfTableToDataGroupReadsG2dp1dTableByIntegerSourceId() throws Exception {
        DataGroup table = AsdfAccess.convertAsdfTableToDataGroup(testFile(G2DP_1D_SPECTRA_INT_KEYS), null, 0);

        assertEquals("1599", table.getTitle());
        assertEquals(List.of("flux", "flux_error", "wl"),
                Arrays.stream(table.getDataDefinitions()).map(DataType::getKeyName).toList());
        assertEquals(3, table.size());
        assertEquals(2.0, table.getData("flux", 1));
        assertEquals(0.3, table.getData("flux_error", 2));
        assertEquals(800.0, table.getData("wl", 0));
    }

    private static FileAnalysisReport analyze(String fileName) throws Exception {
        return AsdfAccess.analyze(testFile(fileName), FileAnalysisReport.ReportType.Details);
    }

    private File createFitsFromAsdfFile(String fileName) throws Exception {
        File copy = new File(tempFolder.getRoot(), fileName);
        Files.copy(testFile(fileName).toPath(), copy.toPath());
        return AsdfAccess.createFitsFromAsdfFile(copy);
    }

    private static String findDetailsValue(FileAnalysisReport.Part part, String key) {
        var details = part.getDetails();
        for (int row = 0; row < details.size(); row++) {
            if (key.equals(details.getData("key", row))) return String.valueOf(details.getData("value", row));
        }
        return null;
    }

    private static File testFile(String fileName) {
        // resolveFile returns null only if it fails to build the path
        return Objects.requireNonNull(FileLoader.resolveFile(AsdfAccessTest.class, fileName));
    }
}
