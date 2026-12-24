package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.core.Util;
import edu.caltech.ipac.table.DataGroup;
import org.asdfformat.asdf.AsdfFile;
import org.asdfformat.asdf.node.AsdfNode;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;

import static edu.caltech.ipac.util.asdf.AsdfCommon.AsdfFileInfo;

/**
 * Model for ASDF files that no mission-specific model recognizes: lists every image found anywhere in the tree,
 * named by its path, with the gwcs paired with it. No tables.
 */
public class GenericAsdfModel implements DataAccessModel {

    private List<AsdfDiscovery.Pairing> wcsPairings = List.of();

    public AsdfFileInfo getAsdfFileInfo(AsdfFile asdfFile) {
        AsdfNode tree = asdfFile.getTree();
        wcsPairings = AsdfDiscovery.discover(tree).pair(null);
        List<String> imageNameList = wcsPairings.stream().map(p -> p.image().path()).toList();

        // JWST-style metadata, when present
        AsdfNode meta = Util.Try.it(() -> tree.containsKey("meta") ? tree.get("meta") : null).get();
        String telescope = meta == null ? "" : Util.Try.it(() -> meta.getString("telescope")).getOrElse("");
        String instrument = AsdfCommon.instrumentName(meta);
        String origin = meta == null ? "" : Util.Try.it(() -> meta.getString("origin")).getOrElse("");

        return new AsdfFileInfo(telescope, "ASDF", instrument, origin, "", imageNameList,
                null, new LinkedHashMap<>(), List.of());
    }

    public List<AsdfCommon.ImageDetails> getImageInfo(AsdfFile asdfFile, AsdfFileInfo asdfInfo) {
        List<AsdfCommon.ImageDetails> imageDetailsList = new ArrayList<>();
        for (var imageWcs : HeaderWcsFactory.makeAll(wcsPairings)) {
            var image = imageWcs.pairing().image();
            DataGroup dg = AsdfCommon.getDetails(image.node(), asdfInfo, image.path(), null, imageWcs);
            imageDetailsList.add(new AsdfCommon.ImageDetails(image.path(), dg, image.axisInfo(),
                    image.path() + AsdfCommon.axisDesc(image.axisInfo())));
        }
        return imageDetailsList;
    }

    public File createFitsFile(AsdfFile asdfFile, File infile) throws IOException {
        AsdfFileInfo asdfInfo = getAsdfFileInfo(asdfFile);
        List<AsdfCommon.ImageNode> imageNodeList = HeaderWcsFactory.makeAll(wcsPairings).stream()
                .map(imageWcs -> {
                    var image = imageWcs.pairing().image();
                    return new AsdfCommon.ImageNode(image.path(), image.node(), imageWcs.headerWcs());
                })
                .toList();
        return AsdfCommon.makeFITS(infile, asdfInfo, imageNodeList, null);
    }
}
