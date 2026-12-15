package edu.caltech.ipac.util.asdf;


import edu.caltech.ipac.firefly.core.Util;
import edu.caltech.ipac.table.DataGroup;
import edu.stsci.roman.datamodels.RomanDatamodels;
import edu.stsci.roman.datamodels.metadata.FitsWcs;
import edu.stsci.roman.datamodels.model.RomanImageModel;
import edu.stsci.roman.datamodels.model.RomanModel;
import org.asdfformat.asdf.AsdfFile;
import org.asdfformat.asdf.ndarray.NdArray;
import org.asdfformat.asdf.node.AsdfNode;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static edu.caltech.ipac.util.asdf.AsdfCommon.AsdfFileInfo;
import static edu.caltech.ipac.util.asdf.AsdfCommon.getAxisInfo;
import static edu.caltech.ipac.util.asdf.AsdfCommon.AxisInfo;
import static edu.caltech.ipac.util.asdf.AsdfCommon.TableDetails;
import static edu.caltech.ipac.util.asdf.AsdfCommon.ColumnInfo;

public class RomanPipelineModel implements DataAccessModel {

    private FitsWcs fitsWcs= null;
    private AxisInfo baseAxisInfo = null;
    private List<AsdfDiscovery.Pairing> wcsPairings = List.of();
    /** The tag family of the roman node, e.g. wfi_image or wfi_mosaic, or null when it has none */
    private String tagFamily = null;

    private static final String ROMAN_TAG_PREFIX = "asdf://stsci.edu/datamodels/roman/tags/";
    private static final String UNIT_SOURCE = "from Roman data handbook, 08 Dec 2026";
    /**
     * FITS units of Roman arrays, by tag family and array name, from the "L2 Science Data Specifications" and
     * "L3 Science Data Specifications" tables of the Roman data handbook (roman-docs.stsci.edu/data-handbook/
     * wfi-data-levels-and-products, updated 08 Dec 2026). The files store arrays without units. The RAD schemas
     * allow either DN or MJy/sr units for some L2 arrays; the handbook says L2 products are in DN/s.
     * The handbook's L3 table leaves out var_flat; its unit is from the wfi_mosaic schema, the only one it allows.
     */
    private static final Map<String, Map<String, String>> UNITS = Map.of(
            "wfi_image", Map.ofEntries(
                    Map.entry("data", "DN/s"),
                    Map.entry("err", "DN/s"),
                    Map.entry("var_poisson", "DN**2/s**2"),
                    Map.entry("var_rnoise", "DN**2/s**2"),
                    Map.entry("var_flat", "DN**2/s**2"),
                    Map.entry("dumo", "DN/s"),
                    Map.entry("amp33", "DN"),
                    Map.entry("border_ref_pix_left", "DN"),
                    Map.entry("border_ref_pix_right", "DN"),
                    Map.entry("border_ref_pix_top", "DN"),
                    Map.entry("border_ref_pix_bottom", "DN")),
            "wfi_mosaic", Map.of(
                    "data", "MJy/sr",
                    "err", "MJy/sr",
                    "var_poisson", "MJy**2/sr**2",
                    "var_rnoise", "MJy**2/sr**2",
                    "var_flat", "MJy**2/sr**2",
                    "var_sky", "MJy**2/sr**2"));
    /** The top-level key of the node this model reads, as {@link ModelFactory} found it. */
    private final String mainTreeNode;

    /** @param mainTreeNode the top-level key of the node this model reads, as {@link ModelFactory} found it */
    public RomanPipelineModel(String mainTreeNode) {
        this.mainTreeNode = mainTreeNode;
    }

    public AsdfFileInfo getAsdfFileInfo(AsdfFile asdfFile) {
        AsdfNode mainTag = asdfFile.getTree().get(mainTreeNode);
        if (mainTag == null) return null;
        AsdfNode metaData = Util.Try.it(() -> mainTag.get("meta")).get();
        String telescope = Util.Try.it(() -> metaData.getString("telescope")).getOrElse("");
        String instrument = AsdfCommon.instrumentName(metaData);
        String origin = Util.Try.it(() -> metaData.getString("origin")).getOrElse("");
        String title = "Roman";
        AsdfNode tablesRootNode;

        tablesRootNode = Util.Try.it(() -> metaData.get("individual_image_meta")).get();

        tagFamily = tagFamily(Util.Try.it(mainTag::getTag).getOrElse((String)null));

        wcsPairings = AsdfDiscovery.discover(asdfFile.getTree()).pair(null);
        List<String> imageNameList = wcsPairings.stream().map(p -> extName(p.image())).toList();

        var tables = findTables(tablesRootNode);
        List<String> tableNames = tables.keySet().stream().toList();


        try {
            RomanModel<?> romanModel = RomanDatamodels.open(asdfFile);
            if (romanModel instanceof RomanImageModel<?> imageModel) {
                fitsWcs = Util.Try.it(() -> imageModel.getMeta().getFitsWcs()).get();
                baseAxisInfo = getAxisInfo(imageModel.getData());
            }
        } catch (Exception ignored) {
        }


        return new AsdfFileInfo(telescope, title, instrument, origin, mainTreeNode, imageNameList,
                tablesRootNode, tables, tableNames);
    }


    public Map<String, List<String>> findTables(AsdfNode tablesRootNode) {
        Map<String, List<String>> tables = new LinkedHashMap<>();
        if (tablesRootNode == null) return tables;

        for (AsdfNode name : tablesRootNode) {
            String desc = tablesRootNode.get(name).toString();
            if (desc.contains("astropy.org:astropy/table")) {
                tables.put(
                        name.asString(),
                        tablesRootNode.get(name).get("colnames").asList(String.class));
            }
        }
        return tables;
    }


    public List<AsdfCommon.ImageDetails> getImageInfo(AsdfFile asdfFile, AsdfFileInfo asdfInfo) {
        List<AsdfCommon.ImageDetails> imageDetailsList = new ArrayList<>();

        for (var pairing : wcsPairings) {
            var image = pairing.image();
            String extName = extName(image);
            DataGroup dg = AsdfCommon.getDetails(fitsWcs, image.node(), asdfInfo, extName, getUnitHeaders(extName), pairing);
            var imageDetails = new AsdfCommon.ImageDetails(extName, dg, image.axisInfo(),
                    extName + AsdfCommon.axisDesc(image.axisInfo()));
            imageDetailsList.add(imageDetails);
        }
        return imageDetailsList;
    }

    /** Names images relative to the main node, as before (data, err, ...), and others by their full path */
    private String extName(AsdfDiscovery.ImageEntry image) {
        String prefix = mainTreeNode + "/";
        return image.path().startsWith(prefix) ? image.path().substring(prefix.length()) : image.path();
    }


    public TableDetails getTableDetails(AsdfNode tablesRootNode, String tableName, List<String> columnNames) {
        int idx = 0;
        var columnInfoList = new ArrayList<ColumnInfo>();
        int tableLength = 0;
        for (var h : columnNames) {

            NdArray<?> aryNode = getColumnNode(tablesRootNode, tableName, h, idx);
            if (idx == 0) tableLength = aryNode.getShape().get(0);

            var dType = aryNode.getDataType().getFamily().toString();
            columnInfoList.add(new ColumnInfo(h, dType));
            idx++;
        }
        return AsdfCommon.makeTableDetails(tableName, columnInfoList, tableLength);

    }

    public NdArray<?> getColumnNode(AsdfNode tablesRootNode, String tableName, String colName, int idx) {
        try {
            return tablesRootNode.get(tableName).get("columns").get(idx).getNdArray("data");
        } catch (Exception e) {
            return tablesRootNode.get(tableName).get("columns").get(idx).getNdArray("value");
        }
    }

    public File createFitsFile(AsdfFile asdfFile, File infile) throws IOException {
        AsdfFileInfo asdfInfo = getAsdfFileInfo(asdfFile);
        if (asdfInfo == null) throw new IOException("could evaluate ASDF file");

        List<AsdfCommon.ImageNode> imageNodeList= wcsPairings.stream()
                .map((p) -> new AsdfCommon.ImageNode(extName(p.image()), p.image().node()))
                .toList();

        return AsdfCommon.makeFITS(infile, asdfInfo, imageNodeList, this::getUnitHeaders, baseAxisInfo, fitsWcs);
    }

    /** @return the BUNIT header of an image, or an empty list when its unit is not known */
    private List<AsdfCommon.AsdfAsFitsHeaderEntry> getUnitHeaders(String extName) {
        String unit = unit(tagFamily, extName);
        if (unit == null) return List.of();
        return List.of(new AsdfCommon.AsdfAsFitsHeaderEntry("BUNIT", unit, UNIT_SOURCE));
    }

    /**
     * @param tag the roman node's tag, e.g. asdf://stsci.edu/datamodels/roman/tags/wfi_image-2.2.0
     * @return the tag without its prefix and version, e.g. wfi_image, or null if it is not a Roman datamodels tag
     */
    static String tagFamily(String tag) {
        if (tag == null || !tag.startsWith(ROMAN_TAG_PREFIX)) return null;
        String nameAndVersion = tag.substring(ROMAN_TAG_PREFIX.length());
        int versionStart = nameAndVersion.lastIndexOf('-');
        return versionStart < 0 ? nameAndVersion : nameAndVersion.substring(0, versionStart);
    }

    /**
     * @param tagFamily the roman node's tag family, e.g. wfi_image
     * @param extName the array's name under the roman node, e.g. data or var_poisson
     * @return the array's FITS unit, or null if it has none or the handbook does not give one
     */
    static String unit(String tagFamily, String extName) {
        if (tagFamily == null) return null;
        return UNITS.getOrDefault(tagFamily, Map.of()).get(extName);
    }
}
