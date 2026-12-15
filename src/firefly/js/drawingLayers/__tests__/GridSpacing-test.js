import {chooseLevels, formatLatLabel, formatLonLabel, getGridSteps, makeLatLevels, makeLonLevels} from '../GridSpacing.js';

const viewDim = {width: 1000, height: 700};

describe('grid spacing', () => {
    test('steps are round atlas values', () => {
        const dms = [30, 15, 10, 5, 2, 1, 30 / 60, 20 / 60, 15 / 60, 10 / 60, 5 / 60, 2 / 60, 1 / 60];
        for (const degPerPix of [0.3, 0.05, 0.01, 0.002]) {
            const {latStep} = getGridSteps({degPerPix, viewDim, sexagesimal: true});
            expect(dms.some((s) => Math.abs(s - latStep) < 1e-12)).toBe(true);
        }
        expect(getGridSteps({degPerPix: 0.05, viewDim, sexagesimal: false}).latStep).toBe(5);
    });

    test('spacing gets finer as the user zooms in', () => {
        const coarse = getGridSteps({degPerPix: 0.05, viewDim, sexagesimal: true});
        const fine = getGridSteps({degPerPix: 0.0005, viewDim, sexagesimal: true});
        expect(fine.latStep).toBeLessThan(coarse.latStep);
        expect(fine.lonStep).toBeLessThan(coarse.lonStep);
    });

    test('longitude step grows away from the equator', () => {
        const eq = getGridSteps({degPerPix: 0.01, viewDim, refLat: 0, sexagesimal: true});
        const high = getGridSteps({degPerPix: 0.01, viewDim, refLat: 70, sexagesimal: true});
        expect(high.lonStep).toBeGreaterThan(eq.lonStep);
    });

    test('levels are multiples of the step and wrap through 0', () => {
        expect(makeLonLevels(350, 10, 5)).toEqual([350, 355, 0, 5, 10]);
        expect(makeLonLevels(-10, 10, 5)).toEqual([350, 355, 0, 5, 10]);
        expect(makeLonLevels(0, 360, 30)).toHaveLength(12);
        expect(makeLatLevels(-90, 90, 30)).toEqual([-60, -30, 0, 30, 60]);
        expect(makeLatLevels(10.2, 19.9, 2)).toEqual([12, 14, 16, 18]);
    });

    test('chooseLevels keeps the line count in bounds', () => {
        expect(chooseLevels({min: 0, max: 1, step: 1 / 3600, isLon: false, sexagesimal: true}).levels.length).toBeLessThanOrEqual(40);
        expect(chooseLevels({min: 10.1, max: 10.4, step: 1, isLon: false, sexagesimal: false}).levels.length).toBeGreaterThanOrEqual(2);
    });

    test('labels show only the precision the step needs', () => {
        expect(formatLonLabel(187.5, 7.5, true)).toBe('12h30m');
        expect(formatLonLabel(30, 30, true)).toBe('2h');
        expect(formatLonLabel(10.0041666667, 15 / 3600, true)).toBe('0h40m01s');
        expect(formatLatLabel(30.25, 1 / 60, true)).toBe('+30°15\'');
        expect(formatLatLabel(-0.5, 0.5, true)).toBe('-0°30\'');
        expect(formatLatLabel(0, 10, true)).toBe('0°');
        expect(formatLatLabel(-45.12345, 0.1 / 3600, true)).toBe('-45°07\'24.4"');
        expect(formatLonLabel(150.5, 0.5, false)).toBe('150.5°');
        expect(formatLatLabel(-12.65, 0.05, false)).toBe('-12.65°');
    });
});
