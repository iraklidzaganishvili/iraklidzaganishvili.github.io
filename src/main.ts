/** Every part of the page plugs itself into the stage; then it starts. The order is the order down the page. */
import { stage } from './stage';
import './parts/summit';
import './parts/layers';
import './parts/shaft';
import './parts/winstride';
import './parts/bugs';
import './parts/camp';
import './parts/foot';
import './parts/level';
import './parts/viewer';

stage.start();
