# Fishing: the plan

Started 22DEC2026. This file is where any session picks fishing up: what was decided, what is built, and what comes
next. Tick steps off here as they are done, and write down anything the next one needs to know.

**Status:** `[ ]` to do, `[~]` in progress, `[x]` done and in the game.

## What it should feel like

A quiet wait, then a short fight, with no meters on screen. The rod's bend, the sound of the line and the splashing
tell you how it's going. The skill is more in choosing where and when to fish than in quick fingers. It should be
good company: something to do side by side while talking, and a reason to go somewhere.

Left out on purpose: hunger, shops, rod upgrades, rarity tiers, bait, and the line physics of the old RPG (its
`fishing.js` is not to be ported).

## Steps

Ethan agreed to this order on 22DEC2026. Steps 3 and 5 can trade places to get out on the boat sooner.

- [x] **1. Lakes.** The rod, the cast, the bite and the fight, with cutthroat trout and Dolly Varden. Friends see it.
  Built 22DEC2026. Ethan played it that day: the feel is fine for now, and can be adjusted later if needed.
- [x] **2. Cooking and sharing.** Cook a kept fish over the campfire and share it. No hunger: dinner is just a nice
  thing to do. The campfire is the centerpiece of the game, so whatever goes over it must look the part.
  Built 22DEC2026; not yet judged by Ethan, by hand or by ear.
- [x] **3. The river overhaul**, with fishing in mind (below). Built 22-23DEC2026 (`RIVERS.md`); not yet judged by Ethan.
- [x] **4. River fishing**, with steelhead as the prize. Built 23DEC2026; not yet judged by Ethan, by hand or by ear.
- [x] **5. The sea, the boat and a logbook.** Rockfish and lingcod from the rocks, halibut in deep water that needs
  the boat; anyone aboard can fish, and the driver can stop driving to do it (Ethan asked for that). The logbook keeps your
  best of each fish and where you caught it. Built 23DEC2026; not yet judged by Ethan, by hand or by ear.

That was the last step agreed. On 24DEC2026 the caves came (`CAVES.md`), and Ethan asked that some of their water could be
fished: it can, all of it, for cave char. On 29DEC2026 the herring came, with their spawn. Nothing further is planned yet.

The fight is the riskiest part, because only playing it shows whether it feels right. If it breaks the calm, shorten
it or drop it and keep the rest.

## What the new rivers give fishing (step 3)

The old rivers were at most about 1.1 m deep, too shallow for much. The new ones were built to have what good river
fishing wants:

- deep pools below falls and on the outside of bends, 1.5 m or more (up to about 5 m in the main river)
- slow bends, and slack water behind boulders, beside faster water (`waterPlan.rocks` lists the boulders)
- somewhere open to stand and cast from: the gravel bars on the inside of bends (`water.bar`)

Fishing never uses hand-placed spots. It only asks `island.sample(x, z).water` for the depth, the current (`fx`, `fz`)
and whether it's a lake, and in rivers how broken the water is (`white`) and how wide the river. `holding()` in `fish.js` gathers that.

## The fish

They suit the island's date, March 28 at 57°N in Southeast Alaska.

| Fish | Water | Step |
|---|---|---|
| Cutthroat trout | Lakes, along the edges; streams and rivers, small ones in small streams | 1, 4 |
| Dolly Varden | Lakes, deeper water; pools of the bigger rivers | 1, 4 |
| Steelhead | Pools and steady water of the biggest rivers | 4 |
| Copper rockfish | Sea, from rocks and cliffs | 5 |
| Lingcod | The same, deeper | 5 |
| Halibut | Deep sea, from the boat | 5 |
| Cave char | Pools and lakes in caves, and nowhere else | caves |
| Pacific herring | One bay, while they spawn there (`WILDLIFE.md`): easy, from the beach or a boat | herring spawn |

## How step 1 plays

**C** takes out the rod (everyone has one, like the axe). Hold the left button to swing back and let go to cast, 6 to
25 m. The float twitches, then goes under: click within about 1.3 s. Hold to reel; while the fish runs, ease off and lean
the rod the other way with **A** and **D**. **E** keeps the fish, **Q** lets it go. With the line out you can look about but not
walk; holding the button reels the float back in.

What `tools/checkFishing.mjs` gets from pretend players:

- a bite 11 to 34 s after the cast, usually 22 s, on an ordinary day; sooner at dawn and dusk, in light rain, and where fish rise
- a small fish takes about 15 s, the biggest 30 to 50 s
- only holding the button lands small and usual fish, but snaps the line on good ones
- watching nothing but the rod's bend is enough to land any of them

## How step 2 plays

Ethan chose all four of these on 22DEC2026: fish on sticks round the ring, slow charring, help yourself, and a small lift.

- Choose a fish in the pack, look at a lit fire and press **E**. It goes on a sharpened stick, stuck in the ground and leaning
  in over the flames, a little to your right. Up to four round one fire.
- It is done after 1½ in-game hours over a burning fire (1½ minutes at the usual 24-minute day), golden for three more, then
  blackens slowly and smokes. It can still be eaten, and the game teases you a little.
- Look at a cooked fish and press **E** to help yourself. There are four helpings to a fish, for anyone, and it is picked down
  to its bones. You see your hand bring it up for three bites; friends see your hiker eat, walking or not.
- Afterward a line says what meal it was and who with ("Dinner with Sam."), and you run and swim 10% faster for four minutes.
  More helpings start the four minutes again; they don't add up.
- Nothing you caught is ever lost. If the fire goes out the fish waits, and a raw one can be taken back. A ring with fish at it
  is never cleared away. A fish asked for as the fire dies, or with no room left, comes back to the pack.

The host decides what is on the fire, when it's done and who gets the last helping. New fish cook with no more code: they need `fish: true` in
`items.js`, a mesh of that name in `cooking.glb`, and a place in `KINDS` in `cookingView.js`.

## How step 4 plays

The same rod, keys and fight, in moving water:

- **You fish by drifting.** Cast upstream; the float rides down with the current and takes line as it goes, up to 32 m. Then
  it drags and swings toward your bank, and nothing bites until you reel in and cast again. The shortest cast (a quick
  click) now drops it just off the rod's tip, for small streams.
- **Reading the water is the skill.** Fish hold in pools, slow bends and the slack behind boulders. None hold in white water
  or a strong current. If a drift passes no fish at all, the game says why: too rough, or too shallow.
- **Steelhead** are only in the bigger rivers: 4 to 21 lb, usually 8. Now and then one leaps clear, on the same spots for
  everyone, and casting there makes a steelhead likelier. They run downstream, and the river's weight is on the line. In a
  current, leaning while it rests leads it aside, toward slacker water.
- You can wade in and fish, as long as the river lets you stand. If it knocks you down, the rod goes away and the fish is lost.
- A float that goes over a waterfall is lost to that cast, and comes straight back in.

What `tools/checkFishing.mjs` gets on the default island's real banks:

| | Any cast across | Banks with a good cast to make | Bites on a good cast | What bites there |
|---|---|---|---|---|
| Streams, 3-7 m | 20% | 26% | 49% | small cutthroat |
| Small rivers, 7-17 m | 38% | 60% | 63% | cutthroat |
| Rivers, 17-30 m | 28% | 84% | 87% | cutthroat, some Dolly Varden |
| The main river, 30 m and up | 52% | 98% | 96% | Dolly Varden, cutthroat, about 1 in 5 steelhead |

A usual steelhead takes 25 to 40 s to land and a huge one 40 to 60 s, sometimes over a minute and a half. Only holding the
button always snaps the line. A huge one is about even odds for someone slow to ease off who never leans.
Lake fights came out the same as before.

## How step 5 plays

**The sea.** The same rod, keys and fight, but the line sinks to the bottom and there is no float to watch.

- A line on screen says how deep it is once it's down. A nibble nods the tip of the rod; a take hauls it right over, and you
  can hear and feel both. Click then.
- The fish runs downward, and is brought up along the line. Reeling with nothing on brings the lead up; let go and it sinks again.
- There are 200 feet (60 m) of line. Deeper than that nothing bites, and the game says so. Off a beach there is only sand, and it says that too.
- Rockfish and lingcod want rocky coast that drops away steeply. About 7% of the shore a hiker can walk to is like that,
  mostly the tops of cliffs up to 100 feet; it all works from up there. The south coast has rocks down at the water, around
  x 1450, z 3000 and x -1100, z 2700. By boat, any cliff or sea stack will do.
- Halibut (9 to 150 lb, usually 26) want 65 feet or more over open ground: the darkest water on the map.

**The boat.** **C** takes out the rod in any seat.

- At the helm the motor stops and the boat glides to rest, then drifts. **W** or **S** puts the rod away and drives on. With
  the line out you have to reel in first. The key must be pressed afresh, so holding W while you press C is fine.
- While the driver fishes, someone on a bench can take the helm with **Space**. They change places, and the line stays out.
- Nothing bites while the boat is moving faster than a slow walk, and you can't cast above about 5 mph.
- The lead swings in under the boat, and the rod points where you look, so it doesn't leave your view as the boat turns.
- A fish near the surface comes round the hull, not through it. Friends see you turned in your seat toward your line.

**The canoe.** **C** from either seat; the paddle lies across the gunwales meanwhile. In the stern, **W** or **S** puts the rod away and
paddles on. In the bow, your friend can go on paddling, but nothing bites while the canoe is moving faster than a slow walk. The
logbook says a fish came "from the canoe".

**The logbook** is **L**. Each of the six fish has a page: a silhouette and a hint until you catch one, then your biggest, how many,
where, when, who was near, and a small chart. Fish you let go count. It has its own save (`camping.log`), goes with
you into friends' games, and is kept when you start your camp over.

What `tools/checkFishing.mjs` gets on the default island:

| | Get a bite | After | What bites there |
|---|---|---|---|
| Rocks and cliffs | 98% | 26 s | rockfish, about 1 in 5 lingcod |
| Beaches | 3% (at a river's mouth) | | |
| A boat, in 80-180 feet | 100% | 30 s | halibut |

A usual rockfish takes about 15 s to land, a lingcod 20 to 25 s, a usual halibut 25 to 35 s and a 100 lb one 40 to 55 s. Only holding
the button lands rockfish, but always loses the other two.

## Where it is

| File | What |
|---|---|
| `src/game/fish.js` | The fish: where each lives, sizes, when they feed, where they rise. New fish start here |
| `src/game/angler.js` | The rules: cast, bite, strike, fight. The tuning numbers are at the top |
| `src/game/logbook.js`, `src/ui/logView.js` | The logbook: what it keeps, and how it looks |
| `src/game/boatHands.js` | Fishing at the helm (`fishing()`), and who may take the helm (`spare`) |
| `src/game/canoeHands.js` | The same in the canoe |
| `src/game/fishingHands.js` | Keys, messages, the pack, and what friends are sent (`tell`, read by `tackle()` in `net.js`) |
| `src/render/fishingView.js` | Rod, line, float, fish, rises, for you and for friends |
| `src/render/sleeves.js` | Your arms on something held, shared with the axe |
| `src/sound/tackle.js` | The sounds; the reel, line and float are made in `synth.js` |
| `blender/fishing.py` | Rod, reel, hands, float, the fish and their icons. The hikers' stances are `fish` and `benchfish` in `hiker_moves.py` |
| `src/game/fishingWater.js` | What water a cast lands in, caves included |
| `tools/checkCaveFishing.mjs` | Fishes every cave pool and lake from its banks |
| `tools/checkFishing.mjs` | Plays it thousands of times. Run it after changing any number |
| `src/game/cooking.js` | The rules of cooking and sharing. The tuning numbers are at the top |
| `src/game/cookHands.js` | What E does with a fish at a fire, prompts and messages, eating, the lift |
| `src/render/cookingView.js` | The fish on their sticks (one shader cooks them), dripping fat, your hand, a friend's helping |
| `src/sound/supper.js` | Frying, spitting, bites and chewing; made in `synth.js` |
| `blender/cooking.py` | The fish on their sticks, the bones, a helping, the hand. The hikers' `eat` is in `hiker_moves.py` |
| `tools/checkCooking.mjs` | The rules with a host and two guests, saving, and that the models match the numbers |

## Choices Ethan has not reviewed yet

- C for the rod, and standing still while the line is out.
- The float grows with distance and its tip glows faintly, or it couldn't be seen at 20 m in the Painted look, or at night.
- Weights in pounds and inches. Four fish to a slot; a fish in the pack or on the ground doesn't keep its weight (each kind lies there at its usual length).
- Friends get a message when you land one. Nothing says so if you only lose one.
- No fishing while swimming, or from the ATV.
- The sea: a line to the bottom with no float, 200 feet of it, and nothing off the beaches.
- The boat: the motor stops while its driver fishes, W puts the rod away, and a friend may take the helm from a driver who is fishing.
- The logbook keeps only your biggest of each fish, not every catch. L opens it.
- Lingcod stack two to a slot and halibut one, and even a halibut makes four helpings.
- Rivers: you can't walk with a fish on, so you can't follow one downstream.
- Steelhead stack two to a slot, and still make four helpings.
- A leaping steelhead is drawn larger the further off it is, and turns its side to you, or it couldn't be seen.
- Cooking times, four helpings, and the size and length of the lift (10%, four minutes). Nothing on screen shows the lift.
- With wood in the pack and no fish chosen, **E** at a fire still puts wood on. With no wood, it puts on any fish you have.
- One helping at a time. No axe or rod while eating. You can walk, run and swim, but swimming hides your hand.
- Everyone within 14 m is told when a fish is ready. While one is cooking, the fire's prompt says how it's coming along
  instead of how many hours the fire has left; the fuel bar stays.
- Meals are named by the clock: breakfast till 10:30, lunch till 15:00, dinner till 22:00, then "a midnight snack".
