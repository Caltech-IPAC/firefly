package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.core.Util;
import edu.caltech.ipac.table.DataGroup;
import edu.caltech.ipac.table.DataObject;
import edu.caltech.ipac.table.DataType;
import edu.caltech.ipac.util.FileUtil;
import edu.caltech.ipac.visualize.plot.plotdata.FitsReadUtil;
import nom.tam.fits.Fits;
import nom.tam.fits.Header;
import nom.tam.fits.NullDataHDU;
import org.asdfformat.asdf.ndarray.DataTypeFamilyType;
import org.asdfformat.asdf.ndarray.NdArray;
import org.asdfformat.asdf.ndarray.Shape;
import org.asdfformat.asdf.node.AsdfNode;
import org.asdfformat.asdf.node.impl.NdArrayAsdfNode;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * @author Trey Roby
 *
 */
public class AsdfCommon {



    public static File makeFITS(File infile, AsdfFileInfo asdfInfo, List<ImageNode> imageNodeList,
                                Function<String,List<AsdfAsFitsHeaderEntry>> getAdditionalHeaders) throws IOException {
        String fBase= FileUtil.getBase(infile);
        File retFile= new File(infile.getParent()+"/"+ fBase+"---from-asdf"+".fits");
        Fits fits= new Fits();
        fits.addHDU(new NullDataHDU());
        for(var imageItem: imageNodeList) {
            NdArrayAsdfNode arrayNode= imageItem.ndNode();
            var axisInfo= getAxisInfo(arrayNode.asNdArray());
            var inHeaders= makeFitsLikeHeaders(imageItem.headerWcs(), arrayNode, asdfInfo,imageItem.extName(), false);

            Object ary= getImageAry(axisInfo.naxis(),arrayNode);
            var hdu= Fits.makeHDU(ary);
            Header header= hdu.getHeader();
            for(var h : inHeaders) {
                String comment= h.comment() == null || h.comment().isEmpty() ? "from asdf file" : h.comment();
                if (h.key().equals("COMMENT")) header.insertComment(h.value());
                else if (h.number()!=null) header.addValue(h.key(), h.number(), comment);
                else header.addValue(h.key(), h.value(), comment);
            }


            if (getAdditionalHeaders!=null) {
                var hdrs= Util.Try.it(() -> getAdditionalHeaders.apply(imageItem.extName())).getOrElse(Collections.emptyList());
                for(var h : hdrs) header.addValue(h.key(),h.value(), h.comment());
            }
            fits.addHDU(hdu);
        }
        fits.write(retFile);
        FitsReadUtil.closeFits(fits);
        return retFile;
    }




    /**
     * @param imageWcs the gwcs and FITS WCS found for this image, or null when the model doesn't look for one
     */
    static DataGroup getDetails(NdArrayAsdfNode arrayNode, AsdfFileInfo fileInfo, String extName,
                                List<AsdfAsFitsHeaderEntry> additionalHeaders, HeaderWcsFactory.ImageWcs imageWcs) {
        DataType[] cols = new DataType[]{
                new DataType("#", Integer.class),
                new DataType("key", String.class),
                new DataType("value", String.class),
                new DataType("comment", String.class)
        };
        DataGroup dg = new DataGroup("Header of extension with index " + 0, cols);

        HeaderWcs headerWcs = imageWcs == null ? null : imageWcs.headerWcs();
        var asdfHeaders = new ArrayList<>(makeDetailHeaders(headerWcs, arrayNode, fileInfo, extName));
        if (imageWcs != null) asdfHeaders.addAll(makeWcsPairingEntries(imageWcs));
        for (var h : asdfHeaders) {
            DataObject row = new DataObject(dg);
            row.setDataElement(cols[0], dg.size());
            row.setDataElement(cols[1], h.key());
            row.setDataElement(cols[2], h.value());
            row.setDataElement(cols[3], "");
            dg.add(row);
        }
        var headers = makeFitsLikeHeaders(headerWcs, arrayNode, fileInfo, extName, true);
        for (var h : headers) {
            DataObject row = new DataObject(dg);
            row.setDataElement(cols[0], dg.size());
            row.setDataElement(cols[1], h.keyF());
            row.setDataElement(cols[2], h.value());
            row.setDataElement(cols[3], h.comment());
            dg.add(row);
        }
        if (additionalHeaders!=null) {
            for (var h : additionalHeaders) {
                DataObject row = new DataObject(dg);
                row.setDataElement(cols[0], dg.size());
                row.setDataElement(cols[1], h.keyF());
                row.setDataElement(cols[2], h.value());
                row.setDataElement(cols[3], h.comment());
                dg.add(row);
            }
        }
        return dg;
    }

    private static List<AsdfHeaderEntry> makeDetailHeaders(HeaderWcs headerWcs, NdArrayAsdfNode arrayNode,
                                                           AsdfFileInfo fileInfo, String extName) {
        List<AsdfHeaderEntry> list = new ArrayList<>();
        AxisInfo axis = getAxisInfo(arrayNode.asNdArray());
        list.add(new AsdfHeaderEntry("name", extName));
        list.add(new AsdfHeaderEntry("data type", arrayNode.asNdArray().getDataType().getFamily().name()));
        list.add(new AsdfHeaderEntry("telescope", fileInfo.telescope()));
        list.add(new AsdfHeaderEntry("instrument", fileInfo.instrument()));
        list.add(new AsdfHeaderEntry("axis", axisDesc(axis)));
        if (headerWcs == null) return list;

        // if we know projection information, add more
        list.add(new AsdfHeaderEntry("projection", headerWcs.projectionName()));
        double[] cdelt = headerWcs.cdelt();
        if (cdelt != null) list.add(new AsdfHeaderEntry("cdelt", String.format("[%f,%f]", cdelt[0], cdelt[1])));
        double[] crval = headerWcs.crval();
        list.add(new AsdfHeaderEntry("crVal", String.format("[%f,%f]", crval[0], crval[1])));
        double[] crpix = headerWcs.crpix(); // shown as ASDF stores it: 0-based, unlike FITS CRPIX
        list.add(new AsdfHeaderEntry("crPix (0-based)", String.format("[%f,%f]", crpix[0] - 1, crpix[1] - 1)));
        list.add(new AsdfHeaderEntry(cdelt != null ? "pc" : "cd", "2x2 array"));
        return list;
    }

    private static List<AsdfHeaderEntry> makeWcsPairingEntries(HeaderWcsFactory.ImageWcs imageWcs) {
        var pairing = imageWcs.pairing();
        var wcs = pairing.wcs();
        if (wcs == null) return List.of(new AsdfHeaderEntry("wcs", "none: " + pairing.reason()));
        return List.of(
                new AsdfHeaderEntry("wcs", wcs.path() + " (" + pairing.reason() + ")"),
                new AsdfHeaderEntry("wcs type", wcs.fitsImagingOnly() ? "FITS imaging (exact FITS WCS)"
                        : "general gwcs (" + wcs.transformTags().size() + " tag types)"),
                new AsdfHeaderEntry("fits wcs", imageWcs.result().description()));
    }

    static List<AsdfAsFitsHeaderEntry> makeFitsLikeHeaders(HeaderWcs headerWcs,
                                                           NdArrayAsdfNode arrayNode,
                                                           AsdfFileInfo fileInfo,
                                                           String extName,
                                                           boolean includeImageTypeInfo) {
        List<AsdfAsFitsHeaderEntry> list = new ArrayList<>();
        AxisInfo axis = getAxisInfo(arrayNode.asNdArray());
        //todo DATE

        if (includeImageTypeInfo) list.add(new AsdfAsFitsHeaderEntry("XTENSION", "IMAGE", ""));
        list.add(new AsdfAsFitsHeaderEntry("EXTNAME", extName, ""));
        if (includeImageTypeInfo)
            list.add(new AsdfAsFitsHeaderEntry("BITPIX", dataTypeToFits(arrayNode), ""));
        list.add(new AsdfAsFitsHeaderEntry("TELESCOP", fileInfo.telescope(), ""));
        list.add(new AsdfAsFitsHeaderEntry("INSTRUME", fileInfo.instrument(), ""));
        list.add(new AsdfAsFitsHeaderEntry("ORIGIN", fileInfo.origin(), ""));
        if (includeImageTypeInfo) {
            list.add(new AsdfAsFitsHeaderEntry("NAXIS", axis.naxis() + "", ""));
            list.add(new AsdfAsFitsHeaderEntry("NAXIS1", axis.width() + "", ""));
            list.add(new AsdfAsFitsHeaderEntry("NAXIS2", axis.height() + "", ""));
            if (axis.naxis() == 3) list.add(new AsdfAsFitsHeaderEntry("NAXIS3", axis.depth() + "", ""));
        }
        if (headerWcs != null) list.addAll(headerWcs.toHeaderEntries());
        return list;
    }





    public static AxisInfo getAxisInfo(NdArray imageModel) {
        Shape shape= imageModel.getShape();
        return shape.getRank()==3
                ? new AsdfCommon.AxisInfo(3, shape.get(2), shape.get(1), shape.get(0))
                : new AsdfCommon.AxisInfo(2, shape.get(1), shape.get(0), 0);
    }


    public static String axisDesc(AxisInfo axis) {
        if (axis.naxis()>=3 && axis.depth()>1) {
            return String.format(" (cube %d x %d x %d)",axis.width(),axis.height(),axis.depth());
        }
        else {
            return String.format(" (%d x %d)",axis.width(),axis.height());
        }
    }

    public static String dataTypeToFits(NdArrayAsdfNode data) {
        var dt= data.asNdArray().getDataType().getFamily().name();
        return switch (dt){
            case "FLOAT" -> "-32";
            case "DOUBLE" -> "-64";
            case "INT", "UINT" -> "32";
            default -> "8";
        };
    }



    /**
     * A table part's details: one row per column, name first, like the other table analyzers
     * (TableUtil.getDetails). The client reads the first column as column names, e.g. to spot a datalink table.
     */
    public static AsdfCommon.TableDetails makeTableDetails(String tableName, List<ColumnInfo> columnInfoList, int tableLength) {
        DataType[] cols = new DataType[]{
                new DataType("name", String.class),
                new DataType("type", String.class)
        };
        DataGroup dg = new DataGroup("Columns of table " + tableName, cols);

        for (var columnInfo : columnInfoList) {
            DataObject row = new DataObject(dg);
            row.setDataElement(cols[0], columnInfo.name());
            try {
                row.setDataElement(cols[1], columnInfo.dType());
            } catch (Exception e) {
                row.setDataElement(cols[1], "other");
            }
            dg.add(row);
        }
        return new AsdfCommon.TableDetails(dg, tableLength, columnInfoList.size());
    }



    public static Class<?> convertAsdfDataTypeToClass(DataTypeFamilyType asdfDataType) {
        return switch (asdfDataType) {
            case BOOL -> Boolean.class;
            case FLOAT, COMPLEX -> Double.class;
            case TUPLE, ASCII, UCS4 -> String.class;
            case INT, UINT -> Long.class;
        };
    }

    public static Object getAryNodeValue(NdArray<?> aryNode, int index) {
        return switch (aryNode.getDataType().getFamily()) {
            case ASCII, UCS4  -> Util.Try.it(() -> aryNode.asStringNdArray().get(index)).getOrElse("");
            case BOOL -> Util.Try.it(() -> aryNode.asBooleanNdArray().get(index)).getOrElse(false); // todo - not sure what the failure response should be
            case FLOAT, COMPLEX  -> Util.Try.it(() -> aryNode.asDoubleNdArray().get(index)).getOrElse(Double.NaN);
            case INT, UINT  ->
                    Util.Try
                            .it(() -> Long.parseLong(aryNode.asBigIntegerNdArray().get(index).toString()))
                            .getOrElse(-1L); // todo - not sure what the failure response should be
            case TUPLE -> getTupleValue(aryNode, index);
        };
    }


    private static String getTupleValue(NdArray<?> aryNode, int index) {
        try {
            //todo-  figure out how to support tuple. I think it would make like converting it to json and making a string
            //       However, I need am example
            var tupNode= aryNode.asTupleNdArray();
            return "tuple not supported";
        } catch (Exception e) {
            return "tuple not supported";
        }
    }





    public static Object getImageAry(int dim, NdArrayAsdfNode arrayNode) {
        var ndAry= arrayNode.asNdArray();
        var dt= ndAry.getDataType().getFamily();
        return switch (dt){
            case FLOAT -> getArrayForFloat(ndAry, dim);
            case COMPLEX -> dim==3 ? ndAry.asDoubleNdArray().toArray(new double[0][0][0]) : ndAry.asDoubleNdArray().toArray(new double[0][0]);
            case INT, UINT -> dim==3 ? ndAry.asIntNdArray().toArray(new int[0][0][0]) : ndAry.asIntNdArray().toArray(new int[0][0]);
            case BOOL -> getArrayForBoolean(ndAry, dim);
            default -> arrayNode.asNdArray().toRawArray();
        };
    }

    public static Object getArrayForFloat(NdArray<?> ndAry, int dim) {
        try {
            return dim==3 ?ndAry.asFloatNdArray().toArray(new float[0][0][0]) : ndAry.asFloatNdArray().toArray(new float[0][0]);
        } catch (Exception e) {
            return dim==3 ?ndAry.asDoubleNdArray().toArray(new double[0][0][0]) : ndAry.asDoubleNdArray().toArray(new double[0][0]);
        }
    }

    public static Object getArrayForBoolean(NdArray<?> ndAry, int dim) {
        Shape shape= ndAry.getShape();
        if (dim==3) {
            boolean [][][] bAry= ndAry.asBooleanNdArray().toArray(new boolean[0][0][]);
            int [][][] iAry= new int[shape.get(0)][shape.get(1)][shape.get(2)];
            for(int i=0;i<iAry.length;i++) {
                for(int j=0;j<iAry[i].length;j++) {
                    for(int k=0;j<iAry[i][j].length;k++) {
                        iAry[i][j][k] = bAry[i][j][k] ? 1 : 0;
                    }
                }
            }
            return iAry;
        }
        else {
            boolean [][] bAry= ndAry.asBooleanNdArray().toArray(new boolean[0][0]);
            int [][] iAry= new int[shape.get(0)][shape.get(1)];
            for(int i=0;i<iAry.length;i++) {
                for(int j=0;j<iAry[i].length;j++) {
                    iAry[i][j]= bAry[i][j] ? 1 : 0;
                }
            }
            return iAry;
        }
    }

    public static boolean isNdAry(AsdfNode node, int dims) {
        if (node instanceof NdArrayAsdfNode) {
            return node.asNdArray().getShape().getRank()==dims;
        }
        return false;
    }

    /**
     * The instrument name from a meta node: meta.instrument is a mapping with a name in Roman and JWST files, and a
     * plain string in newer G2DP files.
     * @param meta a meta node, or null
     * @return the name, or "" when there is none
     */
    public static String instrumentName(AsdfNode meta) {
        if (meta == null || !meta.isMapping() || !meta.containsKey("instrument")) return "";
        AsdfNode instrument = meta.get("instrument");
        if (instrument.isString()) return instrument.asString();
        return Util.Try.it(() -> instrument.getString("name")).getOrElse("");
    }

    /**
     * A mapping key as text. Keys can be numbers: G2DP files key their sources by integer id. asdf-java reads such a
     * key as a NUMBER node, whose asString() throws.
     * @param key a key of a mapping node
     * @return the key's text
     */
    public static String keyText(AsdfNode key) {
        return key.isString() ? key.asString() : String.valueOf(key.asNumber());
    }

    /**
     * The child of a mapping whose key reads as the given text. Use it when only the name is at hand:
     * get(String) finds string keys only.
     * @param mapping a mapping node
     * @param keyText the key's text, as {@link #keyText} gives it
     * @return the child, or null when there is none
     */
    public static AsdfNode childByKeyText(AsdfNode mapping, String keyText) {
        // direct lookups first: G2DP table readers call this once per cell
        if (mapping.containsKey(keyText)) return mapping.get(keyText);
        Long integerKey = Util.Try.it(() -> Long.parseLong(keyText)).getOrElse((Long) null);
        if (integerKey != null && mapping.containsKey((long) integerKey)) return mapping.get((long) integerKey);
        for (AsdfNode key : mapping) {
            if (keyText(key).equals(keyText)) return mapping.get(key);
        }
        return null;
    }

    public record ColumnInfo(String name, String dType) {}
    /** @param headerWcs the FITS WCS to write for the image, or null */
    public record ImageNode(String extName, NdArrayAsdfNode ndNode, HeaderWcs headerWcs) {}
    public record TableDetails(DataGroup detailDG, int row, int col) {}
    public record ImageDetails(String extName, DataGroup dg, AxisInfo axisInfo, String desc) {}
    public record AsdfHeaderEntry(String key, String value) {}

    /** @param number the value as a number, to write an unquoted card, or null to write value as a string */
    public record AsdfAsFitsHeaderEntry(String key, String value, String comment, Number number) {
        AsdfAsFitsHeaderEntry(String key, String value, String comment) { this(key, value, comment, null); }
        AsdfAsFitsHeaderEntry(String key, Number number, String comment) { this(key, number.toString(), comment, number); }
        String keyF() { return "f::"+key; }
    }

    public record AxisInfo(int naxis, long width, long height, long depth) {}

    public record AsdfFileInfo(String telescope, String title, String instrument,
                               String origin, String mainTreeNode,
                               List<String> imageNameList, AsdfNode tablesRootNode,
                               Map<String,List<String>> tables, List<String> tableNames) {}

    public record DataGroupInfo(DataGroup dataGroup, int tableLength, List<String> colNames, int startingTableIdx) {}



}

