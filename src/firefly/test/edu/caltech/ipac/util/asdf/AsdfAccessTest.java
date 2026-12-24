/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.core.FileAnalysisReport;
import edu.caltech.ipac.firefly.util.FileLoader;
import edu.caltech.ipac.table.DataGroup;
import edu.caltech.ipac.table.DataType;
import edu.caltech.ipac.visualize.plot.ImageHeader;
import edu.caltech.ipac.visualize.plot.WorldPt;
import edu.caltech.ipac.visualize.plot.plotdata.FitsRead;
import edu.caltech.ipac.visualize.plot.plotdata.FitsReadFactory;
import edu.caltech.ipac.visualize.plot.projection.Projection;
import edu.caltech.ipac.visualize.plot.ProjectionPt;
import nom.tam.fits.BasicHDU;
import nom.tam.fits.Fits;
import nom.tam.fits.Header;
import nom.tam.fits.HeaderCard;
import org.asdfformat.asdf.Asdf;
import org.asdfformat.asdf.AsdfFile;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.IntStream;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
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
    private static final String ROMAN_L2 = "roman_l2_wfi16_cal_zeros.asdf";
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
        assertEquals("TAN, fitted", findDetailsValue(science, "fits wcs"));
    }

    @Test
    public void createFitsFromAsdfFileFitsRomanL2Wcs() throws Exception {
        try (Fits fits = new Fits(createFitsFromAsdfFile(ROMAN_L2))) {
            BasicHDU<?>[] hdus = fits.read();
            Header data = findHeader(hdus, "data");
            assertEquals("RA---TAN-SIP", data.getStringValue("CTYPE1"));
            assertFalse(data.findCard("CRVAL1").isStringValue()); // other readers reject quoted numbers
            assertFalse(data.findCard("A_ORDER").isStringValue());
            // reference values from Python gwcs, at the image corners, centre and one other pixel
            assertWcs(data, 0, 0, 83.822381787387, -5.484854644525);
            assertWcs(data, 4087, 0, 83.714343952891, -5.424596593916);
            assertWcs(data, 0, 4087, 83.885732498186, -5.379119921195);
            assertWcs(data, 4087, 4087, 83.777505680055, -5.318210575437);
            assertWcs(data, 2043.5, 2043.5, 83.800072038169, -5.402041877657);
            assertWcs(data, 1000, 3000, 83.842485859919, -5.392641276637);

            for (String key : List.of("CTYPE1", "CTYPE2", "CRPIX1", "CRVAL1", "CD1_1", "A_ORDER", "A_2_0", "BP_0_2")) {
                assertEquals(key, "fit to gwcs", data.findCard(key).getComment());
            }
            assertEquals("from asdf file", data.findCard("RADESYS").getComment());
            // the largest errors against Python gwcs over all pixels are 4.3e-7 and 3.1e-4
            assertEquals(4.3e-7, data.getDoubleValue("SIPMXERR"), 1e-7);
            assertEquals(3.1e-4, data.getDoubleValue("SIPIVERR"), 1e-5);
            for (String key : List.of("SIPMXERR", "SIPIVERR")) { // 3 significant digits
                String value = data.findCard(key).getValue();
                assertTrue(key + " = " + value, new BigDecimal(value).stripTrailingZeros().precision() <= 3);
            }
            assertEquals(List.of("Firefly derived this image's WCS from the gwcs at roman/meta/wcs",
                    "It is an approximation. The exact WCS is in the original ASDF file."), findComments(data));

            assertEquals(data.getDoubleValue("CRVAL1"), findHeader(hdus, "err").getDoubleValue("CRVAL1"), 0);
            assertFalse(findHeader(hdus, "amp33").containsKey("CTYPE1")); // the gwcs doesn't cover it
        }
    }

    /** s_region is the image footprint written by Roman's pipeline, so it is independent of gwcs-java and the fit */
    @Test
    public void romanL2WcsMatchesPipelineFootprint() throws Exception {
        String footprint;
        try (AsdfFile asdfFile = Asdf.open(testFile(ROMAN_L2).toPath())) {
            footprint = asdfFile.getTree().get("roman").get("meta").get("wcsinfo").getString("s_region");
        }
        String polygonPrefix = "POLYGON ICRS ";
        assertTrue(footprint, footprint.startsWith(polygonPrefix));
        double[] raDecValues = Arrays.stream(footprint.substring(polygonPrefix.length()).trim().split("\\s+"))
                .mapToDouble(Double::parseDouble).toArray();
        assertEquals(8, raDecValues.length);

        try (Fits fits = new Fits(createFitsFromAsdfFile(ROMAN_L2))) {
            Header header = findHeader(fits.read(), "data");
            Projection projection = new ImageHeader(header).createProjection();
            int imageSize = 4088;
            Set<List<Double>> cornersFound = new HashSet<>();
            for (int index = 0; index < raDecValues.length; index += 2) {
                double ra = raDecValues[index];
                double dec = raDecValues[index + 1];
                // The vertices are the outer corners of the corner pixels, -0.5 or 4087.5. Find which one this is.
                ProjectionPt pixel = projection.getImageCoords(ra, dec);
                double cornerX = Math.round(pixel.getX() / imageSize) * imageSize - 0.5;
                double cornerY = Math.round(pixel.getY() / imageSize) * imageSize - 0.5;
                assertWcs(header, cornerX, cornerY, ra, dec);
                cornersFound.add(List.of(cornerX, cornerY));
            }
            assertEquals(Set.of(List.of(-0.5, -0.5), List.of(4087.5, -0.5), List.of(-0.5, 4087.5), List.of(4087.5, 4087.5)),
                    cornersFound);
        }
    }

    @Test
    public void northUpDropsFitErrors() throws Exception {
        try (Fits fits = new Fits(createFitsFromAsdfFile(ROMAN_L2))) {
            BasicHDU<?>[] dataOnly = {fits.getHDU(1)};
            FitsRead data = FitsReadFactory.createFitsReadArray(dataOnly, null, false)[0];
            assertEquals("data", data.getHeader().getStringValue("EXTNAME"));
            assertTrue(data.getHeader().containsKey("SIPMXERR"));

            Header northUp = FitsReadFactory.createFitsReadNorthUp(data).getHeader();
            assertFalse(northUp.containsKey("SIPMXERR"));
            assertFalse(northUp.containsKey("SIPIVERR"));
        }
    }

    @Test
    public void createFitsFromAsdfFileCopiesRomanL3Wcs() throws Exception {
        try (Fits fits = new Fits(createFitsFromAsdfFile(ROMAN_L3))) {
            Header data = findHeader(fits.read(), "data");
            assertEquals("RA---TAN", data.getStringValue("CTYPE1"));
            assertEquals("ICRS", data.getStringValue("RADESYS"));
            assertEquals(-45499.5, data.getDoubleValue("CRPIX1"), 0); // the file's 0-based crpix + 1, so not a fit
            assertEquals(-31099.5, data.getDoubleValue("CRPIX2"), 0);
            assertFalse(data.findCard("CRPIX1").isStringValue());
            assertEquals("from asdf file", data.findCard("CRVAL1").getComment());
            assertFalse(data.containsKey("SIPMXERR")); // copied, so there is no fit to describe
            assertTrue(findComments(data).isEmpty());
            // reference values from Python gwcs
            assertWcs(data, 0, 0, 83.775123371815, -5.411307084437);
            assertWcs(data, 4999, 4999, 83.851717216466, -5.334854035226);
        }
    }

    @Test
    public void createFitsFromAsdfFileFitsGenericWcs() throws Exception {
        try (Fits fits = new Fits(createFitsFromAsdfFile(SAME_SUBTREE))) {
            // the file's gwcs is a TAN projection with its tangent point, (150, 2), at pixel (20, 15)
            assertWcs(findHeader(fits.read(), "science/image"), 20, 15, 150.0, 2.0);
        }
    }

    @Test
    public void fitsImagingStepAloneIsCopied() throws Exception {
        File file = writeFitsImagingFile("gnomonic-1.2.0 {direction: pix2sky}", """
                  - !<tag:stsci.edu:gwcs/step-1.3.0>
                    frame: *detector
                    transform: *fits_imaging
                """);

        assertFitsWcs(file, true, "TAN, exact", 12);
    }

    @Test
    public void fitsImagingKeepsProjectionAndParameters() throws Exception {
        Header slantOrthographic = convertFitsImaging("slant_orthographic-1.2.0 {direction: pix2sky, xi: 0.1, eta: 0.2}");
        assertEquals("RA---SIN", slantOrthographic.getStringValue("CTYPE1"));
        assertEquals("DEC--SIN", slantOrthographic.getStringValue("CTYPE2"));
        assertEquals(0.1, slantOrthographic.getDoubleValue("PV2_1"), 0);
        assertEquals(0.2, slantOrthographic.getDoubleValue("PV2_2"), 0);

        // Firefly doesn't draw this projection, but the header keeps it for other readers
        Header equalArea = convertFitsImaging("zenithal_equal_area-1.2.0 {direction: pix2sky}");
        assertEquals("RA---ZEA", equalArea.getStringValue("CTYPE1"));
        assertEquals(13, equalArea.getDoubleValue("CRPIX1"), 0);
        assertFalse(equalArea.containsKey("PV2_1"));
    }

    @Test
    public void shiftStepBeforeFitsImagingIsIncluded() throws Exception {
        // copying the fitswcs_imaging parameters would silently drop the shift
        File file = writeFitsImagingFile("gnomonic-1.2.0 {direction: pix2sky}", """
                  - !<tag:stsci.edu:gwcs/step-1.3.0>
                    frame: *detector
                    transform: *shift_x_by_10
                  - !<tag:stsci.edu:gwcs/step-1.3.0>
                    frame: *full_image
                    transform: *fits_imaging
                """);

        assertFitsWcs(file, false, "TAN, fitted", 2);
    }

    @Test
    public void shiftComposedWithFitsImagingIsIncluded() throws Exception {
        File file = writeFitsImagingFile("gnomonic-1.2.0 {direction: pix2sky}", """
                  - !<tag:stsci.edu:gwcs/step-1.3.0>
                    frame: *detector
                    transform: !transform/compose-1.2.0
                      forward: [*shift_x_by_10, *fits_imaging]
                """);

        assertFitsWcs(file, false, "TAN, fitted", 2);
    }

    @Test
    public void unsupportedTransformLeavesImageWithoutWcs() throws Exception {
        // same length, so the binary blocks keep their offsets
        String content = Files.readString(testFile(SAME_SUBTREE).toPath(), StandardCharsets.ISO_8859_1)
                .replace("transform/gnomonic-", "transform/gnomonix-");
        File file = new File(tempFolder.getRoot(), "unsupported.asdf");
        Files.writeString(file.toPath(), content, StandardCharsets.ISO_8859_1);

        FileAnalysisReport report = AsdfAccess.analyze(file, FileAnalysisReport.ReportType.Details);

        String description = findDetailsValue(report.getParts().get(1), "fits wcs");
        assertTrue(description, description.startsWith("none: ") && description.contains("gnomonix"));
        try (Fits fits = new Fits(AsdfAccess.createFitsFromAsdfFile(file))) {
            assertFalse(findHeader(fits.read(), "science/image").containsKey("CTYPE1"));
        }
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

    @Test
    public void readYamlGivesRomanCalibratedImageTree() throws Exception {
        assertYamlIsFileTextBeforeBlocks(ROMAN_L2, "roman: !<asdf://stsci.edu/datamodels/roman/tags/wfi_image-");
    }

    @Test
    public void readYamlGivesRomanMosaicTree() throws Exception {
        assertYamlIsFileTextBeforeBlocks(ROMAN_L3, "roman: !<asdf://stsci.edu/datamodels/roman/tags/wfi_mosaic-");
    }

    @Test
    public void readYamlGivesWholeFileWithoutBlocks() throws Exception {
        AsdfAccess.AsdfYaml yaml = AsdfAccess.readYaml(testFile(ROMAN_WCS_ONLY), 1_000_000);

        assertFalse(yaml.truncated());
        assertEquals(Files.readString(testFile(ROMAN_WCS_ONLY).toPath()), yaml.text());
    }

    @Test
    public void readYamlStopsAtEndMarkerLine() throws Exception {
        File file = writeFile("#ASDF 1.0.0\n--- \nnote: wait... \u00b5m\n...\r\npadding");

        assertEquals("#ASDF 1.0.0\n--- \nnote: wait... \u00b5m\n...\r\n", AsdfAccess.readYaml(file, 1000).text());
    }

    @Test
    public void readYamlCutsLongTreeAtLineStart() throws Exception {
        File file = writeFile("#ASDF 1.0.0\nfirst: 1\nsecond: 2\n...\n");

        AsdfAccess.AsdfYaml yaml = AsdfAccess.readYaml(file, 25);

        assertTrue(yaml.truncated());
        assertEquals("#ASDF 1.0.0\nfirst: 1\n", yaml.text());
    }

    @Test
    public void readYamlIsNotTruncatedAtExactLimit() throws Exception {
        String text = "#ASDF 1.0.0\nfirst: 1\n...\n";

        AsdfAccess.AsdfYaml yaml = AsdfAccess.readYaml(writeFile(text + "binary data"), text.length());

        assertFalse(yaml.truncated());
        assertEquals(text, yaml.text());
    }

    @Test
    public void readYamlRejectsOtherFiles() throws Exception {
        File file = writeFile("SIMPLE  =                    T\n");

        assertThrows(IOException.class, () -> AsdfAccess.readYaml(file, 1000));
    }

    private static void assertYamlIsFileTextBeforeBlocks(String fileName, String expectedLineStart) throws Exception {
        AsdfAccess.AsdfYaml yaml = AsdfAccess.readYaml(testFile(fileName), 1_000_000);

        assertFalse(yaml.truncated());
        assertTrue(yaml.text().startsWith("#ASDF 1.0.0\n"));
        assertTrue(yaml.text().contains("\n" + expectedLineStart));
        assertTrue(yaml.text().endsWith("\n...\n"));
        byte[] yamlBytes = yaml.text().getBytes(StandardCharsets.UTF_8);
        byte[] fileBytes = Files.readAllBytes(testFile(fileName).toPath());
        assertArrayEquals(Arrays.copyOf(fileBytes, yamlBytes.length), yamlBytes);
        assertEquals((byte) 0xd3, fileBytes[yamlBytes.length]); // the first binary block starts right after
    }

    private File writeFile(String text) throws IOException {
        return Files.writeString(tempFolder.newFile().toPath(), text).toFile();
    }

    private static FileAnalysisReport analyze(String fileName) throws Exception {
        return AsdfAccess.analyze(testFile(fileName), FileAnalysisReport.ReportType.Details);
    }

    private File createFitsFromAsdfFile(String fileName) throws Exception {
        File copy = new File(tempFolder.getRoot(), fileName);
        Files.copy(testFile(fileName).toPath(), copy.toPath());
        return AsdfAccess.createFitsFromAsdfFile(copy);
    }

    /** @return the FITS header of the image when fitswcs_imaging with this projection is the only transform */
    private Header convertFitsImaging(String projection) throws Exception {
        File file = writeFitsImagingFile(projection, """
                  - !<tag:stsci.edu:gwcs/step-1.3.0>
                    frame: *detector
                    transform: *fits_imaging
                """);
        try (Fits fits = new Fits(AsdfAccess.createFitsFromAsdfFile(file))) {
            return findHeader(fits.read(), "data");
        }
    }

    /**
     * Write an ASDF file with a 4 x 3 image and a gwcs. The steps can use the aliases detector and full_image (frames),
     * shift_x_by_10, and fits_imaging: a fitswcs_imaging with (150, 2) at its 0-based pixel (12, 1).
     * @param projection the fitswcs_imaging projection: its tag after "transform/", and its content
     * @param steps the gwcs steps, in YAML, without the last one: the ICRS frame
     */
    private File writeFitsImagingFile(String projection, String steps) throws IOException {
        return writeFile("""
                #ASDF 1.0.0
                #ASDF_STANDARD 1.5.0
                %YAML 1.1
                %TAG ! tag:stsci.edu:asdf/
                --- !core/asdf-1.1.0
                definitions:
                  - &detector !<tag:stsci.edu:gwcs/frame2d-1.2.0>
                    name: detector
                    axes_names: [x, y]
                    axes_order: [0, 1]
                    axis_physical_types: ['custom:x', 'custom:y']
                    unit: [!unit/unit-1.0.0 pixel, !unit/unit-1.0.0 pixel]
                  - &full_image !<tag:stsci.edu:gwcs/frame2d-1.2.0>
                    name: full_image
                    axes_names: [x, y]
                    axes_order: [0, 1]
                    axis_physical_types: ['custom:x', 'custom:y']
                    unit: [!unit/unit-1.0.0 pixel, !unit/unit-1.0.0 pixel]
                  - &shift_x_by_10 !transform/concatenate-1.2.0
                    forward:
                    - !transform/shift-1.2.0 {offset: 10.0}
                    - !transform/shift-1.2.0 {offset: 0.0}
                  - &fits_imaging !<tag:stsci.edu:gwcs/fitswcs_imaging-1.0.0>
                    crpix: !core/ndarray-1.0.0 {data: [12.0, 1.0], datatype: float64, shape: [2]}
                    crval: !core/ndarray-1.0.0 {data: [150.0, 2.0], datatype: float64, shape: [2]}
                    cdelt: !core/ndarray-1.0.0 {data: [-0.0001, 0.0001], datatype: float64, shape: [2]}
                    pc: !core/ndarray-1.0.0 {data: [[1.0, 0.0], [0.0, 1.0]], datatype: float64, shape: [2, 2]}
                    projection: !transform/""" + projection + """

                data: !core/ndarray-1.0.0
                  data: [[1.0, 2.0, 3.0, 4.0], [5.0, 6.0, 7.0, 8.0], [9.0, 10.0, 11.0, 12.0]]
                  datatype: float64
                  shape: [3, 4]
                wcs: !<tag:stsci.edu:gwcs/wcs-1.4.0>
                  name: test
                  steps:
                """ + steps + """
                  - !<tag:stsci.edu:gwcs/step-1.3.0>
                    frame: !<tag:stsci.edu:gwcs/celestial_frame-1.2.0>
                      name: icrs
                      axes_names: [lon, lat]
                      axes_order: [0, 1]
                      axis_physical_types: [pos.eq.ra, pos.eq.dec]
                      reference_frame: !<tag:astropy.org:astropy/coordinates/frames/icrs-1.1.0>
                        frame_attributes: {}
                      unit: [!unit/unit-1.0.0 deg, !unit/unit-1.0.0 deg]
                    transform: null
                ...
                """);
    }

    /**
     * Check how a writeFitsImagingFile file is reported, and which pixel of its FITS header is at (150, 2).
     * @param x 0-based x of that pixel; y is 1
     */
    private static void assertFitsWcs(File file, boolean fitsImagingOnly, String fitsWcs, double x) throws Exception {
        FileAnalysisReport report = AsdfAccess.analyze(file, FileAnalysisReport.ReportType.Details);
        assertNull(report.getMessage(), report.getMessage());
        // pc, defined outside the gwcs, is listed as an image too
        FileAnalysisReport.Part image = report.getParts().stream()
                .filter(part -> part.getDesc().equals("data (4 x 3)")).findFirst().orElseThrow();
        assertEquals(fitsImagingOnly, "FITS imaging (exact FITS WCS)".equals(findDetailsValue(image, "wcs type")));
        assertEquals(fitsWcs, findDetailsValue(image, "fits wcs"));
        try (Fits fits = new Fits(AsdfAccess.createFitsFromAsdfFile(file))) {
            assertWcs(findHeader(fits.read(), "data"), x, 1, 150.0, 2.0);
        }
    }

    private static List<String> findComments(Header header) {
        return Arrays.stream(header.findCards("COMMENT")).map(HeaderCard::getComment).toList();
    }

    private static Header findHeader(BasicHDU<?>[] hdus, String extName) {
        return Arrays.stream(hdus).map(BasicHDU::getHeader)
                .filter(header -> extName.equals(header.getStringValue("EXTNAME"))).findFirst().orElseThrow();
    }

    /**
     * Check a header's WCS both ways, with the projection that server-side reprojection uses.
     * @param x 0-based pixel, as in gwcs
     */
    private static void assertWcs(Header header, double x, double y, double ra, double dec) throws Exception {
        Projection projection = new ImageHeader(header).createProjection();
        WorldPt sky = projection.getWorldCoords(x, y);
        assertEquals(ra, sky.getLon(), 1e-9); // 1e-9 degrees is about 3e-5 of a Roman pixel
        assertEquals(dec, sky.getLat(), 1e-9);
        ProjectionPt pixel = projection.getImageCoords(ra, dec);
        assertEquals(x, pixel.getX(), 0.001);
        assertEquals(y, pixel.getY(), 0.001);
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
