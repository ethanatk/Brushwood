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
| [x] | Mountain goat | Ledges and summits, small bands | Most trips up high |
| [x] | Brown bear | One early male, far off on a beach or open slope; leaves when he notices you | Rare |
| [x] | River otter | Lake and river banks, sheltered shores | Some days |
| [x] | Mink | Tide line and stream banks | Now and then |
| [x] | Red squirrel | Conifer woods; scolds from a trunk | Often |
| | **In the sea** | | |
| [x] | Harbor seal | Hauled out on low beaches, or a head watching from the water | Most coast trips |
| [x] | Sea otter | On its back in calm bays | Some boat trips |
| [x] | Steller sea lion | Offshore rocks, in noisy groups | Some boat trips |
| [x] | Humpback whale | Offshore: a spout, a back, a tail, very rarely a breach | Every few days |
| [x] | Orca | Passing offshore, a few together | Rare |
| | **Large birds** | | |
| [x] | Bald eagle | Treetops along the shore, soaring, taking fish | Daily |
| [x] | Raven | Everywhere; curious about camps | Daily |
| [x] | Gulls | Beaches, the sea just off them, behind the boat | Constant on the coast |
| [x] | Great blue heron | Still water's edge | Some days |
| [x] | Loons and sea ducks: common loon, harlequin duck, Barrow's goldeneye | Bays and lakes | Often |
| | **Woodland birds, heard more than seen** | | |
| [x] | Songbirds: varied thrush, Pacific wren, chestnut-backed chickadee | Woods by day, most at dawn | Heard daily, small ones flitting |
| [x] | Sooty grouse | Hooting from conifers on the slopes | Heard often, seen rarely |
| [x] | Owl | Woods at night | Heard some nights, seen rarely |
| | **A showpiece** | | |
| [ ] | The herring spawn | One bay turned milky turquoise, with gulls, eagles, sea lions and whales gathered | One place, for a while |

Left out: wolves, black bears, moose, puffins, hummingbirds, crickets and buzzing insects (wrong island or wrong month).

## Timid, but seen (proposed by Claude; the deer do all of it, the eagles what suits them)

- **Places.** Each has its own ground (seal rocks, eagle perches, deer meadows), the same every time for a seed, so
  players can learn where to look.
- **Stages.** Looks up, watches, drifts off, then bolts; settles again later.
- **How you behave matters.** Running and engines alarm from far off; walking slowly or sitting still gets you close.
- **A canoe is the quiet way to come.** Animals take it for something going a quarter of its speed (`seems()` in `src/game/canoe.js`), so with easy strokes (**Shift**) it hardly bothers them.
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
| Canoe along the shore, easy strokes | 6 m | 2 m |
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

## The raven and the gulls (in the game 25DEC2026; Ethan waived the design approval for these two, so nothing here is reviewed by him yet)

**The birds.** `blender/raven.py` and `blender/gull.py` write `raven` and `gull` `.glb` and `.json` in `assets/models`; what they share is in `blender/birds.py` and
`blender/birds_moves.py`. `design/birds.html` shows them. The raven is 0.64 m from bill to tail and 1.25 m across the wings: deep bill, shaggy throat,
fingered wings, wedge of a tail. The gull is the glaucous-winged gull, 0.60 m and 1.35 m: gray to the very wingtips, pink legs, dark eye; about one in four is
a brown bird hatched last summer. The wings fold as the eagle's do.

**Movements.** Raven: standing, calling, knocking, preening, pecking, walking, hopping, taking off, flapping, soaring, rolling over in the air, landing. Gull: standing, calling out loud,
preening, pecking, asleep, walking, afloat, dipping for food, flapping, soaring, and taking off and landing both on land and on the water.

**Where they live.** All of it comes from the seed. Ravens (`src/game/ravens.js`): at most a pair to each 700 m square, 77 pairs on the default island, with one within 350 m
of 64% of the land. Gulls (`src/game/gulls.js`): a flock of 5 to 10 to a stretch of beach, 49 flocks and 373 birds, within 350 m of 76% of the shore. They keep to beaches and
the sea just off them; none are on the sea stacks.

**Ravens are curious.** Sit still a while, light a fire or pitch a tent, and in fair weather by day they come: first to a tree nearby, head on one side, then
often to the ground a few yards off, hopping about. They take nothing. When they've seen enough they go home, and come again some minutes later. In the check they came to
25 or 26 of 26 camps within 10 minutes, first after about 50 seconds, came down at 14 to 18 of them, and were about for 30% of the time.

**Gulls keep together.** They stand facing the wind, sleep, call, look for food, float and circle; every so often the flock shifts along the beach. When one goes up in fright, so do
those by it. Two to seven follow a boat under way, 7 to 16 m from it, no further than 430 m from home, and leave within a minute of its stopping. When someone lands a fish from the sea, some come to see.

**How near you can come**, on open ground (they edge away first, then fly, and come down again further on):

| How you come | Ravens edge off | Ravens fly | Gulls edge off | Gulls fly |
|---|---|---|---|---|
| ATV | 38 m | 17 m | 39 m | 16 m |
| Running (W) | 28 m | 14 m | 34 m | 16 m |
| Walking (Shift) | 14 m | 7 m | 19 m | 9 m |
| Creeping | 6 m | 4 m | 9 m | 5 m |

Axe blows and falling trees put them up too. By night the ravens roost in trees and the gulls stay down on the beach or the water.

**How they're drawn.** `src/render/birdView.js` does it for all three birds, the eagle included; `ravenView.js`, `gullView.js` and `eagleView.js` say what's different.
Every feather within about 20 m, a light model out to 620 m (raven) and 560 m (gull). Twenty gulls about cost about 1.4 ms a frame.
In the Painted look black, gray, white, yellow and pink have inks of their own (`PLUME_INKS` in `src/render/paint.js`, marked with `carried(..., { coat: 'plume' })`): the day's
inks turned the raven purplish brown and the gull's back sky blue. The young gull takes the animals' browns.

**Looking round at people.** The turn of the head is added on top of the movement the clip gives it, and three.js doesn't set a bone again while a clip holds it still. Until 26DEC2026 that turn
was therefore added anew at every frame, and heads spun like corkscrews for as long as an animal watched someone: all the birds, the squirrel, the seal and the deer. `src/render/bent.js` now puts the neck
back first; anything else that turns bones by hand should use it. Check: `node tools/checkHeads.mjs`, after any change to an animal's clips or to how it's drawn (its first run fetches three.js).

**Shared code for birds to come.** `src/game/flight.js` plans flights (the eagle uses it too), and `src/game/walkers.js` is for birds that also stand about on the ground or the water.

**With friends.** The host moves them; about 0.4 KB/s for each raven and 0.2 for each gull.

**Sounds** (`src/sound/animals.js`): the raven's croaks and its knocking (AMB-08), the gulls' long call, mewing and alarm (AMB-03), wings close by, and a splash as a gull settles on
the water. The voices are made in code, and nobody has judged them by ear.

The testing panel (;) has a Ravens and a Gulls folder like the eagles'. `tools/checkBirds.mjs` checks how both live.

**Not built:** gathering at the herring spawn, and gulls on the sea stacks.

## The songbirds (design approved by Ethan 25DEC2026; in the game the same day)

**The birds.** `blender/songbirds.py` writes `thrush`, `wren` and `chickadee` (`.glb` and `.json`) in `assets/models`; `design/songbirds.html` shows them. The varied thrush is
robin-sized, the male slate and orange with a black band, the female browner; the Pacific wren a brown thumb of a bird with its tail up; the chestnut-backed chickadee black-capped, with a rusty back.

**Where they live** (`src/game/songbirds.js`), all from the seed, and only in the woods. In the middle 9 km² of the default island: 71 pairs of thrushes, 128 wrens, 55 flocks of 4 to 7
chickadees. A thrush's home is within 150 m of 88% of the woods, a wren's of 96%, a chickadee flock's of 76%.

**On real limbs.** `tools/findLimbs.mjs` looks over the tree models and writes `src/world/limbs.js`: where a small bird can stand on each, and from which directions it would be seen there past
the tree's own leaves. Run it again if the trees, saplings, dead trees or boulders change. `src/game/woods.js` puts those places on the island's own trees. The birds fly round trunks, not
through them, and go up and down with the bough in the wind.

**What they do.** Thrushes toss leaves about on open forest floor; the male sings from high in a tree. Wrens creep about low, on saplings, dead wood and the ground. Chickadees go from tree
to tree together, hang upside down, hammer at seeds and talk all the time. At night all roost, in bad weather they sit low.

**Song.** First light is the time for it, then toward dusk. A thrush's home gives 5 to 6 songs a minute at first light, fewer than 2 late in the morning; a wren's about 3, and under 1.

**Seen, not just heard.** Sit still for ten seconds or so and those who live nearby come to look, mostly within half a minute: thrushes to about 4 m, wrens and chickadees 2.5 to 4 m. They
choose places in your sight: about two thirds of the time. If you sit in a clearing the chickadees look at you from the trees round it.

| How you come | Thrushes fly at | Wrens | Chickadees |
|---|---|---|---|
| ATV | 16 m | 9 m | 7 m |
| Running (W) | 10 m | 5 m | 4 m |
| Walking (Shift) | 6 m | 2.3 m | 1.6 m |
| Creeping | 3 m | 1.5 m | 1.1 m |

**Voices**, all made in code: the thrush's one long buzzing note, on another pitch each time, and a low chuck when put up; the wren's six seconds of tumbling notes, and a dry double note at whoever comes
too near; the chickadees' name, and thin high notes between them; a small flutter of wings close by.

**Checks:** `node tools/checkSongbirds.mjs`. **To find them:** the testing tools (;) have a folder for each. **Not reviewed by Ethan yet:** everything here but the design.

## The harbor seal (design approved by Ethan 25DEC2026; in the game the same day)

**The animal.** `blender/seal.py` and `seal_moves.py` write `assets/models/seal.glb`, `seal.json` and a picture for each coat: silver, dark and tawny. Cows, bulls a little larger, and
last year's young. Three movements were added after the approval: the slide into the water, the dive, and the back rolling over as it goes.

**Where they live** (`src/game/seals.js`), from the seed: companies of 2 to 8 on low beaches with deep water close by, lying a few steps above the surf and a little apart. The default
island has 45 companies, 207 seals; from 94% of the low shore one is within 400 m.

**Their day.** About three quarters are ashore around midday, a quarter at night, none in a storm, and one of each company is always out swimming. Ashore they sleep, curl up like bananas,
loll on their sides and look about. They don't lie down within about 10 m of a fire, a tent or a parked vehicle.

**How near you can come** while they're ashore. Heads come up first, then the uneasiest slip away, then all of them hump down the beach and slide in:

| How you come | Heads come up at | All gone by |
|---|---|---|
| Boat, motor on | 75 m | 53 m |
| Canoe, paddling hard | 32 m | 19 m |
| Canoe, easy strokes | 5 m | 3 m |
| Running (W) | 51 m | 34 m |
| Walking (Shift) | 29 m | 13 m |
| Creeping, and stopping whenever they get uneasy | 10 m | they stay, down to 9 m |
| Sitting still 20 m off | they don't | they stay |

**In the water they're curious.** Heads come up to look at whoever is on the shore or in a boat, and behind a boat under way. For somebody who sits still by the water they come nearer over a few
minutes, typically to about 15 m, now and then under 10. They dive from anyone much too near. After a fright the first comes ashore again about three and a half minutes later, once you've backed off.

**How they're drawn.** `src/render/sealView.js`: every triangle within 24 m, a light model out to 320 m, both by how near they look through binoculars. Fifteen cost about 1 ms a frame. Coats are dark
and sleek when wet, and dry over some minutes ashore. `carried(..., { coat: 'seal', sea })` in `motion.js` gives them inks of their own (`SEAL_INKS`), which stop at the waterline, and thins out what's
under water the deeper it is and the flatter one looks in. Eyes shine in a flashlight, as the deer's do; that code is now shared, in `eyeShine.js`.

**With friends.** The host moves them; about 0.4 KB/s for each seal.

**Sounds** (AMB-17): a blown breath as one comes up, grunts on the beach, the slap of a body on sand or stones, and splashes (the recordings). Breath and grunt are made in code, not judged by ear.

**On rocks too (28DEC2026; asked for by Ethan on 25DEC2026; not reviewed by him yet).** Besides the beaches, which are as they were, harbor seals live on the skerries (below, under the
Steller sea lion) that the sea lions don't use; the two never share a rock. `src/game/skerryHomes.js` decides who lives on each, from the seed.

- **Where:** all 3 free skerries of the default island suit them, with 7, 5 and 7 seals: around (1003,3121), (842,-3950) and (-2389,-2959). So do all 8 on seed 7 and all 7 on seed 42. A rock without a gentle enough landing would stay empty.
- **How they lie:** 0.5 to 1.7 m up, close to the water, on slopes under about 17° along the body, a little apart. The sea doesn't wash over them, even in the swell just short of a storm; in a storm they're all at sea.
- **Coming and going:** the approved model, coats and movements, nothing new. They hump and slide by ways that keep clear of the clefts, to landings with no shoal outside, and never leap off an edge as sea lions do.
- **How near you can come:** as on the beach. Motorboat: heads up at 75 m, all gone by 54 m. Canoe, paddling hard: 32 and 17 m; easy strokes: 5 m, and they stay. Swimming: 26 and 18 m. All are in the sea within 13 s, and the first is back up after about 4 minutes.
- **The sheer sea stacks stay empty:** their tops are 14 to 52 m up.
- **To find them:** in the Seals folder of the testing tools, "Where are the nearest on a rock?" and "Take me in sight of those".
- **Seen in the game** on seed 1701, Painted: on all three rocks, near, from the shore through binoculars, and from a real motorboat. Not looked at: night, fog, two real players.

**Checks:** `node tools/checkSeals.mjs` (`rocks`: those on the skerries). **To find them:** the Seals folder in the testing tools (;). **Not reviewed by Ethan yet:** everything here but the design.

## Binoculars (in the game 25DEC2026; asked for by Ethan, details not reviewed by him yet)

Songbirds are true to size, so beyond a few meters they are specks. Z lifts a pair of binoculars and puts them down; everyone has one, and it takes no room in the pack.

- **Magnification is real:** 10 times to begin with, 4 to 16 with the wheel. A thrush 30 m off, about three pixels to the bare eye, shows its orange breast and what it's doing.
- **What they magnify is drawn finer** (src/render/lens.js), and only that: birds, deer, trees and ground go by how near they *look*. The rest of the island stays as it was, and only the square round the field is drawn, so that they mostly cost less than the bare view. Staring close into leaves is the dear case.
- **On foot you can only creep** (1.4 m/s), your hands shake a little (not if the system asks for less motion), and jumping, swimming, climbing, driving off or using your hands puts them down. They work from a parked ATV and a drifting boat.
- **Birds show themselves:** songbirds choose perches in plain view of someone within 40 m, and within 90 m of someone looking through binoculars. Even so leaves hide most of them most of the time, so it pays to stand still at the edge of a clearing.
- **Friends** see you hold them up, and which way you look. A friend looking through theirs is told of small birds from twice as far.
- blender/binoculars.py makes the model; tools/checkBinoculars.mjs checks the sums, the lens and what goes over the network.

## The red squirrel (design approved by Ethan 25DEC2026; in the game the same day)

**The animal.** `blender/squirrel.py` and `blender/squirrel_moves.py` write `assets/models/squirrel.glb` and `squirrel.json`; `design/squirrel.html` shows it on its own.
About 19 cm and a tail nearly as long, sculpted five times that size and shrunk. Its late-March coat: a rusty band from crown to tail, olive-brown flanks, a pale belly,
a pale ring round the eye, and the ear tufts it sheds by summer. The tail is flat: rust, then black, then a pale edge. `cone` is the spruce cone it eats: show it only in `eat`.

**Its clips.** On the ground or a limb: `stand`, `sit`, `eat`, `groom`, `forage`, `scold`, `hop` (0.8 m/s), `bound` (2.6 m/s), `leap` (played once). On a trunk, where the model's
up is out of the bark: `cling`, `climb` (1 m/s, head up), `scoldDown` (head down, hind feet turned right round to hang on, as they really can).

**Its inks.** The songbirds' turned it gray in the shade, so it has 14 of its own (`SQUIRREL_INKS` in `paint.js`, `carried(..., { coat: 'squirrel' })`). In deep shade the rust and the olive are kept
apart (Ethan asked for that), and the black in its tail is left alone. Pixels at an animal's edge now take the inks of the animal beside them: they used to be taken for a black bird's, and showed as specks.

**Where they live.** One to a piece of conifer woods about 95 m across; one lives within 80 m of 87% of the woods. Its nest is up the best fir there. By night and in heavy rain or a storm it's in it.

**Its day.** With someone sitting by: about 70% on the ground, 15% on boughs, 15% on trunks. It digs in the moss, strips cones, washes, goes in starts and stops, and leaps from tree to tree every 8 minutes or so.
Now and then it rattles, to tell the others whose woods these are. It picks open ground where someone near can see it, and comes to feed closer to whoever keeps still.

**What it makes of you.**

| How you come | It bolts at (half of them) |
|---|---|
| Creeping (0.9 m/s) | 2.5 m |
| Walking (2.4 m/s) | 4.3 m |
| Running (5 m/s) | 8.7 m |

First it stands and looks. Then it runs to a tree, up it, and round to the far side. Some 9 seconds later it comes round, mostly over your head, and scolds for about half a minute, head down on the trunk or out on
a bough. If its tree hides it from you, it crosses to one where you can see it; it's in plain sight for some 60 to 75% of its scolding (firs are thick). Go right up to the tree and it slips round the trunk; go round, and so does
it. When it has said enough it leaves you alone for a minute or two.

**How it gets about.** `tools/findTrunks.mjs` measures the bark of all six tree models into `src/world/trunks.js`: run it again if a tree is made anew, after `findLimbs.mjs`. `src/game/bark.js` finds ways over the bark round the
boughs. `src/game/squirrels.js` is its life; `src/render/squirrelView.js` draws it, with every triangle within 7 m and out to 110 m by how near it looks through binoculars.

**With friends.** The host moves them; about 0.3 KB/s for each, told only to friends within 115 m.

**Sounds** (AMB-18): a bark to each jerk of its body, the rattle, a squeak as it bolts, claws on bark. All made in code, not judged by ear.

**Checks:** `node tools/checkSquirrels.mjs`. **To find one:** the Squirrels folder in the testing tools (;). **Not reviewed by Ethan yet:** everything here but the design.

## The great horned owl (design approved by Ethan 25DEC2026; put in the game after that)

**The bird.** `blender/owl.py` writes `assets/models/owl.glb` and `owl.json`, on the shared bird code (`birds.py`, `birds_moves.py`); `design/owl.html` shows it.
0.56 m from bill to tail and 1.30 m across the wings: the dark race of this coast (*saturatus*), dark grayish brown, heavily barred, tinged tawny, feathered to the claws. Male and female look alike, so there's one coat.
45,600 triangles near, 3,200 afar.

**What only it has.** Its head is a ball on its shoulders and turns by itself, as far as 150° in its movements, so it can look straight behind it. Its eyes look ahead. Bones of its own move the ear tufts
(up when alert, flat in flight), the eyelids (it blinks, and dozes with them all but shut) and the white throat, which swells as it hoots.

**Movements.** Looking about, hooting (five hoots, leaning out with its tail cocked), staring (body still, head slid from side to side, bobbed and tipped), dozing by day, preening, taking off, flapping (three slow
beats a second), gliding, landing. It has none for the ground: standing, its tail hangs below its feet, so it needs a branch or a stump.

**In the Painted style** (tried on the island from the console, in sun, shade, dusk and night, and by flashlight): the deer's inks turn its throat lavender in the shade, the birds' turn it gray, the squirrel's orange. It needs 14 of its own,
which were tried in place of the seal's and aren't in `paint.js` yet:
`#15120f #2b221b #41342a #594838 #735e49 #8f7a62 #a89a85 #c8beab #e2dbcc #f5f1e6 #6e4a30 #93683f #b98a58 #6b645a`. Eyes and claws take the birds' (`plume`), which have the yellow.
At night the white throat is what's seen first. A flashlight from under 3 m washes it nearly white.

**For when it goes in:** its eyes should shine in a flashlight (`eyeShine.js`); its wings make next to no sound; the hoot needs making (AMB-05 in `SOUNDS.md`).

### How it lives (src/game/owls.js; not reviewed by Ethan yet)

- 29 pairs on seed 1701, at most one to a 900 m square. Awake from about 6:25 PM to 5:40 AM, and never in storms.
- By day each dozes on one of two boughs close to the trunk of a tall fir (`tools/findRoosts.mjs`), hidden from below. With no direct way home, it circles once and comes down.
- By night they hoot in bouts, he deep and she higher in answer, about 20 hoots a night from a pair, fewer on quiet nights; between bouts they go from perch to perch.
- On about half of nights, one comes to a tree near whoever stays in one place, looks, hoots and leaves.
- People: it stares; walk up to a low one and it goes, creep and it often stays; a flashlight held on it for 14 s sends it off. Eyes shine orange in a beam.
- It has no strike and no ground pose, so it never catches anything.
- The hoots (AMB-05) are made in code, timed to the clip; the wings are silent on purpose.
- In a flashlight it keeps inks of its own, with the glare held back (paint.js): its browns and bars were bleached away within 6 m.
- Check: `node tools/checkOwls.mjs`. Looked over in the game 26DEC2026: perched, hooting, roosting, gliding, landing, flashlight, eye shine. The voice hasn't been judged by ear.

## The loon and the sea ducks (designs approved by Ethan 26DEC2026; in the game the same day)

**The birds.** `blender/waterbirds.py` writes `loon`, `harlequin` and `goldeneye` (`.glb` and `.json` in `assets/models`), on the shared bird code; `design/waterbirds.html` shows them, with clear water so their feet can be seen.
Each comes in two coats, about 27,000 triangles near and 4,000 afar.

- **Common loon**, 0.8 m: *summer*, black and white, checkered back, white necklace, red eye; and *winter*, gray above and white below with a pale bill. At the end of March both are about, so both were made.
- **Harlequin duck**, 0.42 m: the drake slate blue with chestnut sides and white bands edged in black; the hen dusky brown with white spots on her face.
- **Barrow's goldeneye**, 0.47 m: the drake black and white, his head black with a purple sheen, a white crescent before a yellow eye and a row of white spots along the shoulder; the hen gray with a brown head and a yellow bill.

**Movements.** All three float, swim, look for fish with the face under, dive, swim under water, come up, preen (rolled on one side), sleep with the head on the back, rear up and flap, take off, fly, glide and land on the water.
The loon also wails, laughs and runs along the water to get into the air; its legs are set so far back that it has no standing pose, and it should never be put ashore.
The harlequin also stands on rocks, nods to his hen, and flies on and off a rock; it opens its wings a little under water. The goldeneye drake throws his head back onto his rump and kicks up water, his spring show.
Clips are in place: a dive goes down 0.45 m and `under` carries on from there.

**In the Painted style:** the loon takes the gulls' inks (`plume`); the ducks have 14 of their own (`duck`, `DUCK_INKS` in `paint.js`), as the songbirds' made the harlequin plain gray and his hen orange.
Afloat, `murk` in `motion.js` hides what is under water sooner, or a pale band showed at the waterline. The loon's checkers run together into gray a few meters off, and are clear through binoculars.

### How they live (src/game/waterbirds.js, drawn by src/render/waterbirdView.js; not reviewed by Ethan yet)

- On seed 1701: 49 parties of loons (one or two, sometimes three; 17 on lakes), 38 of harlequins (about six, only on the sea) and 59 of goldeneyes (about seven; 26 on lakes).
- Their day: swimming, looking under, diving to feed (a loon for some 24 s and as deep as 9 m), preening, sleeping afloat, flying low to another part of their water. A loon has to run along the water first.
- Harlequins rest between meals on the tops of boulders at the sea's edge, the same ones that are drawn there (`rockAt`, `BOULDER` in `limbs.js`; run `tools/findLimbs.mjs` if the boulders change). 20 of the 38 parties have one near enough.
- By night the ducks sleep afloat. The loons wail: most at dusk, some all night, seldom by day, never in storms, and one often answers another.
- People: they mostly dive and come up farther off, or else fly. A loon goes at about 11 m from someone walking, 7 m from a canoe, 34 m from the motorboat; a harlequin at 9, 6 and 25; a goldeneye at 15, 9 and 32. A worried loon laughs first.
- Sit still by the water and they come nearer: to about 10 m in ten minutes.
- Voices (AMB-07, AMB-19) are made in code and timed to the bill: wail, laugh and a soft hoot; harlequins squeak; the goldeneye drake buzzes as he throws his head back, and their wings whistle. None has been judged by ear.
- Testing tools (`;`): find each kind, and have the nearest one call.
- Check: `node tools/checkWaterbirds.mjs`, and `node tools/checkHeads.mjs` for how their heads turn. Looked over in the game 26DEC2026: afloat, wailing at dusk, the takeoff run, flying, on a boulder. Not yet tried with a second player really joined.

**Not built:** loons nesting or with chicks (it's March); harlequins on rapids, where they go to breed later in spring; ducks on sea stacks.

## The great blue heron (design approved by Ethan 26DEC2026; in the game the same day)

**The bird.** `blender/heron.py` writes `heron.glb` and `heron.json`, on the shared bird code; `design/heron.html` shows it standing in clear shallows. About 1 m tall and 1.85 m across the wings, the dark race of this coast.
Two kinds, about 34,000 triangles near and 5,000 afar:

- *adult*, as in March: slate blue, a brown-gray neck with a streaked white front, a white face with a black stripe over the eye, rusty thighs, an orange-yellow bill, and its long plumes on nape, breast and back.
- *young*, a bird of its first winter: grayer and browner, a dark cap, a dark upper bill, no plumes.

**Movements.** Standing, alert with the neck straight up, resting on one leg, wading (slow, toes closing as each foot lifts), walking, taking aim, striking, swallowing with the bill up, preening, croaking, taking off (it croaks), flying, gliding, landing.
Its neck has eight bones, posed as one slope each (`SHAPES`), so it can stand in an S, fold up in flight and be thrown out straight.

**In the Painted style:** none of its own inks are needed. The adult takes the ducks' (`duck`), which keep it blue with rusty thighs; the young takes the songbirds' (`song`), as the ducks' turned it purple in the shade. Tried on seed 1701 in sun, shade, dusk and flight.

### How it lives (src/game/herons.js, drawn by src/render/heronView.js; not reviewed by Ethan yet)

- On seed 1701: 31 stretches of shore (18 on lakes and rivers), 41 herons, one or two to a stretch and at least 20 m apart. "Some days": each stretch has its herons on about 60% of days (a hash of the place and the island's day), so 12 to 25 of the 31 on any one.
- Its places are where the water is about 14 cm deep, still or slow, with a strip to wade along; the island's shores are steep, so the strip is often only 2 to 3 m wide.
- By day: stands, wades a few slow steps (never deeper than 27 cm), leans out for 4 to 12 s, strikes; about every other strike has a fish, held across the bill, turned head first and swallowed. Between meals it preens, rests on one leg, or croaks; after some minutes it flies to another spot, or up a tree.
- By night and in storms it rests on a treetop.
- People: its neck goes up at about 34 m from someone walking and it flies at 18; creeping, 20 and 11; running, 60 and 30; from an easy canoe, 16 and 8; from the motorboat, 60 and 39. If you stop in between, it stalks away.
- Keep still by the water and one may come down to fish near you: about 15 m off within a quarter of an hour, never nearer than some 13.
- Its croak (AMB-20) is made in code, timed to the bill: two standing, one as it leaves. Not judged by ear.
- Testing tools (`;`): find the herons, and have the nearest one croak.
- Check: `node tools/checkHerons.mjs`. Looked over in the game 26DEC2026: wading, aiming, striking, a fish held and turned, preening, resting, put up, flying, on a treetop. Not yet tried with a second player really joined.

**Not built:** colonies and nests; its prey (the fish appears in its bill).

**A fault found with it, in other birds too:** clips that hold the trunk equally high share one list of numbers in the `.glb`, and `birdView.js` took the standing height off that list once for each. The heron sank into the ground as it swallowed; the owl roosted and preened 18 cm too low, and the loon wailed 6 cm too low. Fixed for all, and `tools/checkHeads.mjs` checks it (`low`).

## The sooty grouse (design approved by Ethan 26DEC2026; in the game the same day)

**The bird.** `blender/grouse.py` writes `grouse.glb` and `grouse.json`, on the shared bird code; `design/grouse.html` shows it. The male is 0.50 m long and 0.70 m across the wings; the hen is drawn at 0.87 of his size (the file has both equally large).

- Male: slate gray, brownish wings, white flecks on chin and flanks, a blackish tail with a broad pale band, a yellow comb over the eye.
- His neck sacs: warty yellow skin in a ring of white feathers, on bones of their own (`sacR`, `sacL`). They lie inside the neck and swing out through it only for `hoot` and `strut`; `bib` swells the front of the neck.
- Hen: barred and mottled brown, buff and dark, for sitting unseen on the forest floor. No comb, no sacs; `hoot` and `strut` are his alone.

**Movements:** perch, watch (neck up, frozen), rest, hoot (5 s, six hoots, at 0.14 + 0.112 i of the clip), strut (tail fanned upright, wings let down, a bow with one hoot), browse (conifer needles), peck, preen, walk, takeoff (a steep burst, 1 s), flap (nine beats a second), soar (on set, bowed wings), land (from a little above, on ground or bough).

**Painted style.** Tried on seed 1701 in sun, forest shade and dusk, and on a bough. No new inks: the male takes the raven's and gulls' (`plume`), the hen the owl's (`owl`). The ducks' turned him purple, the squirrel's turned her orange.

### How it lives (src/game/grouse.js, drawn by src/render/grouseView.js; not reviewed by Ethan yet)

- On seed 1701: 49 homes with 99 grouse, a male and up to two hens in each; a male lives within 450 m of 55% of the woods.
- By day about half their time is on open ground at the wood's edge (pecking, walking a little, sitting tight), the rest in firs and on dead treetops, where he also eats needles.
- He hoots about once a minute, only from a tree: six low notes (AMB-21), heard some 500 m off. On the ground he struts, tail fanned and yellow neck sacs out, about 3 m from a hen: some 17 times an hour.
- By night and in storms they sit in firs, silent.
- People: they trust to their colors. The neck goes up at about 12 m from someone walking, and they burst up at 3; creeping, 7 and 2; running, 30 and 8; from an ATV, 52 and 15. Some walk off first. One sitting tight doesn't raise its neck at all. They come down some 90 m off.
- Sit still in one of their clearings, and one is likely to come within about 11 m in a quarter of an hour.
- A tree felled within 45 m, or chopping within 12 m, puts them up.
- The sounds are made in code, timed to the movements: the hoots, one soft hoot in the strut, the roar of wings. The pitch (112 to 126 Hz) is from memory, not looked up. Not judged by ear.
- Testing tools (`;`): find the grouse, and have the nearest one hoot (or strut, if he's on the ground).
- Check: `node tools/checkGrouse.mjs`. Looked over in the game 26DEC2026: standing, strutting, hooting on a bough, a hen freezing, walking off and bursting up. Not yet tried with a second player really joined.

**Not built:** nests and chicks.

**Shared code touched:** `birds.py` has an option, `ONE_NECK`, that hangs the feathers at the back of the head on the same bones as the neck under them. Only the grouse uses it; no other bird was rebuilt.

## The river otter (design approved by Ethan 27DEC2026; in the game the same day)

**The animal.** `blender/otter.py` (shape and coats) and `blender/otter_moves.py` (skeleton and movements) write `otter.glb` and `otter.json`; `design/otter.html` shows it. Life-size: 1.15 m long with the tail, 0.23 m at the shoulder.

- A long tube of a body, broadest at the hips; a neck as thick as the head; a flat head with small ears and eyes set high; a thick tail tapering from the hips, a little over a third of head and body; webbed feet; stout whiskers.
- Chocolate brown, darker on the legs and tail, with grayish buff on cheeks, chin and throat.
- Two coats on one skeleton: `otterCoat` (dry, soft) and `otterWet` (dark, in shining spikes). When wet, the skin's color (`hide`, and the far version) is multiplied by `wet` from `otter.json`, and its roughness goes from 0.85 to 0.5.
- `otterFar`: 2,306 triangles, both coats; near, about 42,500 dry and 36,000 wet. `fish` is a small Dolly Varden, to be shown only in `eat`.

**Movements.** On land: stand (nosing about), alert, sit (upright on its haunches), rest (curled asleep, opening an eye), groom, roll (on its back), eat (a fish between the forepaws), shake (wet to dry), walk (0.55 m/s), lope (1.9, the humped bound), run (4.2), slide (on its belly). In water: enter, paddle (0.8 m/s, head, back and tail at the surface), float (rises to look about), dive (back and tail rolling under), swim (1.4 m/s, under water), out.

- `paddle`, `float` and `dive` have the water's surface at height 0; `swim` has its own middle there.
- `enter`, `dive` and `out` end somewhere else than they begin: `ends` in `otter.json` says how far on and up to move the figure, and how far its nose is tipped down, when `swim` or `stand` takes over. `out` climbs a bank 0.10 m above the water (`bank`). "The whole trip" on the design page plays them all joined.
- Checked by measuring: loops close exactly, joins are within 0.2 mm, feet slip under 0.1 m/s while down (one running forefoot reads 0.5 in the single frame it lands), and nothing goes more than 1.5 cm into the ground.

**Painted style.** Tried on seed 1701 on a lakeshore: sun, forest shade, dusk, and in the water. No new inks: the deer's (`coat: true`) suit it, dry and wet. The owl's come close, a little darker; the seal's turned it nearly black, the squirrel's rust. In the lake, `sea` at the water's height hides what's under, as for the loons.

**For the mink and the sea otter:** `otter_moves.py` keeps the cross-sections (`SECT`), joints (`J`) and gaits (`GAITS`) in tables at the top, apart from the posing; the path-following that bends a long body through a dive (`Line`, `thread`) and the wet coat carry over.

**Facts used:** size, colors, groups usually under ten, swimming about 6 mph, small catches eaten in the water and larger ones ashore (Alaska Department of Fish and Game; Animal Diversity Web); paddling at the surface and undulating under water (Fish 1994, Journal of Mammalogy).

### How it lives (src/game/otters.js, drawn by src/render/otterView.js; not reviewed by Ethan yet)

- On seed 1701: 50 families of one to four, 118 otters in all, 23 of the families on fresh water, the rest on sheltered sea shores. Each has two to five landing places. On any day about 60% are home, so from 44% of the shores there's a family within 300 m.
- A family does things together: fishing (paddling, diving, coming up), ashore (shaking dry, grooming, rolling, chasing about), asleep, and moving on along the shore. They're ashore about 40% of the time, and sleep more at midday, at night and in storms.
- Most shores are gentle, and there they wade or slide in and out. The plunge and the climb out are for steep banks (23 of 196 landing places).
- They don't land by fires, tents or vehicles, and keep clear of logs and driftwood when they settle.

| How you come, while they're ashore | Heads come up at | All gone by |
|---|---|---|
| Boat, motor on | 50 m | 35 m |
| Running | 41 m | 27 m |
| Walking | 24 m | 13 m |
| Canoe, easy strokes | 3 m | 3 m |
| Creeping, and stopping whenever they look | 4 m | most stay, down to about 5 m |
| Sitting still 15 m off | they don't | they stay |

- Frightened, all are in the water in about 2.5 s. About 27 s later one is up to look at you, huffing; they come ashore again after about two and a half minutes, if you back off. In the water they come nearer to somebody who keeps still.
- A tree felled within 55 m sends them into the water; within 110 m it makes them look up.
- The host moves them; about 0.4 KB/s for each otter. The behavior takes about 0.04 ms a step, and drawing a family about 0.3 ms.
- The sounds (AMB-22) are made in code, not judged by ear: a huff, a chirp and a chuckle. Splashes, feet and chewing are the recordings.
- Testing tools (`;`): the Otters folder finds them.
- Check: `node tools/checkOtters.mjs`; `checkHeads.mjs` covers them too. Looked over in the game 27DEC2026, on a lake and a beach. Not yet tried with a second player really joined, nor watched on a river.

**Not built:** pups, slides worn into banks, tracks and leavings.

## The sea otter (design approved by Ethan 27DEC2026; in the game the same day)

**The animal.** `blender/sea_otter.py` (shape, coats, pup, food) and `blender/sea_otter_moves.py` (skeleton and movements) write `seaotter.glb` and `seaotter.json`; `design/seaotter.html` shows it. The northern sea otter, life-size: a male is 1.36 m long with the tail. It borrows the river otter's scripts and changes nothing in them.

- What tells it from the river otter: a big, blunt, pale head with a broad nose pad and drooping whiskers; a deep barrel of a body; small mitten-like forepaws; hind feet like flippers, longest at the outer toe; a short, flat tail that doesn't taper. And it lives on its back.
- Dark brown with silvery guard hairs. Heads go from brown to nearly white with age: every head-colored mesh has a second set of colors, `_HOARY`, to be mixed into `COLOR_0` from 0 (young) to 1 (old).
- Two coats on one skeleton, as the river otter: `seaotterCoat` (dry) and `seaotterWet` (in spikes); when wet the skin's color is multiplied by `wet`.
- One body in two sizes (`sizes`): female 0.9. The sources give a difference in size but describe none in build.
- `seaotterFar`: 2,298 triangles, both coats; near, about 40,200 dry and 38,000 wet. `pup` (5,081), `urchin`, `clam` and `stone` hang on their own bones, and are to be shown only in the clips whose `shows` names them.
- A pup, because a mother with one on her chest is the best-known sight of them. It's an extra, not a must: births come at any time of year but peak in May and June, so in late March it should be uncommon.

**Movements.** On its back: drift (awake, looking about; most others begin and end near here), rest (asleep), doze (asleep, paws over its eyes), groom (its face), scrub (its belly), roll (once round), eat (an urchin), crack (a clam on a stone on its chest: seven blows, their times in `blows`), backstroke (0.5 m/s). With a pup: cradle, fuss (licking it), ferry (0.35 m/s). Going about: over (onto its front), cruise (0.7 m/s), dive, under (1.2 m/s), up (with food, onto its back), rear (upright in the water to look at you), settle (onto its back again).

- None on land. They hardly ever come ashore in Alaska, and are clumsy there; hauled-out otters would need a body, clips and shores of their own.
- Checked by measuring: loops close within 0.002 mm and joins within 0.05 mm. On its back about 70% of the trunk is under water.
- Seen only as still poses and evenly timed strips: the browser pane was hidden and drew 2.5 pictures a second. Nobody has reported on how it moves at full speed yet.

**What the movements ask for** (all in `seaotter.json`):

- `water`: the surface is at height 0 in every clip but `under`, which has its own middle there.
- `waves`: lift it by the mean of the water's height `long` meters ahead and behind, and tilt it by the difference; the same across (`wide`), but only by `roll` of the slope. `deep`: how fast that dies away with depth.
- Turning over, diving and coming up only ever follow one another in one order (over, cruise, dive, under, up; or cruise, settle). `checkHeads.mjs` therefore watches the sea otters living, not each movement by itself.
- `ends.dive` and `starts.up`: how far on and up, and how steeply tipped, the figure is where `under` takes over and lets go. `up` turns half over, so its heading stays the same. "The whole trip" on the design page plays them all joined.
- `raft`: how far apart they lie, middle to middle (1.6 to 3.5 m), and how far each may drift. These are guesses; no source gave a figure. Each should be out of step with the rest, as in "A resting group" on the design page.
- `murk` (5): for `carried()`, so that what's just under doesn't show as a pale rim. The tail is posed to lie along the surface for the same reason.
- Resting groups are of one sex, or of females with their pups. Off Alaska's harbors they're often three to five; elsewhere ten to a hundred.

**Painted style.** Tried on seed 1701 in a calm bay, and in a cliff's shade on the north shore: sun, shade, overcast and dusk; from 3 m, from 11 m, and from 30 m by eye and through the binoculars. No new inks: the deer's (`coat: true`) suit it. At 11 m the pale head at one end and flippers at the other tell it from a log; at 30 m by eye it's a few small dark curls, and the binoculars show it plainly. A thin teal rim remains at the waterline in full sun. Not tried: rough water, rain, night.

**Only suggested, not made:** beds of kelp to rest in, which they wrap about themselves.

**Facts used:** size, colors, pups, dives, food and stones, seldom ashore (Alaska Department of Fish and Game); head graying with age, small rafts, diving before a boat gets close (National Park Service, Kenai Fjords); lengths and weights by sex, tail, feet, time of births (Naturalis, Marine Mammals); toes, paler head and chest (Wikipedia); rafts of one sex, 10 to 100 (US Geological Survey); swimming under 0.8 m/s at the surface and 0.6 to 1.4 under it (Williams 1989, Journal of Comparative Physiology B).

### How it lives (src/game/seaOtters.js, drawn by src/render/seaOtterView.js; not reviewed by Ethan yet)

It goes by the shore animals' rules (`shore.js`, with the river otter and the mink), but never leaves the sea.

- **Where:** in the calmest water of about every other kilometer of coast, 4 to 26 m deep, with land around it. On the default island 12 bays have a raft and 6 to 11 of them are there on any one day. About a third of the shoreline has one within 300 m; the check holds it below 35% so that they stay a find.
- **Who:** alone (a male), three to five males, or three to six females, a few of them with a pup. On the default island: 49 otters, 4 of them with a pup.
- **The raft's day:** it does things together: sleep, wash, feed, and now and then move to another of its bay's two to four places. They feed most in the morning and toward evening; at midday and at night they mostly sleep. They lie about 2.2 m apart, facing much the same way.
- **Feeding** is each by itself: over onto its front, a few meters along, down to the bottom for about 45 s (up to a minute; in life one to two, shortened so that you see it come up), and four times in five up with an urchin or a clam. It eats on its back, then often rolls the scraps off. A mother with a pup doesn't feed while you're about: she holds, licks and ferries it.
- **You:** one worry for the whole raft. First they wake and look; then they paddle off together on their backs, faces toward you; then they dive, stay under for half a minute and come up some 70 m off, and are at ease again after about three minutes. A mother paddles as long as she can, and dives with the pup held to her only if she must.

| How you come | They look | They paddle off | They dive |
|---|---|---|---|
| Canoe, easy strokes | 15 m | 9 m | 7 m |
| Swimming | 20 m | 14 m | 12 m |
| Canoe, paddling hard | 27 m | 18 m | 14 m |
| Motorboat | 76 m | 53 m | 39 m |

- **Keep still** within 45 m and one may stand up in the water to look at you, and they come up from dives nearer to you. A tree felled within 130 m wakes them, and close by sends them down.
- **An easy canoe** counts as lying still for the other shore animals (`canoe.js`), but not here ("glides"): otherwise one could drift to within 3 m of them asleep.
- **Drawn** within 420 m (through binoculars, by how near it looks), with hair within 20 m. Head age comes from its name, so everyone sees the same one gray.
- **Sounds (AMB-25):** the clam knocked on its stone, heard up to 150 m over the water, each blow as the paws come down; close to, chewing, a breath as one comes up, a mother's murmur; and now and then a pup's thin cry.
- **Testing panel:** "Sea otters (to find them)". Friends are told of them under `u` (`net.js`), those within 420 m.
- **Checks:** `node tools/checkSeaOtters.mjs` and `node tools/checkHeads.mjs seaOtter`. Looked at in the game on seed 1701 as stills and evenly timed strips: resting, turning over, diving with and without a pup, coming up, eating, cracking a clam, standing, from the beach through binoculars, and in a windstorm. A real player put down in the water beside a raft sent it under. Not seen: at full speed, at night, with a second player, or from a canoe actually paddled up to them (only by the check).

## The mountain goat (design approved by Ethan 27DEC2026; in the game the same day)

**The animal.** `blender/goat.py` (shape and coats) and `blender/goat_moves.py` (skeleton and movements) write `goat.glb` and `goat.json`; `design/goat.html` shows it. Three bodies on one skeleton, life-size, all in the full winter coat of late March: cream rather than white, with a mane over the shoulder hump, a beard, a skirt under the belly and long "pantaloons", and short clean hair only on the face and shanks. No newborn kids: they come in mid to late May.

| | Nanny | Billy | Last year's kid (ten months) |
|---|---|---|---|
| Height over the hump, wool and all | 0.93 m | 1.09 m | 0.67 m |
| Nose to rump, as it stands | 1.27 m | 1.45 m | 0.94 m |
| Horns | Thin, wide apart, nearly straight, hooked at the tip | Thick, close together, one even curve | Short spikes |
| Otherwise | | High hump, deep chest, bulging nose, longer beard and pantaloons, black glands behind the horns, stained rump | Short face, small beard, cleaner coat |

- Near: about 26,450 triangles, and 30,000 to 32,000 more of hair (`nannyCoat`, `billyCoat`, `youngCoat`). `nannyFar` and so on: about 4,100, shaggy too. In the Painted look they can't be told from the near ones at 28 m.
- `goat.glb` is 15.2 MB, twice the next largest animal: three coats, and 29 movements at 60 frames a second. Keying the slow ones less often would make it smaller; not done.

**Movements.** At ease: stand, alert, graze, browse (nibbling at what grows on the rock), paw (digging a bed), lie, rest (chewing the cud), sitdown and sit (on its haunches, like a dog). On the level: walk (0.95 m/s), trot (2.4), run (6.0). On steep ground: climb (up 40°, 0.50 m/s), descend (down 40°, 0.45), scale (up 60°, in lunges, 0.45), acrossL and acrossR (across 50°, 0.50), a rest to go with each (uphill, downhill, cling, haltL, haltR), ledge (one hoof at a time, close to one line, 0.42), perch (all four hooves on a point). Between places: gather, fly and land (a leap), turnL and turnR (about on a narrow ledge: up on its hind legs, forehooves walking along the rock beside it). "From ledge to ledge" on the design page joins them on two of the game's own ledges.

- Checked by measuring, on all three bodies: loops close within 0.2 mm; joins are within 0.5 mm; a planted hoof strays at most 5.5 mm (at a run; under 1 mm at a walk) and never goes into the ground. Bedded, the body lies 1 to 3 cm deep, about as deep as the beds they dig. The skin dips up to 6 cm for a moment while lying down, and up to 1.6 cm at 60°. `paw` doesn't begin from `stand`: fade into it.

**Painted style.** Tried on seed 1701 at 520 to 570 m: a cliff ledge, a snowfield, and slopes of 42°, 49° and 58°; noon, shade, sunset and after it; still, climbing and running. Seen well against rock, snow and grass; a goat lying in full sun on snow is the hardest to see, and its horns, face and shading still show it.

- **It needs inks of its own.** The deer's (`coat: true`) turned it blue-violet in the shade; the birds' and the ducks' orange at sunset; the owl's tan. The seal's were the best of those there are, though khaki in the shade. These did it, and are `GOAT_INKS` in `paint.js` (mark 8, `coat: 'goat'`): `#121213 #25262a #3d3f45 #595c64 #787b84 #979aa2 #b3b6bb #ccced0 #e4e2da #f7f3e8 #7d6b53 #a8957a #cbbb9f #e9dfc8`.
- **The coat has to be seen from both sides and lit alike on both** (`DoubleSide`, and `faceDirection` held at 1, as `flora.js` does for leaves). Otherwise the mane turns dark.

**What the movements ask for** (numbers in `goat.json`; lengths are for a nanny, so times `sizes`):

- **The root** is on the ground under the middle of the body. The forehooves stand 0.318 m ahead of it, the hind ones 0.322 m behind, 0.091 m to each side (`feet`).
- **Slopes are in the clips.** Unlike the deer, don't tip the whole animal with the ground. Clips with a `grade` (degrees, up ahead) or a `side` (degrees; positive: the rock rises on its left) are played with the root upright; on another slope, tip the root by the difference only. Walk, climb, descend and across begin with the same hoof, so they can be mixed by the slope. Past about 50° up, change to `scale`; that one keeps its own time.
- **A leap** goes from stand to stand: `gather` where it stands (the hind hooves stay put), `fly` stretched over the time in the air, and `land` where it will stand (the forehooves are down from its first frame). Only during `fly` does the root move, on an arc rising above the higher end by `apex` (0.16 m) less `ease` (0.25) times the rise or drop, but by no less than `low` (0.06 m). Kept that flat on purpose: under real gravity a high arc is a slow one, and Ethan found the first version (0.28 m, 0.63 s from ledge to ledge) a little slow (27DEC2026). One clip's last frame is the next one's first: skip one of them, or the goat hangs in the air for a moment. Made for 2.0 m on the level; the design page plays it for 1.9 m and 0.45 m up or down, the game for up to 4.6 m. Leave about 0.4 m of rock beyond the root at either edge.
- **A turn** needs rock on that side, its foot `wall` (0.42 m) from the root and about 70° steep (`slope`). Afterwards the animal faces the other way, `on` (-0.34 m: that is, behind where it stood) along its old heading.
- The game's ledges are 1.4 to 1.8 m deep, with tops uneven by about 0.2 m. The design page tips the root with the rock underfoot, taking the height at the fore and hind hooves; single hooves aren't fitted to it.

**Facts used:** weights (about 180 lb and 280 lb), the crest, pantaloons, hooves with a hard rim and soft pad, winter food, births in mid to late May ([Alaska Department of Fish and Game](https://www.adfg.alaska.gov/index.cfm?adfg=goat.main)); telling nannies, billies and yearlings apart by horns, glands, nose, build and stains (its [Mountain Goat Identification Quiz](https://www.adfg.alaska.gov/static/hunting/goathunting/pdfs/goat_long_quiz_for_web.pdf), 3rd edition); body, shoulder and horn sizes (Handbook of the Mammals of the World, [Zenodo 6636909](https://zenodo.org/records/6636909)); tail, beard and beds 25 to 50 mm deep, slopes over 60° (Animal Diversity Web; Wikipedia); hind legs pushing, then the forelegs and shoulders hauling (Lewinson and Stefanyshyn 2016, Zoology 119:541). **Not found, so judged by Claude:** speeds, how far they leap, the size of a kid's horns at ten months, and just how they turn on a ledge.

### How it lives (src/game/goats.js, drawn by src/render/goatView.js; not reviewed by Ethan yet)

**Where** (`src/world/crags.js`). In each 560 m square, seven times in ten, the likeliest high and broken place is looked for. Of the three best, the one with the most ledges and leaps to use, and the highest feeding, becomes a band's home: a map of 200 by 200 m, a point every 1.5 m. A worker makes it (about 2 s, 6 s at most), the same for everyone from the seed.

- On seed 1701: 37 bands, 106 goats (55 nannies, 11 billies, 40 young). 76% of the ground above 280 m has some within 400 m.
- Bands: a nanny and her young; two or three nannies with one or two young; or one to three billies by themselves.
- They walk slopes to 68° (going straight across to 70°), and go from the face onto a ledge where the two meet. 270 of the game's ledges can be reached, by foot or in a leap.
- **Leaps** go from ledge to ledge, between ledge and ground, and over steps in the ground: 1.4 to 4.6 m, up to 1.5 m higher or 2.6 m lower. Each was tried for room to stand at both ends and nothing in the way. Long ones are given a higher arc, never above 5.6 m/s along the ground. Most ledges are too far apart to leap between (they were spread out for climbers), so leaps over the ground are far the commonest.
- They don't walk where there's water, a tree, a boulder or a cave mouth.

**What they do.** They feed about 5 to 10 and 3 to 8 (each band shifted by up to 48 minutes), near the rock, clear of trees and rather high up than low. Otherwise, and in storms, they lie up on ledges and lookouts, about a third of the time on ledges: chewing the cud, sometimes sitting, pawing a bed or standing on a point of rock. The young keep within 6 m of a nanny.

**What they make of you.** One number for the band, as with the deer. On open ground they notice someone walking at 66 m and leave at 20, running 95 and 32, an engine 150 and 62. On a cliff they let you nearer, down to half; someone above them they fear more than someone below. In the check: walking straight at them, heads up at 50 m and off at 29; running, off at 35 to 45; stopping whenever they look, to about 10 m; sitting still 22 m off, they nearly always stay.

- Off means up: into the steepest rock near by, higher if there is any, and not past you. It takes 20 to 30 s, with two to four leaps each, more where the ground is broken. There they stand and look back, and go again if you follow. Most are feeding again within 7 minutes.
- Uneasy but not frightened, they go up at a walk.
- Felling a tree startles them to 170 m, chopping at a snag to 48. Bigfoot frightens them as somebody running does.
- They never charge or threaten anyone, though real billies may.

**Drawing.** Seen to 560 m, in full with its coat to 32 m (farther through binoculars). Checked in the game on seed 1701: the lowest hoof is usually 2 to 3 cm off the rock as measured (the joint sits a little above the sole); on the steepest slopes 2% of the time it's 13 cm or more in it, for a moment. Drawing nine takes about 0.9 ms, moving three bands 0.1 ms; finding a way 0.3 ms, now and then 20.

**Sounds** (AMB-23): hooves on rock, pebbles let loose, and a quiet bleat between nannies and young. Not judged by ear.

**Finding them.** Testing tools (`;`), "Mountain goats": where the nearest are, or take me near them. (If the band is lying up, that puts it out to graze, where it can be seen; from there it climbs back up by itself.) `node tools/checkGoats.mjs` checks all of this without the game (over a minute, as it maps every home first).

**Not done:** goats of two bands never meet; no salt licks, snow slides or shed wool on the bushes; single hooves aren't fitted to the rock; not tried with a second player in the game, only in the check.

## The mink (design approved by Ethan 27DEC2026; in the game the same day)

**The animal.** `blender/mink.py` (shape and coats) and `blender/mink_moves.py` (skeleton and movements) write `mink.glb` and `mink.json`; `design/mink.html` shows it. Life-size: 0.62 m long with the tail, 0.11 m at the shoulder.

- What sets it apart from the otter: half the length, a much thinner body that arches when it stands, a small flat pointed face, round ears just clear of the fur, short legs with only partly webbed toes, and a bushy tail that is a third of its length instead of a thick tapering one. From a marten: short ears, a dark face, and no pale bib.
- Dark chocolate brown, nearly black on the feet and tail, with a white chin and a small white fleck on throat and breast.
- One body in two sizes (`sizes` in `mink.json`: male 1, female 0.87). The sexes differ in size and hardly in shape; the female's larger white patches are on the belly, where nobody sees them.
- Two coats on one skeleton, as for the otter: `minkCoat` (dry) and `minkWet` (dark, in points). When wet, the skin's color (`mink`, and `minkFar`) is multiplied by `wet` from `mink.json`, and its roughness goes from 0.7 to 0.4.
- Near, about 22,600 triangles dry or wet; `minkFar` 1,512. The file is 2.7 MB. `gunnel` (a small shore fish) is to be shown only in `eat`, and `carried` (the same fish in its jaws) only in `carry`; `shows` in `mink.json` says so.

**Movements** (speeds at the male's size; times 0.87 for the female). On land: stand (sniffing about), alert, sit (upright on its haunches), forage (poking under stones), eat (a gunnel under the forepaws), groom (washing its face), shake (wet to dry), walk (0.38 m/s), bound (1.5, how it usually travels), carry (1.2, bounding with a fish), run (2.6), slip (0.5, low and stretched, for going between rocks). In water: enter, paddle (0.5 m/s, head and a strip of back out), float (looking about), dive, swim (0.6 m/s, under water), out.

- `paddle`, `float` and `dive` have the water's surface at height 0; `swim` has its own middle there. `mink.json` marks these `afloat`, and the ones that play a single time `once`.
- `enter`, `dive` and `out` end somewhere else than they begin: `ends` says how far on and up to move the figure, and how far its nose is tipped down, when `swim` or `stand` takes over. `out` climbs a bank 0.07 m above the water (`bank`). All of these are for the male; multiply by the size. "The whole trip" on the design page plays them joined.
- It turns in little room but swims slowly: after `enter` it needs about 1.8 m of open water to come round, surface and climb out where it went in.
- Checked by measuring: loops close exactly, joins are within 0.1 mm, feet slip under 0.04 m/s while down (running, up to 0.16; single frames of landing and lifting read more), and nothing goes more than 3.1 mm into the ground.

**Painted style.** Tried on seed 1701 on a beach (sun, dry and wet), a stream bank in the shade, in a lake, and at dusk. No new inks: the deer's (`coat: true`) suit it, dry and wet. The owl's turned it nearly black in shade, the squirrel's fox red, the seal's gray. In the lake, `sea` at the water's height hides what's under. At dusk it's close to a silhouette, as the otter is. From 6 m with the game's own lens it's small but clearly a mink.

### How it lives (src/game/minks.js, drawn by src/render/minkView.js; not reviewed by Ethan yet)

What it shares with the otters, the shore and going in and out of the water, is in `src/game/shore.js`.

**Where.** One at most in each 640 m square, by itself, where there are boulders by the water and rather by a stream than not. Its beat is a string of posts every 5 m along the edge, up to 65 m each way, with a den or two: the hollows under boulders at least 0.55 m wide.

- On seed 1701: 64 minks, of which 48 are about on any one day (7 in 10, a different lot each day): 16 by the sea, 17 by lakes, 15 on streams. 36% of the shores have one within 200 m. No two beats come nearer than 63 m.
- Steep banks to plunge from are few (2% of the posts). Elsewhere it wades in and out.

**What it does.** Out of its den about 60% of the time, day and night, somewhat less around noon and much less in storms. It bounds on to the next post, noses under the stones, stands up for a look, slips into quiet water, dives a few times for up to a quarter of a minute, comes out and shakes. A catch it eats on the spot or carries home in its jaws.

**What it makes of you.** One number, its worry, as with the otters. In the check: walking straight at it, it looks up at 14 m and is off at 8; running, 23 and 15; a motorboat, about 33 and 20; stopping whenever it looks, 5 m.

- Off means round the far side of a boulder and under it, or under water, whichever is sooner: 5 s, as a rule. About one in seven finds neither and runs on along its beat, and is some 50 m away by the time it stops.
- About 17 s later it looks out again, on the side where it can see you.
- Keep still and it takes you for part of the shore. Then it comes to look: within 5 m for more than 8 in 10 in ten minutes, usually about 3.5, sitting up. Sit still and none run off.
- Felling a tree startles it to 70 m, chopping at a snag to 20.

**Drawing.** Seen to 170 m, in full with its coat to 13 m (farther through binoculars). Its eyes shine green in a flashlight. One makes no difference to a frame that could be measured; moving it takes 0.014 ms. Looked over on seed 1701 on a beach, by a stream, on a steep lake bank going in and out, among rocks, and at night with the flashlight. In grass it's easily lost from sight, as a real one is.

**Sounds** (AMB-24): a dry hiss at somebody close, now and then a short screech as it bolts; close to, its feet, stones nosed over, chewing and small splashes. Not judged by ear.

**Finding them.** Testing tools (`;`), "Minks": where the nearest is, or take me near it. (If it's in its den, that brings it out.) `node tools/checkMinks.mjs` checks all of this without the game (about two minutes; one part alone: `homes`, `day`, `near`, `away`, `quiet` or `friends`).

**Not done:** minks and otters pay each other no heed; they take nothing from the fishing; no musk, tracks or young; not tried with a second player in the game, only in the check.

**Facts used:** size, color, white patches, tail, food and quick, darting ways (Alaska Department of Fish and Game); pointed flat face, partly webbed toes, living alone (Animal Diversity Web); mink of Southeast Alaska keeping to a narrow strip of beach in winter, feeding in tide pools (U.S. Forest Service, FEIS); bounding up to 6.5 km/h (Wikipedia); dives of about ten seconds, under half a meter deep (Bagniewska 2015, Animal Biotelemetry); a mink with a gunnel (Bob Armstrong's photograph, Juneau Empire). The run's 2.6 m/s is an estimate for a short dash.

## The brown bear (design approved by Ethan 28DEC2026; in the game 29DEC2026)

**The animal.** `blender/bear.py` (shape and coat) and `blender/bear_moves.py` (skeleton and movements) write `bear.glb` and `bear.json`; `design/bear.html` shows him. One adult male, just out of his den: lean for a coastal bear but still heavy, in his full winter coat.

- 1.26 m to the top of the hump (about 1.29 with the hair), 2.1 m long as he stands, 2.35 m up on his hind legs. Dark brown, paler over the hump and neck, darkest on the legs, with a tan muzzle and pale claws.
- What makes him a coastal brown bear: the hump is the highest point of his back (a black bear's is the rump), a dished face, small round ears, long pale front claws, and brown fur without an inland grizzly's silver tips.
- Near: 27,600 triangles, and 34,300 more of hair (`bearCoat`). `bearFar`: 4,600. `bear.glb` is 5.9 MB.

**Movements**, 29 of them. At ease: stand, sniff, watch, sit, rest, graze. Busy: dig, turnstone (rolls a beach stone over and looks under it), rub (his back against a tree), shake. Up to see: rise, tall, drop. Down: sitdown, lie. Going: walk (1.15 m/s, rolling, pigeon-toed), amble (2.30, the quick walk he leaves at), lope (4.2), run (8.5), turnL and turnR (150°, 3.2 s). On 25° slopes: climb (0.85), descend (0.80), acrossL and acrossR (0.90), and uphill, downhill, haltL and haltR to stop there. Fur, hump, belly and rump follow through a moment late.

- He never threatens: there is no charge, roar or bared tooth among them. Getting up on his hind legs is curiosity. No fishing: there are no salmon in March.
- Checked by measuring: loops close exactly and joins match within 0.01 mm. A planted paw strays at most 2.4 mm at a walk, 5.1 at a run, 5.6 digging. The skin stays within 6 mm of the ground standing, going, sitting and upright; lying down, a forearm sinks about 4 cm.

**Him and Bigfoot.** On all fours he's long and low, and can't be taken for him at any distance at which either has a shape. Upright he's the nearer thing to it: narrow, with sloping shoulders, round ears on top, a muzzle, and short forelegs held before his chest; Bigfoot is 2.67 m, square-shouldered, with long arms hanging, and rust-colored where the bear is brown. That tells them apart to about 50 m, and at 300 m through the binoculars. **With bare eyes, from about 150 m, an upright bear and a standing Bigfoot are both a small dark post.** So he should only stand up when someone is within about 100 m, for a few seconds, and never walk upright (he has no movement for it).

**Painted style.** Tried on seed 1701, on the east beach and on a 24° open slope at 280 m: from 6, 50, 150 and 300 m and through the 10x binoculars at 300 m; noon, overcast, late sun and dusk; lit and shaded side; near and far model.

(Both changes below are in the game now: `BEAR_INKS` and the mark `bear` in `paint.js` and `motion.js`.)

- **He needs inks of his own, in the deer's way of using them.** The deer's (`coat: true`) kept him brown, but nearly black on the shaded side: a black bear. These did it, put in place of the deer's 11 (`inks` in `bear.json`): `#3c2a1f #483427 #574131 #664f3d #785f4b #90745c #aa8f70 #c3ae92 #dccfb1 #4f453b #786b5c`. Don't take the way of the other marks (2 to 10): it darkens what's dark, and he goes black again.
- **Far off in the shade he turned slate blue**, taken for fog. In the coat's `fog` line in `paint.js`, `smoothstep(0.45, 0.65, lab.x)` in place of `(0.30, 0.46, …)`, for him only, kept him brown.
- No green, and no gold edges; on green grass he's a slightly redder brown than on sand. In late sun on a slope he's hard to make out beyond 150 m; at dusk he's a dark shape. At 150 m on a beach he can pass for a boulder until he moves.
- The hair needs `DoubleSide` with `faceDirection` held at 1, as the goat's.

**What the movements ask for** (`bear.json`):

- The root goes under the middle of his body, at the height of the ground; he faces -z. `feet`: how far ahead, behind and to the side the paws are, for laying him to the ground. On slopes near 25° play the slope's own movements with the root upright; on gentler ground tilt him. Steeper than about 35° isn't for him.
- `turnL` and `turnR` turn his body with the root held still. When one ends, turn the root at once by 150° about the point 0.28 m behind it (`turn`), as the design page does. `eyes`: how high they are standing, watching and upright.
- `turnstone` needs a stone where `stone` says, turned by `degrees` between `begin` and `end` of it. `rub` needs a trunk of 0.2 m radius 1.04 m behind the root (`tree`).
- Joined end to end: rise, tall, drop; sitdown, sit; lie, rest; those and turnstone, shake and the turns begin from `stand`. Getting up from sit or rest is sitdown or lie played backward, somewhat faster; it looks right in the game. Fade into dig from `stand`, and into rub from `tall`.

**Facts used:**

- On Admiralty and Chichagof they leave their dens from late March to the middle of May, males first ([Alaska Department of Fish and Game, 1981–90](https://www.adfg.alaska.gov/static/home/library/pdfs/wildlife/research_pdfs/brown_bear_habitat_preferences_logging_mining_1981_90.pdf)). The average on Admiralty is May 2 ([its overview](https://www.adfg.alaska.gov/static/home/library/pdfs/wildlife/research_pdfs/ecology_brown_bears_admiralty_island_overview_ongoing_research.pdf)), so on March 28 he's among the very first: a lone, rare bear is right.
- Color from dark brown to blond, the hump, small ears, lightest on leaving the den, 40 mph for short bursts, sight like ours and a far better nose, low south-facing slopes in spring ([ADF&G](https://www.adfg.alaska.gov/index.cfm?adfg=brownbear.printerfriendly)). Shoulder 3 to 5 ft ([National Park Service](https://www.nps.gov/articles/000/coastal-bear-ecology.htm)). Claws and profile against a black bear's ([National Park Service](https://www.nps.gov/articles/bear-identification.htm)). Turning rocks at low tide ([Glacier Bay](https://www.nps.gov/glba/learn/nature/what-do-they-eat.htm), [Katmai](https://www.nps.gov/articles/changing-tides.htm)).
- Adult males of Southeast Alaska before July: 271 kg on average, give or take 85 ([Cameron 2020, Ecosphere](https://esajournals.onlinelibrary.wiley.com/doi/10.1002/ecs2.3235)). Walk below 2 m/s, a running walk to 3, a canter above, and no trot ([Shine 2015](https://journals.biologists.com/jeb/article/218/19/3102/14290/Grizzly-bear-Ursus-arctos-horribilis-locomotion) and 2017, Journal of Experimental Biology; abstracts only).
- Judged by eye, not found: the exact shoulder height and color of bears on these islands, the timing of each footfall, and how fast to have him run.

### How he lives (src/game/bears.js, drawn by src/render/bearView.js; not reviewed by Ethan yet)

- **When:** on about one day in five, once that day, setting out between 6:00 and 17:12; never in a storm, and home by 19:12. There is only ever one.
- **Where:** 199 places on the default island, the same each time for a seed: 33 beaches and 166 open slopes, each open all round with woods not far off. He comes to one that's 130 to 340 m from a player and in sight of them. In trials with somebody strolling about, they had him in sight on about two in three of his days, for some two minutes.
- **Never seen to appear or vanish:** he walks out of the woods, or from behind a rise, where nobody there can see in, and goes back the same way. Checked by the script on every visit.
- **What he does:** grazes (about a third of the time) and wanders on; digs, sniffs, sits, lies down (mostly around midday); turns over up to three stones that lie about there, which stay as he left them; scratches his back against an alder, if there's one (under a fir's boughs he'd be out of sight). Undisturbed he stays 5 to 9 minutes.
- **What he makes of you:** he looks up, and may stand on his hind legs for 3 to 5 seconds, only when you're 34 to 100 m away and in his sight; then he turns and walks off, at a lope if you're nearer than 70 m, at a run under 34. That's the last of him that day. Keep still when he looks, and he goes back to what he was doing. He doesn't come toward anyone; only if he's followed for minutes, over ground that shuts him in, may he have to turn back a few meters.
- **The wind** carries your scent: with it behind you he notices you from much further off than against it.

| How you come | He looks up | He leaves |
|---|---|---|
| Walking slowly | 106 m | 89 m |
| Walking straight at him | 97 m | 63 m |
| Running | 140 m | 116 m |
| ATV | 208 m | 149 m |
| Walking, the wind behind you | 136 m | 110 m |
| Walking, against the wind | 60 m | 42 m |
| Stopping whenever he looks | 100 m | not at all (as near as 41 m) |

(Middle values from `node tools/checkBears.mjs near`.)

- **Sounds** (AMB-29): a deep huff when somebody's close or he makes off, sniffing, soft footfalls, digging, the stone, the bark, a shake. No growl and no roar.
- Friends see the same bear and the same stones (0.7 KB/s while he's there). Eyes shine in a flashlight. Bigfoot makes him leave, as a person does.
- Testing tools (;): "Brown bear (to find him)" says where he is, or has him come and takes you near him.
- Drawing him from 8 m away made no measurable difference to a frame.
- `node tools/checkBears.mjs` checks it without the game: `model`, `places`, `days`, `life`, `near`, `storm`, `friends`.

**Tried in the game** on seed 1701, in the painted look: all he does, up close on a beach; walking up to him until he left; at an amble, a lope and a run, and through a stream; his eyes at night with a made-up lamp. **Not tried:** a real shared game with two players, his sounds by ear, snow and heavy rain, moving pictures at full speed (the browser pane was hidden, so frames were stepped one at a time).

**Not done:** no tracks or droppings; no sand thrown up as he digs.

### What the others make of him (not reviewed by Ethan yet)

Ethan asked for these four (29DEC2026). He takes no notice of any of them, nothing is ever chased or caught, and no animal is put near him for it: they react if they happen to be there.

- **Deer** (`deer.js`) watch him from up to 125 m, if they can see him: heads up, a hoof stamped now and then. While he keeps his distance they feed and look up by turns, about half and half. At about 55 m they drift off at a walk, and only run at 22 m. Calm again some seconds after he's out of sight. This can show you where he is before you see him.
- **Red squirrels** (`squirrels.js`) go up a tree and scold him, first from about 25 m, and on and off for as long as he's near. At him it carries 240 m (at you, 85), so it can be heard before he's out of the woods.
- **Ravens** (`ravens.js`) come when he digs or turns a stone, if there's a pair within 480 m: after about 45 s, down to the ground a few yards off, hopping out of his way, never nearer than about 4 m in the checks. When he has moved on they look the place over. It's the digging that brings them, not he: they don't trail after him.
- **Harbor seals** on a beach (`seals.js`) raise their heads at about 95 m, the first goes into the sea at about 75 m, and soon all; they watch him from the water, and come ashore again a minute or two after he has gone.
- Left as they were: gulls, ducks, herons, grouse, otters, minks, goats, eagles, owls, songbirds, sea otters, sea lions and whales.

On 29 simulated visits the ravens came on 23, deer minded him on 8, a squirrel scolded him on 4, seals left on 1; something happened on 25. While he's about there's about one more slow step (over 8 ms) a minute than without him, mostly from the squirrels and ravens. `node tools/checkBears.mjs` has two parts for it: `others` and `together`.

**Facts used:**

- Black-tailed deer on Haida Gwaii sniffed at black bear scent, but it didn't make them more watchful, unlike a wolf's ([Chamaillé-Jammes et al., Oecologia](https://link.springer.com/article/10.1007/s00442-013-2843-0)). So here they go by sight, not by his scent. Brown bears don't often take deer in this part of Alaska ([ADF&G, Unit 4](https://www.adfg.alaska.gov/static/hunting/deerhunting/pdfs/unit-4-sitka-area-guide-hunting-trapping-opportunities-abc-islands.pdf)): so they're wary, not in a panic.
- Ravens often scavenge near bears and wolves, and are playful with them ([ADF&G](https://www.adfg.alaska.gov/index.cfm?adfg=commonraven.main)); but in Yellowstone they seldom followed wolves far ([Max Planck Society](https://www.mpg.de/26220626/wolves-kill-and-ravens-remember-where)).
- Brown bears do try for harbor seals hauled out at Katmai, mostly in vain: 1 of 12 tries ([USGS](https://pubs.usgs.gov/publication/70238157)).
- Red squirrels bark at intruders of every kind, perhaps to tell them they've been seen (Digweed and Rendall 2009).
- **Not found, so judged:** all the distances, and how squirrels take to bears in particular.

**Tried in the game** on seed 1701, one animal at a time with him led to them: all four did as above, and looked right. Not heard: how loud the scolding is.

## The Steller sea lion (design approved by Ethan 28DEC2026; in the game the same day)

**The animal.** `blender/sealion.py` (shape and coats) and `blender/sealion_moves.py` (skeleton and movements) write `sealion.glb` and `sealion.json`; `design/sealion.html` shows it. Two bodies on one skeleton, life-size: a bull of about 3.05 m and a female of 2.5 m. A young one is the female at 0.66 with a larger head (`youngHead`). It borrows from the seal's scripts and changes nothing in them.

- What tells it from the harbor seal: it sits up on its front flippers and walks on all four, with the hind ones turned forward under it; long, bare, nearly black flippers; small ears; and size. The bull has a huge neck and chest under a coarse mane, a broad blunt muzzle, and small eyes set wide apart.
- Buff, blond, tawny and russet, darker on chest and belly. No picture textures: the colors are in the model, times the animal's own `coats` tint, times `wet` when wet. Skin and flippers are so dark that the tints leave them so. `wears` says who has which. The pale coat still shows when wet.
- In late March there are no newborns (they come from mid-May), and few of the great breeding gatherings. So: females with last year's young, half-grown ones, and a bull or two.
- `cowFar` (1,700 triangles) and `bullFar` (1,998) for the distance; near, 14,512 and 19,510.

**Movements.** 22, each made for both bodies (the bull's have `bull_` before the name). At rest: sleep, side, doze (asleep sitting up), prop (looking about; most others begin and end here), preen. With neighbors: roar, threat, grumble. On land: walk (0.55 m/s), hurry (1.45), climb (0.36), slide, rise, lie. In and out: plunge, haul. At sea: bob (upright, looking), cruise (1.2), dive, swim (2.2), surface, porpoise (4.2). Speeds are for size 1.

- Checked by measuring, on both bodies: loops close within 0.7 mm and joins within 0.6 mm; no flipper is asked to reach further than it can; planted flippers stay put in walk and climb. In `hurry` one slips for a single step as it lifts off.
- Seen only as still poses and evenly timed strips. The design page plays at about 30 pictures a second, but nobody has reported on how it moves at full speed yet.

**What the movements ask for** (all in `sealion.json`):

- `water`: the surface is at height 0 in the clips at sea. `drop` (0.8 m) is how high the edge stands over the water in `plunge`, `ledge` (0.35 m) in `haul`; `edge` is where that edge lies along the clip; `ends` and `starts` say how far on and up, and how steeply tipped, the figure is where the next movement takes over. "The whole trip" on the design page plays them all joined.
- `lies`: the ground it can lie on. Up to 18 degrees along the body and 10 across, no bumps over 0.10 m, as the trunk tilts only as a whole; it can climb 30 degrees; a clear space of 3.0 by 1.2 m each; between 0.5 and 4 m above the sea. `apart`: 1.2 m middle to middle side by side, 2.0 m in a line, 3.2 m between bulls. First guesses: no source gave figures. In life they often lie touching or on top of one another, which these poses can't do without passing through each other.
- `looks`: how far round the head can turn, in radians.
- No `murk` is needed: there's no pale rim at the waterline.

**Painted style.** Tried on seed 1701 on a temporary low rock beside a sea stack and in the water there: sun, the shaded side, dusk and night; from about 4 m, 10 m, 27 m and 45 m. The deer's and the seal's inks both turned the tawny coats khaki, so it should have its own: `inks` in `sealion.json`, 14 colors as `SEAL_INKS` in `paint.js`. With those the coats stay warm and stand clear of the rock. Not tried: rain, fog, a windstorm, through the binoculars.

**Where to lie.** Seed 1701's 19 sea stacks are cliffs 14 to 52 m high, no use to a sea lion. Ethan agreed to low rocks offshore (28DEC2026): the skerries, below.

**Facts used:** size, colors, darker chest and belly, black bare skin, roars rather than barks, bodies overlapping, beaches, ledges and reefs, births from mid-May (NOAA Fisheries); mane, tan to reddish (National Park Service, Kenai Fjords); head, muzzle, eyes and ears (Naturalis, Marine Mammals; OBIS-SEAMAP); mothers nursing for one to three years and young at haul-outs in winter (Trites et al. 2006; Hastings et al. 2021); wave-cut platforms and exposed rock (Ban 2005); limbs moving in turn at a walk (Beentjes 1990, on Hooker's sea lion) and hind limbs together when faster (Kerr et al. 2022); swimming speeds (Ware et al. 2016; Stelle et al. 2000). Land speeds and the porpoising are guesses.

### The skerries (src/world/skerries.js; on every island; not reviewed by Ethan yet)

Low, bare rocks 75 to 260 m off the open, rocky points: 8 on the default island (28, 14 and 11 on seeds 7, 42 and 99). Each is a main rock some 30 to 45 m long, 2.4 to 3.3 m high on the default island, with 2 to 5 smaller ones in line with it.

- **Realism** (Ethan asked for a double check). Each is a slab tilted the way all the island's beds tilt: a long ramp into the sea on one side, a broken, stepped edge on the other, clefts along its joints, a shoal around it where the surf breaks, then a drop to the sea bed. Bands as on a real shore: weed at the waterline, barnacles and mussels, a black band of lichen, then bare stone paled by salt and birds. Nothing grows on them and no boulders lie there.
- From sources: sea lions use exposed, sloping rock and reefs (Ban 2005; National Park Service, Kenai Fjords); the black *Verrucaria* lichen marks the top of the tide zone (NOAA ShoreZone); skerries are what's left of stacks and headlands, worn along their joints (Geological Conservation Review, Coastal Geomorphology). **Not found, so judged by eye:** measured heights and slopes of haul-outs, and how high the bands reach on an outer coast.
- In the Painted look the dark band came out indigo: the day's only dark inks are blues and greens, and only cliffs were spared them. Skerry rock now takes the brown and gray inks of animals' coats (marked in `terrainMaterial.js`, held to them in `paint.js`).
- Nothing else on the island changed but the feet of the sea stacks, more than 5 m under water: they now slope down instead of ending in a wall that showed through the shoals.

### How it lives (src/game/seaLions.js, drawn by src/render/seaLionView.js; not reviewed by Ethan yet)

It goes by the harbor seals' rules (`seals.js`, `sealView.js`: both now take what sets a kind apart as a table, and the seals live as before).

- **Where and who:** on 5 of the default island's 8 skerries, 9 to 15 on each: 62 in all, with one or two bulls, females, and last year's young. The other 3 have harbor seals.
- **Their day:** most asleep, on belly or side or sitting up; others look about, scratch, or roar. Every 7 to 26 s two who lie close fall out: one turns on the other, and it answers or only grumbles. Now and then one goes for a swim or comes ashore up the ramp, round the others. About nine in ten are on the rock at midday, half at night, none in a storm.
- **Getting away:** each has its own way over the rock, never steeper than it can climb: to an edge with deep water below, where it plunges, or else down the slab. All are in the water within 10 to 16 s. They porpoise off, stop, and rise to look back; one that finds you sitting still comes nearer. The first is on the rock again after 4 to 6 minutes.
- They're harmless, and can't be approached to touch: they always leave first.

| How you come | Heads up | The first goes | All go |
|---|---|---|---|
| Canoe, easy strokes | 15 m | 9 m | 9 m |
| Canoe, hard strokes | 33 m | 23 m | 16 m |
| Motorboat | 80 m | 56 m | 42 m |
| Swimming | 26 m | 19 m | 15 m |

These distances are the game's: in life people are asked to stay 100 yards off.

- **Voices** (AMB-26): roars that carry about 440 m, lower from bulls and higher from the young; growls; a blown breath; the plunge. Made in code and not judged by ear.
- **To find them:** testing tools, "Sea lions (to find them)". Two of the five rocks have no good place on shore to see them from; for those, take a boat.
- `node tools/checkSeaLions.mjs` checks the rocks, places, ways, life, distances, flight, day and what friends see. A skerry takes 50 ms to look over, so it's spread over some seconds as you come near.
- Seen in the game as stills only: by day, dusk and in a windstorm, near and at boat's distance, plunging, and at sea. The pane was hidden and drew about 1 picture a second, so nobody has judged them moving at full speed, or measured the frame rate. Not looked at: night, fog, two players for real.

## The humpback whale (design approved by Ethan 28DEC2026; in the game the same day)

**The animal.** `blender/humpback.py` (shape and skin) and `blender/humpback_moves.py` (skeleton and movements) write `humpback.glb` (3 MB) and `humpback.json`; `design/humpback.html` shows it. Life-size: 13.8 m from snout to the notch of the flukes at size 1, facing and built as the other animals are. It borrows from the sea lion's, seal's and Bigfoot's scripts and changes nothing in them.

- What makes it a humpback: very long, knobbed flippers; knobs on the head and jaw; grooves from chin to navel; a small fin on a hump; ragged flukes, dark above and patterned below. A few barnacles and scars. Flippers are dark above and pale below, as in the North Pacific.
- **To tell them apart:** 5 fluke patterns (white, white wings, gray, speckled, nearly black) and 3 fins (hooked, low, nicked), separate meshes on one skeleton: show one of each. `whales` lists six, 11 to 15 m.
- **No calf.** Calves are born in the tropics in winter, and mothers with newborns are the last to leave there: none would be at 57°N on March 28. The two smaller whales (sizes 0.80 and 0.88) are half-grown.
- Triangles: 28,613 near (body 22,041, flukes 6,153, fin 419), 2,442 far (`bodyFar`, `flukeFar_…`, `finFar_…`). 25 bones. No picture textures: the colors are in the model.

**Movements.** 11. Going along: `swim` (4 s loop, 2.4 m/s, under water), `breathe` (up, a blow, down again), `dive`, `deep` (flukes up), `rise` (up from a dive to a blow). At the surface: `rest` (16 s loop), `slap` (flipper, three times), `lobtail` (tail, three times), `spyhop`, `lunge` (mouth open, for the herring spawn), `breach`.

- Checked by measuring, at ten points on the body: loops and joins meet within 0.01 mm, and speeds where two meet differ by at most 0.011 m/s.
- The breach is worked out from gravity, buoyancy and drag: it leaves the water at 8.1 m/s with 80% of its length clear. A 14.8 m whale in the literature: 8.1 m/s and 82%.
- Seen as stills and evenly timed strips. **Nobody has judged it moving at full speed:** the browser pane was hidden and drew 1 to 3 pictures a second.

**What the movements ask for** (all in `humpback.json`; meters and seconds, at size 1: times the whale's size):

- The surface is at height 0 in every clip but `swim`, whose middle goes `depth` (2.9 m) under it. `afloat` is how high the middle lies in `rest`.
- Clips marked `once` carry their own travel: leave the root still while one plays, then move it by `end` (`on` ahead, `up`, `tip` degrees nose up) less the next one's `start`. `from` and `to` say whether `swim` or `rest` comes before and after. A dive ends going down at 38 degrees, a deep one at 62; `lunge` and `breach` start deep and tipped up.
- `blows`, `splashes` (`t`, `at`, `size`, `speed`) and `prints` say when and where each happens; `blowhole` and `points` where on the body.
- `needs`: the depth of sea each asks for: resting, breathing and tail slaps about 6 m, flipper slap 6.4, spyhop 11.3, dive 13.2, rise 13.9, deep 18.5, lunge 18.9, breach 24.2.

**The water it stirs** (`src/render/whaleWater.js`; the design page uses it too). `WhaleWater` draws the spout (3 to 5 m, bushy, drifting off on the wind), splashes and run-off as one draw call of at most 2,400 pieces moved by the graphics card, plus froth and the smooth footprints as patches in the sea's own shader (`ocean.js`). `WhaleWash`, one to a whale, sets it all off from how the bones move and from `humpback.json`. **`thin` is needed:** the game paints its sky over whatever hasn't written depth, so a blended spout is cut off flat at the horizon.

**Painted style.** Tried on seed 1701 off the northwest beach, from the console, with nothing left in `src/`: sun, overcast and dusk; from a beach at 400 m, a height of 160 m, a boat at 30 to 90 m, and through the binoculars.

- The seal's and the sea lion's inks both turned the black back tan. With its own `inks` (14 colors, in `humpback.json`) it stays black and clear of the water, and white flippers and flukes keep clear of a pale sky. At dusk the spout stands out blue against the orange.
- `carried(…, { sea, murk })` with a `murk` of about 8 takes away most of a tan rim just under the waterline. In some waves a little is left; more may be better.

**Room at sea (seed 1701, every 40 m).** The bed drops to 90 m and lies flat there, so there is plenty of room, and nothing about the island needs changing. How much of the sea is deep enough, by distance from the nearest shore:

| From shore | Middling depth | For a deep dive or lunge (19 m) | For a breach (25 m) |
|---|---|---|---|
| 60–120 m | 10 m | 28% | 22% |
| 120–180 m | 21 m | 54% | 42% |
| 180–240 m | 32 m | 73% | 63% |
| 240–300 m | 41 m | 85% | 77% |
| 300–400 m | 54 m | 95% | 92% |
| 400–500 m | 69 m | 99% | 97% |

- At 400 m a whale is only a few pixels to the naked eye, though the binoculars show it well. To be noticed from a beach it should sometimes pass at 150 to 250 m, where the depth allows.
- The sea is drawn to the horizon, but each animal's view has its own limit, 75 to 780 m, and the boats' is 600 m. A whale's is 2,500 m.

**What the orca could reuse:** the skeleton and the way the body is threaded along a line, the tail stroke, the breach's physics, `breathe`, `dive`, `rise`, `spyhop` and `lobtail` as a start (all with its own proportions, a faster stroke and a tall fin), and all of the water effects at a smaller size.

**Facts used:** size, weight, grooves, colors (NOAA Fisheries); average lengths, flippers a quarter to nearly a third of the length, telling whales apart by fluke and fin, seen all year in Alaska (Alaska Department of Fish and Game); a bushy blow of 10 to 16 feet, feeding dives of 4 to 6 minutes, names of the behaviors (NOAA Stellwagen Bank); 4 to 10 blows 20 to 30 s apart, flukes up before deep dives (Alaska Sea Grant field guide); cruising speed, stroke and beat (Gough et al. 2019); breaches (Segre et al. 2020); footprints (Levy et al. 2011); mothers with calves leaving Hawaii last (Craig et al. 2003); whales feeding on herring in Sitka Sound in March (ADF&G news releases, March 2026; NOAA Alaska Fisheries Science Center 2010).

**Not found, so judged by eye:** how many go together in March, the exact number of knobs on a flipper, how long a slap of the tail or flipper takes, and the size of a splash.

### How it lives (src/game/humpbacks.js, drawn by src/render/humpbackView.js; not reviewed by Ethan yet)

- **When:** on about one day in three, once that day, one to three whales pass someone who is by the sea, by day. On the default island that is 91 of 300 days (0, 1, 4, 6, 8 and 9 are the first). In the check, someone staying by the shore saw them on 6 of 12 days that had whales.
- **The way they go:** along the coast, 140 to 480 m off, where it's at least 23 m deep, from 640 m before the nearest point to 900 m past it: some 14 minutes. They veer round shallows and keep about 10 m or more from each other.
- **What they do:** 3 to 6 blows some 24 s apart, then flukes up and under for one to two and a half minutes. (In life 4 to 6 minutes: shortened, so that waiting pays.) On six passes in ten they stop a while to rest, slap a flipper or the tail, or look about. A breach comes at about one dive in 25, more often from the half-grown ones, and sometimes again right after.
- **Getting away:** they dive from what comes too near: 14 m for someone still or paddling gently, 16 m for a swimmer, 30 m for a canoe on hard strokes, 95 m for a running motorboat, and more if it's heading at them. They don't come up within 150 m of a running motor if they can help it, or 38 m of anyone else. After four scares they head out to sea. In the check a boat made them go at 107 m and none came up under it. They harm no one. (These distances are the game's: in life people are asked to stay 100 yards off.)
- **Sounds** (AMB-27): the blow, heard to 1,500 m, and the slam of a tail or a breach, to 1,900 m. Made in code and not judged by ear. No song: that belongs to the winter grounds.
- **To find them:** testing tools (`;`), "Humpback whales (to find them)": are any passing, have them come and take me there, have one breach.
- **Painted look:** a mark of its own (10; since the orcas, 200) for its own inks. A wave in front of an animal used to be painted in the animal's inks, a pale, tan-looking ghost of it on the water: where the sea hides what's behind it, it now clears the mark (`ocean.js`). That mends it for seals and all others at sea too.
- `node tools/checkHumpbacks.mjs` checks it all without the game: `made`, `ways`, `alone`, `near`, `days`, `friends`.
- **Seen in the game** on seed 1701: a blow, footprint, flukes-up dive, tail slap and breach by day; the dive at dusk and under cloud, a blow by moonlight; from the beach, and through the binoculars at 220 and 300 m. Whales in view cost 0.5 to 2.5 ms a picture, at 43 pictures a second.
- **Not done or not known:** nobody has watched them long at full speed, listened to them, or tried them with a second player (only in the check). Not looked at: fog, rain, a windstorm. They pay the seals and sea lions no heed. `lunge` is kept for the herring spawn.

## Bigg's orcas (design approved by Ethan 28DEC2026; in the game the same day)

**The animals.** `blender/orca.py` (shapes and markings) and `blender/orca_moves.py` (skeleton and movements) write `orca.glb` (4.7 MB) and `orca.json`; `design/orca.html` shows them, together, one by one, and beside a hiker, the motorboat and a humpback. They borrow from the humpback's, sea lion's, seal's and otter's scripts and change nothing in them. Facing and built as the other animals are; size 1 is a grown female of 6.4 m.

- **A family of five**, one mesh each on one shared skeleton (`body_<name>`, `bodyFar_<name>`, 22 bones). A mother's grown sons and daughters stay with her in life, so:

| | Length | Fin | To know it by |
|---|---|---|---|
| `mother`, the old mother | 6.5 m | 0.86 m, curved | a big notch in the back of the fin, the most scars |
| `bull`, her grown son | 7.5 m | 1.65 m, upright | the tall fin, nicked near the tip and lower down; great round flippers |
| `daughter`, her daughter | 6.1 m | 0.76 m, more of a triangle | a fin with one small nick |
| `young`, half-grown | 4.6 m | 0.5 m | an unmarked fin |
| `calf`, the daughter's | 2.7 m | 0.24 m | peach-colored where the others are white, and a faint saddle |

- **Bigg's, not residents:** a pointed fin on a broad base, a large, evenly gray saddle with no black running into it, nicks and long parallel scars, a small group.
- **Why a calf:** most births in the North Pacific fall between autumn and spring, so one born this winter fits March 28. Young calves' pale patches are orange.
- Triangles: 16,300 to 17,800 near, about 2,400 far. No picture textures: the markings are cut into the shape itself, so their edges stay crisp.

**Movements.** 12. Going along: `swim` (2 s loop, 2.0 m/s, under water), `breathe`, `pop` (the calf's breath, head out), `dive`, `rise`, and in a hurry `rush`, `porpoise` (2.7 s loop, 5.8 m/s) and `slow`. At the surface: `rest` (12 s loop), `spyhop`, `lobtail` (three slaps), `breach`.

- Checked by measuring at 12 points on the body: loops and joins meet within 0.003 mm, speeds where two meet differ by at most 0.0023 m/s.
- The breach and the leaps fall as gravity has it: the breach leaves the water at 7.9 m/s, all of it clear, its middle 2.6 m up; a leap lasts 0.8 s. The bull's fin bends about 1° in swimming, 3° in breathing, 21° in a breach.
- Nothing of hunting, prey or blood is made.

**What the movements ask for** (`orca.json`; read as the humpback's: `depth`, `afloat`, `once`, `from`, `to`, `start`, `end`, `blows`, `splashes`, `prints`, `needs`, `points`, `blowhole`). The surface is at height 0 in every clip but `swim`. New here:

- `goes`: how to pace a clip for a whale's size. `speed`: play it at (speed wanted) / (2.0 × size), so all keep together. `fall`: at 1 / √size, so what falls does so as fast as it should.
- `stir` (0.42): the humpback's water effects made small enough. Give `WhaleWash.update` size × `stir`.
- `needs`, times the size: rest 2.6 m, tail slap 3.0, breath 4.0, leaps 4.1, spyhop 5.1, rise 6.5, dive 7.4, breach 14.9. For the bull a dive takes 8.7 m and a breach 17.5.
- `family`: `places` (how far right of and behind the mother each swims, how much later it breathes and how much that varies), `line` (the same, resting side by side), `speed` 2.0 and `rush` 5.8 m/s, `breaths` (4 to 6 before a long dive), `between` (14 to 24 s), `under` (240 to 300 s, in life; the humpback's was shortened so that waiting pays), `room` (1.6 m between bodies). Nobody breathes in step with another.
- `rushes` leaves the calf out: at 5.8 m/s so small a body would have to fall at over twice gravity. With it along, the family shouldn't leap; or it swims fast below.

**Painted style.** Tried on seed 1701 off the southwest beach (bearing 140°), from the browser, nothing left in `src/`: sun, overcast and dusk; from a boat at about 25 m, and from a beach and a height of 60 m with the family 250 m out or more, mostly through a narrow view like the binoculars'.

- With the humpback's inks the sheen on a wet back turned pinkish. With `inks` (14 colors) and `rough` 0.7, both in `orca.json`, black stays black, white stays white, the saddle gray and the calf peach. At the humpback's gloss (0.34) the sun left near-white streaks that passed for markings. `murk` 9, as the humpback's.
- At dusk the white stays clean and the spouts stand out; the saddle looks paler than by day.
- From 250 m the bull's fin is what one sees, and through binoculars it is plain in all three lights. To the naked eye the whole family is some 20 pixels wide.
- **Tan edges, mended for both kinds of whale:** far out, pixels only partly covered by a whale turned tan. There were two causes. Animals are told apart by a number, and part of a whale's number was taken for a smaller animal's: whales now have numbers far above the rest (humpback 200, orca 4000). And the picture is evened out over many frames before it's painted, while the marks are the latest frame's alone, so a thin edge often had no mark and got the land's inks: pixels beside a whale now keep their own color (`paint.js`, `beside`; it runs only while a whale is drawn).

**Room at sea (seed 1701, every 20 m):**

| From shore | Middling depth | Bull's dive (8.7 m) | Bull's breach (17.5 m) |
|---|---|---|---|
| 60–100 m | 9 m | 51% | 31% |
| 100–150 m | 16 m | 74% | 46% |
| 150–200 m | 26 m | 89% | 67% |
| 200–300 m | 40 m | 96% | 86% |
| 300–400 m | 56 m | 99% | 96% |

They could pass 100 to 250 m off, closer than the humpbacks, which suits them: Bigg's orcas follow the shore. That is also near enough to tell them apart from a beach.

**Facts used:** the look of Bigg's against residents, males 27 ft or more, females 23 ([NOAA Fisheries 2024](https://www.fisheries.noaa.gov/s3//2024-03/KillerWhaleComparison-Infographic-SWFSC-MMTD-Milstein.pdf)); average grown lengths 6.4 and 7.3 m, by drone ([Kotik et al.](https://repository.library.noaa.gov/view/noaa/56934)); fins to 6 ft, females' seldom over 3, births, groups of 2 to 8 (Alaska Department of Fish and Game); newborns up to 2.5 m, groups of 4 to 6 ([UBC Marine Mammal Research Unit](https://mmru.ubc.ca/biology/killer-whale-biology/)); one breath to a surfacing, 69 breaths and 11 long dives an hour, long dives of 4 to 5 minutes, from tags in Southeast Alaska ([Miller, Shapiro and Deecke 2010](https://mmru.ubc.ca/wp-content/pdfs/Miller%20et%20al%202010.pdf)); there in every season, traveling at 7.2 km/h (Dahlheim and White 2010); tail beats, and speeds to 5.5 m/s (Spina et al. 2024, residents); seals and calls (Deecke et al. 2002); humpbacks and calls (Benti et al. 2021).

**Not found, so judged by eye:** how high an orca's blow goes, how fast one leaves the water in a breach and how big the splash is, how many months a calf stays orange, a young calf's saddle, and the distances within a family.

### How they live (src/game/orcas.js, drawn by src/render/orcaView.js; not reviewed by Ethan yet)

- **When:** on about one day in five, once that day, always all five, by day. Never on a day with humpbacks: that is how those two keep apart. On the default island that is 72 of 300 days (5, 11, 19, 21, 27 and 30 are the first).
- **The way they go:** along the coast, 95 to 380 m off, where it's at least 15 m deep, for about 12 minutes. `Orcas` extends `Humpbacks`: the way past the coast and the wariness are shared, with the orcas' own numbers.
- **Together:** the old mother leads, and the others hold their places by swimming a little faster or slower. She breathes some 20 s apart, 3 to 5 times, the others 1 to 3 s after her and hardly ever at the same moment; then all go down for about a minute and a half. (In life 4 to 5 minutes: shortened, so that waiting pays.)
- **Halfway,** on two passes in three, they draw into a line and lie side by side for one to two and a half minutes; now and then one looks about or slaps its tail. The half-grown one often stays on a little, then comes leaping after them. A breach comes at about one long dive in eleven.
- **Getting away:** they dive from what comes too near: 9 m for someone still, 12 m for a swimmer, 24 m for a canoe on hard strokes, 75 m or more for a running motorboat, more if it's heading at them. In the check a boat made them go at 109 m, and none came up within 36 m of it. After four scares they head out to sea.
- **Sounds** (AMB-28): the blow, a short hard breath, higher for the small ones, heard to about 900 m; tail slaps and breaches from the humpback's recordings, played higher. No calls: those are made under water, and Bigg's orcas are mostly silent. Not judged by ear.
- **To find them:** testing tools (`;`), "Orcas (to find them)": are any passing, have them come and take me there, have one breach. Calling them sends any humpbacks away, and the other way about.

**What the others make of them** (src/game/dread.js; agreed with Ethan 28DEC2026). It begins when one is within 280 m, lasts until they are 360 m off, and fades over about two minutes. The orcas take no notice, and nothing is ever hunted.

| | Before | As they pass | A while after |
|---|---|---|---|
| Harbor seals swimming | 43% | 0 to 5%: they come ashore; over nine in ten lie heads up, facing the sea | 40% |
| Sea lions swimming | 27% | 5 to 8%: they hurry back; over half move up the rock, all watch, and they roar more | 21% |
| Sea otters feeding, washing or playing | 71% | 12%, then none: they lie still, within 3 to 7 m of each other instead of 40 | 64% |

(From `node tools/checkOrcas.mjs dread`, over 17 companies of seals, 5 of sea lions and 8 of sea otters.) A person who comes much too close still drives seals into the water, orcas or not. No study was found of what sea lions or sea otters do.

- `node tools/checkOrcas.mjs` checks it all without the game: `made`, `ways`, `alone`, `near`, `days`, `friends`, `dread`.
- **Seen in the game** on seed 1701, by day in clear weather: breathing, resting in a line, a breach, a tail slap; from the shore by eye and through the binoculars, and close by; the sea lions, the harbor seals and the sea otters as they passed; a humpback at 150 m with its new number. A picture took about 26 ms to draw with the family in view and about 27 without, so they cost nothing that could be measured.
- **Not done or not known:** nobody has watched them long at full speed (the pane was hidden), listened to them, or tried them with a second player (only in the check). Only the check has seen them leaping along or getting away from a boat. Not looked at in the game: dusk, night, fog, rain, a windstorm.

## The herring spawn (design approved by Ethan 29DEC2026; being built)

A rough trial is in the game behind the testing tools (`;`, "Herring spawn (on trial)": start it and take me there, out on the water, up on the ridge, end it). It never starts by itself and is not shared with friends. The herring on its own: `design/herring.html`.

**What it is.** One bay turns milky turquoise along its shore. Dark shoals wait just outside the cloud, fish dimple and flash silver at the top, and hundreds of gulls work over it with eagles, sea lions, seals and ducks, and humpbacks lunging in the deep water at the mouth. When it's over, pale eggs lie on the weed and stones and in a thin line up the beach.

**Where** (src/world/spawnBay.js). The rule for any island: water 45 to 105 m off the shore that is sheltered from at least half of the open sea, a shore mostly of low beach (so it can be walked to), at least a fifth of it shallow; then marks for high ground near it to look from, and for deep water close by for the whales. On 1701 that is the hooked bay in the south, about 500 m across, near x 420, z 2700, with an open lookout at 220 m on the slope to the northwest. Four other seeds (7, 42, 99, 2024) each had at least one such bay, by calculation only.

**When** (src/game/herringSpawn.js). One begins on about one day in five. It builds from the beach outward from first light, is at its height from the early afternoon until the next morning, and pales away by the second evening: about 40 minutes of real time. The eggs stay a day longer. There is some milt on about one day in three. All of it follows from the seed and the clock, so friends see the same bay on the same day and nothing has to be sent. On 1701 the first would come only on day 9, more than three hours into a game, so the building step should make sure of one on the second or third day.

**The water** (src/render/milt.js). A cloud, not a stain: it follows the shoreline, is drawn out in streaks along it, drifts, is thick and nearly white in places and thin in others, hides the bottom, and flattens the ripples a little. In the painted look it has five inks of its own for each light, since the nearest ink the day had was a sky blue. The shoals are dark shapes in the same water, and open round anyone wading, swimming or in a boat.

**The fish and the eggs** (src/render/herringView.js). A herring of 24 cm: 680 triangles close up, and a simple one of which 1,500 are drawn at once, moved wholly by the graphics card. Eelgrass, rockweed and stones in the shallows carry the eggs; the line on the beach is drawn on the sand.

**Who comes** (src/game/herringCrowd.js): 640 gulls, 14 eagles (9 in the firs along the beach, 5 circling), 10 sea lions, 8 harbor seals, 16 ducks, 4 ravens, 2 humpbacks. Only approved models and movements are used, the humpback's `lunge` for the first time. In the trial they are placed by the clock and mind nobody.

- **Recommended: extra ones come,** and leave when it's over; the island's own animals live on as they do. The locals alone would be a handful of gulls and an eagle or two, no crowd, and sending them there would empty the rest of the island. It costs more drawing, only in and near the bay.
- **No new movement is needed.** Two would make it richer, for Ethan to decide: a gull dropping from the air onto the water, and gulls squabbling over a fish.

**What players could do** (ideas only): fish for herring from the beach or a boat, easily, for the logbook and the pan; wade in and have the shoal part round you; paddle through the cloud; watch from the ridge with the binoculars; eat eggs off the kelp, as people there have always done. Nothing man-made is added.

**What it costs,** measured on this computer (GTX 980, 1600x900), the middle of 24 frames each, twice over:

| | Drawing without | With | Script without | With |
|---|---|---|---|---|
| On the beach | 33 ms | 39 ms | 8 ms | 15 ms |
| On the water, 30 m from the gulls | 43.5 ms | 49 ms | 27 ms | 38 ms |
| On the ridge | 40 to 44 ms | 44 to 45 ms | 11 ms | 12.5 ms |

(The two overlap, so they don't add up to one frame.) The cloud, the shoals, the fish and the eggs are too cheap to measure; the animals drawn in full are what costs. To keep it smooth: only the 26 nearest gulls within 60 m are drawn in full, all others as one drawing of simple birds; eagles, seals, sea lions, ducks and ravens are left out beyond 80 to 240 m. The building step should bring the script under 3 ms by giving far eagles and ducks simple shapes too, and moving the full ones every second frame beyond 25 m.

**What the building step needs**
- The event on the clock, begun by itself, with one early on; the same for friends (everything but the animals' reactions is already a matter of seed and clock; the reactions are the host's, sent as for the others).
- The visitors as timid as their kinds are: gulls lifting off before a walker or a boat, seals and sea lions going under, eagles leaving their trees. Arriving in the morning and leaving at the end, instead of appearing. What the bear and the orcas do about it all.
- Sounds: the gull crowd as one loud bed of noise, eagles, sea lions, the patter of fish, the lunge. Not begun.
- Better weed: close to, in the painted look, the rockweed and its eggs are gray and stiff, the weakest part of the trial. And gulls that float in thin milt show their legs through it.
- A check tool like the others', the cost brought down, and a look at rain, fog, a windstorm and night.

**Facts used:** first spawn at Sitka Sound on March 23 in 2024 and first seen March 26 in 2023, the main event March 26 to April 3 and its peak March 29 in 2024, milt measured from the air in miles (Alaska Department of Fish and Game, season summaries and the 2023 stock assessment); spawning between the tides and just below on kelp, eelgrass and other things, in sheltered bays and inlets (NOAA Fisheries, Pacific herring); mostly shallower than 9 m, sticky eggs a few layers deep (California Department of Fish and Game); milt in clouds along the shore, seldom clear again within a day (U.S. Fish and Wildlife Service, SSRF 321, 1959); a school may be seen for days before and after, a large run may last a week (Brady 1987, for ADF&G); water milky and opaque, bright white clumps nearer the shore (U.S. Geological Survey, picture captions); "milky turquoise", eagles in great numbers in the trees along the shore, seals and sea lions diving in and out of the school (U.S. Fish and Wildlife Service, Pacific herring); sea lions and harbor seals turning to spawning herring, sea ducks round the spawning (National Park Service); glaucous-winged gulls the commonest bird at the spawn (Exxon Valdez trustees' study of Montague Island, 1994 to 1996); humpbacks lunging near Sitka at this season (KCAW); silver sides, blue-green back, eggs 1.2 to 1.5 mm, up to 20,000 to a fish, hatching in two to three weeks (Wikipedia, ADF&G); the female turning on her side to lay (FishBase); eggs cast ashore in windrows, in one spawn about a quarter of them, looking like pale sand from afar (Canadian fisheries reports).

**Judged by eye, or changed on purpose:** the exact colors and how far out the cloud reaches; its length, shortened from days to one and a half; how often it comes; how many of each animal (in life thousands of gulls); how the shoals move; the far gulls, drawn up to 2.3 times life size, or the painted look's brush wipes them out.

**Checked in the game** on seed 1701 in the painted look: from the beach, the water and the ridge, in sun and at dusk, and overcast; building and fading, from the ridge; the shoal opening round a (pretend) swimmer; each animal but the ravens up close; no errors, and the bay as before when it's ended. The checks of birds, eagles, seals, sea lions, humpbacks, orcas, waterbirds and islands still pass (the waterbirds' has a stopwatch in it, and failed once while the game was running beside it). **Not checked:** a second player, other seeds in the game, rain, fog, wind and night, the look without paint, sounds (there are none), and long play at full speed.
