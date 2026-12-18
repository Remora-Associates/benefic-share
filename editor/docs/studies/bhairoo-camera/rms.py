import json, sys, numpy as np
t=np.linspace(0,1,2000); x1,y1,x2,y2=.4,0,.2,1
bx=3*(1-t)**2*t*x1+3*(1-t)*t**2*x2+t**3; by=3*(1-t)**2*t*y1+3*(1-t)*t**2*y2+t**3
for f in sys.argv[1:]:
    print(f)
    for m in json.load(open(f))['moves']:
        p=np.array(m['progress']); u=np.linspace(0,1,len(p)); r=float(np.sqrt(np.mean((np.interp(u,bx,by)-p)**2)))
        print(f"  f{m['f0']:>4} {m['frames']:>3}f {m['kind']:<12} zoom {m['zoom']:<6} rms vs house {r:.3f}  peak {m['peak_at']}")
