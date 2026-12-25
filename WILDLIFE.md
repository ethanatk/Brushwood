# Wildlife

What lives on the island, and the order it's being built in. Begun 24DEC2026.

## The rules (Ethan)

- Every animal is passive: nothing ever hurts a player.
- They are timid, but not so timid that players never get to see them.
- They look and move realistically.
- Ethan approves an animal's design before it goes into the game. The deer come first.

## The place and the date

The model is Admiralty, Baranof and Chichagof, the outer islands of Southeast Alaska at our 57°N: deer and brown bears,
no wolves and no black bears. It is always March 28: herring are spawning, songbirds, grouse and owls are starting to
call, most bears are still in their dens, bucks have dropped their antlers or are about to, and there are no fawns, no
nesting puffins and no salmon runs.

## The cast (Ethan chose all of it, 24DEC2026)

| | Animal | Where and when | How often seen |
|---|---|---|---|
| | **On land** | | |
| [x] | Sitka black-tailed deer | Meadow edges, open woods and beaches, mostly dawn and dusk, in twos to fours | Most days |
| [ ] | Mountain goat | Ledges and summits, small bands | Most trips up high |
| [ ] | Brown bear | One early male, far off on a beach or open slope; leaves when he notices you | Rare |
| [ ] | River otter | Lake and river banks, sheltered shores | Some days |
| [ ] | Mink | Tide line and stream banks | Now and then |
| [ ] | Red squirrel | Conifer woods; scolds from a trunk | Often |
| | **In the sea** | | |
| [ ] | Harbor seal | Hauled out on rocks, or a head watching from the water | Most coast trips |
| [ ] | Sea otter | On its back in calm bays | Some boat trips |
| [ ] | Steller sea lion | Offshore rocks, in noisy groups | Some boat trips |
| [ ] | Humpback whale | Offshore: a spout, a back, a tail, very rarely a breach | Every few days |
| [ ] | Orca | Passing offshore, a few together | Rare |
| | **Large birds** | | |
| [x] | Bald eagle | Treetops along the shore, soaring, taking fish | Daily |
| [ ] | Raven | Everywhere; curious about camps | Daily |
| [ ] | Gulls | Beaches, sea stacks, behind the boat | Constant on the coast |
| [ ] | Great blue heron | Still water's edge | Some days |
| [ ] | Loons and sea ducks | Bays and lakes | Often |
| | **Woodland birds, heard more than seen** | | |
| [ ] | Songbirds: varied thrush, Pacific wren, chestnut-backed chickadee | Woods by day, most at dawn | Heard daily, small ones flitting |
| [ ] | Sooty grouse | Hooting from conifers on the slopes | Heard often, seen rarely |
| [ ] | Owl | Woods at night | Heard some nights, seen rarely |
| | **A showpiece** | | |
| [ ] | The herring spawn | One bay turned milky turquoise, with gulls, eagles, sea lions and whales gathered | One place, for a while |

Left out: wolves, black bears, moose, puffins, hummingbirds, crickets and buzzing insects (wrong island or wrong month).

## Timid, but seen (proposed by Claude; the deer do all of it, the eagles what suits them)

- **Places.** Each has its own ground (seal rocks, eagle perches, deer meadows), the same every time for a seed, so
  players can learn where to look.
- **Stages.** Looks up, watches, drifts off, then bolts; settles again later.
- **How you behave matters.** Running and engines alarm from far off; walking slowly or sitting still gets you close.
- **Nerve.** Ravens and seals are curious, eagles barely care, deer and bears are wary.
- Eyes shine back in a flashlight beam at night.
- They go quiet and shelter in heavy rain and storms. Their sounds come with them (SOUNDS.md).

## The deer (design approved by Ethan 25DEC2026, and in the game)

**The animal.** `blender/deer.py` and `blender/deer_moves.py` write `assets/models/deer.glb` and `deer.json`; `design/deer.html` shows
them on their own. Small and stocky, short face and ears, a flat brown tail going black, winter coat. Most bucks have dropped
their antlers by March 28; about one in six still has his. No fawns, only last year's young.

**Where they are** (`src/game/deer.js`). At most one band of one to four to each 440 m square, 99 on the default island. Each has a place in the
open where it feeds, about 5 to 9:30 and 16 to 21, and one at the edge of the trees where it lies up otherwise and in heavy rain. Both come from the
seed, so a band can be found again. Only bands within 270 m of a player exist; nothing about them is saved.

**What they make of you.** One number for the band, its worry: they look up and stare, stamp, move off a little, then bolt, blowing. From
`tools/checkDeer.mjs`, on open ground:

| How you come | They look up | They bolt |
|---|---|---|
| ATV or boat | 104 m | 78 m |
| Running (W) | 55 m | 35 m |
| Walking (Shift) | 30 m | 16 m |
| Walking only while their heads are down | 9 m | seldom; 6 to 8 m is possible |
| Sitting still | hardly | no |

Sitting quietly nearby wins some trust. Bigfoot frightens them, and so do axe blows and falling trees. They never flee past a person. After a flight they stop
about 125 m off, look back, and drift home some minutes later. At night a flashlight holds them staring, and their eyes shine (`src/render/eyeShine.js`).

**How they're drawn** (`src/render/deerView.js`). Gait picked from their speed; hair within 30 m, a light model beyond, nothing past 280 m. Four close by cost about 1 ms a frame.
Animals have browns of their own in the Painted look (`COAT_INKS` in `src/render/paint.js`), found by a mark in the motion image (`carried(..., { coat: true })` in `motion.js`):
the day's inks turned them salmon, moss green and navy. The other animals can share it.

**With friends.** The host moves them and tells the rest, only of those that moved, and of all once a second: about 0.2 KB/s for each deer.

**Sounds** (`src/sound/animals.js`). Hooves on whatever ground it is, the stamp, and the alarm snort. The snort is made in code, for want of a recording, and nobody has judged it by ear.

The testing panel (;) has a Deer folder: where the nearest are, and a button that takes you near them.

## The bald eagle (design approved by Ethan 25DEC2026; in the game the same day)

**The bird.** `blender/eagle.py` and `blender/eagle_moves.py` write `assets/models/eagle.glb` and `eagle.json`; `design/eagle.html` shows it.
0.86 m from bill to tail and 2.1 m across the wings, a big Alaskan bird's size. Two plumages on one skeleton: a grown bird, and one in its second year,
brown mottled with white, its bill still dark. Each has a version in few triangles (4,000, against 54,000) for afar.

**The wing really folds.** Every flight and tail feather is a bone, so nothing is swapped or hidden between spread and shut; the coverts ride on
the feathers they cover.

**Movements.** Perched, calling, preening, eating (added after the approval), walking, taking off, flapping (2.5 beats a second), soaring, taking a fish, landing. Takeoff, strike and landing move through
the world by themselves; the rest play in place.

**In the Painted style** (tried on the island from the console, day and dusk): body, claws and the young one's bill take the animals' inks, as the
deer do; the yellow bill and feet must not (`coat: false`), as those inks have no yellow and turn them tan.

**Where they live** (`src/game/eagles.js`; everything from here on is Claude's choice, not reviewed by Ethan yet). A pair to a stretch of shore or lakeside, and at nearly half of
them a second-year bird. On the default island that's 41 stretches and 97 eagles; from three quarters of the shore one is within 450 m. All of it comes from the seed:
up to 7 perches (tops of firs standing clear, and dead trees), up to 3 level places on the beach, and up to 14 spots to fish. A perch counts only if there's
an open line in and out through the real trees. Only stretches within 620 m of a player are awake.

**Their day.** About half of it they sit: looking about, preening, calling to their mate. Then another perch, or circling over the shore (centered nearer to
players, for choice, so they're seen), or fishing in the sea or a lake. About three strikes in five catch something, a 42 cm Dolly Varden, which goes to a perch and is eaten from the head down.
A bird eats about twice in ten minutes of play. They roost high in firs from 18:48 to 5:24, and sit out heavy rain, storms and thick fog.

**Flying.** Each flight is planned whole: two turns and a straight, a height that clears land and trees, and a speed, ending just as the landing or the strike begins.

**How near you can come.** Under a tall fir they stay, whatever you do, and look down at you. From a dead tree they go when a walker is about 9 m from it, a runner 18 m;
on the beach at about 18 m, or 11 m if you walk slowly. They go too when a tree falls within 55 m, or is chopped at within 12 m. They only ever move to another perch.

**How they're drawn** (`src/render/eagleView.js`). All feathers within 27 m, the light model out to 780 m. Six about cost about 1 ms a frame.

**With friends.** The host moves them; about 0.5 KB/s for each eagle.

**Sounds** (`src/sound/animals.js`). The thin chattering call (AMB-10, made in code, not judged by ear), wingbeats close by, and the splash of a strike.

The testing panel (;) has an Eagles folder: where the nearest is, and a button that takes you near one. `tools/checkEagles.mjs` checks how they live.

**Not built:** nests (they'd be on eggs or building at this date, but a nest needs a design first), and gathering at the herring spawn.
