// Import the core and reviewed plain-text plugins, never full.js.
// RichText and Formula import Quill; neither is needed for the supported
// plain node editor or for XMind interchange.
import MindMap from 'simple-mind-map/index.js';
import Drag from 'simple-mind-map/src/plugins/Drag.js';
import Select from 'simple-mind-map/src/plugins/Select.js';
import KeyboardNavigation from 'simple-mind-map/src/plugins/KeyboardNavigation.js';
import xmind from 'simple-mind-map/src/parse/xmind.js';
MindMap.xmind=xmind;
MindMap.version='0.14.0-fix.3';
MindMap.usePlugin(Drag).usePlugin(Select).usePlugin(KeyboardNavigation);
export default MindMap;
