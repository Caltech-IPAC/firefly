/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.util.FileLoader;
import edu.caltech.ipac.table.DataGroup;
import org.asdfformat.asdf.Asdf;
import org.asdfformat.asdf.AsdfFile;
import org.junit.Test;

import java.io.File;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/**
 * Units of Roman images, which the files store without units, from the Roman data handbook.
 * <p>
 * Test files are in firefly_test_data/edu/caltech/ipac/util/asdf; its README.md describes each one.
 */
public class RomanPipelineModelTest extends ConfigTest {

    private static final String ROMAN_L2 = "roman_l2_wfi16_cal_zeros.asdf";
    private static final String ROMAN_L3 = "roman_l3_coadd_zeros.asdf";

    @Test
    public void tagFamily() {
        assertEquals("wfi_image", RomanPipelineModel.tagFamily("asdf://stsci.edu/datamodels/roman/tags/wfi_image-2.2.0"));
        assertEquals("wfi_mosaic", RomanPipelineModel.tagFamily("asdf://stsci.edu/datamodels/roman/tags/wfi_mosaic-2.0.0"));
        assertNull(RomanPipelineModel.tagFamily("tag:stsci.edu:gwcs/wcs-1.4.0"));
        assertNull(RomanPipelineModel.tagFamily(null));
    }

    @Test
    public void unit() {
        // L2: instrument units, although the schema also allows MJy/sr for some arrays
        assertEquals("DN/s", RomanPipelineModel.unit("wfi_image", "data"));
        assertEquals("DN/s", RomanPipelineModel.unit("wfi_image", "dumo"));
        assertEquals("DN**2/s**2", RomanPipelineModel.unit("wfi_image", "var_flat"));
        assertEquals("DN", RomanPipelineModel.unit("wfi_image", "border_ref_pix_top"));
        assertNull(RomanPipelineModel.unit("wfi_image", "dq"));
        assertNull(RomanPipelineModel.unit("wfi_image", "chisq"));
        assertNull(RomanPipelineModel.unit("wfi_image", "var_sky"));
        // L3: surface brightness
        assertEquals("MJy/sr", RomanPipelineModel.unit("wfi_mosaic", "err"));
        assertEquals("MJy**2/sr**2", RomanPipelineModel.unit("wfi_mosaic", "var_sky"));
        assertNull(RomanPipelineModel.unit("wfi_mosaic", "weight"));
        assertNull(RomanPipelineModel.unit("wfi_mosaic", "context"));
        // other products, or no Roman tag
        assertNull(RomanPipelineModel.unit("wfi_wcs", "data"));
        assertNull(RomanPipelineModel.unit(null, "data"));
    }

    @Test
    public void getImageInfoBunitL2() throws Exception {
        Map<String, String> bunits = getImageInfoBunit(ROMAN_L2);
        assertEquals("DN/s", bunits.get("data"));
        assertEquals("DN/s", bunits.get("err"));
        assertEquals("DN/s", bunits.get("dumo"));
        assertEquals("DN**2/s**2", bunits.get("var_poisson"));
        assertTrue(bunits.containsKey("dq"));
        assertNull(bunits.get("dq"));
    }

    @Test
    public void getImageInfoBunitL3() throws Exception {
        Map<String, String> bunits = getImageInfoBunit(ROMAN_L3);
        assertEquals("MJy/sr", bunits.get("data"));
        assertEquals("MJy/sr", bunits.get("err"));
        assertEquals("MJy**2/sr**2", bunits.get("var_poisson"));
        assertEquals("MJy**2/sr**2", bunits.get("var_rnoise"));
        assertTrue(bunits.containsKey("weight"));
        assertNull(bunits.get("weight"));
    }

    /** @return BUNIT by image name, with null for images that have none */
    private static Map<String, String> getImageInfoBunit(String fileName) throws Exception {
        try (AsdfFile asdfFile = Asdf.open(testFile(fileName).toPath())) {
            RomanPipelineModel model = (RomanPipelineModel) ModelFactory.get(asdfFile);
            var info = model.getAsdfFileInfo(asdfFile);
            Map<String, String> bunits = new LinkedHashMap<>();
            for (var details : model.getImageInfo(asdfFile, info)) {
                bunits.put(details.extName(), findValue(details.dg(), "f::BUNIT"));
            }
            assertFalse(fileName + " lists no images", bunits.isEmpty());
            return bunits;
        }
    }

    private static String findValue(DataGroup dg, String key) {
        for (int i = 0; i < dg.size(); i++) {
            if (key.equals(dg.get(i).getDataElement("key"))) return (String) dg.get(i).getDataElement("value");
        }
        return null;
    }

    private static File testFile(String fileName) {
        // resolveFile returns null only if it fails to build the path
        return Objects.requireNonNull(FileLoader.resolveFile(RomanPipelineModelTest.class, fileName));
    }
}
