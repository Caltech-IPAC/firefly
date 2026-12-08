/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */

package edu.caltech.ipac.util;

import org.junit.Assert;
import org.junit.Test;

import static edu.caltech.ipac.util.FileUtil.GIG;
import static edu.caltech.ipac.util.FileUtil.K;
import static edu.caltech.ipac.util.FileUtil.MEG;
import static edu.caltech.ipac.util.FileUtil.getKBSizeAsString;
import static edu.caltech.ipac.util.FileUtil.getSizeAsString;

public class FileUtilTest {

    @Test
    public void sizeAsStringInBytes() {
        Assert.assertEquals("0", getSizeAsString(0));
        Assert.assertEquals("0", getSizeAsString(-5));
        Assert.assertEquals("1K", getSizeAsString(100));                    // under 512 bytes is not 0K
        Assert.assertEquals("1K", getSizeAsString(K));                      // was 2K
        Assert.assertEquals("2K", getSizeAsString(2 * K));                  // was 3K
        Assert.assertEquals("527K", getSizeAsString(539277));
        Assert.assertEquals("1.0M", getSizeAsString(MEG - 1));              // was 1024K
        Assert.assertEquals("1.0M", getSizeAsString(MEG));
        Assert.assertEquals("1.6M", getSizeAsString((long)(1.6 * MEG)));
        Assert.assertEquals("2.0M", getSizeAsString((long)(1.96 * MEG)));   // rounded, as in WebUtil.js; was 1.9M
        Assert.assertEquals("2048.0M", getSizeAsString(2 * GIG - 1));       // was 2047.10M
        Assert.assertEquals("2.00G", getSizeAsString(2 * GIG));             // was 2.0G
        Assert.assertEquals("2.05G", getSizeAsString((long)(2.05 * GIG)));  // was 2.5G
        Assert.assertEquals("1536.00G", getSizeAsString(1536 * GIG));
    }

    @Test
    public void sizeAsStringTruncated() {
        Assert.assertEquals("527K", getSizeAsString(539277, true));         // truncate only applies to megs
        Assert.assertEquals("1M", getSizeAsString(MEG - 1, true));          // never 0M
        Assert.assertEquals("1M", getSizeAsString((long)(1.96 * MEG), true));
        Assert.assertEquals("10M", getSizeAsString((long)(10.5 * MEG), true));
        Assert.assertEquals("2.05G", getSizeAsString((long)(2.05 * GIG), true)); // or to gigs
    }

    @Test
    public void kbSizeAsString() {  // a size in KB, as the status page counters use
        Assert.assertEquals("0", getKBSizeAsString(0));
        Assert.assertEquals("1K", getKBSizeAsString(1));
        Assert.assertEquals("500K", getKBSizeAsString(500));                // was 1K
        Assert.assertEquals("1.0M", getKBSizeAsString(1024));
        Assert.assertEquals("1.5M", getKBSizeAsString(1536));
        Assert.assertEquals("3.00G", getKBSizeAsString(3 * MEG));
    }
}
