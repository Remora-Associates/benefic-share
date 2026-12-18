"""Pool the measured camera moves of the bhairoo references and find (1) which Benefic ease is closest, (2) the best cubic-bezier.
  python -I fitease.py <json...>   -> prints a report, writes ease-fit.json + ease-fit.png"""
import sys, json, math
import numpy as np
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt

N = 41; U = np.linspace(0, 1, N)
curves, meta = [], []
for f in sys.argv[1:]:
    for m in json.load(open(f))['moves']:
        travel = abs(m['dy']) + abs(m['dx']) + abs(math.log(m['zoom'])) * 1080
        if 15 <= m['frames'] <= 50 and travel >= 150:
            p = np.array(m['progress']); x = np.linspace(0, 1, len(p)); curves.append(np.interp(U, x, p)); meta.append((f.split('/')[-1][:-5], m['f0'], m['kind'], m['dur']))
C = np.array(curves); med = np.median(C, axis=0)

def bez(x1, y1, x2, y2):
    t = np.linspace(0, 1, 400); bx = 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t ** 2 * x2 + t ** 3; by = 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3
    return np.interp(U, bx, by)
lift = lambda f: (lambda p: np.clip(f(np.clip(p, 0, 1)), 0, 1.5))
expOut = lambda k: (lambda p: (1 - np.exp(-k * p)) / (1 - math.exp(-k)))
sCurve = lambda k: (lambda p: p ** k / (p ** k + (1 - p) ** k))
ENG = {'cruise': lambda p: p, 'glide': lambda p: 1 - (1 - p) ** 1.7, 'softInOut': sCurve(1.42), 'softLand': expOut(3.41), 'whip': lambda p: 1 - (1 - p) ** 2.52,
       'out3': lambda p: 1 - (1 - p) ** 3, 'inout': lambda p: np.where(p < .5, 4 * p ** 3, 1 - (-2 * p + 2) ** 3 / 2)}
rms = lambda a, b: float(np.sqrt(np.mean((a - b) ** 2)))
eng = sorted((np.mean([rms(ENG[k](U), c) for c in C]), k) for k in ENG)
best = (9, None); g = np.linspace(0, 1, 11)
for x1 in g:
    for y1 in np.linspace(0, 1.4, 15):
        for x2 in g:
            for y2 in np.linspace(0.6, 1.2, 7):
                e = rms(bez(x1, y1, x2, y2), med)
                if e < best[0]: best = (e, (round(x1, 2), round(y1, 2), round(x2, 2), round(y2, 2)))
b = best[1]; per = np.mean([rms(bez(*b), c) for c in C])
# speed profile: where the peak sits, how long the tail is (time from peak to 95 %)
vel = np.diff(med); pk = float(U[np.argmax(vel)]); t95 = float(U[np.argmax(med >= 0.95)])
rep = dict(moves=len(C), engine_fit=[(k, round(v, 3)) for v, k in eng], bezier=b, bezier_rms_median=round(best[0], 3), bezier_rms_each=round(per, 3),
           peak_speed_at=round(pk, 2), reaches_95pct_at=round(t95, 2), median_curve=[round(float(v), 3) for v in med], durations=sorted(m[3] for m in meta))
json.dump(rep, open('ease-fit.json', 'w'), indent=1)
fig, ax = plt.subplots(1, 2, figsize=(12, 5), dpi=130, facecolor='#1e1e1e')
for a in ax: a.set_facecolor('#1e1e1e'); a.tick_params(colors='#bbb'); [s.set_color('#555') for s in a.spines.values()]
for c in C: ax[0].plot(U, c, color='#4a90e2', alpha=0.18, lw=1)
ax[0].plot(U, med, color='#ffffff', lw=3, label='his median (%d moves)' % len(C))
ax[0].plot(U, bez(*b), color='#ff5a5f', lw=2, ls='--', label='cubic-bezier(%s, %s, %s, %s)' % b)
ax[0].plot(U, ENG[eng[0][1]](U), color='#4cb848', lw=2, ls=':', label='closest Benefic ease: ' + eng[0][1])
ax[0].set_title('Camera move progress (0 = start, 1 = landed)', color='#eee'); ax[0].legend(facecolor='#2a2a2a', labelcolor='#eee', fontsize=9)
ax[1].plot(U[1:], np.diff(med) / np.diff(U).mean(), color='#fff', lw=3, label='his speed')
ax[1].plot(U[1:], np.diff(bez(*b)) / np.diff(U).mean(), color='#ff5a5f', lw=2, ls='--', label='bezier speed')
ax[1].plot(U[1:], np.diff(ENG['softInOut'](U)) / np.diff(U).mean(), color='#f5a623', lw=2, ls=':', label='softInOut (Benefic default)')
ax[1].axvline(pk, color='#888', lw=1); ax[1].set_title('Speed through the move (peak at %d %%)' % round(pk * 100), color='#eee'); ax[1].legend(facecolor='#2a2a2a', labelcolor='#eee', fontsize=9)
for a in ax: a.set_xlabel('share of the move', color='#bbb')
plt.tight_layout(); plt.savefig('ease-fit.png', facecolor='#1e1e1e')
print(json.dumps({k: v for k, v in rep.items() if k != 'median_curve'}, indent=1))
