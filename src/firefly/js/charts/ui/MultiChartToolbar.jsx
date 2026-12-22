/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */


import React, {useContext} from 'react';
import PropTypes from 'prop-types';
import {Sheet, Stack, Typography} from '@mui/joy';
import {AppPropertiesCtx} from '../../ui/AppPropertiesCtx.jsx';
import {BeforeButton, DisplayTypeButtonGroup, NextButton} from '../../visualize/ui/Buttons.jsx';

import {getChartData} from '../ChartsCntlr.js';
import {isSpectrum} from '../ChartUtil.js';
import {dispatchChangeViewerLayout, dispatchUpdateCustom, getViewerItemIds, getViewer, getLayoutType, getMultiViewRoot} from '../../visualize/MultiViewCntlr.js';

import {PagingControl} from '../../visualize/iv/ExpandedTools.jsx';
import {useStoreConnector} from '../../ui/SimpleComponent.jsx';
import {ChartToolbar} from './ChartPanel';
import {CloseButton} from '../../ui/CloseButton';
import {closeExpandedChart} from 'firefly/charts/ui/ChartsContainer.jsx';
import {AddBtn, SpectralLinesBtn} from './PlotlyToolbar.jsx';


export function MultiChartToolbarStandard({viewerId, chartId, tbl_group, expandable, expandedMode, showAddChart, toolbarVariant,
    layoutType=getLayoutType(getMultiViewRoot(), viewerId),
    activeItemId=getViewer(getMultiViewRoot(), viewerId).customData.activeItemId}) {


    const {jsApi=false}= useContext(AppPropertiesCtx);
    const showSpectralLines= useStoreConnector(() => isSpectrum(chartId), [chartId]);
    return (
        <Sheet variant={toolbarVariant}>
            <Stack direction='row' justifyContent='space-between'>
                <Stack direction='row'>
                    {!jsApi && showAddChart && <AddBtn/>}
                    {showSpectralLines && <SpectralLinesBtn/>}
                </Stack>
                <MultiChartStd {...{viewerId, layoutType, activeItemId}}/>
                <ChartToolbar {...{chartId, tbl_group, viewerId, expandable, expandedMode}}/>
            </Stack>
        </Sheet>
    );
}

MultiChartToolbarStandard.propTypes= {
    viewerId : PropTypes.string.isRequired,
    layoutType : PropTypes.string,
    activeItemId : PropTypes.string,
    chartId: PropTypes.string.isRequired,
    tbl_group: PropTypes.string,
    expandable: PropTypes.bool,
    expandedMode: PropTypes.bool,
    toolbarVariant: PropTypes.string,
    showAddChart: PropTypes.bool
};


export function MultiChartToolbarExpanded({viewerId, chartId, tbl_group, expandable, expandedMode, closeable,
                                              toolbarVariant, layoutType, activeItemId, showAddChart}) {

    const {jsApi=false}= useContext(AppPropertiesCtx);
    const showSpectralLines= useStoreConnector(() => isSpectrum(chartId), [chartId]);
    layoutType = layoutType || getLayoutType(getMultiViewRoot(), viewerId);
    activeItemId = activeItemId || getViewer(getMultiViewRoot(), viewerId)?.customData?.activeItemId;

    return (
        <Sheet variant={toolbarVariant}>
            <Stack direction='row' justifyContent='space-between' alignItems='center'>
                <Stack direction='row' spacing={1}>
                    {closeable && <CloseButton onClick={() => closeExpandedChart(viewerId)}/>}
                    {!jsApi && showAddChart && <AddBtn/>}
                    {showSpectralLines && <SpectralLinesBtn/>}
                </Stack>
                <MultiChartExt {...{viewerId, layoutType, activeItemId}}/>
                <ChartToolbar {...{chartId, tbl_group, expandable, expandedMode, viewerId}}/>
            </Stack>
        </Sheet>
    );

}

MultiChartToolbarExpanded.propTypes= {
    viewerId : PropTypes.string.isRequired,
    tbl_group: PropTypes.string,
    layoutType : PropTypes.string,
    activeItemId : PropTypes.string,
    chartId: PropTypes.string.isRequired,
    expandable: PropTypes.bool,
    expandedMode: PropTypes.bool,
    closeable: PropTypes.bool,
    toolbarVariant: PropTypes.string,
    showAddChart: PropTypes.bool
};

const MultiChartStd = ({viewerId, layoutType, activeItemId}) => {

    const viewerItemIds = getViewerItemIds(getMultiViewRoot(), viewerId);
    var cIdx= viewerItemIds.findIndex( (itemId) => itemId===activeItemId);
    if (cIdx<0) cIdx= 0;

    if (viewerItemIds.length===1) {
        return <div/>;
    }

    const nextIdx= cIdx===viewerItemIds.length-1 ? 0 : cIdx+1;
    const prevIdx= cIdx ? cIdx-1 : viewerItemIds.length-1;


    return (
        <Stack direction='row' py={1/4}>
            <DisplayTypeButtonGroup {...{value:getViewer(getMultiViewRoot(), viewerId)?.layout ?? 'single',
                config:[
                    { value:'single', title:'Show single chart',
                        onClick: () => dispatchChangeViewerLayout(viewerId,'single')
                    },
                    { value:'grid', title:'Show all charts as tiles',
                        onClick: () => dispatchChangeViewerLayout(viewerId,'grid')
                    }
                ]
            }}/>
            {layoutType==='single' && viewerItemIds.length>2 &&
            <BeforeButton onClick={() => dispatchUpdateCustom(viewerId, {activeItemId: viewerItemIds[prevIdx]})} /> }
            {layoutType==='single' && viewerItemIds.length>1 &&
                <NextButton onClick={() => dispatchUpdateCustom(viewerId, {activeItemId: viewerItemIds[nextIdx]})} /> }
        </Stack>
    );
};


const MultiChartExt = ({viewerId, layoutType, activeItemId}) => {
    // subscribed: a store read during render is re-run only when viewerId changes, so the
    // item list and single/grid highlight went stale after a chart was deleted or the layout switched
    const viewer = useStoreConnector(() => getViewer(getMultiViewRoot(), viewerId), [viewerId]);
    const viewerItemIds = viewer?.itemIdAry ?? [];
    // useStoreConnector re-renders when a title changes, so the heading and paging labels stay current
    const chartTitles = useStoreConnector(() => getChartTitles(viewerId), [viewerId]);

    if (viewerItemIds.length < 2) {
        return null;
    }

    return (
        <Sheet component={Stack} direction='row'
               sx={{
                   px: 1,
                   alignItems: 'center',
                   justifyContent:'space-evenly',
               }}
        >
            <Typography level='h4' whiteSpace='nowrap' sx={{pr:1}}>
                {layoutType==='single' ? chartTitles[activeItemId] : 'Tiled View'}
            </Typography>
            <Stack direction='row' sx={{whiteSpace:'nowrap'}}>
                <Stack direction='row'>
                    <DisplayTypeButtonGroup {...{value:viewer?.layout ?? 'single',
                        config:[
                            { value:'single', title:'Show single chart',
                                onClick: () => dispatchChangeViewerLayout(viewerId,'single')
                            },
                            { value:'grid', title:'Show all charts as tiles',
                                onClick: () => dispatchChangeViewerLayout(viewerId,'grid')
                            }
                        ]
                    }}/>
                </Stack>
                <Stack>
                    <PagingControl
                        viewerItemIds={viewerItemIds}
                        activeItemId={activeItemId}
                        isPagingMode={layoutType==='single'}
                        getItemTitle={(itemId) => chartTitles[itemId] ?? ''}
                        onActiveItemChange={(itemId) => dispatchUpdateCustom(viewerId, {activeItemId: itemId})}
                    />
                </Stack>
            </Stack>
        </Sheet>
    );
};

/**
 * @param {string} viewerId
 * @return {Object.<string,string>} the title of each chart in the viewer, keyed by chart id
 */
const getChartTitles = (viewerId) => {
    const viewerItemIds = getViewerItemIds(getMultiViewRoot(), viewerId);
    return Object.fromEntries(viewerItemIds.map((chartId) => [chartId, getChartTitle(chartId, viewerItemIds)]));
};

const getChartTitle = (chartId, viewerItemIds) => {
    const chartData = getChartData(chartId);
    let title = chartData?.layout?.title?.text;         // use chart title if exists, otherwise titled it `Plot n`, where n is the index of the charts in this viewer.
    if (!title) {
        const idx = viewerItemIds.findIndex((id) => id === chartId);
        title = `Plot ${idx}`;
    }
    return title;
};

