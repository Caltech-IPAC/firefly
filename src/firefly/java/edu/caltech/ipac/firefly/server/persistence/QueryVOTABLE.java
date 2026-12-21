/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.persistence;

import edu.caltech.ipac.firefly.core.EndUserException;
import edu.caltech.ipac.firefly.data.FileInfo;
import edu.caltech.ipac.firefly.data.TableServerRequest;
import edu.caltech.ipac.firefly.data.table.MetaConst;
import edu.caltech.ipac.firefly.server.db.DbAdapter;
import edu.caltech.ipac.firefly.server.query.DataAccessException;
import edu.caltech.ipac.firefly.server.query.EmbeddedDbProcessor;
import edu.caltech.ipac.firefly.server.util.Logger;
import edu.caltech.ipac.table.DataGroup;
import edu.caltech.ipac.table.DataType;
import edu.caltech.ipac.table.TableMeta;
import edu.caltech.ipac.table.io.VoTableReader;
import edu.caltech.ipac.util.download.FailedRequestException;
import edu.caltech.ipac.util.download.URLDownload;
import edu.caltech.ipac.visualize.plot.CoordinateSys;

import java.io.File;
import java.io.IOException;
import java.net.MalformedURLException;
import java.net.URL;
import java.net.URLConnection;

import static edu.caltech.ipac.firefly.data.TableServerRequest.TBL_INDEX;
import static edu.caltech.ipac.table.TableMeta.DESC_TAG;
import static edu.caltech.ipac.table.TableMeta.makeAttribKey;

/**
 * @author tatianag
 *         $Id: $
 */
public abstract class QueryVOTABLE extends EmbeddedDbProcessor {

    public static final String TITLE_KEY = "title";
    public static final String USE_KEY = "use";

    private static final Logger.LoggerImpl _log = Logger.getLogger();

    @Override
    protected File fetchDataFile(TableServerRequest req) throws DataAccessException {
        return downloadVoTable(req);
    }

    /**
     * Reads the whole table into memory.  Only used by subclasses that need the rows, e.g. NedSearch.
     */
    @Override
    public DataGroup fetchDataGroup(TableServerRequest req) throws DataAccessException {
        try {
            // not fetchDataFile; subclasses that need the rows in memory override it to return null
            DataGroup[] groups = VoTableReader.voToDataGroups(downloadVoTable(req).getAbsolutePath());
            int tblIdx = req.getIntParam(TBL_INDEX, 0);
            return groups.length <= tblIdx ? makeEmptyTable() : groups[tblIdx];
        } catch (IOException e) {
            throw new DataAccessException("query failed", e);
        }
    }

    /**
     * A VOTable may have only meta and no table, e.g. a query without results.  Return an empty table in that case.
     */
    @Override
    protected FileInfo ingestDataIntoDb(TableServerRequest req, DbAdapter dbAdapter) throws DataAccessException {
        try {
            return super.ingestDataIntoDb(req, dbAdapter);
        } catch (DataAccessException.NoTable e) {
            try {
                dbAdapter.initDbFile();     // discard anything from the failed attempt
                return dbAdapter.ingestData(makeDgSupplier(req, this::makeEmptyTable), dbAdapter.getDataTable());
            } catch (IOException ioe) {
                throw new DataAccessException(ioe);
            }
        }
    }

    @Override
    protected void applyExtraMeta(DataGroup dg, TableServerRequest req) {
        super.applyExtraMeta(dg, req);
        String raColAttr = dg.getAttribute("POS_EQ_RA_MAIN");
        String decColAttr = dg.getAttribute("POS_EQ_DEC_MAIN");
        String use = req.getParam(USE_KEY); // tells how the table will be used - DM-6902
        if (raColAttr != null && decColAttr != null) {
            TableMeta.LonLatColumns llc = new TableMeta.LonLatColumns(raColAttr, decColAttr, CoordinateSys.EQ_J2000);
            dg.addAttribute(MetaConst.CENTER_COLUMN, llc.toString());

            if (use != null && use.startsWith("catalog")) {
                dg.addAttribute(MetaConst.CATALOG_OVERLAY_TYPE, "TRUE");
            }
        }

        for (DataType col : dg.getDataDefinitions()) {
            String desc = col.getDesc();
            if (desc != null) {
                dg.addAttribute(makeAttribKey(DESC_TAG, col.getKeyName().toLowerCase()), desc);
            }
        }
    }

    private File downloadVoTable(TableServerRequest req) throws DataAccessException {
        try {
            return getSearchResult(req);
        } catch (IOException | EndUserException e) {
            throw new DataAccessException("query failed - network Error", e);
        } catch (Exception e) {
            throw new DataAccessException("query failed", e);
        }
    }

    private DataGroup makeEmptyTable() {
        return new DataGroup("empty", new DataType[]{new DataType("empty", String.class)});
    }

    protected abstract String getQueryString(TableServerRequest req) throws DataAccessException;

    private File getSearchResult(TableServerRequest req) throws IOException, DataAccessException, EndUserException {
        String urlQuery = getQueryString(req);

        updateJob(ji -> ji.getAux().setJobUrl(urlQuery));

        URL url;
        try {
            url = new URL(urlQuery);
        } catch (MalformedURLException e) {
            _log.error(e, e.toString());
            throw new EndUserException("query failed - bad url: "+urlQuery, e.toString());
        }
        URLConnection conn = null;

        File outFile = createTempFile(req, ".xml");
        try {
            URLDownload.getDataToFile(url, outFile);

        } catch (FailedRequestException e) {
            _log.error(e, e.toString());
            throw new DataAccessException("query failed - network error", e);

        } catch (Exception e) {
            throw new DataAccessException("query failed", e);
        }

        setJobResults(outFile);

        return outFile;
    }
}
