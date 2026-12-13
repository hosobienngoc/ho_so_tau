import potrace, numpy as np
from PIL import Image
S=4
im=Image.open('assets/logo.png').convert('RGBA')
a=im.split()[3].resize((im.width*S,im.height*S),Image.LANCZOS)
bm=potrace.Bitmap(np.array(a)<=128)
plist=bm.trace(turdsize=4,alphamax=1.0,opticurve=True,opttolerance=0.2)
def f(v): return f"{v/S:.1f}".rstrip('0').rstrip('.')
parts=[]
for c in plist:
    st=c.start_point; d=f"M{f(st.x)} {f(st.y)}"
    for seg in c.segments:
        if seg.is_corner: d+=f"L{f(seg.c.x)} {f(seg.c.y)}L{f(seg.end_point.x)} {f(seg.end_point.y)}"
        else: d+=f"C{f(seg.c1.x)} {f(seg.c1.y)} {f(seg.c2.x)} {f(seg.c2.y)} {f(seg.end_point.x)} {f(seg.end_point.y)}"
    parts.append(d+"Z")
path="".join(parts)
W,H=im.width,im.height
logo=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-label="Biển Ngọc Cruises"><path fill="#8B1E2E" fill-rule="evenodd" d="{path}"/></svg>'
open('assets/logo.svg','w').write(logo)
sail=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="72 -4 194 159" aria-hidden="true"><path fill="#8B1E2E" fill-rule="evenodd" d="{path}"/></svg>'
open('assets/sail.svg','w').write(sail)
print(len(logo), len(plist))
sp=[]
for c,d in zip(plist,parts):
    ys=[c.start_point.y]+[s.end_point.y for s in c.segments]
    if max(ys) < 152*S: sp.append(d)
sail=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="66 -4 206 158" aria-hidden="true"><path fill="#8B1E2E" fill-rule="evenodd" d="{"".join(sp)}"/></svg>'
open('assets/sail.svg','w').write(sail)
print('sail', len(sail), len(sp))
