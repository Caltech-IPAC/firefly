/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.server.util.Logger;
import edu.caltech.ipac.util.AppProperties;
import edu.stsci.gwcs.Wcs;
import edu.stsci.gwcs.asdf.GwcsAsdfSupport;
import edu.stsci.gwcs.frame.CelestialFrame;
import edu.stsci.gwcs.frame.Frame;
import edu.stsci.roman.datamodels.metadata.FitsWcs;
import edu.stsci.roman.datamodels.metadata.FitsWcsProjectionType;
import org.asdfformat.asdf.ndarray.DoubleNdArray;
import org.asdfformat.asdf.node.AsdfNode;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.SortedMap;
import java.util.TreeMap;

/**
 * Makes the FITS WCS of ASDF images from the gwcs paired with them: written directly when the gwcs is a FITS imaging
 * step, otherwise fitted. The fit is for display and reprojection; it is an approximation of the gwcs.
 */
class HeaderWcsFactory {

    private static final float MAX_FORWARD_ERROR = AppProperties.getFloatProperty("visualize.asdf.wcsFit.maxForwardError", 0.01f);
    private static final float MAX_INVERSE_ERROR = AppProperties.getFloatProperty("visualize.asdf.wcsFit.maxInverseError", 0.001f);

    /**
     * ASDF names of the projection parameters, in the order of FITS PV2_1, PV2_2, ... Projections not listed have none.
     * Their defaults are the same in ASDF and FITS.
     */
    private static final Map<FitsWcsProjectionType, List<String>> PROJECTION_PARAMETERS = Map.ofEntries(
            Map.entry(FitsWcsProjectionType.AZP, List.of("mu", "gamma")),
            Map.entry(FitsWcsProjectionType.SZP, List.of("mu", "phi0", "theta0")),
            Map.entry(FitsWcsProjectionType.SIN, List.of("xi", "eta")),
            Map.entry(FitsWcsProjectionType.AIR, List.of("theta_b")),
            Map.entry(FitsWcsProjectionType.CYP, List.of("mu", "lambda")),
            Map.entry(FitsWcsProjectionType.CEA, List.of("lambda")),
            Map.entry(FitsWcsProjectionType.COP, List.of("sigma", "delta")),
            Map.entry(FitsWcsProjectionType.COE, List.of("sigma", "delta")),
            Map.entry(FitsWcsProjectionType.COD, List.of("sigma", "delta")),
            Map.entry(FitsWcsProjectionType.COO, List.of("sigma", "delta")),
            Map.entry(FitsWcsProjectionType.BON, List.of("theta1")),
            Map.entry(FitsWcsProjectionType.HPX, List.of("H", "X")));

    /**
     * @param wcs the FITS WCS, or null
     * @param description how it was made, or why there is none
     */
    record Result(HeaderWcs wcs, String description) {}

    /** An image, its pairing and the FITS WCS made from it; result is null when no gwcs is paired with the image */
    record ImageWcs(AsdfDiscovery.Pairing pairing, Result result) {
        HeaderWcs headerWcs() { return result == null ? null : result.wcs(); }
    }

    /**
     * @param pairings the images of a file
     * @return the FITS WCS of each, in the same order; images that share a gwcs share one fit
     */
    static List<ImageWcs> makeAll(List<AsdfDiscovery.Pairing> pairings) {
        record GwcsAndSize(String wcsPath, long width, long height) {}
        Map<GwcsAndSize, Result> results = new HashMap<>();
        List<ImageWcs> imageWcsList = new ArrayList<>();
        for (AsdfDiscovery.Pairing pairing : pairings) {
            AsdfDiscovery.WcsEntry wcs = pairing.wcs();
            AsdfCommon.AxisInfo axisInfo = pairing.image().axisInfo();
            Result result = wcs == null ? null : results.computeIfAbsent(
                    new GwcsAndSize(wcs.path(), axisInfo.width(), axisInfo.height()),
                    key -> make(wcs, key.width(), key.height()));
            imageWcsList.add(new ImageWcs(pairing, result));
        }
        return imageWcsList;
    }

    static Result make(AsdfDiscovery.WcsEntry wcsEntry, long width, long height) {
        try {
            Wcs gwcs = GwcsAsdfSupport.instance().deserializeWcs(wcsEntry.node());
            checkIcrsImaging(gwcs);
            if (wcsEntry.fitsImagingOnly()) {
                HeaderWcs exact = readFitsImaging(wcsEntry.node());
                return new Result(exact, exact.projectionName() + ", exact");
            }

            HeaderWcs fitted = TanSipFit.fit(gwcs::evaluate, width, height, MAX_FORWARD_ERROR, MAX_INVERSE_ERROR);
            // true for the image's WCS after it is cropped, rotated or reprojected too
            return new Result(fitted.withComments(List.of(
                    "Firefly derived this image's WCS from the gwcs at " + wcsEntry.path(),
                    "It is an approximation. The exact WCS is in the original ASDF file.")), describeFit(fitted));
        } catch (TanSipFit.FitException | RuntimeException e) {
            // gwcs-java throws RuntimeExceptions for transforms and frames it doesn't support. The image is still
            // worth showing without a WCS.
            String reason = e.getMessage() != null ? e.getMessage() : e.toString();
            Logger.getLogger().warn("No FITS WCS for ASDF gwcs " + wcsEntry.path() + ": " + reason);
            return new Result(null, "none: " + reason);
        }
    }

    private static String describeFit(HeaderWcs fitted) {
        HeaderWcs.Sip sip = fitted.sip();
        if (sip == null) return "TAN, fitted";
        return String.format("TAN-SIP, fitted: degree %d (inverse %d), error up to %.1g (inverse %.1g) pixels",
                sip.forwardDegree(), sip.inverseDegree(), fitted.fitErrors().forward(), fitted.fitErrors().inverse());
    }

    private static void checkIcrsImaging(Wcs gwcs) throws TanSipFit.FitException {
        Frame sky = gwcs.getOutputFrame();
        if (gwcs.getForwardTransform().getInputCount() != 2 || !(sky instanceof CelestialFrame celestial)) {
            throw new TanSipFit.FitException("the gwcs doesn't map 2-D pixels to a celestial frame");
        }
        if (!"ICRS".equalsIgnoreCase(celestial.getReferenceFrame())) {
            throw new TanSipFit.FitException("unsupported sky frame " + celestial.getReferenceFrame());
        }
        if (!Arrays.equals(new int[]{0, 1}, celestial.getAxisOrder())) {
            throw new TanSipFit.FitException("the gwcs doesn't give longitude first");
        }
    }

    /**
     * Copy the WCS with its own projection, even one that Firefly's projection code doesn't draw: the header is also
     * for other readers. LONPOLE is left to its FITS default, as fitswcs_imaging has no pole parameter.
     * @param wcsNode a gwcs whose only transform is a fitswcs_imaging step; FitsWcs ignores any other steps
     */
    private static HeaderWcs readFitsImaging(AsdfNode wcsNode) {
        FitsWcs fitsWcs = FitsWcs.fromWcsNode(wcsNode);
        DoubleNdArray crpix = fitsWcs.getCrpix();
        DoubleNdArray pc = fitsWcs.getPc();
        // gwcs crpix is 0-based (gwcs maps pixel crpix exactly to crval); FITS CRPIX is 1-based
        return new HeaderWcs(fitsWcs.getProjection().name(), new double[]{crpix.get(0) + 1, crpix.get(1) + 1},
                toPair(fitsWcs.getCrval()), toPair(fitsWcs.getCdelt()),
                new double[][]{{pc.get(0, 0), pc.get(0, 1)}, {pc.get(1, 0), pc.get(1, 1)}},
                readProjectionParameters(wcsNode, fitsWcs.getProjection()), null, null, List.of());
    }

    /** @return the parameters set in the file, by FITS number: 1 for PV2_1. FitsWcs doesn't give them. */
    private static SortedMap<Integer, Double> readProjectionParameters(AsdfNode wcsNode, FitsWcsProjectionType projection) {
        SortedMap<Integer, Double> parameters = new TreeMap<>();
        List<String> names = PROJECTION_PARAMETERS.getOrDefault(projection, List.of());
        for (AsdfNode step : wcsNode.get("steps")) {
            AsdfNode transform = step.containsKey("transform") ? step.get("transform") : null;
            if (transform == null || transform.isNull()) continue; // the last step has only a frame
            AsdfNode projectionNode = transform.get("projection");
            for (int index = 0; index < names.size(); index++) {
                String name = names.get(index);
                if (projectionNode.containsKey(name)) parameters.put(index + 1, projectionNode.getDouble(name));
            }
        }
        return parameters;
    }

    private static double[] toPair(DoubleNdArray values) {
        return new double[]{values.get(0), values.get(1)};
    }
}
