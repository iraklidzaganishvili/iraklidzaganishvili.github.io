/** The three project layers: where one rock ends and the next begins. What lies in each of them is a file of its own. */
import { stage } from '../stage';
import './layers-screens';
import './layers-traces';
import './layers-robot';

const layers = [...document.querySelectorAll('.bed')];

stage.add({
  measure(L) {
    const boxes = layers.map(stage.box), last = boxes[boxes.length - 1];
    L.beds = [...boxes.map(b => b.y), last.y + last.h + (L.phone ? 6 : 14)];
  },
});
