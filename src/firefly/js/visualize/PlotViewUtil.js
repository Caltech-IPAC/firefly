/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */
import {flux} from '../core/ReduxFlux';
import {visRoot} from './VisStoreRoots';
import {
    CANVAS_DL_ID_START, CANVAS_IMAGE_ID_START, DEFAULT_COVERAGE_PLOT_ID,
    DEFAULT_COVERAGE_VIEWER_ID, DELETE_PLOT_VIEW, ExpandType
} from './VisConst';
import {has, isArray, isEmpty, isObject, isString, isUndefined} from 'lodash';
import shallowequal from 'shallowequal';
import {memorizeLastCall, splitByWhiteSpace} from '../util/WebUtil';
import {Band} from './Band';
import CysConverter, {CCUtil} from './CsysConverter';
import {getNumberHeader, HdrConst} from './FitsHeaderUtil.js';
import {getViewer} from './MultiViewCntlr.js';
import {
    getCenterPtOfPlot, getRotationAngle, isEastLeftOfNorth, isPlotNorth
} from './WebPlotAnalysis';
import {getPlotGroupById} from './PlotGroup.js';
import {makeTransform} from './PlotTransformUtils.js';
import {PlotAttribute} from './PlotAttribute.js';
import PlotState, {Operation} from './PlotState.js';
import {makeDevicePt, makeImagePt, makeWorldPt, pointEquals} from './Point.js';
import {getWavelength} from './projection/Wavelength.js';
import {removeRawData} from './rawData/RawDataCache.js';
import {hasLocalStretchByteDataInStore} from './rawData/RawDataOps.js';
import {computeDistance, WAVELENGTH_UNITS} from './VisUtil';
import {isHiPS, isHiPSAitoff, isImage} from './WebPlot.js';


/**
 * 
 * @param {VisRoot | PlotView[]| undefined} ref
 * @param {String} [plotGroupId] return only the PlotViews with the same group id, if undefined return all
 * @returns {PlotView[]}
 */
export function getPlotViewAry(ref, plotGroupId= undefined) {
    if (!ref) return undefined;
    let pvAry;
    if (ref.plotViewAry && has(ref,'activePlotId')) { // I was passed the visRoot
        pvAry= ref.plotViewAry;
    }
    else if (isArray(ref) && ref.length>0 && ref[0].plotId)  { // passed a plotViewAry
        pvAry= ref;
    }
    if (!plotGroupId) return pvAry ?? [];
    return (pvAry ?? []).filter( (pv) => pv.plotGroupId===plotGroupId);
}

/**
 * Take a visRoot, a plotViewAry, or a plotView and find the primePlot.  plotId is required when passing
 * a plotViewAry. plotId is ignored when passing a plotView.  It is optional when passed a visRoot. 
 * When plotId is not included with visRoot it uses the activePlotId.
 *
 * last call results are cached, for optimizations, after 2000 calls cached calls are about 3 times faster.
 *
 * @param {PlotView[]|PlotView|VisRoot} ref this can be the visRoot or the plotViewAry, or a plotView Object.
 * @param {string} [plotId] the plotId, required with plotViewAry, ignored for  plotView, optional with visRoot
 * @returns {WebPlot|undefined} the plot, or undefined if it is not found
 */
export const primePlot= memorizeLastCall( (ref,plotId) => {
    let pv;
    if (!ref) return;
    if (!isString(plotId)) plotId= '';
    if (ref.plotViewAry) { // I was passed the visRoot, use either plot it or the active plot id
        pv= getPlotViewById(ref, plotId ? plotId : ref.activePlotId);
    }
    else if (plotId && isArray(ref) && ref.length>0 && ref[0].plotId) { //i was passed a plotViewAry
        pv= ref.find( (pv) => pv.plotId===plotId);
    }
    else if (isPlotView(ref)) { // i was passed a plotView
        pv= ref;
    }
    return (pv && pv.primeIdx>=0) ? pv.plots[pv.primeIdx] : undefined;
},4);



/**
 * get the PlotView by id
 * last call results are cached, for optimizations, after 2000 calls cached calls are about 2 times faster.
 * cache is hit about 1.5 times for every non-cache all
 *
 * @param {VisRoot | PlotView[] | undefined } ref this can be the visRoot object or a plotViewAry array.
 * @param {string} plotId
 *
 * @returns {PlotView|undefined} the plot view object, or undefined if it is not found
 */
export const getPlotViewById= memorizeLastCall( (ref,plotId) =>{
    if (!plotId || !ref) return undefined;
    const plotViewAry= getPlotViewAry(ref);
    if (!plotViewAry) return undefined;
    return plotViewAry.find( (pv) => pv.plotId===plotId);
},4);


/**
 * get the newest version of a plot or a plotview from the store
 * important - do not call from a reducer
 * @param {WebPlot|PlotView|undefined} plotOrPv
 * @return {WebPlot|PlotView|undefined} the new version
 */
export function refreshP(plotOrPv) {
    if (!plotOrPv?.plotId) return;
    if (isPlotView(plotOrPv)) return getPlotViewById(visRoot(), plotOrPv.plotId);
    if (plotOrPv.plotImageId) return primePlot(visRoot(), plotOrPv.plotId);
}

/**
 * Look up a plot view by id. Unlike currentP(), a missing plotId finds nothing instead of the active plot view,
 * !!! important - do not call from a reducer
 * @param {string} plotId
 * @return {{pv:PlotView, plot:WebPlot, plotId:String, active:boolean}}
 */
export const getP= (plotId) => plotId ? currentP(plotId) : {pv:undefined, plot:undefined, active:false, plotId:undefined};



/**
 * return a object with PlotView, prime WebPlot for the PlotView, the plotId, and is active3
 * !!! important - do not call from a reducer
 * @param {String} [plotId] - if defined return the PlotView and prime WebPlot for that plotId, if undefined return the active.
 * @return {{pv:PlotView, plot:WebPlot, plotId:String, active:boolean}}
 */
export function currentP(plotId) {
    const vr= visRoot();
    const pv= plotId ? getPlotViewById(vr, plotId) : getActivePlotView(vr);
    const currentPlotId= pv?.plotId;
    return {pv, plot:primePlot(pv), plotId: currentPlotId , active:isActivePlotView(vr, currentPlotId)};
}


export const getPlotViewIdxById= (ref,plotId) =>
                    plotId && getPlotViewAry(ref)?.findIndex( (pv) => pv.plotId===plotId);

export function getPlotGroupIdxById(ref,plotGroupId) {
    const plotGroupAry= ref?.plotGroupAry ? ref.plotGroupAry : ref;
    return plotGroupAry?.findIndex( (pg) => pg.plotGroupId===plotGroupId);
}

export function getPlotViewProxyById(visRoot,plotId) {
    if (!plotId || !visRoot) return undefined;
    if (!visRoot.plotProxyAry?.length) return undefined;
    return visRoot.plotProxyAry.find( (p) => p.plotId===plotId);
}

/**
 * @param {PlotView[]|PlotView|VisRoot|CysConverter|WebPlot} ref this can be the visRoot or the plotViewAry, or a plotView Object.
 * @param {Boolean} includeNoncelestial if True include non-celestial coordinate systems into consideration
 * @return {boolean} true if there is a projection for recognized celestial system by default or,
 *  if unrecognizedCelestial is true, for any coordinate system with recognized projection algorithm.
 */
export function hasWCSProjection(ref, includeNoncelestial=false) {
    if (!ref) return false;
    const projection= ref.projection ?? primePlot(ref)?.projection;
    const hasProjection = Boolean(projection?.isSpecified() && projection?.isImplemented());
    return includeNoncelestial ? hasProjection : hasProjection && projection?.coordSys?.isCelestial();
}

/**
 * Return an array of plotId's that are in the plot group associated with the the pvOrId parameter.
 * @param {VisRoot} visRoot - root of the visualization object in store
 * @param pvOrId this parameter will take the plotId string or a plotView object
 * @returns {Array.<String>}
 */
export function getPlotViewIdListByPositionLock(visRoot, pvOrId) {
    if (!pvOrId) return [];
    const pv= isString(pvOrId) ? getPlotViewById(visRoot,pvOrId) : pvOrId;
    if (!visRoot.positionLock) return [pv.plotId];
    return visRoot.plotViewAry
        .map( (pv) => pv.plotId)
        .filter( (id) => getPlotViewById(visRoot,id)?.plots?.length );
}
/**
 * Return an array of plotId's that are in the plot group associated with the pvOrId parameter.
 * @param {VisRoot} visRoot - root of the visualization object in store
 * @param pvOrId this parameter will take the plotId string or a plotView objects
 * @returns {Array.<String>}
 */
export function getPlotViewIdListInOverlayGroup(visRoot,pvOrId) {
    if (!pvOrId) return [];
    const pv= (typeof pvOrId ==='string') ? getPlotViewById(visRoot,pvOrId) : pvOrId;
    if (!pv) return [];
    const gid= pv.plotGroupId;
    const group= getPlotGroupById(visRoot,gid);
    if (!hasOverlayColorLock(pv,group) ) return [pv.plotId];
    return  visRoot.plotViewAry.filter( (pv) => pv.plotGroupId===gid).map( (pv) => pv.plotId);
}


/**
 * return an array of plotIds that are all under visRoot and based on the overlay/color lock of the group associated
 * with the pvOrId parameter
 * @param visRoot
 * @param pvOrId
 * @param hasPlots
 * @param plotTypeMustMatch
 * @returns {Array.<string>}  plotId Array
 */
export function getAllPlotViewIdByOverlayLock(visRoot, pvOrId, hasPlots=false, plotTypeMustMatch) {
    if (!pvOrId) return [];
    const majorPv= (typeof pvOrId ==='string') ? getPlotViewById(visRoot,pvOrId) : pvOrId;
    if (!majorPv) return [];
    const gid= majorPv.plotGroupId;
    const group= getPlotGroupById(visRoot,gid);
    const locked= hasOverlayColorLock(majorPv,group);

    if (!locked) {
        return [majorPv.plotId];
    } else {
        return visRoot.plotViewAry.filter((pv) => !hasPlots || pv.plots?.length)
            .filter((pv) => !plotTypeMustMatch || isImage(primePlot(pv))===isImage(primePlot(majorPv)))
            .map((pv) => pv.plotId);
    }
}


/**
 * Is this plotview the active one
 * @param {VisRoot} visRoot - root of the visualization object in store
 * @param {string} plotId
 * @returns {boolean} is active, there will be only one active at a time
 */
export const isActivePlotView= (visRoot,plotId) => visRoot.activePlotId===plotId;

/**
 * Get the active PlotView from the store
 * @param {VisRoot} visRoot - root of the visualization object in store
 * @return {PlotView} the active plot view
 */
export const getActivePlotView= (visRoot) => visRoot?.plotViewAry?.find( (pv) => pv.plotId===visRoot.activePlotId);

/**
 *
 * @param {WebPlot|PlotView} plotOrPv plot or plotView object.  if a PlotView then it test the primePlot of the plotView
 * @return {boolean} true if three color false if not or plot is null
 */
export function isThreeColor(plotOrPv) {
    if (!plotOrPv) return false;
    const plot= isPlotView(plotOrPv) ? primePlot(plotOrPv) : plotOrPv;
    return Boolean(plot?.plotState.isThreeColor());
}

/**
 * Get the plot state of the image the plot was first made from. After a crop the plot state is the cropped image's,
 * so the crop saves the state from before it in an attribute. The server finds the files from the state.
 * @param {WebPlot} plot
 * @return {PlotState}
 */
export function getOriginalPlotState(plot) {
    const {plotState, attributes}= plot;
    // attributes can be copied to a plot that is not cropped, for example by converting to HiPS and back
    const preCropState= plotState.hasOperation(Operation.CROP) && attributes?.[PlotAttribute.PRE_CROP_STATE];
    return preCropState ? PlotState.parse(preCropState) : plotState;
}

/**
 * Return true if this is a PlotView object
 * @param obj
 * @return boolean
 */
const isPlotView= (obj) =>
           isObject(obj) && Boolean(obj.plots && obj.plotId && obj.viewDim && obj.overlayPlotViews && obj.plotViewCtx);


/**
 *
 * @param {PlotView|undefined} pv
 * @param {String} imageOverlayId
 * @return {OverlayPlotView|undefined}
 */
export const getOverlayById= (pv, imageOverlayId) =>
                       pv?.overlayPlotViews.find( (opv) => opv.imageOverlayId===imageOverlayId);


/**
 *
 * @param {VisRoot | PlotView[] | undefined } ref
 * @param {string} plotId
 * @param imageOverlayId
 * @return {OverlayPlotView}
 */
export const getOverlayByPvAndId = (ref,plotId,imageOverlayId) =>
                                   getOverlayById(getPlotViewById(ref,plotId),imageOverlayId);



export function removeRawDataByPlotView(pv) {
    pv?.plots.forEach( (p) => removeRawData(p.plotImageId,p.plotState));
    pv?.overlayPlotViews?.forEach( (opv) => {
        opv.plots.forEach( (p) => p?.plotImageId && removeRawData(p.plotImageId,p.plotState) );
    } );
}

/**
 * construct an array of drawing layer from the store
 * @param ref - the root of the drawing layer controller or the master array of all drawing layers
 * @param plotId
 * @param mustBeVisible
 * @return {Array}
 */
export function getAllDrawLayersForPlot(ref,plotId,mustBeVisible=false) {
    if (!ref) return undefined;
    if (!plotId) return [];
    const dlAry= ref.drawLayerAry ? ref.drawLayerAry : ref;
    if (isEmpty(dlAry)) return [];
    if (mustBeVisible) {
        return dlAry.filter( (dl) => dl.visiblePlotIdAry.includes(plotId));
    }
    else {
        return dlAry.filter( (dl) => dl.plotIdAry.includes(plotId));
    }
}


export function getConnectedPlotsIds(ref, drawLayerId, mustBeVisible=false) {
    if (!ref) return [];
    const dlAry= ref.drawLayerAry ? ref.drawLayerAry : ref;
    const dl= getDrawLayerById(dlAry,drawLayerId);
    if (!dl) return [];
    const ary= mustBeVisible ? dl.visiblePlotIdAry : dl.plotIdAry;
    return dl ? ary : [];
}


/**
 * get the first found drawing layer of type 'typeId'
 * @param {DrawLayer[]|DrawLayerRoot} ref - the root of the drawing layer controller or the master array of all drawing layers
 * @param typeId
 * @return {object} the draw layer
 */
export function getDrawLayerByType(ref,typeId) {
    if (!ref) return undefined;
    const dlAry= ref.drawLayerAry ? ref.drawLayerAry : ref;
    return dlAry.find( (dl) => dl.drawLayerTypeId===typeId);
}

/**
 * get all drawing layers of type 'typeId'
 * @param {DrawLayer[]|DrawLayerRoot} ref - the root of the drawing layer controller or the master array of all drawing layers
 * @param typeId
 * @return {Array.<DrawLayer>} the draw layer
 */
export function getDrawLayersByType(ref,typeId) {
    if (!ref) return undefined;
    const dlAry= ref.drawLayerAry ? ref.drawLayerAry : ref;
    return dlAry.filter( (dl) => dl.drawLayerTypeId===typeId);
}

/**
 *
 * @param {Array.<DrawLayer>|DrawLayerRoot} ref - the root of the drawing layer controller or the master array of all drawing layers
 * @param id draw layer id
 * @returns {DrawLayer|undefined} the draw layer or undefined if not found
 */
export function getDrawLayerById(ref,id) {
    if (!ref) return undefined;
    const dlAry= ref.drawLayerAry ? ref.drawLayerAry : ref;
    return dlAry.find( (dl) => dl.drawLayerId===id);
}

/**
 * UNTESTED - I think I will need this eventually
 * @param {DrawLayer[]|DrawLayerRoot} ref - the root of the drawing layer controller or the master array of all drawing layers
 * @param {string} displayGroupId
 * @return {Array} the draw layer
 */
export function getDrawLayersByDisplayGroup(ref,displayGroupId) {
    const dlAry= ref.drawLayerAry ? ref.drawLayerAry : ref;
    return dlAry.find( (dl) => dl.displayGroupId===displayGroupId);
}

/**
 * True is the drawing layer is visible
 * @param {Object} dl the drawLayer
 * @param {string} plotId
 * @returns {boolean}
 */
export function isDrawLayerVisible(dl, plotId) { return dl ? dl.visiblePlotIdAry.includes(plotId) : false; }

export function isDrawLayerAttached(dl, plotId) { return dl ? dl.plotIdAry.includes(plotId) : false; }

/**
 *
 * @param plotId
 * @param dl
 * @return {*}
 */
export function getLayerTitle(plotId,dl) {
    if (!dl.autoFormatTitle) return dl.title;
    return isObject(dl.title) ? dl.title[plotId] : dl.title;
}


//--------------------------------------------------------------
//--------------------------------------------------------------
//--------- general functions
//--------------------------------------------------------------
//--------------------------------------------------------------


/**
 *
 * @param {VisRoot} visRoot
 * @param plotId
 */
export function plotInActiveGroup(visRoot, plotId) {
    if (!visRoot?.activePlotId) return false;
    const pv= getPlotViewById(visRoot, plotId);
    const activePv= getPlotViewById(visRoot, visRoot.activePlotId);
    return (pv.plotGroupId===activePv.plotGroupId);
}

/**
 * make an array of plot starts from the primary plot and all its image overlays
 * @param pv
 * @return {Array}
 */
export function getPlotStateAry(pv) {
    const overlayStates= pv.overlayPlotViews.map( (opv) => opv.plot?.plotState).filter( (s) => s);
    const p= primePlot(pv);
    const pvStateAry= p ? [p.plotState] : [];
    return [...pvStateAry, ...overlayStates];
}


/**
 * @param {PlotView} pv
 * @param {PlotGroup} plotGroup
 * @return {boolean}
 */
export function hasOverlayColorLock(pv,plotGroup) {
    return Boolean(plotGroup?.overlayColorLock && pv?.plotGroupId===plotGroup?.plotGroupId);
}

/**
 * find the plot group from the array
 * @param {string} plotGroupId
 * @param plotGroupAry
 * @return {*}
 */
export function findPlotGroup(plotGroupId, plotGroupAry) {
    if (!plotGroupId || !plotGroupAry) return undefined;
    return plotGroupAry.find( (pg) => pg.plotGroupId===plotGroupId);
}

/**
 * based on groupLock return an array which will either contain one plotView or the whole group
 * @param {Array.<PlotView>} plotViewAry
 * @param {string} plotId
 * @param {PlotGroup} plotGroup
 * @param {boolean} forceAllInGroup
 * @return {Array.<PlotView>}
 */
export function getOnePvOrGroup(plotViewAry, plotId,plotGroup, forceAllInGroup= false) {
    const groupLock= hasOverlayColorLock(getPlotViewById(plotViewAry,plotId),plotGroup) || forceAllInGroup;
    return groupLock ?
        plotViewAry.filter( (pv) => pv.plotGroupId===plotGroup.plotGroupId) :
        [getPlotViewById(plotViewAry,plotId)];
}


export const primePlotType= (pv) => primePlot(pv)?.plotType ?? 'image';


/**
 * Perform an operation on all the PlotViews in a group except the source, get the plotViewAry and group from the store.
 * The operations are only performed if the group is locked.
 * @param {VisRoot} visRoot - root of the visualization object in store
 * @param {PlotView|undefined} sourcePv
 * @param {Function} operationFunc
 * @param {boolean} ignoreThreeColor
 * @param {boolean} anyPlotType
 * @return {Array} new plotView array after the operation
 */
export function operateOnOthersInOverlayColorGroup(visRoot,sourcePv,operationFunc, ignoreThreeColor=false, anyPlotType= false) {
    if (!sourcePv) return;
    const plotGroup= getPlotGroupById(visRoot,sourcePv.plotGroupId);
    const srcType= primePlotType(sourcePv);
    if (hasOverlayColorLock(sourcePv,plotGroup)) {
        visRoot.plotViewAry.forEach( (pv) => {
            if (ignoreThreeColor && isThreeColor(primePlot(pv))) return;
            if (pv.plotGroupId===sourcePv.plotGroupId && pv.plotId!==sourcePv.plotId &&
                (primePlotType(pv)===srcType || anyPlotType))  {
                operationFunc(pv);
            }
        });
    }
}

/**
 *
 * @param {VisRoot} visRoot
 * @param {PlotView} sourcePv
 * @param {Function} operationFunc
 * @param {boolean} ignoreThreeColor
 * @param {boolean} anyPlotType
 */
export function operateOnOthersInPositionGroup(visRoot,sourcePv,operationFunc, ignoreThreeColor=false, anyPlotType= false) {
    const srcType= primePlotType(sourcePv);
    if (visRoot.positionLock) {
        visRoot.plotViewAry.forEach( (pv) => {
            if (ignoreThreeColor && isThreeColor(primePlot(pv))) return;
            if (pv.plotId!==sourcePv.plotId && (primePlotType(pv)===srcType || anyPlotType))  {
                operationFunc(pv);
            }
        });
    }
}



/**
 * Perform an operation on all the PlotViews in a group except the source a return a new version of the plotViewAry
 * The operations are only performed if the group is locked.
 * Typically used inside of reducer
 * @param {VisRoot} vr
 * @param sourcePv
 * @param plotViewAry
 * @param {boolean} matchAnyType matching across plot types ie, would return a hips or an image
 * @param {Function} operationFunc the function to operate on the other plot views
 * @param {PlotView} operationFunc.param pv the PlotView to operate on
 * @return {Array.<PlotView>} new plotView array after the operation
 */
export function matchPlotViewByPositionGroup(vr, sourcePv, plotViewAry, matchAnyType, operationFunc) {
    const srcType= primePlotType(sourcePv);
    if (vr.positionLock) {
        plotViewAry= plotViewAry.map( (pv) => {
            return (pv.plotId!==sourcePv?.plotId && (primePlotType(pv)===srcType || matchAnyType)) ?
                operationFunc(pv) : pv;
        });
    }
    return plotViewAry;
}


/**
 * perform an operation on a plotView or its related group depending on the lock state.
 * Typically, used inside of reducer.
 * @param {boolean} toAll
 * @param {Array.<PlotView>} plotViewAry plotViewAry
 * @param {string} plotId the that is primary.
 * @param {boolean} matchAnyType matching across plot types ie, would return a hips or an image
 * @param {Function} operationFunc the function to operate on the other plot views
 * @param {PlotView} operationFunc.param pv the PlotView to operate on
 * @return {Array.<PlotView>|undefined} new plotViewAry if plotId has no PlotView
 */

export function applyToOnePvOrAll(toAll, plotViewAry, plotId, matchAnyType, operationFunc) {
    const sourcePv= getPlotViewById(plotViewAry,plotId);
    if (!sourcePv) return;
    const srcType= primePlotType(sourcePv);
    return plotViewAry.map( (pv) => {
        if (pv.plotId===plotId) return operationFunc(pv);
        else if (toAll && (primePlotType(pv)===srcType || matchAnyType) ) return operationFunc(pv);
        else return pv;
    });
}

export function applyToOnePvOrOverlayGroup(plotViewAry, plotId,plotGroup,matchAnyType, operationFunc) {
    const sourcePv= getPlotViewById(plotViewAry,plotId);
    if (!sourcePv) return;
    const srcType= primePlotType(sourcePv);
    const groupLock= plotGroup && hasOverlayColorLock(sourcePv,plotGroup);
    return plotViewAry.map( (pv) => {
        if (pv.plotId===plotId) {
            return operationFunc(pv);
        }
        else if (groupLock && pv.plotGroupId===plotGroup.plotGroupId && (primePlotType(pv)===srcType || matchAnyType) ) {
            return operationFunc(pv);
        }
        else {
            return pv;
        }
    });
}


/**
 * First find the PlotView with the plotId, then clone the PlotView with the changes specified in the object.
 * Then return a new PlotView array with the changes.
 * @param {PlotView[]|VisRoot} ref visRoot or plotViewAry
 * @param {string} plotId
 * @param {Object} obj fields to replace
 * @return {Array.<PlotView>}
 */
export const clonePvAry= (ref, plotId, obj) =>
              getPlotViewAry(ref)?.map( (pv) => pv.plotId===plotId ? {...pv,...obj} : pv);

/**
 * make a new copy of the plotview array with the passed plotView replacing the old one
 * @param ref visRoot or plotViewAry
 * @param {PlotView} plotView
 * @return {Array.<PlotView>}
 */
export const clonePvAryWithPv= (ref, plotView) =>
              getPlotViewAry(ref)?.map( (pv) => pv.plotId===plotView.plotId ? plotView : pv);

/**
 * Find a plot by id in a PlotView
 * @param {PlotView} plotView
 * @param {string} plotImageId
 * @return {WebPlot}
 */
export const findPlot= (plotView, plotImageId) => plotView?.plots.find( (p) => plotImageId===p.plotImageId);


/**
 *
 * @param {PlotView} pv plot view
 * @return {boolean}
 */
export function isMultiImageFitsWithSameArea(pv) {
    if (!isMultiImageFits(pv)) return false;
    const plot= primePlot(pv);
    const {dataWidth:w, dataHeight:h} = plot;

    const ic1= makeImagePt(0,0);
    const ic2= makeImagePt(w,0);
    const ic3= makeImagePt(0,h);
    const ic4= makeImagePt(w,h);

    const projName= plot.projection.getProjectionName();
    const cc= CysConverter.make(plot);

    const c1= cc.getWorldCoords(ic1);
    const c2= cc.getWorldCoords(ic2);
    const c3= cc.getWorldCoords(ic3);
    const c4= cc.getWorldCoords(ic4);
    if (!c1 || !c2 || !c3 || !c4) return false;

    return pv.plots.every( (p) => {
        if (w!==p.dataWidth || h!==p.dataHeight) return false;
        if (projName!==p.projection.getProjectionName()) return false;

        const pCC= CysConverter.make(p);
        const iwc1= pCC.getWorldCoords(ic1);
        const iwc2= pCC.getWorldCoords(ic2);
        const iwc3= pCC.getWorldCoords(ic3);
        const iwc4= pCC.getWorldCoords(ic4);
        if (!iwc1 || !iwc2 || !iwc3 || !iwc4) return false;

        return (pointEquals(iwc1,c1) && 
                pointEquals(iwc2,c2) && 
                pointEquals(iwc3,c3) && 
                pointEquals(iwc4,c4) );
    });
}

/**
 * get the WorldPt that is at the center of the plots projection
 * @param plot
 * @return {WorldPt}
 */
export function getCenterOfProjection(plot) {
    return plot && makeWorldPt(plot.projection.header.crval1, plot.projection.header.crval2,  plot.imageCoordSys);
}


/**
 * Find the point in the plot that is at the center of the display.
 * The point returned is in ImagePt coordinates.
 * We return it in and ImagePt not screen because if the plot is zoomed the image point will still
 * be what we want in the center. An alternate scrollX and scrollY may be passed otherwise the current
 * scrollX and scrollY is used.
 *
 * @param {PlotView} plotView
 * @param {number} [scrollX] optional scrollX, if not defined use plotView.scrollX
 * @param {number} [scrollY] optional scrollY, if not defined use plotView.scrollY
 * @return {ImagePt|undefined} the center point
 */
export function findCurrentCenterPoint(plotView,scrollX,scrollY) {
    const plot= primePlot(plotView);
    if (!plot) return undefined;
    const {viewDim}= plotView;

    let cc;
    if (!isUndefined(scrollX) && !isUndefined(scrollY)) { //case scrollX && scrollY are passed
        const trans= makeTransform(0,0, scrollX, scrollY,  plotView.rotation, plotView.flipX, plotView.flipY, viewDim);
        cc= CysConverter.make(plot,trans);
    }
    else if (isUndefined(plotView.scrollX) || isUndefined(plotView.scrollY)) { //case scrollX && scrollY not pass and that are not defined in plotview, use 0,0
        const trans= makeTransform(0,0, 0, 0,  plotView.rotation, plotView.flipX, plotView.flipY, viewDim);
        cc= CysConverter.make(plot,trans);
    }
    else { // case scrollX && scrollY not passed and we get then  from plotView
        cc= CysConverter.make(plot);
    }
    return cc.getImageCoords(makeDevicePt(viewDim.width/2, viewDim.height/2));
}


/**
 *
 * @param {Array.<PvNewPlotInfo>} pvNewPlotInfoAry
 * @param {String} plotId - plotId to test
 * @return {boolean}
 */
export function isPlotIdInPvNewPlotInfoAry(pvNewPlotInfoAry, plotId) {
    if (!pvNewPlotInfoAry || !plotId) return false;
    return pvNewPlotInfoAry.some( (npi) => npi.plotId===plotId);
}

/**
 * @typedef {Object} Canvas
 * @prop id
 */

/**
 *
 * @param {Canvas} c
 * @param {String} start
 * @param {String} plotId
 * @return {number}
 */
const getCanvasIdx= (c,start,plotId) => Number(c.id.substring(start.length, c.id.length - plotId.length - 1));

export function getCorners(plot) {
    if (!plot) return null;
    const cc= CysConverter.make(plot);
    const {dataWidth:w, dataHeight:h} = plot;

    const c1= cc.getWorldCoords(makeImagePt(0,0));
    const c2= cc.getWorldCoords(makeImagePt(w,0));
    const c3= cc.getWorldCoords(makeImagePt(w,h));
    const c4= cc.getWorldCoords(makeImagePt(0,h));
    if (!c1 || !c2 || !c3 || !c4) return null;
    return [c1,c2,c3,c4];
}


/**
 *
 * @param plotId
 * @return {Array.<Canvas>}
 */
export function getAllCanvasLayersForPlot(plotId) {
    const cAry= [...document.getElementsByTagName('canvas')];
    const layers= cAry.filter( (canvas) => canvas.id && canvas.id.endsWith(plotId));

    const imageLayers= layers.filter( (canvas) => canvas.id.startsWith(CANVAS_IMAGE_ID_START))
        .sort( (c1,c2) => {
            const n1= getCanvasIdx(c1,CANVAS_IMAGE_ID_START,plotId);
            const n2= getCanvasIdx(c2,CANVAS_IMAGE_ID_START,plotId);
            return n1-n2;
        });
    const dlLayers= layers.filter( (canvas) => canvas.id.startsWith(CANVAS_DL_ID_START))
        .sort( (c1,c2) => {
            const n1= getCanvasIdx(c1,CANVAS_DL_ID_START,plotId);
            const n2= getCanvasIdx(c2,CANVAS_DL_ID_START,plotId);
            return n1-n2;
        });
    return [...imageLayers,...dlLayers];
}

/**
 *
 * @param {PlotView|WebPlot} plotOrPv
 * @param {number} [alternateZoomFactor]
 * @return {number|boolean} fov in degrees, or false if it can't be computed
 */
export function getFoV(plotOrPv, alternateZoomFactor) {
    if (!plotOrPv) return false;
    const plot= isPlotView(plotOrPv) ? primePlot(plotOrPv) : plotOrPv;
    const {width, height} = plot.viewDim;
    const cc = CysConverter.make(plot);
    if (!cc || !width || !height) return false;
    const allSkyImage= Boolean(plot.projection.isWrappingProjection());
    if (alternateZoomFactor) cc.zoomFactor= alternateZoomFactor;
    const pt1 = cc.getWorldCoords(makeDevicePt(1, height / 2));
    const pt2 = (allSkyImage) ? cc.getWorldCoords(makeDevicePt(width/2, height / 2))  :
        cc.getWorldCoords(makeDevicePt(width - 1, height / 2));

    const dist= (pt1 && pt2) && computeDistance(pt1, pt2);
    if (dist) return allSkyImage ? dist*2 : dist;

    if (isHiPS(plot)) {
        return isHiPSAitoff(plot) ? 360 : 180;
    }
    else if (allSkyImage) {
        return 360;
    }
    else { // not allsky image, but computation is outside of projection, use an alternate approach
        const ip1=  cc.getWorldCoords(makeImagePt(0, 0));
        const ip2=  cc.getWorldCoords(makeImagePt(plot.dataWidth, 0));
        const idist= (ip1 && ip2) && computeDistance(ip1, ip2);
        if (!idist) return false;
        return alternateZoomFactor ?
            (width/(plot.dataWidth*alternateZoomFactor)) * idist :
            (width/plot.screenSize.width) * idist;
    }
}



// =============================================================
// =============================================================
// ------------  Cube and Multi Image FITS functions -----------
// =============================================================
// =============================================================

/**
 * Find if there are cubes or images
 * @param {PlotView} pv
 * @return {boolean} true if there are cubes or images
 */
export const isMultiImageFits= (pv) => pv.plots.length>1 && !isHiPS(primePlot(pv));

/**
 * Does the image file have more than one HDU
 * @param {PlotView} pv
 * @return {boolean} true if this file has more than one HDU
 */
export const isMultiHDUFits= (pv) => Boolean(pv?.plotViewCtx.multiHdu);

/**
 * @param {PlotView} pv
 * @return {Array.<number>|false}
 */
export const getHduPlotStartIndexes= (pv) => pv?.plotViewCtx.hduPlotStartIndexes;

/**
 * @param {PlotView} pv
 * @return {Number}
 */
export const getHDUCount= (pv) => getHduPlotStartIndexes(pv)?.length ?? 0;


/**
 * Count the number of cubes
 * @param {PlotView} pv
 * @return {number} the number of cubes, 0 if none
 */
export function getNumberOfCubesInPV(pv) {
    if (!pv || !isImage(primePlot(pv)) ) return 0;
    return pv.plotViewCtx.cubeCnt;
}

/**
 * Get the total number of planes in the cube of the plot either image or hips
 * @param {PlotView|WebPlot} plotOrPv
 * @return {number} the number of cube planes, 0 if this is not a cube
 */
export const getCubeLength= (plotOrPv) => {
    const plot= isPlotView(plotOrPv) ? primePlot(plotOrPv) : plotOrPv;
    if (!plot) return 0;
    if (isImage(plot)) {
        if (!isCube(plot)) return 0;
        return plot.cubeCtx.cubeLength;
    }
    else {
        return (plot.cubeDepth>1) ? plot.cubeDepth : 0;
    }
};


/**
 * Get the HDU of this primaryPlot in the FITS file
 * @param {PlotView} pv
 * @return {number} the HDU number, single images will always return 0
 */
export function getPrimaryPlotHdu(pv) {
    if (!pv) return 0;
    const p= primePlot(pv);
    if (!isImage(p)) return 0;
    return p ? getHDU(p) : 0;
}

/**
 * Get the HDU of this image in the FITS file, this is not the index of the HDU of load images since there
 * might be tables in between images
 * @param {WebPlot|undefined} plot
 * @return {number} the HDU number, single images will always return 0
 */
export const getHDU= (plot) => getNumberHeader(plot,HdrConst.SPOT_EXT,0);

/**
 *
 * @param {PlotView|undefined} pv
 * @param {WebPlot|undefined} plot
 * @return {number}
 */
export function getHDUIndex(pv, plot= undefined) {
    if (!pv) return 0;
    const p= plot ||  primePlot(pv);
    const plotIdx= pv.plots.findIndex( (testP) => testP===p);
    const startIndexes= getHduPlotStartIndexes(pv);
    if (!startIndexes) return 0;
    const hduIdx= startIndexes.findIndex( (value,arrayIdx) => value<=plotIdx && (arrayIdx===startIndexes.length-1 || startIndexes[arrayIdx+1]>plotIdx ));
    return hduIdx;
}

/**
 * Find if there are image cube this this plotview
 * @param {PlotView|undefined} pv
 * @return {boolean} true if there are any image cube in the PlotView
 */
export const hasImageCubes = (pv) => getNumberOfCubesInPV(pv)>0;

/**
 * get the plane index of this plot in a cube either hips or image
 * @param {WebPlot|undefined} plot
 * @return {number} the plane index, -1 if not in a cube
 */
export function getCubePlaneIdx(plot) {
    if (!plot) return -1;
    return isImage(plot)
        ? (plot.cubeCtx?.cubePlane ?? -1)
        : plot.cubeIdx;
}


/**
 * plot is plane in a cube either hips or image
 * @param {WebPlot|undefined} plot
 * @return {boolean} true if plot is a plane in a cube, otherwise false
 */
export function isCube(plot) {
    if (!plot) return false;
    return isImage(plot) ? Boolean(plot.cubeCtx) : plot.cubeDepth>1;
}

/**
 * Given a HDU index and optionally a cube index, return the image idx
 * @param {PlotView|undefined} pv
 * @param {number} hduIdx
 * @param {number|'follow'} cubeIdx
 * @return {number|undefined} the hdu number or undefined if bad parameters
 */
export function convertHDUIdxToImageIdx(pv, hduIdx, cubeIdx=0) {
    if (!pv || !isPlotView(pv)) return undefined;
   if (!isMultiImageFits(pv)) return 0;
    const plot= primePlot(pv);
    if (cubeIdx==='follow' && isCube(plot)) {
        const idx= pv.plots.findIndex((p)=> p===plot);
        cubeIdx= convertImageIdxToHDU(pv,idx).cubeIdx;
    }
    const startIndexes= getHduPlotStartIndexes(pv);
    if (hduIdx>startIndexes.length-1)return 0;
    const cnt= getCubeLength(pv.plots[startIndexes[hduIdx]]);
    return (isCube(pv.plots[startIndexes[hduIdx]]) && cubeIdx<cnt) ? startIndexes[hduIdx]+cubeIdx : startIndexes[hduIdx];
}

/**
 * Give a image index return the hduIndx and optionally the cubeIdx
 * @param {PlotView} pv
 * @param {number} imageIdx
 * return {{hduIdx:number, cubeIdx:number, cube:boolean}}
 */
export function convertImageIdxToHDU(pv, imageIdx) {
    if (!pv || !isPlotView(pv)) return {hduIdx:undefined, cubeIdx:undefined, isCube:false};
    if (!isMultiImageFits(pv) || imageIdx>pv.plots.length-1) return {hduIdx:0, cubeIdx:undefined, isCube:false};
    const isPlotCube=  isCube(pv.plots[imageIdx]);
    const startIndexes= getHduPlotStartIndexes(pv);
    const hduIdx=getHDUIndex(pv,pv.plots[imageIdx]);
    return {hduIdx, cubeIdx:isPlotCube && imageIdx-startIndexes[hduIdx], cube:isPlotCube};
}




//=============================================================
//=============================================================
//---------- wavelength functions
//---------- in general spectral cord fits functions
//=============================================================
//=============================================================

/**
 * check to see if wavelength/radio velocity/frequency data is available
 * Only CTYPEka = 'WAVE-ccc', exists, the hasWLInfo is true.
 * also check if vrad data is available, when CTYPE# = 'VRAD-xxx', hasVRADInfo is true.
 * If the wlType or vradType is not defined, it is a pure cube data
 * @param {WebPlot|undefined} plot
 * @return {boolean}
 */
export const hasWLInfo= (plot) =>
    isHiPS(plot)
        ? Boolean(getHiPSCubeWavelengths(plot))
        : Boolean(plot?.wlData?.hasPlainOnlyCoordInfo || plot?.wlData?.hasPixelLevelCoordInfo );

const parseHiPSCubeWavelengths= memorizeLastCall( (crval3ArrStr, cubeDepth) => {
    const wlAry= splitByWhiteSpace(crval3ArrStr).map( (s) => Number(s));
    return (wlAry.length===cubeDepth && wlAry.every( (v) => Number.isFinite(v))) ? wlAry : undefined;
}, 4);

/**
 * Get the wavelength of each plane of a HiPS cube from the data_cube_crval3_arr property
 * @param {WebPlot|undefined} plot
 * @return {Array.<number>|undefined} the wavelengths, undefined if not a HiPS cube or no valid wavelength for every plane
 */
function getHiPSCubeWavelengths(plot) {
    if (!isHiPS(plot) || !(plot.cubeDepth>1)) return;
    const crval3ArrStr= plot.hipsProperties?.data_cube_crval3_arr;
    if (!crval3ArrStr) return;
    return parseHiPSCubeWavelengths(crval3ArrStr, plot.cubeDepth);
}

/**
 * Get the wavelength units of a HiPS cube from the data_cube_bunit3 property
 * @param {WebPlot|undefined} plot
 * @return {string}
 */
function getHiPSCubeWavelengthUnits(plot) {
    const bunit3= plot?.hipsProperties?.data_cube_bunit3;
    return (bunit3 && bunit3!=='null' && bunit3!=='nil' && bunit3!=='undefined') ? bunit3 : '';
}

export const wavelengthInfoParsedSuccessfully= (plot) => !plot?.wlData?.failReason;

export const getWavelengthParseFailReason= (plot) => plot?.wlData?.failReason;

export const hasPixelLevelWLInfo= (plot) => Boolean(plot?.wlData?.hasPixelLevelCoordInfo);

export const hasPlaneOnlyWLInfo= (plot) => Boolean(plot?.wlData?.hasPlainOnlyCoordInfo);

/**
 * if this is a spectral cube and each plane has a single wavelength then return an array of wavelengths for each plane.
 * @param pv
 * @param {Point} [imPt] an image point that is used if the image has Pixel Level wavelength info
 * @return {number[]}
 */
export function getAllWaveLengthsForCube(pv,imPt) {
    const plot= primePlot(pv);
    if (!plot || !isCube(plot) || !hasWLInfo(plot)) return;
    const len= getCubeLength(pv);
    if (!len) return;
    return Array(len).fill('').map( (v,i) => getPtWavelength(plot, imPt, i));
}

export function getCubePlaneFromWavelength(pv,wl,imPt) {
    const wlAry= getAllWaveLengthsForCube(pv,imPt);
    if (!wlAry?.length) return -1;
    const wlInt= Math.trunc(wl*1000000);
    return wlAry.findIndex( (testWl) => Math.trunc(testWl*1000000)===wlInt);
}

/**
 * Return the units string
 * @param {WebPlot|undefined} plot
 * @param {Band} [band]
 * @return {string}
 */
export const getWaveLengthUnits= (plot, band) => getWlUnitValue(plot,0,band);

/**
 * Return the units string
 * @param {WebPlot} plot
 * @param {Band} [band]
 * @return {string}
 */
export const getBandWidthUnits= (plot, band) => getWlUnitValue(plot,1,band);

const getWlUnitValue= (plot, idx, band= Band.NO_BAND) => {
    if (!hasWLInfo(plot)) return '';
    if (isHiPS(plot)) return idx===0 ? getHiPSCubeWavelengthUnits(plot) : '';
    return plot.wlDataAry[band.value]?.spectralCoords?.[idx]?.units;
};


const micronRe= new RegExp('microns|micron|um|micrometers','gi');

/**
 *
 * @param {WebPlot|String} plotOrStr - pass a WebPlot to get the units from and the format or a string that will be formatted
 * @param {boolean} anyPartOfStr - replace units with symbols in any part of a longer string
 * @return {string}
 */
export function getFormattedWaveLengthUnits(plotOrStr, anyPartOfStr=false) {
    const MICRON_SYMBOL= WAVELENGTH_UNITS.um.symbol;
    const uStr= isString(plotOrStr) ? plotOrStr : getWaveLengthUnits(plotOrStr);
    if (anyPartOfStr) {
        return uStr.replace(micronRe, MICRON_SYMBOL);
    }
    else {
        const u= uStr.toLowerCase();
        return (u.startsWith('micron') || u==='um' || u==='micrometers') ? MICRON_SYMBOL : uStr;
    }
}

export function getWaveLengthUnitsPrecision(plotOrStr) {
    if (!plotOrStr) return 4;
    const uStr= isString(plotOrStr) ? plotOrStr : getWaveLengthUnits(plotOrStr);
    if (!uStr) return 4;
    if (uStr.match(micronRe)?.[0]) return 3;
    return 4;
}

/**
 *
 * @param {WebPlot|undefined} plot
 * @param {Point} pt
 * @param {number} cubeIdx
 * @param {Band} [band]
 * @return {number}
 */
export const getPtWavelength= (plot, pt, cubeIdx, band) => getPtSpectralCoords(plot, pt, cubeIdx, band)[0];

/**
 *
 * @param {WebPlot|undefined} plot
 * @param {Point} pt
 * @param {number} cubeIdx
 * @param {Band} [band]
 * @return {Array.<number>}
 */
export function getPtSpectralCoords(plot, pt, cubeIdx, band= Band.NO_BAND) {
    if (isHiPS(plot)) return [getHiPSCubeWavelengths(plot)?.[cubeIdx] ?? 0, 0];
    if (!plot?.wlDataAry?.[band.value] || !hasWLInfo(plot)) return [0,0];
    const ipt= CCUtil.getImageCoords(plot,pt);
    if (!ipt && plot?.wlData?.hasPixelLevelCoordInfo) return [0,0];
    return getWavelength(ipt||makeImagePt(0,0), cubeIdx, plot.wlDataAry[band.value]) ?? [0,0];
}

//=============================================================
//=============================================================
//---------- PlotView Equality functions
//=============================================================
//=============================================================

/**
 * Check if two PlotViews are equals by comparing only certain keys
 * @param {PlotView} pv1
 * @param {PlotView} pv2
 * @param {Array.<String>} pvKeys
 * @param {Array.<String>} plotKeys
 */
export function isPlotViewsEqual(pv1, pv2, pvKeys=[], plotKeys=[]) {
    if (isEmpty(pvKeys)) return pv1===pv2;
    const p1= primePlot(pv1);
    const p2= primePlot(pv2);
    if (Boolean(p1)!==Boolean(p2)) return false;

    if (p1 && p2) {
        if (isImage(p1) !== isImage(p2)) return false;
        if (isEmpty(plotKeys)) {
            if (p1 !== p2) return false;
        } else {
            const plotEqual = plotKeys.every((k) => p1[k] === p2[k]);
            if (!plotEqual) return false;
        }
    }
    return pvKeys.every( (k) => pv1[k]===pv2[k]);
}

export function isPlotViewArysEqual(pvAry1, pvAry2, pvKeys=[], plotKeys=[]) {
    if (isEmpty(pvAry1) && isEmpty(pvAry2)) return true;
    if (isEmpty(pvAry1)!==isEmpty(pvAry2)) return false;
    if (pvAry1.length!==pvAry2.length) return false;
    return pvAry1.every( (pv,idx) => isPlotViewsEqual(pv,pvAry2[idx], pvKeys, plotKeys));
}


/**
 * Return true if the two PlotViews are equals except for scrolling parameters
 * This code is written to be a efficient as possible
 *    - by testing the mostly likely differences first.
 *    - caching the last call
 *    - don't check the fields that are considered immutable in the plotview or plot object
 *    - don't check the fields that are more minor that will only change if a major field changes
 *                - i.e. if the plotId is the same then the plotGroupId and drawingSubGroupId will be the same
 *                - i.e. if plot.plotImageId is the same then dataWidth, dataHeight, some hips parameters will be the same
 *
 *  IMPORTANT - this function should be updated if plotView or WebPlot objects are updated
 *
 * @param {PlotView} pv1
 * @param {PlotView} pv2
 * @return {boolean}
 */
export const pvEqualExScroll= memorizeLastCall((pv1,pv2) => {
    if (pv1 === pv2) return true;
    let result= true;
    if (!pv1 || !pv2 ||
        pv1.plotId !== pv2.plotId ||
        pv1.primeIdx!==pv2.primeIdx ||
        pv1.serverCall!==pv2.serverCall ||
        pv1.plottingStatusMsg !== pv2.plottingStatusMsg) {
        result= false;
    }
    if (result && pv1.plots !== pv2.plots) {
        const p1 = primePlot(pv1);
        const p2 = primePlot(pv2);
        if (p1 !== p2) {
            if (p1.plotImageId !== p2.plotImageId ||  //
                isHiPS(p1) !== isHiPS(p2) ||
                p1.attributes !== p2.attributes ||
                !shallowequal(p1.screenSize,p2.screenSize) ||
                p1.zoomFactor !== p2.zoomFactor ||
                p1.imageCoordSys !== p2.imageCoordSys ||
                p1.dataRequested!==p2.dataRequested ||
                p1.blankColor!==p2.blankColor ||
                p1.rawData!==p2.rawData ||
                p1.projection.header.maptype!==p2.projection.header.maptype ||
                // a HiPS changing between north up (no roll) and rotated (any roll), the roll itself changes
                // on every drag step with free rotation, so only this change is compared
                !(p1.projection.header.hipsRoll) !== !(p2.projection.header.hipsRoll) ||
                p1.plotState !== p2.plotState) result= false;
        }
    }
    if (result && (
        pv1.visible!==pv2.visible || pv1.request!==pv2.request ||
        pv1.viewDim!==pv2.viewDim || pv1.plotViewCtx.menuItemKeys!==pv2.plotViewCtx.menuItemKeys ||
        pv1.plotViewCtx!==pv2.plotViewCtx || pv1.rotation!==pv2.rotation ||
        pv1.flipY!==pv2.flipY)) result= false;
    if (result && !shallowequal(pv1.overlayPlotViews, pv2.overlayPlotViews)) result= false;
    return result;
},4);



//===============================================================
//----------------       ----------------------------------------
//===============================================================



/**
 * Return true if the plot in both PlotViews are rotated the same, that is north points the same way on the screen
 * @param {PlotView|undefined} pv1
 * @param {PlotView|undefined} pv2
 * @return {boolean}
 */
export function isRotationMatching(pv1, pv2) {
    const p1 = primePlot(pv1);
    const p2 = primePlot(pv2);

    if (!p1 || !p2) return false;
    if (isNorthCountingRotation(pv1, p1) && isNorthCountingRotation(pv2, p2)) return true;
    const centerFirstPlot= isImage(p1) ? getCenterPtOfPlot(p1) : undefined; // if image use center point method
    const diff= Math.abs(getScreenNorthAngle(pv1,p1,centerFirstPlot) - getScreenNorthAngle(pv2,p2,centerFirstPlot));
    return Math.min(diff, 360-diff) < .9;
}

/**
 * Return true if east is displayed to the left of north, taking the flipY of the PlotView into account
 * @param {PlotView} pv
 * @param {WebPlot} [plot]
 * @return {boolean}
 */
export const isEastDisplayedLeft= (pv, plot= primePlot(pv)) => isEastLeftOfNorth(plot)!==Boolean(pv.flipY);

/**
 * Return the direction of north on the screen, in degrees clockwise from up, in the range 0 to 360
 * @param {PlotView} pv
 * @param {WebPlot} plot
 * @param {WorldPt} [wp] the world point to base rotation angle on
 * @return {number}
 */
function getScreenNorthAngle(pv, plot, wp) {
    const imageAngle= getRotationAngle(plot,wp);
    const angle= isEastDisplayedLeft(pv,plot) ? imageAngle + pv.rotation : pv.rotation - imageAngle;
    return ((angle % 360) + 360) % 360;
}

const isNorthCountingRotation = (pv, plot) => pv.plotViewCtx.rotateNorthLock || (isPlotNorth(plot) && !pv.rotation);

export function hasLocalStretchByteData(plot) {
    return hasLocalStretchByteDataInStore(plot);
}

export function isAllStretchDataLoaded(vr) {
    return getPlotViewAry(vr)
        .map( (pv) => primePlot(pv))
        .filter( (p) => isImage(p))
        .every( (p) => hasLocalStretchByteData(p));
}

/**
 *
 * @param {MultiViewerRoot} mvr
 * @returns {boolean}
 */
export function isDefaultCoverageActive(mvr) {
    if (currentP().plotId!==DEFAULT_COVERAGE_PLOT_ID) return false;
    return Boolean(getViewer(mvr,DEFAULT_COVERAGE_VIEWER_ID)?.mounted);
}

export const isImageExpanded = (expandedMode) => expandedMode === true ||
    expandedMode === ExpandType.GRID ||
    expandedMode === ExpandType.SINGLE;


/**
 * remove all the failed plots in the store
 * @param {VisRoot} [vr]
 */
export const deleteAllFailedPlots = (vr= visRoot()) =>
    getPlotViewAry(vr)   // don't use dispatchDeletePlotView to save circular dependency
        .filter((pv) => pv.serverCall === 'fail')
        .forEach(({plotId}) => flux.process({ type: DELETE_PLOT_VIEW, payload: {plotId} }) );



function* getHiPSPlotId() {
    let index = 0;

    while (true) {
        ++index;
        yield 'aHiPSId' + index;
    }
}

const nextHipsId = getHiPSPlotId();

export const getNextHiPSPlotId = () => nextHipsId.next().value;

/**
 * return true if the plotview can be converted between HiPS and FITS
 * @param {PlotView} pv
 * @return {boolean}
 */
export function canConvertBetweenHipsAndFits(pv) {
    if (!pv?.plotViewCtx?.hipsImageConversion) return false;
    const {hipsRequestRoot, imageRequestRoot} = pv.plotViewCtx.hipsImageConversion;
    return Boolean(hipsRequestRoot && imageRequestRoot);
}

/**
 * return an angle that will rotate the pv to match the rotation of masterPv. The angle is the one passed
 * to dispatchRotate with RotateType.ANGLE.
 * Both plots are measured at the same point: the center of an image master, or the center of projection of a
 * HiPS master, which is where WCS matched images are centered. North turns quickly near a pole, so measuring the
 * plots at different points would not match them.
 * @param {PlotView} masterPv
 * @param {PlotView} pv
 * @return {number}
 */
export function getMatchingRotationAngle(masterPv, pv) {
    const masterPlot = primePlot(masterPv);
    const plot = primePlot(pv);
    if (!plot || !masterPlot) return 0;
    const centerMasterPlot= isImage(masterPlot) ? getCenterPtOfPlot(masterPlot) : getCenterOfProjection(masterPlot);
    const masterNorth= getScreenNorthAngle(masterPv,masterPlot,centerMasterPlot);
    const imageAngle= getRotationAngle(plot,centerMasterPlot);
    const targetRotation= isEastDisplayedLeft(pv,plot) ? imageAngle - masterNorth : masterNorth + imageAngle;
    return ((targetRotation % 360) + 360) % 360;
}

/**
 * smartly decides the next plotId given the existing plotId to avoid duplicates
 * @param {string} [inId] the default id
 * @return {string} returns a numbered id
 */
export function makeUniquePlotIdFromBase(inId) {
    if (!getPlotViewById(visRoot(), inId)) return inId;

    const prefix= `${inId} - `;
    const numList= getPlotViewAry(visRoot())
        .map((pv) => pv.plotId)
        .filter((id) => id?.startsWith(prefix))
        .map((id) => Number(id.substring(prefix.length)))
        .filter((n) => Number.isInteger(n) && n>0);

    const maxNum = numList?.length ? Math.max(...numList) : 0;
    return `${inId} - ${maxNum + 1}`;
}
