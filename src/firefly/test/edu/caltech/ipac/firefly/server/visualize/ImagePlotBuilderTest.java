/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.visualize;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.visualize.Band;
import edu.caltech.ipac.firefly.visualize.PlotState;
import edu.caltech.ipac.firefly.visualize.WebPlotRequest;
import edu.caltech.ipac.visualize.plot.ImagePt;
import edu.caltech.ipac.visualize.plot.PixelValue;
import nom.tam.fits.Fits;
import nom.tam.fits.NullDataHDU;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.Assert.assertEquals;

public class ImagePlotBuilderTest extends ConfigTest {

    @Rule
    public TemporaryFolder tempDir = new TemporaryFolder();

    private static final int WIDTH = 4;
    private static final int HEIGHT = 3;

    /**
     * A file with 2-D images before, between and after cubes, as in a Roman L2 image converted from ASDF: each plot
     * must read its flux from its own image or plane. Every pixel holds hdu*1000 + plane*100 + y*10 + x.
     */
    @Test
    public void buildGivesEachPlotItsOwnFlux() throws Exception {
        File fitsFile = tempDir.newFile("images_and_cubes.fits");
        writeFits(fitsFile, new int[]{1, 3, 1, 2, 1}); // planes per HDU: 2-D, 3-plane cube, 2-D, 2-plane cube, 2-D

        List<String> expected = List.of(
                "1012.0",                     // HDU 1
                "2012.0", "2112.0", "2212.0", // HDU 2, planes 0-2
                "3012.0",                     // HDU 3
                "4012.0", "4112.0",           // HDU 4, planes 0-1
                "5012.0");                    // HDU 5
        assertEquals(expected, build(fitsFile, new ImagePt(2, 1)));
    }

    /** A file whose only cube has two planes */
    @Test
    public void buildGivesEachPlaneOfTwoPlaneCubeItsOwnFlux() throws Exception {
        File fitsFile = tempDir.newFile("image_and_two_plane_cube.fits");
        writeFits(fitsFile, new int[]{1, 2}); // planes per HDU: 2-D, 2-plane cube

        List<String> expected = List.of(
                "1012.0",            // HDU 1
                "2012.0", "2112.0"); // HDU 2, planes 0-1
        assertEquals(expected, build(fitsFile, new ImagePt(2, 1)));
    }

    /** @return the flux at the point for every plot built from the file, as the mouse readout gets it */
    private static List<String> build(File fitsFile, ImagePt pt) throws Exception {
        WebPlotRequest request = WebPlotRequest.makeFilePlotRequest(fitsFile.getAbsolutePath(), 1);
        var results = ImagePlotBuilder.build(Map.of(Band.NO_BAND, request),
                ImagePlotBuilder.MultiImageAction.USE_ALL, null, false);
        List<String> fluxList = new ArrayList<>();
        for (var plotInfo : results.plotInfoAry()) {
            PlotState state = plotInfo.state();
            // the client sets the HDU number from the plot's header (SPOT_EXT) before asking for flux
            state.get(Band.NO_BAND).setHduNumber(plotInfo.fitsReadGroup().getNoBandFitsRead().getHduNumber());
            PixelValue.Result flux = FluxValueUtil.getFlux(new PlotState[]{state}, pt).getFirst();
            fluxList.add(flux.valueBase10());
        }
        return fluxList;
    }

    /** Writes a primary HDU without data, then one float image HDU per entry: 2-D for 1 plane, a cube otherwise */
    private static void writeFits(File fitsFile, int[] planesPerHdu) throws Exception {
        try (Fits fits = new Fits()) {
            fits.addHDU(new NullDataHDU());
            for (int hdu = 1; hdu <= planesPerHdu.length; hdu++) {
                int planes = planesPerHdu[hdu - 1];
                float[][][] cube = new float[planes][HEIGHT][WIDTH];
                for (int plane = 0; plane < planes; plane++) {
                    for (int y = 0; y < HEIGHT; y++) {
                        for (int x = 0; x < WIDTH; x++) cube[plane][y][x] = hdu * 1000 + plane * 100 + y * 10 + x;
                    }
                }
                fits.addHDU(Fits.makeHDU(planes == 1 ? cube[0] : cube));
            }
            fits.write(fitsFile);
        }
    }
}
