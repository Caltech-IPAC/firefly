/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */

import {Box, Stack} from '@mui/joy';
import {ChartBadgeLabel, PinnedChartPanel, usePinnedChartInfo
} from 'firefly/charts/ui/PinnedChartContainer.jsx';
import {PropertySheetAsTable} from 'firefly/tables/ui/PropertySheet';
import {pick} from 'lodash';
import PropTypes from 'prop-types';
import React, {memo, useContext} from 'react';
import {getExpandedChartProps} from '../../charts/ChartsCntlr.js';
import {allowPinnedCharts} from '../../charts/ChartUtil.js';
import {ActiveChartsPanel} from '../../charts/ui/ChartsContainer.jsx';
import {dispatchUpdateLayoutInfo, getLayouInfo, getResultCounts, LO_VIEW, TAB_IDS} from '../../core/LayoutCntlr.js';
import {TablesContainer} from '../../tables/ui/TablesContainer.jsx';
import {AppInitLoadingMessage} from '../../ui/AppInitLoadingMessage.jsx';
import {AppPropertiesCtx} from '../../ui/AppPropertiesCtx.jsx';
import {Tab, TabPanel} from '../../ui/panel/TabPanel.jsx';
import {useStoreConnector} from '../../ui/SimpleComponent.jsx';
import {
    makeCoverageTab, makeFitsPinnedTab, makeMultiProductViewerTab, TriViewImageSection
} from '../../visualize/ui/TriViewImageSection.jsx';
import {DEFAULT_PLOT2D_VIEWER_ID, PINNED_CHART_VIEWER_ID} from '../../visualize/VisConst';
import {ResultsPanel} from './ResultsPanel.jsx';

const stateKeys= ['title', 'mode', 'showTables', 'showImages', 'showXyPlots', 'images', 'coverageSide', 'initLoadCompleted'];
const LEFT= 'LEFT';
const RIGHT= 'RIGHT';
const triViewKey= 'images | tables | xyplots';
const tblImgKey= 'tables | images';
const imgXyKey= 'images | xyplots';
const tblXyKey= 'tables | xyplots';
const xYTblKey= 'xyplots | tables';


export const TriViewPanel= memo(( {showViewsSwitch=true, leftButtons, centerButtons, rightButtons} ) => {
    const {landingPage,initLoadingMessage,apiHandlesExpanded=false}= useContext(AppPropertiesCtx);
    const state= useStoreConnector(() => pick(getLayouInfo(), stateKeys));
    // useStoreConnector re-renders when a chart is expanded or closed, so the expanded view shows that chart's viewer panel.
    // React Compiler caches a value until its inputs change, so makeExpandedChart gets the viewer and chart as arguments
    const {expandedViewerId, chartId:expandedChartId}= useStoreConnector(() => getExpandedChartProps());
    const {title, mode, showTables, showImages, showXyPlots, images={}, coverageSide=LEFT, initLoadCompleted} = state;
    const {expanded, standard=triViewKey, closeable} = mode ?? {};
    const content = {};
    const {showMeta, showFits, dataProductTableId, showCoverage} = images;
    const coverageRight= showCoverage && coverageSide===RIGHT;
    const coverageLeft= showCoverage && coverageSide===LEFT;
    const currLayoutMode= getLayouInfo()?.mode?.standard?.toString() ?? triViewKey;
    const imagesWithCharts= currLayoutMode===tblXyKey || currLayoutMode===xYTblKey;

    if (initLoadingMessage && !initLoadCompleted) return (<AppInitLoadingMessage message={initLoadingMessage}/>);
    if (!showImages && !showXyPlots && !showTables) return landingPage;

    if (expanded===LO_VIEW.images || (!imagesWithCharts && (showImages || coverageLeft)) ) {
        content.imagePlot = (<TriViewImageSection key='res-tri-img'
                                                  closeable={closeable}
                                                  coverageSide={coverageSide}
                                                  imageExpandedMode={expanded===LO_VIEW.images}
                                                  {...images}  />);
    }
    if (showXyPlots || coverageRight || imagesWithCharts) {
        content.rightSide= (<RightSide {...{key:'rightSide', closeable,showXyPlots, showMeta, showFits,
            dataProductTableId, coverageRight, imagesWithCharts}}/>);
    }
    // expanded chart - a separate slot to the right side panel above; ResultsPanel renders one or the other,
    // and the expanded chart may come from a viewer the right side panel does not contain (a data product chart)
    if (expanded===LO_VIEW.xyPlots) content.xyPlot = makeExpandedChart({closeable, expandedViewerId, chartId:expandedChartId});

    const renderTables= showTables && currLayoutMode?.includes('tables');
    if (renderTables) {
        content.tables = (<TablesContainer key='res-tables'
                                           mode='both'
                                           closeable={closeable}
                                           expandedMode={expanded===LO_VIEW.tables}/>);
        if (currLayoutMode===xYTblKey) content.flip= true;
    }

    const expandType = LO_VIEW.get(expanded) ?? LO_VIEW.none;
    if (apiHandlesExpanded && expandType!==LO_VIEW.none) return;
    
    return (
        <ResultsPanel {...{key:'results', title,
                      searchDesc:searchDesc({showViewsSwitch, leftButtons, centerButtons, rightButtons, }),
                      expanded, standard}}
                      { ...content} />
    );
});



TriViewPanel.propTypes = {
    showViewsSwitch: PropTypes.bool,
    leftButtons: PropTypes.arrayOf( PropTypes.func ),
    centerButtons: PropTypes.arrayOf( PropTypes.func ),
    rightButtons: PropTypes.arrayOf( PropTypes.func ),
    coverageSide:  PropTypes.string,
    landingPage: PropTypes.object,
};

let lastSelected;

function getSelectedTab(idObj,coverageRight,showXyPlots,showFits,anyTables,anyPinnedCharts) {
    const tabIds= Object.entries(idObj).filter(([,v]) => v).map(([k]) => k);
    if (tabIds.includes(lastSelected)) return lastSelected;
    if (!anyTables) {
        if (showFits) return TAB_IDS.PINNED_IMAGE;
        if (anyPinnedCharts) return TAB_IDS.PINNED_CHART;
    }
    return coverageRight ? TAB_IDS.COVERAGE : showXyPlots ? TAB_IDS.ACTIVE_CHART : TAB_IDS.PINNED_CHART;
}

function makeKey(idObj) {
    return Object.entries(idObj)
        .filter(([,v]) => v)
        .map(([k]) => k)
        .join('-');
}



function RightSide({closeable, showXyPlots, showMeta, showFits, dataProductTableId, coverageRight, imagesWithCharts }) {
    const selectedTab = useStoreConnector(()=>getLayouInfo()?.rightSide?.selectedTab);
    const onTabSelect = (id) => {
        lastSelected= id;
        dispatchUpdateLayoutInfo({rightSide:{selectedTab:id}});
    };

    const viewerId = DEFAULT_PLOT2D_VIEWER_ID;
    const {showPinnedTab, activeLabel, pinnedLabel} = usePinnedChartInfo({viewerId});

    const {pinChartCnt=0,tableCnt=0}= getResultCounts() ?? {};
    const anyTables= Boolean(tableCnt);
    const anyPinnedCharts= Boolean(pinChartCnt);
    const idObj= {
        [TAB_IDS.ACTIVE_CHART]: anyTables && showXyPlots,
        [TAB_IDS.PINNED_CHART]: allowPinnedCharts() && showPinnedTab,
        [TAB_IDS.COVERAGE]: anyTables && (imagesWithCharts || coverageRight),
        [TAB_IDS.DP]: imagesWithCharts && showMeta,
        [TAB_IDS.PINNED_IMAGE]: imagesWithCharts && showFits,
        [TAB_IDS.PROPERTY_SHEET]:anyTables,
    };

    const style= {height: '100%'};
    const defaultSelected= getSelectedTab(idObj,coverageRight,showXyPlots,showFits,anyTables,anyPinnedCharts);


    if (idObj[TAB_IDS.PINNED_IMAGE] && Object.values(idObj).filter( (v) => v).length===1) {
        return makeFitsPinnedTab({id:TAB_IDS.PINNED_IMAGE,asTab:false});
    }


    return(
        <TabPanel {...{key:makeKey(idObj), value: selectedTab ?? defaultSelected, style, onTabSelect} } >
            {idObj[TAB_IDS.ACTIVE_CHART] && makeActiveChartTab({activeLabel, closeable, asTab:true, id:TAB_IDS.ACTIVE_CHART}) }
            {idObj[TAB_IDS.PINNED_CHART] && makePinnedChartTab({pinnedLabel, closeable, asTab:true, id:TAB_IDS.PINNED_CHART}) }
            {idObj[TAB_IDS.COVERAGE] && makeCoverageTab({id:TAB_IDS.COVERAGE})}
            {idObj[TAB_IDS.DP] && makeMultiProductViewerTab({dataProductTableId,id:TAB_IDS.DP})}
            {idObj[TAB_IDS.PINNED_IMAGE] && makeFitsPinnedTab({id:TAB_IDS.PINNED_IMAGE,asTab:true})}
            {idObj[TAB_IDS.PROPERTY_SHEET] && makePropertySheetTab({id:TAB_IDS.PROPERTY_SHEET})}
        </TabPanel>
    );
}

// pick the panel matching the viewer from which the chart was expanded - the active and pinned viewers have
// dedicated panels, any other viewer is rendered directly by its viewerId
function makeExpandedChart({closeable, expandedViewerId, chartId}) {
    if (expandedViewerId === PINNED_CHART_VIEWER_ID) {
        return makePinnedChartTab({chartExpandedMode: true, closeable});
    }
    if (!expandedViewerId || expandedViewerId === DEFAULT_PLOT2D_VIEWER_ID) {
        return makeActiveChartTab({chartExpandedMode: true, closeable});
    }
    return (<ActiveChartsPanel key={`res-expanded-chart-${expandedViewerId}`}
                               closeable={true} expandedMode={true}
                               viewerId={expandedViewerId} chartId={chartId}/>);
}

function makeActiveChartTab({activeLabel, chartExpandedMode, closeable, asTab, id}) {
    const chartpanel = (<ActiveChartsPanel closeable={closeable} expandedMode={chartExpandedMode}
                              useOnlyChartsInViewer={false}
                              tbl_group='main' addDefaultChart={true}/>);

    return asTab ? <Tab name={activeLabel} removable={false} id={id}>{chartpanel}</Tab> : chartpanel;
}

function makePinnedChartTab({pinnedLabel, chartExpandedMode, closeable, asTab,id}) {
    const chartpanel =(<PinnedChartPanel closeable={closeable} expandedMode={chartExpandedMode}
                             useOnlyChartsInViewer={false}
                             tbl_group='main' addDefaultChart={true}/>);

    return asTab ? <Tab name={pinnedLabel} removable={false} id={id} label={<ChartBadgeLabel labelStr={pinnedLabel}/>}>{chartpanel}</Tab> : chartpanel;
    }

function searchDesc({showViewsSwitch, leftButtons, centerButtons, rightButtons}) {

    const hasContent = showViewsSwitch || leftButtons || centerButtons || rightButtons;
    if (!hasContent) return  <div/>;

    return (
        <Stack {...{direction: 'row', justifyContent: 'space-between', marginBottom:'-1px'}}>
            <Stack direction='row'>
                {leftButtons?.map( (el) => el()) }
            </Stack>
            <Stack direction='row'>
                {centerButtons?.map( (el) => el()) }
            </Stack>
            <Stack direction='row'>
                {rightButtons?.map( (el) => el()) }
                <Box sx={{width: 1, px:1}}/>
            </Stack>
        </Stack>
    );
}

function makePropertySheetTab({id}) {
    return (
        <Tab key='rowDetails' name='Details' removable={false} id={id}>
            <PropertySheetAsTable
                slotProps={{ toolbar:{variant:'plain'}, root:{variant: 'plain'} }}
            />
        </Tab>
    );
}