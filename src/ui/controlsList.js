// What every key does, as shown on the Controls page of Options (options.js).
import { h, keys } from './ui.js';

const PARTS = [
  ['Getting about', [[['W', 'A', 'S', 'D'], 'Move'], [['Shift'], 'Walk'], [['Caps'], 'Swap run and walk'], [['R'], 'Keep running'], [['Space'], 'Jump'], [['\\'], 'Walk or fly'], [['Space', 'C'], 'Fly up or down'], [['Shift'], 'Fly faster'], [['F'], 'Flashlight on or off']]],
  ['On rock', [[['W'], 'Climb a face too steep to walk up'], [['S'], 'Climb down; walk backward off the top to start down'], [['A', 'D'], 'Climb across'], [['Space'], 'Let go']]],
  ['In the water', [[['W'], 'Swim; you float once it’s deep enough'], [['Shift'], 'An easy breaststroke'], [['R'], 'Keep swimming']]],
  ['Gathering', [[['E'], 'Pick up; hold to keep going'], [['Q'], 'Drop one'], [['Shift', 'Q'], 'Drop the whole stack'], [['1–8'], 'Choose a slot'], [['Wheel'], 'Next slot'], [['I'], 'Open your pack']]],
  ['Dead trees', [[['E'], 'Chop; hold to keep going']]],
  ['Fishing', [[['C'], 'Take out the rod; again to put it away'], [['Mouse'], 'Hold to swing back, let go to cast'], [['Click'], 'Strike as the float goes under, or, in the sea, as the rod is pulled down'], [['Mouse'], 'Hold to reel; ease off when a fish runs'], [['A', 'D'], 'Lean the rod against it'], [['E'], 'Keep your catch'], [['Q'], 'Let it go'], [['L'], 'Your logbook']]],
  ['Binoculars', [[['Z'], 'Lift them to your eyes; again to put them down'], [['Wheel'], 'Closer, or a wider view']]],
  ['Campfires', [[['B'], 'Choose a spot; again to stop'], [['E'], 'Build it there'], [['E'], 'At a fire: put wood on'], [['E'], 'With a fish chosen: put it over the fire'], [['E'], 'At a cooked fish: help yourself']]],
  ['Your tent', [[['T'], 'Choose a spot; again to stop'], [['E'], 'Lay it out, then do each job; hold to hammer'], [['E'], 'At the door: crawl in or out'], [['E'], 'Inside, at your bedroll: turn in. Once everyone has, you all sleep for six hours'], [['T'], 'Once it’s laid out: color, door, pack up']]],
  ['Vehicles', [[['V'], 'Choose the ATV, the boat or the canoe'], [['E'], 'Put it where you’re looking'], [['Wheel'], 'Turn it'], [['V'], 'Again, to stop choosing']]],
  ['The ATV', [[['E'], 'Get on, or off once stopped'], [['W', 'S'], 'Go, slow down, back up'], [['A', 'D'], 'Steer'], [['Space'], 'Hand brake, to skid'], [['R'], 'Keep going']]],
  ['The boat', [[['E'], 'Climb in, or out once it’s slow'], [['W', 'S'], 'Ahead, slow down, astern'], [['A', 'D'], 'Steer'], [['R'], 'Keep going'], [['Space'], 'On a bench: take the helm, if it’s empty or its driver is fishing'], [['C'], 'Fish, from any seat; at the helm, W goes back to driving']]],
  ['The canoe', [[['E'], 'Get in, or out once it’s slow'], [['W', 'S'], 'Paddle ahead, or back. Two go faster than one'], [['A', 'D'], 'Turn'], [['Shift'], 'Hold for easy, quiet strokes: animals take you for someone sitting still'], [['R'], 'Keep going'], [['Space'], 'In the bow: move to the stern, if it’s empty'], [['C'], 'Fish, from either seat; W goes back to paddling']]],
  ['The map', [[['M'], 'Show or hide it'], [['+', '−'], 'Closer, or more of the island']]],
  ['The game', [[['Esc'], 'The menu: options, and the way back to the title screen'], [['/'], 'Let go of the mouse, or take it back'], [['Y'], 'Your hiker'], [['P'], 'Painted look']]],
];

export const controlsList = () => h('div', { class: 'controls-list' }, ...PARTS.map(([title, rows]) => h('section', {}, h('h3', { class: 'ui-sub' }, title), keys(rows))));
