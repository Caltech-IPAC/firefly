/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
package edu.caltech.ipac.firefly.server.db;

import edu.caltech.ipac.firefly.core.Util;
import edu.caltech.ipac.firefly.data.ServerEvent;
import edu.caltech.ipac.firefly.data.ServerRequest;
import edu.caltech.ipac.firefly.data.TableServerRequest;
import edu.caltech.ipac.firefly.data.table.SelectionInfo;
import edu.caltech.ipac.firefly.server.ServerContext;
import edu.caltech.ipac.firefly.server.db.jdbc.JdbcFactory;
import edu.caltech.ipac.firefly.server.events.FluxAction;
import edu.caltech.ipac.firefly.server.events.ServerEventManager;
import edu.caltech.ipac.firefly.server.query.DataAccessException;
import edu.caltech.ipac.firefly.server.query.EmbeddedDbProcessor;
import edu.caltech.ipac.firefly.server.query.SearchManager;
import edu.caltech.ipac.firefly.server.query.SearchProcessor;
import edu.caltech.ipac.firefly.server.util.Logger;
import edu.caltech.ipac.firefly.server.util.StopWatch;
import edu.caltech.ipac.table.*;
import edu.caltech.ipac.util.AppProperties;
import edu.caltech.ipac.util.CollectionUtil;
import edu.caltech.ipac.util.StringUtils;
import org.json.simple.JSONObject;
import edu.caltech.ipac.firefly.server.db.jdbc.JdbcTemplate;
import edu.caltech.ipac.firefly.server.db.jdbc.TransactionTemplate;

import jakarta.validation.constraints.NotNull;
import java.sql.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.function.BiConsumer;
import java.util.function.Function;
import java.util.Date;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static edu.caltech.ipac.firefly.core.Util.Try;
import static edu.caltech.ipac.firefly.server.ServerContext.SHORT_TASK_EXEC;
import static edu.caltech.ipac.firefly.data.TableServerRequest.TBL_FILE_PATH;
import static edu.caltech.ipac.firefly.data.TableServerRequest.TBL_FILE_TYPE;
import static edu.caltech.ipac.firefly.server.db.DbAdapter.NULL_TOKEN;
import static edu.caltech.ipac.firefly.server.db.DbAdapter.ignoreCols;
import static edu.caltech.ipac.firefly.server.db.DbInstance.USE_REAL_AS_DOUBLE;
import static edu.caltech.ipac.table.DataGroup.ROW_IDX;
import static edu.caltech.ipac.table.DataGroup.ROW_NUM;
import static edu.caltech.ipac.table.TableMeta.DERIVED_FROM;
import static edu.caltech.ipac.table.TableUtil.fixCname;
import static edu.caltech.ipac.util.StringUtils.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.time.ZoneOffset.UTC;

/**
 *  Using duckdb appender greatly improve performance when ingesting large volume of data.
 *  But, direct BLOB support is not available.  Therefore, we will serialize Java object
 *  into base64 string for storage.
 *
 * @author loi
 * @version $Id: DbInstance.java,v 1.3 2012/03/15 20:35:40 loi Exp $
 */
public class EmbeddedDbUtil {
    private static final Logger.LoggerImpl logger = Logger.getLogger();
    private static final int MAX_COL_ENUM_COUNT = AppProperties.getIntProperty("max.col.enum.count", 32);
    /** reads one DD column out of a ResultSet row; the type-specific getter matters, ie. getInt() gives 0 where getObject() gives null */
    interface RsDDReader { Object read(ResultSet rs, String col) throws SQLException; }

    /**
     * Column's info: The DD table schema, read/write logic, and DataType mapping are all derived from it.
     * @param name    the DD column name
     * @param dbType  its SQL type
     * @param get     the value to store, taken from a DataType
     * @param set     applies the stored value to a DataType; null for column-identifying info
     * @param read    pulls the value out of a DD row
     */
    record DdCol(String name, String dbType, Function<DataType,Object> get,
                 BiConsumer<DataType,Object> set, RsDDReader read) {}

    private static DdCol text(String name, int size, Function<DataType,Object> get, BiConsumer<DataType,Object> set) {
        return new DdCol(name, "varchar(%d)".formatted(size), get, set, ResultSet::getString);
    }
    private static String asStr(Object v) { return (String) v; }

    /** every piece of column info the DD carries, in DD column order.  order_index is appended separately; it is
     *  the column's position in the table rather than anything a DataType holds. */
    static final List<DdCol> DD_COLS = List.of(
            text("cname",       64000, DataType::getKeyName,      null),
            text("label",       64000, DataType::getLabel,        (dt,v) -> dt.setLabel(asStr(v))),
            text("type",          255, DataType::getTypeDesc,     (dt,v) -> {
                        dt.setTypeDesc(asStr(v));
                        dt.setDataType(DataType.descToType(asStr(v), dt.getDataType()));   // if desc is unknown, keep the type we already have
                    }),
            text("units",         255, DataType::getUnits,        (dt,v) -> dt.setUnits(asStr(v))),
            text("null_str",      255, DataType::getNullString,   (dt,v) -> dt.setNullString(asStr(v))),
            text("format",        255, DataType::getFormat,       (dt,v) -> dt.setFormat(asStr(v))),
            text("fmtDisp",     64000, DataType::getFmtDisp,      (dt,v) -> dt.setFmtDisp(asStr(v))),
            new DdCol("width",     "int", DataType::getWidth,
                    (dt,v) -> dt.setWidth((Integer) v), ResultSet::getInt),
            text("visibility",    255, dt -> dt.getVisibility().name(),
                    (dt,v) -> dt.setVisibility(DataType.Visibility.valueOf(asStr(v)))),
            new DdCol("sortable",   "boolean", DataType::isSortable,
                    (dt,v) -> dt.setSortable((Boolean) v), ResultSet::getBoolean),
            new DdCol("filterable", "boolean", DataType::isFilterable,
                    (dt,v) -> dt.setFilterable((Boolean) v), ResultSet::getBoolean),
            new DdCol("fixed",      "boolean", DataType::isFixed,
                    (dt,v) -> dt.setFixed((Boolean) v), ResultSet::getBoolean),
            text("description", 64000, DataType::getDesc,         (dt,v) -> dt.setDesc(asStr(v))),
            text("enumVals",    64000, DataType::getEnumVals,     (dt,v) -> dt.setEnumVals(asStr(v))),
            text("ID",          64000, DataType::getID,           (dt,v) -> dt.setID(asStr(v))),
            text("precision",   64000, DataType::getPrecision,    (dt,v) -> dt.setPrecision(asStr(v))),
            text("ucd",         64000, DataType::getUCD,          (dt,v) -> dt.setUCD(asStr(v))),
            text("utype",       64000, DataType::getUType,        (dt,v) -> dt.setUType(asStr(v))),
            text("ref",         64000, DataType::getRef,          (dt,v) -> dt.setRef(asStr(v))),
            text("maxValue",    64000, DataType::getMaxValue,     (dt,v) -> dt.setMaxValue(asStr(v))),
            text("minValue",    64000, DataType::getMinValue,     (dt,v) -> dt.setMinValue(asStr(v))),
            new DdCol("links", "TEXT", dt -> Util.serialize(dt.getLinkInfos()),
                    (dt,v) -> applyIfNotEmpty(Try.it(() -> Util.deserialize(asStr(v))).get(),
                                              o -> dt.setLinkInfos((List<LinkInfo>) o)),
                    ResultSet::getString),
            text("dataOptions", 64000, DataType::getDataOptions,  (dt,v) -> dt.setDataOptions(asStr(v))),
            text("arraySize",     255, DataType::getArraySize,    (dt,v) -> dt.setArraySize(asStr(v))),
            text("cellRenderer",64000, DataType::getCellRenderer, (dt,v) -> dt.setCellRenderer(asStr(v))),
            text("sortByCols",  64000, DataType::getSortByCols,   (dt,v) -> dt.setSortByCols(asStr(v))),
            text("xtype",         255, DataType::getXType,        (dt,v) -> dt.setXType(asStr(v)))
    );

    static final String DD_INSERT_SQL = "insert into %s_DD values (" +
            String.join(",", Collections.nCopies(DD_COLS.size() + 1, "?")) + ")";
    static final String DD_CREATE_SQL = "create table %s_DD (" +
            DD_COLS.stream().map(c -> "%s %s".formatted(c.name(), c.dbType())).collect(Collectors.joining(", ")) +
            ", order_index int)";
    static final String META_INSERT_SQL = "insert into %s_META values (?,?,?)";
    static final String META_CREATE_SQL = "create table %s_META "+
                    "(" +
                    "  key      varchar(1024)" +
                    ", value    varchar(64000)" +
                    ", isKeyword boolean" +
                    ")";
    static final String AUX_DATA_INSERT_SQL = "insert into %s_AUX values (?,?,?,?,?,?)";
    static final String AUX_DATA_CREATE_SQL = "create table %s_AUX "+
                            "(" +
                            "  title     varchar(64000)" +
                            ", size      int" +
                            ", groups    TEXT" +                        // we'll put serializable Java objects for these
                            ", links     TEXT" +
                            ", params    TEXT" +
                            ", resources TEXT" +
                            ")";

    public static void setDbMetaInfo(TableServerRequest treq, DbAdapter dbAdapter) {
        treq.setMeta(TBL_FILE_PATH, ServerContext.replaceWithPrefix(dbAdapter.getDbFile()));
        treq.setMeta(TBL_FILE_TYPE, dbAdapter.getName());
    }


    @NotNull
    public static String getUniqueID(TableServerRequest treq) {
        return SearchProcessor.getUniqueIDDef(treq);
    }



//====================================================================
//  common util functions
//====================================================================
    public static DataGroup dbToDataGroup(ResultSet rs, DbInstance dbInstance) throws SQLException {
        DataGroup dg = new DataGroup(null, getCols(rs, dbInstance));
        return dbToDataGroup(rs, dg);
    }

    public static DataGroup dbToDataGroup(ResultSet rs, DataGroup dg) throws SQLException {
        try {
            advanceCursor(rs);
        } catch (Exception ignored) {
            return dg;                // no row found
        }
        List<Boolean> isAryType = isColumnTypeArray(dg.getDataDefinitions());
        do {
            DataObject row = new DataObject(dg);
            for (int i = 0; i < dg.getDataDefinitions().length; i++) {
                DataType dt = dg.getDataDefinitions()[i];
                Object val = convertToType(dt.getDataType(), rs, i, isAryType.get(i));  // ResultSet index starts from 1
                row.setDataElement(dt, val);
            }
            dg.add(row);
        } while (rs.next()) ;
        logger.trace("converting a %,d rows ResultSet into a DataGroup".formatted(dg.size()));
        return dg;
    }

    private static Object convertToType(Class clz, ResultSet rs, int idx, boolean isAry) throws SQLException {
        int cIdx = idx+1;      // ResultSet index starts from 1
        Object val = rs.getObject(cIdx);
        if (val == null)         return null;
        if (isAry) {
            if (val instanceof Array)   return val;    // we will assume the data type matches
            return Try.it(()-> Util.deserialize(val.toString())).get();        // handles base64 encoded Java serialized objects; ignore errors
        } else if (clz.isInstance(val)) {
            return val;
        } else if (clz == String.class) {
            if (val instanceof Blob b) {
                return new String(b.getBytes(1, (int) b.length()), UTF_8);   // handles binary UTF-8 encoded string
            } else {
                return val.toString();
            }
        }else if (clz == Double.class) {
            return rs.getDouble(cIdx);
        } else if (clz == Float.class) {
            return rs.getFloat(cIdx);
        } else if (clz == Integer.class) {
            return rs.getInt(cIdx);
        } else if (clz == Long.class) {
            return rs.getLong(cIdx);
        } else if (clz == Short.class) {
            return rs.getShort(cIdx);
        } else if (clz == Byte.class) {
            return rs.getByte(cIdx);
        } else if (clz == Boolean.class) {
            return rs.getBoolean(cIdx);
        } else if (clz == Date.class) {
            if (val instanceof LocalDate d) return java.sql.Date.valueOf(d);        // date only
            if (val instanceof LocalDateTime d) return Date.from(d.atZone(UTC).toInstant());
        }
        throw new SQLException("Can't convert " + rs.getObject(cIdx) + " to " + clz);
    }

    public static List<DataType> getCols(ResultSet rs, DbInstance dbInstance) throws SQLException {
        ResultSetMetaData rsmd = rs.getMetaData();
        List<DataType> cols = new ArrayList<>();
        boolean useRealAsDouble = dbInstance.getBoolProp(USE_REAL_AS_DOUBLE, false);
        for (int i = 1; i <= rsmd.getColumnCount(); i++) {
            String type = rsmd.getColumnTypeName(i);
            boolean isArray = JDBCType.valueOf(rsmd.getColumnType(i)) == JDBCType.ARRAY;
            if (isArray) type = type.replace("[]", "");
            Class clz = jdbcTypeToJava(type, useRealAsDouble);

            DataType dt = new DataType(rsmd.getColumnLabel(i), clz);
            if (isArray)    dt.setArraySize("*");
            cols.add(dt);
        }
        return cols;
    }

    /**
     * returns a DataGroup containing of the given cols from the selRows
     * @param searchRequest     search request to query
     * @param selRows           a list of selected rows
     * @param cols              columns to return.  Will return all columns if not given.
     * @return
     */
    public static DataGroup getSelectedData(ServerRequest searchRequest, List<Integer> selRows, String... cols) throws DataAccessException {
        TableServerRequest treq = (TableServerRequest)searchRequest;
        EmbeddedDbProcessor proc = (EmbeddedDbProcessor) SearchManager.getProcessor(searchRequest.getRequestId());
        String selCols = cols == null || cols.length == 0 ? "*" : Arrays.stream(cols).map( c -> (c.contains("\"") ? c : "\"" + c + "\"")).collect(Collectors.joining(","));
        DbAdapter dbAdapter = proc.getDbAdapter(treq);
        String tblName = proc.getResultSetID(treq);
        String inRows = selRows != null && selRows.size() > 0 ? StringUtils.toString(selRows) : "-1";

        if (!dbAdapter.hasTable(tblName)) {
            try {
                // data does not exists.. recreate it
                new SearchManager().getDataGroup(treq);
            } catch (DataAccessException e1) {
                logger.error(e1);
            }
        }

        String sql = "select %s from %s where %s in (%s)".formatted(selCols, tblName, DataGroup.ROW_NUM, inRows);
        return dbAdapter.execQuery(sql ,tblName);
    }

    /**
     * Same as getSelectedData but in a MappedData structure.
     * @param searchRequest     search request to query
     * @param selRows           a list of selected rows
     * @param cols              columns to return.  Will return all columns if not given.
     * @return
     */
    public static MappedData getSelectedMappedData(ServerRequest searchRequest, List<Integer> selRows, String... cols) throws DataAccessException {
        if (cols != null && cols.length > 0) {
            ArrayList<String> colsAry = new ArrayList<>(Arrays.asList(cols));
            if (!colsAry.contains(DataGroup.ROW_NUM)) {
                //add ROW_NUM into the returned results if not asked
                colsAry.add(DataGroup.ROW_NUM);
                cols = colsAry.toArray(new String[colsAry.size()]);
            }
        }
        MappedData results = new MappedData();
        DataGroup data = getSelectedData(searchRequest, selRows, cols);

        for (DataObject row : data) {
            int idx = row.getIntData(DataGroup.ROW_NUM);
            for (DataType dt : data.getDataDefinitions()) {
                if (!dt.getKeyName().equals(DataGroup.ROW_NUM)) {
                    results.put(idx, dt.getKeyName(), row.getDataElement(dt));
                }
            }
        }
        return results;
    }

    public static DataGroupPart getSelectedDataAsDGPart(ServerRequest searchRequest, List<Integer> selRows, String... cols) throws DataAccessException{
        return toDataGroupPart(getSelectedData(searchRequest, selRows, cols), (TableServerRequest) searchRequest);
    }

    public static DataGroupPart toDataGroupPart(DataGroup data, TableServerRequest treq) {
        return new DataGroupPart(data, treq.getStartIndex(), data.size());
    }

    public static void updateColumn(DbAdapter dbAdapter, DataType dtype, String expression, String editColName, String preset, String resultSetID, SelectionInfo si) throws DataAccessException {
        dbAdapter.updateColumn(dtype, expression, editColName, preset, resultSetID, si);
    }

    public static void addColumn(DbAdapter dbAdapter, DataType dtype, String expression) throws DataAccessException {
        addColumn(dbAdapter, dtype, expression, null, null, null);
    }

    public static void addColumn(DbAdapter dbAdapter, DataType dtype, String expression, String preset, String resultSetID, SelectionInfo si) throws DataAccessException {
        dbAdapter.addColumn(dtype, -1, expression, preset, resultSetID, si);

    }

    static String getFieldDesc(DataType dtype, String expression, String preset) {
        String desc = isEmpty(dtype.getDesc()) ? "" : dtype.getDesc();
        String derivedFrom = isEmpty(preset) ? expression : "preset:" + preset;
        return "(%s=%s) %s".formatted(DERIVED_FROM, derivedFrom, desc);     // prepend DERIVED_FROM value into the description.  This is how we determine if a column is derived.
    }

    public static void deleteColumn(DbAdapter dbAdapter, String cname) {
        dbAdapter.deleteColumn(cname);
    }

    public static void enumeratedValuesCheckBG(DbAdapter dbAdapter, DataGroupPart results, TableServerRequest treq) {
        SHORT_TASK_EXEC.submit(() -> {
            enumeratedValuesCheck(dbAdapter, results, treq);
            DataGroup updates = new DataGroup(null, results.getData().getDataDefinitions());
            updates.getTableMeta().setTblId(TableUtil.getTblId(treq));
            JSONObject changes = JsonTableUtil.toJsonDataGroup(updates);
            changes.remove("totalRows");        //changes contains only the columns with 0 rows.. we don't want to update totalRows

            FluxAction action = new FluxAction(FluxAction.TBL_UPDATE, changes);
            ServerEventManager.fireAction(action, ServerEvent.Scope.SELF);
        });
    }
    public static void enumeratedValuesCheck(DbAdapter dbAdapter, DataGroupPart results, TableServerRequest treq) {
        StopWatch.getInstance().start("enumeratedValuesCheck: " + treq.getRequestId());
        enumeratedValuesCheck(dbAdapter, results.getData().getDataDefinitions());
        StopWatch.getInstance().stop("enumeratedValuesCheck: " + treq.getRequestId()).printLog("enumeratedValuesCheck: " + treq.getRequestId());
    }

    /*
      This function uses DuckDB specific functions
     */
    public static void enumeratedValuesCheck(DbAdapter dbAdapter, DataType[] inclCols) {
        if (inclCols != null && inclCols.length > 0)
        try {
            JdbcTemplate jdbc = JdbcFactory.getTemplate(dbAdapter.getDbInstance());
            String dataTable = dbAdapter.getDataTable();

            // pass 1: cheap cardinality estimate for every candidate column, in one query over the whole table.
            String countCols = Arrays.stream(inclCols)
                    .filter(dt -> maybeEnums(dt))
                    .map(dt -> "approx_count_distinct(\"%s\") as \"%s\"".formatted(dt.getKeyName(), dt.getKeyName()))
                    .collect(Collectors.joining(", "));
            if (countCols.isEmpty()) return;        // no candidate columns; an empty select list is a SQL error

            Map<String, Object> counts = jdbc.queryForMap("SELECT %s FROM %s".formatted(countCols, dataTable));

            List<String> qualified = counts.entrySet().stream()
                    .filter(e -> {
                        long count = ((Number) e.getValue()).longValue();
                        return count > 1 && count <= MAX_COL_ENUM_COUNT;
                    })
                    .map(Map.Entry::getKey)
                    .toList();

            // pass 2: exact distinct values for the qualifying columns only, in one query over the whole table.
            List<Object[]> params = new ArrayList<>();
            if (!qualified.isEmpty()) {
                String valCols = qualified.stream()
                        .map(cname -> "array_agg(DISTINCT \"%s\" ORDER BY \"%s\") as \"%s\"".formatted(cname, cname, cname))
                        .collect(Collectors.joining(", "));

                Map<String, Object> valsRow = jdbc.queryForMap("SELECT %s FROM %s".formatted(valCols, dataTable));

                for (String cname : qualified) {
                    Object[] vals = (Object[]) ((java.sql.Array) valsRow.get(cname)).getArray();
                    DataType col = findColByName(inclCols, cname);
                    if (col != null && vals.length > 1 && vals.length <= MAX_COL_ENUM_COUNT) {
                        String enumVals = Arrays.stream(vals)
                                .map(v -> v == null ? NULL_TOKEN : v.toString())         // convert to list of value as string
                                .map(v -> v.contains(",") ? "'" + v + "'" : v)            // if there's comma in the column name, enclose it with single quotes
                                .collect(Collectors.joining(","));                      // combine the values into a comma separated values string.
                        col.setEnumVals(enumVals);
                        params.add(new Object[]{enumVals, cname});
                    }
                }
            }
            // update dd table
            if (params.size() > 0)  dbAdapter.batchUpdate("UPDATE DATA_DD SET enumVals = ? WHERE cname = ?", params);
        } catch (Exception ex) {
            // do nothing.. ok to ignore errors.
        }
    }

    public static int dbToDD(DataGroup dg, ResultSet rs) {
        try {
            do {
                String cname = rs.getString("cname");
                DataType dtype = dg.getDataDefintion(cname, true);
                // if this column is not in DataGroup.  no need to update the info
                if (dtype != null) {
                    dbToDataType(dtype, rs);
                }
            } while (rs.next());
        } catch (SQLException e) {
            logger.error(e);
        }
        return 0;
    }

    /** Applies non-empty values from a DD row to dtype in place. */
    public static void dbToDataType(DataType dtype, ResultSet rs) {
        try {
            applyInfo(dtype, col -> col.read().read(rs, col.name()));
        } catch (Exception e) {
            logger.warn(e);
        }
    }

    /** Applies non-empty metadata from info to dtype in place. */
    public static void applyInfoToDataType(DataType dtype, DataType info) {
        if (info == null) return;
        try {
            applyInfo(dtype, col -> col.get().apply(info));
        } catch (Exception e) {
            logger.warn(e);
        }
    }

    /** supplies each column's value */
    private interface DdSource { Object valueOf(DdCol col) throws Exception; }

    private static void applyInfo(DataType dtype, DdSource source) throws Exception {
        if (dtype == null) return;
        for (DdCol col : DD_COLS) {
            if (col.set() == null) continue;        // no setter; don't apply updates
            applyIfNotEmpty(source.valueOf(col), v -> col.set().accept(dtype, v));
        }
        if (ignoreCols.contains(dtype.getKeyName())) {
            dtype.setVisibility(DataType.Visibility.hide);
        }
    }

    /**
     * Add a column to the end of given table, and populate the values with the given expression.
     * @param dbAdapter  dbAdapter to use for the connection
     * @param table      the table name to add the column to.  If null, will use the main DATA table.
     * @param col        column to add.
     * @param expression the expression to populate the column values.
     * @throws DataAccessException
     */
    public static void addColumn(DbAdapter dbAdapter, String table, DataType col, String expression)  throws DataAccessException {
        addColumn(dbAdapter, table, col, expression, -1);
    }

    public static void addColumn(DbAdapter dbAdapter, String table, DataType col, String expression, int atIndex)  throws DataAccessException {
        BaseDbAdapter dbImpl = (BaseDbAdapter) dbAdapter;      // all adapters currently extends from base
        JdbcTemplate jdbc = dbImpl.getJdbcTmpl();
        String forTable = isEmpty(table) ? dbImpl.getDataTable() : table;

        try {
            // remove column if exists
            dbImpl.execUpdate("ALTER TABLE %s DROP COLUMN IF EXISTS %s".formatted(table, col.getKeyName()));

            // add column to the table
            var sql = "ALTER TABLE %s ADD COLUMN \"%s\" %s".formatted(forTable, col.getKeyName(), dbImpl.toDbDataType(col));
            dbImpl.execUpdate(sql);
        } catch (Exception e) {
            // DDL statement are transactionally isolated, therefore need to manually rollback if this succeeds but the next few statements failed.
            throw dbImpl.handleSqlExp("Add column failed", e);
        }
        try {
            TransactionTemplate txnJdbc = JdbcFactory.getTransactionTemplate(jdbc.getDataSource());
            txnJdbc.execute((st) -> {
                // add a record to DD table
                addColumnToDD(dbImpl, forTable, col, atIndex);

                dbImpl.populateColumnValues(jdbc, forTable, col, expression, null, null, null);
                return st;
            });
            EmbeddedDbUtil.enumeratedValuesCheck(dbImpl, new DataType[]{col});        // if successful, check for enum values of this new column
        } catch (Exception e) {
            // manually remove the added column
            var sql = "ALTER TABLE %s DROP COLUMN \"%s\"".formatted(forTable, col.getKeyName());
            dbImpl.execUpdate(sql);
            throw dbImpl.handleSqlExp("Add column failed", e);
        }
    }

    /**
     * Add DD info for the given table/column.
     * @param dbAdapter dbAdapter to use for the connection
     * @param table     the table name of the column.
     * @param col       the column to add.
     * @param atIndex   where to add this column in the DD table.  If negative or larger than the number of columns, will add to the end of the list.
     */
    protected static void addColumnToDD(BaseDbAdapter dbAdapter, String table, DataType col, int atIndex) {
        JdbcTemplate jdbc = dbAdapter.getJdbcTmpl();
        int colCnt = dbAdapter.getColumnNames(table, null).stream()
                .filter(cname -> !CollectionUtil.exists(cname, ROW_IDX, ROW_NUM))
                .toList().size();
        if (atIndex<0 || atIndex>colCnt) {
            atIndex = colCnt;
        } else {
            dbAdapter.shiftColsAt(jdbc, atIndex, 1);       // added to the middle, need to shift the other cols;
        }

        String sql = dbAdapter.insertDDSql(table);
        jdbc.update(sql, dbAdapter.getDdFrom(col, atIndex));
    }


    //====================================================================
//  serialize/deserialize of Java object
//  Using duckdb appender greatly improve performance when ingesting large volume of data.
//  But, direct BLOB support is not available.  Therefore, we will serialize Java object
//  into base64 string for storage.
//====================================================================
    public static Object deserialize(ResultSet rs, String cname) {
        return Try.it(() -> Util.deserialize(rs.getString(cname))).get();
    }
    public static Object deserialize(ResultSet rs, int cidx) {
        return Try.it(() -> Util.deserialize(rs.getString(cidx))).get();
    }
//====================================================================
//  privates functions
//====================================================================


    private static DataType findColByName(DataType[] cols, String name) {
        for(DataType dt : cols) {
            if (dt.getKeyName().equals(name)) return dt;
        }
        return  null;
    }

    private static final List<Class> onlyCheckTypes = Arrays.asList(String.class, Integer.class, Long.class, Character.class, Boolean.class, Short.class, Byte.class);
    private static final List<String> excludeColNames = Arrays.asList(DataGroup.ROW_IDX, DataGroup.ROW_NUM);
    private static boolean maybeEnums(DataType dt) {
        return onlyCheckTypes.contains(dt.getDataType()) && !excludeColNames.contains(dt.getKeyName());

    }

    static Class jdbcTypeToJava(String type, boolean useRealAsDouble) {
        return switch (type) {
            case "CHAR", "VARCHAR", "LONGVARCHAR" -> String.class;
            case "TINYINT"    -> Byte.class;
            case "SMALLINT", "UTINYINT"   -> Short.class;
            case "INTEGER", "USMALLINT"   -> Integer.class;
            case "BIGINT", "UINTEGER"     -> Long.class;
            case "FLOAT"      -> Float.class;
            case "REAL"       -> useRealAsDouble ? Double.class : Float.class;
            case "DOUBLE", "NUMERIC", "DECIMAL" -> Double.class;
            case "BIT", "BOOLEAN" -> Boolean.class;
            case "DATE", "TIME", "TIMESTAMP" -> Date.class;
            case "BINARY", "VARBINARY", "LONGVARBINARY" -> String.class;
            default -> String.class;
        };
    }

    public static DataType[] makeDbCols(DataGroup dg) {
        fixCname(dg, ROW_IDX);
        fixCname(dg, ROW_NUM);
        DataType[] cols = new DataType[dg.getDataDefinitions().length + 2];
        if (dg.getDataDefintion(ROW_IDX) != null) {
            logger.error("Datagroup should not have ROW_IDX in it at the start.");
        }
        System.arraycopy(dg.getDataDefinitions(), 0, cols, 0, cols.length-2);
        cols[cols.length-2] = DataGroup.makeRowIdx();
        cols[cols.length-1] = DataGroup.makeRowNum();
        return cols;
    }

    private static String getStrVal(Map<String, DataGroup.Attribute> meta, String tag, DataType col, String def) {
        DataGroup.Attribute val = meta.get(TableMeta.makeAttribKey(tag, col.getKeyName()));
        return val == null ? def : val.getValue();
    }

    private static int getIntVal(Map<String, DataGroup.Attribute> meta, String tag, DataType col, int def) {
        String v = getStrVal(meta, tag, col, null);
        return v == null ? def : Integer.parseInt(v);
    }

    static void advanceCursor(ResultSet rs) throws SQLException {
        try {
            if (rs.isBeforeFirst()) rs.next();
            if (!rs.isFirst()) throw new SQLWarning("No row found");
        } catch (Exception ignored) {
            // if jdbc driver does not support checking, assume cursor is before first row
            boolean hasData = rs.next();
            if (!hasData) throw new SQLWarning("No row found");
        }
    }

    static void loadDataToDb(JdbcTemplate jdbc, String insertDataSql, DataGroup data) {
        int loaded = 0;
        int rows = data.size();
        while (loaded < rows) {
            int batchSize = Math.min(rows-loaded, 10000);   // set batchSize limit to 10k to  ensure HUGE table do not require unnecessary amount of memory to load
            final int roffset = loaded;
            loaded += batchSize;
            jdbc.batchUpdate(insertDataSql, new JdbcTemplate.BatchPreparedStatementSetter() {
                final DataType[] cols = data.getDataDefinitions();
                List<Boolean> cIsAry = isColumnTypeArray(cols);
                public void setValues(PreparedStatement ps, int i) throws SQLException {
                    int ridx = roffset+i;
                    for (int cidx = 0; cidx < cols.length; cidx++)  {
                        Object v = data.getData(cols[cidx].getKeyName(), ridx);
                        if (cIsAry.get(cidx)) {
                            v = Util.serialize(v);
                        }
                        ps.setObject(cidx+1, v);
                    }
                    ps.setObject(cols.length+1, ridx);         // add ROW_IDX
                    ps.setObject(cols.length+2, ridx);         // add ROW_NUM
                }
                public int getBatchSize() {
                    return batchSize;
                }
            });
        }
    }

    /**
     * Checks if the specified columns contain array data types
     * @param cols columns to search
     * @return  a list of boolean indicating if a column contains array data type
     */
    public static List<Boolean> isColumnTypeArray(DataType[] cols) {
        return Arrays.stream(cols).map(c -> c.isArrayType()).toList();
    }

    /**
     * @param cols columns to search
     * @return  a list of
     */
    public static List<Integer> colIdxWithArrayData(DataType[] cols) {
        return IntStream.range(0, cols.length)
                .mapToObj(i -> cols[i].isArrayType() ? i : -1)
                .filter(i -> i >= 0)
                .collect(Collectors.toList());
    }

}
