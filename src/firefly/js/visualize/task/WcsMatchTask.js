/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */

import {isEmpty} from 'lodash';
import {dispatchAttachLayerToPlot, dispatchCreateDrawLayer} from '../DrawLayerDispatch';
import {
    dispatchAttributeChange, dispatchChangeCenterOfProjection, dispatchChangeHiPS, dispatchChangePrimePlot,
    dispatchFlip, dispatchPositionLocking,
    dispatchRecenter, dispatchRotate, dispatchUpdateViewSize, dispatchZoom
} from '../ImagePlotDispatch';
import {
    ActionScope, FullType, IMAGE_PLOT_KEY, PLOT_IMAGE, PLOT_IMAGE_FAIL, UserZoomTypes, WCS_MATCH, WcsMatchType
} from '../VisConst';
import {dlRoot, visRoot} from '../VisStoreRoots';
import {isEastLeftOfNorth} from '../WebPlotAnalysis';
import {
    applyToOnePvOrAll, findCurrentCenterPoint, getCubePlaneIdx, getCenterOfProjection, getCorners, getCubeLength,
    getDrawLayerByType,
    getMatchingRotationAngle,
    getPlotViewAry, getPlotViewById, hasWCSProjection, isCube, isRotationMatching, operateOnOthersInPositionGroup,
    primePlot, refreshP, currentP
} from '../PlotViewUtil.js';
import {getDevPixScaleDeg, isHiPS, isImage} from '../WebPlot.js';
import {PlotAttribute} from '../PlotAttribute';
import {getArcSecPerPix, getEstimatedFullZoomFactor, getZoomLevelForScale} from '../ZoomUtil.js';
import {RotateType} from '../PlotState.js';
import {CCUtil, CysConverter} from '../CsysConverter.js';
import {makeDevicePt, makeScreenPt, pointEquals} from '../Point.js';
import {getPositionAngle} from '../VisUtil.js';
import CoordinateSys from '../CoordSys';
import ImageOutline from '../../drawingLayers/ImageOutline';
import {dispatchAddActionWatcher} from '../../core/MasterSaga';


function watchForCompletedPlot(action, cancelSelf, params, dispatch, getState) {

    const {plotId, masterPlotId, wcsMatchType}= params;

    if (action.type===PLOT_IMAGE_FAIL) {
        if (action.payload.plotId===plotId) cancelSelf();
        return params;
    }
    const visRoot= getState()[IMAGE_PLOT_KEY];
    const masterPlot= primePlot(visRoot, masterPlotId);
    const plot= primePlot(visRoot, plotId);
    if (!masterPlot || !plot) return params;

    const masterPv= getPlotViewById(visRoot, masterPlotId);
    const pv= getPlotViewById(visRoot, plotId);
    const level = wcsMatchType===WcsMatchType.Standard  || wcsMatchType===WcsMatchType.Target ?
                         masterPlot.zoomFactor :
                         getEstimatedFullZoomFactor(primePlot(masterPv),masterPv.viewDim, FullType.WIDTH_HEIGHT);
    const asPerPix= getArcSecPerPix(masterPlot,level);
    if (wcsMatchType===WcsMatchType.Target) {
        const ft=  masterPlot.attributes[PlotAttribute.FIXED_TARGET];
        if (ft) dispatchRecenter({plotId:masterPv.plotId, centerPt:ft});
    }
    syncPlotToLevelForWcsMatching(pv, masterPv, asPerPix);
    dispatchUpdateViewSize(pv.plotId);
    cancelSelf();
}


export function wcsMatchActionCreator(action) {
    return (dispatcher, getState) => {
        let visRoot= getState()[IMAGE_PLOT_KEY];
        const plotId= action.payload.plotId || visRoot.activePlotId || visRoot.plotViewAry[0]?.plotId;
        const matchType= WcsMatchType.get(action.payload.matchType);
        const {lockMatch}= action.payload;

        if (!plotId && lockMatch) {
            dispatchPositionLocking(undefined, lockMatch); //TODO:
            if (lockMatch) dispatcher({ type: WCS_MATCH, payload: {wcsMatchType:matchType} });
            return;
        }
        let masterPv= getPlotViewById(visRoot, plotId);

        const width= masterPv?.viewDim?.width ?? false;
        const height= masterPv?.viewDim?.height ?? false;
        const image= isImage(primePlot(masterPv));
        const hips= isHiPS(primePlot(masterPv));

        if (image && lockMatch && (!width  || !height)) {
            dispatcher({
                type: WCS_MATCH,
                payload: {wcsMatchCenterWP:null,wcsMatchType:matchType,mpwWcsPrimId:plotId, lockMatch}
            });
            applyToOnePvOrAll(true, visRoot.plotViewAry, masterPv.plotId, false,
                (pv) => {
                    if (masterPv.plotId!==pv.plotId) {
                        dispatchAddActionWatcher( {
                            callback: watchForCompletedPlot,
                            params: {plotId:pv.plotId, masterPlotId:plotId, wcsMatchType:matchType},
                            actions: [PLOT_IMAGE, PLOT_IMAGE_FAIL]
                        } );
                    }
                }
            );
            return;
        }
        else if (!lockMatch && (!width  || !height)) {
            return;
        }

        const wcsMatchCenterWP= findWcsMatchPoint(masterPv, plotId, matchType);

        dispatcher({
            type: WCS_MATCH,
            payload: {wcsMatchCenterWP,wcsMatchType:matchType,mpwWcsPrimId:masterPv.plotId}
        });


        if (!matchType) {
            dispatchPositionLocking(masterPv.plotId,false);
            return;
        }


        dispatchPositionLocking(masterPv.plotId,true);

        visRoot= getState()[IMAGE_PLOT_KEY];
        masterPv= getPlotViewById(visRoot, plotId);
        const masterPlot= primePlot(masterPv);
        if (!masterPlot || !hasWCSProjection(masterPlot)) return;

        if (image) {
            const level = matchType ?
                masterPlot.zoomFactor :
                getEstimatedFullZoomFactor(primePlot(masterPv),masterPv.viewDim, FullType.WIDTH_HEIGHT);
            const asPerPix= getArcSecPerPix(masterPlot,level);

            dispatchUpdateViewSize(masterPv.plotId);

            if (matchType===WcsMatchType.Target) {
                const ft=  masterPlot.attributes[PlotAttribute.FIXED_TARGET];
                if (ft) dispatchRecenter({plotId:masterPv.plotId, centerPt:ft});
            }

            applyToOnePvOrAll(true, visRoot.plotViewAry, masterPv.plotId, false,
                (pv) => {
                    if (masterPv.plotId!==pv.plotId && isImage(primePlot(pv))) {
                        if (matchType===WcsMatchType.Pixel || matchType===WcsMatchType.PixelCenter) {
                            syncPlotToLevelForPixelMatching(pv,masterPv);
                        }
                        else {
                            syncPlotToLevelForWcsMatching(pv, masterPv, asPerPix);
                        }
                        dispatchUpdateViewSize(pv.plotId);
                    }
                }
            );
            (matchType===WcsMatchType.Standard || matchType===WcsMatchType.Target) && matchHiPStoPlotView(visRoot,masterPv);
        }
        else if (hips) {
            dispatchZoom({plotId, userZoomType: UserZoomTypes.LEVEL, level:masterPlot.zoomFactor});
            dispatchChangeCenterOfProjection({plotId,centerProjPt:getCenterOfProjection(masterPlot)});
            dispatchChangeHiPS({plotId, coordSys: masterPlot.imageCoordSys, keepRoll:true});
            visRoot= getState()[IMAGE_PLOT_KEY];
            const imagePv= visRoot.plotViewAry.find( (aPv) => isImage(primePlot(aPv)));
            const hipsPV= getPlotViewById(visRoot,plotId);
            matchImageToHips(hipsPV,imagePv);
        }

        if (!lockMatch) {
            dispatchPositionLocking(masterPv.plotId,false);
            dispatcher({
                type: WCS_MATCH,
                payload: {wcsMatchCenterWP,wcsMatchType:false,mpwWcsPrimId:masterPv.plotId}
            });
        }
        if (isCube(masterPlot)) matchCubePlanes(masterPlot.plotId);
    };
}


/**
 * @param {VisRoot} vr
 * @param {String} plotId
 */
export function locateOtherIfMatched(vr,plotId) {
    const pv = getPlotViewById(vr, plotId);
    if (vr.wcsMatchType !== WcsMatchType.Target && vr.wcsMatchType !== WcsMatchType.Standard) return;
    if (isImage(primePlot(pv))) matchHiPStoPlotView(vr, pv);
    else if (isHiPS(primePlot(pv))) {
        const imagePv= vr.plotViewAry.find( (aPv) => isImage(primePlot(aPv)));
        matchImageToHips(pv, imagePv);
    }
}

export function matchCubePlanes(plotId) {
    setTimeout(
        () => {
            const {pv,plot}= currentP(plotId);
            if (isCube(plot) && visRoot().positionLock) {
                const idx= getCubePlaneIdx(plot);
                const cubeLength= getCubeLength(pv);
                operateOnOthersInPositionGroup(visRoot(), pv,
                    (testPv) => {
                        testPv= refreshP(testPv)                ;
                        const testPlot= primePlot(testPv);
                        if (!isCube(testPlot)) return;
                        const {plotId}= testPlot;
                        if (getCubeLength(testPlot) === cubeLength && getCubePlaneIdx(testPlot) !== idx) {
                            isHiPS(testPlot)
                                ? dispatchChangeHiPS({plotId, cubeIdx:idx})
                                : dispatchChangePrimePlot({plotId,primeIdx:idx});
                        }
                    },
                    true, true);
            }
        } ,5);
}



export const {matchImageToHips, matchHiPStoPlotView}= (() => {
    let lock= false;

    return {
        matchImageToHips: (hipsPv, imagePv) => {
            if (isHiPS(primePlot(imagePv))) return;
            if (lock) return;
            lock= true;
            imageToHips(hipsPv,imagePv);
            lock= false;
        },

        matchHiPStoPlotView: (visRoot, pv) => {
            if (lock) return;
            lock= true;
            const hipsViewerIds = getPlotViewAry(visRoot)
                .filter((testPv) => isHiPS(primePlot(testPv)))
                .map((h) => h.plotId);
            matchHiPSToImage(pv, hipsViewerIds);
            lock= false;
        }
    };
})();

function imageToHips(hipsPv, imagePv) {
    let imagePlot= primePlot(imagePv);
    const hipsPlot= primePlot(hipsPv);
    if (!imagePlot || !hipsPlot) return;
    const wp= getCenterOfProjection(hipsPlot);
    const imageCenter= CCUtil.getWorldCoords(imagePlot, findCurrentCenterPoint(imagePv));
    if (!pointEquals(imageCenter,wp)) {
        dispatchRecenter({plotId: imagePlot.plotId, centerPt:wp, updateWcsPrimId:false });
        imagePv= refreshP(imagePv);
        imagePlot= refreshP(imagePlot);
    }

    const targetASpix= getArcSecPerPix(hipsPlot,hipsPlot.zoomFactor);
    if (Math.abs(getArcSecPerPix(imagePlot,hipsPlot.zoomFactor)-targetASpix) >.001) {
        const level= getZoomLevelForScale(imagePlot, targetASpix);
        dispatchZoom({plotId:imagePlot.plotId, userZoomType:UserZoomTypes.LEVEL, level, actionScope:ActionScope.GROUP});
    }

    visRoot().plotViewAry.forEach( (iPv) => {
        if (!isImage(primePlot(iPv))) return;

        if (!isEast(iPv)) {
            dispatchFlip({plotId:iPv.plotId, rematchAfterFlip:false, actionScope: ActionScope.SINGLE});
        }
        rotateToMatch(refreshP(iPv), hipsPv);
    });
}


/**
 * Add add a image outline to some HiPS display and attempts to zoom to the same scale.
 * @param {PlotView} pv
 * @param {Array.<string>} hipsPVidAry
 */
function matchHiPSToImage(pv, hipsPVidAry) {
    if (!pv || isEmpty(hipsPVidAry)) return;
    const attributes=  getCornersAttribute(pv);
    const plot= primePlot(pv);
    const wpCenter= CCUtil.getWorldCoords(plot,findCurrentCenterPoint(pv));
    if (!wpCenter) return;
    const dl = getDrawLayerByType(dlRoot(), ImageOutline.TYPE_ID);
    if (!dl) dispatchCreateDrawLayer(ImageOutline.TYPE_ID);
    const connectPids= dl ? dl.plotIdAry : [];
    const asPerPix= getArcSecPerPix(plot,plot.zoomFactor);
    // When the image is north up in a coordinate system the HiPS supports, the HiPS uses that coordinate system
    // with the poles locked. Otherwise the HiPS uses free rotation and turns to match the image.
    const northUpCsys= [CoordinateSys.EQ_J2000, CoordinateSys.ECL_J2000, CoordinateSys.GALACTIC]
        .find( (csys) => isImageNorthUp(pv, csys));
    hipsPVidAry.forEach( (id) => {
        dispatchAttributeChange({ plotId:id, overlayColorScope:false, positionScope:false, changes:attributes});
        if (!connectPids.includes(id)) dispatchAttachLayerToPlot(ImageOutline.TYPE_ID, id);
        if (northUpCsys) {
            dispatchChangeCenterOfProjection({plotId:id, centerProjPt:wpCenter, doWcsImageMatching:false});
            const hpv= getPlotViewById(visRoot(),id);
            if (!isRotationMatching(pv, hpv)) dispatchChangeHiPS({plotId: id, coordSys: northUpCsys});
            if (!(hpv.plotViewCtx.hipsLockPoles ?? true)) dispatchChangeCenterOfProjection({plotId:id, lockPoles:true});
        }
        else {
            const hipsCsys= primePlot(getPlotViewById(visRoot(),id))?.imageCoordSys;
            const roll= getHiPSRollToMatchImage(pv, hipsCsys);
            dispatchChangeCenterOfProjection({plotId:id, centerProjPt:wpCenter, doWcsImageMatching:false,
                ...(isFinite(roll) ? {roll, lockPoles:false} : {}) });
        }
        const hipsPv= getPlotViewById(visRoot(), id);
        const hipsPlot= primePlot(hipsPv);
        const level= getZoomLevelForScale(hipsPlot,asPerPix);
        if (Math.abs(getArcSecPerPix(hipsPlot, hipsPlot.zoomFactor)-asPerPix) >.001) {
            dispatchZoom({ plotId:id, userZoomType: UserZoomTypes.LEVEL, level});
        }
    });
}

const NORTH_UP_TOLERANCE= 2; // degrees, an image within this angle of north up is matched with the poles locked
const MIN_UP_OFFSET_ARCSEC= 1; // getPositionAngle returns 0 for points closer than about 0.08", measure over more

/**
 * @param {PlotView} imagePv
 * @param {CoordinateSys} csys
 * @return {boolean} true if north in csys is within NORTH_UP_TOLERANCE of straight up at the center of the image view
 */
function isImageNorthUp(imagePv, csys) {
    const pa= getHiPSRollToMatchImage(imagePv, csys);
    if (!isFinite(pa)) return false;
    return Math.min(pa, 360-pa) <= NORTH_UP_TOLERANCE;
}

/**
 * Find the HiPS roll that makes the HiPS screen-up direction the same as the image's screen-up direction,
 * at the center of the image view. The rotation and flip of the image view are included.
 * @param {PlotView} imagePv
 * @param {CoordinateSys} hipsCsys - the coordinate system of the HiPS
 * @return {number|undefined} roll in degrees, the position angle in hipsCsys of the image's screen-up direction
 */
function getHiPSRollToMatchImage(imagePv, hipsCsys) {
    const plot= primePlot(imagePv);
    const {width,height}= imagePv?.viewDim ?? {};
    if (!plot || !hipsCsys || !width || !height) return undefined;
    const cc= CysConverter.make(plot);
    // the up point is at least 10 screen pixels and at least MIN_UP_OFFSET_ARCSEC from the center
    const arcsecPerPix= getDevPixScaleDeg(plot)*3600;
    const offset= arcsecPerPix>0 ? Math.max(10, MIN_UP_OFFSET_ARCSEC/arcsecPerPix) : 10;
    const center= cc.getWorldCoords(makeDevicePt(width/2, height/2), hipsCsys);
    const up= cc.getWorldCoords(makeDevicePt(width/2, height/2-offset), hipsCsys);
    if (!center || !up) return undefined;
    return getPositionAngle(center.x, center.y, up.x, up.y);
}

function getCornersAttribute(pv) {
    const plot= primePlot(pv);
    const cAry= getCorners(plot);
    if (!cAry) return {};
    return {
        [PlotAttribute.OUTLINEIMAGE_BOUNDS]: cAry,
        [PlotAttribute.OUTLINEIMAGE_TITLE]: plot.title
    };
}






/**
 * @param {PlotView} pv
 * @param {PlotView} masterPv
 * @param {number} targetASpix
 */
function syncPlotToLevelForWcsMatching(pv, masterPv, targetASpix) {
    const plot= primePlot(pv);
    if (!plot) return;
    if (!hasWCSProjection(pv)) return;
    const currZoomLevel= plot.zoomFactor;


    const targetLevel= getZoomLevelForScale(plot, targetASpix);
    // we want each plot to have the same arcsec / pixel as the target level
    // if the new level is only slightly different then use the target level
    const newZoomLevel= (Math.abs(targetLevel-currZoomLevel)<.01) ? currZoomLevel : targetLevel;

    if (!isFlipYMatching(pv, masterPv)) {
        dispatchFlip({plotId:pv.plotId, rematchAfterFlip:false, actionScope: ActionScope.SINGLE});
    }


    const newPv= refreshP(pv);
    if (!isRotationMatching(newPv, masterPv)) {
        rotateToMatch(newPv, masterPv);
    }
    zoomToLevel(primePlot(visRoot(),pv.plotId), newZoomLevel);
}


/**
 * @param {PlotView} pv
 * @param {PlotView} masterPv
 */
function syncPlotToLevelForPixelMatching(pv, masterPv) {
    const plot= primePlot(pv);
    const masterPlot= primePlot(masterPv);
    if (!plot || !masterPlot) return;


    if (pv.flipY!==masterPv.flipY) dispatchFlip({plotId:pv.plotId, rematchAfterFlip:false, actionScope: ActionScope.SINGLE});
    if (pv.rotation!==masterPv.rotation) {
        dispatchRotate({ plotId: plot.plotId, rotateType: RotateType.ANGLE,
            angle: 360-masterPv.rotation, actionScope: ActionScope.SINGLE, });
    }
    zoomToLevel(plot, masterPlot.zoomFactor);
}


function zoomToLevel(plot, newZoomLevel) {
    if (newZoomLevel!==plot.zoomFactor) {
        dispatchZoom({
            plotId: plot.plotId,
            userZoomType: UserZoomTypes.LEVEL,
            level: newZoomLevel,
            zoomLockingEnabled: true,
            actionScope: ActionScope.SINGLE,
            maxCheck: false
        });
    }
}

function rotateToMatch(pv, masterPv) {
    const plot= primePlot(pv);
    const masterPlot= primePlot(masterPv);
    if (!plot || !masterPlot) return;
    dispatchRotate({
        plotId: pv.plotId,
        rotateType: RotateType.ANGLE,
        angle: getMatchingRotationAngle(masterPv,pv),
        actionScope: ActionScope.SINGLE,
    });
}


function isFlipYMatching(pv1, pv2) {
    return isEast(pv1) === isEast(pv2);
}

/**
 * @param {PlotView|undefined} pv
 * @return {boolean|false|*|boolean}
 */
function isEast(pv) {
    const p= primePlot(pv);
    if (!p) return true;
    const imageDataEast= isEastLeftOfNorth(p);
    return (imageDataEast && !pv.flipY) || (!imageDataEast && pv.flipY);
}


/**
 *
 * @param {PlotView} pv
 * @param {String} plotId
 * @param {Enum} matchType
 * @return {WorldPt}
 */
function findWcsMatchPoint(pv, plotId, matchType) {
    const p= primePlot(pv);
    if (!p) return null;
    switch (matchType) {
        case WcsMatchType.Standard:
            return CCUtil.getWorldCoords(p, makeScreenPt(p.screenSize.width/2,p.screenSize.height/2));
    }
    return null;
}

