 /*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 * Lijun
 * 4/14/16
 */


import  {isBoolean} from 'lodash';
import {clone} from '../util/WebUtil.js';
 import {
     ANY_REPLOT, CHANGE_CENTER_OF_PROJECTION, CHANGE_HIPS, FLIP, MODIFY_CUSTOM_FIELD, PROCESS_SCROLL, RECENTER, ROTATE,
     UPDATE_VIEW_SIZE
 } from '../visualize/VisConst';
import {makeDrawingDef} from '../visualize/draw/DrawingDef.js';
import DrawLayer, {ColorChangeType}  from '../visualize/draw/DrawLayer.js';
import CsysConverter from '../visualize/CsysConverter.js';
import {currentP} from '../visualize/PlotViewUtil.js';
import {makeFactoryDef} from '../visualize/draw/DrawLayerFactory.js';
import {getUIComponent} from './WebGridUI.jsx';
import { makeGridDrawData } from './ComputeWebGridData.js';
import {isImage} from '../visualize/WebPlot.js';
import {getPreference} from '../core/AppDataCntlr.js';
import {flux} from '../core/ReduxFlux.js';
import CoordinateSys from '../visualize/CoordSys.js';


export const COORDINATE_PREFERENCE = 'coordinate';

const coordinateArray = [
     {coordName:'eq2000hms',        csys:CoordinateSys.EQ_J2000},
     {coordName:'eq2000dcm',        csys:CoordinateSys.EQ_J2000},
     {coordName:'eqb1950hms',       csys:CoordinateSys.EQ_B1950},
     {coordName:'eqb1950dcm',       csys: CoordinateSys.EQ_B1950},
     {coordName:'galactic',         csys:CoordinateSys.GALACTIC},
     {coordName:'superGalactic',    csys:CoordinateSys.SUPERGALACTIC},
     {coordName:'epj2000',          csys:CoordinateSys.ECL_J2000},
     {coordName:'epb1950',          csys:CoordinateSys.ECL_B1950}

 ];

const ID= 'WEB_GRID';
const TYPE_ID= 'WEB_GRID_TYPE';
const UPDATE_GRID= 'Grid.UpdateGrid'; // a 'private' action just for grid, dispatch by grid
const factoryDef= makeFactoryDef(TYPE_ID,creator, getDrawData,getLayerChanges, null,getUIComponent);
export default {factoryDef, TYPE_ID}; // every draw layer must default export with factoryDef and TYPE_ID
/**
 * Color used to draw the grid
 **/
const  DEF_GRID_COLOR = 'green';
 
var idCnt=0;

const pendingGridUpdates= new Set();

/** actions that change what is visible, the grid is recomputed by a scheduled UPDATE_GRID after the store is updated */
const DEFERRED_ACTIONS= [CHANGE_CENTER_OF_PROJECTION, CHANGE_HIPS, PROCESS_SCROLL, RECENTER, ROTATE, FLIP];

/**
 * Dispatch UPDATE_GRID for a plot after the current action is done. Several requests before it runs, such as
 * during a drag, are combined into one update.
 * @param {String} plotId
 */
function scheduleGridUpdate(plotId) {
    if (pendingGridUpdates.has(plotId)) return;
    pendingGridUpdates.add(plotId);
    setTimeout(() => {
        pendingGridUpdates.delete(plotId);
        flux.process({ type: UPDATE_GRID, payload: { plotId}});
    });
}

/**
 *  @param  params
 * @return {Function}
 */
function creator(params) {

    const drawingDef= makeDrawingDef( DEF_GRID_COLOR);
    const useLabels= isBoolean(params.useLabels) ? params.useLabels : true;
    const id= params.drawLayerId || `${ID}-${idCnt}`;
    const options= {
        hasPerPlotData:true,
        isPointData:false,
        useLabels,
        canUserChangeColor: ColorChangeType.DYNAMIC,
        destroyWhenAllDetached: false,
        destroyWhenAllUserDetached: true,
    };
    
    return DrawLayer.makeDrawLayer( id, TYPE_ID, 'Coordinate Grid', options , drawingDef,
        [UPDATE_VIEW_SIZE, UPDATE_GRID, PROCESS_SCROLL, RECENTER, ROTATE, FLIP]);
}

 /**
  * Implement this method defined in DrawLayerFactory.js
  * @param dataType
  * @param plotId
  * @param drawLayer
  * @param action
  * @param lastDataRet
  * @returns {*}
  */

function getDrawData(dataType, plotId, drawLayer, action, lastDataRet){

     // Draw layer reducers run before the store is updated, so currentP() still returns the plot from before this
     // action. For these actions keep the current grid, the UPDATE_GRID that is scheduled in getLayerChanges
     // recomputes it from the updated plot.
     if (DEFERRED_ACTIONS.includes(action.type)) {
         const lastData= drawLayer.drawData?.data?.[plotId];
         if (lastData) return lastData;
     }

     const {plot}= currentP(plotId);
     if (!plot)return null;

     const cc= CsysConverter.make(plot);
     if (!cc) return null;

   return lastDataRet ||makeGridDrawData(plot, cc, drawLayer.useLabels) ;

 }

 /**
  * This method is called when the user's has custom field changes
  * @param drawLayer - drawLayer object
  * @param action  - the action object which may contains user's custom fields
  * @returns {*} - a new object which contains the new changes and the null data
  */
 function getLayerChanges(drawLayer, action) {
     let drawData;
     switch (action.type){
         case ANY_REPLOT:
             if (drawLayer.drawData?.data  ) {
                 if (action.payload.plotIdAry){
                    const data= clone(drawLayer.drawData.data);
                    action.payload.plotIdAry.forEach( (plotId) => data[plotId]= null);
                    drawData= clone(drawLayer.drawData, {data});
                 }
                 else {
                     drawData= Object.assign({},drawLayer.drawData, {data:null});
                 }
                 return {drawData};
             }
             break;
         case CHANGE_CENTER_OF_PROJECTION:
             // locked or WCS matched plots can be recentered or turned with the plot that moved
             drawLayer.plotIdAry.forEach( (id) => scheduleGridUpdate(id));
             scheduleGridUpdate(action.payload.plotId);
             break;
         case UPDATE_VIEW_SIZE:
         case CHANGE_HIPS:
         case PROCESS_SCROLL: // images: the grid only covers the visible part of the image
         case RECENTER:
         case ROTATE: // the label angles include the rotation and flip of the view
         case FLIP:
             // recompute after the store has been updated with this action
             scheduleGridUpdate(action.payload.plotId);
             break;
         case UPDATE_GRID:
             if (drawLayer.drawData?.data ) {
                 const data = Object.keys(drawLayer.drawData.data).reduce((d, plotId) => {
                     d[plotId] = isImage(currentP(plotId).plot) ? drawLayer.drawData.data[plotId] : null;
                     return d;
                 }, {});
                 drawData= Object.assign({},drawLayer.drawData, {data});
                 return {drawData};
             }
             break;
         case MODIFY_CUSTOM_FIELD:
             const {coordinate}= action.payload.changes;
             if (coordinate !== drawLayer.coordinate ) {
                 const drawData= Object.assign({},drawLayer.drawData, {data:null});
                 return { coordinate, drawData};
             }
             break;
     }
     return null;
     
 }

 /**
  * This method prepare the input parameters needed for calculating the drawing data array
  * @param plot - primePlot object
  * @returns {{width: (dataWidth|*), height: (*|dataHeight), screenWidth: *, csys: *, labelFormat: string}}
  */
 export function getDrawLayerParameters(plot){
     const prefCsysName = getPreference(COORDINATE_PREFERENCE);
     const nameList= coordinateArray.map(({coordName}) => coordName);
     const csysName= nameList.includes(prefCsysName) ? prefCsysName : 'eq2000hms';

     return {width:plot.dataWidth, height:plot.dataHeight, screenWidth:plot.screenSize.width,
         csys:getCoordinateSystem(csysName),labelFormat:csysName.endsWith('hms')? 'hms':'dcm'};
 }

 /**
  * Return a Coordinate object for a given coordinate name
  * @param csysName - the string expression of the coordinate system
  * @returns the corresponding CoordSys object
  */

 function getCoordinateSystem(csysName) {

     for (let i = 0; i < coordinateArray.length; i += 1) {
         if (coordinateArray[i]?.coordName === csysName) {
             return coordinateArray[i].csys;

         }
     }

 }
