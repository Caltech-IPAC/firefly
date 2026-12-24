/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

import org.junit.Test;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

/**
 * The TAN-SIP fit on made-up mappings near the equator, where a 1e-4 degree pixel is close to 1e-4 degrees of RA.
 * {@link AsdfAccessTest} checks it on real gwcs.
 */
public class TanSipFitTest {

    private static final double PIXEL_SCALE = 1e-4; // degrees

    @Test
    public void fitGivesPlainTanWhenThatIsEnough() throws Exception {
        HeaderWcs wcs = TanSipFit.fit((x, y) -> new double[]{10 - x * PIXEL_SCALE, y * PIXEL_SCALE}, 101, 51, 0.01, 0.001);

        assertEquals("TAN", wcs.projectionName());
        assertNull(wcs.sip());
        assertTrue(wcs.fitErrors().forward() <= 0.01);
        assertTrue(wcs.fitErrors().inverse() <= 0.001);
        assertNull(wcs.cdelt());
        assertArrayEquals(new double[]{51, 26}, wcs.crpix(), 0);  // image centre, 1-based
        assertArrayEquals(new double[]{10 - 50 * PIXEL_SCALE, 25 * PIXEL_SCALE}, wcs.crval(), 1e-12);
        assertArrayEquals(new double[]{-PIXEL_SCALE, 0}, wcs.matrix()[0], 1e-10);
        assertArrayEquals(new double[]{0, PIXEL_SCALE}, wcs.matrix()[1], 1e-10);
    }

    @Test
    public void fitRaisesInverseDegreeSeparately() throws Exception {
        HeaderWcs loose = TanSipFit.fit(TanSipFitTest::distorted, 1000, 1000, 0.01, 0.1);
        HeaderWcs tight = TanSipFit.fit(TanSipFitTest::distorted, 1000, 1000, 0.01, 1e-4);

        assertNotNull(loose.sip());
        assertEquals("TAN-SIP", loose.projectionName());
        assertEquals(loose.sip().forwardDegree(), tight.sip().forwardDegree());
        assertTrue(tight.sip().inverseDegree() > loose.sip().inverseDegree());
        assertTrue(tight.fitErrors().forward() <= 0.01);
        assertTrue(tight.fitErrors().inverse() <= 1e-4);
    }

    @Test
    public void fitRejectsPixelWithoutPosition() {
        PixelToSky missingCorner = (x, y) -> x > 98 && y > 98 ? new double[]{Double.NaN, Double.NaN} : distorted(x, y);

        var exception = assertThrows(TanSipFit.FitException.class, () -> TanSipFit.fit(missingCorner, 100, 100, 0.01, 0.001));

        assertTrue(exception.getMessage(), exception.getMessage().startsWith("the gwcs gives no usable position at pixel"));
    }

    @Test
    public void fitRejectsMappingItCannotFollow() {
        PixelToSky jump = (x, y) -> new double[]{10 + (x < 50 ? x : x + 5) * PIXEL_SCALE, y * PIXEL_SCALE};

        var exception = assertThrows(TanSipFit.FitException.class, () -> TanSipFit.fit(jump, 100, 100, 0.01, 0.001));

        assertTrue(exception.getMessage(), exception.getMessage().startsWith("TAN-SIP differs from the gwcs by up to"));
    }

    @Test
    public void fitRejectsConstantMapping() {
        assertThrows(TanSipFit.FitException.class,
                () -> TanSipFit.fit((x, y) -> new double[]{10, 0}, 100, 100, 0.01, 0.001));
    }

    /** Quadratic distortion of up to about 10 pixels over a 1000-pixel image */
    private static double[] distorted(double x, double y) {
        return new double[]{10 + (x + 1e-5 * x * x) * PIXEL_SCALE, (y + 1e-5 * x * y) * PIXEL_SCALE};
    }
}
