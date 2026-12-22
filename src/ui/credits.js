// Credits: whose work is in the game, shown from the main menu (title.js). To add one, add a line to a part below.
// Some licenses ask for the author, the license and a note of changes (CC BY does); others ask for nothing and are thanked anyway.
import { h } from './ui.js';

const BY3 = ['CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/'];
const CC0 = ['CC0, public domain', 'https://creativecommons.org/publicdomain/zero/1.0/'];
const PD = ['Public domain', 'https://creativecommons.org/publicdomain/mark/1.0/'];
const FIELD = 'https://commons.wikimedia.org/wiki/Category:PDsounds.org';
const MIT = ['MIT license', 'https://opensource.org/license/mit'];

const CREDITS = [
  { title: 'Theme song', note: 'Composed for Brushwood with Claude, and played by recordings of real instruments, retuned, edited and mixed for this piece.', of: [
    { what: 'Piano', name: 'Salamander Grand Piano V3', by: 'Alexander Holm', url: 'https://archive.org/details/SalamanderGrandPianoV3', license: BY3 },
    { what: 'Orchestra', name: 'VSCO 2: Community Edition', by: 'Versilian Studios', url: 'https://github.com/sgossner/VSCO-2-CE', license: CC0 },
    { what: 'Guitar', name: 'Shinyguitar', by: 'D. Smolken, Karoryfer Lecolds', url: 'https://github.com/sfzinstruments/karoryfer.shinyguitar', license: CC0 },
  ] },
  { title: 'Sounds', note: 'Cut and leveled from recordings people gave to PDsounds.org, now kept by Wikimedia Commons (each one is listed in assets/sounds/SOURCES.md). The wind, rain, water and flames are made in code.', of: [
    { what: 'Thunder, wood, gravel and shallow water', name: 'Field recordings', by: 'stephan', url: FIELD, license: PD },
    { what: 'Footsteps', name: 'Forest tracks', by: 'tball74', url: FIELD, license: PD },
    { what: 'Splashes', name: 'Bathtub water splashes', by: 'gradha', url: FIELD, license: PD },
    { what: 'Rock', name: 'Grinding and tapping rocks', by: 'stilgar', url: FIELD, license: PD },
    { what: 'Pebbles', name: 'Small pebbles on concrete', by: 'earthcalling', url: FIELD, license: PD },
    { what: 'Cloth', name: 'Hanging laundry', by: 'ezwa', url: FIELD, license: PD },
    { what: 'Landings', name: 'Dull thud', by: 'gregoryweir', url: FIELD, license: PD },
  ] },
  { title: 'Code', of: [
    { what: '3D graphics', name: 'three.js', by: 'the three.js authors', url: 'https://threejs.org', license: MIT },
    { what: 'Noise in the title fire', name: 'webgl-noise', by: 'Ian McEwan, Ashima Arts', url: 'https://github.com/ashima/webgl-noise', license: MIT },
  ] },
];

const link = (text, href) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

export const credits = () => [h('p', { class: 'credits-by' }, 'A game by ', h('strong', {}, 'Ethan Vogt')), ...CREDITS.map(({ title, note, of }) => h('section', { class: 'ui-stack' },
  h('h3', { class: 'ui-sub' }, title), note && h('p', { class: 'ui-dim' }, note),
  h('ul', { class: 'credits-list ui-stack' }, ...of.map((c) => h('li', {},
    h('span', { class: 'ui-dim ui-small' }, `${c.what} · `, link(...c.license)), h('span', {}, link(c.name, c.url), ` by ${c.by}`))))))];
