/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.visualize;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.visualize.Band;
import edu.caltech.ipac.firefly.visualize.PlotState;
import edu.caltech.ipac.firefly.visualize.WebPlotRequest;
import edu.caltech.ipac.util.download.FailedRequestException;
import nom.tam.fits.Fits;
import nom.tam.fits.ImageHDU;
import nom.tam.fits.NullDataHDU;
import nom.tam.fits.header.Compression;
import nom.tam.image.compression.hdu.CompressedImageHDU;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

public class CtxControlTest extends ConfigTest {

    @Rule
    public TemporaryFolder tempDir = new TemporaryFolder();

    @Test
    public void getConfirmedOriginalFileGivesExistingFile() throws Exception {
        File requestedFile = writeImageFits(tempDir.newFile("requested.fits"));
        PlotState state = makeState(requestedFile);

        assertEquals(requestedFile, CtxControl.getConfirmedOriginalFile(state, Band.NO_BAND));
    }

    /** As for an ASDF file: the working file is still there, so only the original check notices */
    @Test
    public void getConfirmedOriginalFileFailsWhenOnlyOriginalIsRemovedAndCannotBeRetrieved() throws Exception {
        File compressedFile = writeCompressedImageFits(tempDir.newFile("compressed.fits"));
        PlotState state = makeState(compressedFile);
        if (!compressedFile.delete()) throw new IllegalStateException("could not delete " + compressedFile);
        assertTrue(PlotStateUtil.getWorkingFitsFile(state).canRead());

        assertThrows(FailedRequestException.class, () -> CtxControl.getConfirmedOriginalFile(state, Band.NO_BAND));
    }

    /** A state as the server makes it: the original and working files are set by the plot creation */
    private static PlotState makeState(File requestedFile) throws Exception {
        WebPlotRequest request = WebPlotRequest.makeFilePlotRequest(requestedFile.getAbsolutePath(), 1);
        return ImagePlotBuilder.build(Map.of(Band.NO_BAND, request),
                ImagePlotBuilder.MultiImageAction.USE_ALL, null, false).plotInfoAry()[0].state();
    }

    private static File writeImageFits(File fitsFile) throws Exception {
        try (Fits fits = new Fits()) {
            fits.addHDU(Fits.makeHDU(new float[10][20]));
            fits.write(fitsFile);
        }
        return fitsFile;
    }

    private static File writeCompressedImageFits(File fitsFile) throws Exception {
        try (Fits fits = new Fits()) {
            fits.addHDU(new NullDataHDU());
            CompressedImageHDU compressedHdu = CompressedImageHDU.fromImageHDU((ImageHDU) Fits.makeHDU(new int[10][20]), 20, 1);
            compressedHdu.setCompressAlgorithm(Compression.ZCMPTYPE_RICE_1);
            compressedHdu.compress();
            fits.addHDU(compressedHdu);
            fits.write(fitsFile);
        }
        return fitsFile;
    }
}
