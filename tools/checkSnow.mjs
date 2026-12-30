// Snow on the ground (world/weatherModel.js, `ground`): it builds up by degrees, at every height, with no leaps; it
// lies in the end, and it melts. Run: node tools/checkSnow.mjs [seed]
import { WeatherModel, SNOW_AT } from '../src/world/weatherModel.js';

const seed = Number(process.argv[2] ?? 1701), model = new WeatherModel(seed), DAYS = 120, STEP = 1 / 60;      // an hour is a minute of play: a second of it at a time
let bad = 0;
const say = (what, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; };

let was = null, leap = 0, white = SNOW_AT.map(() => 0), n = 0, order = true;
const since = SNOW_AT.map(() => null), soonest = SNOW_AT.map(() => Infinity), patches = SNOW_AT.map(() => Infinity), times = SNOW_AT.map(() => 0), lain = SNOW_AT.map(() => false);
for (let t = 24; t < 24 * DAYS; t += STEP) {
  const { snow } = model.ground(t); n++;
  snow.forEach((v, i) => {
    if (was) leap = Math.max(leap, Math.abs(v - was[i]));
    if (i && v < snow[i - 1] - 0.02) order = false;
    if (v < 0.03) { since[i] = t; lain[i] = false; }
    if (v > 0.33 && since[i] !== null) patches[i] = Math.min(patches[i], t - since[i]);
    if (v > 0.67) { white[i]++; if (since[i] !== null && !lain[i]) { lain[i] = true; times[i]++; soonest[i] = Math.min(soonest[i], t - since[i]); } }
  });
  was = snow;
}
SNOW_AT.forEach((y, i) => console.log(`     ${y} m: white ${times[i]} times in ${DAYS} days, ${((100 * white[i]) / n).toFixed(0)}% of the time; from bare ground, patches after ${patches[i].toFixed(1)} h at the soonest, white after ${soonest[i].toFixed(1)} h`));
say(`no leaps: at most ${(leap * 100).toFixed(1)}% in a second of play`, leap < 0.02);
say('never white within an hour and a quarter of bare ground', soonest.every((h) => h > 1.25));
say('patches first: never within half an hour', patches.every((h) => h > 0.5));
say('the higher, the more of it', order);
say('it does lie: now and then to the shore, oftener on the heights', times[0] > 0 && white[3] > white[0]);
say('and it melts', white[0] < n * 0.4);
const again = new WeatherModel(seed), at = 24 * 20 + 7.3; again.ground(at - 200); const a = JSON.stringify(again.ground(at));
say('the same for someone who comes later', JSON.stringify(new WeatherModel(seed).ground(at)) === a);
const hour = 12, to = model.find('snow', 24 + hour, hour), g = model.ground(to, to - 24 - hour).snow;
console.log(`     "Bring snow to the shore" from day 1, noon: ${g.map((v) => v.toFixed(2)).join(', ')} already lying`);
console.log(bad ? `${bad} FAILED` : 'PASS');
process.exit(bad ? 1 : 0);
