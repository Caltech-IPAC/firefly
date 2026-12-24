/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

/**
 * A WCS as the TAN-SIP fit sees it, so that the fit doesn't depend on the library that evaluates the WCS.
 */
@FunctionalInterface
interface PixelToSky {
    /**
     * @param x 0-based pixel coordinate: 0 is the centre of the first pixel, as in gwcs
     * @param y 0-based pixel coordinate
     * @return {ra, dec} in degrees; NaN where the WCS gives no position
     */
    double[] toSky(double x, double y);
}
