// Island look test: the generated island in stylized realism, with time of day and weather.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { CSMFrustum } from 'three/addons/csm/CSMFrustum.js';
import GUI from 'three/addons/libs/lil-gui.module.min.js';

import { createIsland, HALF } from './world/island.js';
import { WorkerPool } from './world/workers.js';
import { Ground } from './world/ground.js';
import { FALL } from './world/rivers.js';
import { kitPlan, loadKit } from './world/caveKit.js';
import { Caves } from './world/caves.js';
import { CaveView } from './render/caveView.js';
import { Caving, groundFor } from './game/caving.js';
import { riverMaterial } from './render/riverWater.js';
import { Waterfalls } from './render/waterfalls.js';
import { atmos, updateAtmosphere, AtmospherePass, SkyEnvironment, lighting, setValleyMap, nightHours } from './render/atmosphere.js';
import { TAAPass } from './render/taa.js';
import { PaintPass } from './render/paint.js';
import { ScenePass } from './render/scenePass.js';
import { LAYERS, loadLayerArray, makeTerrainMaterial, terrainUniforms } from './render/terrainMaterial.js';
import { Terrain } from './render/terrain.js';
import { Ocean, oceanUniforms, groundMap, seaLevel, swell } from './render/ocean.js';
import { Flora, floraUniforms } from './render/flora.js';
import { Weather, PRESETS, NATURAL } from './render/weather.js';
import { Rainfall } from './render/rainfall.js';
import { Controls } from './controls.js';
import { findViewpoints } from './viewpoints.js';
import { COLORS, Net, modeName } from './net/net.js';
import { Avatars } from './render/avatars.js';
import { LooseView } from './render/looseView.js';
import { SnagView } from './render/snagView.js';
import { TentView } from './render/tentView.js';
import { AtvView } from './render/atvView.js';
import { BoatView } from './render/boatView.js';
import { CanoeView } from './render/canoeView.js';
import { BigfootView } from './render/bigfootView.js';
import { DeerView } from './render/deerView.js';
import { SealView } from './render/sealView.js';
import { SeaLionView } from './render/seaLionView.js';
import { HumpbackView } from './render/humpbackView.js';
import { OrcaView } from './render/orcaView.js';
import { BearView } from './render/bearView.js';
import { EagleView } from './render/eagleView.js';
import { RavenView } from './render/ravenView.js';
import { GullView } from './render/gullView.js';
import { SongbirdView } from './render/songbirdView.js';
import { SquirrelView } from './render/squirrelView.js';
import { OwlView } from './render/owlView.js';
import { WaterbirdView } from './render/waterbirdView.js';
import { HeronView } from './render/heronView.js';
import { GrouseView } from './render/grouseView.js';
import { OtterView } from './render/otterView.js';
import { MinkView } from './render/minkView.js';
import { SeaOtterView } from './render/seaOtterView.js';
import { GoatView } from './render/goatView.js';
import { EyeShine } from './render/eyeShine.js';
import { UfoView } from './render/ufoView.js';
import { UfoPass } from './render/ufoPass.js';
import { CampfireView } from './render/campfireView.js';
import { CookingView } from './render/cookingView.js';
import { FireShadows, aimLamps, takeFirelight } from './render/fireLight.js';
import { Flashlights } from './render/flashlights.js';
import { Binoculars } from './game/binoculars.js';
import { FirePass } from './render/firePass.js';
import { Pack } from './game/pack.js';
import { Loose } from './game/loose.js';
import { Fires } from './game/fires.js';
import { Cooking, LASTS } from './game/cooking.js';
import { Felling } from './game/felling.js';
import { Solids, outline } from './game/solids.js';
import { STEPS, Tents, isUp } from './game/tents.js';
import { TentHands } from './game/tentHands.js';
import { DOZE, Sleep } from './game/sleep.js';
import { sleepView } from './ui/sleepView.js';
import { Vehicles } from './game/vehicles.js';
import { Rides } from './game/rides.js';
import { Bigfoot } from './game/bigfoot.js';
import { Deer } from './game/deer.js';
import { ACTS as SEAL_ACTS, Seals } from './game/seals.js';
import { LOW as LION_LOW, SeaLions } from './game/seaLions.js';
import { Humpbacks, middle as whaleAt, showing } from './game/humpbacks.js';
import { Bears } from './game/bears.js';
import { Orcas, middle as orcaAt, showing as orcaShowing } from './game/orcas.js';
import { HerringSpawn, course } from './game/herringSpawn.js';
import { HerringCrowd, LUNGE } from './game/herringCrowd.js';
import { HerringView } from './render/herringView.js';
import { lens } from './render/lens.js';
import { air } from './game/flight.js';
import { Eagles } from './game/eagles.js';
import { Ravens } from './game/ravens.js';
import { Gulls } from './game/gulls.js';
import { Chickadees, Thrushes, Wrens } from './game/songbirds.js';
import { Squirrels } from './game/squirrels.js';
import { Owls } from './game/owls.js';
import { Goldeneyes, Harlequins, Loons } from './game/waterbirds.js';
import { Herons } from './game/herons.js';
import { Grouse } from './game/grouse.js';
import { Otters } from './game/otters.js';
import { Minks } from './game/minks.js';
import { SeaOtters } from './game/seaOtters.js';
import { Goats } from './game/goats.js';
import { TREE_CELL, treeAt } from './world/trees.js';
import { Ufo } from './game/ufo.js';
import { sea } from './game/drive.js';
import { LAND, ashore, nearest, said, standing } from './game/ashore.js';
import { SINK, Swim, waterAt } from './game/swim.js';
import { SwimView } from './render/swimView.js';
import { FishingHands } from './game/fishingHands.js';
import { fishingWater } from './game/fishingWater.js';
import { FISH, sizeWords } from './game/fish.js';
import { FishingView } from './render/fishingView.js';
import { Logbook } from './game/logbook.js';
import { logView } from './ui/logView.js';
import { Axe } from './game/axe.js';
import { Save } from './game/save.js';
import { Islands, asSeed } from './game/islands.js';
import { Interact } from './game/interact.js';
import { FireHands } from './game/fireHands.js';
import { CookHands } from './game/cookHands.js';
import { UI, button, h } from './ui/ui.js';
import { packView } from './ui/packView.js';
import { Minimap } from './ui/minimap.js';
import { showLoad, endLoad } from './ui/loading.js';
import { again, options, sound, theme } from './ui/opening.js';
import { pauseMenu } from './ui/pauseMenu.js';
import { Title } from './ui/title.js';
import { hikerMenu } from './ui/hikerMenu.js';
import { loadLook, saveLook } from './look.js';
import { Soundscape } from './sound/soundscape.js';
import { also, Doings } from './sound/doings.js';

const params = new URLSearchParams(location.search);
const islands = new Islands();
// the island to build: the one in the address (a friend's, on the way into their game), or your own, the last one you were on
const SEED = asSeed(params.get('seed')) ?? islands.home;
const ARRIVE = 'camping.arrive';          // set while the page loads again for an island picked on the title screen: straight onto it then
const arriving = !params.has('join') && sessionStorage.getItem(ARRIVE) === String(SEED);
sessionStorage.removeItem(ARRIVE);
const opt = options.values;
// Loading screen: each say() is one stage of start(); the brushstroke under the logo fills a step at a time,
// and reaches the end once the island is drawn (see settle()). The stroke itself is src/ui/loading.js.
const LOAD_STAGES = 10, LOAD_FIRST = 0.4;        // how many there are, and how much of the brushstroke is theirs: the rest is settle()'s
let loadStage = 0;
const say = (t) => {
  document.getElementById('loading-text').textContent = t;
  loadStage = Math.min(loadStage + 1, LOAD_STAGES);
  showLoad((loadStage / LOAD_STAGES) * LOAD_FIRST);
};

// ---------------------------------------------------------------- renderer and scene
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(opt.fov, innerWidth / innerHeight, 0.3, 40000);
scene.add(camera);

// Multisampling 2x: with TAA on top it measured the same as 4x in the woods (no sparkle, same error
// against a supersampled frame) and is ~1.8 ms a frame cheaper. Off saves more but lets some sparkle back.
const quality = { scale: opt.scale, shadows: opt.shadows, bloom: opt.bloom, taa: true, msaa: 2 };
// the scene into its own multisampled target (picture, depth, and the plants' motion for TAA);
// everything after works in plain half-float buffers
const scenePass = new ScenePass(scene, camera, quality.msaa);
floraUniforms.uHardAlpha.value = quality.msaa === 0 ? 1 : 0;
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, depthBuffer: false }));
composer.addPass(scenePass);
const atmosPass = new AtmospherePass(camera, scenePass, groundMap);
composer.addPass(atmosPass);
const taa = new TAAPass(camera, () => scenePass.depth, () => scenePass.motion);   // steadies leaf shimmer; before the glow, so the glow is steady too
composer.addPass(taa);
const firePass = new FirePass(camera, () => scenePass.depth, () => (taa.jittered ? taa.cleanProj : camera.projectionMatrix));
composer.addPass(firePass);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.6, 1.6);
bloom.enabled = quality.bloom;
composer.addPass(bloom);
composer.addPass(new OutputPass());
// the painted look (paint.js), the one the game starts in; Options, P, or ?look=current (once) for the plain one
const paint = new PaintPass(camera, () => scenePass.depth, () => (firePass.any ? firePass.target.texture : null), () => scenePass.motion);
paint.enabled = params.has('look') ? params.get('look') !== 'current' : opt.painted;
composer.addPass(paint);
const eyeShine = new EyeShine(camera, () => scenePass.depth, () => (taa.jittered ? taa.cleanProj : camera.projectionMatrix));
composer.addPass(eyeShine);
const look = { name: paint.enabled ? 'Painted' : 'Current' };
// the light: natural or painterly (atmosphere.js, "Painterly light"); ?light=natural for the old light
if (params.has('drama')) lighting.drama = Number(params.get('drama'));
else if (params.get('light') === 'natural') lighting.drama = 0;
function setLook(name) {
  look.name = name;
  paint.enabled = name === 'Painted';
  options.set('painted', paint.enabled, { quiet: true });       // kept for next time
  const q = new URLSearchParams(location.search);
  if (q.has('look')) { q.delete('look'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '')); }
}
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyP' || e.target instanceof HTMLInputElement) return;
  setLook(paint.enabled ? 'Current' : 'Painted');
});

/** Multisampling for the scene: 0, 2 or 4 samples. Without it the leaves cut their edges hard. */
function applyMsaa() {
  quality.msaa = Number(quality.msaa);
  scenePass.setSamples(quality.msaa);
  floraUniforms.uHardAlpha.value = quality.msaa === 0 ? 1 : 0;
  taa.reset = true;
}

function resize() {
  const w = innerWidth, h = innerHeight, s = quality.scale;
  renderer.setSize(w, h, false);
  canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
  composer.setPixelRatio(s);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- shadows: four cascades from the sun
// the sky's own light at dusk and by night, on the land but not in the water's reflections
const skylight = new THREE.HemisphereLight(0xffffff, 0x000000, 0);
scene.add(skylight);
// How far each map reaches, m. The first is kept short, so that an animal or a hiker near you gets a shadow of its own
// shape (about 4 cm a texel; CSM's own way of sharing it out ran it to 236 m, at 23 cm, and a bear cast a smudge).
const SHADE_TO = [25, 110, 400, 1400];
const BLEND = 0.12;                 // each map fades into the next over this much of the distance where they meet
const csm = new CSM({
  maxFar: SHADE_TO.at(-1), cascades: SHADE_TO.length, mode: 'custom', parent: scene, shadowMapSize: 2048,
  customSplitsCallback: (n, near, far, breaks) => { for (const to of SHADE_TO) breaks.push(to / far); },
  lightDirection: new THREE.Vector3(-1, -1, -1).normalize(), camera, lightNear: 1, lightFar: 6000, lightMargin: 500,
});
csm.fade = true;
{
  // CSM's own fade is a quarter of the depth squared: next to nothing close by, and the join would show as a line
  const own = 'margin = 0.25 * pow( closestEdge, 2.0 );', chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(own)) console.warn('CSM: its fade has changed; the joins between shadow maps may show');
  THREE.ShaderChunk.lights_fragment_begin = chunk.replace(own, `margin = ${BLEND.toFixed(3)} * closestEdge;`);
}
/** Each map as wide as its stretch of the view can ever look from the sun, the fade and a little turning included. */
csm.updateShadowBounds = function () {
  this.frustums.forEach((f, i) => {
    const { near, far } = f.vertices, sc = this.lights[i].shadow.camera;
    const w = Math.max(far[0].distanceTo(far[2]), far[0].distanceTo(near[2])) / 2 + far[0].length() * (BLEND / 2 + 0.03);
    sc.left = sc.bottom = -w; sc.right = sc.top = w;
    sc.updateProjectionMatrix();
  });
};
/** The maps are cut to the shape of the view: cut them again when that changes (the window, field of view, binoculars). */
const viewShape = { wide: 0, aspect: 0 };
function fitShadows() {
  const wide = Math.tan((camera.fov * Math.PI) / 360), was = viewShape;
  if (camera.aspect === was.aspect && wide <= was.wide && wide > was.wide * 0.85) return;
  was.wide = wide * 1.02; was.aspect = camera.aspect;
  const fov = camera.fov;
  camera.fov = (Math.atan(was.wide) * 360) / Math.PI; csm.updateFrustums();       // (with a little over, so a view slowly widening isn't refitted every frame)
  camera.fov = fov; camera.updateProjectionMatrix();
  shadowSeen.forEach((s) => s.at.set(1e9, 0, 0));
}

// CSM lines each shadow map's texels up on a grid fixed to the sun's direction, and that grid turns about the
// world's origin. As the sun moves (about 15° an hour of play), 3 km out the grid swept ~0.5 m past
// the ground every clock tick, two texels of the near map, so every shadow edge redrew its stair-steps
// at a new offset 30 times a second: flicker. Here each map's grid turns about a point of its own that
// stays on the grid and keeps within a texel of the camera, so the sun's motion slides the edges near
// you by a sliver of a texel a tick instead. (CSM.update, from three r170, but for the anchors.)
{
  const R = new THREE.Matrix4(), Ri = new THREE.Matrix4(), toLight = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  const box = new THREE.Box3(), c = new THREE.Vector3(), cam = new THREE.Vector3(), a = new THREE.Vector3();
  const lightFrustum = new CSMFrustum({ webGL: true });
  const anchors = csm.lights.map(() => null);
  const snap = (v, from, w) => from + Math.floor((v - from) / w) * w;
  csm.update = function () {
    R.lookAt(new THREE.Vector3(), this.lightDirection, up);
    Ri.copy(R).invert();
    cam.setFromMatrixPosition(this.camera.matrixWorld).applyMatrix4(Ri);
    toLight.multiplyMatrices(Ri, this.camera.matrixWorld);
    // all look from as far back toward the sun as the widest does: the same mountain shades every one of them
    this.frustums.at(-1).toSpace(toLight, lightFrustum);
    let back = -Infinity;
    for (let j = 0; j < 4; j++) back = Math.max(back, lightFrustum.vertices.near[j].z, lightFrustum.vertices.far[j].z);
    this.frustums.forEach((frustum, i) => {
      const light = this.lights[i], sc = light.shadow.camera;
      const tw = (sc.right - sc.left) / this.shadowMapSize, th = (sc.top - sc.bottom) / this.shadowMapSize;
      // the anchor, in the sun's frame: stepped a whole number of texels toward the camera (so the grid
      // doesn't shift), and slid freely along the sun's rays (which doesn't move the grid either)
      if (!anchors[i]) anchors[i] = cam.clone().applyMatrix4(R);
      a.copy(anchors[i]).applyMatrix4(Ri);
      a.set(snap(cam.x, a.x, tw), snap(cam.y, a.y, th), cam.z);
      anchors[i].copy(a).applyMatrix4(R);
      frustum.toSpace(toLight, lightFrustum);
      box.makeEmpty();
      for (let j = 0; j < 4; j++) { box.expandByPoint(lightFrustum.vertices.near[j]); box.expandByPoint(lightFrustum.vertices.far[j]); }
      box.getCenter(c);
      c.set(snap(c.x, a.x, tw), snap(c.y, a.y, th), back + this.lightMargin).applyMatrix4(R);
      light.position.copy(c);
      light.target.position.copy(c).add(this.lightDirection);
    });
  };
}
function setShadows(on) {
  quality.shadows = on;
  renderer.shadowMap.enabled = on;
  csm.lights.forEach((l) => { l.castShadow = on; });
  scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
}
if (!quality.shadows) setShadows(false);

// The far shadow maps hold most of the scenery yet barely change from frame to frame, so they are
// redrawn in turns: the nearest every frame, the next every 3rd, the two far ones every 6th (never two
// of these at once). A map not redrawn keeps the matrix it was drawn with, so its shadows stay put. Turning or
// moving far enough to see past a map's edge redraws it at once.
const shadowTurns = { on: true, every: [1, 3, 6, 6], phase: [0, 0, 1, 4], slack: [0, 2, 8, 25], frame: 0 };
const shadowSeen = csm.lights.map((l) => { l.shadow.autoUpdate = false; return { at: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(), sun: new THREE.Vector3() }; });
function updateShadows() {
  fitShadows();
  csm.update();
  if (caveView.sealed) { shadowSeen.forEach((s) => s.at.set(1e9, 0, 0)); return; }       // no sun; all of them again on the way out
  const T = shadowTurns, f = T.frame++;
  csm.lights.forEach((l, i) => {
    const was = shadowSeen[i];
    const due = !T.on || f % T.every[i] === T.phase[i]
      || was.at.distanceTo(camera.position) > T.slack[i] || was.q.angleTo(camera.quaternion) > 0.06 || was.sun.angleTo(csm.lightDirection) > 0.004;
    if (!due) return;
    l.shadow.needsUpdate = true;
    was.at.copy(camera.position); was.q.copy(camera.quaternion); was.sun.copy(csm.lightDirection);
  });
}
/** Give a material the cascaded shadows and the light of campfires, keeping its own shader changes. */
function shadowed(mat) {
  const mine = mat.onBeforeCompile;
  csm.setupMaterial(mat);
  const theirs = mat.onBeforeCompile;
  mat.onBeforeCompile = function (s, r) { theirs.call(this, s, r); mine.call(this, s, r); takeFirelight(s); };
}

// ---------------------------------------------------------------- the world
const island = createIsland(SEED);
const pool = new WorkerPool(SEED);
const env = new SkyEnvironment(renderer);
const weather = new Weather(SEED, renderer);
const rainfall = new Rainfall(camera, () => scenePass.depth, () => (taa.jittered ? taa.cleanProj : camera.projectionMatrix));      // over the finished picture, or the brush would wipe it out
const ocean = new Ocean(scene);
let terrain, flora, waterfalls;

const asked = params.get('weather');
const state = {
  hour: Number(params.get('hour') ?? 16.5),
  timeRuns: true,
  dayMinutes: 24,                 // a whole day and night: one in-game hour is a minute
  day: 0,                         // days gone by since the island began: the weather's clock runs on through them
  weather: Object.hasOwn(PRESETS, asked) ? asked : NATURAL,   // natural, or a preset forced from the panel
  wx: 0,                          // h the weather has been brought on ahead of the clock, from the panel
};
weather.set(state.weather);
/** The weather's clock: game hours since the island began, how far the sky's clock is behind it, and hours a second. */
const weatherClock = () => ({ t: state.day * 24 + state.hour + state.wx, shift: state.wx, rate: state.timeRuns && started ? 24 / (state.dayMinutes * 60) : 0 });

const ground = new Ground(island, FALL);       // the ground as it's drawn: what feet stand on
let caves = null, caveView = null;             // the island's caves, once they're planned (world/caves.js), and what they look like
/** How high the ground is at (x, z): for someone whose feet are about y, if that's given, since they may be in a cave. */
const groundAt = Object.assign((x, z, y) => (caves && y !== undefined ? groundAt.by(y)(x, z) : ground.height(x, z)), { by: (y) => (caves ? groundFor(caves, ground, y, flora?.ledges) : null) });
const caving = new Caving(ground), myGround = Object.assign((x, z) => caving.height(x, z), { water: (x, z) => caving.water(x, z), rock: (x, y, z) => caves.solid(x, y, z) });       // …and for you
const controls = new Controls(camera, canvas, myGround);
controls.ground = ground; controls.cave = caving;
controls.sens = opt.sens; controls.invert = opt.invert;
const ui = new UI({ canvas, onPause: (on) => controls.pause(on) });

// ---------------------------------------------------------------- options (src/ui/options.js): each made so here
options.apply = (k, v) => {
  if (k === 'painted') setLook(v ? 'Painted' : 'Current');
  else if (k === 'scale') { quality.scale = v; resize(); }
  else if (k === 'shadows') setShadows(v);
  else if (k === 'bloom') { quality.bloom = v; bloom.enabled = v; }
  else if (k === 'fov') { camera.fov = v; camera.updateProjectionMatrix(); if (rideHands) rideHands.fov = v; taa.reset = true; }
  else if (k === 'sens') controls.sens = v;
  else if (k === 'invert') controls.invert = v;
  else if (k === 'sound') sound.setOn(v);
  else if (k === 'volume') sound.setVolume(v);
};
const optionsMenu = options.menu(ui, { startOver: () => over.show({ back: optionsMenu }), island: () => ({ off: !!away || !saves.on, says: away ? 'You’re on a friend’s island. Yours is saved as you left it.' : saves.on ? 'Your camp and pack are saved in this browser as you play.' : 'Not being saved: Brushwood is open in another tab.' }) });

// what you carry, and what lies about to be picked up
const pack = new Pack();
const onFoot = () => (controls.climbing ? 'climb' : controls.swimming ? 'swim' : controls.mode);
const people = () => [camera.position, ...[...net.players.values()].filter((p) => !p.me && p.track.length).map((p) => p.track[p.track.length - 1])];
/** The line to the host for one part of the game: its messages go out marked with its name (see `parts`). */
const lineFor = (part) => ({ request: (m) => net.request({ in: part, m }), event: (m, to) => net.event({ in: part, m }, to) });
const loose = new Loose({ island, pack, people, caves: () => caves, net: lineFor('ground') });
/** A long random name this browser goes by, so a host knows whose tent is whose when someone comes back. */
const playerKey = localStorage.getItem('camping.key') ?? [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');      // (randomUUID isn't there over plain http)
localStorage.setItem('camping.key', playerKey);
const tents = new Tents({
  island, net: lineFor('tents'), me: () => net.myId ?? 'host', fires: () => outFires(), vehicles: () => vehicles.spots(),
  nameOf: (id) => net.players.get(id)?.name, keyOf: (id) => (id === 'host' ? playerKey : net.players.get(id)?.key ?? null),
});
/** The fires out on the land: those in caves are in nobody's way up there. */
const outFires = () => [...fires.all.values()].filter((f) => !f.cave);
const fires = new Fires({ island, pack, people, caves: () => caves, net: lineFor('fires'), nearTent: (x, z) => tents.nearFire(x, z), vehicles: () => vehicles.spots(), spill: (item, n) => loose.net.request({ t: 'drop', item, n, ...loose.spot() }) });
const cooking = new Cooking({ fires, pack, net: lineFor('cooking'), spill: (item, n) => loose.net.request({ t: 'drop', item, n, ...loose.spot() }) });
const felling = new Felling({ island, people, net: lineFor('trees'), fires: () => [...outFires(), ...tents.spots()], lay: (item, x, z, rot) => loose.answer('host', { t: 'drop', item, n: 1, x, z, rot }) });
sea.swell = swell; sea.level = seaLevel; sea.time = () => atmos.uTime.value;
controls.swim = new Swim(island, myGround);
const lastOf = (id) => net.players.get(id)?.track.at(-1);
const vehicles = new Vehicles({
  island, net: lineFor('vehicles'), me: () => net.myId ?? 'host', nameOf: (id) => net.players.get(id)?.name, here: (id) => id === 'host' || net.players.has(id),
  driverAt: (id, kind) => { const s = lastOf(id); return s && modeName(s.mode) === kind ? s : null; }, others: () => [...outFires(), ...tents.spots()],
});
const bigfoot = new Bigfoot({
  island, net: lineFor('bigfoot'), ready: () => bigfootView.ready,
  people: () => {
    const p = camera.position, all = [{ id: 'host', x: p.x, y: p.y, z: p.z, yaw: controls.yaw, mode: caving.inside ? 'cave' : rideHands?.mode ?? (controls.held ? 'tent' : onFoot()), glass: !!glass?.on }];       // (nobody in a cave can be seen from the woods)
    for (const o of net.players.values()) { const s = !o.me && o.track.at(-1); if (s) all.push({ id: o.id, x: s.x, y: s.y + 1.7, z: s.z, yaw: s.yaw, mode: caves?.inside(s.x, s.y, s.z) ? 'cave' : modeName(s.mode), glass: !!s.glass }); }
    return all;
  },
  camps: () => [...outFires().filter((f) => f.lit).map((f) => ({ x: f.x, z: f.z, fire: true })), ...[...tents.all.values()].map((t) => ({ x: t.x, z: t.z, fire: false }))],
  clear: () => [...outFires(), ...tents.spots(), ...vehicles.all.values()],
  dark: () => atmos.uNight.value > 0.5,
});
const NIGHT = nightHours();
const clockText = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const ufo = new Ufo({
  island, net: lineFor('ufo'), bigfoot, people: () => bigfoot.people(), ready: () => ufoView.ready,
  // full night, from 19:53 to 4:07 (atmosphere.js); by the clock and the forecast rather than what's drawn, for a host in the background
  night: () => {
    const h = (state.hour - NIGHT.start + 24) % 24, w = weather.forecast(weatherClock()), hour = state.timeRuns ? (state.dayMinutes * 60) / 24 : Infinity;
    return { dark: h < NIGHT.length && w.cloud < 0.6 && w.fog < 0.05, left: (NIGHT.length - h) * hour, long: NIGHT.length * hour };
  },
});
const withLights = () => bigfoot.people().map((p) => ({ ...p, light: p.id === 'host' ? flashlights?.aim() ?? null : lastOf(p.id)?.light ?? null }));      // everyone, and where their flashlights point
const deer = new Deer({
  island, beast, net: lineFor('deer'), hour: () => state.hour, people: withLights,
  blocks: () => [...outFires().map((f) => ({ x: f.x, z: f.z, r: 1.6 })), ...tents.spots().map((t) => ({ ...t, r: 1.5 })), ...[...vehicles.all.values()].map((v) => ({ x: v.x, z: v.z, r: 1.7 }))],
  others: () => (bigfoot.at ? [bigfoot.at] : []),
  rough: () => weather.now.rain > 0.6, dark: () => (state.hour - NIGHT.start + 24) % 24 < NIGHT.length,
});
const birdlife = {                                                                // what all the birds go by
  island, people: () => bigfoot.people(), hour: () => state.hour,
  dark: () => state.hour < 5.4 || state.hour > 18.8,                             // they go to roost with the sun, and are up with it
  rough: () => weather.now.rain > 0.55 || weather.now.wind > 2.3 || weather.now.fog * 40 > 0.75,
  fair: () => THREE.MathUtils.clamp(1.15 - Math.abs(state.hour - 12.5) / 8, 0, 1) * (1 - 0.5 * weather.now.cloud),
  wind: () => { const w = atmos.uWindDir.value, k = 3 * weather.now.wind; return [w.x * k, w.y * k]; },
  standing: (id) => !felling.down.has(id),
};
const eagles = new Eagles({ ...birdlife, net: lineFor('eagles') });
const ravens = new Ravens({ ...birdlife, net: lineFor('ravens'), beast, finds: () => bears.finds(), camps: () => bigfoot.camps() });
const gulls = new Gulls({ ...birdlife, net: lineFor('gulls') });
const inTheWay = () => [...outFires().map((f) => ({ x: f.x, z: f.z, r: 1.4 })), ...tents.spots().map((t) => ({ x: t.x, z: t.z, r: 1.7 })), ...[...vehicles.all.values()].map((v) => ({ x: v.x, z: v.z, r: 1.7 }))];
/** The brown bear, for those who mind him, or null (bears.js). */
function beast() { return bears.beast(); }
/** Where the orcas are, for those who fear them (dread.js). */
function dread() { return orcas.pod ? orcas.pod.whales.map(orcaAt) : []; }
const seals = new Seals({
  island, dread, beast, net: lineFor('seals'), people: () => bigfoot.people(), hour: () => state.hour, blocks: inTheWay,
  others: () => (bigfoot.at ? [bigfoot.at] : []), rough: () => weather.now.rain > 0.75 || weather.now.wind > 2.3,
});
const [thrushes, wrens, chickadees] = [['thrushes', Thrushes], ['wrens', Wrens], ['chickadees', Chickadees]].map(([name, Kind]) => new Kind({ ...birdlife, net: lineFor(name), blocks: inTheWay }));
const squirrels = new Squirrels({ ...birdlife, net: lineFor('squirrels'), beast, blocks: inTheWay });
const owls = new Owls({ ...birdlife, net: lineFor('owls'), people: withLights });
const [loons, harlequins, goldeneyes] = [['loons', Loons], ['harlequins', Harlequins], ['goldeneyes', Goldeneyes]].map(([name, Kind]) => new Kind({ ...birdlife, net: lineFor(name) }));
const herons = new Herons({ ...birdlife, net: lineFor('herons'), day: () => state.day });
const grouse = new Grouse({ ...birdlife, net: lineFor('grouse') });
const otters = new Otters({ ...birdlife, net: lineFor('otters'), day: () => state.day, blocks: inTheWay, others: () => (bigfoot.at ? [bigfoot.at] : []), rough: () => weather.now.rain > 0.75 || weather.now.wind > 2.6 });
const minks = new Minks({ ...birdlife, net: lineFor('minks'), day: () => state.day, blocks: inTheWay, others: () => (bigfoot.at ? [bigfoot.at] : []), rough: () => weather.now.rain > 0.75 || weather.now.wind > 2.6 });
const seaOtters = new SeaOtters({ ...birdlife, dread, net: lineFor('seaOtters'), day: () => state.day, blocks: inTheWay, others: () => (bigfoot.at ? [bigfoot.at] : []), rough: () => weather.now.rain > 0.75 || weather.now.wind > 2.6 });
const seaLions = new SeaLions({ island, dread, net: lineFor('seaLions'), people: () => bigfoot.people(), hour: () => state.hour, blocks: inTheWay, others: () => (bigfoot.at ? [bigfoot.at] : []), rough: () => weather.now.rain > 0.85 || weather.now.wind > 2.8 });
const herring = new HerringSpawn({ island, net: lineFor('herring'), now: () => state.day * 24 + state.hour, find: () => pool.run({ type: 'spawn' }, -5) });
const crowd = new HerringCrowd({ island, spawn: herring, net: lineFor('crowd'), people: () => bigfoot.people(), beast, time: () => net.renderTime(), hour: () => state.hour, rough: () => clamp01(Math.max((weather.now.wind - 2.3) / 0.6, (weather.now.rain - 0.8) / 0.3)) });
function clamp01(v) { return Math.min(Math.max(v, 0), 1); }
const humpbacks = new Humpbacks({ island, net: lineFor('humpbacks'), people: () => bigfoot.people(), hour: () => state.hour, day: () => state.day, kept: () => !!orcas.pod || herring.gathered, rough: () => weather.now.rain > 0.85 || weather.now.wind > 2.8 });
const orcas = new Orcas({ island, net: lineFor('orcas'), people: () => bigfoot.people(), hour: () => state.hour, day: () => state.day, kept: () => !!humpbacks.pod || humpbacks.today() || herring.gathered, rough: () => weather.now.rain > 0.85 || weather.now.wind > 2.8 });          // (never on a day with humpbacks)
const bears = new Bears({                                                          // (only ever one)
  island, net: lineFor('bears'), people: () => bigfoot.people(), hour: () => state.hour, day: () => state.day, blocks: inTheWay, wind: birdlife.wind,
  others: () => (bigfoot.at ? [bigfoot.at] : []), rough: () => weather.now.rain > 0.75 || weather.now.wind > 2.6,
});
const goats = new Goats({
  ...birdlife, net: lineFor('goats'), ground, blocks: inTheWay, others: () => (bigfoot.at ? [bigfoot.at] : []), rough: () => weather.now.rain > 0.75 || weather.now.wind > 2.6,
  kit: () => flora?.ledges?.kit ?? null, map: (i, j, now) => pool.run({ type: 'crags', i, j, kit: flora.ledges.kit }, now ? -20 : 6).then((r) => r?.made ?? null),       // (a second's work for one of the workers)
});
const songbirds = [thrushes, wrens, chickadees], waterbirds = [loons, harlequins, goldeneyes], birds = [eagles, ravens, gulls, ...songbirds, squirrels, owls, ...waterbirds, herons, grouse, otters, minks, seaOtters, goats];          // (the squirrels, both kinds of otter, minks and goats go by the same rules)
const sleep = new Sleep({
  net: lineFor('sleep'), me: () => net.myId ?? 'host', here: () => (net.role === 'solo' ? ['host'] : [...net.players.keys()]),
  bed: (id) => [...tents.all.values()].some((t) => t.owner === id && isUp(t)), pass: (hours) => letPass(hours),
});
const parts = { ground: loose, fires, cooking, trees: felling, tents, sleep, vehicles, bigfoot, deer, seals, eagles, ravens, gulls, thrushes, wrens, chickadees, squirrels, owls, loons, harlequins, goldeneyes, herons, grouse, otters, minks, seaOtters, seaLions, goats, humpbacks, orcas, bears, herring, crowd, ufo };     // everything the host decides about: answer, apply, snapshot, restore, save, load
const looseView = new LooseView(scene, pool, loose);
const fireView = new CampfireView(scene, fires, island);
const tentView = new TentView(scene, tents, island, shadowed);
/** Where a friend driving one is drawn just now, or null if they aren't driving one of this kind. */
const driverNow = (id, kind) => { const p = net.players.get(id), s = p && Net.sample(p.track, net.renderTime()); return s && modeName(s.mode) === kind ? s : null; };
const colorOf = (id) => net.players.get(id)?.color ?? (id === 'host' ? net.look.color : COLORS[0]);
const atvView = new AtvView(scene, vehicles, island, shadowed, {
  riderNow: (id) => driverNow(id, 'atv'), color: colorOf, seat: (id) => avatars?.seat(id),
  mine: () => (rideHands?.atv.drive ? { atv: rideHands.atv.on, drive: rideHands.atv.drive } : null),
});
const boatView = new BoatView(scene, vehicles, island, shadowed, {
  driverNow: (id) => driverNow(id, 'boat'), color: colorOf, seat: (id) => avatars?.seat(id), me: () => net.myId ?? 'host',
  turn: (id) => { const f = avatars?.figures.get(id); return f?.rod?.yaw ?? f?.glass?.[0] ?? null; },
  mine: () => (rideHands?.boat.float ? { boat: rideHands.boat.on, float: rideHands.boat.float } : null),
});
const canoeView = new CanoeView(scene, vehicles, island, shadowed, {
  driverNow: (id) => driverNow(id, 'canoe'), color: colorOf, seat: (id) => avatars?.seat(id), me: () => net.myId ?? 'host',
  turn: (id) => { const f = avatars?.figures.get(id); return f?.rod?.yaw ?? f?.glass?.[0] ?? null; },
  mine: () => (rideHands?.canoe.float ? { boat: rideHands.canoe.on, float: rideHands.canoe.float } : null),
  mate: (id) => { const f = avatars?.figures.get(id); return f ? { fig: f.fig, oars: f.oars, busy: !!(f.rod || f.glass) } : null; },
  own: () => (rideHands?.canoe.seated ? rideHands.canoe : null), kit: () => avatars.kit, compile: (root) => compile(root),
});
/** Is whoever is driving a boat fishing instead? Then its motor is off, and a friend on a bench may take the helm. */
vehicles.idle = (id) => (id === vehicles.me() ? !!fishing?.out : !!avatars?.figures.get(id)?.rod);
/** Have the shaders of something still to come made ready in the background, just as the scene will ask for them. */
const compile = (root) => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(scenePass.target); const done = renderer.compileAsync(root, camera, scene); renderer.setRenderTarget(was); return done; };
const bigfootView = new BigfootView(scene, bigfoot, island, shadowed, {
  boulders: () => flora?.rocks,
  compile,
});
const deerView = new DeerView(scene, (x, z) => ground.height(x, z), shadowed, {
  compile, lamps: () => [...atvView.lamps, ...(flashlights?.lamps ?? [])],
  people: () => [...(controls.mode === 'fly' ? [] : [camera.position]), ...[...(avatars?.figures.values() ?? [])].map((f) => f.root.position)],
});
const birdsight = {
  compile,
  people: () => [...(controls.mode === 'fly' ? [] : [camera.position]), ...[...(avatars?.figures.values() ?? [])].map((f) => ({ x: f.root.position.x, y: f.root.position.y + 1.6, z: f.root.position.z }))],
  water: (x, z) => { const s = island.sample(x, z); return s.h < 0 && !(s.water.depth > 0) ? seaLevel(x, z, s.h) : 0; },
  splash: (x, y, z, hard, fx, fz) => { fishingView?.splash(x, y, z, hard); swimView?.spray.throw(x, y, z, Math.round(46 * hard), 1.2 + 1.4 * hard, fx * 3.2, fz * 3.2); },

};
const seaLionView = new SeaLionView(scene, (x, z) => ground.height(x, z), shadowed, { ...birdsight, lamps: () => [...atvView.lamps, ...(flashlights?.lamps ?? [])] });
const humpbackView = new HumpbackView(scene, shadowed, { ...birdsight, wind: () => weather.now.wind });
const bearView = new BearView(scene, (x, z) => ground.height(x, z), shadowed, { ...birdsight, lamps: () => [...atvView.lamps, ...(flashlights?.lamps ?? [])], lying: () => bears.lying(net.role === 'client') });
const orcaView = new OrcaView(scene, shadowed, { ...birdsight, sea: humpbackView.sea });
const sealView = new SealView(scene, (x, z) => ground.height(x, z), shadowed, { ...birdsight, lamps: () => [...atvView.lamps, ...(flashlights?.lamps ?? [])] });
const [eagleView, ravenView, gullView] = [EagleView, RavenView, GullView].map((View) => new View(scene, (x, z) => ground.height(x, z), shadowed, birdsight));
const [thrushView, wrenView, chickadeeView] = ['thrush', 'wren', 'chickadee'].map((kind) => new SongbirdView(kind, island, scene, (x, z) => ground.height(x, z), shadowed, birdsight));
const squirrelView = new SquirrelView(squirrels, scene, (x, z) => ground.height(x, z), shadowed, birdsight);
const owlView = new OwlView(island, scene, (x, z) => ground.height(x, z), shadowed, { ...birdsight, lamps: () => [...atvView.lamps, ...(flashlights?.lamps ?? [])] });
const [loonView, harlequinView, goldeneyeView] = ['loon', 'harlequin', 'goldeneye'].map((kind) => new WaterbirdView(kind, island, scene, (x, z) => ground.height(x, z), shadowed, birdsight));
const heronView = new HeronView(island, scene, (x, z) => ground.height(x, z), shadowed, birdsight);
const grouseView = new GrouseView(island, scene, (x, z) => ground.height(x, z), shadowed, birdsight);
const otterView = new OtterView(otters, scene, (x, z) => ground.height(x, z), shadowed, { ...birdsight, lamps: () => [...atvView.lamps, ...(flashlights?.lamps ?? [])] });
const minkView = new MinkView(minks, scene, (x, z) => ground.height(x, z), shadowed, { ...birdsight, lamps: () => [...atvView.lamps, ...(flashlights?.lamps ?? [])] });
const seaOtterView = new SeaOtterView(seaOtters, scene, (x, z) => ground.height(x, z), shadowed, { ...birdsight, lamps: () => [...atvView.lamps, ...(flashlights?.lamps ?? [])] });
const goatView = new GoatView(scene, (x, z, y) => Math.max(ground.height(x, z), flora?.ledges?.top(x, z, y) ?? -Infinity), shadowed, { ...birdsight, lamps: () => [...atvView.lamps, ...(flashlights?.lamps ?? [])] });
const birdViews = [[eagleView, eagles], [ravenView, ravens], [gullView, gulls], [thrushView, thrushes], [wrenView, wrens], [chickadeeView, chickadees], [squirrelView, squirrels], [owlView, owls], [loonView, loons], [harlequinView, harlequins], [goldeneyeView, goldeneyes], [heronView, herons], [grouseView, grouse], [otterView, otters], [minkView, minks], [seaOtterView, seaOtters], [goatView, goats]];
const herringView = new HerringView(scene, island, herring, { ground: (x, z) => ground.height(x, z), level: seaLevel, shadowed });
humpbackView.kind = { ...humpbackView.kind, acts: [...humpbackView.kind.acts, 'lunge'], long: { ...humpbackView.kind.long, lunge: LUNGE } };      // (up through the herring: only here)
let gathered = null;                      // who is at the herring just now, by kind
const ufoView = new UfoView(scene, ufo, shadowed, compile);
const ufoPass = new UfoPass(camera, ufo, ufoView, () => scenePass.depth, () => (taa.jittered ? taa.cleanProj : camera.projectionMatrix));
composer.insertPass(ufoPass, composer.passes.indexOf(firePass) + 1);
firePass.view = fireView;
const soundscape = new Soundscape({ engine: sound, island, camera, weather, fires: fireView, wind: () => atmos.uWindDir.value, indoors: () => !!tentHands?.inside, deep: () => caveView?.dark ?? 0, spawn: () => (gathered && crowd.out ? { gulls: crowd.out.gulls, up: crowd.out.up, shoals: herring.shoals(net.renderTime()), here: herring.thick(camera.position.x, camera.position.z, net.renderTime()), crowd: herring.state?.crowd ?? 0 } : null) });
let fireShadows;
let swimView, flashlights;
let glass, hands, axe, snagView, tentHands, rideHands, doings, fishing, fishingView, cookView, cook;

async function start() {
  say('Loading textures made in Blender…');
  const [alb, dat] = await Promise.all([loadLayerArray(LAYERS, '_albedo.png', true), loadLayerArray(LAYERS, '_data.png', false)]);
  terrainUniforms.tAlb.value = alb;
  terrainUniforms.tDat.value = dat;
  const waterN = await new THREE.TextureLoader().loadAsync('assets/textures/water_normal.png');
  waterN.wrapS = waterN.wrapT = THREE.RepeatWrapping;
  waterN.colorSpace = THREE.NoColorSpace;
  oceanUniforms.tNormal.value = waterN;
  const deep = new THREE.DataTexture(new Float32Array([-100]), 1, 1, THREE.RedFormat, THREE.FloatType);
  deep.needsUpdate = true;
  oceanUniforms.tDepthMap.value = deep;

  say('Starting the island workers…');
  await pool.ready;
  island.useWater(pool.waterPlan);
  pool.run({ type: 'map', size: 256 }, -100).then((r) => { soundscape.waters.setMap(r.heights, r.size); ocean.setDepthMap(r.heights, r.size); setValleyMap(r.heights, r.size, HALF); });
  const digging = loadKit().then(async (kit) => ({ kit, plan: (await pool.run({ type: 'caves', kit: kitPlan(kit) }, -200)).plan }));        // the caves, while the rest loads
  digging.catch(() => {});
  ocean.pool = pool;      // for the sharper depth patch it keeps round the camera

  const mat = makeTerrainMaterial();
  shadowed(mat);
  shadowed(riverMaterial());
  terrain = new Terrain(scene, pool, mat);
  terrain.setFalls(island.waterPlan.falls, island);
  const falls = new Waterfalls(scene, island);
  shadowed(falls.material);
  waterfalls = falls;

  say('Loading trees, rocks and grass made in Blender…');
  flora = new Flora(scene, pool);
  await flora.load();
  controls.ledges = caving.ledges = flora.ledges;
  for (const sp of flora.species) { shadowed(sp.bark.material); shadowed(sp.foliage.material); shadowed(sp.imp.material); }
  shadowed(flora.rocks[0].material);
  shadowed(flora.grass.material);
  flora.brushMaterials.forEach(shadowed);
  snagView = new SnagView(scene, flora, felling, island);
  await snagView.load();
  snagView.materials.forEach(shadowed);
  const topple = felling.onFelled;
  felling.onFelled = (t, e) => { topple(t, e); if (net.role !== 'client') { bigfoot.felled(t); deer.startle(t.x, t.z, 160); seals.startle(t.x, t.z, 130); seaLions.startle(t.x, t.z, 130); eagles.startle(t.x, t.z, 55); ravens.startle(t.x, t.z, 70); gulls.startle(t.x, t.z, 90); for (const b of songbirds) b.startle(t.x, t.z, 35); squirrels.startle(t.x, t.z, 40); owls.startle(t.x, t.z, 60); for (const b of waterbirds) b.startle(t.x, t.z, 80); herons.startle(t.x, t.z, 110); grouse.startle(t.x, t.z, 45); otters.startle(t.x, t.z, 110); minks.startle(t.x, t.z, 70); seaOtters.startle(t.x, t.z, 130); goats.startle(t.x, t.z, 170); bears.startle(t.x, t.z, 280); } };
  shadowed(flora.tallMaterial);

  say('Loading the hikers made in Blender…');
  avatars = new Avatars(scene, camera, shadowed);
  await avatars.load();
  axe = new Axe({ camera, controls, felling, view: snagView });
  const tool = (await new GLTFLoader().loadAsync('assets/models/axe.glb')).scene;
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  shadowed(steel); shadowed(skin);
  tool.traverse((o) => { if (o.isMesh) { o.material = o.name === 'axe' ? steel : skin; o.receiveShadow = true; o.frustumCulled = false; } });
  avatars.axe = tool.getObjectByName('axe').clone();
  avatars.axe.castShadow = true;
  axe.give(tool);
  flashlights = new Flashlights({ camera, avatars, shadowed, ui, dark: () => atmos.uNight.value > 0.5 || caveView?.dark > 0.6, buried: () => started && caveView?.dark > 0.9 && !(fireView.lit[0]?.cave && fireView.lit[0].d < 25) });
  await flashlights.load();
  snagView.onStroke = (t, e) => { if (net.role !== 'client') { deer.startle(t.x, t.z, 45); seals.startle(t.x, t.z, 40); seaLions.startle(t.x, t.z, 40); eagles.startle(t.x, t.z, 12); ravens.startle(t.x, t.z, 14); gulls.startle(t.x, t.z, 25); for (const b of songbirds) b.startle(t.x, t.z, 9); squirrels.startle(t.x, t.z, 9); owls.startle(t.x, t.z, 13); for (const b of waterbirds) b.startle(t.x, t.z, 22); herons.startle(t.x, t.z, 32); grouse.startle(t.x, t.z, 12); otters.startle(t.x, t.z, 34); minks.startle(t.x, t.z, 20); seaOtters.startle(t.x, t.z, 40); goats.startle(t.x, t.z, 48); bears.startle(t.x, t.z, 130); } if (net.players.get(e.by) && !net.players.get(e.by).me) avatars.chop(e.by); };

  await looseView.load();
  shadowed(looseView.material);
  say('Laying the campfire made in Blender…');
  await fireView.load();
  shadowed(fireView.material);
  shadowed(fireView.ghostMaterial);
  cookView = new CookingView({ scene, camera, cooking, fires: fireView, avatars, ground: groundAt, shadowed, me: () => net.myId ?? 'host' });
  await cookView.load();
  say('Packing the tent made in Blender…');
  await tentView.load();
  say('Fueling the ATV made in Blender…');
  await atvView.load();
  say('Launching the boat made in Blender…');
  await Promise.all([boatView.load(), canoeView.load()]);
  avatars.afloat = (x, z, y) => { const w = waterAt(island, x, z, {}, groundAt.by(y)); return Math.max(w.ground, w.level - SINK); };
  avatars.ground = groundAt;
  swimView = new SwimView({ scene, camera, controls, island, avatars, shadowed, compile, ui });
  swimView.ground = groundAt;
  await swimView.load(net.look);
  const water = fishingWater(island, myGround, (x, z) => herring.thick(x, z, net.renderTime()));
  fishingView = new FishingView({ scene, camera, island, avatars, net, shadowed, spray: swimView.spray, water, ui, clock: () => ({ t: weatherClock().t, hour: state.hour }) });
  await fishingView.load();
  fishingView.onCatch = (p, kind, kg) => ui.toast(`${p.name} caught ${FISH[kind].a}: ${sizeWords(kind, kg)}.`, { time: 5000 });
  dress();
  avatars.riding = (id) => { const s = vehicles.seatOf(id); return !s ? null : s.v.kind !== 'boat' ? s.v.kind : s.seat ? 'bench' : 'helm'; };
  fireShadows = new FireShadows(renderer, fireView.stones, flora, () => [...[...avatars.figures.values()].map((f) => f.root), ...tentView.casters(), ...atvView.casters(), ...boatView.casters(), ...canoeView.casters(), ...bigfootView.casters(), ...bearView.casters(), ...deerView.casters(), ...sealView.casters(), ...seaLionView.casters(), ...birdViews.flatMap(([v]) => v.casters()), ...cookView.casters()], snagView);
  // plants and loose wood make way for a fire, and for a tent
  let pitched = [];
  const bare = () => looseView.clear([...fires.all.values(), ...pitched]);
  fireView.onMoved = () => { flora.clear('fires', outFires()); bare(); };
  tentView.onMoved = (all) => { pitched = tents.spots(all); flora.clear('tents', pitched); bare(); };
  tentView.bodies = () => [...(tentHands.inside ? [camera.position] : []), ...[...avatars.figures.values()].map((f) => f.root.position)];
  cook = new CookHands({ camera, controls, cooking, view: cookView, pack, ui, names: (id) => net.players.get(id)?.name, me: () => net.myId ?? 'host', hour: () => state.hour });
  const fire = new FireHands({ camera, controls, fires, view: fireView, pack, ui, island, flora, snags: snagView, cook });
  tentHands = new TentHands({ camera, controls, tents, sleep, view: tentView, ui, island, axe });
  const ready = cooking.onReady;
  cooking.onReady = (c) => { if (!sleep.asleep) ready(c); };       // (it may well be black by the time they wake)
  eyes = sleepView({ sleep, ui, doze: DOZE, now: () => clockText(state.hour) });
  tentView.abed = (t) => (tentHands.inside === t ? tentHands.lying : t.owner !== null && sleep.ids.has(t.owner));
  avatars.bedOf = (id) => { const t = [...tents.all.values()].find((o) => o.owner === id); return t ? tents.frame(t) : null; };
  tentView.onEvent = (e, t) => { tentHands.heard(e, t); if (e.t === 'hit' && STEPS[e.step].kind !== 'pole' && net.players.get(e.by) && !net.players.get(e.by).me) avatars.chop(e.by); };
  tentView.onSync = () => { if (ui.open === tentHands.menu) tentHands.menu.refresh(); };
  rideHands = new Rides({ camera, controls, vehicles, views: { atv: atvView, boat: boatView, canoe: canoeView }, mate: (id) => avatars.figures.get(id)?.oars ?? null, ui, island, going: () => 1 - 0.18 * weather.now.wet - 0.35 * weather.now.snowCover });
  vehicles.onEvent = (e, a) => rideHands.heard(e, a);
  logView({ ui, log, pool, seed: SEED });
  fishing = new FishingHands({
    log,    camera, canvas, controls, view: fishingView, water, pack, ui, axe, fire, cook, tent: tentHands, ride: rideHands, waiting: () => hands.waiting(),
    day: () => { const w = weather.now; if (caving.inside) return { hour: 9, cloud: 1 }; return { hour: state.hour, cloud: w.cloud, rain: w.rain, fog: Math.min(w.fog * 40, 1), wind: w.wind }; },
  });
  glass = tentHands.glass = new Binoculars({ camera, canvas, controls, ui, axe, rod: fishing, fire, tent: tentHands, ride: rideHands, cook, cut: () => { taa.reset = true; } });
  rideHands.canoe.glass = glass;
  avatars.glasses = await glass.load(shadowed);
  dress();
  hands = new Interact({ camera, canvas, controls, loose, view: looseView, pack, ui, island, fire, cook, axe, tent: tentHands, ride: rideHands, rod: fishing, glass, joining: () => net.joining });
  const inTheWay = { flora, snags: snagView, felling, fires, island, boulders: flora.rocks.map((r) => outline(r.geometry)) }, walls = () => [...TentHands.walls(tents), ...Rides.walls(vehicles), ...(caves?.walls() ?? [])];
  controls.solids = new Solids({ ...inTheWay, walls: () => [...walls(), bigfoot.body] });
  bigfoot.solids = new Solids({ ...inTheWay, walls });
  packView({ ui, pack, drop: (slot, n) => hands.drop(slot, n) });

  say('Finding viewpoints…');
  const dug = await digging, mouths = dug.plan.map((c) => c.site);
  pool.tell({ type: 'mouths', mouths }); island.mouths = mouths;                    // nothing grows there
  caves = caving.caves = new Caves(dug.kit, dug.plan, ground);
  caveView = fireView.caves = fireShadows.caves = new CaveView(scene, caves, shadowed);
  views = findViewpoints(island, caves);
  await comeBack();
  buildPanel();
  listenToNet();
  doings = new Doings({ engine: sound, scape: soundscape, island, ground: groundAt, weather, controls, avatars, net, ui, pack, loose, fires, cooking, cookView, felling, snags: snagView, tents: tentView, sleep, swimView, steps: STEPS, vehicles, rides: rideHands, atvView, boatView, canoeView, bigfoot, bigfootView, deer, deerView, seals, sealView, eagles, eagleView, ravenView, gullView, thrushView, wrenView, chickadeeView, squirrelView, owlView, loonView, harlequinView, goldeneyeView, heronView, grouseView, otterView, minkView, seaOtterView, seaLionView, humpbackView, orcaView, goatView, bearView, ufo, ufoView, fishing, fishingView, glass });
  also(fishingView, 'onEvent', (who, what, x, y, z) => { if (what === 'landed' && net.role !== 'client' && island.height(x, z) < 0.6) gulls.lure(x, z); });       // a fish: gulls come to see
  // off to the side, while the rest of the island comes in; the title screen waits for them (settle())
  const fetched = (v) => v.load().catch((e) => { console.error(`${v.constructor.name}:`, e); lost.add(v); });
  for (const v of [deerView, sealView, seaLionView, humpbackView, orcaView, bearView]) fetched(v);
  birdViews.reduce((p, [v]) => p.then(() => fetched(v)), Promise.resolve()).then(() => { for (const v of [bigfootView, ufoView]) if (v.state === 'away') fetched(v); });       // (those two rarely come, but when they do there's no time to lose)
  sound.load().catch(() => {});
  say('Raising the island…');
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- keeping it all for next time
const CLOCK = 2;                          // 2: the clock runs from the start, 24 min a day; saves from before keep only their hour
const worldNow = () => ({ hour: state.hour, timeRuns: state.timeRuns, dayMinutes: state.dayMinutes, weather: state.weather, day: state.day, wx: state.wx, clock: CLOCK });
function setWorld(w) {
  state.hour = w.hour; state.timeRuns = w.timeRuns; state.dayMinutes = w.dayMinutes;
  state.day = Number.isFinite(w.day) ? w.day : 0;
  state.wx = Number.isFinite(w.wx) ? w.wx : 0;
  const name = Object.hasOwn(PRESETS, w.weather) ? w.weather : NATURAL;
  if (name !== state.weather) { state.weather = name; weather.set(name); }
  lightDirty = true;
}
let away = null;                          // while you're in someone else's game: { world, me }, your own island's time and weather, and where you were
const news = [];                          // what there is to say once the loading screen has gone
const tell = (text) => { if (started) ui.toast(text, { time: 7000 }); else news.push(text); };
const log = new Logbook({ now: () => {
  const c = camera.position, near = [...(avatars?.figures ?? [])].filter(([, f]) => f.root.position.distanceTo(c) < 40).map(([id]) => net.players.get(id)?.name).filter(Boolean);
  return { seed: SEED, day: state.day, hour: state.hour, friends: near };
} });
const saves = new Save({
  seed: SEED, home: () => !away, say: tell, pack: () => ({ ...pack.save(), fed: Math.round(cook.fed) }), log: () => log.save(),
  island: () => ({ land: LAND, world: worldNow(), me: whereYouAre(), parts: Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, p.save()])) }),
});

function whereYouAre() {
  const b = controls.base, p = controls.lean ? { x: b.x, y: b.y + controls.eye, z: b.z } : camera.position, r = (v) => Math.round(v * 1000) / 1000;     // over your feet, on a rock face
  return { x: r(p.x), y: r(p.y), z: r(p.z), yaw: r(controls.yaw), pitch: r(controls.pitch), mode: controls.mode, on: tentHands.inside ? 'tent' : rideHands.on && !rideHands.leaving ? rideHands.on.kind : null };
}

/** Back to where you were, as whereYouAre() put it; false if it makes no sense. */
function standAt(me) {
  if (!me || ![me.x, me.y, me.z, me.yaw, me.pitch].every(Number.isFinite)) return false;
  controls.swim.reset(); flora.sureOfLedges(island, ground, me.x, me.z); caving.at(me.x, me.y - 1.7, me.z);
  const y = me.mode === 'fly' ? me.y : controls.footing(me.x, me.z) + 1.7;
  controls.place(new THREE.Vector3(me.x, y, me.z), new THREE.Vector3(me.x, y, me.z - 1), me.mode === 'fly' ? 'fly' : 'walk');
  controls.yaw = me.yaw; controls.pitch = me.pitch;
  if (me.on === 'tent' && tents.mine && isUp(tents.mine)) tentHands.wake(tents.mine);
  const ride = ['atv', 'boat', 'canoe'].includes(me.on) && vehicles.mine(me.on);
  if (ride) vehicles.getOn(ride.id, me.x, me.z);
  return true;
}

/** Bring back what was saved. The address can ask for a view, an hour or a weather instead: once, and then it's
 *  taken out of there, so that loading the page again brings you back to where you were. */
async function comeBack() {
  const was = await saves.open();
  pack.load(was.pack);
  log.load(was.log);
  if (Number.isFinite(was.pack?.fed)) cook.fed = Math.min(Math.max(was.pack.fed, 0), LASTS);
  const isl = was.island;
  for (const [k, p] of Object.entries(parts)) {
    const got = isl?.parts?.[k] ?? (k === 'vehicles' ? isl?.parts?.atvs : undefined);       // (kept as 'atvs' before there were boats)
    if (got === undefined) continue;
    try { p.load(got); } catch (e) { console.warn(`loading ${k}:`, e); saves.setAside('island'); }
  }
  // a camp from before the island's rivers were as they are now
  if (isl && isl.land !== LAND) {
    try { const news = said(ashore(parts, island)); if (news) tell(news); } catch (e) { console.warn('moving the camp:', e); }
    const me = isl.me;
    if (me && me.mode !== 'fly' && Number.isFinite(me.x) && Number.isFinite(me.z) && island.sample(me.x, me.z).water.depth > 0.6) Object.assign(me, nearest(me.x, me.z, standing(island)));
  }
  const w = isl?.world;
  if (w && [w.hour, w.dayMinutes].every(Number.isFinite)) {
    const now = w.clock === CLOCK;
    // (a weather forced from the panel is for trying it out: it isn't brought back, and the weather is natural again)
    setWorld({ hour: params.has('hour') ? state.hour : w.hour, weather: state.weather, timeRuns: now ? !!w.timeRuns : state.timeRuns, dayMinutes: now ? w.dayMinutes : state.dayMinutes, day: w.day, wx: params.has('weather') ? 0 : w.wx });
  }
  // ?weather=front (windstorm, fog, snow, snowToRain): bring that weather on now
  if (BRING[asked]) bring(asked, true);
  if (params.has('view') || !standAt(isl?.me)) goTo(params.get('view') ?? 'Cliff top');
  if (!vehicles.mine('atv')) rideHands.start();  // your ATV is there beside you from the start
  const q = new URLSearchParams(location.search);
  for (const k of ['view', 'hour', 'weather']) q.delete(k);
  history.replaceState(null, '', location.pathname + (q.size ? '?' + q : ''));
}

// leaving the page, or only looking away from it: the browser may not let us know again
addEventListener('pagehide', () => { if (started) saves.write(); });
document.addEventListener('visibilitychange', () => { if (started && document.hidden) saves.write(); });

// ---------------------------------------------------------------- the map
/** What the map shows, the most important last: cold fires, lit ones, ATVs and boats nobody is in, tents (yours after the rest), then friends. */
function onTheMap() {
  const mine = tents.mine, burning = [...fires.all.values()].sort((a, b) => a.lit - b.lit), t = net.renderTime();
  return [
    ...burning.map((f) => ({ kind: 'fire', x: f.x, z: f.z, lit: f.lit })),
    ...[...vehicles.all.values()].filter((a) => !vehicles.aboard(a).length).sort((a, b) => (a.owner === vehicles.me()) - (b.owner === vehicles.me())).map((a) => ({ kind: a.kind, x: a.x, z: a.z, color: colorOf(a.owner), mine: a.owner === vehicles.me() })),
    ...[...tents.all.values()].sort((a, b) => (a === mine) - (b === mine)).map((o) => ({ kind: 'tent', x: o.x, z: o.z, color: o.color, up: isUp(o), mine: o === mine })),
    ...[...net.players.values()].filter((p) => !p.me && p.track.length).map((p) => { const s = Net.sample(p.track, t); return { kind: 'player', x: s.x, z: s.z, color: p.color }; }),
  ];
}
const minimap = new Minimap({ ui, pool, me: () => ({ x: camera.position.x, z: camera.position.z, yaw: controls.yaw }), marks: onTheMap, snow: () => weather.now.snowLine, hour: () => state.hour });

// ---------------------------------------------------------------- playing together
let avatars;
const net = new Net({
  seed: SEED, key: playerKey, bigfoot, deer, seals, eagles, ravens, gulls, thrushes, wrens, chickadees, squirrels, owls, loons, harlequins, goldeneyes, herons, grouse, otters, minks, seaOtters, seaLions, goats, humpbacks, orcas, bears,
  self: () => { const p = controls.base; return { ...(rideHands?.self() ?? { x: p.x, y: p.y, z: p.z, yaw: controls.yaw, mode: controls.held ? (tentHands?.lying ? 'bed' : 'tent') : onFoot() }), light: flashlights?.aim() ?? null, rod: fishing?.tell() ?? null, glass: glass?.aim() ?? null }; },      // where your feet are
  world: worldNow,
  setWorld: (w) => { if (!away) { if (started) saves.write(); away = { world: worldNow(), me: whereYouAre() }; } setWorld(w); },      // the first of these is on the way in: your own island is put by
  answer: (from, m) => { if (Object.hasOwn(parts, m?.in)) parts[m.in].answer(from, m.m); },
  apply: (m) => { if (Object.hasOwn(parts, m?.in)) parts[m.in].apply(m.m); },
  snapshot: () => Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, p.snapshot()])),
  restore: (s) => {
    for (const [k, p] of Object.entries(parts)) p.restore(s && s[k]);
    if (!s && away) {
      const { world, me } = away;
      away = null;
      setWorld(world); standAt(me); resettle();
    }
  },
});

net.look = loadLook();
/** Your jacket's color: the one the host gave you, in a game. */
const myColor = () => net.players.get(net.myId)?.color ?? net.look.color;
/** Your own arms, swimming, climbing and with the axe, as you look just now. Whenever that may have changed: you've chosen again, a game was
 *  joined or left, or its host gave you another jacket. */
let dressed = '';
function dress() {
  if (!swimView || !axe || !fishingView?.mine || !glass?.model) return;            // still loading; start() does it then
  const look = { ...net.look, color: myColor() }, now = JSON.stringify(look);
  if (now === dressed) return;
  dressed = now;
  swimView.wear(look); axe.wear(look); atvView.wear(look); canoeView.wear(look); fishingView.wear(look); cookView.wear(look); glass.wear(look);
}
/** Your hiker: chosen on the title screen or with Y, kept here, and told to whoever you're playing with. */
const hiker = hikerMenu(ui, { look: net.look, onChange: (look) => { saveLook(look); net.setLook(look); dress(); } });
net.onLook = (id) => {
  const p = net.players.get(id);
  if (p?.me) hiker.granted(p.color); else avatars?.restyle(id, p);
  net.onChange();
};
net.onJoined = (id, key) => { tents.arrived(id, key); sleep.arrived(); };
net.onLeft = (id) => { tents.departed(id); sleep.departed(id); };

// on its own timer, not the drawing loop: a tab in the background stops drawing, and a host
// there would stop passing everyone's positions on
let netLast = performance.now();
setInterval(() => {
  const t = performance.now(), dt = Math.min((t - netLast) / 1000, 1);
  netLast = t;
  net.update(dt);
  tick(dt);
  if (started) saves.update(dt);
}, 1000 / 30);

/** The world's own time, apart from drawing: the sky's clock, and what burns, grows back or falls. A host in the
 *  background must keep its clock going, or every 3 s it would set everyone else's back to where it stopped. */
function tick(dt) {
  const runs = started || (net.role === 'client' && net.welcomed);       // (in a friend's game already, but the trees there still coming in: it goes on without us)
  if (state.timeRuns && runs) turnClock((dt * 24) / (state.dayMinutes * 60));
  if (runs) for (const p of Object.values(parts)) p.update(dt, state.dayMinutes, net.role !== 'client');
}

function turnClock(hours) {
  const h = state.hour + hours;
  if (h >= 24) state.day++;
  state.hour = h % 24;
}

/** Everyone is asleep: hours of the world's time go by at once, for all that goes by its clock (not for Bigfoot or the UFO, who go by how long you play). */
function letPass(hours) {
  const s = (hours * state.dayMinutes * 60) / 24;
  turnClock(hours);
  for (const p of [loose, fires, cooking, felling]) p.update(s, state.dayMinutes, net.role !== 'client');
  if (cook) cook.fed = Math.max(cook.fed - s, 0);
  deer.passed(); seals.passed(); seaLions.passed(); humpbacks.passed(); orcas.passed(); bears.passed(); crowd.passed(); for (const b of birds) b.passed();
}

/** Joined: build the host's island if it isn't this one, then stand a few steps from the host. */
net.onWelcome = ({ seed, near }) => {
  if (seed !== SEED) {
    say('Building your host’s island…');
    document.getElementById('loading').classList.remove('done');
    again();
    location.search = new URLSearchParams({ seed, join: net.code, name: net.name }).toString();
    return;
  }
  history.replaceState(null, '', location.pathname);         // loading the page again brings you home, not back here on your own
  const a = Math.random() * Math.PI * 2;
  flora?.sureOfLedges(island, ground, near.x, near.z);
  // in a cave right where they are, or it may be in the rock; on a ledge a step along it from them, if there's room; else a few steps off
  const up = (x, z) => (flora?.ledges.top(x, z, near.y) ?? -Infinity) > Math.max(ground.height(x, z), near.y - 0.6);
  const ledge = up(near.x, near.z), within = ledge || !!caves?.inside(near.x, near.y, near.z);
  const step = ledge ? [1.4, 1, 0.7].flatMap((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [r, a + (k * Math.PI) / 4])).find(([r, b]) => up(near.x + Math.cos(b) * r, near.z + Math.sin(b) * r)) : null;
  const [off, to] = step ?? [within ? 0 : 3, a], x = near.x + Math.cos(to) * off, z = near.z + Math.sin(to) * off;
  caving.at(x, within ? near.y : groundAt(x, z), z);
  controls.place(new THREE.Vector3(x, controls.footing(x, z) + controls.eye, z), new THREE.Vector3(near.x, near.y + 1.6, near.z), 'walk');
  rideHands?.start();
  resettle();
  title.welcomed();
};
net.onEnded = (why) => title.ended(why);

/** What happens among friends (someone joined, or was lost touch with) is said in passing. Hosting and joining are on the title screen. */
net.onSay = (text) => { if (started) ui.toast(text, { id: 'net', time: 5000 }); };
function listenToNet() {
  net.onChange = () => {
    // the host sets the time and weather for everyone
    for (const c of worldControls) c.enable(net.role !== 'client');
    if (ui.open === pause) pause.refresh();
    title.netChanged();
    dress();
  };
  net.onChange();
}

// ---------------------------------------------------------------- viewpoints
let views = {};
function goTo(name) {
  const v = views[name];
  if (!v) return;
  controls.place(v.pos, v.look, v.mode);
  state.view = name;
  if (v.clearing) standClear(v, 0);
}

/** Step away from tree trunks once the trees round a viewpoint have arrived, without losing its view. */
function standClear(v, tries) {
  // gone elsewhere meanwhile, or walked off
  if (views[state.view] !== v || Math.hypot(camera.position.x - v.pos.x, camera.position.z - v.pos.z) > 1) return;
  if (!flora.scattered(v.pos.x, v.pos.z, 100) && tries < 80) { setTimeout(() => standClear(v, tries + 1), 250); return; }
  const trees = [];
  for (const s of flora.scatter.values()) {
    if (s === 'asked') continue;
    for (let t = 0; t < s.trees.length; t += 6) {
      const dx = s.trees[t] - v.pos.x, dz = s.trees[t + 2] - v.pos.z;
      if (dx * dx + dz * dz < 100 * 100) trees.push(s.trees[t], s.trees[t + 2]);
    }
    for (let t = 0; t < s.dead.length; t += 8) trees.push(s.dead[t], s.dead[t + 2]);
  }
  for (let k = 0; k < 600; k++) {
    const a = k * 2.399, r = k * 0.15;
    const x = v.pos.x + Math.cos(a) * r, z = v.pos.z + Math.sin(a) * r;
    let near = 1e9;
    for (let i = 0; i < trees.length; i += 2) near = Math.min(near, Math.hypot(trees[i] - x, trees[i + 1] - z));
    if (near > 5.5 && (!v.sees || v.sees(x, z))) {
      const p = new THREE.Vector3(x, island.height(x, z) + 1.7, z);
      controls.place(p, v.look.clone().setY(p.y + (v.look.y - p.y) * (v.tilt ?? 0.25)), v.mode);
      return;
    }
  }
}

const wayTo = (p) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round((Math.atan2(p.x - camera.position.x, camera.position.z - p.z) / (2 * Math.PI)) * 8 + 8) % 8];

/** From the panel: have Bigfoot come now, and say where to look. In play he comes when he likes, and nothing is said. */
function callBigfoot(kind) {
  if (net.role === 'client') { ui.toast('Only the host can call Bigfoot.'); return; }
  bigfoot.call(kind);
  const asked = bigfoot.plan, from = performance.now();
  const wait = setInterval(() => {
    if (bigfoot.plan !== asked) { clearInterval(wait); return; }
    if (bigfoot.at) {
      ui.toast(`Bigfoot is ${Math.round(Math.hypot(bigfoot.at.x - camera.position.x, bigfoot.at.z - camera.position.z))} m to the ${wayTo(bigfoot.at)}.`, { time: 6000 });
    } else if (performance.now() - from > 12000) { bigfoot.end(); ui.toast('There’s nowhere near here for Bigfoot to hide. Try beside the woods, on foot.', { time: 6000 }); } else return;
    clearInterval(wait);
  }, 250);
}

/** From the panel: where the nearest bird of a kind is and what it's at, or to a place from which one can be seen. */
const AFLOAT = ['float', 'swim', 'peer', 'rest', 'preen', 'stretch', 'wail', 'laugh', 'nod', 'throw'];
const BIRDS = {
  eagles: { all: eagles, one: 'eagle', far: 38, sits: ['perch', 'preen', 'call', 'eat'], there: ['An eagle ahead, up in the tree.', 'Eagles live here. Watch the treetops and the sky.'] },
  ravens: { all: ravens, one: 'raven', far: 26, sits: ['perch', 'preen', 'call', 'tok', 'peck', 'walk', 'hop'], there: ['A raven ahead.', 'Ravens live here. Watch the treetops, or sit still a while and let them find you.'] },
  gulls: { all: gulls, one: 'gull', far: 26, sits: ['perch', 'preen', 'call', 'rest', 'peck', 'walk'], there: ['Gulls ahead, on the beach.', 'Gulls live along here.'] },
  thrushes: { all: thrushes, one: 'thrush', far: 8, sits: ['perch', 'preen', 'sing', 'toss', 'hop'], there: ['A varied thrush ahead. Go gently.', 'Thrushes live in these woods. Sit still a while, or listen for one long note at first light.'] },
  wrens: { all: wrens, one: 'wren', far: 5, sits: ['perch', 'preen', 'sing', 'poke', 'hop'], there: ['A wren ahead, low down: it’s tiny.', 'A wren lives here. Look low, among the saplings and dead trees.'] },
  chickadees: { all: chickadees, one: 'chickadee', far: 6, sits: ['perch', 'preen', 'call', 'hammer', 'hang'], there: ['Chickadees ahead, in the trees.', 'A flock of chickadees goes about in these woods.'] },
  squirrels: { all: squirrels, one: 'squirrel', far: 7, sits: ['stand', 'sit', 'eat', 'groom', 'forage', 'scold', 'rattle', 'cling', 'scoldDown', 'hop'], there: ['A squirrel ahead. Walk up to it and it will take to a tree, and tell you so.', 'A red squirrel lives here. By day it’s about; at night it keeps to its nest.'] },
  owls: { all: owls, one: 'owl', far: 17, sits: ['perch', 'preen', 'hoot', 'stare', 'roost'], there: ['An owl ahead, up in the tree. By day it dozes close in to the trunk, well hidden.', 'Owls live in these woods. Wait for dusk, and listen.'] },
  loons: { all: loons, one: 'loon', far: 52, sits: AFLOAT, there: ['A loon ahead, on the water. It dives for its living: watch where it comes up.', 'Loons live here. Watch the open water, and listen for them from dusk to dawn.'] },
  harlequins: { all: harlequins, one: 'harlequin duck', far: 24, sits: ['perch', ...AFLOAT], there: ['Harlequin ducks ahead, by the rocks.', 'Harlequin ducks live along this shore. Look on the low rocks and just off them.'] },
  herons: { all: herons, one: 'heron', far: 40, sits: ['perch', 'watch', 'rest', 'preen', 'call', 'walk', 'wade', 'aim', 'strike', 'swallow'], there: ['A heron ahead, at the water’s edge. Keep still, and it will go on fishing.', 'A heron fishes along here. Look in the shallows, or up in the trees.'] },
  grouse: { all: grouse, one: 'grouse', far: 12, sits: ['perch', 'watch', 'rest', 'hoot', 'strut', 'browse', 'peck', 'preen', 'walk'], there: ['A grouse ahead. It trusts to its colors: go slowly, and it will let you quite near.', 'Grouse live in these woods. Listen for six low hoots, and watch the open ground.'] },
  otters: { all: otters, one: 'otter', far: 26, sits: ['stand', 'alert', 'sit', 'rest', 'groom', 'roll', 'eat', 'walk', 'lope', 'float', 'paddle'], there: ['Otters ahead, by the water. Keep still and low, and they may come for a look at you.', 'A family of otters is along this shore today. Watch the water for a line of small dark heads.'] },
  minks: { all: minks, one: 'mink', far: 11, sits: ['stand', 'alert', 'sit', 'forage', 'groom', 'eat', 'walk', 'bound', 'carry', 'slip', 'float', 'paddle'], there: ['A mink ahead, by the water. Keep still: it’s bold for its size, and may come to look you over.', 'A mink has its beat along here. Watch the stones by the water’s edge; it lies up under the boulders.'] },
  seaOtters: { all: seaOtters, one: 'sea otter', far: 90, sits: ['drift', 'rest', 'doze', 'groom', 'scrub', 'roll', 'eat', 'crack', 'cradle', 'fuss', 'rear', 'backstroke', 'ferry'], there: ['Sea otters ahead, on their backs in the bay: lift the binoculars. In a canoe, going gently, you can come quite near.', 'Sea otters live in this bay. Look well out on the calm water for a few dark shapes side by side.'] },
  goldeneyes: { all: goldeneyes, one: 'goldeneye', far: 40, sits: AFLOAT, there: ['Goldeneyes ahead, on the water.', 'Goldeneyes live here. Watch the open water.'] },
};
function findBird(kind, go) {
  if (kind === 'minks' && go && net.role !== 'client') minks.show(camera.position);
  const { all, one, far: off, sits, there } = BIRDS[kind], { ACTS } = all.K;
  const c = camera.position, live = all.where(net.role === 'client', net.renderTime()).map((d) => ({ at: d, act: ACTS[d.act], d: Math.hypot(d.x - c.x, d.z - c.z) })).sort((a, b) => a.d - b.d);
  const now = { perch: 'sitting', call: 'calling', preen: 'sitting, seeing to its feathers', eat: 'eating a fish', walk: 'walking about', hop: 'hopping about', sing: 'singing', toss: 'tossing the leaves about', poke: 'poking in the moss', hammer: 'hammering at a seed', hang: 'hanging upside down', stand: 'looking about', sit: 'sitting up', groom: 'washing', forage: 'digging in the moss', scold: 'scolding', scoldDown: 'scolding, head down on a trunk', rattle: 'calling', cling: 'on a trunk', strut: 'strutting', browse: 'eating needles', climb: 'on a trunk', bound: 'running', leap: 'leaping', peck: 'pecking at the ground', rest: 'asleep', tok: 'knocking to its mate', float: 'afloat', dip: 'feeding on the water', settle: 'coming down on the water', rise: 'taking off', tumble: 'playing in the air', strike: 'taking a fish', land: 'coming in to land', takeoff: 'taking off', hoot: 'hooting', stare: 'staring at something', roost: 'asleep on a bough', swim: 'swimming', peer: 'looking under the water', stretch: 'stretching its wings', wail: 'calling', laugh: 'laughing: something worries it', nod: 'showing off', throw: 'showing off', dive: 'diving', under: 'under water', surface: 'coming up from a dive', patter: 'running over the water', watch: 'on its guard, neck up', wade: 'wading', aim: 'about to strike', swallow: 'swallowing a fish', alert: 'on its guard', run: 'running', shake: 'shaking itself dry', paddle: 'swimming', out: 'climbing out', enter: 'going in', carry: 'bringing a fish home', slip: 'slipping along between the stones', hid: 'lying up under a boulder', ...(kind === 'minks' ? { forage: 'nosing under the stones' } : {}), ...(kind === 'seaOtters' ? { eat: 'eating, on its back', drift: 'lying on its back', doze: 'asleep, paws over its eyes', groom: 'washing', scrub: 'washing', roll: 'rolling over and over', crack: 'cracking a clam on a stone', cradle: 'holding its pup', fuss: 'washing its pup', rear: 'standing up to look', backstroke: 'paddling on its back', ferry: 'paddling along with its pup', cruise: 'swimming', over: 'turning over', settle: 'turning over', up: 'coming up from a dive' } : {}) };
  const far = live[0] ? null : all.homesNear(c.x, c.z, 2500)[0];
  if (!live[0] && !far) { ui.toast(`There are no ${kind === 'seaOtters' ? 'sea otters' : kind} within 2.5 km of here.`); return; }
  if (!go) {
    const to = live[0] ?? far;
    ui.toast(`The nearest ${one}${live[0] ? '' : 's live'}: about ${Math.round(to.d / 10) * 10} m to the ${wayTo(to.at)}${live[0] ? `, ${now[to.act] ?? (to.at.y > 45 ? 'flying high up' : 'flying')}` : ''}.`, { time: 6000 }); return;
  }
  const sat = live.find((q) => sits.includes(q.act) && q.d < 700), at = sat?.at ?? far?.at ?? all.homesNear(c.x, c.z, 2500)[0]?.at ?? live[0].at, high = at.y ?? island.height(at.x, at.z) + (kind === 'gulls' || kind === 'otters' || kind === 'minks' || kind === 'seaOtters' ? 0.3 : far?.at && (songbirds.includes(all) || kind === 'squirrels') ? 2 : 20);
  const woods = songbirds.includes(all) || kind === 'squirrels' ? all.woods : null, him = woods && sat ? [...all.flocks.values()].flatMap((q) => q.birds).find((q) => q.id === sat.at.id) : null, limb = him && (kind === 'squirrels' ? all.spot(him) : him.perch);      // (a guest's are only shown: no limb)
  let best = null;
  for (let k = 0; k < 90; k++) {                    // dry and open, with nothing in between
    const a = k * 2.399, r = off * 0.7 + (k % 9) * off * 0.13, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, s = island.sample(x, z), y = s.h;
    if (y < 0.9 || s.water.depth > -0.3) continue;
    let hid = 0;
    for (let m = 4; m < r - 6; m += 3) { const u = m / r, px = x + (at.x - x) * u, pz = z + (at.z - z) * u, t = treeAt(island, Math.floor(px / TREE_CELL), Math.floor(pz / TREE_CELL)); if (island.height(px, pz) > y + 1.7 + (high - y - 1.7) * u) hid += 3; if (t && t.y + 24 * t.scale > y + 1.7 + (high - y - 1.7) * u && Math.hypot(t.x - px, t.z - pz) < 4.5) hid++; }
    let score = -hid - s.forest - Math.abs(r - off) / 30;
    if (woods) {                                      // not in among the boughs, and with the bird in sight
      const eyes = { x, y: y + 1.7, z };
      if (woods.trunkAt(x, y + 1, z, 0.6, () => true)) continue;
      score = -Math.abs(r - off) / 6 - (woods.screened(eyes, { x: x + 0.01, y: eyes.y, z }) ? 3 : 0) + (limb ? 2 * (limb.flat ? woods.open(limb.x, limb.y, limb.z, eyes) : woods.shown(limb, eyes)) : 0);
    }
    if (!best || score > best.score) best = { score, x, y, z };
  }
  if (!best) { ui.toast('There’s nowhere dry to stand near them.'); return; }
  controls.place(new THREE.Vector3(best.x, best.y + 1.7, best.z), new THREE.Vector3(at.x, high, at.z), 'walk');
  ui.toast(there[sat ? 0 : 1], { time: 6000 });
}

/** From the panel: where the nearest mountain goats are, or to a place from which they can be seen. */
async function findGoats(go) {
  const c = camera.position, joined = net.role === 'client', live = goats.where(joined, net.renderTime()).map((d) => ({ at: d, d: Math.hypot(d.x - c.x, d.z - c.z) })).sort((a, b) => a.d - b.d);
  if (!live[0]) ui.toast('Looking over the mountains…', { time: 8000 });
  const far = live[0] ? null : await goats.nearest(c.x, c.z, 4000), to = live[0] ?? far;
  if (!to) { ui.toast('There are no mountain goats within 4 km of here.'); return; }
  if (!go) { ui.toast(`The nearest mountain goats: about ${Math.round(to.d / 10) * 10} m to the ${wayTo(to.at)}, up on the heights. Look for white dots on the rock.`, { time: 6000 }); return; }
  if (far && !joined) goats.wake(far.home);
  const f = joined ? null : [...goats.flocks.values()].sort((a, b) => Math.hypot(a.at.x - to.at.x, a.at.z - to.at.z) - Math.hypot(b.at.x - to.at.x, b.at.z - to.at.z))[0]; let at = f ? goats.middle(f) : { y: island.height(to.at.x, to.at.z), ...to.at };
  const trees = air(island), clear = (x, y, z, d) => {                  // nothing of the land before one, even if it's lying down
    const m = Math.hypot(d.x - x, d.z - z), top = d.y + 0.4;
    for (let q = 2; q < m - 0.4; q += q > m - 6 ? 0.25 : 1.5) {
      const px = x + ((d.x - x) * q) / m, pz = z + ((d.z - z) * q) / m, py = y + ((top - y) * q) / m;
      if (ground.height(px, pz) > py - 0.1 || (q > m - 6 && f?.C.rock.solid(px, py, pz))) return false;            // (nor the ledge it's on)
    }
    return true;
  };
  let best = null;
  const look = () => {
    best = null;
    for (let k = 0; k < 420; k++) {                    // somewhere one could have walked to, with nothing in between, and not above them
      const a = k * 2.399, r = 40 + (k % 17) * 6, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, s = island.sample(x, z), y = s.h, g = Math.hypot(island.height(x + 2, z) - island.height(x - 2, z), island.height(x, z + 2) - island.height(x, z - 2)) / 4;
      if (s.water.depth > -0.3 || g > 0.9) continue;
      let boughs = 0;
      for (let m = 0; m < r - 4 && boughs < 8; m += 3) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        const px = x + ((at.x - x) * m) / r, pz = z + ((at.z - z) * m) / r, t = trees.tree(Math.floor(px / TREE_CELL) + u, Math.floor(pz / TREE_CELL) + v);
        if (t && Math.hypot(t.x - px, t.z - pz) < (m < 9 ? 5.5 : 3.4) * Math.max(t.scale, 0.6) && t.y + 20 * t.scale > y + 1.5 + ((at.y - y) * m) / r) boughs++;
      }
      const seen = (f?.birds ?? [at]).filter((d) => clear(x, y + 1.65, z, d)).length / (f?.birds.length ?? 1), score = 12 * seen - 0.8 * boughs - 6 * s.forest - 2 * g - Math.max(y - at.y - 4, 0) / 6 - Math.max(at.y - y - 0.45 * r, 0) / 8 - Math.abs(r - 58) / 30;
      if (!best || score > best.score) best = { score, seen, x, y, z };
    }
  };
  look();
  if (f && (!f.feeds || !(best?.seen > 0.5))) { goats.show(f); at = goats.middle(f); look(); }          // lying up on some ledge, hard to make out: out onto the grass, for once
  if (!best) { ui.toast('There’s nowhere to stand near them.'); return; }
  controls.place(new THREE.Vector3(best.x, best.y + 1.7, best.z), new THREE.Vector3(at.x, at.y + 0.6, at.z), 'walk');
  ui.toast('Mountain goats ahead. Come up from below, slowly, and stop when they look; too near, and they go up the rock.', { time: 7000 });
}

/** From the panel: an owl hoots, if one is awake near here. */
function haveItHoot() {
  if (net.role === 'client') { ui.toast('Only whoever hosts the game can do that.'); return; }
  const c = camera.position, d = owls.prompt(c.x, c.z);
  ui.toast(d ? `Listen: about ${Math.round(Math.hypot(d.x - c.x, d.z - c.z) / 10) * 10} m to the ${wayTo(d)}.` : 'No owl is up near here. They wake at dusk (set the time past 6:30 PM), unless it’s stormy.', { time: 6000 });
}

/** From the panel: the nearest loon calls. */
function haveItWail() {
  if (net.role === 'client') { ui.toast('Only whoever hosts the game can do that.'); return; }
  const c = camera.position, d = loons.prompt(c.x, c.z);
  ui.toast(d ? `Listen: about ${Math.round(Math.hypot(d.x - c.x, d.z - c.z) / 10) * 10} m to the ${wayTo(d)}.` : 'There’s no loon on the water near here.', { time: 6000 });
}

/** From the panel: a heron croaks, if one is on its feet near here. */
function haveItCroak() {
  if (net.role === 'client') { ui.toast('Only whoever hosts the game can do that.'); return; }
  const c = camera.position, d = herons.prompt(c.x, c.z);
  ui.toast(d ? `Listen: about ${Math.round(Math.hypot(d.x - c.x, d.z - c.z) / 10) * 10} m to the ${wayTo(d)}.` : 'There’s no heron standing near here.', { time: 6000 });
}

/** From the panel: the nearest male grouse hoots; or struts, if he's on the ground. */
function haveHimHoot() {
  if (net.role === 'client') { ui.toast('Only whoever hosts the game can do that.'); return; }
  const c = camera.position, d = grouse.prompt(c.x, c.z);
  ui.toast(d ? `${d.perch.flat ? 'He’s on the ground, and struts' : 'Listen'}: about ${Math.round(Math.hypot(d.x - c.x, d.z - c.z) / 10) * 10} m to the ${wayTo(d)}.` : 'No grouse is up near here. They live in the woods, and hoot by day.', { time: 6000 });
}

/** From the panel: where the nearest deer are, or to a place from which they can be seen. */
function findDeer(go) {
  const c = camera.position, live = deer.where(net.role === 'client', net.renderTime()).map((d) => ({ at: d, d: Math.hypot(d.x - c.x, d.z - c.z) })), to = [...live, ...deer.homesNear(c.x, c.z, 2500)].sort((a, b) => a.d - b.d)[0];
  if (!to) { ui.toast('There are no deer within 2.5 km of here.'); return; }
  if (!go) { ui.toast(`The nearest deer: about ${Math.round(to.d / 10) * 10} m to the ${wayTo(to.at)}${deer.feeding(to.home ?? { shift: 0 }) ? '' : ', probably lying up in the trees'}.`, { time: 6000 }); return; }
  let best = null;
  for (let k = 0; k < 40; k++) {                    // dry, about as high as they are, and nothing in between
    const a = k * 2.399, r = 48 + (k % 5) * 4, x = to.at.x + Math.cos(a) * r, z = to.at.z + Math.sin(a) * r, s = island.sample(x, z), y = s.h;
    if (y < 1.5 || s.water.depth > -0.3) continue;
    const score = -s.forest * 2 - (deer.hidden({ x, y: y + 1.7, z }, to.at.x, to.at.z) ? 5 : 0) - Math.abs(y - island.height(to.at.x, to.at.z)) / 15;
    if (!best || score > best.score) best = { score, x, y, z };
  }
  if (!best) { ui.toast('There’s nowhere dry to stand near them.'); return; }
  controls.place(new THREE.Vector3(best.x, best.y + 1.7, best.z), new THREE.Vector3(to.at.x, island.height(to.at.x, to.at.z) + 0.8, to.at.z), 'walk');
  ui.toast('Deer ahead. Hold Shift to walk, and stop when they look up.', { time: 6000 });
}

/** From the panel: where the brown bear is, if he's about; or have him come out at the nearest of his places, and to somewhere from which he can be seen. */
function findBear(go) {
  const c = camera.position, live = bears.where(net.role === 'client', net.renderTime())[0];
  if (!go) { const d = live ? Math.hypot(live.x - c.x, live.z - c.z) : 0; ui.toast(live ? `The brown bear: about ${Math.round(d / 10) * 10} m to the ${wayTo(live)}.` : 'No bear is about. One comes out on about one day in five, far off.', { time: 6000 }); return; }
  if (!live && net.role === 'client') { ui.toast('No bear is about, and only the host can have one come.'); return; }
  const at = live ?? bears.call(c.x, c.z);
  if (!at) { ui.toast('There’s no place for a bear within 2 km of here.'); return; }
  let best = null;
  for (let k = 0; k < 160; k++) {                   // dry, open, and nothing in between
    const a = k * 2.399, r = 95 + (k % 8) * 7, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, s = island.sample(x, z), y = s.h, { forest, meadow } = s;
    if (y < 1.2 || s.water.depth > -0.3 || s.skerry > 0) continue;
    const score = -forest * 3 - meadow * 2 - r / 40 - (bears.hidden({ x, y: y + 1.7, z }, at.x, at.z, 0.6) ? 8 : 0) - Math.abs(y - 4 - island.height(at.x, at.z)) / 25;
    if (!best || score > best.score) best = { score, x, y, z };
  }
  if (!best) { ui.toast('There’s nowhere dry to stand near him.'); return; }
  controls.place(new THREE.Vector3(best.x, best.y + 1.7, best.z), new THREE.Vector3(at.x, island.height(at.x, at.z) + 0.8, at.z), 'walk');
  ui.toast('A brown bear ahead. Keep still and he’ll go on with what he’s doing; Z lifts the binoculars. If he stands up, he’s only having a look.', { time: 8000 });
}

/** Where on the shore one can stand with a view of one of these skerries, [{ at }] nearest first: { score, x, y, z, r, at }, or null; under -10 there's no view.
 *  wider: m further off with each place looked at. low: they lie low on it, on one side: rather from where the rock itself doesn't hide them (seen: the share of them in view). */
function inSightOf(rocks, low = false, wider = 0.28) {
  let best = null;
  for (const { at, home } of rocks) for (let k = 0; k < 900 && !(best && best.at !== at && best.r < 200); k++) {          // dry, open and in sight of them: by the nearest rock with such a place within 200 m, or else the best there is
    const a = k * 2.399, r = 60 + k * wider, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, s = island.sample(x, z), y = s.h;
    if (y < 0.8 || y > 70 || island.inland(x, z) < 1 || s.water.depth > -0.3) continue;
    let shut = false;                               // (behind a sea stack, or a point)
    for (let m = 4; m < r - 16 && !shut; m += 4) shut = island.height(x + ((at.x - x) * m) / r, z + ((at.z - z) * m) / r) > y + 1.5 + ((1.2 - y) * m) / r;
    let seen = 0;
    if (low && !shut) for (const q of home.seals) {
      const d = Math.hypot(q.x - x, q.z - z), top = island.height(q.x, q.z) + 0.35; let hid = false;
      for (let m = d - 1; m > d - 40 && m > 4 && !hid; m -= 1) hid = island.height(x + ((q.x - x) * m) / d, z + ((q.z - z) * m) / d) > y + 1.7 + ((top - y - 1.7) * m) / d;
      if (!hid) seen += 1 / home.seals.length;
    }
    const score = -s.forest * 2 - r / 40 - (shut ? 8 : 0) + 8 * seen;
    if (!best || score > best.score) best = { score, x, y, z, r, at, seen };
  }
  return best;
}

/** From the panel: the herring spawn at its height (it runs on from there by the clock), and you on its beach, out on the water or up on the ridge; or 'stop'. at: how many hours it has been going. */
async function tryHerring(where = 'beach', at = 20) {
  const mine = net.role !== 'client';
  if (where === 'stop') { if (mine) { herring.have(null); ui.toast('The herring have gone.'); } else ui.toast('Only the host can end it.'); return; }
  await herring.ready();
  if (!herring.place) { ui.toast('There’s no bay on this island that would suit them.'); return; }
  if (mine && !(herring.gathered && at === 20)) { herring.have(at); crowd.passed(); }
  if (!herring.gathered) { ui.toast('No herring are spawning now, and only the host can have them come.'); return; }
  const v = herring.lookout(where, (x, z) => ground.height(x, z), crowd.rafts);
  controls.place(new THREE.Vector3(v.x, v.y, v.z), new THREE.Vector3(...v.to), v.mode);
  ui.toast('The herring are spawning in this bay.', { time: 5000 });
}
/** From the panel: where the humpback whales are (or the orcas), if any are passing; or have some come past, and to a place on the shore to see them from. */
const WHALES = {
  humpback: { herd: () => humpbacks, other: () => orcas, at: whaleAt, up: showing, none: 'No whales are passing. They come by on about one day in three.', they: 'whales', look: 'a spout comes first. They go down for two minutes at a time.' },
  orca: { herd: () => orcas, other: () => humpbacks, at: orcaAt, up: orcaShowing, none: 'No orcas are passing. They come by on about one day in five.', they: 'orcas', look: 'five of them, blowing one after another. They go down for a minute or so at a time.' },
};
function findWhales(go, kind = 'humpback') {
  const K = WHALES[kind], herd = K.herd(), c = camera.position, live = herd.where(net.role === 'client', net.renderTime()).map((d) => { const at = K.at(d); return { at, d: Math.hypot(at.x - c.x, at.z - c.z), up: K.up(d) }; }).sort((a, b) => a.d - b.d)[0];
  if (!go) { ui.toast(live ? `The nearest ${kind}: about ${live.d < 1000 ? `${Math.round(live.d / 10) * 10} m` : `${(live.d / 1000).toFixed(1)} km`} to the ${wayTo(live.at)}, ${live.up ? 'at the surface' : 'under water'}.` : K.none, { time: 6000 }); return; }
  if (!live && net.role === 'client') { ui.toast(`No ${K.they} are passing, and only the host can have them come.`); return; }
  const at = live?.at ?? herd.call(c.x, c.z);
  if (!at) { ui.toast('There’s no water deep enough for them within 3 km of here.'); return; }
  if (!live) K.other().passed();          // (never both at once)
  const best = inSightOf([{ at }], false, 0.6);
  if (!best || best.score < -14) { ui.toast('There’s nowhere to stand in sight of them: take the motorboat out.'); return; }
  controls.place(new THREE.Vector3(best.x, best.y + 1.7, best.z), new THREE.Vector3(at.x, 1, at.z), 'walk');
  ui.toast(`Watch the water out there, ${Math.round(Math.hypot(best.x - at.x, best.z - at.z) / 10) * 10} m off: ${K.look}`, { time: 9000 });
}
function haveItBreach(kind = 'humpback') {
  if (net.role === 'client') { ui.toast('Only the host can have one breach.'); return; }
  ui.toast(WHALES[kind].herd().leap() ? 'One will breach within a minute or so, if the water’s deep enough there.' : `No ${WHALES[kind].they} are passing. Have some come first.`, { time: 5000 });
}

/** From the panel: where the nearest sea lions are, or to a place on the shore with a view of their rock. */
function findSeaLions(go) {
  const c = camera.position, live = seaLions.where(net.role === 'client', net.renderTime()).map((d) => ({ at: d, d: Math.hypot(d.x - c.x, d.z - c.z) })).sort((a, b) => a.d - b.d), near = seaLions.homesNear(c.x, c.z, 9000)[0];
  if (!live[0] && !near) { ui.toast('There are no sea lions on this island.'); return; }
  if (!go) {
    const to = live[0] ?? near, d = live[0]?.at;
    ui.toast(`The nearest sea lion${d ? '' : 's live'}: about ${to.d < 1000 ? `${Math.round(to.d / 10) * 10} m` : `${(to.d / 1000).toFixed(1)} km`} to the ${wayTo(to.at)}${!d ? ', on a low rock off the shore' : seaLions.lying(d) || LION_LOW.has(d.act) || d.y > 0.4 ? ', on the rock' : ', in the water'}.`, { time: 6000 }); return;
  }
  const best = inSightOf(seaLions.homesNear(c.x, c.z, 9000));
  if (!best || best.score < -10) { ui.toast('There’s nowhere to stand in sight of them: take the motorboat out.'); return; }
  const at = best.at;
  controls.place(new THREE.Vector3(best.x, best.y + 1.7, best.z), new THREE.Vector3(at.x, 1.5, at.z), 'walk');
  ui.toast(`Sea lions live on the rock out there, ${Math.round(Math.hypot(best.x - at.x, best.z - at.z) / 10) * 10} m off. Look through the binoculars, or go out in a boat; slowly, and not too near.`, { time: 8000 });
}

/** From the panel: to a place on the shore with a view of the nearest harbor seals on a skerry, or where that is. */
function findRockSeals(go) {
  const c = camera.position, rocks = seals.rocksNear(c.x, c.z, 9000), to = rocks[0];
  if (!to) { ui.toast('There are no seals on the rocks off this island.'); return; }
  if (!go) { ui.toast(`The nearest seals on a rock: about ${to.d < 1000 ? `${Math.round(to.d / 10) * 10} m` : `${(to.d / 1000).toFixed(1)} km`} to the ${wayTo(to.at)}, off the shore.`, { time: 6000 }); return; }
  const best = inSightOf(rocks, true);
  if (!best || best.score < -10) { ui.toast('There’s nowhere to stand in sight of them: take a boat out.'); return; }
  controls.place(new THREE.Vector3(best.x, best.y + 1.7, best.z), new THREE.Vector3(best.at.x, 1, best.at.z), 'walk');
  ui.toast(`Harbor seals live on the rock out there, ${Math.round(Math.hypot(best.x - best.at.x, best.z - best.at.z) / 10) * 10} m off. Look through the binoculars, or go out in the canoe, gently.`, { time: 8000 });
}

/** From the panel: where the nearest seals are, or to a place on the shore from which they can be seen. */
function findSeals(go) {
  const c = camera.position, live = seals.where(net.role === 'client', net.renderTime()).map((d) => ({ at: d, d: Math.hypot(d.x - c.x, d.z - c.z) })).sort((a, b) => a.d - b.d), near = seals.homesNear(c.x, c.z, 2500).find((h) => !go || !h.home.rock);
  if (go ? !near : !live[0] && !near) { ui.toast('There are no seals within 2.5 km of here.'); return; }
  if (!go) {
    const to = live[0] ?? near, act = live[0] ? SEAL_ACTS[to.at.act] : '';
    ui.toast(`The nearest seal${live[0] ? '' : 's live'}: about ${Math.round(to.d / 10) * 10} m to the ${wayTo(to.at)}${!act ? '' : ['bob', 'dive', 'swim'].includes(act) ? ', in the water' : to.at.id.startsWith('r') ? ', on a rock off the shore' : ', on the beach'}.`, { time: 6000 }); return;
  }
  const { at } = near;
  let best = null;
  for (let k = 0; k < 60; k++) {                    // dry, and along the beach from them
    const a = k * 2.399, r = 34 + (k % 5) * 3, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, s = island.sample(x, z), y = s.h;
    if (y < 0.7 || s.water.depth > -0.3) continue;
    const score = -s.forest * 2 - Math.abs(y - 1.6) / 3 - (seals.hidden({ x, y: y + 1.7, z }, at.x, at.z) ? 5 : 0);
    if (!best || score > best.score) best = { score, x, y, z };
  }
  if (!best) { ui.toast('There’s nowhere dry to stand near them.'); return; }
  controls.place(new THREE.Vector3(best.x, best.y + 1.7, best.z), new THREE.Vector3(at.x, 0.8, at.z), 'walk');
  ui.toast('Seals live here. Go slowly, and stop when their heads come up; if they’re in the water, sit still and let them come to look.', { time: 7000 });
}

/** From the panel: the light in the sky, or the saucer coming for Bigfoot, now. In play they come when they like, and nothing is said. */
function callUfo(kind) {
  if (net.role === 'client') { ui.toast('Only the host can call the UFO.'); return; }
  if (!ufo.night().dark) { ui.toast(`It only comes on a clear night. Set the time of day past ${clockText(NIGHT.start)}, and a clear or partly cloudy sky (the weather panel can bring a clear spell sooner).`, { time: 7000 }); return; }
  ufo.call(kind);
  if (kind === 'pass') { ui.toast('Look up.', { time: 3000 }); return; }
  const asked = ufo.plan.own, from = performance.now();
  const wait = setInterval(() => {
    const p = bigfoot.at;
    if (ufo.plan?.own !== asked) { clearInterval(wait); return; }
    if (p) ui.toast(`Bigfoot is ${Math.round(Math.hypot(p.x - camera.position.x, p.z - camera.position.z))} m to the ${wayTo(p)}, on his way out into the open.`, { time: 7000 });
    else if (performance.now() - from > 30000) { ufo.drop(); ui.toast('There’s no meadow in sight from here. Try on foot, looking over open ground.', { time: 6000 }); } else return;
    clearInterval(wait);
  }, 250);
}

// ---------------------------------------------------------------- bringing weather on sooner
// The weather keeps to its own course; these move it along to the next time that weather comes (natural again).
const BRING = {
  front: { label: 'Bring the next front', say: 'A front is on its way: look to the southwest and west. Its rain arrives in a few hours (minutes of play).' },
  windstorm: { label: 'Bring a windstorm', say: 'A windstorm is coming: it blows hardest in an hour or three.' },
  fog: { label: 'Bring thick fog', say: 'Fog is rolling in.' },
  snow: { label: 'Bring snow to the shore', say: 'Snow, down to the shore.' },
  snowToRain: { label: 'Bring snow turning to rain', say: 'Snow at first, turning to rain as the warm front comes through.' },
};
function bring(what, quiet = false) {
  if (net.role === 'client') { ui.toast('Only the host can change the weather.'); return; }
  const clock = weatherClock(), now = clock.t, to = weather.find(what, clock);
  if (to === null) {
    if (!quiet) ui.toast(what === 'fog' ? 'No thick fog in the next two months at this hour. Morning fog comes on calm, clear mornings: try around 6:00.' : 'Not in the next two months.', { time: 7000 });
    return;
  }
  state.wx += to - now;
  state.weather = NATURAL; weather.set(NATURAL);
  lightDirty = true;
  net.worldChanged();
  if (!quiet) ui.toast(BRING[what].say, { time: 6000 });
}

// ---------------------------------------------------------------- the testing tools: a panel, and the frame rate and position. ; shows or hides them
let gui, testing = false;
ui.keys.set(';', { toggle: () => { testing = !testing; document.getElementById('hud').hidden = !testing; if (gui) gui.domElement.hidden = !testing; } });
const worldControls = [];
function buildPanel() {
  gui = new GUI({ title: 'Look test' });
  gui.domElement.hidden = !testing;
  const t = gui.addFolder('Time');
  const told = () => net.worldChanged();
  worldControls.push(
    t.add(state, 'hour', 0, 24, 0.01).name('Time of day').listen().onChange(() => { lightDirty = true; }).onFinishChange(told),
    t.add(state, 'timeRuns').name('Time passes').listen().onChange(told),
    t.add(state, 'dayMinutes', 1, 30, 1).name('Minutes per day').listen().onChange(told));
  const w = gui.addFolder('Weather');
  w.add(weather, 'words').name('Now').listen().disable();
  worldControls.push(w.add(state, 'weather', [NATURAL, ...Object.keys(PRESETS)]).name('Weather').listen().onChange((n) => { weather.set(n); told(); }));
  for (const [what, b] of Object.entries(BRING)) worldControls.push(w.add({ go: () => bring(what) }, 'go').name(b.label));
  const lk = gui.addFolder('Look');
  lk.add(look, 'name', ['Current', 'Painted']).name('Style (P)').listen().onChange(setLook);
  lk.add(lighting, 'drama', 0, 1.5, 0.05).name('Dramatic light').onChange(() => { lightDirty = true; envTimer = 0; });
  lk.add(lighting, 'layers', 0, 1.5, 0.05).name('Distance haze');
  lk.add(paint.settings, 'brush', 0, 2, 0.05).name('Shapes (brush)');
  lk.add(paint.settings, 'haze', 0, 1.5, 0.05).name('Haze ink');
  lk.add(paint.settings, 'tones', 0, 1, 0.05).name('Flat tones');
  lk.add(paint.settings, 'inks', 0, 1.5, 0.05).name('Ink palette');
  lk.add(paint.settings, 'lines', 0, 1, 0.05).name('Keylines');
  lk.add(paint.settings, 'paper', 0, 2, 0.05).name('Paper');
  const v = gui.addFolder('Viewpoints');
  for (const name of Object.keys(views)) v.add({ go: () => goTo(name) }, 'go').name(name);
  v.add({ toggle: () => controls.setMode(controls.mode === 'walk' ? 'fly' : 'walk') }, 'toggle').name('Walk / fly (\\)');
  const b = gui.addFolder('Bigfoot (to try him out)');
  for (const [name, kind] of [['Watch me', 'watch'], ['Walk by, far off', 'roam'], ['Knock on a tree', 'knock'], ['Throw rocks', 'rocks']]) b.add({ go: () => callBigfoot(kind) }, 'go').name(name);
  const d = gui.addFolder('Deer (to find them)');
  d.add({ go: () => findDeer(false) }, 'go').name('Where are the nearest?');
  d.add({ go: () => findDeer(true) }, 'go').name('Take me near them');
  const sea = gui.addFolder('Seals (to find them)');
  sea.add({ go: () => findSeals(false) }, 'go').name('Where is the nearest?');
  sea.add({ go: () => findSeals(true) }, 'go').name('Take me near them');
  sea.add({ go: () => findRockSeals(false) }, 'go').name('Where are the nearest on a rock?');
  sea.add({ go: () => findRockSeals(true) }, 'go').name('Take me in sight of those');
  const lions = gui.addFolder('Sea lions (to find them)');
  lions.add({ go: () => findSeaLions(false) }, 'go').name('Where are the nearest?');
  lions.add({ go: () => findSeaLions(true) }, 'go').name('Take me in sight of them');
  const whales = gui.addFolder('Humpback whales (to find them)');
  whales.add({ go: () => findWhales(false) }, 'go').name('Are any passing?');
  whales.add({ go: () => findWhales(true) }, 'go').name('Have them come, and take me there');
  whales.add({ go: () => haveItBreach() }, 'go').name('Have one breach');
  const spawn = gui.addFolder('Herring spawn (to find it)');
  spawn.add({ go: () => tryHerring() }, 'go').name('Have it begin, and take me there');
  for (const [name, where] of [['…out on the water', 'water'], ['…up on the ridge', 'ridge'], ['End it', 'stop']]) spawn.add({ go: () => tryHerring(where) }, 'go').name(name);
  const family = gui.addFolder('Orcas (to find them)');
  family.add({ go: () => findWhales(false, 'orca') }, 'go').name('Are any passing?');
  family.add({ go: () => findWhales(true, 'orca') }, 'go').name('Have them come, and take me there');
  family.add({ go: () => haveItBreach('orca') }, 'go').name('Have one breach');
  for (const [name, kind] of [['Eagles', 'eagles'], ['Ravens', 'ravens'], ['Gulls', 'gulls'], ['Thrushes', 'thrushes'], ['Wrens', 'wrens'], ['Chickadees', 'chickadees'], ['Squirrels', 'squirrels'], ['Owls', 'owls'], ['Loons', 'loons'], ['Harlequin ducks', 'harlequins'], ['Goldeneyes', 'goldeneyes'], ['Herons', 'herons'], ['Grouse', 'grouse'], ['Otters', 'otters'], ['Minks', 'minks'], ['Sea otters', 'seaOtters']]) {
    const e = gui.addFolder(`${name} (to find them)`);
    e.add({ go: () => findBird(kind, false) }, 'go').name('Where is the nearest?');
    e.add({ go: () => findBird(kind, true) }, 'go').name('Take me near one');
    if (kind === 'owls') e.add({ go: haveItHoot }, 'go').name('Have the nearest one hoot');
    if (kind === 'loons') e.add({ go: haveItWail }, 'go').name('Have the nearest one call');
    if (kind === 'grouse') e.add({ go: haveHimHoot }, 'go').name('Have the nearest one hoot');
    if (kind === 'herons') e.add({ go: haveItCroak }, 'go').name('Have the nearest one croak');
  }
  const e = gui.addFolder('Mountain goats (to find them)');
  e.add({ go: () => findGoats(false) }, 'go').name('Where are the nearest?');
  e.add({ go: () => findGoats(true) }, 'go').name('Take me near them');
  const bear = gui.addFolder('Brown bear (to find him)');
  bear.add({ go: () => findBear(false) }, 'go').name('Where is he?');
  bear.add({ go: () => findBear(true) }, 'go').name('Have him come, and take me near him');
  const s = gui.addFolder('UFO (to try it out)');
  for (const [name, kind] of [['A light in the sky', 'pass'], ['Come for Bigfoot', 'take']]) s.add({ go: () => callUfo(kind) }, 'go').name(name);
  const q = gui.addFolder('Quality');
  q.add(quality, 'scale', 0.5, 1, 0.05).name('Render scale').listen().onChange((v) => options.set('scale', v));
  q.add(quality, 'shadows').name('Shadows').listen().onChange((on) => options.set('shadows', on));
  q.add(quality, 'bloom').name('Bloom').listen().onChange((on) => options.set('bloom', on));
  q.add(quality, 'taa').name('Temporal AA').onChange((on) => { taa.enabled = on; taa.reset = true; });
  q.add(quality, 'msaa', { Off: 0, '2×': 2, '4×': 4 }).name('Multisampling').onChange(applyMsaa);
  q.add(flora.settings, 'near', 50, 200, 5).name('Full-detail trees (m)').onChange(() => { flora.dirty = true; });
  q.add(flora.settings, 'trees').name('Trees').onChange(() => { flora.dirty = true; });
  q.add(flora.settings, 'grass').name('Grass').onChange((on) => { flora.grass.mesh.visible = on; });
  q.add(flora.settings, 'brush').name('Underbrush').onChange(() => { flora.brushDirty = true; });
  q.add(flora.settings, 'tall').name('Tall grass').onChange(() => { flora.tallDirty = true; });
  q.add(flora.settings, 'impostorFar', 600, 4000, 100).name('Tree distance (m)').onChange(() => { flora.dirty = true; });
  q.close();
}
const overHost = h('p', { class: 'ui-dim' }, 'Your game will end for everyone in it.');
const over = ui.menu({
  id: 'over', title: 'Start over?',
  build: (body) => body.append(h('div', { class: 'ui-stack over' },
    h('p', {}, 'This clears the whole island, friends’ tents included, and empties your pack. Trees and wood grow back as they were. Your logbook and your camps on other islands are kept.'),
    h('p', { class: 'ui-dim' }, 'It can’t be undone.'), overHost,
    h('div', { class: 'ui-row' }, button('Keep my camp', () => over.close(), { main: true }), button('Start over', () => { net.leave(true); saves.clear(); again(); location.reload(); })))),
  refresh: () => { overHost.hidden = net.role !== 'host'; },
});
/** Back to the main menu: the page again, on your own island, with the title screen up while it loads. */
function toTitle() {
  if (started && !away) saves.write();
  net.leave(true);
  again();
  location.href = location.pathname;
}
/** To another island of your own: the page again, building that one, and straight onto it. */
function sailTo(seed) {
  islands.settle(seed);
  sessionStorage.setItem(ARRIVE, String(seed));
  again();
  location.href = location.pathname;
}
const leaveSays = h('p', {});
const leave = ui.menu({
  id: 'leave', title: 'Leave this game?',
  build: (body) => body.append(h('div', { class: 'ui-stack over' }, leaveSays,
    h('div', { class: 'ui-row' }, button('Stay', () => leave.close(), { main: true }), button('Main menu', toTitle)))),
  refresh: () => { leaveSays.textContent = net.role === 'host' ? 'Your game will end for everyone in it. Your camp is saved.' : 'You’ll leave your friend’s game and go back to your own island.'; },
});
const pause = pauseMenu(ui, { net, seed: SEED, options: optionsMenu, toTitle: () => (net.role === 'solo' ? toTitle() : leave.show({ back: pause })) });
ui.onEsc = () => { if (started && !sleep.asleep) pause.show({ mouse: true }); };

// ---------------------------------------------------------------- the loop
let eyes = null;                  // shutting them to sleep, and opening them again (ui/sleepView.js)
let drawn = null;                 // ms: when the last frame was for
let time = 0;
let outside = 1.05;               // the exposure out in the open
const DEEP = 3.2;                 // …and deep in a cave
let lightDirty = true, lastHour = -1, envTimer = 0, frames = 0, fpsTime = 0;
let started = false;                    // stepped in from the title screen: the world's time runs, and it's saved
// The title screen stays up until the island stands complete round the camera, trees and all, and has been drawn like that:
// else they'd grow up around you in your first seconds there. Then it waits for all the rest there is to load as well (`rest`),
// so that nothing is left for when you're playing: better to wait here, with the theme song.
const CALM = 3;                         // frames drawn of it complete before it counts, so the graphics card has got through one as well
const PATIENCE = 30000;                 // ms: something must be wrong if it gets no further for this long, and it's opened as it is
let calm = 0, here = false;             // such frames in a row; and is everything here?
let waited = 0, looked = 0, got = '';   // ms it has got no further; when we last looked, and how far it was
let built = 0;                          // the shaders of what isn't out yet: 0 not begun, 0.5 being made, 1 done
const lost = new Set();                 // the animals that couldn't be loaded
const creatures = () => [deerView, sealView, seaLionView, humpbackView, orcaView, bearView, ...birdViews.map(([v]) => v), bigfootView, ufoView];
/** What there is besides, and how much of it is done, 0..1. Each is looked at every frame, and sees to its own next step. */
const rest = [
  ['Waking the animals…', () => { const all = creatures(); return all.filter((v) => v.ready || lost.has(v)).length / all.length; }],
  // (tools, food, fish, the animals' other coats…: they'd be made the first time each was seen, and hold up that frame)
  ['Packing your gear…', (before) => { if (before === 1 && !built) { built = 0.5; compile(scene).catch((e) => console.error('shaders:', e)).then(() => { built = 1; }); } return built; }],
  ['Drawing the map…', () => minimap.stock()],
  ['Scouting the cliffs…', () => (net.role === 'client' ? 1 : goats.scout(bigfoot.people()))],      // (the host's goats, in a friend's game)
  ['Tuning in the sounds…', () => (sound.on ? sound.share : 1)],
];
const waiting = [];                     // who wants to know
/** Is it ready to step onto? If not, a promise that it will be. */
const ready = () => here || new Promise((r) => waiting.push(r));
/** You've been put down somewhere else on it: what's there has to come in first. */
function resettle() { calm = waited = 0; here = false; }
/** After each frame behind the title screen. */
function settle() {
  const since = drawn - looked;
  looked = drawn;
  if (here) return;
  if (calm < CALM) calm = terrain.whole && flora.settled && (calm || !terrain.loading) ? calm + 1 : 0;
  const land = calm >= CALM, done = [];
  if (land) for (const [, how] of rest) done.push(how(done.at(-1)));       // the forest has the workers to itself until it's there
  const far = land ? done.reduce((a, b) => a + b, 0) / rest.length : 0, now = `${terrain.drawn} ${flora.waiting} ${calm} ${far}`;
  waited = now === got ? waited + Math.min(since, 2000) : 0;                // (no frames come while the page is in the background: that isn't waiting)
  got = now;
  here = (land && done.every((k) => k === 1)) || waited > PATIENCE;
  if (!here) {
    const next = land ? rest[done.findIndex((k) => k < 1)][0] : terrain.whole ? 'Growing the forest…' : null;
    if (next) document.getElementById('loading-text').textContent = next;
    showLoad(LOAD_FIRST + (1 - LOAD_FIRST) * (land ? 0.4 + 0.59 * far : 0.4 * flora.share));
    return;
  }
  showLoad(1);
  document.getElementById('loading-text').textContent = 'The island is ready.';
  for (const r of waiting.splice(0)) r();
}
const hud = { fps: document.getElementById('fps'), where: document.getElementById('where') };

/** at: the moment the display means this frame for. Go by that, not by when the code gets round to running: that
 *  wanders by some ms from one frame to the next, and at speed everything would lurch along with it. */
function loop(at) {
  requestAnimationFrame(loop);
  if (pace.behind()) return;
  if (title.up && calm >= CALM && at - drawn < (here ? 100 : 30)) return;      // behind the title screen: only enough to go on loading
  const dt = drawn === null ? 0 : Math.min(Math.max(at - drawn, 0) / 1000, 0.1);
  drawn = at;
  frame(dt);
  pace.sent(dt);
}

// Left to itself, the browser goes on taking frames faster than a busy graphics card can draw them, until the queue
// is full and everything waits: three quick frames, then a stop of 50 to 100 ms. So no new one is begun while two are
// still being drawn, and they come out evenly instead. (Three, while it nearly keeps up: being strict then would
// only drop frames.)
const pace = {
  on: true, queue: [], usual: 1 / 60,       // usual: s a frame has been taking lately
  behind() {
    const gl = renderer.getContext(), q = this.queue;
    while (q.length && (gl.isContextLost() || gl.getSyncParameter(q[0], gl.SYNC_STATUS) === gl.SIGNALED)) gl.deleteSync(q.shift());
    return this.on && q.length >= (this.usual > 0.02 ? 2 : 3);
  },
  sent(dt) { this.usual += (dt - this.usual) * 0.05; const gl = renderer.getContext(), s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (s) { this.queue.push(s); gl.flush(); } },
};

/** The herring spawn: the water, the fish, and who has come. Drawing them in full is what costs, so that's for the nearest: the rest of the birds are simple ones, all in one drawing, and
 *  the seals and sea lions are too small to see. */
const INFULL = { gulls: 30, eagles: 85, ducks: 42, ravens: 70, seals: 95, lions: 150 }, ATMOST = 14;       // m, and gulls at once
const visitors = { gulls: [], eagles: [], ducks: [], ravens: [], seals: [], lions: [], whales: [], far: { gulls: [], eagles: [], ducks: [] } };
function gatherHerring() {
  const now = herring.state, all = now && crowd.now({ gull: gullView.B.K, eagle: eagleView.B.K, raven: ravenView.B.K }), c = camera.position;
  gathered = all ? visitors : null;
  for (const k of ['gulls', 'eagles', 'ducks']) visitors.far[k].length = 0;
  if (all) {
    for (const k in INFULL) {
      const near = visitors[k], far = visitors.far[k];
      near.length = 0;
      for (const d of all[k]) {
        const x = d.x - c.x, z = d.z - c.z, m = Math.hypot(x, z, d.y - c.y);
        d.off_ = m / (lens.takes(x, z, 1, 0.1) ? lens.zoom : 1) / (d.full ? 1.15 : 1);                // (how near it looks; and one that's drawn in full stays so a little longer)
        if (d.off_ < INFULL[k]) near.push(d); else { d.full = false; if (d.how !== 'under') far?.push(d); }
      }
      if (k === 'gulls' && near.length > ATMOST) { near.sort((a, b) => a.off_ - b.off_); for (const d of near.splice(ATMOST)) { d.full = false; far.push(d); } }
      for (const d of near) d.full = true;
    }
    visitors.whales = all.whales;
  }
  herringView.update(camera, now, time, birdsight.people(), visitors.far);
}
/** Those a view is to draw: the ones that live here, and any that have come for the herring. */
const besides = (all, come) => (come?.length ? [...all, ...come] : all);

/** One frame, dt seconds after the last. */
function frame(dt) {
  time += dt;
  atmos.uTime.value = time;

  if (state.hour !== lastHour) { lastHour = state.hour; lightDirty = true; }
  controls.update(dt);
  if (rideHands) rideHands.update(dt);
  if (glass) { glass.update(dt); scenePass.field = glass.field; } else camera.updateMatrixWorld();
  avatars.update(net.players, net.renderTime(), dt);
  if (started && net.role !== 'client') { bigfoot.step(dt); deer.step(dt); seals.step(dt); seaLions.step(dt); humpbacks.step(dt); orcas.step(dt); bears.step(dt); for (const b of birds) b.step(dt); }
  if (started) ufo.step(dt, net.role !== 'client');
  swimView.update(dt, time, net.players);
  const him = bigfoot.where(net.role === 'client', net.renderTime());
  gatherHerring();
  bigfootView.update(camera, dt, him);
  deerView.update(camera, dt, deer.where(net.role === 'client', net.renderTime()));
  sealView.update(camera, dt, besides(seals.where(net.role === 'client', net.renderTime()), gathered?.seals));
  seaLionView.update(camera, dt, besides(seaLions.where(net.role === 'client', net.renderTime()), gathered?.lions));
  orcaView.update(camera, dt, orcas.where(net.role === 'client', net.renderTime()));          // (before the humpbacks', whose water it stirs)
  bearView.update(camera, dt, bears.where(net.role === 'client', net.renderTime()));
  humpbackView.update(camera, dt, besides(humpbacks.where(net.role === 'client', net.renderTime()), gathered?.whales));
  const guests = gathered && new Map([[gullView, gathered.gulls], [eagleView, gathered.eagles], [ravenView, gathered.ravens], [harlequinView, gathered.ducks.filter((d) => !d.golden)], [goldeneyeView, gathered.ducks.filter((d) => d.golden)]]);
  for (const [view, kind] of birdViews) view.update(camera, dt, besides(kind.where(net.role === 'client', net.renderTime()), guests?.get(view)));
  eyeShine.update(sealView.sparks.length || seaLionView.sparks.length || owlView.sparks.length || otterView.sparks.length || minkView.sparks.length || seaOtterView.sparks.length || goatView.sparks.length || bearView.sparks.length ? [...deerView.sparks, ...sealView.sparks, ...seaLionView.sparks, ...owlView.sparks, ...otterView.sparks, ...minkView.sparks, ...seaOtterView.sparks, ...goatView.sparks, ...bearView.sparks] : deerView.sparks);
  weather.bigfoot = him ? Math.hypot(him.x - camera.position.x, him.z - camera.position.z) : Infinity;   // fog near him is not like other fog

  const changing = weather.update(dt, camera, time, weatherClock());
  if (changing) lightDirty = true;
  const w = weather.now;
  terrainUniforms.uWet.value = w.wet;
  terrainUniforms.uSnowCover.value = w.snowCover;
  terrainUniforms.uSnow.value.set(w.snowCover, w.snow1, w.snow2, w.snow3);
  oceanUniforms.uWaveK.value = w.wave;
  oceanUniforms.uChop.value = w.chop;
  floraUniforms.uWindK.value = w.wind;

  if (lightDirty) {
    const L = updateAtmosphere(state.hour, w);
    csm.lightDirection.copy(L.dir).negate();
    csm.lights.forEach((l) => { l.color.copy(L.color); l.intensity = 1; });
    scene.environmentIntensity = L.envIntensity;
    skylight.color.copy(atmos.uZenith.value).lerp(atmos.uHorizon.value, 0.5);
    skylight.groundColor.copy(atmos.uGround.value);
    skylight.intensity = L.skylight;
    outside = 1.05 + 2.2 * L.night * L.night + 0.35 * L.twilight;   // eyes adjust to the dark
    envTimer -= dt;
    if (envTimer <= 0) { scene.environment = env.update(); envTimer = 0.25; lightDirty = false; }
  }
  if (atmos.uFlash.value > 0) scene.environmentIntensity = 1 + atmos.uFlash.value * 3;

  caveView.update(camera, dt);
  renderer.toneMappingExposure = outside + (Math.max(outside, DEEP) - outside) * caveView.dark;                    // …and to a cave's
  terrain.update(camera);
  flora.update(camera);
  looseView.update(camera);
  snagView.update(camera, time, dt);
  if (snagView.thump > 0.02) controls.nudge((Math.random() - 0.5) * 0.012 * snagView.thump, (Math.random() - 0.5) * 0.008 * snagView.thump);
  if (bigfootView.thump > 0.02) controls.nudge((Math.random() - 0.5) * 0.02 * bigfootView.thump, (Math.random() - 0.5) * 0.013 * bigfootView.thump);
  tentView.update(camera, time, dt, w.wind, renderer.toneMappingExposure);
  atvView.update(camera, dt, renderer.toneMappingExposure, atmos.uNight.value);
  boatView.update(camera, dt, renderer.toneMappingExposure, atmos.uNight.value);
  canoeView.update(camera, dt, renderer.toneMappingExposure, atmos.uNight.value);
  flashlights.update(renderer.toneMappingExposure);
  aimLamps([...atvView.lamps, ...flashlights.lamps], camera, caves);
  const gloom = Math.max(atmos.uNight.value, caveView.dark);         // how dark it is where the eyes are
  fireView.update(camera, time, dt, state.dayMinutes, w.rain, renderer.toneMappingExposure, gloom);
  fireShadows.update(fireView.lit[0]?.size > 0.05 ? fireView.lit[0] : null, camera, time);
  firePass.update(w.wind, renderer.toneMappingExposure, gloom);
  ufoView.update(camera, time, dt, renderer.toneMappingExposure);
  ufoPass.prepare(renderer, firePass.target);
  ufoPass.update(time, renderer.toneMappingExposure);
  paint.fireGain = renderer.toneMappingExposure; paint.under = caveView.dark;
  fishing.update(dt, time);
  fishingView.update(dt, time);
  cook.update(dt, time);
  hands.update(time);
  eyes?.();
  cookView.update(dt, time, cook.target, renderer.toneMappingExposure);
  axe.update(dt);
  ocean.update(camera);
  if (started) minimap.update();
  if (started) { soundscape.update(dt, time); doings.update(dt); }
  updateShadows();
  rainfall.update(time, w);
  taa.begin(time);
  composer.render(dt);
  rainfall.draw(renderer);
  taa.end();

  if (title.up) settle();
  frames++; fpsTime += dt;
  if (fpsTime > 0.5) {
    const p = camera.position;
    hud.fps.textContent = `${Math.round(frames / fpsTime)} fps · ${terrain.drawn} tiles · ${flora.counts.near} trees near, ${flora.counts.far} far · ${flora.counts.grass} grass · ${flora.counts.brush} brush · ${flora.counts.tall} tall grass · ${terrain.loading} jobs waiting`;
    hud.where.textContent = `${rideHands.on ? ({ boat: 'boating', canoe: 'canoeing' }[rideHands.on.kind] ?? 'riding') : controls.climbing ? 'climbing' : controls.swimming ? 'swimming' : caving.inside ? 'in a cave' : controls.mode}${controls.mode === 'walk' && controls.capsLock ? ' (Caps: W walks)' : ''}${controls.autoRun ? ' (auto-run)' : ''} · x ${p.x.toFixed(0)} z ${p.z.toFixed(0)} · ${p.y.toFixed(0)} m up · ${clockText(state.hour)}`;
    frames = 0; fpsTime = 0;
  }
}

// ---------------------------------------------------------------- the title screen, and stepping in
/** Everything but the title screen and menus is out of reach while it's up: the keyboard can't wander behind it. */
function quietBehind(on) { for (const el of document.body.children) if (el.id !== 'loading' && el.tagName !== 'DIALOG') el.inert = on; }
// keys pressed on the title screen are its own: none reach the game (whose listeners are on the window)
document.addEventListener('keydown', (e) => { if (title.up) e.stopPropagation(); });
const title = new Title({
  ready, net, islands, seed: SEED, sailTo, home: toTitle, arriving, options: optionsMenu, hiker: hiker.menu, join: params.get('join'), name: params.get('name'),
  enter: () => {
    started = true;
    if (!away) islands.visit(SEED);
    quietBehind(false);
    endLoad();
    theme.leave();
    news.splice(0).forEach(tell);
    ui.takeMouse();
    if (net.role === 'host') ui.toast(`Friends join with code ${net.code}. Esc shows it again.`, { id: 'net', time: 9000 });
  },
});
quietBehind(true);

start().then(() => { if (title.up) quietBehind(true); }).catch((e) => { console.error(e); say(`Something went wrong: ${e.message}`); });
/** Render n frames back to back, waiting for the GPU each time: ms per frame, draw calls, triangles. */
function bench(n = 40) {
  const gl = renderer.getContext(), px = new Uint8Array(4);
  renderer.info.autoReset = false;
  const times = [];
  let calls = 0, tris = 0;
  for (let i = 0; i < n; i++) {
    renderer.info.reset();
    const t0 = performance.now();
    updateShadows();
    composer.render(1 / 60);
    rainfall.draw(renderer);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    times.push(performance.now() - t0);
    calls = renderer.info.render.calls; tris = renderer.info.render.triangles;
  }
  renderer.info.autoReset = true;
  times.sort((a, b) => a - b);
  return { ms: +times[Math.floor(n / 2)].toFixed(1), calls, tris };
}

/** Play s seconds at once, at 30 frames a second: for checking things when the page is in the background. */
function play(s) { for (let i = 0; i < s * 30; i++) { tick(1 / 30); frame(1 / 30); } }

// for checking from the console
Object.assign(window, { app: { herring, herringView, crowd, tryHerring, course, bears, bearView, findBear, humpbacks, humpbackView, orcas, orcaView, findWhales, waterViews: { loon: loonView, harlequin: harlequinView, goldeneye: goldeneyeView }, waterbirds, herons, heronView, grouse, grouseView, otters, otterView, minks, minkView, seaOtters, seaOtterView, goats, goatView, findBird, findGoats, bench, play, pace, shadowTurns, csm, lighting, renderer, scene, camera, composer, atmosPass, taa, controls, state, weather, rainfall, island, ground, caving, get caves() { return caves; }, get caveView() { return caveView; }, net, ui, saves, minimap, pack, loose, fires, cooking, get cook() { return cook; }, get cookView() { return cookView; }, felling, tents, sleep, tentView, get tentHands() { return tentHands; }, vehicles, atvView, boatView, canoeView, bigfoot, bigfootView, deer, deerView, seals, sealView, seaLions, seaLionView, findSeaLions, findRockSeals, eagles, eagleView, ravens, ravenView, gulls, gullView, thrushes, thrushView, wrens, wrenView, chickadees, chickadeeView, squirrels, squirrelView, owls, owlView, eyeShine, ufo, ufoView, ufoPass, get rideHands() { return rideHands; }, Net, looseView, get snagView() { return snagView; }, get axe() { return axe; }, get swimView() { return swimView; }, get fishing() { return fishing; }, get fishingView() { return fishingView; }, get flashlights() { return flashlights; }, get glass() { return glass; }, fireView, firePass, get fireShadows() { return fireShadows; }, get hands() { return hands; }, get avatars() { return avatars; }, get terrain() { return terrain; }, get flora() { return flora; }, get waterfalls() { return waterfalls; }, paint, sound, theme, soundscape, get doings() { return doings; }, setLook, goTo, bring, weatherClock, HALF } });
