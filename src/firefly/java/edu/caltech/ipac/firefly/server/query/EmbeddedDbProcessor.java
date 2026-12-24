/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.query;

import edu.caltech.ipac.firefly.core.Util;
import edu.caltech.ipac.firefly.core.background.JobManager;
import edu.caltech.ipac.firefly.server.ServCommand;
import edu.caltech.ipac.firefly.server.ServerContext;
import edu.caltech.ipac.firefly.server.db.DuckDbReadable;
import edu.caltech.ipac.firefly.server.db.jdbc.JdbcTemplate;
import edu.caltech.ipac.firefly.server.util.Logger;
import edu.caltech.ipac.table.TableUtil;
import edu.caltech.ipac.table.io.IpacTableWriter;
import edu.caltech.ipac.table.io.RegionTableWriter;
import edu.caltech.ipac.table.io.VoTableWriter;
import edu.caltech.ipac.firefly.data.FileInfo;
import edu.caltech.ipac.firefly.data.ServerRequest;
import edu.caltech.ipac.firefly.data.TableServerRequest;
import edu.caltech.ipac.firefly.data.table.SelectionInfo;
import edu.caltech.ipac.table.TableMeta;
import edu.caltech.ipac.firefly.server.db.DbAdapter;
import edu.caltech.ipac.firefly.server.db.DbDataIngestor;
import edu.caltech.ipac.firefly.server.db.EmbeddedDbUtil;
import edu.caltech.ipac.firefly.server.db.jdbc.JdbcFactory;
import edu.caltech.ipac.firefly.server.util.QueryUtil;
import edu.caltech.ipac.firefly.server.util.StopWatch;
import edu.caltech.ipac.table.DataGroupPart;
import edu.caltech.ipac.table.JsonTableUtil;
import edu.caltech.ipac.util.CollectionUtil;
import edu.caltech.ipac.table.DataGroup;
import edu.caltech.ipac.table.DataType;
import edu.caltech.ipac.util.FormatUtil;
import edu.caltech.ipac.util.StringUtils;
import edu.caltech.ipac.firefly.core.background.Job;
import edu.caltech.ipac.firefly.core.background.JobInfo;
import org.apache.commons.codec.digest.DigestUtils;
import edu.caltech.ipac.firefly.server.db.jdbc.exceptions.NestedRuntimeException;


import jakarta.validation.constraints.NotNull;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static edu.caltech.ipac.firefly.core.Util.Opt.ifNotNull;
import static edu.caltech.ipac.firefly.data.TableServerRequest.TBL_INDEX;
import static edu.caltech.ipac.firefly.data.table.MetaConst.HIGHLIGHTED_ROW;
import static edu.caltech.ipac.firefly.data.table.MetaConst.HIGHLIGHTED_ROW_BY_ROWIDX;
import static edu.caltech.ipac.firefly.server.ServerContext.convertToFile;
import static edu.caltech.ipac.firefly.server.db.DbAdapter.*;
import static edu.caltech.ipac.firefly.server.db.EmbeddedDbUtil.*;
import static edu.caltech.ipac.table.DataGroup.*;
import static edu.caltech.ipac.util.StringUtils.*;

/**
 * NOTE: We're using spring jdbc v2.x.  API changes dramatically in later versions.
 * For v2.x API docs, https://docs.spring.io/spring/docs/2.5.5/javadoc-api/
 *
 * Things to be aware of:
 *
 * - This processor caches its results based on search parameters plus session ID.
 *   To fetch new results, simply quit your browser so a new session ID can be assigned
 *
 * - There are 3 tables generated for each DataGroup; DATA, DATA_DD, and DATA_META.
 *   DATA contains the data, DD contains the column's definitions, and META contains the data's meta information
 *
 * - ROW_IDX and ROW_NUM are added to every DATA table.  use DataGroup.ROW_IDX and DataGroup.ROW_NUM when referencing it.
 *   ROW_IDX is the original row index of the data, starting from 0
 *   ROW_NUM is the natural order of the table, starting from 0
 *   these are used in row-based operations, ie. highlighting, selecting, filtering.
 *
 * - When an operation that changes the results of a table, like filter or sort, a new set of tables
 *   will be created; DATA_[hash_id], DATA_[hash_id]_DD, and DATA_[hash_id]_META.
 *   This is done for a couple of reasons:
 *   1. paging is much faster, since it does not need to re-run the query to get at the results.
 *   2. storing the original ROW_IDX of DATA in relation to the results.
 *   [hash_id] is an MD5 hex of the filter/sort parameters.
 *
 * - All column names must be enclosed in double-quotes(") to avoid reserved keywords clashes.
 *   This applies to inputs used by the database component, ie.  INCL_COLUMNS, FILTERS, SORT_INFO, etc
 */
abstract public class EmbeddedDbProcessor implements SearchProcessor<DataGroupPart>, SearchProcessor.CanGetDataFile,
                                                     SearchProcessor.CanFetchDataGroup, Job.Worker {
    private static final Logger.LoggerImpl logger = Logger.getLogger();
    private static final Util.SynchronizedAccess GET_DATA_CHECKER = new Util.SynchronizedAccess();
    private Job job;

    public void setJob(Job job) {
        this.job = job;
    }

    public Job getJob() {
        return job;
    }

    public String getLabel() { return getJob().getParams().getTableServerRequest().getTblTitle(); }

    public String getSvcId() {
        String svcId = getJob().getParams().getTableServerRequest().getSvcId();
        return isEmpty(svcId) ? Job.Worker.super.getSvcId() : svcId;
    }

    /**
     * Fetches the data for the given search request.  This method should perform a fetch for fresh
     * data.  Caching should not be performed here.
     * Only called when {@link #fetchDataFile} returns null.
     * @param req
     * @return
     * @throws DataAccessException
     */
    public DataGroup fetchDataGroup(TableServerRequest req) throws DataAccessException {
        return null;
    }

    /**
     * Fetches the data for the given search request as a file, which is then streamed into the database
     * without loading it into memory first.  Like fetchDataGroup, it should fetch fresh data.
     * Not to be confused with {@link #getDataFile}, which returns the processed results as a file.
     * @param req the table request
     * @return the source data file, or null (the default) to use fetchDataGroup instead
     * @throws DataAccessException if there is an error fetching the file
     */
    protected File fetchDataFile(TableServerRequest req) throws DataAccessException {
        return null;
    }

    /**
     * @param req the table request
     * @return the format of the file returned by fetchDataFile, or null (the default) to detect it from the file
     */
    protected FormatUtil.Format getDataFileFormat(TableServerRequest req) {
        return null;
    }

    /**
     * returns the DbAdapter for the given request.
     * This implementation returns a file based on sessionId + search parameters
     * @param treq
     * @return
     */
    public DbAdapter getDbAdapter(TableServerRequest treq) {
        String reqId = treq.getRequestId();
        String hash = DigestUtils.md5Hex(getUniqueID(treq));
        DbFileCreator dbFileCreator = (ext) -> new File(QueryUtil.getSessDir(treq), "%s_%s.%s".formatted(reqId, hash, ext));
        return DbAdapter.getAdapter(treq, dbFileCreator);
    }

    public DataGroupPart getData(ServerRequest request) throws DataAccessException {
        TableServerRequest treq = (TableServerRequest) request;

        // make sure multiple requests for the same data waits for the first one to create before accessing.
        String uniqueID = this.getUniqueID(request);
        var locked = GET_DATA_CHECKER.lock(uniqueID);
        try {
            var dbAdapter = getDbAdapter(treq);
            if (job != null && !job.getWorker().isSelfManaged()) {
                sendJobUpdate(ji -> ji.getAux().setProgress( new JobInfo.Progress("fetching data...")));
            }

            DataGroupPart results;
            try {
                ensureDbExists(treq, dbAdapter);

                StopWatch.getInstance().start("getDataset: " + request.getRequestId());
                results = getResultSet(treq, dbAdapter);
                int totalRows = results.getRowCount();
                sendJobUpdate(ji -> ji.getAux().setProgress( new JobInfo.Progress("%,d rows found".formatted(totalRows))));
            } catch (Exception e) {
                // table data exists; but, bad grammar when querying for the resultset.
                // should return table meta info + error message
                // limit 0 does not work with oracle-like syntax
                if (dbAdapter.hasTable(dbAdapter.getDataTable())) {
                    DataGroup dg = dbAdapter.getHeaders(dbAdapter.getDataTable());
                    results = EmbeddedDbUtil.toDataGroupPart(dg, treq);
                    DataAccessException dax = dbAdapter.handleSqlExp("", e);
                    // prefer the message describing the cause; some exceptions, e.g. Aborted, have no cause
                    String error = dax.getCause() != null ? dax.getCause().getMessage() : dax.getMessage();
                    results.setErrorMsg(error);
                    sendJobUpdate(ji -> {
                        ji.setPhase(JobInfo.Phase.ERROR);
                        ji.setErrorSummary( new JobInfo.ErrorSummary(error));       // because an error table is returned
                    });
                } else {
                    throw e;
                }
            }
            StopWatch.getInstance().stop("getDataset: " + request.getRequestId()).printLog("getDataset: " + request.getRequestId());

            // ensure all meta are collected and set accordingly
            TableUtil.consumeColumnMeta(results.getData(), treq);
            results.getData().getTableMeta().setAttribute(DataGroupPart.LOADING_STATUS, DataGroupPart.State.COMPLETED.name());

            return results;
        } catch (Exception e) {
            logger.error(e);
            throw e;
        } finally {
            locked.unlock();
        }
    }

    /**
     * Creates the database for this request if it does not exist; e.g. a new request, or one whose database was cleaned up.
     * Waits for another thread already creating the same database.
     * @param treq the table request
     * @param dbAdapter the database for this request
     * @throws DataAccessException if the database cannot be created
     */
    protected void ensureDbExists(TableServerRequest treq, DbAdapter dbAdapter) throws DataAccessException {
        var locked = GET_DATA_CHECKER.lock(getUniqueID(treq));      // reentrant; getData already holds it
        try {
            if (!dbAdapter.hasTable(dbAdapter.getDataTable())) {
                StopWatch.getInstance().start("createDbFile: " + treq.getRequestId());
                createDbFromRequest(treq, dbAdapter);
                StopWatch.getInstance().stop("createDbFile: " + treq.getRequestId()).printLog("createDbFile: " + treq.getRequestId());
            }
        } finally {
            locked.unlock();
        }
    }

    protected void createDbFromRequest(TableServerRequest treq, DbAdapter dbAdapter) throws DataAccessException {
        try {
            ingestDataIntoDb(treq, dbAdapter);
            if (!dbAdapter.hasTable(dbAdapter.getDataTable())) {
                throw new DataAccessException("No data was loaded for request: " + treq.getRequestId());
            }
            int totalRows = JdbcFactory.getTemplate(dbAdapter.getDbInstance()).queryForInt("Select count(*) from " + dbAdapter.getDataTable());
            var headers = dbAdapter.getHeaders(dbAdapter.getDataTable());
            if (doLogging()) {
                SearchProcessor.logStats(treq.getRequestId(), totalRows, 0, false, getDescResolver().getDesc(treq));
            }
            // check for values that can be enumerated
            if (headers.getDataDefinitions().length > 100) {
                enumeratedValuesCheckBG(dbAdapter, new DataGroupPart(headers, 0, totalRows), treq);
            } else {
                enumeratedValuesCheck(dbAdapter, new DataGroupPart(headers, 0, totalRows), treq);
            }
        } catch (Exception e) {
            logger.error(e);
            dbAdapter.close(true);
            throw dbAdapter.handleSqlExp("", e);
        }
        EmbeddedDbUtil.setDbMetaInfo(treq, dbAdapter);
    }

    /**
     * Fetches the data for the given search request, then save it into a database
     * The database should contains at least 3 named tables: DATA, DD, and META
     * DATA table contains the data
     * DD table contains definition of the columns, including name, label, format, etc
     * META table contains meta information taken from the table.
     * <p>
     * The data comes from the first of: a file cached by a previously submitted job, fetchDataFile, then fetchDataGroup.
     * A file is streamed into the database; a DataGroup is loaded into memory first.
     *
     * @param req       search request
     * @param dbAdapter
     * @throws DataAccessException
     */
    protected FileInfo ingestDataIntoDb(TableServerRequest req, DbAdapter dbAdapter) throws DataAccessException {

        try {
            dbAdapter.initDbFile();
            StopWatch.getInstance().start("ingestDataIntoDb: " + req.getRequestId());

            int tblIdx = req.getIntParam(TBL_INDEX, 0);
            FileInfo finfo = null;
            File cachedFile = getCachedFile(req);
            if (cachedFile != null) {
                try {
                    // the cached job result is what fetchDataFile returned earlier, e.g. IpacTableFromSource
                    finfo = DbDataIngestor.ingestData(req, dbAdapter, (dg) -> applyExtraMeta(dg, req), cachedFile, tblIdx, getDataFileFormat(req));
                } catch (Exception e) {
                    logger.warn(e, "Unable to ingest cached job result; fetching from source instead: " + cachedFile);
                    dbAdapter.initDbFile();     // discard any partially ingested data
                }
            }
            if (finfo == null) {
                File dataFile = fetchDataFile(req);
                if (dataFile != null) {
                    finfo = DbDataIngestor.ingestData(req, dbAdapter, (dg) -> applyExtraMeta(dg, req), dataFile, tblIdx, getDataFileFormat(req));
                } else {
                    // dataSupplier is passed in.  the adapter decides if fetch is needed.
                    finfo = dbAdapter.ingestData(makeDgSupplier(req, () -> fetchDataGroup(req)), dbAdapter.getDataTable());
                }
            }

            StopWatch.getInstance().stop("ingestDataIntoDb: " + req.getRequestId()).printLog("ingestDataIntoDb: " + req.getRequestId());
            return finfo;
        } catch (IOException ex) {
            logger.error(ex,"Failed to ingest data into the database:" + req.getRequestId());
            throw new DataAccessException(ex);
        }
    }

    /**
     * This allows the processor to ingest data from a previously submitted job.
     * The file is ingested as is, with only {@link #applyExtraMeta} applied.  A processor that changes the data
     * after reading it, e.g. adds columns in fetchDataGroup, should override this to return null.
     * @param req  the request to fetch data from
     * @return the job's result file, if it is a readable file on this server; otherwise null
     */
    protected File getCachedFile(TableServerRequest req) {
        if (isEmpty(req.getJobId())) return null;

        List<JobInfo.Result> results = ifNotNull(JobManager.getJobInfo(req.getJobId()))
                                       .get(JobInfo::getResults);
        if (results == null || results.isEmpty()) return null;

        String href = results.getFirst().href();
        if (isEmpty(href)) return null;
        File file = convertToFile(href);
        return file != null && file.isFile() && file.canRead() ? file : null;        // if not a readable file, then ignore.
    }

    protected DataGroupSupplier makeDgSupplier(TableServerRequest req, DataGroupSupplier getter) throws DataAccessException {
        return () -> {
            StopWatch.getInstance().start("fetchDataGroup: " + req.getRequestId());
            DataGroup dg = getter.get();
            StopWatch.getInstance().stop("fetchDataGroup: " + req.getRequestId()).printLog("fetchDataGroup: " + req.getRequestId());
            if (dg == null) throw new DataAccessException("Failed to retrieve data");

            sendJobUpdate(v -> v.getAux().setProgress( new JobInfo.Progress(dg.size() + " rows of data found")));

            applyExtraMeta(dg, req);
            return dg;
        };
    }

    protected void applyExtraMeta(DataGroup dg, TableServerRequest req) {
        prepareTableMeta(dg.getTableMeta(), Arrays.asList(dg.getDataDefinitions()), req);
        TableUtil.consumeColumnMeta(dg, null);      // META-INFO in the request should only be pass-along and not persist.
    }

    public File getDataFile(TableServerRequest request) throws DataAccessException {
        TableServerRequest cr = (TableServerRequest) request.cloneRequest();
        cr.setPageSize(Integer.MAX_VALUE);
        DataGroupPart results = getData(cr);
        try {
            File ipacTable = createTempFile(cr, ".tbl");
            IpacTableWriter.save(ipacTable, results.getData());
            return ipacTable;
        } catch (IOException e) {
            throw new DataAccessException(e);
        }
    }

    public FileInfo writeData(OutputStream out, ServerRequest request, FormatUtil.Format format, TableUtil.Mode mode) throws DataAccessException {
        try {
            TableServerRequest treq = (TableServerRequest) request;
            var dbAdapter =  getDbAdapter(treq);
            ensureDbExists(treq, dbAdapter);        // the paths below query the database directly
            if (mode.equals(TableUtil.Mode.original)) {
                treq = (TableServerRequest) treq.cloneRequest();
                treq.keepBaseParamOnly();
                DataGroup table = dbAdapter.getHeaders(dbAdapter.getDataTable());  // just the headers.
                String[] cols = Arrays.stream(table.getDataDefinitions())
                                .filter(c -> c.getDerivedFrom() == null                                     // remove derived columns
                                             && !CollectionUtil.exists(c.getKeyName(), ROW_IDX, ROW_NUM, HEALPIX_IDX))   // remove system added columns
                                .map(dt -> "\"" + dt.getKeyName() + "\"")
                                .toArray(String[]::new);
                treq.setInclColumns(cols);
            }
            switch(format) {
                case CSV:
                    new DuckDbReadable.Csv(dbAdapter.getDbFile()).export(treq, out);
                    return new FileInfo(dbAdapter.getDbFile());
                case TSV:
                    new DuckDbReadable.Tsv(dbAdapter.getDbFile()).export(treq, out);
                    return new FileInfo(dbAdapter.getDbFile());
                case PARQUET:
                    new DuckDbReadable.Parquet(dbAdapter.getDbFile()).export(treq, out);
                    return new FileInfo(dbAdapter.getDbFile());
            }

            DataGroupPart page = getData(treq);
            switch(format) {
                case REGION:
                    RegionTableWriter.write(new OutputStreamWriter(out), page.getData(),
                            request.getParam("center_cols"), request.getParam("center_cols_csys"));
                    break;
                case VO_TABLE_TABLEDATA:
                case VO_TABLE_BINARY:
                case VO_TABLE_BINARY2:
                case VO_TABLE_FITS:
                    VoTableWriter.save(out, page.getData(), format);
                    break;
                default:
                    IpacTableWriter.save(out, page.getData());
            }
            // this is not accurate information if used to determine exactly what was written to output stream.
            // dbFile is the database file which contains the whole search results.  What get written to the output
            // stream is based on the given request.
            return new FileInfo(dbAdapter.getDbFile());
        } catch (Exception e) {
            throw new DataAccessException(e);
        }
    }

    public String getUniqueID(ServerRequest request) {
        return EmbeddedDbUtil.getUniqueID((TableServerRequest) request);
    }

    public void prepareTableMeta(TableMeta defaults, List<DataType> columns, ServerRequest request) {
        // This is part of the older api.  Opportunity for SearchProcessor to add additonal TaIn the new API, you should update these info directly in fetchDataGroup().
    }

    public QueryDescResolver getDescResolver() {
        return new QueryDescResolver.StatsLogResolver();
    }

    protected File createTempFile(TableServerRequest request, String fileExt) throws IOException {
        return File.createTempFile(request.getRequestId(), fileExt, QueryUtil.getTempDir(request));
    }

    /**
     * In this implementation, this flag is not used.  It will only fetch new data when local data(database) does not exist.
     * The frequency and amount of caching depend on #getUniqueID and cleanup schedule.
     */
    public boolean doCache() {return false;}
    public void onComplete(ServerRequest request, DataGroupPart results) throws DataAccessException {}
    public boolean doLogging() {return true;}

    /**
     * returns the table name for this request. 
     */
    @NotNull
    public String getResultSetID(TableServerRequest treq) {
        String id = StringUtils.toString(treq.getResultSetParam(), "|");
        String rsid =  MAIN_DATA_TBL + (isEmpty(id) ? "" : "_" + DigestUtils.md5Hex(id));
        return rsid.toUpperCase();
    }

    protected DataGroupPart getResultSet(TableServerRequest treq, DbAdapter dbAdapter) throws DataAccessException {

        String rowIdx = "\"" + DataGroup.ROW_IDX + "\"";
        String rowNum = "\"" + DataGroup.ROW_NUM + "\"";

        String resultSetID = getResultSetID(treq);

        if (!dbAdapter.hasTable(resultSetID)) {
            // does not exist; create table from original 'data' table
            dbAdapter.createTempResults(treq, resultSetID);
        }

        // resultSetID is a table created with sort and filter in consideration.  no need to re-apply.
        TableServerRequest nreq = (TableServerRequest) treq.cloneRequest();
        nreq.setFilters(null);
        nreq.setSqlFilter(null);
        nreq.setSortInfo(null);
        nreq.setInclColumns();

//        if (isEmpty(treq.getInclColumns())) {
//            nreq.setInclColumns();
//        } else {
//            List<String> requestedCols = StringUtils.asList(treq.getInclColumns(), ",");
////            List<String> cols = dbAdapter.getColumnNames(resultSetID, "\"");
//
//            // only return these columns if requested
//            if (!requestedCols.contains(rowIdx)) requestedCols.remove(rowIdx);
//            if (!requestedCols.contains(rowNum)) requestedCols.remove(rowNum);
//
//            nreq.setInclColumns(requestedCols.toArray(new String[0]));
//        }

        // handle highlightedRow request if present
        // meta can be HIGHLIGHTED_ROW or HIGHLIGHTED_ROW_BY_ROWIDX
        // if this row exists in the new table, fetch the page where this row is at, and set highlightedRow to it.
        // Otherwise, return as requested.
        int highlightedRow = handleHighlighedRowRequest(treq, nreq, dbAdapter, resultSetID);

        DataGroupPart page = dbAdapter.execRequestQuery(nreq, resultSetID);
        page.getData().setHighlightedRow(highlightedRow);

        // handle selectInfo
        // selectInfo is sent to the server as Request.META_INFO.selectInfo
        // it will be moved into TableModel.selectInfo
        SelectionInfo selectInfo = getSelectInfoForThisResultSet(treq, dbAdapter, resultSetID, page.getRowCount());
        treq.setSelectInfo(selectInfo);

        // save information needed to recreate this resultset
        treq.setMeta(TableMeta.RESULTSET_REQ, makeResultSetReqStr(treq));
        treq.setMeta(TableMeta.RESULTSET_ID, resultSetID);

        return page;
    }

    // use HIGHLIGHTED_ROW_BY_ROWIDX if exists then check HIGHLIGHTED_ROW
    private int handleHighlighedRowRequest(TableServerRequest treq, TableServerRequest nreq, DbAdapter dbAdapter, String resultSetID) {
        int highlightedRow = StringUtils.getInt(treq.getOption(HIGHLIGHTED_ROW), -1);
        int hlRowByRowIdx = StringUtils.getInt(treq.getOption(HIGHLIGHTED_ROW_BY_ROWIDX), -1);
        if (hlRowByRowIdx >= 0) {
            try {
                highlightedRow =  JdbcFactory.getTemplate(dbAdapter.getDbInstance())
                        .queryForInt(String.format("select row_num from %s where ROW_IDX = %d", resultSetID, hlRowByRowIdx));
            } catch (Exception e) {
                // row does not exist in new resultset; reset highlightedRow.
                highlightedRow = 0;
            }
        }
        if (highlightedRow >= 0) {
            // based on highlightedRow, update startIdx
            int currentPage = (int) (Math.floor(highlightedRow / nreq.getPageSize()) + 1);
            int startIdx = (currentPage-1) * nreq.getPageSize();
            nreq.setStartIndex(startIdx);
            treq.setStartIndex(startIdx);
        }
        return highlightedRow;
    }

    private String makeResultSetReqStr(TableServerRequest treq) {
        // only keep state one deep.
        TableServerRequest savedRequest = (TableServerRequest) treq.cloneRequest();
        Map<String, String> meta = savedRequest.getMeta();
        if (meta != null) {
            meta.remove(TableMeta.RESULTSET_REQ);
            meta.remove(TableMeta.RESULTSET_ID);
        }
        savedRequest.setSelectInfo(null);
        return JsonTableUtil.toJsonTableRequest(savedRequest).toString();
    }

    public boolean isSecurityAware() { return false; }

    public void addOrUpdateColumn(TableServerRequest tsr, DataType dtype, String expression, String editColName, String preset) throws DataAccessException {
        DbAdapter dbAdapter = getDbAdapter(tsr);
        // ensure resultSetID table exists
        TableServerRequest cr = (TableServerRequest) tsr.cloneRequest();
        cr.setPageSize(1);
        getResultSet(cr, dbAdapter);

        String resultSetID = getResultSetID(tsr);
        SelectionInfo si = tsr.getSelectInfo();
        if (isEmpty(editColName)) {
            EmbeddedDbUtil.addColumn(dbAdapter, dtype, expression, preset, resultSetID, si);
        } else {
            EmbeddedDbUtil.updateColumn(dbAdapter, dtype, expression, editColName, preset, resultSetID, si);
        }
    }

    public void deleteColumn(TableServerRequest tsr, String cname) {
        DbAdapter dbAdapter= getDbAdapter(tsr);
        EmbeddedDbUtil.deleteColumn(dbAdapter, cname);
    }

//====================================================================
//
//====================================================================

    private String ensurePrevResultSetIfExists(TableServerRequest treq, DbAdapter dbAdapter, String prevResultSetID) {
        if (!dbAdapter.hasTable(prevResultSetID)) {
            // does not exist; create table from original 'data' table
            prevResultSetID = dbAdapter.getDataTable();      // if fail to create the previous resultset, use data.
            String resultSetRequest = treq.getMeta().get(TableMeta.RESULTSET_REQ);
            if (!isEmpty(resultSetRequest)) {
                try {
                    TableServerRequest req = QueryUtil.convertToServerRequest(resultSetRequest);
                    DataGroupPart page = getResultSet(req, dbAdapter);
                    prevResultSetID = page.getData().getAttribute(TableMeta.RESULTSET_ID);
                } catch (DataAccessException e1) {
                    // problem recreating previous
                }
            }
        }
        return prevResultSetID;
    }

    private SelectionInfo getSelectInfoForThisResultSet(TableServerRequest treq, DbAdapter dbAdapter, String forTable, int rowCnt) {

        SelectionInfo selectInfo = treq.getSelectInfo();
        if (selectInfo == null) {
            selectInfo = new SelectionInfo(false, null, rowCnt);
        }

        String prevResultSetID = treq.getMeta(TableMeta.RESULTSET_ID);             // the previous resultset ID
        prevResultSetID = isEmpty(prevResultSetID) ? dbAdapter.getDataTable() : prevResultSetID;

        if ( selectInfo.getSelectedCount() > 0 && !String.valueOf(prevResultSetID).equals(String.valueOf(forTable)) ) {
            // there were row(s) selected from previous resultset; make sure selectInfo is remapped to new resultset
            prevResultSetID = ensurePrevResultSetIfExists(treq, dbAdapter, prevResultSetID);

            String rowNums = StringUtils.toString(selectInfo.getSelected());
            JdbcTemplate jdbc = JdbcFactory.getTemplate(dbAdapter.getDbInstance());
            String origRowIds = String.format("Select ROW_IDX from %s where ROW_NUM in (%s)", prevResultSetID, rowNums);

            List<Integer> newRowNums = new ArrayList<>();
            try {
                newRowNums = jdbc.query(String.format("Select ROW_NUM from %s where ROW_IDX in (%s)", forTable, origRowIds), (rs, idx) -> rs.getInt(1));
            } catch (Exception ex) {
                // unable to collect previous select info.  we'll treat it
            }
            selectInfo = newRowNums.size() == rowCnt ? new SelectionInfo(true, null, rowCnt) : new SelectionInfo(false, newRowNums, rowCnt);
        }
        selectInfo.setRowCount(rowCnt);
        return selectInfo;
    }

    /**
     * Records the files as the job's results.  When the table is loaded again from the job, the first file is ingested
     * in place of a fresh fetch; see {@link #getCachedFile}.
     */
    protected void setJobResults(File... files) {
        if (files == null || files.length == 0) return;
        updateJob(ji -> {
            ji.setResults(new ArrayList<>());
            Arrays.stream(files)
                    .filter(f -> f != null && f.isFile() && f.canRead())
                    .forEach(file -> {
                        FormatUtil.MimeDesc mimeDesc = FormatUtil.getMimeType(file);
                        ji.addResult(new JobInfo.Result("result", ServerContext.replaceWithPrefix(file), mimeDesc.mime(), String.valueOf(file.length())));
                    });
        });
    }

    private static String retrieveMsgFromError(Exception e, TableServerRequest treq, DbAdapter dbAdapter) {

        if (e.getCause() instanceof SQLException) {
            var x = dbAdapter.handleSqlExp("Invalid statement", e);
            return "%s: %s".formatted(x.getMessage(), x.getCause().getMessage());
        }

        if (e instanceof NestedRuntimeException) {
            List<String> possibleErrors = new ArrayList<>();
            NestedRuntimeException ex = (NestedRuntimeException) e;

            TableServerRequest prevReq = QueryUtil.convertToServerRequest(treq.getMeta().get(TableMeta.RESULTSET_REQ));
            if (treq.getInclColumns() != null && !areEqual(treq.getInclColumns(), prevReq.getInclColumns())) {
                possibleErrors.add(treq.getInclColumns());
            }
            List<String> diff = CollectionUtil.diff(treq.getFilters(), prevReq.getFilters(), false);
            if (diff != null && diff.size() > 0) {
                possibleErrors.addAll(diff);
            }
            if (treq.getSortInfo() != null && !treq.getSortInfo().equals(prevReq.getSortInfo())) {
                possibleErrors.add(treq.getSortInfo().toString());
            }

            if (ex.getRootCause() != null ) {
                String msg = ex.getRootCause().getMessage();
                if (msg != null) {
                    if (msg.toLowerCase().contains("data exception:")) {
                        return msg;
                    }

                    if (msg.toLowerCase().contains(" cast")) {
                        return "Data type mismatch: " + StringUtils.toString(possibleErrors, "\n");
                    }

                    if (msg.toLowerCase().contains("unexpected token:")) {
                        return CollectionUtil.get(msg.split("required:"), 0, "").trim() +
                                ":" + StringUtils.toString(possibleErrors, "\n");
                    }
                }
            }

            return "Invalid statement: " + StringUtils.toString(possibleErrors, "\n");
        }
        String[] errorCause = ServCommand.getErrorCause(e);
        return errorCause[0] + (errorCause[1] != null ? ": " + errorCause[1] : "");
        // TODO: ServCommand returns separate strings for 'error' and 'cause'.  This is then converted to JSON and passed along as javascript Error.
        // This function however will only return a single string.  It's too much work to separate them in this current task.
        // I will use the format 'error:cause' as a way to transport these messages.
    }

}

