"""The rock of cliff faces: broken faces and ledges, baked as one more ground layer.

    blender -b --factory-startup -P blender/cliff.py

Writes assets/textures/cliff_albedo.png and cliff_data.png, laid out as textures.py lays out the rest
(data: R, G the normal, B the height). It repeats every TILE meters each way, and v is always up: the
game hangs it on faces only, so ledges can catch the light and what's under them can lie in shadow.
The game draws it twice, the second time several times larger, so it has to look right at both sizes.
It is broken rock, not blocks: flat faces that meet at sharp creases, ledges that come and go, few cracks.
(Beds cut into blocks with a crack round each look like a wall somebody built.)
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

RES = 1024
TILE = 12.0                      # m across (LSCALE in src/render/terrainMaterial.js)
PX = TILE / RES                  # m to a pixel
rng = np.random.default_rng(1701)
v0, u0 = np.meshgrid((np.arange(RES) + 0.5) * PX, (np.arange(RES) + 0.5) * PX, indexing="ij")      # row 0 is the foot
FREQ = np.hypot(np.fft.fftfreq(RES)[:, None], np.fft.rfftfreq(RES)[None, :]) / PX                  # cycles to a meter


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, r):
    """Gaussian, r meters, round the edges."""
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (np.pi * r * FREQ) ** 2), s=a.shape)


def noise(lo, hi, fall=1.0, stretch=1.0):
    """Noise that repeats, of features lo..hi meters across, 0 on average, 1 its standard deviation. stretch: that much longer along v."""
    f = np.hypot(np.fft.fftfreq(RES)[:, None] * stretch, np.fft.rfftfreq(RES)[None, :]) / PX
    band = np.where((f >= 1 / hi) & (f <= 1 / lo), np.maximum(f, 1e-6) ** -(1 + fall), 0)
    n = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((RES, RES))) * band, s=(RES, RES))
    return (n - n.mean()) / n.std()


def facets(size, tall, lean, sign, warp):
    """A surface chipped into flat faces that meet at sharp creases: the outermost (sign 1) or innermost (-1) of many tilted
    planes, each reaching about `size` meters (`tall` times that up and down). Returns how far out it stands (m), and a random number for each face."""
    u = u0 + warp * noise(size * 0.12, size * 1.5, 0.9)
    v = v0 + warp * noise(size * 0.12, size * 1.5, 0.9)
    nu, nv = round(TILE / size), round(TILE / (size * tall))
    h, tone = np.full_like(u, -1e9), np.zeros_like(u)
    ru, rv = int(min(2.4 * size, TILE / 2) / PX), int(min(2.4 * size * tall, TILE / 2) / PX)
    for j in range(nv):
        for i in range(nu):
            pu, pv = (i + rng.uniform(0.05, 0.95) + 0.5 * (j % 2)) * TILE / nu, (j + rng.uniform(0.05, 0.95)) * TILE / nv
            I = np.arange(int(pu / PX) - ru, int(pu / PX) + ru + 1)[:RES] % RES
            J = np.arange(int(pv / PX) - rv, int(pv / PX) + rv + 1)[:RES] % RES
            w = np.ix_(J, I)
            du = (u[w] - pu + TILE / 2) % TILE - TILE / 2
            dv = (v[w] - pv + TILE / 2) % TILE - TILE / 2
            gu, gv = rng.uniform(-lean, lean), rng.uniform(-lean, lean) * 0.7
            y = rng.uniform(-0.3, 0.3) * lean * size + gu * du + gv * dv \
                - lean * size * ((du * du + (dv / tall) ** 2) / (1.25 * size) ** 2) ** 2          # flat, then falling away fast where the next takes over
            hit = y > h[w]
            h[w] = np.where(hit, y, h[w])
            tone[w] = np.where(hit, rng.uniform(), tone[w])
    return sign * h, tone


def ledges(every, step, run):
    """Beds that weather back at different rates: the rock steps in and out up the face, along lines that come and go."""
    v = v0 + 0.30 * noise(2, 9, 1.0) + 0.035 * noise(0.08, 1.2, 0.8)
    n = round(TILE / every)
    w = rng.uniform(0.35, 1.7, n)
    V = np.concatenate([[0], np.cumsum(w * TILE / w.sum())])
    out, crack = np.zeros_like(v), np.zeros_like(v)
    for b in range(n):
        d = (v - V[b] + TILE / 2) % TILE - TILE / 2              # above (+) or below (-) this line
        here = smooth(-0.3, 1.0, noise(1.5, run, 1.0))             # how much of a ledge there is along it
        s = rng.uniform(0.4, 1.0) * step
        # it stands out most just under the line, and lies back over the next stretch above it
        out += s * here * np.where(d < 0, np.exp(d / 0.9), -0.9 * np.exp(-d / 0.45) * smooth(-0.02, 0.0, d))
        crack = np.maximum(crack, np.exp(-(d / 0.022) ** 2) * smooth(0.5, 1.4, noise(0.6, 4)) * here)
    return out, crack


def joints(n):
    """A few long cracks up and down the face that come and go."""
    out = np.zeros_like(u0)
    for _ in range(n):
        u = u0 - rng.uniform(0, TILE) + 0.45 * noise(1.2, 9, 1.1) + 0.03 * noise(0.06, 0.8, 0.7)
        d = (u + TILE / 2) % TILE - TILE / 2
        out = np.maximum(out, np.exp(-(d / rng.uniform(0.018, 0.04)) ** 2) * smooth(0.2, 1.0, noise(1.0, 6)))
    return out


big, tb = facets(2.3, 1.4, 0.55, 1, 0.10)                          # buttresses and corners
cut, tc = facets(1.6, 1.2, 0.40, -1, 0.07)                         # hollows where blocks have come away
mid, tm = facets(0.75, 0.9, 0.50, 1, 0.03)                        # broken faces
small, ts = facets(0.28, 0.8, 0.42, 1, 0.012)
ledge, bedcrack = ledges(1.5, 0.30, 7)
crack = joints(5)

# some of it is clean, and some shattered
broken = smooth(-0.7, 0.9, noise(1.0, 5, 0.8))
rough = 0.007 * noise(0.03, 0.9, 1.1) + 0.002 * noise(0.03, 0.6, 0.6, stretch=0.4)
h = big + 0.7 * cut + ledge + mid * (0.3 + 0.7 * broken) + small * (0.15 + 0.75 * broken) + rough
h = blur(h, 0.010)                                                  # edges a little worn
h -= 0.09 * crack + 0.05 * bedcrack
h -= blur(h, 5.0) * 0.6                                             # level overall, so that repeats don't show

gv = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * PX)
gu = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * PX)
steep = np.hypot(gu, gv)
hold = np.minimum(1, 1.5 / np.maximum(steep, 1e-6))                                              # no more upright than this
nx, ny = -gu * hold, -gv * hold
ln = np.sqrt(nx * nx + ny * ny + 1)
nx, ny = nx / ln, ny / ln

# how open each spot is: hollows are dark, and so is whatever has rock standing out over it
open_ = np.ones_like(h)
for r, k in ((0.05, 1.1), (0.18, 0.9), (0.6, 0.7)):
    open_ *= np.clip(1 - k * np.maximum(blur(h, r) - h, 0) / r, 0.25, 1)
over = np.zeros_like(h)
for d in (2, 4, 7, 11, 17, 26, 40, 60):
    for side in (-0.5, 0, 0.5):
        over += np.arctan(np.maximum(np.roll(h, (-d, round(side * d)), (0, 1)) - h, 0) / (d * PX))
over = blur(over / 24, 0.012)
shade = open_ * np.clip(1 - 1.15 * over, 0.3, 1)

# colour: grey stone, each block its own tone, warmer here and colder there, rust along the cracks, pale fresh breaks
tone = 0.5 + 0.10 * (tb - 0.5) + 0.12 * (tc - 0.5) + 0.12 * (tm - 0.5) * broken + 0.10 * (ts - 0.5) * broken + 0.06 * noise(0.4, 5, 0.8) + 0.03 * noise(0.03, 0.4, 0.4)
tone += 0.10 * np.clip(ny, -0.5, 0.6)                                                            # dust and light on what faces up
stops = np.array([0.15, 0.4, 0.6, 0.9])
ramp = np.array([(0.085, 0.080, 0.074), (0.165, 0.155, 0.139), (0.245, 0.230, 0.205), (0.360, 0.340, 0.305)])
col = np.stack([np.interp(tone, stops, ramp[:, c]) for c in range(3)], -1)
warm = smooth(0.1, 1.6, noise(0.8, 6, 0.8))[..., None] * 0.45
col = col * (1 - warm) + col * np.array([1.28, 0.98, 0.74]) * warm
seams = np.clip(blur(np.maximum(crack, bedcrack), 0.07) * 4, 0, 1)
rust = (seams * smooth(-0.3, 1.0, noise(0.4, 4)))[..., None]
col = col * (1 - 0.45 * rust) + np.array([0.21, 0.125, 0.07]) * 0.45 * rust
lichen = (smooth(1.25, 1.7, noise(0.08, 1.4, 0.7)) * smooth(0.6, 0.9, open_) * 0.4)[..., None]
col = col * (1 - lichen) + np.array([0.25, 0.25, 0.17]) * lichen
col *= (0.22 + 0.78 * shade)[..., None]
col *= (1 - 0.6 * np.maximum(crack, bedcrack))[..., None]

lo, hi = np.percentile(h, 0.5), np.percentile(h, 99.5)
one = np.ones((RES, RES, 1), np.float32)
C.save_png(np.concatenate([C.to_srgb(col), one], -1), os.path.join(C.TEX_OUT, "cliff_albedo.png"))
C.save_png(np.concatenate([np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, np.clip((h - lo) / (hi - lo), 0, 1)], -1), one], -1), os.path.join(C.TEX_OUT, "cliff_data.png"))
print("mean colour (linear)", col.mean((0, 1)).round(4), "height mean", ((h - lo) / (hi - lo)).mean().round(3), "relief", round(float(hi - lo), 2), "m")
