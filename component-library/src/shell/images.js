// '@ipac/firefly-components/images'. Safe to import on a host app's server.
import {lazyComponent} from './FireflyProvider.jsx';

export const ImagePlot = lazyComponent('ImagePlot', (ff) => ff.images.ImagePlot, 'panel');
export const Coverage  = lazyComponent('Coverage',  (ff) => ff.images.Coverage, 'panel');

// Needs no running Firefly: it can be used anywhere, also during render and on a server.
export {default as WebPlotRequest} from 'firefly/visualize/WebPlotRequest.js';
