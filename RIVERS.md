# Rivers: the plan

Started 22DEC2026. This file is where any session picks the rivers up: what was decided, what is built, and what comes
next. Tick steps off here as they are done, and write down anything the next one needs to know.

**Status:** `[ ]` to do, `[~]` in progress, `[x]` done and in the game.

## What Ethan asked for

"Right now, rivers feel very one-dimensional. They're all quite narrow and shallow; they all feel more like streams.
Rivers should have great variety in their width, depth, and power, from great rapids to gentle currents. Whatever
changes we make, they should be realistic and mimic real rivers."

Decided on 22DEC2026:

- **Size:** one or two main rivers, about 30-45 m wide with pools 3-5 m deep, fed by mid-size rivers and many streams.
- **Land:** reshape it freely, even if the default island ends up noticeably different.
- **Current:** fast water pushes waders, knocks you off your feet where it is deep and strong, and carries you until
  calmer water. No injury and no death.
- **Boat:** the motorboat can go up and down the rivers, rapids included.

River fishing is step 4 of `FISHING.md`, not part of this. The sea and the surf aren't either.

## Steps

Each can be played and judged on its own. All five were built on 22-23DEC2026, and **none has been judged by Ethan
yet**. The quickest way to see them is the Viewpoints list: *Rapids*, *River* and *Waterfall*.

- [x] **1. Where the rivers run.** One or two rivers grow big by taking their neighbors' water. They wind through valleys
  of their own, with pools, riffles, rapids and gorges.
- [x] **2. How the water looks.** Glassy where it's slow, riffled where it's shallow and quick, white with standing
  waves in the rapids. Boulders in the rapids, gravel bars on the inside of bends.
- [x] **3. The current and you.** It pushes, knocks you down and carries you.
- [x] **4. The boat.** Up and down the rivers, off the rocks and through the waves.
- [x] **5. How it sounds.** A big slow river is nearly silent, and a rapid can be heard from far off. Not judged by ear.

## Before and after

The default island (seed 1701). "Usual" is the middle value; the range leaves out the odd extreme.

| | Length | Width | Depth, mid-stream | Current |
|---|---|---|---|---|
| **Before**, all of it | 25.6 km | usually 4 m, at most 14.5 | usually 0.6 m, at most 1.1 | at most 2.4 m/s |
| **Now:** streams | 10.4 km | 5-7 m | 0.3-1.1 m | 0.9-2.5 m/s |
| small rivers | 10.2 km | 7-16 m | 0.5-2.2 m | 1.4-3.6 m/s |
| rivers | 1.8 km | 19-29 m | 0.7-3.0 m | 1.0-3.8 m/s |
| the main river | 2.7 km | 32-44 m | 1.0-5.3 m | 0.7-3.9 m/s |

Waterfalls went from 32 to 116, because side streams now drop into valleys cut deeper than their own, as they do in
country shaped by glaciers. Lakes went from 79 to 65. There are about 1,240 boulders.

The game loads about a second slower (some 17 s against 16 on Ethan's machine, planning the water taking 1.9 s against
1.2). The frame rate is the same.

## How it works

- **The valleys** ([valleys.js](src/world/valleys.js)) come first. The biggest streams near each other are joined into one
  or two main rivers, each given a winding course to the sea, a valley cut to fit, and a slope that takes turns
  between calm stretches and rapids. Width, depth and speed come from how much land drains into it, by the same rules
  of thumb used for real rivers, so a river gets wider and slower where it is flat and quicker where it is steep.
- **The rest of the water** ([rivers.js](src/world/rivers.js)) is planned over that land: streams, lakes, falls. The plan
  uses only sums and square roots where it was newly written, so every player's browser gets the same one.
- **Boulders** (`layRocks` in [rapids.js](src/world/rapids.js)) lie where the water is quick, and leave a way through on big
  rivers. The water parts round each and is slack behind it: a rest for a swimmer, and later a lie for a fish.
- **Standing waves** (`rapidWave` in the same file) are written twice, in JavaScript and for the graphics card, and the two
  must match. The drawing, the boat and swimmers all use the same wave at the same time.
- **The current on people** ([swim.js](src/game/swim.js)) goes by depth times speed. It shoves from `SHOVES` (0.45) and takes
  you off your feet from `FELLS` (1.2): knee-deep is safe in nearly any water, waist-deep is not in a rapid. Once swept you
  can still swim for the side, and you find your feet where it eases.
- **What the water mirrors** (`treeline` in [tileWorker.js](src/world/tileWorker.js)): near woods, trees instead of sky. How high they
  stand is worked out on a grid fixed to the world. It used to stop at each tile's edge, which left dead straight lines
  across the rivers (fixed 24DEC2026). Anything the water is given must come out the same on both sides of a tile's edge.
- **Old saves** ([ashore.js](src/game/ashore.js)). The first time a save from before the rivers is loaded, anything of yours
  that would now be in the water or in a hillside is moved to the nearest good spot, a camp all together, and you are
  told. It happens once, and is marked by `land` in the save.
- **For the code that asks:** `island.sample(x, z).water` still gives `depth`, `fx`, `fz` and `lake` (NaN if it isn't one).
  New are `white` (0 to 1, how broken it is), `waves`, `swell` and `wavesPerM` (the standing waves), and `bar` (gravel).

## Checks

| | |
|---|---|
| `tools/checkPlan.mjs` | The kinds of river and their sizes, always downhill, inside its banks, the same every time, boulders and slack water |
| `tools/checkRivers.mjs` | Every river and lake reaches the sea |
| `tools/checkWater.mjs` | No water hangs in the air |
| `tools/checkRapids.mjs` | The boat down and up the biggest river: at speed, drifting, and badly steered |
| `tools/checkSwim.mjs` | Being shoved, felled and carried, and always getting out |
| `tools/checkSave.mjs` | An old camp in the way of a river is moved ashore, once |

## Choices Ethan has not reviewed yet

- The boat runs aground at the lip of a waterfall rather than going over. It can back off again.
- An empty boat stays where you left it, as if moored. It can't be put down in a current above 1.6 m/s.
- The current doesn't push the ATV.
- Being swept away can carry you over a waterfall. You drop into the pool, unhurt.
- The *Rapids* viewpoint.
- 116 waterfalls may be more than the island wants.

## Left for later

- River fishing: step 4 of `FISHING.md`.
- On other seeds a few spots still have a tall face of water where two streams meet at very different heights
  (`checkWater.mjs` counts them). The default island has one, half a meter tall.
