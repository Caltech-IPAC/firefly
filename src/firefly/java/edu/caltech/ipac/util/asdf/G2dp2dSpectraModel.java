package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.core.Util;
import edu.caltech.ipac.table.DataGroup;
import org.asdfformat.asdf.AsdfFile;
import org.asdfformat.asdf.node.AsdfNode;
import org.asdfformat.asdf.node.impl.NdArrayAsdfNode;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static edu.caltech.ipac.util.asdf.AsdfCommon.AsdfAsFitsHeaderEntry;
import static edu.caltech.ipac.util.asdf.AsdfCommon.AsdfFileInfo;
import static edu.caltech.ipac.util.asdf.AsdfCommon.isNdAry;
import static edu.caltech.ipac.util.asdf.AsdfCommon.keyText;

// Supports preliminary G2DP spectral product formats v3.3 and v4.x.
// These formats are subject to change before public data release.
/**
 * G2DP 2-D spectra: roman/data holds one subtree per source, keyed by its id, each with the same set of 2-D cutouts.
 * Each cutout becomes an image named {@code <source id>/<cutout>}, with the source's id and position in its header.
 * <p>
 * Source ids are strings or integers. The position is pos_ra, pos_dec or ra, dec. Cutouts are spectrum, spectrum_decon,
 * spectrum_orig, contamination, trace, variance, mask, wavelength and weight_extract, depending on the format.
 * A mapping of cutouts under a source (profile_extraction, with trace and profile) is listed as
 * {@code <source id>/profile_extraction/<cutout>}.
 */
public class G2dp2dSpectraModel implements DataAccessModel {

    private static final Set<String> FLUX_CUTOUTS = Set.of("spectrum", "spectrum_decon", "spectrum_orig", "contamination");
    private static final String WAVELENGTH_CUTOUT = "wavelength";

    /** The top-level key of the node this model reads, as {@link ModelFactory} found it. */
    private final String mainTreeNode;

    /** @param mainTreeNode the top-level key of the node this model reads, as {@link ModelFactory} found it */
    public G2dp2dSpectraModel(String mainTreeNode) {
        this.mainTreeNode = mainTreeNode;
    }

    /**
     * One 2-D cutout of one source.
     * @param extName image name, {@code <source id>/<cutout>}
     * @param node the cutout array
     * @param headers headers to add: source id and position, and BUNIT for flux cutouts
     */
    record Cutout(String extName, NdArrayAsdfNode node, List<AsdfAsFitsHeaderEntry> headers) {}


    public AsdfCommon.AsdfFileInfo getAsdfFileInfo(AsdfFile asdfFile) {
        AsdfNode mainTag = asdfFile.getTree().get(mainTreeNode);
        if (mainTag==null) return null;
        AsdfNode metaData= Util.Try.it(() -> mainTag.get("meta")).get();
        String telescope= Util.Try.it(() -> metaData.getString("telescope")).getOrElse("");
        String instrument= AsdfCommon.instrumentName(metaData);
        String origin= Util.Try.it(() -> metaData.getString("origin")).getOrElse("");
        String title= Util.Try.it(() -> metaData.getString("title")).getOrElse("");
        List<String> imageNameList= getCutouts(mainTag).stream().map(Cutout::extName).toList();

        return new AsdfFileInfo(
                telescope,title,instrument,origin,mainTreeNode,imageNameList,
                null,Collections.emptyMap(),Collections.emptyList());
    }


    public List<AsdfCommon.ImageDetails> getImageInfo(AsdfFile asdfFile, AsdfFileInfo asdfInfo) {
        List<AsdfCommon.ImageDetails> imageDetailsList = new ArrayList<>();
        for (Cutout cutout : getCutouts(asdfFile.getTree().get(asdfInfo.mainTreeNode()))) {
            DataGroup dg = AsdfCommon.getDetails(null, cutout.node(), asdfInfo, cutout.extName(), cutout.headers(), null);
            AsdfCommon.AxisInfo axisInfo = AsdfCommon.getAxisInfo(cutout.node().asNdArray());
            imageDetailsList.add(new AsdfCommon.ImageDetails(cutout.extName(), dg, axisInfo,
                    cutout.extName() + AsdfCommon.axisDesc(axisInfo)));
        }
        return imageDetailsList;
    }


    public File createFitsFile(AsdfFile asdfFile, File infile) throws IOException {
        AsdfCommon.AsdfFileInfo asdfInfo = getAsdfFileInfo(asdfFile);
        if (asdfInfo == null) throw new IOException("could evaluate ASDF file");

        List<Cutout> cutouts = getCutouts(asdfFile.getTree().get(asdfInfo.mainTreeNode()));
        Map<String, List<AsdfAsFitsHeaderEntry>> headersByExtName = new HashMap<>();
        for (Cutout cutout : cutouts) headersByExtName.put(cutout.extName(), cutout.headers());
        List<AsdfCommon.ImageNode> imageNodeList = cutouts.stream()
                .map(cutout -> new AsdfCommon.ImageNode(cutout.extName(), cutout.node()))
                .toList();
        return AsdfCommon.makeFITS(infile, asdfInfo, imageNodeList, headersByExtName::get);
    }

    /**
     * Every 2-D cutout of every source, in file order: the order of the image list and of the FITS HDUs.
     * @param mainTag the model's root node, with data and meta
     * @return the cutouts
     */
    static List<Cutout> getCutouts(AsdfNode mainTag) {
        AsdfNode metaNode = mainTag.containsKey("meta") ? mainTag.get("meta") : null; // get() throws for a missing key
        AsdfNode dataNode = mainTag.get("data");
        List<Cutout> cutouts = new ArrayList<>();
        for (AsdfNode sourceKey : dataNode) {
            String sourceId = keyText(sourceKey);
            AsdfNode sourceNode = dataNode.get(sourceKey); // get(String) misses integer keys
            List<AsdfAsFitsHeaderEntry> sourceHeaders = getSourceHeaders(sourceId, sourceNode);
            for (AsdfNode cutoutKey : sourceNode) {
                String cutoutName = keyText(cutoutKey);
                AsdfNode cutoutNode = sourceNode.get(cutoutKey);
                if (isCutout(cutoutNode)) {
                    cutouts.add(makeCutout(sourceId + "/" + cutoutName, cutoutName, (NdArrayAsdfNode) cutoutNode,
                            sourceHeaders, metaNode));
                } else if (cutoutNode.isMapping()) { // profile_extraction holds trace and profile
                    for (AsdfNode innerKey : cutoutNode) {
                        String innerName = keyText(innerKey);
                        AsdfNode innerNode = cutoutNode.get(innerKey);
                        if (isCutout(innerNode)) {
                            cutouts.add(makeCutout(sourceId + "/" + cutoutName + "/" + innerName, innerName,
                                    (NdArrayAsdfNode) innerNode, sourceHeaders, metaNode));
                        }
                    }
                }
            }
        }
        return cutouts;
    }

    private static boolean isCutout(AsdfNode node) {
        return node instanceof NdArrayAsdfNode && isNdAry(node, 2);
    }

    private static Cutout makeCutout(String extName, String cutoutName, NdArrayAsdfNode node,
                                     List<AsdfAsFitsHeaderEntry> sourceHeaders, AsdfNode metaNode) {
        List<AsdfAsFitsHeaderEntry> headers = new ArrayList<>(sourceHeaders);
        headers.addAll(getUnitHeaders(metaNode, cutoutName));
        return new Cutout(extName, node, headers);
    }

    /**
     * The source's id and the position it was extracted at, for each of its cutouts.
     * @param sourceId the source's key under data (its id_phot_source)
     * @param sourceNode the source's subtree, with pos_ra and pos_dec, or ra and dec
     * @return OBJECT, and RA_OBJ and DEC_OBJ when the position is there
     */
    static List<AsdfAsFitsHeaderEntry> getSourceHeaders(String sourceId, AsdfNode sourceNode) {
        List<AsdfAsFitsHeaderEntry> headers = new ArrayList<>();
        headers.add(new AsdfAsFitsHeaderEntry("OBJECT", sourceId, "source id"));
        for (String[] raDecKeys : new String[][]{{"pos_ra", "pos_dec"}, {"ra", "dec"}}) {
            String raKey = raDecKeys[0], decKey = raDecKeys[1];
            if (sourceNode.containsKey(raKey) && sourceNode.containsKey(decKey)) {
                headers.add(new AsdfAsFitsHeaderEntry("RA_OBJ", sourceNode.getDouble(raKey) + "", "[deg] source RA, from asdf file " + raKey));
                headers.add(new AsdfAsFitsHeaderEntry("DEC_OBJ", sourceNode.getDouble(decKey) + "", "[deg] source Dec, from asdf file " + decKey));
                break;
            }
        }
        return headers;
    }

    /**
     * BUNIT for a 2-D spectrum cutout: the file's flux unit for the flux-valued cutouts, its wavelength unit for the
     * wavelength map, none for the others (trace, profile, weights, mask), whose units the file doesn't give.
     * Variance gets none: a variance would be in unit_flux squared, which the file doesn't state.
     * @param metaNode the model's meta node, with unit_flux and unit_wl
     * @param cutoutName the cutout name, e.g. spectrum
     * @return the header entries, empty when there is no unit
     */
    static List<AsdfAsFitsHeaderEntry> getUnitHeaders(AsdfNode metaNode, String cutoutName) {
        String unitKey = FLUX_CUTOUTS.contains(cutoutName) ? "unit_flux"
                : WAVELENGTH_CUTOUT.equals(cutoutName) ? "unit_wl" : null;
        if (unitKey == null || metaNode == null || !metaNode.containsKey(unitKey)) return List.of();
        return List.of(new AsdfAsFitsHeaderEntry("BUNIT", metaNode.getString(unitKey), "from asdf file " + unitKey));
    }
}
