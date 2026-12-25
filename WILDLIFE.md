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
| [ ] | Bald eagle | Treetops along the shore, soaring, taking fish | Daily |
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

## Timid, but seen (proposed by Claude; the deer do all of it)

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
