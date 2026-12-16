/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.visualize;

import edu.caltech.ipac.firefly.server.Counters;
import edu.caltech.ipac.firefly.server.ServerContext;
import edu.caltech.ipac.firefly.server.util.Logger;
import edu.caltech.ipac.firefly.visualize.Band;
import edu.caltech.ipac.firefly.visualize.PlotState;
import edu.caltech.ipac.util.FileUtil;
import edu.caltech.ipac.util.download.FailedRequestException;
import edu.caltech.ipac.visualize.plot.ActiveFitsReadGroup;
import edu.caltech.ipac.visualize.plot.plotdata.FitsRead;
import nom.tam.fits.FitsException;

import java.io.File;
import java.io.IOException;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicLong;

/**
 * @author Trey Roby
 */
public class CtxControl {
    private static final String ctxStrRoot=
            String.format("%s-%s-%d",ServerContext.getAppName(), FileUtil.getHostname(), System.currentTimeMillis()%999);
    private static final AtomicLong cnt = new AtomicLong(0);

    public static void confirmFiles(PlotState state) throws FailedRequestException {
        if (state==null) throw new FailedRequestException("state cannot be null");
        if (isFitsFilesMissing(state)) revalidatePlot(state,true); //most of the time the files are there so nothing happens
    }

    /**
     * Get the NO_BAND working FITS file of a standard (non-HiPS) plot
     * @param state the plot state
     * @return the FITS file or null if it could not be confirmed
     */
    public static File getConfirmedWorkingFitsFile(PlotState state) {
        return getConfirmedWorkingFitsFile(state,Band.NO_BAND);
    }

    /**
     * Get the working FITS file of a standard (non-HiPS) plot
     * @param state the plot state
     * @param band the band of the file
     * @return the FITS file or null if it could not be confirmed
     */
    public static File getConfirmedWorkingFitsFile(PlotState state, Band band) {
        try {
            confirmFiles(state);
            return ServerContext.convertToFile(state.getWorkingFitsFileStr(band));
        } catch (FailedRequestException e) {
            Logger.getLogger().warn(e, "could not confirm working FITS file: " + e.getMessage());
            return null;
        }
    }

    /**
     * Get the file a plot was made from, recreating the plot if it was removed from the server.
     * confirmFiles only checks the working files, which are enough for most calls. The original is a different file
     * when the working file was made from it, for example from an ASDF or compressed FITS file, so check it too.
     * <p>
     * The original can be removed while the working file still exists, because the cleanup removes files by
     * modification time and the working file is written again on every read of the original that misses the memory
     * cache, while the original is not touched. For example, a URL image plotted again later: the shared file cache
     * returns the downloaded original as is, and the working file next to it is written again. The original can then
     * be hours or days older than its working file.
     * @param state the plot state. Recreating the plot fetches the files again but does not change the file names, so
     *              this only recovers a file that is fetched to the same place, such as a URL download.
     * @param band the band of the file
     * @return the original file, always readable
     * @throws FailedRequestException if the file is gone and can't be retrieved, for example an old upload
     */
    public static File getConfirmedOriginalFile(PlotState state, Band band) throws FailedRequestException {
        confirmFiles(state);
        if (!isReadable(PlotStateUtil.getOriginalFile(state, band))) revalidatePlot(state, true);
        File originalFile= PlotStateUtil.getOriginalFile(state, band);
        if (!isReadable(originalFile)) throw new FailedRequestException("The original file is not available on the server");
        return originalFile;
    }

    private static boolean isReadable(File file) { return file!=null && file.canRead(); }

    private static boolean isFitsFilesMissing(PlotState state) {
        return state.isThreeColor() ?
                Arrays.stream(state.getBands())
                        .map( b -> !PlotStateUtil.getWorkingFitsFile(state,b).exists())
                        .reduce(false, (prev,fileMissing) -> (prev||fileMissing) ) :
                !PlotStateUtil.getWorkingFitsFile(state).exists();
    }

    public static ActiveFitsReadGroup prepare(PlotState state) throws FailedRequestException {
        if (state==null) throw new FailedRequestException("state cannot be null");
        try {
            return revalidatePlot(state, false);
        } catch (FailedRequestException e) {
            return revalidatePlot(state, true);
        }
    }

    public static void refreshCache(PlotState state) {
        if (state==null) return;
        Arrays.stream(state.getBands())
                .forEach( b -> FitsCacher.refreshCache(PlotStateUtil.getWorkingFitsFile(state, b)));
    }

    public static String makeCtxString() { return ctxStrRoot+"-"+ cnt.incrementAndGet(); }

    private static ActiveFitsReadGroup revalidatePlot(PlotState state, boolean recreate) throws FailedRequestException {
        try {
            if (recreate) {
                Counters.getInstance().incrementVis("Recreate");
                WebPlotFactory.recreate(state);
            }
            return makeActiveCallCtx(state);
        } catch (IOException|FitsException e) {
            if (recreate) Logger.getLogger().warn(e, "prepare failed on re-validate plot: " + e.getMessage());
            throw new FailedRequestException(
                    recreate ? "Could not revalidate plot after recreation" : "Could not revalidate",e);
        }
    }

    private static ActiveFitsReadGroup makeActiveCallCtx(PlotState state) throws FitsException, IOException {
        ActiveFitsReadGroup frGroup= new ActiveFitsReadGroup();
        for(Band b : state.getBands()) {
            File fitsFile= PlotStateUtil.getWorkingFitsFile(state, b);
            int imageIdx= state.getImageIdx(b);
            if (!FitsCacher.isCached(fitsFile)) Counters.getInstance().incrementVis("FITS re-read");
            FitsRead[] fr= FitsCacher.readFits(fitsFile).getFitReadAry();  //read fits file or get from cache
            frGroup.setFitsRead(b, fr[imageIdx]);
        }
        return frGroup;
    }
}