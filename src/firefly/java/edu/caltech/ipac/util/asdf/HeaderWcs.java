/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.util.asdf.AsdfCommon.AsdfAsFitsHeaderEntry;

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.ArrayList;
import java.util.List;
import java.util.SortedMap;

/**
 * The celestial FITS WCS written for an ASDF image. Positions are ICRS.
 * @param projection the FITS projection code, e.g. TAN
 * @param crpix 1-based reference pixel, {x, y}
 * @param crval the reference pixel's {ra, dec} in degrees
 * @param cdelt degrees per pixel, {x, y}, or null when matrix is a CD matrix
 * @param matrix the PC matrix, or the CD matrix when cdelt is null
 * @param projectionParameters the projection's own parameters, by number: 1 for PV2_1; empty for none
 * @param sip distortion, or null for none
 * @param fitErrors how well a fitted WCS matches the gwcs, or null when it was copied
 * @param comments text for COMMENT cards; empty for none
 */
record HeaderWcs(String projection, double[] crpix, double[] crval, double[] cdelt, double[][] matrix,
                 SortedMap<Integer, Double> projectionParameters, Sip sip,
                 FitErrors fitErrors, List<String> comments) {

    /**
     * SIP polynomials: coefficient [p][q] multiplies u^p v^q, where u and v are pixel offsets from CRPIX.
     * @param a forward (pixel to sky) correction to u
     * @param b forward correction to v
     * @param ap inverse (sky to pixel) correction to u
     * @param bp inverse correction to v
     */
    record Sip(double[][] a, double[][] b, double[][] ap, double[][] bp) {
        int forwardDegree() { return a.length - 1; }
        int inverseDegree() { return ap.length - 1; }
    }

    /** The largest errors of a fit, in pixels: forward is pixel to sky, inverse is sky to pixel */
    record FitErrors(double forward, double inverse) {}

    HeaderWcs withComments(List<String> newComments) {
        return new HeaderWcs(projection, crpix, crval, cdelt, matrix, projectionParameters, sip, fitErrors, newComments);
    }

    /** @return the projection as it appears in CTYPE, e.g. TAN or TAN-SIP */
    String projectionName() { return sip == null ? projection : projection + "-SIP"; }

    List<AsdfAsFitsHeaderEntry> toHeaderEntries() {
        List<AsdfAsFitsHeaderEntry> entries = new ArrayList<>();
        String source = fitErrors != null ? "fit to gwcs" : ""; // copied values get the default comment, "from asdf file"
        entries.add(new AsdfAsFitsHeaderEntry("CTYPE1", "RA---" + projectionName(), source));
        entries.add(new AsdfAsFitsHeaderEntry("CTYPE2", "DEC--" + projectionName(), source));
        entries.add(new AsdfAsFitsHeaderEntry("RADESYS", "ICRS", ""));
        if (cdelt != null) addPair(entries, "CDELT", cdelt, source);
        addPair(entries, "CRVAL", crval, source);
        addPair(entries, "CRPIX", crpix, source);
        String matrixKey = cdelt != null ? "PC" : "CD";
        for (int i = 0; i < 2; i++) {
            for (int j = 0; j < 2; j++) {
                entries.add(new AsdfAsFitsHeaderEntry(matrixKey + (i + 1) + "_" + (j + 1), matrix[i][j], source));
            }
        }
        projectionParameters.forEach((number, value) -> entries.add(new AsdfAsFitsHeaderEntry("PV2_" + number, value, source)));
        if (sip != null) {
            addPolynomial(entries, "A", sip.a(), source);
            addPolynomial(entries, "B", sip.b(), source);
            addPolynomial(entries, "AP", sip.ap(), source);
            addPolynomial(entries, "BP", sip.bp(), source);
        }
        if (fitErrors != null) {
            // the keywords Python gwcs writes when it fits a SIP header
            entries.add(new AsdfAsFitsHeaderEntry("SIPMXERR", roundError(fitErrors.forward()), "Max diff from GWCS (equiv pix)"));
            entries.add(new AsdfAsFitsHeaderEntry("SIPIVERR", roundError(fitErrors.inverse()), "Max diff for inverse (pixels)"));
        }
        comments.forEach(comment -> entries.add(new AsdfAsFitsHeaderEntry("COMMENT", comment, "")));
        return entries;
    }

    /** Only the size of an error matters, so keep 3 significant digits. The WCS values themselves are never rounded. */
    private static double roundError(double error) {
        return new BigDecimal(error).round(new MathContext(3)).doubleValue();
    }

    private static void addPair(List<AsdfAsFitsHeaderEntry> entries, String key, double[] pair, String comment) {
        entries.add(new AsdfAsFitsHeaderEntry(key + "1", pair[0], comment));
        entries.add(new AsdfAsFitsHeaderEntry(key + "2", pair[1], comment));
    }

    private static void addPolynomial(List<AsdfAsFitsHeaderEntry> entries, String name, double[][] coefficients,
                                      String comment) {
        int degree = coefficients.length - 1;
        entries.add(new AsdfAsFitsHeaderEntry(name + "_ORDER", degree, comment));
        for (int p = 0; p <= degree; p++) {
            for (int q = 0; p + q <= degree; q++) {
                if (coefficients[p][q] == 0) continue; // a missing coefficient means 0
                entries.add(new AsdfAsFitsHeaderEntry(name + "_" + p + "_" + q, coefficients[p][q], comment));
            }
        }
    }
}
