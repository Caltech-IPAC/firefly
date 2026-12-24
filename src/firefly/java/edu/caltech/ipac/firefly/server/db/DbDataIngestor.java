/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */

package edu.caltech.ipac.firefly.server.db;

import edu.caltech.ipac.firefly.data.FileInfo;
import edu.caltech.ipac.firefly.data.TableServerRequest;
import edu.caltech.ipac.firefly.server.query.DataAccessException;
import edu.caltech.ipac.firefly.server.util.JsonToDataGroup;
import edu.caltech.ipac.table.DataGroup;
import edu.caltech.ipac.table.io.FITSTableReader;
import edu.caltech.ipac.table.io.IpacTableReader;
import edu.caltech.ipac.table.io.SpectrumMetaInspector;
import edu.caltech.ipac.table.io.TableParseHandler;
import edu.caltech.ipac.table.io.VoTableReader;
import edu.caltech.ipac.util.asdf.AsdfAccess;
import edu.caltech.ipac.util.FormatUtil;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.function.Consumer;

import static edu.caltech.ipac.util.FormatUtil.Format.PARQUET;

/**
 * Date: 10/24/24
 *
 * @author loi
 * @version : $
 */
public class DbDataIngestor {

    public static FileInfo ingestData(TableServerRequest req, DbAdapter dbAdapter, Consumer<DataGroup> extraMetaSetter, File srcFile, int tblIdx) throws DataAccessException {
        return ingestData(req, dbAdapter, extraMetaSetter, srcFile, tblIdx, null);
    }

    public static FileInfo ingestData(TableServerRequest req, DbAdapter dbAdapter, Consumer<DataGroup> extraMetaSetter, File srcFile, int tblIdx, FormatUtil.Format format) throws DataAccessException {

        // spectrum hint as well as some other parameters in `req` are coupled with how FITSTableReader read the table.
        // this is why `req` is needed as a parameter here.
        boolean searchForSpectrum = SpectrumMetaInspector.hasSpectrumHint(req);
        try {
            if (srcFile == null || !srcFile.canRead()) throw new FileNotFoundException("File not found or inaccessible: " + srcFile);

            String source = srcFile.getAbsolutePath();
            format = format == null ? FormatUtil.detect(srcFile) : format;
            return switch (format) {
                case IPACTABLE -> ingestIpacTable(dbAdapter, srcFile, extraMetaSetter, searchForSpectrum);
                case VO_TABLE -> ingestVoTable(dbAdapter, source, extraMetaSetter, tblIdx, searchForSpectrum);
                case CSV, TSV, PARQUET -> ingestDuckReadable(format, dbAdapter, source, extraMetaSetter, searchForSpectrum);
                case FITS -> ingestFitsTable(req, dbAdapter, source, tblIdx, extraMetaSetter);
                case ASDF -> ingestAsdfTable(req, dbAdapter, source, tblIdx, extraMetaSetter, searchForSpectrum);
                case JSON -> ingestJsonTable(req, dbAdapter, srcFile, extraMetaSetter, searchForSpectrum);
                default -> throw new DataAccessException("Unsupported format (%s), file: %s".formatted(format, source));
            };
        } catch (IOException e) {
            throw new DataAccessException(e);
        }
    }

    public static FileInfo ingestData(TableServerRequest req, DbAdapter dbAdapter, DbAdapter.DataGroupSupplier dataGroupSupplier) throws DataAccessException {

        if (dataGroupSupplier == null) return null;
        boolean searchForSpectrum = SpectrumMetaInspector.hasSpectrumHint(req);
        return ingestTable(dbAdapter, dataGroupSupplier.get(), null, searchForSpectrum);
    }

    //====================================================================
    //  Supporting functions
    //====================================================================

    static FileInfo ingestDuckReadable(FormatUtil.Format format, DbAdapter dbAdapter, String source, Consumer<DataGroup> extraMetaSetter, boolean searchForSpectrum)  throws IOException, DataAccessException {
        if (dbAdapter instanceof DuckDbAdapter) {
            return DuckDbReadable.castInto(format, dbAdapter).ingestDataDirectly(source, extraMetaSetter);
        } else if (format == PARQUET) {
            throw new DataAccessException("Unsupported format (%s), file: %s".formatted(format, source));
        } else {
            DataGroup table = DuckDbReadable.read(format, source);      // to avoid using DsvTableIO.parse
            return ingestTable(dbAdapter, table, extraMetaSetter, searchForSpectrum);
        }
    }

    static FileInfo ingestVoTable(DbAdapter dbAdapter, String source, Consumer<DataGroup> extraMetaSetter, int tblIdx, boolean searchForSpectrum) throws IOException, DataAccessException {
        if (dbAdapter instanceof DuckDbAdapter) {
            var handler = new TableParseHandler.DbIngest(dbAdapter, extraMetaSetter, searchForSpectrum);
            VoTableReader.parse(handler, source, tblIdx);
            if (!handler.hasTable()) throw new DataAccessException.NoTable("No table found in the VOTable");
            return new FileInfo(dbAdapter.getDbFile());
        } else {
            DataGroup[] tables = VoTableReader.voToDataGroups(source, tblIdx);
            if (tables.length == 0) throw new DataAccessException.NoTable("No table found in the VOTable");
            return ingestTable(dbAdapter, tables[0], extraMetaSetter, searchForSpectrum);
        }
    }

    static FileInfo ingestIpacTable(DbAdapter dbAdapter, File source, Consumer<DataGroup> extraMetaSetter, boolean searchForSpectrum) throws IOException, DataAccessException {
        if (dbAdapter instanceof DuckDbAdapter) {
            IpacTableReader.parseTable(new TableParseHandler.DbIngest(dbAdapter, extraMetaSetter, searchForSpectrum), source);   // only the first table.
            return new FileInfo(dbAdapter.getDbFile());
        } else {
            DataGroup table = IpacTableReader.read(source);
            return ingestTable(dbAdapter, table, extraMetaSetter, searchForSpectrum);
        }
    }

    static FileInfo ingestFitsTable(TableServerRequest req, DbAdapter dbAdapter, String source, int tableIndex,
                                    Consumer<DataGroup> extraMetaSetter) throws IOException, DataAccessException {
        if (dbAdapter instanceof DuckDbAdapter ){
            var h= new TableParseHandler.DbIngest(dbAdapter, extraMetaSetter, true);
            var success= FITSTableReader.ingestFitsTable(h, source, req, tableIndex);
            if (!success) throw new IOException("FITS Table ingest failed");
            return new FileInfo(dbAdapter.getDbFile());
        }
        else {
            var table = FITSTableReader.readFitsTable(source, req, tableIndex);
            return ingestTable(dbAdapter, table, extraMetaSetter, false);        //logic is already in the reader
        }
    }
    static FileInfo ingestAsdfTable(TableServerRequest req, DbAdapter dbAdapter, String source, int tableIndex,
                                    Consumer<DataGroup> extraMetaSetter, boolean searchForSpectrum) throws IOException, DataAccessException {
        if (dbAdapter instanceof DuckDbAdapter) {
            var h= new TableParseHandler.DbIngest(dbAdapter, extraMetaSetter, searchForSpectrum);
            AsdfAccess.convertAsdfTableToDataGroup(h, new File(source), tableIndex);   // only the first table.
            return new FileInfo(dbAdapter.getDbFile());
        } else {
            var table = AsdfAccess.convertAsdfTableToDataGroup(new File(source), req, tableIndex);
            return ingestTable(dbAdapter, table, extraMetaSetter, false);        //logic is already in the reader
        }
    }

    static FileInfo ingestJsonTable(TableServerRequest req, DbAdapter dbAdapter, File srcFile, Consumer<DataGroup> extraMetaSetter, boolean searchForSpectrum) throws IOException, DataAccessException {
        var table = JsonToDataGroup.parse(srcFile, req);
        return ingestTable(dbAdapter, table, extraMetaSetter, searchForSpectrum);
    }

    // same order as TableParseHandler: extra meta first, then spectrum search
    static FileInfo ingestTable(DbAdapter dbAdapter, DataGroup table, Consumer<DataGroup> extraMetaSetter, boolean searchForSpectrum) throws DataAccessException {
        if (extraMetaSetter != null) extraMetaSetter.accept(table);
        if (searchForSpectrum) SpectrumMetaInspector.searchForSpectrum(table,true);
        dbAdapter.ingestData(() -> table, dbAdapter.getDataTable());
        return new FileInfo(dbAdapter.getDbFile());
    }
}
