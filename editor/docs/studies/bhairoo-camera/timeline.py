"""Per-reel camera timeline chart: zoom level and scroll position over time, moves shaded, transitions marked.
  python -I timeline.py ref-1 [ref-2 ...]  -> timeline-<ref>.png"""
import sys, json, csv, math
import numpy as np
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
for ref in sys.argv[1:]:
    rows = list(csv.DictReader(open(ref + '.csv'))); J = json.load(open(ref + '.json')); fps = J['summary']['fps']
    t = np.array([float(r['t']) for r in rows]); s = np.array([float(r['s']) for r in rows]); dy = np.array([float(r['dy']) for r in rows])
    brk = np.array([r['state'] == 'break' for r in rows]); s[brk] = 1; dy[brk] = 0
    zoom = np.exp(np.cumsum(np.log(s))); scroll = np.cumsum(-dy)
    fig, ax = plt.subplots(2, 1, figsize=(14, 4.6), dpi=120, sharex=True, facecolor='#1e1e1e')
    for a in ax:
        a.set_facecolor('#1e1e1e'); a.tick_params(colors='#bbb'); [sp.set_color('#555') for sp in a.spines.values()]
        for m in J['moves']: a.axvspan(m['t0'], m['t0'] + m['dur'], color='#4a90e2', alpha=0.22, lw=0)
        for tr in J['transitions']: a.axvline(tr['t'], color='#ff5a5f', lw=1.6)
    ax[0].plot(t, zoom, color='#fff', lw=2); ax[0].set_ylabel('zoom (×)', color='#bbb'); ax[0].set_yscale('log')
    ax[1].plot(t, scroll, color='#f5a623', lw=2); ax[1].set_ylabel('scroll (px)', color='#bbb'); ax[1].set_xlabel('seconds', color='#bbb')
    sm = J['summary']
    ax[0].set_title(f"{ref}: camera moving {round(sm['share_camera_moving']*100)} % of the time · still {round(sm['share_still']*100)} % · {sm['moves']} moves (blue) · {sm['transitions']} transitions (red)", color='#eee', loc='left')
    plt.tight_layout(); plt.savefig(f'timeline-{ref}.png', facecolor='#1e1e1e'); plt.close()
    print('ok', ref)
