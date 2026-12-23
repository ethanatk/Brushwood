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
  Built 22DEC2026; not yet judged by Ethan, by hand or by ear.
- [ ] **2. Cooking and sharing.** Cook a kept fish over the campfire and share it. No hunger: dinner is just a nice
  thing to do. The campfire is the centerpiece of the game, so whatever goes over it must look the part.
- [ ] **3. The river overhaul**, with fishing in mind (below).
- [ ] **4. River fishing**, with steelhead as the prize.
- [ ] **5. The sea, the boat and a logbook.** Rockfish and lingcod from the rocks, halibut in deep water that needs
  the boat; two fish from the benches while a third drives. The logbook keeps your best of each fish and where you
  caught it.

The fight is the riskiest part, because only playing it shows whether it feels right. If it breaks the calm, shorten
it or drop it and keep the rest.

## What fishing asks of the new rivers (step 3)

On the default island the rivers are at most about 1.1 m deep, too shallow for much. Good river fishing wants:

- deep pools below falls and on the outside of bends, 1.5 m or more
- slow bends, and slack water behind boulders, beside faster water
- somewhere open to stand and cast from

Fishing never uses hand-placed spots. It only asks `island.sample(x, z).water` for the depth, the current (`fx`, `fz`)
and whether it's a lake. If the new rivers still answer that, fishing works in them and only the fish need tuning.

## The fish

They suit the island's date, March 28 at 57°N in Southeast Alaska.

| Fish | Water | Step |
|---|---|---|
| Cutthroat trout | Lakes, later streams | 1 |
| Dolly Varden | Lakes, deeper water; later rivers | 1 |
| Steelhead | Rivers | 4 |
| Rockfish | Sea, off the rocks | 5 |
| Lingcod | Sea, off the rocks, deeper | 5 |
| Halibut | Deep sea, from the boat | 5 |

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

## Where it is

| File | What |
|---|---|
| `src/game/fish.js` | The fish: where each lives, sizes, when they feed, where they rise. New fish start here |
| `src/game/angler.js` | The rules: cast, bite, strike, fight. The tuning numbers are at the top |
| `src/game/fishingHands.js` | Keys, messages, the pack, and what friends are sent (`tell`, read by `tackle()` in `net.js`) |
| `src/render/fishingView.js` | Rod, line, float, fish, rises, for you and for friends |
| `src/render/sleeves.js` | Your arms on something held, shared with the axe |
| `src/sound/tackle.js` | The sounds; the reel, line and float are made in `synth.js` |
| `blender/fishing.py` | Rod, reel, hands, float, both fish and their icons. The hikers' stance is `fish` in `hiker_moves.py` |
| `tools/checkFishing.mjs` | Plays it thousands of times. Run it after changing any number |

## Choices Ethan has not reviewed yet

- C for the rod, and standing still while the line is out.
- The float grows with distance and its tip glows faintly, or it couldn't be seen at 20 m in the Painted look, or at night.
- Weights in pounds and inches. Four fish to a slot; a fish in the pack or on the ground doesn't keep its weight.
- Friends get a message when you land one. Nothing says so if you only lose one.
- Fish can be dropped but do nothing yet: cooking is step 2.
- No fishing from the boat, nor while swimming. In rivers and the sea you can cast, and are told to try a lake.
