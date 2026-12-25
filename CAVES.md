# Caves

Built 24DEC2026. This file is where any session picks the caves up: what was decided, what is built, how the seams are kept
tight, and what Ethan has not reviewed yet.

## What Ethan asked for

- Reuse the cave work of the RPG this game grew out of: it took much trial and error.
- Take great care with the seams. Seeing through the world was the big problem there.
- **Not** copies of the RPG's caves. The island is unspoiled wilderness: no ladders, water wheels or anything else man-made.
- Some caves hold water that players can fish in.
- Fires and dropped things work in caves. Tents, and anything in a cave's mouth, stay off limits.

## What there is

On the default island (seed 1701): 37 caves, from nooks a few steps deep to one of 37 rooms and passages. 13 of them hold
water, 29 pools and lakes in all, and every one can be swum and fished. They are bare rock: tunnels, bends, forks, slopes,
halls, pools and lakes. The Viewpoints list has *Cave mouth*, *Cave hall* and *Cave lake*.

- It is dark past the mouth. Eyes get used to it a little, but bring the flashlight (F). The first time it's pitch dark around you, a line says so.
- Rain, wind and the sea are left behind. Water drips, and everything echoes.
- **Cave char**, a pale fish found nowhere else, lives in the water, with now and then a Dolly Varden. It bites as well at any hour and in any weather.
  The hardest cast goes as far as the water does and no further, and a hooked fish keeps out from under low ledges.
- **Flashlights and headlights** shine in and out through the mouth, and never through the hill.
- **Campfires** burn inside, by the water too, and can be fed, relit and cooked at. The rock stands in the way of their light, smoke
  spreads under the roof, and no wind or rain reaches them. From outside at night the mouth glows. The hill above shows nothing.
- **Things put down** lie on the cave's floor, and are there for friends and after a reload.
- No tents (the pegs won't go into rock), and nothing at all in the mouths. Five caves are no more than a mouth, so there is no
  camping in those. The ATV is too big to go in.

What came from the RPG: the natural pieces of its kit, how caves are laid out on a grid, and how joints are closed. Left
behind: every ladder, the pits and shafts (they had no other way out) and the flooded passage (nobody dives here).

## How the world is kept from being seen through

1. **Every opening of every piece is the same ring of vertices**, so two pieces meet exactly. `blender/caves.py` prints
   `RINGS: 1 different ring(s)`; anything else is a fault.
2. **Behind each joint is a collar of rock** (`src/world/caveCollar.js`), so a hairline crack shows rock and not sky.
   At the mouth, `doorstep` in the same file does this for the edge of the turf. The sill's ramp is a few centimeters lower there, and
   where the ground outside is level a line of sky showed along the doorstep (island 777, 24DEC2026).
3. **The land is left open only where the mouth's rock covers the gap.** One rule, `cutAt` in `caves.js`, decides it for feet
   and eyes, and the land's shader does the same sum. Change both or neither.
4. **Until you're near, a dark sheet closes the back of the mouth**, so there is never nothing there.
5. **What is drawn is what is walked on.** Feet, walls and eyes use the drawn triangles themselves, so an eye can't get into rock.

One question, `caveSpot` in `src/game/caving.js`, tells where a thing can lie in a cave. A fire or thing that is in one is marked `cave`
and keeps its own height, or it would be put on the hill above.

6. **Nothing lies close under water.** A basin sinks about 3.6 m, and the rock of a piece two levels down rises to within 1.6 m of the floor
   above, so a piece only holds water with both levels under it empty (`wetten` in `caveSites.js`). Only the first was looked at until
   24DEC2026. One cave on island 777 had a lake cut through the passages below it.

7. **One mouth needs a gentle hill.** `mouth2` is set back, so the first 1.5 m of its floor has open sky over it. Where the hill climbs fast
   beside that, one saw up through the land. `mouthFor` in `caveSites.js` gives such a spot a roofed mouth instead. The default
   island has none.

Going by one shape everywhere is the lesson of the RPG: most of its holes came from two versions of the truth.

## Checks

Run these after any change to caves, land or water:

- `node tools/checkCaves.mjs` looks out from some 5,600 spots along 450,000 lines and walks and swims everywhere. It takes a
  couple of minutes in four parts (`--part 0/4` to `3/4`). Last run: 0 lines through the world, 0 pieces out of reach, 0 places to get stuck. Seven
  lines met rock from behind, which is drawn all the same.
  Give it a seed for another island (`node tools/checkCaves.mjs 777`): players can choose any, and the default one doesn't show every
  fault. `--mouths` tests only the mouths, which is quicker. On 24DEC2026, 33 islands
  were checked, and the faults on six of them (777, 2026, 4242, 13, 22, 27) were fixed. None of the default island's caves
  changed. Island 29 still fails: beside mouth -1,-2 the check puts one eye a centimeter inside a nearly sheer bank. It isn't a hole in the cave.
- `node tools/checkCaveFishing.mjs` fishes every pool and lake from its banks.
- `node tools/checkCaveCamps.mjs` tries a fire and a dropped thing all over every cave, with a friend, joining late and saving.
- In the game itself, on 24DEC2026, every cave was also drawn from 12 random places inside and 14 round its mouth, looking
  for pixels with nothing in them: none.

## Where it is

| File | What |
|---|---|
| `src/world/caveSites.js` | Where caves open and how each is laid out, from the seed only, so friends have the same |
| `src/world/caveKit.js`, `assets/models/caves.bin` | The pieces |
| `src/world/caves.js` | Floors, walls, water, what is solid, where the land is left out |
| `src/game/caving.js` | Being in one: which floor is yours, are you under the land, and where a thing can lie |
| `src/render/caveView.js` | The rock, the black water, what to draw and when |
| `src/render/caveDark.js` | How much daylight reaches a spot, for everything that is lit |
| `src/game/fish.js` (`STILL`, `char`) | The fish in the caves |
| `src/sound/soundscape.js`, `engine.js` | Drips and the echo |
| `blender/cave_kit.py`, `blender/caves.py`, `tools/packCaves.mjs` | How the pieces are made |

The game uses the RPG's own export of the pieces. Rebuilding them with `caves.py` gives the same shapes, openings and floors, but not
the same file to the byte (a few triangles differ), so run the checks if you ever swap it in.

The five big chambers (halls and lakes) were thinned hard in the RPG: over half of the largest ones' rock is triangles meters across. Light and
color that were stored at their corners drew spikes by firelight, so `caveView.js` (`facing`, `tint`) evens those out while the
island loads. Nothing moves. A few openings in them still have straight, angular edges.

Deep inside, the island isn't drawn at all (`shut` in `caveView.js`), which makes a cave as quick to draw as the forest. It
is only left out when there is rock between your eye and every part of the mouth.

## Choices Ethan has not reviewed yet

- How many caves there are, and that nearly a third are only nooks. No cave opens near the sea, a river or a lake.
- How dark it is, and the warm brown the rock takes in the Painted look by flashlight.
- Cave char: its look, that it lives only in caves, and that it bites day and night.
- The black, still water.
- How a fire looks inside: how far its light carries, and the smoke.
- A fire needs 2.3 m of air over it. Its stones may touch the wall or stand at the water's edge. Aimed at a wall or the water, it is set just beside them.
- The drips and the echo. Not judged by ear.
- Nothing marks caves on the map: they are for finding.
- Bigfoot takes no notice of anyone who is in a cave.
