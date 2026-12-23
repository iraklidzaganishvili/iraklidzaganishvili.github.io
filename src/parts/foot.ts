/** How this page works: the one number in it that depends on the window. */
import { stage } from '../stage';

const NUMBERS = ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

stage.add({ drawn(d) { document.querySelector('#stretch')!.textContent = 'about ' + (NUMBERS[Math.round(d.stretch)] || Math.round(d.stretch)); } });
