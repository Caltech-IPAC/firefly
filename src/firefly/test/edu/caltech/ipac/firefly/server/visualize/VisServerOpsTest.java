/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.visualize;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.visualize.Band;
import edu.caltech.ipac.firefly.visualize.CreatorResults;
import edu.caltech.ipac.firefly.visualize.PlotState;
import edu.caltech.ipac.firefly.visualize.WebPlotInitializer;
import edu.caltech.ipac.firefly.visualize.WebPlotRequest;
import edu.caltech.ipac.firefly.visualize.WebPlotResult;
import edu.caltech.ipac.visualize.plot.ImagePt;
import nom.tam.fits.Fits;
import nom.tam.fits.ImageHDU;
import nom.tam.fits.NullDataHDU;
import nom.tam.fits.header.Compression;
import nom.tam.image.compression.hdu.CompressedImageHDU;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.nio.file.Files;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

public class VisServerOpsTest extends ConfigTest {

    @Rule
    public TemporaryFolder tempDir = new TemporaryFolder();

    /** As for an ASDF file: the original isn't FITS, the working file is the FITS file made from it */
    @Test
    public void cropAllImagesUsesWorkingFile() throws Exception {
        File asdfFile = tempDir.newFile("original.asdf");
        Files.writeString(asdfFile.toPath(), "#ASDF 1.0.0\n");
        File workingFile = tempDir.newFile("original---from-asdf.fits");
        writeTwoImageFits(workingFile, 20, 10);

        WebPlotResult result = cropAllImages(asdfFile, workingFile, new ImagePt(2, 2), new ImagePt(8, 6));

        assertTrue(result.userFailReason(), result.success());
        WebPlotInitializer[] plots = ((CreatorResults) result.getResult(WebPlotResult.PLOT_CREATE)).wpInitAry();
        assertEquals(2, plots.length);
        for (WebPlotInitializer plot : plots) {
            assertEquals(6, plot.dataWidth());
            assertEquals(4, plot.dataHeight());
        }
    }

    /** The working file is an uncompressed copy of the original */
    @Test
    public void cropAllImagesCropsCompressedImages() throws Exception {
        File compressedFile = tempDir.newFile("compressed.fits");
        writeTwoCompressedImageFits(compressedFile, 20, 10);
        WebPlotRequest request = WebPlotRequest.makeFilePlotRequest(compressedFile.getAbsolutePath(), 1);
        PlotState state = ImagePlotBuilder.build(Map.of(Band.NO_BAND, request),
                ImagePlotBuilder.MultiImageAction.USE_ALL, null, false).plotInfoAry()[0].state();

        WebPlotResult result = VisServerOps.crop(state, new ImagePt(2, 2), new ImagePt(8, 6), true);

        assertTrue(result.userFailReason(), result.success());
        WebPlotInitializer[] plots = ((CreatorResults) result.getResult(WebPlotResult.PLOT_CREATE)).wpInitAry();
        assertEquals(2, plots.length);
        try (Fits cropFits = new Fits(PlotStateUtil.getWorkingFitsFile(plots[0].plotState()))) {
            for (int hdu = 1; hdu <= 2; hdu++) {
                int[][] pixels = (int[][]) cropFits.getHDU(hdu).getKernel();
                assertEquals(4, pixels.length);
                assertEquals(6, pixels[0].length);
                assertEquals(hdu * 1000 + 2 * 20 + 2, pixels[0][0]); // x=2, y=2 of the uncropped image
            }
        }
    }

    private static WebPlotResult cropAllImages(File originalFile, File workingFile, ImagePt corner1, ImagePt corner2) {
        PlotState state = PlotStateUtil.create(WebPlotRequest.makeFilePlotRequest(originalFile.getAbsolutePath(), 1));
        PlotStateUtil.setOriginalFitsFile(state, originalFile, Band.NO_BAND);
        PlotStateUtil.setWorkingFitsFile(state, workingFile, Band.NO_BAND);
        state.setMultiImageFile(true, Band.NO_BAND);
        return VisServerOps.crop(state, corner1, corner2, true);
    }

    private static void writeTwoImageFits(File fitsFile, int width, int height) throws Exception {
        try (Fits fits = new Fits()) {
            fits.addHDU(new NullDataHDU());
            fits.addHDU(Fits.makeHDU(new float[height][width]));
            fits.addHDU(Fits.makeHDU(new float[height][width]));
            fits.write(fitsFile);
        }
    }

    /** Every pixel holds hdu*1000 + y*width + x */
    private static void writeTwoCompressedImageFits(File fitsFile, int width, int height) throws Exception {
        try (Fits fits = new Fits()) {
            fits.addHDU(new NullDataHDU());
            for (int hdu = 1; hdu <= 2; hdu++) {
                int[][] pixels = new int[height][width];
                for (int y = 0; y < height; y++) {
                    for (int x = 0; x < width; x++) pixels[y][x] = hdu * 1000 + y * width + x;
                }
                CompressedImageHDU compressedHdu = CompressedImageHDU.fromImageHDU((ImageHDU) Fits.makeHDU(pixels), width, 1);
                compressedHdu.setCompressAlgorithm(Compression.ZCMPTYPE_RICE_1);
                compressedHdu.compress();
                fits.addHDU(compressedHdu);
            }
            fits.write(fitsFile);
        }
    }
}
