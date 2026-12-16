package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.core.Util;
import edu.caltech.ipac.table.io.SpectrumMetaInspector;
import org.asdfformat.asdf.AsdfFile;
import org.asdfformat.asdf.ndarray.NdArray;
import org.asdfformat.asdf.node.AsdfNode;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static edu.caltech.ipac.util.asdf.AsdfCommon.ColumnInfo;
import static edu.caltech.ipac.util.asdf.AsdfCommon.childByKeyText;
import static edu.caltech.ipac.util.asdf.AsdfCommon.isNdAry;
import static edu.caltech.ipac.util.asdf.AsdfCommon.keyText;
import static edu.caltech.ipac.util.asdf.AsdfCommon.makeTableDetails;
import static edu.caltech.ipac.util.asdf.AsdfCommon.AsdfFileInfo;

// Supports preliminary G2DP spectral product formats v3.3 and v4.x.
// These formats are subject to change before public data release.
/**
 * G2DP 1-D spectra, individual or combined: roman/data holds one subtree per source, keyed by its id; each source
 * becomes a table whose columns are its 1-D arrays (wl, flux, flux_error, sigma_lsf, flag).
 */
public class G2dp1dSpectraModel implements DataAccessModel {

    /** The top-level key of the node this model reads, as {@link ModelFactory} found it. */
    private final String mainTreeNode;

    /** @param mainTreeNode the top-level key of the node this model reads, as {@link ModelFactory} found it */
    public G2dp1dSpectraModel(String mainTreeNode) {
        this.mainTreeNode = mainTreeNode;
    }

    public AsdfFileInfo getAsdfFileInfo(AsdfFile asdfFile) {
        AsdfNode mainTag = asdfFile.getTree().get(mainTreeNode);
        if (mainTag==null) return null;
        List<String> imageNameList= new ArrayList<>();
        AsdfNode metaData= Util.Try.it(() -> mainTag.get("meta")).get();
        String telescope= Util.Try.it(() -> metaData.getString("telescope")).getOrElse("");
        String instrument= AsdfCommon.instrumentName(metaData);
        String origin= Util.Try.it(() -> metaData.getString("origin")).getOrElse("");
        String title= Util.Try.it(() -> metaData.getString("title")).getOrElse("");
        AsdfNode tablesRootNode= Util.Try.it(() -> mainTag.get("data")).get();
        var tables= findTables(tablesRootNode);
        List<String> tableNames= tables.keySet().stream().toList();
        return new AsdfFileInfo(telescope,title,instrument,origin,mainTreeNode,imageNameList,
                tablesRootNode,tables,tableNames);
    }


    public Map<String,List<String>> findTables(AsdfNode tablesRootNode) {
        Map<String, List<String>> tables = new LinkedHashMap<>();
        if (tablesRootNode == null) return tables;
        for (AsdfNode name : tablesRootNode) {
            var node = tablesRootNode.get(name);
            String tableName = keyText(name); // a source id, a string or an integer
            var columnList = new ArrayList<String>();
            for (AsdfNode colNode : node) {
                if (isNdAry(node.get(colNode),1)) columnList.add(keyText(colNode));
            }
            tables.put(tableName, columnList);
        }
        return tables;
    }


    public AsdfCommon.TableDetails getTableDetails(AsdfNode tablesRootNode, String tableName, List<String> columnNames) {

        AsdfNode node= getTableNode(tablesRootNode, tableName);

        int idx = 0;
        var columnInfoList= new ArrayList<ColumnInfo>();
        int tableLength = 0;
        for (var h : columnNames) {
            NdArray<?> aryNode = node.getNdArray(h);
            if (idx == 0) tableLength = aryNode.getShape().get(0);
            var dType = aryNode.getDataType().getFamily().toString();
            columnInfoList.add(new ColumnInfo(h, dType));
            idx++;
        }
        return makeTableDetails(tableName, columnInfoList, tableLength);
    }


    public NdArray<?> getColumnNode(AsdfNode tablesRootNode, String tableName, String colName, int idx) {
        return getTableNode(tablesRootNode, tableName).getNdArray(colName);
    }

    /** The source's subtree for a table name from findTables, whose key may be a string or an integer. */
    private static AsdfNode getTableNode(AsdfNode tablesRootNode, String tableName) {
        AsdfNode node = childByKeyText(tablesRootNode, tableName);
        if (node == null) throw new IllegalArgumentException("ASDF table not found: " + tableName);
        return node;
    }

    public AsdfCommon.DataGroupInfo createDataGroup(AsdfFile asdfFile,
                                                    AsdfFileInfo asdfInfo,
                                                    int tableIdx ) throws IOException {
        var info= DataAccessModel.super.createDataGroup(asdfFile, asdfInfo, tableIdx);
        var metaNode= asdfFile.getTree().get(asdfInfo.mainTreeNode()).get("meta");
        var wlUnit= metaNode.get("unit_wl");
        var wl= new SpectrumMetaInspector.InsertEntry("wl", wlUnit!=null?wlUnit.asString():null);
        var fluxUnit= metaNode.get("unit_flux");
        var fluxUnitStr= fluxUnit!=null?fluxUnit.asString():null;
        var flux= new SpectrumMetaInspector.InsertEntry("flux", fluxUnitStr);
        var fluxErr= new SpectrumMetaInspector.InsertEntry("flux_error", fluxUnitStr);
        SpectrumMetaInspector.insertSpectralData(info.dataGroup(), wl,flux, fluxErr);
        return info;
    }

}
