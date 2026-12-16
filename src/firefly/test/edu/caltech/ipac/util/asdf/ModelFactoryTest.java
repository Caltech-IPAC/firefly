/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.util.FileLoader;
import org.asdfformat.asdf.Asdf;
import org.asdfformat.asdf.AsdfFile;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.nio.file.Files;
import java.util.List;
import java.util.Objects;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

/**
 * Choosing the model that reads an ASDF file: the top-level node with a recognized tag, and the model for that tag.
 * <p>
 * Test files are in firefly_test_data/edu/caltech/ipac/util/asdf; see {@link AsdfDiscoveryTest} for how they were made.
 * The trees with other top-level keys are written here, as small ASDF files with inline arrays.
 */
public class ModelFactoryTest extends ConfigTest {

    private static final String ROMAN_L2 = "roman_l2_wfi16_cal_zeros.asdf";
    private static final String SAME_SUBTREE = "generic_same_subtree.asdf"; // no tagged top-level node
    private static final String ASDF_HEADER = """
            #ASDF 1.0.0
            #ASDF_STANDARD 1.5.0
            %YAML 1.1
            %TAG ! tag:stsci.edu:asdf/
            --- !core/asdf-1.1.0
            """;

    @Rule
    public TemporaryFolder tempFolder = new TemporaryFolder();

    @Test
    public void getFallsBackToGenericModel() throws Exception {
        // also checks a file without a "roman" key: asdf-java's get() throws for a missing key
        assertTrue(get(SAME_SUBTREE) instanceof GenericAsdfModel);
        assertTrue(get(ROMAN_L2) instanceof RomanPipelineModel);
    }

    @Test
    public void getForMainNode() {
        assertTrue(ModelFactory.getForMainNode(new ModelFactory.MainNode("roman",
                "asdf://stsci.edu/datamodels/roman/tags/wfi_image-2.2.0")) instanceof RomanPipelineModel);
        assertTrue(ModelFactory.getForMainNode(new ModelFactory.MainNode("roman",
                "asdf://asdf-pydantic/examples/tags/g2dp-1d-spectra-1.0.0")) instanceof G2dp1dSpectraModel);
        assertTrue(ModelFactory.getForMainNode(new ModelFactory.MainNode("roman",
                "asdf://asdf-pydantic/examples/tags/g2dp-combined-1d-spectra-1.0.0")) instanceof G2dp1dSpectraModel);
        assertTrue(ModelFactory.getForMainNode(new ModelFactory.MainNode("roman",
                "asdf://asdf-pydantic/examples/tags/g2dp-2d-spectra-2.1.0")) instanceof G2dp2dSpectraModel);
        assertTrue(ModelFactory.getForMainNode(null) instanceof GenericAsdfModel);
        // a look-alike tag in a recognized family is not read by the model it resembles
        assertThrows(ModelFactory.UnsupportedModelException.class,
                () -> ModelFactory.getForMainNode(new ModelFactory.MainNode("roman",
                        "asdf://asdf-pydantic/examples/tags/g2dp-1d-spectra_v2-1.0.0")));
    }

    @Test
    public void findMainNodeInRomanAndGenericFiles() throws Exception {
        ModelFactory.MainNode romanMain = findMainNode(testFile(ROMAN_L2));
        assertEquals("roman", romanMain.key());
        assertEquals("asdf://stsci.edu/datamodels/roman/tags/wfi_image-2.2.0", romanMain.tag());

        assertNull(findMainNode(testFile(SAME_SUBTREE)));
    }

    @Test
    public void findMainNodeUnderOtherKey() throws Exception {
        File file = writeAsdf("spectra_under_other_key.asdf", ASDF_HEADER + """
                notes: {kind: untagged}
                spectra: !<asdf://asdf-pydantic/examples/tags/g2dp-2d-spectra-1.0.0>
                  data:
                    1598:
                      spectrum: !core/ndarray-1.0.0
                        data: [[1.0, 2.0], [3.0, 4.0], [5.0, 6.0]]
                        datatype: float64
                        shape: [3, 2]
                  meta: {unit_flux: DN/s}
                ...
                """);

        assertEquals(new ModelFactory.MainNode("spectra", "asdf://asdf-pydantic/examples/tags/g2dp-2d-spectra-1.0.0"),
                findMainNode(file));
        // the model reads from the key it was given
        try (AsdfFile asdfFile = Asdf.open(file.toPath())) {
            DataAccessModel model = ModelFactory.get(asdfFile);
            AsdfCommon.AsdfFileInfo info = model.getAsdfFileInfo(asdfFile);
            assertEquals("spectra", info.mainTreeNode());
            assertEquals(List.of("1598/spectrum"), info.imageNameList());
        }
    }

    @Test
    public void findMainNodePrefersModelOrderThenKey() throws Exception {
        // 1-D spectra come before 2-D spectra in MODELS; of the two 1-D nodes, the smaller key wins
        File file = writeAsdf("several_tagged_nodes.asdf", ASDF_HEADER + """
                beta: !<asdf://asdf-pydantic/examples/tags/g2dp-2d-spectra-1.0.0> {data: {}}
                zeta: !<asdf://asdf-pydantic/examples/tags/g2dp-1d-spectra-1.0.0> {data: {}}
                gamma: !<asdf://asdf-pydantic/examples/tags/g2dp-1d-spectra-1.0.0> {data: {}}
                ...
                """);

        assertEquals("gamma", findMainNode(file).key());
    }

    private static ModelFactory.MainNode findMainNode(File file) throws Exception {
        try (AsdfFile asdfFile = Asdf.open(file.toPath())) {
            return ModelFactory.findMainNode(asdfFile.getTree());
        }
    }

    private File writeAsdf(String fileName, String content) throws Exception {
        File file = new File(tempFolder.getRoot(), fileName);
        Files.writeString(file.toPath(), content);
        return file;
    }

    private static File testFile(String fileName) {
        // resolveFile returns null only if it fails to build the path
        return Objects.requireNonNull(FileLoader.resolveFile(ModelFactoryTest.class, fileName));
    }

    private static DataAccessModel get(String fileName) throws Exception {
        try (AsdfFile asdfFile = Asdf.open(testFile(fileName).toPath())) {
            return ModelFactory.get(asdfFile);
        }
    }
}
