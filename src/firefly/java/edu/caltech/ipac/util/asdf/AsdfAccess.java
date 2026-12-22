package edu.caltech.ipac.util.asdf;


import edu.caltech.ipac.firefly.core.FileAnalysisReport;
import edu.caltech.ipac.firefly.data.TableServerRequest;
import edu.caltech.ipac.firefly.server.ServerContext;
import edu.caltech.ipac.table.DataGroup;
import edu.caltech.ipac.table.io.TableParseHandler;
import edu.caltech.ipac.util.FormatUtil;
import nom.tam.fits.FitsException;
import org.asdfformat.asdf.Asdf;
import org.asdfformat.asdf.AsdfFile;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Arrays;

import static edu.caltech.ipac.firefly.core.FileAnalysisReport.Type.Image;
import static edu.caltech.ipac.firefly.core.FileAnalysisReport.Type.Table;
import static edu.caltech.ipac.util.asdf.AsdfCommon.AsdfFileInfo;

/**
 * @author Trey Roby
 *
 */
public class AsdfAccess {

    private static final byte[] ASDF_MAGIC = "#ASDF".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] YAML_END = "...".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] BLOCK_MAGIC = {(byte) 0xd3, 'B', 'L', 'K'};

    /**
     * @param text the YAML tree as written in the file, including the ASDF comment lines before it
     * @param truncated true when the tree is longer than the size limit, so the text is only its beginning
     */
    public record AsdfYaml(String text, boolean truncated) {}

    static {
        Asdf.configure((b) ->  {
            File asdfTmp= new File(ServerContext.getTempWorkDir(), "asdf");
            if (!asdfTmp.exists()) asdfTmp.mkdirs();
            b.tempPath(asdfTmp.toPath());
        } );
    }

    public static FileAnalysisReport analyze(File infile, FileAnalysisReport.ReportType type) throws Exception {
        FileAnalysisReport report = new FileAnalysisReport(type, FormatUtil.Format.ASDF.name(), infile.length(), infile.getPath());
        Path path= infile.toPath();
        try (AsdfFile asdfFile = Asdf.open(path)) {
            DataAccessModel model = ModelFactory.get(asdfFile);
            AsdfFileInfo asdfInfo = model.getAsdfFileInfo(asdfFile);
            if (asdfInfo != null) buildReport(asdfFile, model, report, asdfInfo);
            if (report.getParts() == null || report.getParts().isEmpty()) {
                report.setMessage(getNothingToShowMessage(asdfFile));
            }

        } catch (ModelFactory.UnsupportedModelException e) {
            report.setMessage(e.getMessage());
        } catch (Exception e) {
            report.setMessage("Could not read ASDF file: " + (e.getMessage() != null ? e.getMessage() : e.toString()));
        }
        return report;
    }

    private static String getNothingToShowMessage(AsdfFile asdfFile) {
        var wcsList = AsdfDiscovery.discover(asdfFile.getTree()).wcsList();
        if (wcsList.isEmpty()) return "No images or tables found in this ASDF file";
        return "No images or tables found in this ASDF file; it has only WCS: " +
                String.join(", ", wcsList.stream().map(AsdfDiscovery.WcsEntry::path).toList());
    }


    public static void convertAsdfTableToDataGroup(TableParseHandler handler, File file, int tableIdx) throws IOException {
        Path path= file.toPath();
        try (AsdfFile asdfFile = Asdf.open(path)) {
            DataAccessModel model = ModelFactory.get(asdfFile);
            AsdfFileInfo asdfInfo = model.getAsdfFileInfo(asdfFile);
            model.tableToDataGroup(handler,asdfInfo, asdfFile, tableIdx);
        } catch (Exception e) {
            throw new IOException(e.toString(),e);
        } finally {
            handler.endTable(0);
            handler.end();
        }
    }

    public static DataGroup convertAsdfTableToDataGroup(File file, TableServerRequest request, int tableIdx) throws IOException {
        Path path = file.toPath();
        try (AsdfFile asdfFile = Asdf.open(path)) {
            DataAccessModel model = ModelFactory.get(asdfFile);
            AsdfFileInfo asdfInfo = model.getAsdfFileInfo(asdfFile);
            return model.tableToDataGroup(file,asdfFile, asdfInfo,request,tableIdx);
        }
    }

    public static File createFitsFromAsdfFile(File infile) throws FitsException, IOException {
        Path path= infile.toPath();
        try (AsdfFile asdfFile = Asdf.open(path)) {
            DataAccessModel model = ModelFactory.get(asdfFile);
            return model.createFitsFile(asdfFile, infile);
        } catch (RuntimeException e) {
            throw new IOException(e.toString(),e);
        }
    }


    /**
     * Read the YAML tree of an ASDF file, without the binary blocks. This is the file's own text: asdf-java gives only
     * the parsed tree, which loses comments, anchors and the order of the top-level keys.
     * @param file the ASDF file
     * @param maxBytes the most to return; arrays stored inline are part of the YAML, so it can be large
     * @return the YAML text
     * @throws IOException if the file can't be read or is not an ASDF file
     */
    public static AsdfYaml readYaml(File file, int maxBytes) throws IOException {
        byte[] start;
        try (InputStream in = new FileInputStream(file)) {
            start = in.readNBytes(maxBytes + 1);
        }
        if (!startsWithAt(start, 0, ASDF_MAGIC)) throw new IOException("Not an ASDF file");

        int lastLineStart = 0;
        for (int lineStart = 0; lineStart < start.length; lineStart = nextLineStart(start, lineStart)) {
            if (startsWithAt(start, lineStart, BLOCK_MAGIC)) return makeYaml(start, lineStart, false);
            if (isYamlEnd(start, lineStart)) {
                int end = nextLineStart(start, lineStart);
                if (end <= maxBytes) return makeYaml(start, end, false);
            }
            lastLineStart = lineStart;
        }
        if (start.length <= maxBytes) return makeYaml(start, start.length, false);
        // cut at a line start, which also avoids splitting a multibyte character
        return makeYaml(start, lastLineStart > 0 ? lastLineStart : maxBytes, true);
    }

    private static AsdfYaml makeYaml(byte[] bytes, int end, boolean truncated) {
        return new AsdfYaml(new String(bytes, 0, end, StandardCharsets.UTF_8), truncated);
    }

    /** @return whether the line is the YAML document end marker: "..." alone or followed by white space */
    private static boolean isYamlEnd(byte[] bytes, int lineStart) {
        if (!startsWithAt(bytes, lineStart, YAML_END)) return false;
        int next = lineStart + YAML_END.length;
        return next >= bytes.length || Character.isWhitespace(bytes[next]);
    }

    private static int nextLineStart(byte[] bytes, int from) {
        int index = from;
        while (index < bytes.length && bytes[index] != '\n') index++;
        return Math.min(index + 1, bytes.length);
    }

    private static boolean startsWithAt(byte[] bytes, int from, byte[] expected) {
        int to = from + expected.length;
        return to <= bytes.length && Arrays.equals(bytes, from, to, expected, 0, expected.length);
    }

    private static void buildReport(AsdfFile asdfFile, DataAccessModel model, FileAnalysisReport report, AsdfFileInfo asdfInfo) {
        var imageInfo = model.getImageInfo(asdfFile, asdfInfo);
        int index = 0;
        for (AsdfCommon.ImageDetails id : imageInfo) {
            FileAnalysisReport.Part part = new FileAnalysisReport.Part(Image, "asdf image");
            part.setIndex(index++);
            part.setDesc(id.extName() + AsdfCommon.axisDesc(id.axisInfo()));
            part.setDetails(id.dg());
            report.addPart(part);
        }
        for (var table : asdfInfo.tables().entrySet()) {
            FileAnalysisReport.Part part = new FileAnalysisReport.Part(Table, "asdf table");
            part.setIndex(index++);
            var tableDetails = model.getTableDetails(asdfInfo.tablesRootNode(), table.getKey(), table.getValue());
            part.setDesc(table.getKey() + String.format(" (%d cols x %d rows)", tableDetails.col(), tableDetails.row()));
            part.setDetails(tableDetails.detailDG());
            report.addPart(part);
        }
    }
}
