/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.visualize;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.util.FileLoader;
import edu.caltech.ipac.firefly.visualize.Band;
import edu.caltech.ipac.firefly.visualize.CreatorResults;
import edu.caltech.ipac.firefly.visualize.PlotState;
import edu.caltech.ipac.firefly.visualize.WebPlotInitializer;
import edu.caltech.ipac.firefly.visualize.WebPlotRequest;
import edu.caltech.ipac.firefly.visualize.WebPlotResult;
import edu.caltech.ipac.util.asdf.AsdfDiscoveryTest;
import edu.caltech.ipac.visualize.plot.ImagePt;
import nom.tam.fits.Fits;
import nom.tam.fits.ImageHDU;
import nom.tam.fits.NullDataHDU;
import nom.tam.fits.header.Compression;
import nom.tam.image.compression.hdu.CompressedImageHDU;
import nom.tam.util.ArrayFuncs;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import java.util.Map;
import java.util.Objects;

import static org.junit.Assert.assertArrayEquals;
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

    /** An ASDF image is loaded by its number in the ASDF file, one less than its HDU number in the converted file */
    @Test
    public void cropSingleAsdfImage() throws Exception {
        File asdfFile = tempDir.newFile("two_images.asdf"); // copied, because the converted file is written next to it
        File testFile = Objects.requireNonNull(FileLoader.resolveFile(AsdfDiscoveryTest.class, "generic_same_subtree.asdf"));
        Files.copy(testFile.toPath(), asdfFile.toPath(), StandardCopyOption.REPLACE_EXISTING);

        for (int asdfImage = 0; asdfImage <= 1; asdfImage++) {
            WebPlotRequest request = WebPlotRequest.makeFilePlotRequest(asdfFile.getAbsolutePath(), 1);
            request.setMultiImageExts(asdfImage + "");
            PlotState[] states = makeStates(request, ImagePlotBuilder.MultiImageAction.USE_EXTS);
            assertEquals(1, states.length);

            WebPlotResult result = VisServerOps.crop(states[0], new ImagePt(2, 1), new ImagePt(8, 5), false);

            float[][] expected = new float[4][];
            float[][] uncropped = readPixels(PlotStateUtil.getWorkingFitsFile(states[0]), asdfImage + 1);
            for (int y = 0; y < 4; y++) expected[y] = Arrays.copyOfRange(uncropped[y + 1], 2, 8);
            assertArrayEquals(expected, readPixels(getCropFile(result), 0));
        }
    }

    /** Every plane of the cube is a plot, so the image after it has index 3 but is in HDU 2 */
    @Test
    public void cropOneImageAfterCube() throws Exception {
        File fitsFile = tempDir.newFile("cube_then_images.fits");
        try (Fits fits = new Fits()) {
            fits.addHDU(new NullDataHDU());
            fits.addHDU(Fits.makeHDU(new float[3][10][20]));
            fits.addHDU(Fits.makeHDU(makePixels(20, 10, 2)));
            fits.addHDU(Fits.makeHDU(makePixels(20, 10, 3)));
            fits.write(fitsFile);
        }
        PlotState[] states = makeStates(WebPlotRequest.makeFilePlotRequest(fitsFile.getAbsolutePath(), 1),
                ImagePlotBuilder.MultiImageAction.USE_ALL);
        assertEquals(5, states.length);

        for (int hdu = 2; hdu <= 3; hdu++) {
            WebPlotResult result = VisServerOps.crop(states[hdu + 1], new ImagePt(2, 2), new ImagePt(8, 6), false);
            assertArrayEquals(makePixels(6, 4, hdu), readPixels(getCropFile(result), 0));
        }
    }

    /** The primary HDU has an image, so the image index is the HDU number */
    @Test
    public void cropOneImageWithImageInPrimaryHdu() throws Exception {
        File fitsFile = tempDir.newFile("primary_image.fits");
        try (Fits fits = new Fits()) {
            for (int hdu = 0; hdu <= 1; hdu++) fits.addHDU(Fits.makeHDU(makePixels(20, 10, hdu)));
            fits.write(fitsFile);
        }
        PlotState[] states = makeStates(WebPlotRequest.makeFilePlotRequest(fitsFile.getAbsolutePath(), 1),
                ImagePlotBuilder.MultiImageAction.USE_ALL);

        for (int hdu = 0; hdu <= 1; hdu++) {
            WebPlotResult result = VisServerOps.crop(states[hdu], new ImagePt(2, 2), new ImagePt(8, 6), false);
            assertArrayEquals(makePixels(6, 4, hdu), readPixels(getCropFile(result), 0));
        }
    }

    /** @return the state of every plot made from the request, as the client sends it */
    private static PlotState[] makeStates(WebPlotRequest request, ImagePlotBuilder.MultiImageAction action) throws Exception {
        var plotInfoAry = ImagePlotBuilder.build(Map.of(Band.NO_BAND, request), action, null, false).plotInfoAry();
        return Arrays.stream(plotInfoAry).map(plotInfo -> {
            PlotState state = plotInfo.state();
            // the client sets the HDU number from the plot's header (SPOT_EXT)
            state.get(Band.NO_BAND).setHduNumber(plotInfo.fitsReadGroup().getNoBandFitsRead().getHduNumber());
            return state;
        }).toArray(PlotState[]::new);
    }

    private static File getCropFile(WebPlotResult result) {
        assertTrue(result.userFailReason(), result.success());
        return PlotStateUtil.getWorkingFitsFile(
                ((CreatorResults) result.getResult(WebPlotResult.PLOT_CREATE)).wpInitAry()[0].plotState());
    }

    private static float[][] readPixels(File fitsFile, int hdu) throws Exception {
        try (Fits fits = new Fits(fitsFile)) {
            return (float[][]) ArrayFuncs.convertArray(fits.getHDU(hdu).getKernel(), float.class, true);
        }
    }

    private static float[][] makePixels(int width, int height, float value) {
        float[][] pixels = new float[height][width];
        for (float[] row : pixels) Arrays.fill(row, value);
        return pixels;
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
