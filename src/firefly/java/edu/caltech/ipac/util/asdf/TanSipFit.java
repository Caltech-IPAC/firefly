/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.visualize.plot.ImageHeader;
import org.ejml.simple.SimpleMatrix;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Fits a TAN or TAN-SIP FITS WCS to any smooth pixel to sky mapping, by least squares on a grid of pixels.
 * <p>
 * The tangent point is the image centre. Forward and inverse polynomials are fitted separately, each with the lowest
 * degree that meets its limit: Firefly evaluates sky to pixel with AP/BP rather than by iterating, so their error
 * matters as much as A/B's.
 */
class TanSipFit {

    static final int MAX_DEGREE = ImageHeader.MAX_SIP_LENGTH - 1; // the most Firefly reads, on server and client
    private static final int FIT_GRID = 41;
    private static final int CHECK_GRID = 90; // most points fall between those of the fit grid; includes the image edges

    /** No FITS WCS within the limits, or the mapping can't be evaluated over the image. The message says why. */
    static class FitException extends Exception {
        FitException(String message) { super(message); }
    }

    /**
     * Pixels of a grid over the image, as offsets from its centre, and their tangent-plane coordinates in degrees.
     */
    private record Samples(double[] u, double[] v, double[] xi, double[] eta) {}

    /**
     * @param pixelToSky the mapping to fit
     * @param width image width in pixels
     * @param height image height in pixels
     * @param maxForwardError largest pixel to sky error allowed, in pixels
     * @param maxInverseError largest sky to pixel error allowed, in pixels
     * @return a WCS that meets both limits over the whole image; plain TAN if that is enough
     * @throws FitException if there is none
     */
    static HeaderWcs fit(PixelToSky pixelToSky, long width, long height,
                         double maxForwardError, double maxInverseError) throws FitException {
        if (width < 2 || height < 2) throw new FitException("image too small to fit a FITS WCS");
        double[] center = {(width - 1) / 2.0, (height - 1) / 2.0};
        double[] tangentPoint = pixelToSky.toSky(center[0], center[1]);
        double[] crpix = {center[0] + 1, center[1] + 1}; // FITS pixels are 1-based
        Samples fitSamples = sample(pixelToSky, width, height, FIT_GRID, tangentPoint);
        Samples checkSamples = sample(pixelToSky, width, height, CHECK_GRID, tangentPoint);
        double pixelScale = Math.max(center[0], center[1]);

        double forwardError = Double.NaN;
        for (int degree = 1; degree <= MAX_DEGREE; degree++) {
            double[][] xiPolynomial = fitPolynomial(fitSamples.u(), fitSamples.v(), fitSamples.xi(), 1, degree, pixelScale);
            double[][] etaPolynomial = fitPolynomial(fitSamples.u(), fitSamples.v(), fitSamples.eta(), 1, degree, pixelScale);
            double[][] cd = {{xiPolynomial[1][0], xiPolynomial[0][1]}, {etaPolynomial[1][0], etaPolynomial[0][1]}};
            double degreesPerPixel = Math.sqrt(Math.abs(determinant(cd)));
            forwardError = maxDistance(checkSamples.u(), checkSamples.v(), xiPolynomial, etaPolynomial,
                    checkSamples.xi(), checkSamples.eta()) / degreesPerPixel;
            if (!Double.isFinite(forwardError)) throw new FitException("the gwcs is degenerate over the image");
            if (forwardError > maxForwardError) continue;
            if (degree == 1) {
                // plain TAN has no inverse polynomials to improve, so it must meet the inverse limit as it is
                double[][] linear = toLinearPixels(cd, checkSamples);
                double[][] noCorrection = new double[1][1];
                double inverseError = maxDistance(linear[0], linear[1], noCorrection, noCorrection,
                        subtract(checkSamples.u(), linear[0]), subtract(checkSamples.v(), linear[1]));
                if (inverseError > maxInverseError) continue;
                return new HeaderWcs("TAN", crpix, tangentPoint, null, cd, Collections.emptySortedMap(), null,
                        new HeaderWcs.FitErrors(forwardError, inverseError), List.of());
            }

            double[][] a = new double[degree + 1][degree + 1];
            double[][] b = new double[degree + 1][degree + 1];
            for (int p = 0; p <= degree; p++) {
                for (int q = 0; p + q <= degree; q++) {
                    if (p + q < 2) continue; // the linear part is in the CD matrix
                    double[] correction = solve(cd, xiPolynomial[p][q], etaPolynomial[p][q]);
                    a[p][q] = correction[0];
                    b[p][q] = correction[1];
                }
            }
            InverseFit inverse = fitInverse(cd, fitSamples, checkSamples, pixelScale, maxInverseError);
            return new HeaderWcs("TAN", crpix, tangentPoint, null, cd, Collections.emptySortedMap(),
                    new HeaderWcs.Sip(a, b, inverse.ap(), inverse.bp()),
                    new HeaderWcs.FitErrors(forwardError, inverse.error()), List.of());
        }
        throw new FitException(String.format("TAN-SIP differs from the gwcs by up to %.2g pixels", forwardError));
    }

    private record InverseFit(double[][] ap, double[][] bp, double error) {}

    private static InverseFit fitInverse(double[][] cd, Samples fitSamples, Samples checkSamples, double pixelScale,
                                         double maxInverseError) throws FitException {
        double[][] fitLinear = toLinearPixels(cd, fitSamples);
        double[][] checkLinear = toLinearPixels(cd, checkSamples);
        double[] uCorrection = subtract(fitSamples.u(), fitLinear[0]);
        double[] vCorrection = subtract(fitSamples.v(), fitLinear[1]);
        double[] uCheck = subtract(checkSamples.u(), checkLinear[0]);
        double[] vCheck = subtract(checkSamples.v(), checkLinear[1]);

        double inverseError = Double.NaN;
        for (int degree = 2; degree <= MAX_DEGREE; degree++) {
            double[][] ap = fitPolynomial(fitLinear[0], fitLinear[1], uCorrection, 0, degree, pixelScale);
            double[][] bp = fitPolynomial(fitLinear[0], fitLinear[1], vCorrection, 0, degree, pixelScale);
            inverseError = maxDistance(checkLinear[0], checkLinear[1], ap, bp, uCheck, vCheck);
            if (inverseError <= maxInverseError) return new InverseFit(ap, bp, inverseError);
        }
        throw new FitException(String.format("inverse TAN-SIP differs from the gwcs by up to %.2g pixels", inverseError));
    }

    private static Samples sample(PixelToSky pixelToSky, long width, long height, int gridSize,
                                  double[] tangentPoint) throws FitException {
        int count = gridSize * gridSize;
        Samples samples = new Samples(new double[count], new double[count], new double[count], new double[count]);
        for (int index = 0; index < count; index++) {
            double x = (width - 1.0) * (index % gridSize) / (gridSize - 1);
            double y = (height - 1.0) * (index / gridSize) / (gridSize - 1);
            double[] tangentPlane = toTangentPlane(pixelToSky.toSky(x, y), tangentPoint);
            if (tangentPlane == null) {
                throw new FitException(String.format("the gwcs gives no usable position at pixel (%.1f, %.1f)", x, y));
            }
            samples.u()[index] = x - (width - 1) / 2.0;
            samples.v()[index] = y - (height - 1) / 2.0;
            samples.xi()[index] = tangentPlane[0];
            samples.eta()[index] = tangentPlane[1];
        }
        return samples;
    }

    /**
     * Gnomonic projection.
     * @return {xi, eta} in degrees, or null for an invalid position or one 90 degrees or more from the tangent point
     */
    private static double[] toTangentPlane(double[] sky, double[] tangentPoint) {
        double raOffset = Math.toRadians(sky[0] - tangentPoint[0]);
        double dec = Math.toRadians(sky[1]);
        double dec0 = Math.toRadians(tangentPoint[1]);
        double cosDistance = Math.sin(dec0) * Math.sin(dec) + Math.cos(dec0) * Math.cos(dec) * Math.cos(raOffset);
        if (!(cosDistance > 0)) return null; // also true for NaN
        double xi = Math.cos(dec) * Math.sin(raOffset) / cosDistance;
        double eta = (Math.cos(dec0) * Math.sin(dec) - Math.sin(dec0) * Math.cos(dec) * Math.cos(raOffset)) / cosDistance;
        return new double[]{Math.toDegrees(xi), Math.toDegrees(eta)};
    }

    /**
     * Least-squares polynomial in two variables with terms of total degree minDegree to maxDegree.
     * @param scale typical size of u and v; they are divided by it to keep the high powers well conditioned
     * @return coefficients [p][q] of u^p v^q
     */
    private static double[][] fitPolynomial(double[] u, double[] v, double[] values, int minDegree, int maxDegree,
                                            double scale) {
        List<int[]> powers = new ArrayList<>();
        for (int p = 0; p <= maxDegree; p++) {
            for (int q = 0; p + q <= maxDegree; q++) {
                if (p + q >= minDegree) powers.add(new int[]{p, q});
            }
        }
        SimpleMatrix terms = new SimpleMatrix(u.length, powers.size());
        for (int row = 0; row < u.length; row++) {
            for (int column = 0; column < powers.size(); column++) {
                int[] power = powers.get(column);
                terms.set(row, column, Math.pow(u[row] / scale, power[0]) * Math.pow(v[row] / scale, power[1]));
            }
        }
        SimpleMatrix solution = terms.solve(new SimpleMatrix(values)); // a column vector
        double[][] coefficients = new double[maxDegree + 1][maxDegree + 1];
        for (int column = 0; column < powers.size(); column++) {
            int[] power = powers.get(column);
            coefficients[power[0]][power[1]] = solution.get(column) / Math.pow(scale, power[0] + power[1]);
        }
        return coefficients;
    }

    /** @return the largest distance between (first, second) evaluated at (u, v) and the expected values */
    private static double maxDistance(double[] u, double[] v, double[][] first, double[][] second,
                                      double[] firstExpected, double[] secondExpected) {
        double max = 0;
        for (int index = 0; index < u.length; index++) {
            max = Math.max(max, Math.hypot(evaluate(first, u[index], v[index]) - firstExpected[index],
                    evaluate(second, u[index], v[index]) - secondExpected[index]));
        }
        return max;
    }

    private static double evaluate(double[][] coefficients, double u, double v) {
        double sum = 0;
        for (int p = coefficients.length - 1; p >= 0; p--) {
            double inner = 0;
            for (int q = coefficients.length - 1 - p; q >= 0; q--) inner = inner * v + coefficients[p][q];
            sum = sum * u + inner;
        }
        return sum;
    }

    /** @return {u, v} for each sample, from its tangent-plane coordinates and the CD matrix only */
    private static double[][] toLinearPixels(double[][] cd, Samples samples) {
        double[][] pixels = new double[2][samples.u().length];
        for (int index = 0; index < samples.u().length; index++) {
            double[] pixel = solve(cd, samples.xi()[index], samples.eta()[index]);
            pixels[0][index] = pixel[0];
            pixels[1][index] = pixel[1];
        }
        return pixels;
    }

    private static double[] solve(double[][] matrix, double first, double second) {
        double determinant = determinant(matrix);
        return new double[]{(matrix[1][1] * first - matrix[0][1] * second) / determinant,
                (matrix[0][0] * second - matrix[1][0] * first) / determinant};
    }

    private static double determinant(double[][] matrix) {
        return matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0];
    }

    private static double[] subtract(double[] left, double[] right) {
        double[] difference = new double[left.length];
        for (int index = 0; index < left.length; index++) difference[index] = left[index] - right[index];
        return difference;
    }
}
