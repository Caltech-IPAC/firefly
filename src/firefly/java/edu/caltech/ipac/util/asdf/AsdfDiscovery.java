package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.server.util.Logger;
import edu.caltech.ipac.util.asdf.AsdfCommon.AxisInfo;
import org.asdfformat.asdf.node.AsdfNode;
import org.asdfformat.asdf.node.impl.NdArrayAsdfNode;

import java.util.ArrayList;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import static edu.caltech.ipac.util.asdf.AsdfCommon.getAxisInfo;
import static edu.caltech.ipac.util.asdf.AsdfCommon.keyText;

/**
 * Finds images and gwcs objects anywhere in an ASDF tree and pairs them, without relying on a mission's datamodel.
 */
public class AsdfDiscovery {

    static final String GWCS_TAG_PREFIX = "tag:stsci.edu:gwcs/wcs-";
    static final int SUPPORTED_GWCS_MAJOR_VERSION = 1;
    private static final String FITS_IMAGING_TAG_PREFIX = "tag:stsci.edu:gwcs/fitswcs_imaging-";
    // guards against pathological trees; real files are under 20 levels deep
    private static final int MAX_DEPTH = 64;

    public record ImageEntry(String path, NdArrayAsdfNode node, AxisInfo axisInfo) {}

    /**
     * @param path location in the tree, e.g. roman/meta/wcs
     * @param tag the gwcs tag, e.g. tag:stsci.edu:gwcs/wcs-1.4.0
     * @param unsupportedReason why this WCS can't be used, or null
     * @param pixelSize {width, height} covered by the WCS, from pixel_shape or bounding_box, or null if neither is set
     * @param transformTags the tags used in the WCS, without versions, e.g. tag:stsci.edu:asdf/transform/shift
     * @param fitsImagingOnly true when the only transform is a single fitswcs_imaging step, which maps exactly to FITS
     */
    public record WcsEntry(String path, AsdfNode node, String tag, String unsupportedReason, long[] pixelSize,
                           Set<String> transformTags, boolean fitsImagingOnly) {
        public boolean isUsable() { return unsupportedReason == null; }
    }

    /**
     * @param wcs the WCS paired with the image, or null
     * @param reason how the pairing was made, or why the image has no WCS
     */
    public record Pairing(ImageEntry image, WcsEntry wcs, String reason) {}

    public record Result(List<ImageEntry> images, List<WcsEntry> wcsList) {

        /**
         * Pair each image with a WCS: the one in the same subtree, otherwise the only WCS in the file if it covers
         * the image's size, otherwise the one at requestedWcsPath.
         * @param requestedWcsPath tree path of the WCS to use when the other rules give none, or null
         * @return one pairing per image, in image order
         */
        public List<Pairing> pair(String requestedWcsPath) {
            List<WcsEntry> usable = wcsList.stream().filter(WcsEntry::isUsable).toList();
            List<Pairing> pairings = new ArrayList<>();
            for (ImageEntry image : images) pairings.add(pairImage(image, usable, requestedWcsPath));
            return pairings;
        }

        private Pairing pairImage(ImageEntry image, List<WcsEntry> usable, String requestedWcsPath) {
            String imageParent = parentPath(image.path());
            List<WcsEntry> sameSubtree = usable.stream().filter(w -> ownerPath(w.path()).equals(imageParent)).toList();
            // a subtree also holds arrays the WCS doesn't describe (e.g. Roman reference pixels), so check the size too
            if (sameSubtree.size() == 1 && sizeMatchesOrUnknown(sameSubtree.getFirst(), image)) {
                return new Pairing(image, sameSubtree.getFirst(), "WCS in the same subtree");
            }

            if (usable.size() == 1 && sizeMatches(usable.getFirst(), image)) {
                return new Pairing(image, usable.getFirst(), "only WCS in the file, covers the image size");
            }
            if (requestedWcsPath != null) {
                for (WcsEntry wcs : usable) {
                    if (wcs.path().equals(requestedWcsPath)) return new Pairing(image, wcs, "requested WCS");
                }
            }
            return new Pairing(image, null, noWcsReason(image, sameSubtree, usable, requestedWcsPath));
        }

        private String noWcsReason(ImageEntry image, List<WcsEntry> sameSubtree, List<WcsEntry> usable,
                                   String requestedWcsPath) {
            if (wcsList.isEmpty()) return "no WCS in the file";
            if (requestedWcsPath != null) return "requested WCS " + requestedWcsPath + " not found or not usable";
            if (sameSubtree.size() > 1) return "several WCS in the same subtree: " + paths(sameSubtree);
            if (sameSubtree.size() == 1) return sizeMismatch(sameSubtree.getFirst(), image);
            if (usable.isEmpty()) {
                return "WCS not usable: " + String.join("; ",
                        wcsList.stream().map(w -> w.path() + " (" + w.unsupportedReason() + ")").toList());
            }
            if (usable.size() == 1) {
                WcsEntry wcs = usable.getFirst();
                return wcs.pixelSize() == null
                        ? "WCS " + wcs.path() + " is elsewhere in the file and gives no pixel size to check"
                        : sizeMismatch(wcs, image);
            }
            return "several WCS in the file: " + paths(usable);
        }

        private static String sizeMismatch(WcsEntry wcs, ImageEntry image) {
            return String.format("WCS %s covers %d x %d pixels, image is %d x %d", wcs.path(),
                    wcs.pixelSize()[0], wcs.pixelSize()[1], image.axisInfo().width(), image.axisInfo().height());
        }
    }

    /**
     * @param root the ASDF tree
     * @return every 2-D or 3-D array outside gwcs objects and tables, and every gwcs object, in tree order
     */
    public static Result discover(AsdfNode root) {
        List<ImageEntry> images = new ArrayList<>();
        List<WcsEntry> wcsList = new ArrayList<>();
        walk(root, "", 0, identitySet(), images, wcsList);
        return new Result(images, wcsList);
    }

    private static void walk(AsdfNode node, String path, int depth, Set<AsdfNode> visited,
                             List<ImageEntry> images, List<WcsEntry> wcsList) {
        // YAML aliases make nodes shared, so visit each node once
        if (node == null || depth > MAX_DEPTH || !visited.add(node)) return;
        String tag = node.getTag();
        if (tag != null && tag.startsWith(GWCS_TAG_PREFIX)) {
            wcsList.add(makeWcsEntry(path, node, tag));
            return;
        }
        if (isTable(tag)) return;
        if (node.isNdArray()) {
            if (node instanceof NdArrayAsdfNode arrayNode) {
                try {
                    int rank = arrayNode.asNdArray().getShape().getRank();
                    if (rank == 2 || rank == 3) images.add(new ImageEntry(path, arrayNode, getAxisInfo(arrayNode.asNdArray())));
                } catch (RuntimeException e) {
                    // asdf-java can't read some arrays (external files, streamed blocks); skip them, not the whole file
                    Logger.getLogger().warn("ASDF array " + path + " skipped: " + e.getMessage());
                }
            }
        } else if (node.isMapping()) {
            for (AsdfNode key : node) walk(node.get(key), childPath(path, keyText(key)), depth + 1, visited, images, wcsList);
        } else if (node.isSequence()) {
            int index = 0;
            for (AsdfNode item : node) walk(item, childPath(path, String.valueOf(index++)), depth + 1, visited, images, wcsList);
        }
    }

    private static WcsEntry makeWcsEntry(String path, AsdfNode wcsNode, String tag) {
        Set<String> transformTags = new LinkedHashSet<>();
        collectTags(wcsNode, 0, identitySet(), transformTags);
        transformTags.remove(withoutVersion(tag));
        String unsupportedReason = majorVersion(tag) == SUPPORTED_GWCS_MAJOR_VERSION
                ? null : "unsupported gwcs version: " + tag;
        return new WcsEntry(path, wcsNode, tag, unsupportedReason, getPixelSize(wcsNode), transformTags,
                isFitsImagingOnly(wcsNode));
    }

    private static void collectTags(AsdfNode node, int depth, Set<AsdfNode> visited, Set<String> tags) {
        if (node == null || depth > MAX_DEPTH || !visited.add(node)) return;
        String tag = node.getTag();
        if (tag != null && !tag.startsWith("tag:yaml.org,2002:")) tags.add(withoutVersion(tag));
        if (node.isNdArray()) return;
        if (node.isMapping()) {
            for (AsdfNode key : node) collectTags(node.get(key), depth + 1, visited, tags);
        } else if (node.isSequence()) {
            for (AsdfNode item : node) collectTags(item, depth + 1, visited, tags);
        }
    }

    private static boolean isFitsImagingOnly(AsdfNode wcsNode) {
        AsdfNode steps = child(wcsNode, "steps");
        if (steps == null || !steps.isSequence()) return false;
        int transformCount = 0;
        boolean fitsImaging = false;
        for (AsdfNode step : steps) {
            AsdfNode transform = child(step, "transform");
            if (transform == null || transform.isNull()) continue;
            transformCount++;
            String tag = transform.getTag();
            fitsImaging = tag != null && tag.startsWith(FITS_IMAGING_TAG_PREFIX);
        }
        return transformCount == 1 && fitsImaging;
    }

    /**
     * @return {width, height} from pixel_shape, or else from the first step's bounding_box, or null
     */
    static long[] getPixelSize(AsdfNode wcsNode) {
        try {
            AsdfNode pixelShape = child(wcsNode, "pixel_shape"); // gwcs order: x first
            if (pixelShape != null && pixelShape.isSequence() && pixelShape.size() >= 2) {
                return new long[]{pixelShape.get(0).asLong(), pixelShape.get(1).asLong()};
            }
            AsdfNode steps = child(wcsNode, "steps");
            if (steps == null || !steps.isSequence() || steps.size() == 0) return null;
            AsdfNode transform = child(steps.get(0), "transform");
            AsdfNode boundingBox = child(transform, "bounding_box");
            if (boundingBox == null || boundingBox.isNull()) return null;
            List<AsdfNode> intervals = boundingBoxIntervals(boundingBox, transform);
            if (intervals == null || intervals.size() < 2) return null;
            return new long[]{intervalLength(intervals.get(0)), intervalLength(intervals.get(1))};
        } catch (RuntimeException e) {
            return null; // a malformed shape or bounding box only means the size can't be checked
        }
    }

    /**
     * @return the bounding box intervals in input order (x first)
     */
    private static List<AsdfNode> boundingBoxIntervals(AsdfNode boundingBox, AsdfNode transform) {
        if (boundingBox.isSequence()) {
            // the older, untagged form lists intervals in C order: y first
            List<AsdfNode> intervals = new ArrayList<>();
            for (AsdfNode interval : boundingBox) intervals.add(interval);
            Collections.reverse(intervals);
            return intervals;
        }
        AsdfNode namedIntervals = child(boundingBox, "intervals");
        if (namedIntervals == null || !namedIntervals.isMapping()) return null;
        List<AsdfNode> intervals = new ArrayList<>();
        AsdfNode inputs = child(transform, "inputs");
        if (inputs != null && inputs.isSequence()) {
            for (AsdfNode input : inputs) {
                AsdfNode interval = child(namedIntervals, input.asString());
                if (interval != null) intervals.add(interval);
            }
        }
        if (intervals.size() < 2) {
            intervals.clear(); // intervals are written in input order, so use that when inputs aren't named
            for (AsdfNode key : namedIntervals) intervals.add(namedIntervals.get(key));
        }
        return intervals;
    }

    private static long intervalLength(AsdfNode interval) {
        // gwcs bounding boxes run from -0.5 to size - 0.5
        return Math.round(interval.get(1).asDouble() - interval.get(0).asDouble());
    }

    private static boolean sizeMatches(WcsEntry wcs, ImageEntry image) {
        long[] size = wcs.pixelSize();
        return size != null && size[0] == image.axisInfo().width() && size[1] == image.axisInfo().height();
    }

    private static boolean sizeMatchesOrUnknown(WcsEntry wcs, ImageEntry image) {
        return wcs.pixelSize() == null || sizeMatches(wcs, image);
    }

    private static boolean isTable(String tag) {
        return tag != null && (tag.contains("astropy.org:astropy/table/") || tag.startsWith("tag:stsci.edu:asdf/core/table-")
                || tag.startsWith("tag:stsci.edu:asdf/core/column-"));
    }

    /**
     * The subtree a WCS describes: its parent, skipping a "meta" level, e.g. roman/meta/wcs -> roman
     */
    static String ownerPath(String wcsPath) {
        String owner = parentPath(wcsPath);
        if (owner.equals("meta")) return "";
        if (owner.endsWith("/meta")) return owner.substring(0, owner.length() - "/meta".length());
        return owner;
    }

    static String parentPath(String path) {
        int slash = path.lastIndexOf('/');
        return slash < 0 ? "" : path.substring(0, slash);
    }

    private static String childPath(String path, String key) {
        return path.isEmpty() ? key : path + "/" + key;
    }

    private static AsdfNode child(AsdfNode node, String key) {
        return node != null && node.isMapping() && node.containsKey(key) ? node.get(key) : null;
    }

    static String withoutVersion(String tag) {
        int dash = tag.lastIndexOf('-');
        return dash > 0 && dash + 1 < tag.length() && Character.isDigit(tag.charAt(dash + 1))
                ? tag.substring(0, dash) : tag;
    }

    private static int majorVersion(String tag) {
        try {
            String version = tag.substring(tag.lastIndexOf('-') + 1);
            return Integer.parseInt(version.split("\\.")[0]);
        } catch (RuntimeException e) {
            return -1;
        }
    }

    private static String paths(List<WcsEntry> wcsList) {
        return String.join(", ", wcsList.stream().map(WcsEntry::path).toList());
    }

    private static Set<AsdfNode> identitySet() {
        return Collections.newSetFromMap(new IdentityHashMap<>());
    }
}
