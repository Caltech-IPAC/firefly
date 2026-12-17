/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.visualize;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.visualize.Band;
import edu.caltech.ipac.firefly.visualize.PlotState;
import edu.caltech.ipac.firefly.visualize.WebPlotRequest;
import edu.caltech.ipac.util.download.FailedRequestException;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.File;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

public class CtxControlTest extends ConfigTest {

    @Rule
    public TemporaryFolder tempDir = new TemporaryFolder();

    @Test
    public void getConfirmedOriginalFileGivesExistingFile() throws Exception {
        File originalFile = tempDir.newFile("original.asdf");
        File requestedFile = tempDir.newFile("requested.asdf");

        assertEquals(originalFile, getConfirmedOriginalFile(originalFile, requestedFile));
    }

    @Test
    public void getConfirmedOriginalFileRetrievesRemovedFile() throws Exception {
        File removedFile = new File(tempDir.getRoot(), "removed.asdf");
        File requestedFile = tempDir.newFile("requested.asdf");

        assertEquals(requestedFile, getConfirmedOriginalFile(removedFile, requestedFile));
    }

    @Test
    public void getConfirmedOriginalFileFailsWhenFileCannotBeRetrieved() {
        File removedFile = new File(tempDir.getRoot(), "removed.asdf");

        assertThrows(FailedRequestException.class, () -> getConfirmedOriginalFile(removedFile, removedFile));
    }

    private static File getConfirmedOriginalFile(File originalFile, File requestedFile) throws Exception {
        PlotState state = PlotStateUtil.create(WebPlotRequest.makeFilePlotRequest(requestedFile.getAbsolutePath(), 1));
        PlotStateUtil.setOriginalFitsFile(state, originalFile, Band.NO_BAND);
        return CtxControl.getConfirmedOriginalFile(state, Band.NO_BAND);
    }
}
