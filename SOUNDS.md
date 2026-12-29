# Sound effects: working list

Started 19DEC2026. The sounds made in code (fire, water, wind and rain) and the recordings (footsteps,
wood, thunder, menus) both went into the game on 21DEC2026, and so did the ATV,
the boat, Bigfoot and the UFO.

**Listen to them one by one** at `design/sounds.html` on the island server. None has been judged by ear yet:
Claude can't hear, and chose and tuned them by measurements and pictures of the sound. Expect some to need
changing. Who recorded what, and under which license: [SOURCES.md](assets/sounds/SOURCES.md).

**Status:** `[ ]` to do, `[~]` in progress, `[x]` done and in the game.

**Priority:** **1** is needed for the game to feel right. **2** adds a lot. **3** is polish.

**Type:** *Loop* plays continuously and fades up and down. *Hit* plays once; the number is how many
recordings it needs so that repeats don't stand out.

**Heard:** *Place* comes from a spot in the world, so it gets quieter with distance, and everyone
nearby hears it. *Around* surrounds the listener. *You* is heard only by that player.

## 1. Campfire

The centerpiece of the game, so these deserve the most care.

| | ID | Sound | When it plays | Type | Heard | Pri. |
|---|---|---|---|---|---|---|
| [x] | FIR-01 | Flames, small fire | Low fuel; blends into FIR-02 as the fire grows | Loop | Place | 1 |
| [x] | FIR-02 | Flames, big fire: a low, full roar | High fuel | Loop | Place | 1 |
| [x] | FIR-03 | Crackles and pops | At random while lit, more often in a bigger fire | Hit ×12 | Place | 1 |
| [x] | FIR-04 | Building the ring: stones set down, sticks stacked | A new fire is built | Hit ×2 | Place | 1 |
| [x] | FIR-05 | Lighting: a strike, then kindling catching | A new fire is built, or a cold one is relit | Hit ×3 | Place | 1 |
| [x] | FIR-06 | Stick or driftwood landing on the fire | One is put on | Hit ×4 | Place | 1 |
| [x] | FIR-07 | Log landing on the fire: a heavy thud | A log is put on | Hit ×3 | Place | 1 |
| [x] | FIR-08 | Flare-up: a soft whoosh and a burst of sparks | Just after wood goes on; bigger for a log | Hit ×3 | Place | 1 |
| [ ] | FIR-09 | Burnt wood shifting and settling | A burnt piece sinks into the coals | Hit ×4 | Place | 2 |
| [x] | FIR-10 | Dying out: a last sigh and hiss | The fuel runs out | Hit ×2 | Place | 2 |
| [x] | FIR-11 | Coals ticking as they cool | After it goes out, while the coals still glow | Loop | Place | 2 |
| [x] | FIR-12 | Rain hissing on fire and hot coals | Raining on a lit or glowing fire | Loop | Place | 2 |
| [ ] | FIR-13 | Flames fluttering in the wind | Strong wind at a lit fire | Loop | Place | 3 |

## 2. Footsteps and movement

Each footstep set needs walking and running versions. Other players use the same sets, heard from
where they are.

| | ID | Sound | When it plays | Type | Heard | Pri. |
|---|---|---|---|---|---|---|
| [x] | MOV-01 | Footsteps: grass | On turf | Hit ×8 | Place | 1 |
| [x] | MOV-02 | Footsteps: forest floor (needles, soft earth) | In the woods | Hit ×8 | Place | 1 |
| [x] | MOV-03 | Footsteps: dry sand | Up the beach | Hit ×8 | Place | 1 |
| [x] | MOV-04 | Footsteps: rock | Mountains, cliffs, steep ground | Hit ×8 | Place | 1 |
| [x] | MOV-05 | Footsteps: shallow water | Wading at the edge of the sea, rivers and lakes | Hit ×8 | Place | 1 |
| [x] | MOV-06 | Wading: slow, heavy sloshing | Water above the knee | Hit ×6 | Place | 2 |
| [x] | MOV-07 | Footsteps: snow | Above the snow line, and everywhere in Snow weather | Hit ×8 | Place | 2 |
| [x] | MOV-08 | Footsteps: wet sand | Where the waves reach | Hit ×6 | Place | 2 |
| [x] | MOV-09 | Squelch, added over grass and forest steps | In rain, and on river banks | Hit ×5 | Place | 2 |
| [x] | MOV-10 | Brushing through tall grass and ferns | Moving through meadows or underbrush | Hit ×6 | Place | 2 |
| [x] | MOV-11 | Footsteps: shingle (loose pebbles) | Stony shore; only about 3% of the default island's shoreline | Hit ×6 | Place | 3 |
| [x] | MOV-12 | Twig snapping underfoot | Now and then in the woods | Hit ×4 | Place | 3 |
| [x] | MOV-13 | Pack and clothing rustle | Faintly, in time with your steps; and as binoculars go up or down | Hit ×6 | Place | 3 |
| [x] | MOV-14 | Crawl stroke: a hand slicing in, then a pull | Swimming at full speed, one for each arm | Hit ×8 | Place | 1 |
| [x] | MOV-15 | Breaststroke: a soft sweep of water | Swimming with Shift held | Hit ×6 | Place | 2 |
| [~] | MOV-16 | Treading water: small, slow swirls | Afloat and still | Loop | Place | 2 |
| [x] | MOV-17 | Splash: dropping into water, small and big | Falling or stepping off into deep water; bigger from higher | Hit ×4 | Place | 1 |
| [ ] | MOV-18 | Climbing out: water streaming off | Leaving the water after a swim | Hit ×3 | Place | 3 |
| [x] | MOV-19 | Jump: a push off the ground and a short breath | Space, on foot | Hit ×4 | Place | 2 |
| [x] | MOV-20 | Landing: a thud and a scuff, heavier from higher; on each kind of ground | Coming down from a jump or a fall | Hit ×6 | Place | 1 |
| [x] | MOV-21 | Climbing: a hand slapping onto rock, a boot scraping up it | Each move of a hand or foot, climbing a rock face | Hit ×8 | Place | 1 |
| [x] | MOV-22 | Grit and small stones trickling down the rock | Now and then while climbing; more climbing down | Hit ×4 | Place | 3 |
| [x] | MOV-23 | Sliding down rock: a long scrape | Letting go of a face, or sliding down one too steep to stand on | Loop | Place | 2 |

## 3. Gathering and the pack

| | ID | Sound | When it plays | Type | Heard | Pri. |
|---|---|---|---|---|---|---|
| [x] | GAT-01 | Pick up a stick | Stick picked up | Hit ×4 | Place | 1 |
| [x] | GAT-02 | Pick up a log: heavier, with a scrape | Log picked up | Hit ×3 | Place | 1 |
| [x] | GAT-03 | Pick up driftwood: dry and hollow | Driftwood picked up | Hit ×3 | Place | 1 |
| [x] | GAT-04 | Drop a stick or driftwood | One is dropped | Hit ×4 | Place | 1 |
| [x] | GAT-05 | Drop a log: a thud | One log is dropped | Hit ×3 | Place | 1 |
| [x] | GAT-06 | Drop a whole stack: a clatter | Shift+Q, or Drop all | Hit ×3 | Place | 2 |
| [x] | GAT-07 | Wood going into the pack | After any pickup reaches your pack | Hit ×3 | You | 2 |

## 4. Sea, rivers and lakes

The default island has 116 waterfalls, dropping from 3 to 39 m, and 65 lakes. About 13% of its
shoreline is cliff.

| | ID | Sound | When it plays | Type | Heard | Pri. |
|---|---|---|---|---|---|---|
| [x] | WAT-01 | Surf in the distance: a low, steady wash | Near the coast; fades out inland | Loop | Place | 1 |
| [x] | WAT-02 | A wave breaking on the beach | Timed to the visible waves, about 7 and 10 s apart | Hit ×6 | Place | 1 |
| [x] | WAT-03 | Water running up the sand and draining back | After each wave breaks | Hit ×6 | Place | 1 |
| [x] | WAT-04 | Stream: a light trickle | Small or slow streams | Loop | Place | 1 |
| [x] | WAT-05 | River: a full, steady flow | Wider rivers | Loop | Place | 1 |
| [x] | WAT-06 | Rapids: rushing white water | Where the current is fast | Loop | Place | 1 |
| [x] | WAT-07 | Small waterfall | Drops up to about 10 m | Loop | Place | 1 |
| [x] | WAT-08 | Big waterfall, close: a roar with spray | Drops above about 10 m | Loop | Place | 1 |
| [x] | WAT-09 | Big waterfall, far off: a low rumble | The same falls from a distance | Loop | Place | 2 |
| [x] | WAT-10 | Waves hitting cliffs and sea stacks | Cliff shores | Hit ×5 | Place | 2 |
| [~] | WAT-11 | Heavy storm sea | Storm weather, along the coast | Loop | Place | 2 |
| [ ] | WAT-12 | Lake water lapping | Lake shores | Loop | Place | 2 |
| [ ] | WAT-13 | Pebbles rattling in the backwash | Stony shore only | Hit ×4 | Place | 3 |

## 5. Wind and weather

| | ID | Sound | When it plays | Type | Heard | Pri. |
|---|---|---|---|---|---|---|
| [x] | WEA-01 | Light breeze | Open ground in calm weather | Loop | Around | 1 |
| [x] | WEA-02 | Strong wind | Rain and Storm weather | Loop | Around | 1 |
| [x] | WEA-03 | Wind through firs: a soft, deep rush | In the woods, by wind strength | Loop | Around | 1 |
| [x] | WEA-04 | Rain on open ground | Rain | Loop | Around | 1 |
| [x] | WEA-05 | Rain on leaves and branches | Rain, in the woods | Loop | Around | 1 |
| [x] | WEA-06 | Downpour | Storm | Loop | Around | 1 |
| [x] | WEA-07 | Thunder, close: a crack and a roll | After a lightning flash | Hit ×4 | Around | 1 |
| [x] | WEA-08 | Thunder, far off: a long rumble | After a lightning flash | Hit ×4 | Around | 1 |
| [x] | WEA-09 | Wind howling over summits and cliff tops | High, open ground | Loop | Around | 2 |
| [ ] | WEA-10 | Alder leaves rustling | Near alders | Loop | Around | 2 |
| [x] | WEA-11 | Tall grass hissing in gusts | Meadows, timed to the visible gusts | Loop | Around | 2 |
| [ ] | WEA-12 | Single gusts | At random in strong wind | Hit ×5 | Around | 2 |
| [x] | WEA-13 | Rain on water | Rain, beside the sea, a river or a lake | Loop | Around | 2 |
| [ ] | WEA-14 | Drips falling from the trees | In the woods for a while after rain | Hit ×8 | Around | 3 |
| [ ] | WEA-15 | Trees creaking | In the woods in a storm | Hit ×6 | Place | 3 |
| [x] | WEA-16 | Rain drumming on the tent, from inside | Rain, while you're in your tent | Loop | Around | 2 |

## 6. Menus and multiplayer

Soft, natural sounds (paper, canvas, wood) would suit the park poster look better than beeps.

| | ID | Sound | When it plays | Type | Heard | Pri. |
|---|---|---|---|---|---|---|
| [x] | UI-01 | Menu or panel opens | Pack, Controls, Play together, Keys | Hit ×2 | You | 2 |
| [x] | UI-02 | Menu or panel closes | The same | Hit ×2 | You | 2 |
| [x] | UI-03 | Button press | Any button | Hit ×2 | You | 2 |
| [x] | UI-04 | Choosing a pack slot | 1–8, mouse wheel, click or arrow keys | Hit ×3 | You | 2 |
| [x] | UI-05 | Moving a stack inside the pack | Drag, or Shift+arrow | Hit ×2 | You | 3 |
| [x] | UI-06 | "Can't do that": a dull knock | Bad fire spot, too few sticks, can't drop here, someone got there first | Hit ×2 | You | 2 |
| [ ] | UI-07 | Starting to choose a fire spot | B | Hit ×1 | You | 3 |
| [x] | UI-08 | A friend joins | Someone enters the game | Hit ×1 | You | 2 |
| [x] | UI-09 | A friend leaves | Someone leaves the game | Hit ×1 | You | 2 |
| [x] | UI-10 | You're in: joined a game | The host lets you in | Hit ×1 | You | 3 |
| [x] | UI-11 | Connection lost or game ended | The host leaves or the link drops | Hit ×1 | You | 2 |

## 7. ATV, boat and canoe

Made in code. Each engine is three loops, ticking over, pulling and flat out, and is always between two of them.

| | ID | Sound | When it plays | Type | Heard | Pri. |
|---|---|---|---|---|---|---|
| [x] | VEH-01 | ATV engine: one big cylinder | While someone rides it; follows the throttle, the speed and how hard it's working | Loop ×3 | Place | 1 |
| [x] | VEH-02 | ATV starter, and the engine catching | Someone gets on | Hit ×3 | Place | 2 |
| [x] | VEH-04 | Tires rolling | While it rolls; by the ground and the speed | Loop | Place | 2 |
| [x] | VEH-05 | Skidding | Hand brake on, or sliding sideways | Loop | Place | 2 |
| [x] | VEH-06 | Racks and springs shaken, with a thud | Landing a jump; running into something | Hit ×5 | Place | 2 |
| [x] | VEH-07 | Splashing into water and through it | Fording (shares the swimmer's splash, and VEH-13) | Hit, loop | Place | 2 |
| [x] | VEH-10 | Outboard: two small cylinders, bubbling when slow | While someone is at the helm | Loop ×3 | Place | 1 |
| [x] | VEH-11 | Cord pulled, and the engine catching | Someone takes the helm | Hit ×3 | Place | 2 |
| [x] | VEH-12 | Hull slapping the water | Under way, dropping off a wave | Hit | Place | 2 |
| [x] | VEH-13 | Water off the hull | Under way | Loop | Place | 1 |
| [x] | VEH-14 | Running aground: a thud and a scrape | The keel hits the bottom | Hit | Place | 2 |
| [x] | VEH-15 | Getting on and off, in and out | Anyone does | Hit | Place | 3 |
| [x] | VEH-16 | Canoe paddle: the blade going in, then drips as it comes out | Each stroke; a whisper on easy strokes | Hit | Place | 1 |

## 8. Bigfoot and the UFO

Both are rare, and nothing announces them: these are only what you'd hear if they were really there.

| | ID | Sound | When it plays | Type | Heard | Pri. |
|---|---|---|---|---|---|---|
| [x] | BIG-01 | A knock on a tree, with a faint echo | He knocks; as long after as sound takes to come | Hit | Place | 1 |
| [x] | BIG-02 | A rock whirring past | He throws one | Hit | Place | 2 |
| [x] | BIG-03 | The rock landing, and its one hop | It comes down; by the ground | Hit | Place | 1 |
| [x] | BIG-04 | His tread, and twigs snapping when he runs | He moves within about 45 m (90 at a run) | Hit | Place | 2 |
| [x] | UFO-01 | A low, wavering hum | The saucer is within about 800 m | Loop | Place | 1 |
| [x] | UFO-02 | The beam: a glassy shimmer | While it's on | Loop | Place | 2 |
| [x] | UFO-03 | The beam coming on | It comes on | Hit | Place | 2 |
| [x] | UFO-04 | The beam going off | It goes off | Hit | Place | 2 |
| [x] | UFO-05 | A rush, and a boom behind it | It darts away | Hit | Place | 1 |

## 9. Later: features not built yet

Parked until each feature exists, since its design will change what it needs.

| | ID | Feature | Sounds it will likely need |
|---|---|---|---|
| [~] | LAT-01 | Felling dead trees | Axe swing; axe biting into dry wood; chips falling; trunk cracking; the tree creaking, rushing down and crashing; breaking into logs; bumping into a solid trunk |
| [~] | LAT-02 | Tent | Canvas unfolding; poles clicking together; stakes hammered in; door zipper; canvas flapping in wind; rain on canvas from inside; getting into a sleeping bag; packing up |
| [x] | LAT-03 | Fishing | Cast; bobber landing; bite; reeling in; line under strain; line snapping; fish splashing; landing the catch; in the sea, a tap on the rod for a nibble and a pull for a bite |
| [x] | LAT-04 | Cooking | Stick pushed into the ground; fish frying; fat spitting in the fire; a bite; chewing |

### Wildlife

Animals will be fully built and put into the game first; their sounds come with them, from the
animals themselves. This is a starting list, to be redone once the animals are chosen. The
priorities count only within this group. Wildlife should go quiet in heavy rain and storms.

| | ID | Sound | When it plays | Type | Heard | Pri. |
|---|---|---|---|---|---|---|
| [x] | AMB-01 | Songbirds: the varied thrush's long note and its chuck, the wren's song and scolding, the chickadees' call and their thin contact notes, and small wings close by | Woods by day | Hit | Place | 1 |
| [x] | AMB-03 | Gulls: the long call, mewing on the wing, and a short alarm as they go up, with wingbeats close by and a splash as one settles on the water (cloth and swimming recordings) | Coast by day | Hit | Place | 1 |
| [x] | AMB-04 | Dawn chorus: the thrushes and wrens themselves (AMB-01), who sing most at first light | Woods around sunrise | Hit | Place | 2 |
| [x] | AMB-05 | Great horned owl: five soft hoots, his deep and hers higher | Woods at night, now and then | Hit ×4 each | Place | 2 |
| [ ] | AMB-06 | Frogs | Lakes and slow streams at dusk and night | Loop | Place | 2 |
| [x] | AMB-07 | Common loon: the wail over the water, the laugh when it's worried, a soft hoot close by | Lakes and bays: the wail mostly at dusk and by night | Hit ×4 each | Place | 2 |
| [x] | AMB-08 | Raven: croaks, a hollow knocking to its mate, and the swish of its wings close by (cloth recording) | Woods and mountains by day | Hit | Place | 2 |
| [ ] | AMB-09 | Woodpecker | Woods by day, now and then | Hit ×3 | Place | 3 |
| [x] | AMB-10 | Bald eagle: its chattering call, with wingbeats close by and the splash of a strike (cloth and swimming recordings) | Along the shore by day | Hit ×4 | Place | 1 |
| [x] | AMB-12 | Fish jumping | Lakes, mostly at dusk | Hit ×3 | Place | 3 |
| [x] | AMB-13 | Water dripping | In a cave | Hit | Place | 2 |
| [x] | AMB-14 | Echo of everything you do off the rock | In a cave | Effect | Around | 2 |
| [x] | AMB-15 | Deer: the alarm snort | As a band bolts | Hit ×4 | Place | 1 |
| [x] | AMB-16 | Deer: hooves and the stamp (the footstep recordings) | Running, or uneasy | Hit | Place | 2 |
| [x] | AMB-17 | Harbor seals: a blown breath as one comes up, grunts on the beach, the slap of humping along (thud and footstep recordings), and splashes (swimming recordings) | Along the shore and on offshore rocks | Hit | Place | 1 |
| [x] | AMB-18 | Red squirrel: barks at whoever is near its tree (at the brown bear so that it carries 240 m), its long rattle, a squeak as it bolts, claws on bark, and light feet on the ground (footstep recordings) | Conifer woods by day | Hit | Place | 1 |
| [x] | AMB-19 | Sea ducks: harlequins' squeaks, the goldeneye drake's double buzz and their whistling wings, a croak when put up, with splashes and wingbeats (swimming and cloth recordings) | Along the shore and on lakes by day | Hit ×4 or 5 each | Place | 2 |
| [x] | AMB-20 | Great blue heron: two deep, harsh croaks as it stands, one as it's put up, with heavy wingbeats and splashes (swimming and cloth recordings) | Still water's edge, some days | Hit ×4 or 5 each | Place | 2 |
| [x] | AMB-21 | Sooty grouse: his six low hoots from a tree, one soft hoot as he struts, and the roar of wings when one bursts up, with a rustle as it lands (cloth recording) | Woods by day in spring, most at first light and toward evening | Hit ×5, 3 and 5 | Place | 2 |
| [x] | AMB-22 | River otters: a huff as one comes up to look at you, chirps to keep together, a low chuckle at play, with splashes, feet and chewing (the recordings) | Lakes, slow rivers and sheltered shores, some days | Hit ×5, 6 and 5 | Place | 2 |
| [x] | AMB-23 | Mountain goats: a quiet, low bleat between a nanny and her young, with hooves on rock and pebbles let loose (the step recordings) | Up high, by the bands | Hit ×6 | Place | 2 |
| [x] | AMB-24 | Mink: a dry hiss at somebody close by, a short harsh screech as it bolts, now and then; close to, light feet, stones nosed over, chewing and small splashes (the recordings) | Tide line and stream banks, some days | Hit ×5 and 4 | Place | 3 |
| [x] | AMB-25 | Sea otters: a clam knocked on a stone (the stone recording), a pup's thin cry, its mother's low murmur; close to, chewing, a breath and small splashes (the recordings) | Calm bays, some days | Hit ×5 and 5 | Place | 2 |
| [x] | AMB-26 | Steller sea lions: long rough roars heard far over the water, growls at a neighbor, a blown breath (the seal's, played lower), flippers on rock and great splashes (thud and swimming recordings) | Offshore rocks | Hit ×6 and 5 | Place | 1 |
| [x] | AMB-27 | Humpback whales: the blow, a great breath out and in (`spout`), and the slam of a tail, a flipper or a breach (`smack`), heard far over the water | Offshore, one to three passing | Hit | Place | 1 |
| [x] | AMB-28 | Orcas: the blow, a short hard breath out and in (`kwoof`), five of them one after another, higher for the small ones; a tail slapped down or a breach (the humpback's `smack`, played higher, and the swimming recordings) | Offshore, a family passing, rare | Hit | Place | 1 |
| [x] | AMB-29 | The brown bear: a deep huff as he notices somebody close or makes off (`whoof`), short sniffs as he tries the air (`snuffle`); his feet, only close by unless he's running, his digging, a stone turned over, his back against the bark, a shake (recordings and sounds already there). He never growls or roars | A beach or open slope, rare | Hit | Place | 1 |
| [x] | AMB-30 | Hundreds of gulls at the herring spawn, as one bed of noise (`gullery`) | One bay by day while the herring spawn, heard about a kilometer off | Loop | Place | 1 |
| [x] | AMB-31 | Herring at the top of the water: a quick, crisp patter that comes in flurries (`patter`) | Close to the milt or a shoal | Loop | Place | 2 |

## Silent on purpose

- **Looking at something you can use:** the prompt appears constantly, so a sound would wear thin.
- **Wood growing back, and cold fire rings disappearing:** both happen only when nobody is near.
- **Snow falling and fog:** the island just gets quieter, with the wind turned down.
- **Flying, viewpoints and the Look test panel:** testing tools, not part of the game.
- **An owl's wings:** they make no sound in life either.
- **Bigfoot's voice:** he has none. The far-off light in the sky is silent too: it's kilometers away.
- **Music:** not a sound effect, so not listed here. (The title screen's fire, heard once the theme song has ended, is FIR-01 to FIR-03 again.)

## Decided

- **Where the sounds come from (19DEC2026):** recordings are fine for sounds that are hard to make in
  code, an exception to the rule that new assets are made, not downloaded.
  - *Recordings:* footsteps and movement, wood and stone (gathering, building and feeding the fire),
    wildlife, trees creaking, thunder, and the menu sounds.
  - *Made in code:* the steady sounds of flames, wind, rain and water. If one doesn't sound good
    enough, use a recording for it too.
  - Every recording needs a license that allows use in the game. Note its source, author and license
    in the project when it's added.
- **Wildlife (19DEC2026):** no wildlife sounds until the animals are built and in the game. The deer, the bald eagle, the raven, the
  gulls, the songbirds, the harbor seal, the red squirrel, the great horned owl, the loon, the sea ducks, the great blue heron, the sooty grouse, the river otter, the mountain goat, the mink, the sea otter and the Steller sea lion are (28DEC2026). The snort, the seal's breath and grunt, the squirrel's barks and rattle, and the birds' calls are made in code, not judged by ear; recordings would be better. No crickets or insects: it's March (AMB-02 and AMB-11 dropped).

## Notes for whoever builds it

- **The recordings:** the originals stay out of the repository, in `reference/sounds`. [cutSounds.mjs](tools/cutSounds.mjs)
  cuts the takes out of them (its `CUTS` table says where), levels them and writes `assets/sounds`.
  [recordings.js](src/sound/recordings.js) loads them, and [doings.js](src/sound/doings.js) plays them as people do
  things (its `MIX` table is the mix). `node tools/checkDoings.mjs` checks them. To swap one for a better recording,
  put its WAV in `reference/sounds/wav` and change its line in `CUTS`.
- **Not recordings:** no good one of dry sand, snow, a fire being lit or sliding down rock turned up, so these
  are made in code, in `synth.js`.
- Several share a recording at different speeds: wet sand is the dry sand slowed down, a pole and a peg are the same
  wooden stick, and a tree coming down is knocks, cracks and thuds together. MOV-16 (treading water) is single
  soft swirls, not a loop. LAT-01 still lacks the swing of the axe and the creak before the fall; LAT-02 lacks canvas
  flapping in the wind and a zipper.
- **Engines:** [motors.js](src/sound/motors.js) decides how fast each fires and how hard it works, and blends its loops.
  The boat's motor is off while its driver fishes, and is pulled to life again after. A friend's throttle isn't sent, so it's worked out from how their speed changes. `node tools/checkMotors.mjs` drives
  both and checks this. [strangers.js](src/sound/strangers.js) has Bigfoot and the saucer.
- **Canoe:** no engine, only the water along it (VEH-13, a murmur) and what it bumps into, also in `motors.js`. The paddles are
  `stroke()` in [doings.js](src/sound/doings.js), told by the canoe's drawing when each blade goes in and comes out.
- **Fishing:** [tackle.js](src/sound/tackle.js). The reel, the line under strain, the float and the line snapping are made in
  code; the splashes are the swimming recordings, played faster. AMB-12 uses those too, where fish rise in lakes and steelhead leap in rivers (`fish.js`).
- **Cooking:** [supper.js](src/sound/supper.js). Frying, spitting, biting and chewing are made in code; the stick going in is a
  footstep and a knocked stick. How hard a fish fries says how far along it is: faint while raw, loudest as it turns golden,
  drier as it chars. Not yet judged by ear.
- **Footsteps** go by distance: a step is as long as the hikers' own walk, jog and run make it at that speed, and
  [underfoot.js](src/sound/underfoot.js) says what it lands on.
- **Kenney's sound packs** (kenney.nl, CC0) were to be used as well, but the field recordings covered it.
- **How it's built:** [synth.js](src/sound/synth.js) makes each sound as samples (in a worker, while the island
  loads), [engine.js](src/sound/engine.js) plays them, [soundscape.js](src/sound/soundscape.js) decides what is
  heard and how loud (the mix is [mix.js](src/sound/mix.js)), and [fields.js](src/sound/fields.js) works out where
  water is heard from. `node tools/checkSound.mjs` checks them.
- The soundscape only watches the game and sends nothing, so each friend's browser makes its own sound.
- WAT-09 is the big waterfall's own sound, dulled by distance. WAT-11 is only the ordinary surf, louder in a
  storm; it has no sound of its own yet.
- Browsers block sound until the player clicks or presses a key, so the loading screen is silent.
- The volume slider and the switch for all sound are in Options (O).
- Lightning strikes at the same moments for every player while the island's clock runs ([weather.js](src/render/weather.js),
  `bolt`), each with its own distance; the thunder follows as long after as sound takes to come.
- The game's hooks (`fires.onFed`, `loose.onGot`, `pack.onChange` and others) hold one listener each, and those are
  taken: `also()` in `doings.js` listens in without taking their place.
- Someone joining mid-game gets existing fires all at once; those should fade in as burning fires,
  not play the building and lighting sounds.
