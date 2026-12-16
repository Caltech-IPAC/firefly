/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */

import {Box} from '@mui/joy';
import {bool, func, string} from 'prop-types';
import React, {memo, useState, useEffect, useRef, useDeferredValue, use, Suspense} from 'react';
import {omit} from 'lodash';
import shallowequal from 'shallowequal';
import {getPlotViewById, getAllDrawLayersForPlot, getPlotViewProxyById} from '../PlotViewUtil.js';
import {ImageViewerView, getImageViewerDecorateSx} from './ImageViewerDecorate.jsx';
import {ExpandType} from '../VisConst';
import {dlRoot, visRoot} from '../VisStoreRoots';
import {extensionRoot} from '../../core/ExternalAccessCntlr.js';
import {MouseState, addImageMouseListener, lastMouseCtx} from '../VisMouseSync.js';
import {getPlotUIExtensionList} from '../../core/ExternalAccessUtils.js';
import {getWorkingTask} from '../../core/AppDataCntlr.js';
import {useStoreConnector} from '../../ui/SimpleComponent';
import {ImageViewStatusPanel} from './ImageViewerStatus';


const omitList= ['plotViewAry','activePlotId'];

function hasVisRootChanged(plotId,newVisRoot,oldVisRoot) {
    if (newVisRoot===oldVisRoot) return false;

    if (newVisRoot.activePlotId!==oldVisRoot.activePlotId &&
        (newVisRoot.activePlotId===plotId || oldVisRoot.activePlotId===plotId)) {
        return true;
    }
    if (getPlotViewById(newVisRoot,plotId)!==getPlotViewById(oldVisRoot,plotId)) return true;
    return !shallowequal(omit(newVisRoot,omitList), omit(oldVisRoot,omitList));  // compare certain keys in visRoot
}

function hasStateChanged(plotId, newState,oldState) {
    if (!oldState) return true;
    if (newState===oldState) return false;
    if (!shallowequal(newState.drawLayersAry,oldState.drawLayersAry)) return true;
    if (newState.extRoot!==oldState.extRoot) return true;
    return hasVisRootChanged(plotId,newState.vr,oldState.vr);
}

/**
 * Get the current state from the redux store.
 * if old state is passed then do and nothing important has changed then return the oldState. Returning oldstate
 * will keep the component from updating unnecessarily
 * @param {string} plotId
 * @param {Object} oldState
 * @return {Object}
 */
function getStoreState(plotId, oldState) {
    const vr= visRoot();
    const newState= {
        vr,
        plotView: getPlotViewById(vr,plotId),
        drawLayersAry: getAllDrawLayersForPlot(dlRoot(),plotId),
        extRoot: extensionRoot(),
        // read here, not in render: the React Compiler would cache a render-time read on plotId, hiding extensions added later
        extensionList: getPlotUIExtensionList(plotId),
    };
    return hasStateChanged(plotId,newState,oldState) ? newState : oldState;
}


const TEN_SECONDS= 10000;

export const ImageViewer= memo( ({showWhenExpanded=false, plotId, makeToolbar, makeLegend}) => {

    const [mousePlotId, setMousePlotId] = useState(lastMouseCtx().plotId);
    const {plotView,vr,drawLayersAry,extensionList} = useStoreConnector( (oldState) => getStoreState(plotId,oldState) );
    const {current:timeoutRef} = useRef({timeId:undefined});

    const deferredDrawLayersAry= useDeferredValue(drawLayersAry);
    const deferredMousePlotId= useDeferredValue(mousePlotId);

    useEffect(() => {
        const removeListener= addImageMouseListener((mState) => {
            setMousePlotId(mState.plotId);
            timeoutRef.timeId && clearTimeout(timeoutRef.timeId);
            timeoutRef.timeId= undefined;
            if (mState.mouseState!==MouseState.EXIT || mousePlotId!==plotId) return;
            timeoutRef.timeId= setTimeout(
                    () => {
                        timeoutRef.timeId= undefined;
                        if (lastMouseCtx().plotId===plotId) setMousePlotId(undefined);
                    }, TEN_SECONDS); // 10 seconds
        });
        return () => {
            timeoutRef.timeId && clearTimeout(timeoutRef.timeId);
            removeListener();
        };
    }, [mousePlotId, plotId]);


    if (!showWhenExpanded  && vr.expandedMode!==ExpandType.COLLAPSE) return false;
    if (!plotView) return false;


    return (
        <ImageViewerView {...{plotView,
                         makeToolbar,
                         makeLegend,
                         visRoot:vr,
                         drawLayersAry: deferredDrawLayersAry,
                         mousePlotId: deferredMousePlotId,
                         extensionList}} />
    );
});

ImageViewer.displayName= 'ImageViewer';
ImageViewer.propTypes= {
    plotId : string.isRequired,
    showWhenExpanded : bool,
    makeToolbar : func,
    makeLegend : func,
};


export function ImageViewerPlaceHolder({fromWorkingTask:task=false, plotId, ...rest}){
    const {pv, vr} = useStoreConnector(() => {
        const vr= visRoot();
        return {vr, pv: getPlotViewById(vr, plotId) ?? getPlotViewProxyById(vr, plotId)};
    });
    const decorateSx = getImageViewerDecorateSx(plotId, pv, vr);
    return task
        ? <WorkingTaskPlaceHolder {...rest} plotId={plotId} sx={decorateSx}/>
        : <MessagePlaceHolder {...rest} plotId={plotId} sx={decorateSx}/>;
}

ImageViewerPlaceHolder.propTypes= {
    plotId : string.isRequired,
    fromWorkingTask: bool,
    message : string,
    maskShowing: bool,
};

function MessagePlaceHolder({plotId,message,maskShowing=true,sx,children}){
    if (!plotId) return <div/>;
    return (
        <Box sx={sx}>
            <ImageViewStatusPanel {...{
                maskShowing, messageShowing:Boolean(message || children),useMessageAlpha:true,
                slotProps :{ message: { text: message} },
            }}>
                {children}
            </ImageViewStatusPanel>
        </Box>
    );
}


function WorkingTaskPlaceHolder({plotId,children,message:defMessage,sx}){
    const {promise,message=defMessage}= useStoreConnector( () => getWorkingTask(plotId)  ) ?? {};
    const Empty= ({promise}) => void (promise && use(promise));
    const workingPanel= (
        <ImageViewStatusPanel {...{
            maskShowing:true, messageShowing:Boolean(message || children),useMessageAlpha:true,
            slotProps :{ message: { text: message} },
        }}>
            {children}
        </ImageViewStatusPanel>
    );
    return (
        <Box sx={sx}>
            <Suspense fallback={workingPanel}>
                <Empty promise={promise}/>
            </Suspense>
        </Box>
    );
}
