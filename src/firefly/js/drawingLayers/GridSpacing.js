/*
 * License information at https://github.com/Caltech-IPAC/firefly/blob/master/License.txt
 */

/**
 * Choose coordinate grid spacing the way a sky atlas does: the lines fall on round values
 * (degrees, half degrees, arc minutes, hours, minutes of time, ...) and the spacing is chosen from the
 * zoom level so the lines are about the same distance apart on the screen at any zoom.
 *
 * All values are in degrees.
 */

const ARCMIN = 1 / 60;
const ARCSEC = 1 / 3600;
const HOUR = 15;          // one hour of right ascension in degrees
const MIN_T = HOUR / 60;  // one minute of time
const SEC_T = HOUR / 3600; // one second of time

const decimalSubDegree = (smallest) => {
    const steps = [];
    for (let p = 1; p <= 12 && 10 ** -p >= smallest; p++) steps.push(5 * 10 ** -p, 2 * 10 ** -p, 10 ** -p);
    return steps;
};

/** decimal degrees: 30, 15, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, ... */
const DECIMAL_STEPS = [30, 15, 10, 5, 2, 1, ...decimalSubDegree(1e-9)];

/** sexagesimal degrees (dec/lat): 30°, 15° ... 1°, 30' ... 1', 30" ... 1", then decimals of an arc second */
const DMS_STEPS = [30, 15, 10, 5, 2, 1,
    30 * ARCMIN, 20 * ARCMIN, 15 * ARCMIN, 10 * ARCMIN, 5 * ARCMIN, 2 * ARCMIN, ARCMIN,
    30 * ARCSEC, 20 * ARCSEC, 15 * ARCSEC, 10 * ARCSEC, 5 * ARCSEC, 2 * ARCSEC, ARCSEC,
    ...decimalSubDegree(1e-6).map((s) => s * ARCSEC)];

/** right ascension in time: 2h, 1h, 30m ... 1m, 30s ... 1s, then decimals of a second of time */
const HMS_STEPS = [2 * HOUR, HOUR,
    30 * MIN_T, 20 * MIN_T, 15 * MIN_T, 10 * MIN_T, 5 * MIN_T, 2 * MIN_T, MIN_T,
    30 * SEC_T, 20 * SEC_T, 15 * SEC_T, 10 * SEC_T, 5 * SEC_T, 2 * SEC_T, SEC_T,
    ...decimalSubDegree(1e-6).map((s) => s * SEC_T)];

/** how far apart, in screen pixels, we would like the lines to be */
export const TARGET_LINE_SPACING_PIX = 120;
const MIN_TARGET_SPACING_PIX = 60;
const LINES_ACROSS_VIEW = 9; // a step is picked that gives up to this many lines across the short side of the view
const MAX_COS_LAT_STRETCH_LAT = 80; // limit the longitude step stretch near the poles

/**
 * @param {Array.<number>} steps - descending list of allowed steps
 * @param {number} desired - the smallest step we want
 * @return {number} the smallest allowed step that is >= desired, or the largest step
 */
function pickStep(steps, desired) {
    if (!(desired > 0)) return steps[0];
    for (let i = steps.length - 1; i >= 0; i--) {
        if (steps[i] >= desired * (1 - 1e-9)) return steps[i];
    }
    return steps[0];
}

/**
 * @param {boolean} sexagesimal - true when labels are hms/dms (equatorial with the hms format)
 * @param {boolean} isLon
 * @return {Array.<number>}
 */
const getStepList = (sexagesimal, isLon) => sexagesimal ? (isLon ? HMS_STEPS : DMS_STEPS) : DECIMAL_STEPS;

/**
 * Compute the grid steps
 * @param {Object} p
 * @param {number} p.degPerPix - degrees per screen pixel
 * @param {{width:number,height:number}} p.viewDim - size of the view in screen pixels
 * @param {number} p.refLat - latitude used to stretch the longitude step (lines of longitude converge toward the poles)
 * @param {boolean} p.sexagesimal - use hms/dms steps
 * @return {{lonStep:number, latStep:number}}
 */
export function getGridSteps({degPerPix, viewDim, refLat = 0, sexagesimal = false}) {
    const {width = 0, height = 0} = viewDim ?? {};
    const minSide = Math.min(width, height) || 600;
    const targetPix = Math.max(MIN_TARGET_SPACING_PIX, Math.min(TARGET_LINE_SPACING_PIX, minSide / LINES_ACROSS_VIEW));
    const desired = degPerPix * targetPix;
    const latStep = pickStep(getStepList(sexagesimal, false), desired);
    const cosLat = Math.cos(Math.min(Math.abs(refLat), MAX_COS_LAT_STRETCH_LAT) * Math.PI / 180);
    // base the longitude step on the latitude step so the grid cells are close to square on the sky
    const lonStep = pickStep(getStepList(sexagesimal, true), Math.max(desired, latStep * .9) / cosLat);
    return {lonStep, latStep};
}

const roundTo = (v, step) => {
    const decimals = Math.max(0, Math.min(12, Math.ceil(-Math.log10(step)) + 2));
    return Number(v.toFixed(decimals));
};

/**
 * Longitude levels: every multiple of step in the range. The range may wrap through 0 (min > max).
 * A range of (nearly) the full circle returns the whole circle.
 * @param {number} min
 * @param {number} max
 * @param {number} step
 * @return {Array.<number>} values in [0,360)
 */
export function makeLonLevels(min, max, step) {
    let span = max - min;
    if (span < 0) span += 360;
    const fullCircle = span >= 359 || (min === 0 && max === 360);
    const kStart = fullCircle ? 0 : Math.ceil(min / step - 1e-9);
    const kEnd = fullCircle ? Math.round(360 / step) - 1 : Math.floor((min + span) / step + 1e-9);
    const levels = [];
    for (let k = kStart; k <= kEnd && levels.length < 2000; k++) {
        let v = roundTo(k * step, step) % 360;
        if (v < 0) v += 360;
        if (!levels.includes(v)) levels.push(v);
    }
    return levels;
}

/**
 * Latitude levels: every multiple of step in the range, the poles themselves are left out
 * @param {number} min
 * @param {number} max
 * @param {number} step
 * @return {Array.<number>}
 */
export function makeLatLevels(min, max, step) {
    const levels = [];
    const kStart = Math.ceil(Math.max(min, -90) / step - 1e-9);
    const kEnd = Math.floor(Math.min(max, 90) / step + 1e-9);
    for (let k = kStart; k <= kEnd && levels.length < 2000; k++) {
        const v = roundTo(k * step, step);
        if (Math.abs(v) < 90) levels.push(v);
    }
    return levels;
}

const pad = (n, width) => String(n).padStart(width, '0');

/**
 * number of decimals needed to show values that are multiples of step, in units of unitSize
 */
const decimalsFor = (step, unitSize) => {
    const s = step / unitSize;
    if (s >= 1 - 1e-9) return 0;
    return Math.max(0, Math.ceil(-Math.log10(s) - 1e-9));
};

/**
 * Split a positive value into sexagesimal fields rounded to the precision of the step
 * @param {number} value - in units of the major field (hours or degrees)
 * @param {number} stepInMajor - step in units of the major field
 * @return {{major:number, min:number, sec:number, secDecimals:number, fields:number}}
 *     fields: 1 = major only, 2 = major and minutes, 3 = major, minutes and seconds
 */
function toSexagesimal(value, stepInMajor) {
    const fields = stepInMajor >= 1 - 1e-9 ? 1 : stepInMajor * 60 >= 1 - 1e-9 ? 2 : 3;
    const secDecimals = fields === 3 ? decimalsFor(stepInMajor * 3600, 1) : 0;
    const unitsPerMajor = fields === 1 ? 1 : fields === 2 ? 60 : 3600 * 10 ** secDecimals;
    const units = Math.round(value * unitsPerMajor);
    if (fields === 1) return {major: units, min: 0, sec: 0, secDecimals, fields};
    if (fields === 2) return {major: Math.floor(units / 60), min: units % 60, sec: 0, secDecimals, fields};
    const secUnitsPerMin = 60 * 10 ** secDecimals;
    const totalSecUnits = units;
    const major = Math.floor(totalSecUnits / (60 * secUnitsPerMin));
    const rem = totalSecUnits - major * 60 * secUnitsPerMin;
    const min = Math.floor(rem / secUnitsPerMin);
    const sec = (rem - min * secUnitsPerMin) / 10 ** secDecimals;
    return {major, min, sec, secDecimals, fields};
}

const formatSec = (sec, decimals) => {
    const s = sec.toFixed(decimals);
    return decimals ? s.padStart(3 + decimals, '0') : pad(s, 2);
};

/**
 * Make a label for a longitude grid line
 * @param {number} lon - degrees
 * @param {number} step - the grid step in degrees
 * @param {boolean} sexagesimal - if true make a RA label like 12h30m
 * @return {string}
 */
export function formatLonLabel(lon, step, sexagesimal) {
    let v = lon % 360;
    if (v < 0) v += 360;
    if (!sexagesimal) {
        const s = v.toFixed(decimalsFor(step, 1));
        return (Number(s) >= 360 ? (0).toFixed(decimalsFor(step, 1)) : s) + '°';
    }
    const {major, min, sec, secDecimals, fields} = toSexagesimal(v / HOUR, step / HOUR);
    const h = major % 24;
    if (fields === 1) return `${h}h`;
    if (fields === 2) return `${h}h${pad(min, 2)}m`;
    return `${h}h${pad(min, 2)}m${formatSec(sec, secDecimals)}s`;
}

/**
 * Make a label for a latitude grid line
 * @param {number} lat - degrees
 * @param {number} step - the grid step in degrees
 * @param {boolean} sexagesimal - if true make a Dec label like +30°15'
 * @return {string}
 */
export function formatLatLabel(lat, step, sexagesimal) {
    if (!sexagesimal) return lat.toFixed(decimalsFor(step, 1)) + '°';
    const {major, min, sec, secDecimals, fields} = toSexagesimal(Math.abs(lat), step);
    const allZero = major === 0 && min === 0 && sec === 0;
    const sign = allZero ? '' : lat < 0 ? '-' : '+';
    if (fields === 1) return `${sign}${major}°`;
    if (fields === 2) return `${sign}${major}°${pad(min, 2)}'`;
    return `${sign}${major}°${pad(min, 2)}'${formatSec(sec, secDecimals)}"`;
}

/**
 * @param {number} step
 * @param {boolean} sexagesimal
 * @param {boolean} isLon
 * @param {number} dir - 1 for the next larger step, -1 for the next smaller step
 * @return {number|undefined} the next step in the list or undefined at the end of the list
 */
function nextStep(step, sexagesimal, isLon, dir) {
    const steps = getStepList(sexagesimal, isLon); // descending
    const idx = steps.findIndex((s) => Math.abs(s - step) <= step * 1e-9);
    if (idx < 0) return undefined;
    return steps[idx - dir];
}

/**
 * Make the levels for one axis, starting with the given step and moving to a larger or smaller round step
 * when there would be too many or too few lines.
 * @param {Object} p
 * @param {number} p.min
 * @param {number} p.max
 * @param {number} p.step - starting step, from getGridSteps
 * @param {boolean} p.isLon
 * @param {boolean} p.sexagesimal
 * @param {number} [p.minCount]
 * @param {number} [p.maxCount]
 * @return {{levels:Array.<number>, step:number}}
 */
export function chooseLevels({min, max, step, isLon, sexagesimal, minCount = 2, maxCount = 40}) {
    const make = (s) => isLon ? makeLonLevels(min, max, s) : makeLatLevels(min, max, s);
    let levels = make(step);
    for (let i = 0; i < 40 && levels.length > maxCount; i++) {
        const s = nextStep(step, sexagesimal, isLon, 1);
        if (!s) break;
        step = s;
        levels = make(step);
    }
    for (let i = 0; i < 40 && levels.length < minCount; i++) {
        const s = nextStep(step, sexagesimal, isLon, -1);
        if (!s) break;
        const next = make(s);
        if (next.length > maxCount) break;
        step = s;
        levels = next;
    }
    return {levels, step};
}
