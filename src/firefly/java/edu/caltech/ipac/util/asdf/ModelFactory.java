package edu.caltech.ipac.util.asdf;

import edu.caltech.ipac.firefly.core.Util;
import org.asdfformat.asdf.AsdfFile;
import org.asdfformat.asdf.node.AsdfNode;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.Function;
import java.util.function.Predicate;

import static edu.caltech.ipac.util.asdf.AsdfCommon.keyText;

/**
 * Chooses the model that reads an ASDF file. The main node is the top-level node whose tag is recognized (roman, in
 * Roman and G2DP files), and its tag picks the model. To support a new product, add its model to MODELS. A file with no
 * recognized tag is read with GenericAsdfModel; a tag in a family listed in UNSUPPORTED_FAMILIES is reported as not
 * supported.
 */
public class ModelFactory {

    /**
     * A model and the tags it reads.
     * @param tagMatches whether the model reads a file whose main node has this tag
     * @param newModel makes a new model for the main node's key; models keep state for the file they read, so each
     *                 file gets its own
     */
    private record ModelEntry(Predicate<String> tagMatches, Function<String, DataAccessModel> newModel) {}

    /**
     * The main node: a top-level node whose tag is recognized.
     * @param key its top-level key, which the model reads from
     * @param tag its tag
     */
    record MainNode(String key, String tag) {}

    /** The first match wins, so specific tags go before broad families. */
    private static final List<ModelEntry> MODELS = List.of(
            byFamily("asdf://stsci.edu/datamodels/roman/tags/", RomanPipelineModel::new),
            byTag("asdf://asdf-pydantic/examples/tags/g2dp-1d-spectra", G2dp1dSpectraModel::new),
            byTag("asdf://asdf-pydantic/examples/tags/g2dp-combined-1d-spectra", G2dp1dSpectraModel::new),
            byTag("asdf://asdf-pydantic/examples/tags/g2dp-2d-spectra", G2dp2dSpectraModel::new));

    /**
     * Tag families we recognize but whose other tags we can't read yet: reported as not supported rather than opened
     * with the generic model, e.g. the G2DP location table, whose per-source trace arrays would be listed as hundreds
     * of images.
     */
    private static final List<String> UNSUPPORTED_FAMILIES = List.of("asdf://asdf-pydantic/");

    /** The file has a recognized tag for which there is no model yet, so it is not opened with the generic model. */
    public static class UnsupportedModelException extends RuntimeException {
        public UnsupportedModelException(String tag) { super("ASDF model " + tag + " is not yet supported"); }
    }

    public static DataAccessModel get(AsdfFile asdfFile) {
        return getForMainNode(findMainNode(asdfFile.getTree()));
    }

    /**
     * @param main the main node, or null when the file has none
     * @return a new model for the main node, or GenericAsdfModel when there is none or no model reads its tag
     * @throws UnsupportedModelException if the tag is in a recognized family but no model reads it
     */
    static DataAccessModel getForMainNode(MainNode main) {
        if (main == null) return new GenericAsdfModel();
        for (ModelEntry entry : MODELS) {
            if (entry.tagMatches().test(main.tag())) return entry.newModel().apply(main.key());
        }
        if (isUnsupported(main.tag())) throw new UnsupportedModelException(main.tag());
        return new GenericAsdfModel();
    }

    /**
     * The top-level node whose tag a model reads, or failing that one in an unsupported family. When several match,
     * the earlier model in MODELS wins, then the smaller key: asdf-java gives top-level keys in no fixed order.
     * @param tree the ASDF tree
     * @return the main node, or null when no top-level node has a recognized tag
     */
    static MainNode findMainNode(AsdfNode tree) {
        List<MainNode> candidates = new ArrayList<>();
        for (AsdfNode keyNode : tree) {
            String tag = Util.Try.it(() -> tree.get(keyNode).getTag()).getOrElse((String) null);
            if (rank(tag) >= 0) candidates.add(new MainNode(keyText(keyNode), tag));
        }
        return candidates.stream()
                .min(Comparator.comparingInt((MainNode node) -> rank(node.tag())).thenComparing(MainNode::key))
                .orElse(null);
    }

    /** @return the index in MODELS of the model that reads this tag, MODELS.size() for an unsupported family, else -1 */
    private static int rank(String tag) {
        if (tag == null) return -1;
        for (int i = 0; i < MODELS.size(); i++) {
            if (MODELS.get(i).tagMatches().test(tag)) return i;
        }
        return isUnsupported(tag) ? MODELS.size() : -1;
    }

    private static boolean isUnsupported(String tag) {
        return UNSUPPORTED_FAMILIES.stream().anyMatch(tag::startsWith);
    }

    private static ModelEntry byTag(String tagWithoutVersion, Function<String, DataAccessModel> newModel) {
        return new ModelEntry(tag -> AsdfDiscovery.withoutVersion(tag).equals(tagWithoutVersion), newModel);
    }

    private static ModelEntry byFamily(String tagPrefix, Function<String, DataAccessModel> newModel) {
        return new ModelEntry(tag -> tag.startsWith(tagPrefix), newModel);
    }
}
