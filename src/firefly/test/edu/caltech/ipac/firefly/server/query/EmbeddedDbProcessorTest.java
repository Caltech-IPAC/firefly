/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.query;

import edu.caltech.ipac.firefly.ConfigTest;
import edu.caltech.ipac.firefly.data.FileInfo;
import edu.caltech.ipac.firefly.data.TableServerRequest;
import edu.caltech.ipac.firefly.server.db.DbAdapter;
import edu.caltech.ipac.firefly.server.persistence.QueryVOTABLE;
import edu.caltech.ipac.table.DataGroup;
import edu.caltech.ipac.table.DataObject;
import edu.caltech.ipac.table.DataType;
import edu.caltech.ipac.table.TableUtil;
import edu.caltech.ipac.util.FormatUtil;
import org.junit.Assert;
import org.junit.Test;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.UUID;

/**
 * Tests where EmbeddedDbProcessor gets its data from: a cached job file, fetchDataFile, then fetchDataGroup.
 */
public class EmbeddedDbProcessorTest extends ConfigTest {

    private static final String IPAC_TABLE = """
            |ra     |dec    |name |
            |double |double |char |
             10.5    20.25   a
             11.5    21.25   b
            """;

    // a VOTable cut off in the middle of its header
    private static final String TRUNCATED_VOTABLE = """
            <?xml version="1.0" encoding="UTF-8"?>
            <VOTABLE version="1.3" xmlns="http://www.ivoa.net/xml/VOTable/v1.3">
              <RESOURCE type="results">
                <TABLE>
                  <FIELD name="ra" datatype="dou""";

    // a query without results: only meta, no table
    private static final String META_ONLY_VOTABLE = """
            <?xml version="1.0" encoding="UTF-8"?>
            <VOTABLE version="1.3" xmlns="http://www.ivoa.net/xml/VOTable/v1.3">
              <RESOURCE type="results">
                <INFO name="QUERY_STATUS" value="OK"/>
              </RESOURCE>
            </VOTABLE>
            """;

    @Test
    public void fetchDataFile() throws Exception {
        var proc = new StubProcessor();
        proc.dataFile = writeTempFile(IPAC_TABLE, ".tbl");

        DataGroup results = proc.getData(newRequest()).getData();

        verifyRows(results);
        Assert.assertEquals("fetchDataFile calls", 1, proc.fetchDataFileCount);
        Assert.assertEquals("fetchDataGroup calls", 0, proc.fetchDataGroupCount);
    }

    @Test
    public void fetchDataGroup() throws Exception {
        var proc = new StubProcessor();
        proc.dataGroup = makeDataGroup();

        DataGroup results = proc.getData(newRequest()).getData();

        verifyRows(results);
        Assert.assertEquals("fetchDataFile calls", 1, proc.fetchDataFileCount);
        Assert.assertEquals("fetchDataGroup calls", 1, proc.fetchDataGroupCount);
    }

    @Test
    public void getCachedFile() throws Exception {
        var proc = new StubProcessor();
        proc.cachedFile = writeTempFile(IPAC_TABLE, ".tbl");

        DataGroup results = proc.getData(newRequest()).getData();

        verifyRows(results);
        Assert.assertEquals("fetchDataFile calls", 0, proc.fetchDataFileCount);
        Assert.assertEquals("fetchDataGroup calls", 0, proc.fetchDataGroupCount);
    }

    @Test
    public void getCachedFileUnreadable() throws Exception {
        var proc = new StubProcessor();
        proc.cachedFile = writeTempFile(TRUNCATED_VOTABLE, ".xml");
        proc.dataFile = writeTempFile(IPAC_TABLE, ".tbl");

        DataGroup results = proc.getData(newRequest()).getData();

        verifyRows(results);
        Assert.assertEquals("fetchDataFile calls", 1, proc.fetchDataFileCount);
    }

    @Test
    public void createDbFromRequestWithoutData() {
        var proc = new StubProcessor();
        proc.skipIngest = true;

        try {
            proc.getData(newRequest());
            Assert.fail("should have thrown an exception");
        } catch (DataAccessException e) {
            Assert.assertTrue("error mentions no data: " + e, hasMessage(e, "No data was loaded"));
        }
    }

    @Test
    public void writeDataWithoutDb() throws Exception {
        var proc = new StubProcessor();
        proc.dataFile = writeTempFile(IPAC_TABLE, ".tbl");
        TableServerRequest req = newRequest();
        proc.getData(req);
        proc.getDbAdapter(req).close(true);       // e.g. the session's databases were cleaned up

        var out = new ByteArrayOutputStream();
        proc.writeData(out, req, FormatUtil.Format.CSV, TableUtil.Mode.displayed);

        String csv = out.toString();
        Assert.assertTrue("csv has row a: " + csv, csv.contains("10.5") && csv.contains("a"));
        Assert.assertTrue("csv has row b: " + csv, csv.contains("11.5") && csv.contains("b"));
        Assert.assertEquals("fetchDataFile calls", 2, proc.fetchDataFileCount);
    }

    @Test
    public void queryVOTABLEWithoutTable() throws Exception {
        File votable = writeTempFile(META_ONLY_VOTABLE, ".xml");
        var proc = new QueryVOTABLE() {
            @Override
            protected String getQueryString(TableServerRequest req) {
                return votable.toURI().toString();
            }

            // URLDownload only fetches http(s); return the downloaded result directly
            @Override
            protected File fetchDataFile(TableServerRequest req) {
                return votable;
            }
        };

        DataGroup results = proc.getData(newRequest()).getData();

        Assert.assertEquals("rows", 0, results.size());
        Assert.assertNotNull("placeholder column", results.getDataDefintion("empty"));
    }


    /**
     * A processor whose data comes from the fields set by each test.
     */
    private static class StubProcessor extends EmbeddedDbProcessor {
        File cachedFile;
        File dataFile;
        DataGroup dataGroup;
        boolean skipIngest;         // return without creating the data table
        int fetchDataFileCount;
        int fetchDataGroupCount;

        @Override
        protected File getCachedFile(TableServerRequest req) {
            return cachedFile;
        }

        @Override
        protected File fetchDataFile(TableServerRequest req) {
            fetchDataFileCount++;
            return dataFile;
        }

        @Override
        public DataGroup fetchDataGroup(TableServerRequest req) {
            fetchDataGroupCount++;
            return dataGroup;
        }

        @Override
        protected FileInfo ingestDataIntoDb(TableServerRequest req, DbAdapter dbAdapter) throws DataAccessException {
            return skipIngest ? new FileInfo(dbAdapter.getDbFile()) : super.ingestDataIntoDb(req, dbAdapter);
        }

        @Override
        public boolean doLogging() {
            return false;
        }
    }

    /**
     * @return a request with a unique param, so each test gets its own database
     */
    private static TableServerRequest newRequest() {
        TableServerRequest req = new TableServerRequest("EmbeddedDbProcessorTest");
        req.setParam("testId", UUID.randomUUID().toString());
        return req;
    }

    private static File writeTempFile(String content, String ext) throws IOException {
        File file = File.createTempFile("EmbeddedDbProcessorTest-", ext);
        file.deleteOnExit();
        Files.writeString(file.toPath(), content);
        return file;
    }

    private static DataGroup makeDataGroup() {
        var ra = new DataType("ra", Double.class);
        var dec = new DataType("dec", Double.class);
        var name = new DataType("name", String.class);
        var table = new DataGroup("test", new DataType[]{ra, dec, name});
        addRow(table, 10.5, 20.25, "a");
        addRow(table, 11.5, 21.25, "b");
        return table;
    }

    private static void addRow(DataGroup table, double ra, double dec, String name) {
        var row = new DataObject(table);
        row.setDataElement(table.getDataDefintion("ra"), ra);
        row.setDataElement(table.getDataDefintion("dec"), dec);
        row.setDataElement(table.getDataDefintion("name"), name);
        table.add(row);
    }

    private static void verifyRows(DataGroup results) {
        Assert.assertEquals("rows", 2, results.size());
        Assert.assertEquals(10.5, results.get(0).getDouble("ra", Double.NaN), 0.0001);
        Assert.assertEquals("b", results.get(1).getDataElement("name"));
    }

    private static boolean hasMessage(Throwable error, String text) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause.getMessage() != null && cause.getMessage().contains(text)) return true;
        }
        return false;
    }
}
