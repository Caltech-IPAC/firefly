import {getAppOptions} from '../../api/ApiUtil.js';
import {logger} from '../../util/Logger';
import DrawObj from './DrawObj';
import {makeWorldPt} from '../Point.js';
import {isEmpty, has, set, isUndefined} from 'lodash';
import {makeRegionPolygon} from '../region/Region.js';
import {drawRegions} from '../region/RegionDrawer.js';
import {
    getMocOrderIndex, getMocSidePointsNuniq, getCornerForPix, getMocNuniq,
    isTileVisibleByPosition, initSidePoints, NSIDE4, getSidePointsNorder, NSIDE2, getSideNeighbor
} from '../HiPSMocUtil.js';
import {
    getHealpixCornerTool, getAllVisibleHiPSCells, getPointMaxSide, getHiPSNorderlevel, getProGradeTilePixels
} from '../HiPSUtil.js';
import DrawOp from './DrawOp.js';
import DrawUtil from './DrawUtil.js';
import CsysConverter, {CysConverter} from '../CsysConverter.js';
import {Style, TextLocation,DEFAULT_FONT_SIZE} from './DrawingDef.js';
import {rateOpacity} from '../../util/Color.js';
import {distanceToPolygon} from '../VisUtil.js';
import {getDevPixScaleDeg, isHiPSAitoff} from 'firefly/visualize/WebPlot.js';
import {getFoV} from 'firefly/visualize/PlotViewUtil.js';

const MOC_OBJ= 'MOCObj';
const DEFAULT_STYLE= Style.STANDARD;
const DEF_WIDTH = 1;
const MAX_MAPORDER = 25;
const PTILE_OPACITY_RATIO = 0.5;
// const OUTLINE_OPACITY_RATIO = 0.8;
const OUTLINE_OPACITY_RATIO = 1;
const MAX_SIDE_SEGMENT_PIX= 40; // a tile smaller than this on the screen is drawn with its 4 corners
const TILE_DEG_ORDER0= Math.sqrt(4*Math.PI/12) * 180/Math.PI; // approximate size of an order 0 HEALPix tile

/**
 * Draw one or more polygons defined in Multi-Order Coverage Map, MOC.
 * properties in DrawObj:
 *   drawObjAry: set of polygon drawObj
 *   regions:    set of polygon regions
 *   cellNums:   cell number list
 *
 * @param {Array} cellNums MOC cell number list
 * @param {Object} drawingDef
 * @param mocCsys
 * @return {object}
 */
function make(cellNums, drawingDef, mocCsys, mocFitsInfo) {
    if (!cellNums || !cellNums.length) return null;

    const {style=DEFAULT_STYLE, color} = drawingDef || {};
    const obj = DrawObj.makeDrawObj();
    obj.type = MOC_OBJ;

    const mocGroup = MocGroup.make(cellNums, undefined, mocCsys);
    mocGroup.mocFitsInfo= mocFitsInfo;
    mocGroup.makeGroups();
    return {...obj, regionOptions: {message: 'polygon2'}, mocGroup, style, color};
}




////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////

const draw=  {

	usePathOptimization(drawObj) {
		return drawObj.lineWidth===1;
	},

	getCenterPt(drawObj) {
		const ptsAry= getPtsAry(drawObj);
		let xSum = 0;
		let ySum = 0;
		let xTot = 0;
		let yTot = 0;
        if (!ptsAry.length) return makeWorldPt(xSum, ySum);

        ptsAry.forEach( (pts) => {
            pts.forEach((wp) => {
                xSum += wp.x;
                ySum += wp.y;
                xTot++;
                yTot++;
            });
        });
        return makeWorldPt(xSum / xTot, ySum / yTot);
	},

	getScreenDist(drawObj,plot, pt) {
		let minDist = Number.MAX_VALUE;
        getPtsAry(drawObj).forEach( (pts) => {
            const d = distanceToPolygon(pts, plot, pt);
            if (d < minDist) {
                minDist = d;
            }
        });
		return minDist;
	},

	draw(drawObj,ctx,plot,def,vpPtM,onlyAddToPath) {
        const drawParams= makeDrawParams(drawObj,def);
        if (drawObj.outlineLoops) {
            drawMocOutline(drawObj, ctx, plot, drawParams, onlyAddToPath);
        }
        else {
            drawMoc(drawObj, ctx, plot, drawParams, vpPtM, onlyAddToPath);
        }
	},

	toRegion(drawObj, plot, def) {
        const drawObjAry= drawObj.outlineLoops ?
            drawObj.outlineLoops.map( (loop) => drawRegions([makeRegionPolygon(loop, {message: 'polygon2'})])[0]) :
            drawObj.drawObjAry;
		return toRegion(drawObjAry, plot, makeDrawParams(drawObj,def),drawObj.renderOptions);
	},

	translateTo(drawObj,plot, apt) { }, //todo - maybe unnecessary
	rotateAround(drawObj, plot, angle, worldPt) { }//todo - maybe unnecessary
};

export default {make,draw, MOC_OBJ, PTILE_OPACITY_RATIO};

////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////
////////////////////////////////////////////////


/**
 * @param {Object} drawObj
 * @return {Array.<Array.<WorldPt>>} the point arrays of the tiles, or the loops of the outline
 */
const getPtsAry= (drawObj) => drawObj?.outlineLoops ?? drawObj?.drawObjAry?.map( (o) => o?.pts).filter(Boolean) ?? [];

function makeDrawParams(drawObj,def) {
    const style= drawObj.style || def.style || Style.STANDARD;
    const lineWidth= drawObj.lineWidth || def.lineWidth || DEF_WIDTH;
    const textLoc= drawObj.textLoc || def.textLoc || TextLocation.DEFAULT;
    const fontName= drawObj.fontName || def.fontName || 'helvetica';
    const fontSize= drawObj.fontSize || def.fontSize || DEFAULT_FONT_SIZE;
    const fontWeight= drawObj.fontWeight || def.fontWeight || 'normal';
    const fontStyle= drawObj.fontStyle || def.fontStyle || 'normal';
    const rotationAngle = drawObj.rotationAngle||undefined;
    const color = drawObj.color || def.color || 'green';

    return { color, lineWidth, textLoc, style, fontName, fontSize, fontWeight, fontStyle, rotationAngle };
}


const PROD_VISIBLE_TOTAL = 200000*2200;
/**
 * class MocGroup convert moc nuniq values into a set of norder and npix and store all nuniq per norder
 */
export class MocGroup {
    constructor(cellList, mGroup = null, plot = {}, mocCsys) {
        if (mGroup) {
            this.cells = mGroup.cells;
            this.groupInLevels = mGroup.groupInLevels;
            this.minOrder = mGroup.minOrder;
            this.maxOrder = mGroup.maxOrder;
            this.mocCsys = mGroup.mocCsys;
        } else {
            this.cells = cellList;
            this.groupInLevels = {};
            this.minOrder = 100;
            this.maxOrder = 0;
            this.mocCsys= mocCsys;
        }
        this.healpixCache = getHealpixCornerTool();

        // for each collection of visible tiles
        this.initCollection(plot);
    }

    static make(cellList, plot, mocCsys) {
        return new MocGroup(cellList, null, plot, mocCsys);
    }

    static copy(mGroup, plot) {
        return mGroup && new MocGroup(undefined, mGroup, plot);
    }

    initCollection(plot) {
        this.displayOrder = 8; // default
        this.hipsOrder = 2; // default
        this.inCollectVisibleTiles = false;
        this.visibleMap = {};
        this.highestOrderInMap = 1; // set in getVisibleTileMap
        this.resultCellsFromMoc = [];
        this.vTiles = {};   // visible tiles after first step filter by looking at parent tiles of lower order
        this.TOTAL = 0;
        this.total = 0;     // count total collected visible tiles for rendering
        this.incNpixs = {};     // npix of the tile that is tested as visible previously in reduceTiles
        this.notIncNpixs = {};  // npix of the tile that is tested as invisible previously in reduceTiles
        this.nextOrderToCollect = this.minOrder;
        this.plot = plot;
    }

    makeGroups() {
        let warn= false;
        this.cells.forEach((oneNuniq) => {
            if (!oneNuniq) {
                if (warn) return;
                warn= true;
                someZeroEntriesWarning(this.cells,this.mocFitsInfo);
                return;
            }
            const {norder, npix} = getMocOrderIndex(oneNuniq);
            const newMember = {npix, nuniq: oneNuniq};

            if (norder > this.maxOrder) {
                this.maxOrder = norder;
            }
            if (norder < this.minOrder) {
                this.minOrder = norder;
            }
            if (has(this.groupInLevels, [norder])) {
                this.groupInLevels[norder].push(newMember);
            } else {
                this.groupInLevels[norder] = [newMember];
            }
        });
        this.isAllSky = (this.minOrder === 0) && (this.maxOrder === 0) && (this.cells.length > 0);
        this.nextOrderToCollect = this.minOrder;
        return this.groupInLevels;
    }

    // get all tiles at some order including the created tile containing children or not
    getTilesAtOrder(order) {
        return this.includeOrder(order) ? this.groupInLevels[order] : null;
    }

    includeOrder(order) {
        return (order >= this.minOrder && order <= this.maxOrder && has(this.groupInLevels, [order]));
    }

    getMaxDisplayOrder(fov) {
        const MAX_DEPTH = getAppOptions()?.hips?.mocMaxDepth ?? 5;
        const {norder} = getHiPSNorderlevel(this.plot);

        this.hipsOrder = norder;
        // at most MAX_DEPTH orders deeper than the HiPS, but never less than the lowest order of the MOC
        this.displayOrder = Math.max(this.minOrder, this.hipsOrder + MAX_DEPTH);

        //for the wide FOV the moc does not need to got has deep
        if (fov>300 && this.displayOrder>6) this.displayOrder-=2;
        else if (fov>290 && this.displayOrder>6) this.displayOrder-=1;
        this.displayOrder = Math.max(this.minOrder, this.displayOrder); // the wide FOV reduction can go below minOrder
    }

    getVisibleTileMap() {          // init the visibleMap by finding visible tiles with the order less than displayOrder
        this.visibleMap = {};
        this.highestOrderInMap = 0;
        // no map is needed deeper than the highest order of the MOC, the deepest map is the most expensive to make
        const mapOrder= Math.min(this.displayOrder, MAX_MAPORDER, Math.max(this.maxOrder, 1));
        const wholeSky= getFoV(this.plot) > 200;

        new Array(mapOrder).fill(0).map((i, idx) => idx + 1)
            .find((d) => {
                if ((d > 1) && Object.keys(this.visibleMap[d - 1]).length > 5000) {
                    return true;
                }
                // With the whole sky showing almost every tile is visible and finding the visible tiles of the higher
                // orders is slow, use the children of the visible tiles of the order below. Stopping at order 3 here
                // would round up small tiles to order 3, much larger than in a spherical view of the same sky.
                const visibleSet= (d>3 && wholeSky) ?
                    getChildTileSet(this.visibleMap[d-1]) : getVisibleTilesAtOrderPerNpix(this.plot, d, this.mocCsys);
                set(this.visibleMap, [d], visibleSet);
                this.highestOrderInMap = d;
                return false;
            });
    }

    // npix collected from visibleMap at order
    visibleNpixAt(order) {
        return has(this.visibleMap, [order]) ? Object.keys(this.visibleMap[order]) : [];
    }

    noVisibleTilesAtOrder(order) {
        return ((!has(this.vTiles, [order])) || (!this.vTiles[order]) || (this.vTiles[order].length === 0));
    }

    filterTilesOnOrder(tiles, fromOrder, pOrder, vSet) {
        const fNum = (fromOrder - pOrder);

        return tiles.filter((oneTile) => {
            const ipix = lowerNpix(oneTile.npix, fNum);
            if (has(vSet, [ipix])) {
                return oneTile;
            } else {
                return false;
            }
        });
    }

    // first step filter out invisible tiles by looking at low  order parent tile
    searchVisibleTiles(stopAtOrder) {
        let parentOrder = this.highestOrderInMap;   // the order best fit for the plot
        let len = this.visibleNpixAt(parentOrder).length;
        const maxOrder = stopAtOrder ? Math.min(stopAtOrder, this.maxOrder) : this.maxOrder;

        // find the order with small number of visible tiles from highestOrderInMap for current plot
        for (let order = parentOrder-1; order >= 1; order--) {
            if (has(this.visibleMap, [order]) && this.visibleNpixAt(order).length <= len) {
                parentOrder = order;
                len = this.visibleNpixAt(order).length;
                if (len <= 50 && (order <= Math.max(1, maxOrder - 6))) break;
            }
        }

        for (let d = this.minOrder; d <= maxOrder; d++) {
            const tiles = this.getTilesAtOrder(d);
            if (!tiles || tiles.length===0) {          // no tiles on this order
                set(this.vTiles, [d], tiles);
            } else if (d < parentOrder)  {  // tile with order less than parent order to reduced to (including 0)
                set(this.vTiles, [d], tiles);
            } else {                                   // filter out invisible tiles by looking at parent order
                set(this.vTiles, [d], this.filterTilesOnOrder(tiles, d, parentOrder, this.visibleMap[parentOrder]));
            }
        }
    }

    addToResult(norder, npix, nuniq, isParentTile) {
        const uniq = !nuniq ? getMocNuniq(norder, npix) : nuniq;

        this.resultCellsFromMoc.push({nuniq: uniq, norder, npix, isParentTile});
        this.total++;
    }

    isNotInsideMap(visibleSet, ipix) {
        return  {invisible: !has(visibleSet, ipix), wpCorners: visibleSet[ipix]} ;
    };

    addingCandidates(ipix, nOrder, wpCorners, nuniq, isParentTile = false){
        getCornerForPix(nOrder, ipix, this.mocCsys, this.healpixCache, wpCorners);
        this.addToResult(nOrder, ipix, nuniq, isParentTile);
        return true;
    }

    // select visible tile from the MOC at order 0 (visible map not include visible tiles at order 0)
    selectTilesOrderZero(tiles) {
        const cc = CsysConverter.make(this.plot);
        tiles.find((oneTile) => {
            const {npix, nuniq} = oneTile;
            const {wpCorners} = getCornerForPix(0, npix, this.mocCsys, this.healpixCache);

            if (isTileVisibleByPosition(wpCorners, cc)) {
                this.addToResult(0, npix,nuniq);
            }

            return this.total >= this.TOTAL;
        });
    }

    // find visible tile for the MOC by checking the visible map
    selectTilesByMap(fromOrder, tiles) {
        tiles = isUndefined(tiles) ? this.getTilesAtOrder(fromOrder) : tiles;
        if (!tiles || tiles.length === 0) return;

        const vSet = this.visibleMap?.[fromOrder] ?? {};

        tiles.find((oneTile) => {
            const {npix, nuniq} = oneTile;
            // new nextNpix
            const tileInfo = this.isNotInsideMap(vSet, npix);
            if (tileInfo.invisible) {  // tile is not visible
                return false;
            }

            this.addingCandidates(npix, fromOrder, tileInfo.wpCorners, nuniq);
            return this.total >= this.TOTAL;
        });
    }


    reduceTiles(fromOrder, toOrder)  {
        const tiles = this.vTiles[fromOrder];
        if (!tiles || tiles.length === 0) return;                      // no tiles at child order

        const pVisibleSet = this.visibleMap[toOrder];
        if (Object.keys(pVisibleSet).length === 0) return;             // no visible tiles at parent order

        const includedNpixs = this.incNpixs?.[toOrder] ?? new Set();
        const notIncludedNpixs = this.notIncNpixs?.[toOrder] ?? new Set();
        const pNum = (fromOrder - toOrder);   // divide by 4 ** (from-to)


        tiles.find((oneTile) => {
            const {npix} = oneTile;
            const nextNpix = lowerNpix(npix, pNum);           // npix of parent tile at 'toOrder'

            if (includedNpixs.has(nextNpix) || notIncludedNpixs.has(nextNpix)) {    // already tested
                return false;
            }

            const tileInfo = this.isNotInsideMap(pVisibleSet, nextNpix);
            if (tileInfo.invisible) {                // parent tile is not visible
                notIncludedNpixs.add(nextNpix);
                return false;
            }
            if (this.addingCandidates(nextNpix, toOrder, tileInfo.wpCorners, null, true)) {    // add tile to the return list
                includedNpixs.add(nextNpix);
            }
            return (this.total >= this.TOTAL);
        });


        set(this.incNpixs, [toOrder], includedNpixs);
        set(this.notIncNpixs, [toOrder], notIncludedNpixs);
    }

    canGetVisTiles(order, plot) {
        if (getFoV(plot) < 200) return true;
        return order<=3;
    }

    expandVisibleMap(toOrder) {
        if (has(this.visibleMap, toOrder)) {
            return true;
        }

        if (toOrder > Math.min(this.displayOrder, MAX_MAPORDER)) return false;

        const lastOrder = this.getHighestOrderFromMap(toOrder);

        for (let pOrder = lastOrder+1; pOrder <= toOrder; pOrder++) {
            const incNum = NSIDE4[1];   // npix increment
            const sNpix = this.visibleNpixAt(pOrder-1).length * incNum;   // predicted maximum number of npix (tile) for 'toOrder in visibleMap
            const nTiles = this.vTiles[toOrder].length*0.5*(1+1/NSIDE4[toOrder-pOrder]);     // predicted max visible MOC tile at 'pOrder'

            // exntend the visible list in case the total visible MOC tile and the predicted maximum number less than some criterion
            if (((sNpix * nTiles <= PROD_VISIBLE_TOTAL)&&(sNpix <= 200000)) || (sNpix < nTiles && sNpix < 10000)) {
                let nextSet;

                if ( (this.canGetVisTiles(pOrder, this.plot)) &&
                    (this.visibleMap?.[(pOrder - 1)] && this.visibleNpixAt(pOrder - 1).length < 5000)) {
                    nextSet = getVisibleTilesAtOrderPerNpix(this.plot, pOrder, this.mocCsys);        // for not too big list
                } else {                                                       // extended from list of lower order
                    const npixAry = new Array(incNum).fill(0).map((i, idx) => idx);
                    nextSet = Object.keys(this.visibleMap[pOrder - 1]).reduce((prev, oneNpix) => {
                        const base_npix = oneNpix * incNum;

                        npixAry.forEach((i) => {
                            set(prev, [(base_npix + i)], null);
                        });

                        return prev;
                    }, {});
                }
                set(this.visibleMap, [pOrder], nextSet);
            } else {
                break;
            }
            if (pOrder === toOrder) {
                return true;
            }
        }
        return false;
    }

    getHighestOrderFromMap(byOrder) {
        return Object.keys(this.visibleMap).reduce((prev, order) => {
            const norder = Number(order);
            const vSet = this.visibleNpixAt(norder);

            if (!isEmpty(vSet) && (norder > prev) && (norder < byOrder)) {
                prev = norder;
            }
            return prev;
        }, 0);
    }

    collectVisibleTilesFromMoc(plot, storedSidePoints, timeLimit=20) {
        initSidePoints(storedSidePoints);

        if (!this.inCollectVisibleTiles) {
            this.initCollection(plot);
            this.getMaxDisplayOrder(getFoV(plot));
            this.getVisibleTileMap();

            this.searchVisibleTiles();      // filter out invisible tiles first, update this.vTiles
            this.inCollectVisibleTiles = true;
            this.nextOrderToCollect = this.minOrder;
            this.TOTAL = Object.keys(this.vTiles).reduce((prev, order) => {
                    prev += (this.noVisibleTilesAtOrder(order) ? 0 : this.vTiles[order].length);
                    return prev;
            }, 0);

        } else {
            let nextOrder = this.nextOrderToCollect;
            const t1 = performance.now();

            for (let d = Math.max(this.nextOrderToCollect, this.minOrder); d <= this.displayOrder; d++) {
                if (this.noVisibleTilesAtOrder(d)) {
                    nextOrder = d+1;
                    continue;
                }

                if (d === 0) {
                    this.selectTilesOrderZero(this.vTiles[0]);
                    nextOrder = d+1;
                } else {
                    const isExpanded = this.expandVisibleMap(d);

                    if (isExpanded) {
                        this.selectTilesByMap(d, this.vTiles[d]);
                        nextOrder = d+1;
                    } else {
                        nextOrder = d;
                        this.displayOrder = nextOrder;
                        break;
                    }
                }
                if (timeLimit) {
                    if (((performance.now() - t1) > timeLimit) || d === this.displayOrder) {
                        this.nextOrderToCollect = nextOrder;
                        return;
                    }
                }

                if (this.total >= this.TOTAL) break;
            }

            if ((this.total < this.TOTAL) && (nextOrder <= this.maxOrder) ) {
                const parentOrder = this.getHighestOrderFromMap(nextOrder);
                for (let rd = nextOrder; rd <= this.maxOrder; rd++) {
                    if (this.noVisibleTilesAtOrder(rd)) continue;
                    this.reduceTiles(rd, parentOrder);   // reduce tiles of higher order to parent tiles of lower order

                    if (timeLimit && ((performance.now() - t1) > timeLimit)) {
                        this.nextOrderToCollect= rd+1;
                        return;
                    }
                }
            }

            this.inCollectVisibleTiles = false;
        }
    }

    isInCollection() {
        return this.inCollectVisibleTiles;
    }

}


function drawMoc(mocObj, ctx, cc, drawParams, vpPtM,onlyAddToPath) {
    mocObj?.drawObjAry?.forEach((dObj) => {
        DrawOp.draw(dObj, ctx, cc, drawParams, vpPtM, onlyAddToPath);
    });
}

/**
 * Draw the loops of the outline of the combined MOC tiles. A segment is not drawn when an end is not on the
 * projection (behind the sphere) or when it wraps around a projection like Aitoff.
 * @param {Object} mocObj - draw object with outlineLoops
 * @param ctx
 * @param {CysConverter} cc
 * @param {Object} drawParams
 * @param {boolean} onlyAddToPath
 */
function drawMocOutline(mocObj, ctx, cc, drawParams, onlyAddToPath) {
    const {color, lineWidth}= drawParams;
    const checkWrap= Boolean(cc.projection?.isWrappingProjection?.());
    if (!onlyAddToPath) DrawUtil.beginPath(ctx, color, lineWidth, mocObj.renderOptions);
    for(const loop of mocObj.outlineLoops) {
        let lastDev, lastWp;
        for(let i= 0; i<=loop.length; i++) {
            const wp= loop[i % loop.length];
            const dev= cc.getDeviceCoords(wp);
            if (dev && lastDev && !(checkWrap && cc.coordsWrap(lastWp, wp))) ctx.lineTo(dev.x, dev.y);
            else if (dev) ctx.moveTo(dev.x, dev.y);
            lastDev= dev;
            lastWp= wp;
        }
    }
    if (!onlyAddToPath) DrawUtil.stroke(ctx);
}

const OUTLINE_KEY_SCALE= 1e7; // vertices of neighbor tiles that agree to 1e-7 degrees are the same vertex

/**
 * A key for a tile vertex. Neighbor tiles compute their shared vertices separately, so the values can differ in the
 * last digits, the longitude can be 0 or 360, and at a pole the longitude can be anything.
 * @param {WorldPt} wp
 * @return {string}
 */
function vertexKey(wp) {
    const lat= Math.round(wp.y * OUTLINE_KEY_SCALE);
    const atPole= Math.abs(lat) === 90 * OUTLINE_KEY_SCALE;
    const lon= atPole ? 0 : Math.round((((wp.x % 360) + 360) % 360) * OUTLINE_KEY_SCALE) % (360 * OUTLINE_KEY_SCALE);
    return `${lon},${lat}`;
}

// The corners of a tile are N, W, S, E. For each side of a tile in its base face's (x,y) (0: x+1, 1: y+1, 2: x-1,
// 3: y-1), the two corners on the side and the two children along the side, in the same direction along the side.
const SIDE_CORNERS= [[3,0],[0,1],[1,2],[2,3]];
const SIDE_CHILDREN= [[1,3],[3,2],[2,0],[0,1]];
const DEF_SIDE_LEVEL= 3;   // levels of points along a side when the screen scale is not known
const MAX_SIDE_LEVEL= 8;

/**
 * Find the sides of the tiles that are on the outline of the combined tiles. A side is checked against the tile of
 * the same order across it: if that tile is covered the side is inside a group, if nothing of it is covered the side
 * is on the outline, otherwise the side is split in two and each half is checked one order deeper. So a side is only
 * split where smaller tiles are next to it.
 * @param {Array.<{norder:number, npix:number}>} allCells
 * @return {Array.<{order:number, npix:number, side:number}>} the sides, or parts of sides, on the outline
 */
function findOutlineSides(allCells) {
    const cells= new Set();
    const partial= new Set();   // tiles with a cell inside but not covered by one cell
    for(const {norder, npix} of allCells) {
        cells.add(getMocNuniq(norder, npix));
        for(let o= norder-1, p= Math.floor(npix/4); o>=0; o--, p= Math.floor(p/4)) {
            const k= getMocNuniq(o, p);
            if (partial.has(k)) break;   // its parents are already in
            partial.add(k);
        }
    }
    const isCovered= (order, npix) => {
        for(let o= order, p= npix; o>=0; o--, p= Math.floor(p/4)) {
            if (cells.has(getMocNuniq(o, p))) return true;
        }
        return false;
    };
    const outlineSides= [];
    const addSide= (order, npix, side) => {
        const nbr= getSideNeighbor(order, npix, side);
        if (isCovered(order, nbr)) return;
        if (!partial.has(getMocNuniq(order, nbr))) {
            outlineSides.push({order, npix, side});
            return;
        }
        SIDE_CHILDREN[side].forEach( (c) => addSide(order+1, npix*4 + c, side));
    };
    allCells.forEach( ({norder, npix}) => [0,1,2,3].forEach( (side) => addSide(norder, npix, side)));
    return outlineSides;
}

/**
 * @param {number} npix
 * @param {number} side
 * @param {number} level
 * @return {Array.<number>} the npix of the tiles 'level' orders deeper along one side of the tile, in order
 */
function getSideTiles(npix, side, level) {
    let tiles= [npix];
    for(let i= 0; i<level; i++) tiles= tiles.flatMap( (t) => SIDE_CHILDREN[side].map( (c) => t*4 + c));
    return tiles;
}

/**
 * Make one draw object with the outline of the combined visible MOC tiles: closed loops around each group of tiles,
 * without the sides between tiles. Each side on the outline is drawn with points spaced for the screen, so the
 * number of points does not depend on how much deeper the smallest tiles are.
 * @param {Object} mocObj - with allCells, the visible tiles
 * @param {WebPlot} plot
 * @param {CoordinateSys} mocCsys
 * @param {Object} storedSidePoints
 * @return {Object|undefined} a MOC draw object with outlineLoops, undefined if there are no tiles
 */
export function createOutlineDrawObjInMoc(mocObj, plot, mocCsys, storedSidePoints) {
    initSidePoints(storedSidePoints);
    const {allCells=[], displayOrder, hipsOrder} = mocObj;
    if (!allCells.length) return undefined;
    const healpixCache= getHealpixCornerTool();
    const devPixScaleDeg= getDevPixScaleDeg(plot);

    // each side on the outline as a line of points, joined to the others at its end vertices
    const sidesAtVertex= new Map();
    const addAtVertex= (k, line) => sidesAtVertex.has(k) ? sidesAtVertex.get(k).push(line) : sidesAtVertex.set(k, [line]);
    const lines= findOutlineSides(allCells).map( ({order, npix, side}) => {
        const level= Math.min(getMaxSideLevel(order, devPixScaleDeg) ?? DEF_SIDE_LEVEL, MAX_SIDE_LEVEL);
        const [startCorner, endCorner]= SIDE_CORNERS[side];
        const tiles= getSideTiles(npix, side, level);
        const pts= tiles.map( (t, idx) => {
            const {wpCorners}= getCornerForPix(order+level, t, mocCsys, healpixCache, null, false);
            return idx<tiles.length-1 ? [wpCorners[startCorner]] : [wpCorners[startCorner], wpCorners[endCorner]];
        }).flat();
        const line= {pts, a: vertexKey(pts[0]), b: vertexKey(pts[pts.length-1]), used: false};
        addAtVertex(line.a, line);
        addAtVertex(line.b, line);
        return line;
    });

    // connect the lines into closed loops
    const outlineLoops= [];
    for(const first of lines) {
        if (first.used) continue;
        const loop= [];
        let line= first;
        let from= first.a;
        let lastPt;
        while (line) {
            line.used= true;
            const forward= line.a===from;
            const pts= forward ? line.pts : [...line.pts].reverse();
            loop.push(...pts.slice(0, -1));   // the last point is the first point of the next line
            lastPt= pts[pts.length-1];
            from= forward ? line.b : line.a;
            line= sidesAtVertex.get(from).find( (l) => !l.used);
        }
        if (from!==first.a) loop.push(lastPt);   // not closed, should not happen
        outlineLoops.push(loop);
    }

    return {...DrawObj.makeDrawObj(), type: MOC_OBJ, style: Style.STANDARD, outlineLoops,
        mocInfo: {outline: true, displayOrder, hipsOrder}};
}


/**
 * The most levels of points to put between the corners of a tile, so the sides are drawn with segments shorter
 * than MAX_SIDE_SEGMENT_PIX. A tile smaller than that on the screen gets 0, only its corners.
 * @param {number} norder
 * @param {number} devPixScaleDeg - degrees per screen pixel
 * @return {number|undefined} undefined if the scale is not known
 */
function getMaxSideLevel(norder, devPixScaleDeg) {
    if (!(devPixScaleDeg>0)) return undefined;
    const tilePix= TILE_DEG_ORDER0 / 2**norder / devPixScaleDeg;
    return tilePix < MAX_SIDE_SEGMENT_PIX ? 0 : Math.ceil(Math.log2(tilePix/MAX_SIDE_SEGMENT_PIX));
}

// create one drawObj for one tile
function createOneDrawObjInMoc(nuniq, norder, npix, displayOrder, hipsOrder, mocCoordsys, regionOptions, isAllSky,
                               isParentTile, devPixScaleDeg) {
    const polyPts = getMocSidePointsNuniq(norder, npix, hipsOrder+6, mocCoordsys, isAllSky,
        getMaxSideLevel(norder, devPixScaleDeg));
    if (!polyPts)  return null;

    const polyRegion = makeRegionPolygon(polyPts, regionOptions);
    const drawObj = drawRegions([polyRegion])[0];
    const mocInfo = {norder, displayOrder, hipsOrder, npix, nuniq, isParentTile};
    return {...drawObj, color: undefined, mocInfo};
}

// create all drawObjs
export function createDrawObjsInMoc(mocObj, plot, mocCsys, startIdx, endIdx, storedSidePoints) {
    initSidePoints(storedSidePoints);
    const {displayOrder, regionOptions={}, allCells, hipsOrder, mocGroup, style=Style.STANDARD, color} = mocObj;

    startIdx = (startIdx >= 0 && startIdx < allCells.length) ? startIdx : 0;
    endIdx = (endIdx && endIdx < allCells.length) ? endIdx : allCells.length-1;

    if (startIdx === 0) {
        mocObj.drawObjAry = [];
    }
    const fov= getFoV(plot);
    const devPixScaleDeg= getDevPixScaleDeg(plot);
    // the fill color of the round-up (parent) tiles is the same for all tiles, compute it once
    const parentFillColor= rateOpacity(color, style===Style.FILL ? PTILE_OPACITY_RATIO : OUTLINE_OPACITY_RATIO);

    const drawObjs = allCells.slice(startIdx, endIdx+1).reduce((prev, oneCell) => {
        const {norder, npix, nuniq, isParentTile} = oneCell;
        const drawObj = createOneDrawObjInMoc(nuniq, norder, npix, displayOrder, hipsOrder,  mocCsys,
                                              regionOptions, mocGroup.isAllSky, isParentTile, devPixScaleDeg);

        let drawObjAry;
        if (fov>70 && drawObj?.mocInfo.norder<4) {
            drawObjAry= confirmGoodObj(plot, drawObj, mocObj,mocCsys);
        }

        if (!drawObjAry && drawObj) drawObjAry= [drawObj];

        if (drawObjAry) {
            drawObjAry.forEach( (dObj) => {
                dObj.style = style;
                if (isParentTile) dObj.fillColor = parentFillColor; // this fill color is specifically for the round-up tile
                prev.push(dObj);
            });
        }
        return prev;
    }, []);

    return drawObjs;
}

function confirmGoodObj(plot, inDrawObj, inMocObj, mocCsys, maxDepth=4) {
    const {mocInfo}= inDrawObj;
    if (mocInfo.norder>maxDepth) return [inDrawObj];
    const cc= CysConverter.make(plot);
    const {pts}= inDrawObj;
    const wrapping= pts.some( (pt,idx) => cc.coordsWrap(pt, pts[idx-1]));
    if (!wrapping) return [inDrawObj];

    const {displayOrder, regionOptions={}, mocGroup} = inMocObj;
    const nPixAry= getProGradeTilePixels(mocInfo.npix);
    const proNorder= mocInfo.norder+1;
    const nextDrawObjAry= nPixAry.map( (proNpix) => {
        if (!getSidePointsNorder(proNorder, proNpix)) {
            const {ipix,wpCorners}=  getHealpixCornerTool().makeCornersForPix(proNpix, 2**proNorder, mocCsys);
            getSidePointsNorder(proNorder, proNpix,wpCorners);
        }
        
        return createOneDrawObjInMoc(getMocNuniq(proNorder,proNpix), proNorder, proNpix,
            displayOrder, mocInfo.hipsOrder,  mocCsys,
            regionOptions, mocGroup.isAllSky, true, getDevPixScaleDeg(plot));

    });

    const results= [];
    nextDrawObjAry.forEach( (nDrawObj) => {
        const resultAry= confirmGoodObj(plot,nDrawObj,inMocObj, mocCsys, maxDepth);
        if (resultAry?.length) results.push(...resultAry);
    });

    return results;
}



/**
 * The children of a set of tiles, the npix of the next order. The corners are not known, they are computed when needed.
 * @param {Object} tileSet - npix to corners
 * @return {Object} npix of the next order to null
 */
function getChildTileSet(tileSet) {
    const childSet= {};
    Object.keys(tileSet).forEach( (npix) => {
        const base= Number(npix) * 4;
        for(let i= 0; i<4; i++) childSet[base+i]= null;
    });
    return childSet;
}

function getVisibleTilesAtOrderPerNpix(plot, order, mocCsys) {
    const {centerWp, fov} = getPointMaxSide(plot, plot.viewDim);

    return getAllVisibleHiPSCells(order, centerWp, fov, mocCsys, isHiPSAitoff(plot))
            .reduce((npix_set, oneTile) => {
                set(npix_set, [oneTile.ipix], oneTile.wpCorners);
                return npix_set;
            }, {});
}

export function setMocDisplayOrder(mocObj) {
    const {resultCellsFromMoc: allCells, displayOrder, hipsOrder} = mocObj.mocGroup || {};
    return Object.assign(mocObj, {allCells, displayOrder, hipsOrder});
}

function toRegion(drawObjAry, plot, drawParams) {
	const resRegions = [];

	return drawObjAry.reduce( (prev, dObj) => {
		const regList = DrawOp.toRegion(dObj, plot, drawParams);

		if (!isEmpty(regList)) {
			prev.push(...regList);
		}

		return prev;
	}, resRegions);
}


function someZeroEntriesWarning(cells=[], mocFitsInfo) {
    const cnt= cells.filter( (c) => !c).length;
    if (mocFitsInfo) {
        logger.warn(`Bad MOC: nuniq zero warning: ${mocFitsInfo.mocURL || mocFitsInfo.fitsPath}`);
    }
    logger.warn(`Bad MOC: nuniq zero warning: ${cnt} out of ${cells.length} nuniq entries in the MOC are zero`);
}


const outputTime = (msg, t0) => {
    const t1 = performance.now();
    console.log(msg + ' took ' + (t1-t0) + ' msec');
};

const lowerNpix = (npix, level) => Math.trunc(npix/NSIDE4[level]);