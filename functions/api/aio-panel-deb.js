/* Public download of the official standard DEB; never consumes FREE quota. */
import {servePublicPanel} from './aio-panel-ipk.js';
export const onRequestGet=context=>servePublicPanel(context,'deb');
export const onRequestHead=onRequestGet;
