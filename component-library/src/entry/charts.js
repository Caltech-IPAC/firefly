// '@ipac/firefly-components/charts'. Safe to import on a host app's server.
import {lazyComponent} from './FireflyProvider.jsx';

export const ChartPanel     = lazyComponent('ChartPanel',     (ff) => ff.charts.ChartPanel, 'panel');
export const ScatterChart   = lazyComponent('ScatterChart',   (ff) => ff.charts.ScatterChart, 'panel');
export const HistogramChart = lazyComponent('HistogramChart', (ff) => ff.charts.HistogramChart, 'panel');
