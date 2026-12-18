# compare.png: top = the R3 replica (M63c camera), bottom = the 1st Phorm before/after section swaps (2026-12-17), against his house curve.
#   cd docs/studies/bhairoo-camera && python -I cmp.py      (needs rep-his/rep-ours/rep-ours3.json (rep-ours2 = before the drag moved to house), ba-swaps-before/ba-swaps-house.json from camtrack.py)
import json, numpy as np
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
t=np.linspace(0,1,2000); x1,y1,x2,y2=.4,0,.2,1; bx=3*(1-t)**2*t*x1+3*(1-t)*t**2*x2+t**3; by=3*(1-t)**2*t*y1+3*(1-t)*t**2*y2+t**3
rms=lambda p: float(np.sqrt(np.mean((np.interp(np.linspace(0,1,len(p)),bx,by)-np.array(p))**2)))
# swap windows in the Phorm video: each swap starts at 1.3 + 2.4k + 1.05 s (make2.mjs), 30 fps; a move belongs to swap k if it starts within -0.2..+0.8 s of it
SW=[(1.3+2.4*k+1.05)*30 for k in range(5)]
def swaps(f):
    out=[[] for _ in SW]
    for m in json.load(open(f))['moves']:
        for k,s in enumerate(SW):
            if s-6<=m['f0']<=s+24: out[k].append(m)
    return out
fig,(a1,a2)=plt.subplots(2,1,figsize=(12,9.2),dpi=130,facecolor='#1e1e1e')
for ax in (a1,a2): ax.set_facecolor('#1e1e1e'); ax.tick_params(colors='#bbb'); [s.set_color('#555') for s in ax.spines.values()]; ax.plot(bx,by,color='#ff5a5f',lw=2,ls='--',label='target: cubic-bezier(0.4, 0, 0.2, 1)'); ax.set_xlabel('share of the move',color='#bbb'); ax.set_ylabel('progress',color='#bbb')
for f,c,l in [('rep-his.json','#ffffff','his R3 (same 10 s)'),('rep-ours.json','#f5a623','our replica before (softInOut)'),('rep-ours3.json','#4cb848','our replica now (camera + drag on house)')]:
    first=True
    for m in json.load(open(f))['moves']:
        if m['frames']<12: continue
        p=np.array(m['progress']); a1.plot(np.linspace(0,1,len(p)),p,color=c,lw=2.2,alpha=.9,label=l if first else None); first=False
a1.set_title('R3 replica, camera and drag on the house curve: our 3 moves sit on his (RMS '+' / '.join(f"{rms(m['progress']):.3f}" for m in json.load(open('rep-ours3.json'))['moves'] if m['frames']>=12)+')',color='#eee',loc='left')
B,N=swaps('ba-swaps-before.json'),swaps('ba-swaps-house.json'); rb,rn=[],[]
for k in range(5):
    for ms,c,l,acc in [(B[k],'#f5a623','before: insert 0.45 s + remove 0.4 s (softInOut), live follow',rb),(N[k],'#4cb848','now: replace on house, 1.0 s, camera aim "end"',rn)]:
        acc.append(max(rms(m['progress']) for m in ms) if ms else float('nan'))
        for m in ms:
            p=np.array(m['progress']); a2.plot(np.linspace(0,1,len(p)),p,color=c,lw=2,alpha=.85,label=l if k==0 and m is ms[0] else None)
a2.set_title('1st Phorm section swaps, worst move per swap (RMS): before '+' / '.join(f'{v:.2f}' for v in rb)+'  ->  now '+' / '.join(f'{v:.2f}' for v in rn),color='#eee',loc='left',fontsize=10.5)
for ax in (a1,a2): ax.legend(facecolor='#2a2a2a',labelcolor='#eee',fontsize=9)
plt.tight_layout(); plt.savefig('compare.png',facecolor='#1e1e1e')
print('before',[round(v,3) for v in rb]); print('now',[round(v,3) for v in rn])
print('moves per swap before',[len(x) for x in B],'now',[len(x) for x in N])
