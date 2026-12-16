/*
 L. Zhang Initial version 3/16/16
 DM-4494:FITS Visualizer porting: Show FITS Header
 */
import {Stack, Typography} from '@mui/joy';
import React, {useMemo, useState} from 'react';
import DialogRootContainer from '../../ui/DialogRootContainer.jsx';
import {LayoutType, PopupPanel} from '../../ui/PopupPanel.jsx';
import {primePlot, isCube, getCubeLength, currentP} from '../PlotViewUtil.js';
import {Tabs, Tab} from '../../ui/panel/TabPanel.jsx';
import {TablePanel} from '../../tables/ui/TablePanel.jsx';
import {dispatchShowDialog, dispatchHideDialog, isDialogVisible} from '../../core/ComponentCntlr.js';
import {logger} from '../../util/Logger.js';
import CompleteButton from '../../ui/CompleteButton.jsx';
import {getSizeAsString} from '../../util/WebUtil.js';
import HelpIcon from '../../ui/HelpIcon.jsx';
import {RadioGroupInputFieldView} from '../../ui/RadioGroupInputFieldView.jsx';
import {Format} from '../../data/FileAnalysis.js';
import {getPixScaleArcSec} from '../WebPlot.js';
import {Band} from '../Band.js';
import {dispatchAddActionWatcher} from '../../core/MasterSaga.js';
import {CHANGE_ACTIVE_PLOT_VIEW, CHANGE_PRIME_PLOT, DELETE_PLOT_VIEW, PLOT_IMAGE} from '../VisConst';
import {getTblById} from '../../tables/TableUtil.js';
import {TABLE_SORT, TABLE_REPLACE, dispatchTableSort} from '../../tables/TablesCntlr.js';
import {getHDU, isThreeColor} from '../PlotViewUtil';
import {getAllValuesOfHeader, getExtName} from '../FitsHeaderUtil.js';
import {AsdfYamlView} from './AsdfYamlView.jsx';

// a long title can make the popup wider than this panel, so the 100% keeps the panel filling it
const popupPanelResizableSx = {
    width: 550, minWidth: 'max(448px, 100%)', height: 400, minHeight: 300, resize: 'both', overflow: 'hidden', position: 'relative'};


//define the display style for the file size and pixel information and the table in the same div

//define the table style only in the table div
const tableStyle = {boxSizing: 'border-box', paddingLeft:5,paddingRight:5, width: '100%', overflow: 'hidden', flexGrow: 1, resize:'none'};

const tableOnTabStyle = {boxSizing: 'border-box',paddingLeft:5,paddingRight:5, width: '100%', height: 'calc(100% - 30px)', overflow: 'hidden', flexGrow: 1, display: 'flex', resize:'none'};//
//define the size of the text on the} tableInfo style in the title div


//3-color styles
const tabStyle =  {width: '100%',height:'100%'};

const FITSHEADERCONTENT = 'fitsHeader';
let currentSortInfo = '';

const YAML_VIEW= 'yaml';
const FITS_STYLE_VIEW= 'fitsStyle';
let lastAsdfView= YAML_VIEW;    // keep the user's choice when the dialog switches plots or bands

const isAsdfBand= (plot, band) => plot.plotState.getFileType(band)===Format.ASDF;

/**
 * Wording for the dialog title and the toolbar tip. The bands of a three-color plot can come from different file types.
 * @param {WebPlot} plot
 * @return {{title:string, tip:string}}
 */
export function getHeaderWording(plot) {
    const bands= plot?.plotState?.getBands() ?? [];
    const asdfCnt= bands.filter((band) => isAsdfBand(plot, band)).length;
    if (!asdfCnt) return {title:'FITS Header', tip:'Show FITS header'};
    if (asdfCnt===bands.length) return {title:'ASDF Metadata', tip:'Show ASDF metadata'};
    return {title:'FITS and ASDF Metadata', tip:'Show FITS and ASDF metadata'};
}

export const FITS_HEADER_POPUP_ID = 'FITS_HEADER_POPUP_ID';

function popupForm(plot, fitsHeaderInfo, popupId) {
    return (fitsHeaderInfo && plot.plotState.getBands().length===1) ?
        renderSingleBandFitsHeader(plot, fitsHeaderInfo, popupId) :
        renderColorBandsFitsHeaders(plot, fitsHeaderInfo, popupId);
}



function showFitsHeaderPopup(plot, fitsHeaderInfo, element, initLeft, initTop, onMove) {

    const getTitle =  (p) => {
         const {pv} = currentP(p.plotId);
         let   title;
         if (pv.plots.length === 1) {
             title = p.title;
         } else {
             const EXT = ': - ext.';
             const idx = p.title ? p.title.indexOf(EXT) : -1;
             title = (idx >= 0 ?  p.title.slice(0, idx) : p.title) + ' - ' + (pv.primeIdx+1);
         }
         return `${getHeaderWording(p).title} : ${title}`;
    };

    const getPopup = (aPlot, fitsHeaderTbl, initLeft, initTop) => {
        return (<PopupPanel title={getTitle(aPlot)}
                            onMove={onMove}
                            initLeft={initLeft} initTop={initTop}
                            layoutPosition={isNaN(initLeft)||isNaN(initTop)?LayoutType.TOP_CENTER:LayoutType.USER_POSITION} >
                {popupForm(aPlot, fitsHeaderTbl, FITS_HEADER_POPUP_ID)}
            </PopupPanel>
        );
    };

    const updatePopup = (p, tableInfo) => {
        DialogRootContainer.defineDialog(FITS_HEADER_POPUP_ID, getPopup(p, tableInfo, initLeft, initTop), element);
        dispatchShowDialog(FITS_HEADER_POPUP_ID, p.plotId);
    };


    // update table sort when active image is changed
    const watchActivePlotChange = (action, cancelSelf, params) => {
        let {displayedPlotId, displayedHdu} = params;
        if (!isDialogVisible(FITS_HEADER_POPUP_ID)) {
            cancelSelf();
        } else {
            const crtPlot = currentP().plot;
            const newTableInfo = createFitsHeaderTable(null, crtPlot);
            if (!newTableInfo) return {displayedPlotId, displayedHdu};

            Object.keys(newTableInfo).reduce((prev, oneBand) => {
                prev = prev || updateTableSort(newTableInfo[oneBand]);
                return prev;
            }, false);

            if (action.type===PLOT_IMAGE || isThreeColor(plot) || displayedPlotId!==crtPlot.plotId || displayedHdu!==getHDU(crtPlot) ) {
                updatePopup(crtPlot, newTableInfo);
            }
            displayedPlotId= crtPlot.plotId;
            displayedHdu= getHDU(crtPlot);

        }
        return {displayedPlotId, displayedHdu};
    };

    const isFitsHeaderTable = (tbl) => tbl?.tableMeta?.content === FITSHEADERCONTENT;

    // update table sort info when there 'sort' happens, update table sort on new table
    const watchActiveTableChange = (action, cancelSelf) => {
        if (!isDialogVisible(FITS_HEADER_POPUP_ID)) {
            cancelSelf();
        } else {
            let tblModel;
            if (action.type === TABLE_SORT) {
                const {sortInfo='', tbl_id} = action.payload?.request ?? {};
                tblModel = getTblById(tbl_id);

                if (isFitsHeaderTable(tblModel)) {
                    currentSortInfo = sortInfo;          // when sort happens
                }
            } else if (action.type === TABLE_REPLACE) {  // do sorting on newly added table
                tblModel = action.payload;

                if (isFitsHeaderTable(tblModel)) {
                    updateTableSort(tblModel);
                }
              }
        }
    };


    if (!isDialogVisible(FITS_HEADER_POPUP_ID)) {
        dispatchAddActionWatcher({actions: [CHANGE_ACTIVE_PLOT_VIEW, CHANGE_PRIME_PLOT, PLOT_IMAGE, DELETE_PLOT_VIEW],
                                  callback:  watchActivePlotChange,
                                  id: 'fits-header-view-watch-active-plot-change'
        });
        dispatchAddActionWatcher({
            actions: [TABLE_SORT, TABLE_REPLACE],
            callback:  watchActiveTableChange,
            id: 'fits-header-view-watch-active-table-change'
        });
        updatePopup(plot, fitsHeaderInfo);
    }
}

// update table sort when table tab is changed
const onBandSelected = (fitsHeaderInfo) => {
    return (name) => {
        const tableModel = fitsHeaderInfo[name];
        if (tableModel) updateTableSort(tableModel);   // already in store, then sort it if needed
    };
};

function renderSingleBandFitsHeader(plot, fitsHeaderInfo, popupId){
    const band = plot.plotState.getBands()[0];
    return (
        <Stack sx={ popupPanelResizableSx}>
            { renderBand(plot, band, fitsHeaderInfo, false)}
            { renderCloseAndHelpButtons(popupId)}
        </Stack>
    );
}


function renderColorBandsFitsHeaders(plot, fitsHeaderInfo, popupId) {

    const bands = plot.plotState.getBands();
    return (
        <Stack sx={ popupPanelResizableSx} >
          <Stack {...{width:1, height:1, direction: 'row', resize:'none'}}>
              <Tabs {...{sx:{width:1}, onTabSelect:onBandSelected(fitsHeaderInfo) }}>
                  {renderSingleTab(plot, bands[0],fitsHeaderInfo )}
                  {renderSingleTab(plot, bands[1],fitsHeaderInfo )}
                  {bands.length===3 && renderSingleTab(plot, bands[2],fitsHeaderInfo )}
              </Tabs>
          </Stack>
            { renderCloseAndHelpButtons(popupId)}
        </Stack>
    );
}

function renderSingleTab(plot, band, fitsHeaderInfo) {
    return (
        <Tab name = {band.key}  >
            <div style={{position:'relative', flexGrow:1}}>
                <div style={{position:'absolute', top:0, bottom:0, left:0, right:0}}>
                    <div style={tabStyle}>
                        { renderBand(plot, band, fitsHeaderInfo, true)}
                    </div>
                </div>
            </div>
        </Tab>
    );
}

const renderCloseAndHelpButtons = (popupId) => (
    <Stack {...{direction:'row', justifyContent:'space-between', my:1/2, mr:1, ml:1/2, alignItems:'center'}}>
        <CompleteButton text='Close' onClick={()=>dispatchHideDialog( popupId)} dialogId={popupId} />
        <HelpIcon helpId={'tables'}/>
    </Stack> );


function renderBand(plot, band, fitsHeaderInfo, isPlacedOnTab) {
    if (isAsdfBand(plot, band)) return <AsdfBandInfo {...{plot, band, fitsHeaderInfo}}/>;
    return (
        <>
            { renderFileSizeAndPixelSize(plot, band, fitsHeaderInfo)}
            { renderTable( band,fitsHeaderInfo, isPlacedOnTab)}
        </>
    );
}

/**
 * The YAML of an ASDF file or, as the user chooses, the FITS header it was converted to
 * @param {Object} props
 * @param {WebPlot} props.plot
 * @param {Band} props.band
 * @param {Object} props.fitsHeaderInfo - header table models by band
 */
function AsdfBandInfo({plot, band, fitsHeaderInfo}) {
    const [view, setView]= useState(lastAsdfView);
    const [shownViews, setShownViews]= useState([view]);

    const changeView= (ev) => {
        lastAsdfView= ev.target.value;
        setView(lastAsdfView);
        setShownViews([...new Set([...shownViews, lastAsdfView])]);
    };

    // once shown, a view stays mounted: the YAML isn't fetched again and the table keeps its filters.
    // unlike display:none, this also keeps the scroll position. Not visibility:hidden: the table rows set their own
    // visibility, so they would still show. inert keeps the hidden view out of the keyboard focus and screen readers
    // both views always fill the same box, so switching changes no layout, only what is shown
    const viewSx= {position:'absolute', inset:0};
    const getViewProps= (aView) => aView===view ?
        {sx:viewSx} : {sx:{...viewSx, opacity:0, pointerEvents:'none'}, inert:true};
    // switching doesn't change them: don't render the table or the long YAML text again
    const yamlView= useMemo(() => <AsdfYamlView {...{plot, band}}/>, [plot, band]);
    const tableView= useMemo(() => renderTable(band, fitsHeaderInfo, false), [band, fitsHeaderInfo]);

    return (
        <Stack sx={{flex:'1 1 0', minHeight:0, height:1}}>
            {renderFileSizeAndPixelSize(plot, band, fitsHeaderInfo)}
            <Stack direction='row' spacing={2} sx={{px:1, py:1/2, alignItems:'center'}}>
                <RadioGroupInputFieldView buttonGroup={true} value={view} onChange={changeView}
                                          options={[
                                              {label:'YAML', value:YAML_VIEW},
                                              {label:'FITS-style', value:FITS_STYLE_VIEW,
                                                  tooltip:'The FITS header that Firefly made from the ASDF file for this image'}
                                          ]}/>
                <Typography level='body-sm' noWrap={true}>
                    Image: <Typography color='warning'>{getExtName(plot.headerAry?.[band.value])}</Typography>
                </Typography>
            </Stack>
            <Stack sx={{flex:'1 1 0', minHeight:0, position:'relative'}}>
                {shownViews.includes(YAML_VIEW) &&
                    <Stack {...getViewProps(YAML_VIEW)}>
                        {yamlView}
                    </Stack>}
                {shownViews.includes(FITS_STYLE_VIEW) &&
                    <Stack {...getViewProps(FITS_STYLE_VIEW)}>
                        {tableView}
                    </Stack>}
            </Stack>
        </Stack>
    );
}


function renderFileSizeAndPixelSize(plot, band, fitsHeaderInfo) {

    const tableModel = fitsHeaderInfo[band];
    const pixelSize = getPixScaleArcSec(plot).toFixed(2) + '"';

    const  fileSizeStr = getSizeAsString(tableModel?.tableMeta?.fileSize) ?? '';

    let dimStr= `${plot.dataWidth} x ${plot.dataHeight}`;
    if (isCube(plot)) dimStr+= ` x ${getCubeLength(plot)}`;

    return (
        <Stack direction='row' spacing={1} pt={1}>
            <Typography {...{level:'body-sm', pl:1, textAlign: 'right'}}>Pixel Size:</Typography>
            <Typography {...{level:'body-sm', color:'warning'}}>{pixelSize}</Typography>
            <Typography {...{level:'body-sm', pl:2, textAlign: 'right'}}>File Size:</Typography>
            <Typography {...{level:'body-sm', color: 'warning'}}>{fileSizeStr}</Typography>
            <Typography {...{level:'body-sm', pl:2, textAlign: 'right'}}>Dimensions:</Typography>
            <Typography {...{level:'body-sm', color:'warning'}}>{dimStr}</Typography>
        </Stack>
    );
}


/**
 * display the data into a tabular format
 * @param band
 * @param fitsHeaderInfo
 * @param isPlacedOnTab
 * @returns {XML}
 */
function renderTable(band, fitsHeaderInfo, isPlacedOnTab) {
    const tableModel = fitsHeaderInfo[band];
    const myTableStyle= isPlacedOnTab?tableOnTabStyle:tableStyle;
    const tbl_ui_id = tableModel.tbl_id + '-ui';
    return (
        <div style={ myTableStyle}>
           <TablePanel
               key={tableModel.tbl_id} tbl_ui_id = {tbl_ui_id} tableModel={tableModel} height='calc(100% - 42px)'
               showToolbar={false} selectable={false} showOptionButton={true}
               allowUnits={false} showFilters={true} showTypes={false} />
        </div>
    );
}

/**
 * This function will return the popup component.  As React conversion, the CamelCase is used.
 * @param plotView
 * @param element
 * @param initLeft
 * @param initTop
 * @param onMove
 */
export function fitsHeaderView(plotView,element, initLeft, initTop, onMove) {
    const plot = primePlot(plotView);
    if (!plot)  return;
    const resultTable = createFitsHeaderTable(null, plot);
    if (!resultTable) logger.error(`fitsHeader error: ${plot.plotId}`);
    showFitsHeaderPopup(plot, resultTable, element, initLeft, initTop, onMove);
}

let tblCnt= 0;

/**
 * produce table Id based on band info
 * @param plot
 * @returns {*}
 */
function createTableIdForFitsHeader(plot) {
    let   colors;
    const bands = plot.plotState.getBands();

    switch (bands.length){
        case 1:
            colors= bands[0]===Band.NO_BAND ? '_noBand' : bands[0].key;
            break;
        case 2:
            colors=bands[0].key + '_' + bands[1].key;
            break;
        case 3:
            colors=bands[0].key  + '_' + bands[1].key +'_'+bands[2].key ;
            break;
    }

    const str = plot.plotImageId.replace(/\s/g, '');                   //remove the white places
    const tbl_id= str.replace(/[^a-zA-Z0-9]/g, '_')  + colors+ '--' + tblCnt; //replace the no numeric/alphabet character by _
    tblCnt++;
    return  tbl_id;
}

function createRowData(header,hduStr) {
    return Object.keys(header)
        .reduce((prev, aKey) => {
            const hList= getAllValuesOfHeader(header, aKey);
            hList.forEach((h) => {
                const row= [h.idx??0, aKey, h.value??'', h.comment??''];
                if (hduStr) row.push(hduStr);
                prev.push(row);
            });
            return prev;
        }, [])
        .sort((r1, r2) => r1[0] - r2[0]);
}

/**
 * create fits header table model based on the fits header array from plot
 * @param tableId
 * @param plot
 * @returns {*}
 */
function createFitsHeaderTable(tableId, plot) {
    if (!plot) return null;
    const {headerAry,zeroHeader} = plot;
    if (!headerAry) return null;

    tableId = tableId ? tableId : createTableIdForFitsHeader(plot);
    const bands = plot.plotState.getBands();

    const columns = [
        {name: '#', type: 'int', width: 3},
        {name: 'Keyword', type: 'char', width: 10},
        {name: 'Value', type: 'char', width: 15},
        {name: 'Comments', type: 'char', width: zeroHeader? 32 : 45}
    ];
    const hduStr= 'HDU ' + getHDU(plot);
    const primaryStr= 'Primary';
    if (zeroHeader) columns.push({name: 'HDU #', type: 'char', width: 10, enumVals: `${hduStr},${primaryStr}`});

    const getHeaderData = (header) => {
        const hduRows= zeroHeader?
            [...createRowData(header,hduStr),  ...createRowData(zeroHeader,primaryStr)] : createRowData(header);
        return hduRows;
    };

    return bands.reduce((prev, oneBand) => {
            const tbl_id = oneBand === Band.NO_BAND ? tableId: `${tableId}-${oneBand.key}`;
            const tbl = getTblById(tbl_id);
            if (!tbl) {
                const data = getHeaderData(headerAry?.[oneBand.value]);

                prev[oneBand.key] = {
                    tbl_id, tableData: {columns, data},
                    totalRows: data.length, highlightedRow: 0,
                    tableMeta: {fileSize: plot?.webFitsData?.[oneBand.value]?.getFitsFileSize, content: FITSHEADERCONTENT}
                };
            } else {
                prev[oneBand.key] = tbl;
            }
        return prev;
    }, {});
}

// resort table based on current sort info.
const updateTableSort = (tbl) => {
    if (!getTblById(tbl.tbl_id)) return false;        // check if table is in store yet.
    const sortInfo_add = tbl?.request?.sortInfo ?? '';
    if (sortInfo_add !== currentSortInfo) {
        const req = {...tbl.request, sortInfo: currentSortInfo};
        dispatchTableSort(req, tbl.highlightedRow);
        return true;
    } else {
        return false;
    }
};
