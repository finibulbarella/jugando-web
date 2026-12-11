import json,re,math,base64,numpy as np,sys
R='/home/user/jugando-web/'
s=open(R+'js/datos.js').read()
MZ={m.group(1):m.group(2) for m in re.finditer(r"(\w+): \{ cx: -?\d+, cz: -?\d+, vuelta: \d, color: '[^']+', obj: '(\w+)' \}",s)}
i=s.index('const LUGARES'); L=json.loads(s[s.index('{',i):s.index('};',i)+1])
tipo={m.group(1):m.group(2) for m in re.finditer(r'"id":"([^"]+)","nombre":"[^"]+","tipo":"(\w+)"',s)}
city=json.load(open(R+'assets/ciudad.json'))
ACERA=0.075; FACH=20.68; A=22.4
X0,DX,DY=-21.2,0.02,0.02
def cel(x): return int(round((x-X0)/DX))
def fil(y): return int(round(y/DY))
# objetos sobre la vereda (bancos, tachos, bolardos) por manzana y lado: intervalos x
def vereda(obj,lado):
    b=city['b'][obj]; a=lado*math.pi/2; out=[]
    for m in b['meshes']:
        if m.get('m')=='piso': continue
        q=np.frombuffer(base64.b64decode(m['p']),'<u2').reshape(-1,3)/65535
        V=np.array(b['min'])+q*(np.array(b['max'])-np.array(b['min']))
        X=V[:,0]*math.cos(a)-V[:,2]*math.sin(a); Z=V[:,0]*math.sin(a)+V[:,2]*math.cos(a)
        k=(Z>21.25)&(Z<22.6)&(abs(X)<19)&(V[:,1]<2.5)
        if k.any():
            xs=np.sort(X[k]); st=xs[0]; pr=xs[0]
            for x in xs[1:]:
                if x-pr>0.5: out.append((st,pr)); st=x
                pr=x
            out.append((st,pr))
    return out
CACHE={}
def ras(obj,lado):
    if (obj,lado) not in CACHE: CACHE[(obj,lado)]=np.load(f'/tmp/fach/{obj}_{lado}.npz')
    z=CACHE[(obj,lado)]; return z['o'],z['p']
def ciego(obj,lado,xa,xb,ya,yb,zocalo=False):
    o,p=ras(obj,lado); sub=o[fil(ya):fil(yb)+1, cel(xa):cel(xb)+1]; dp=p[fil(ya):fil(yb)+1, cel(xa):cel(xb)+1]
    ys=(np.arange(fil(ya),fil(yb)+1)*DY)[:,None]+0*sub
    ok=(sub==1)|(zocalo&(sub==2)&(ys<0.32)&(dp<=20.72))
    return ok.all()
def saliente(obj,lado,xa,xb,ya,yb):
    o,p=ras(obj,lado); dp=p[fil(ya):fil(yb)+1, cel(xa):cel(xb)+1]
    return (dp>20.73).any()
def plano(obj,lado,xa,xb,ya,yb):
    o,p=ras(obj,lado); sub=o[fil(ya):fil(yb)+1, cel(xa):cel(xb)+1]; dp=p[fil(ya):fil(yb)+1, cel(xa):cel(xb)+1]
    # pared (o algo que se va a tapar) y nunca una fachada retirada
    return ((dp>20.655)|(sub!=1)).all() and ((dp<20.69)|(sub!=1)).all()
def prof(obj,lado,xa,xb,ya,yb):
    o,p=ras(obj,lado); return p[fil(ya):fil(yb)+1, cel(xa):cel(xb)+1].max()
J={g:json.load(open(R+f'assets/juegos/{g}.json'))['partes'] for g in L}
BORDE={'va-y-viene','gira-gira','dalo-vuelta'}
MEDIO={'arriba-y-abajo'}

from scipy import ndimage
import functools
@functools.lru_cache(None)
def comps(obj,lado):
    o,p=ras(obj,lado)
    m=(o!=1); m[:fil(0.30)]=False; m[fil(1.62):]=False
    lab,n=ndimage.label(m)
    sl=ndimage.find_objects(lab)
    return [(X0+s_[1].start*DX, X0+s_[1].stop*DX, s_[0].stop*DY) for s_ in sl if s_ is not None]
@functools.lru_cache(None)
def columnas(obj,lado):
    z=np.load(f'/tmp/fach/{obj}_{lado}.npz'); C=z['c']; O=z['o']
    hx=[]; prev='#e3d3bb'
    for i in range(O.shape[1]):
        col=O[fil(0.3):fil(1.7),i]; cc=C[fil(0.3):fil(1.7),i][col==1]
        if len(cc):
            u,k=np.unique(cc,axis=0,return_counts=True); prev='#%02x%02x%02x'%tuple(u[k.argmax()])
        hx.append(prev)
    algo=(O[fil(0.28):fil(1.72)]!=1).any(0)
    return hx, np.concatenate([[0],np.cumsum(algo)])
def tapa(obj,lado,xa,xb,ytop):
    cs=comps(obj,lado)
    ch=True
    while ch:
        ch=False
        for a,b,t in cs:
            if b-a<2.5 and b>xa and a<xb and (a<xa or b>xb):
                xa=min(xa,a); xb=max(xb,b); ch=True
    yt=ytop
    for a,b,t in cs:
        if b>xa and a<xb: yt=max(yt,t)
    yt=min(yt+0.04,1.72); xa-=0.08; xb+=0.08
    hx,cum=columnas(obj,lado)
    i0=max(0,cel(xa)); i1=min(len(hx)-1,cel(xb))
    tap=(cum[i1+1]-cum[i0])*DX
    return (xa,xb,yt,i0,i1), tap
def segs(obj,lado,i0,i1):
    hx,_=columnas(obj,lado); out=[]
    for i in range(i0,i1+1):
        x=X0+i*DX; h=hx[i]
        if out and out[-1][2]==h: out[-1][1]=round(x+DX,3)
        else: out.append([round(x,3),round(x+DX,3),h])
    return out
SEMILLA={'gira-gira':8.0,'dalo-vuelta':-12.5}
res={}; ocup={}
orden=sorted(L, key=lambda g:(g not in BORDE and g not in MEDIO))
for g in orden:
    v=L[g]
    if v['donde']=='ochava': continue
    P=J[g]; obj=MZ[tipo[g]]; lado=v['lado']
    li=P.get('lineas',P['juego'])
    jx0=P['juego'][0][0]; jx1=P['juego'][1][1-1+0] if False else P['juego'][1][0]
    jc=(P['juego'][0][0]+P['juego'][1][0])/2
    H=max(P['juego'][1][1],li[1][1])+ACERA+0.04
    pw=(P['placa'][1][0]-P['placa'][0][0])/2; tw=(P['tipo'][1][0]-P['tipo'][0][0])/2
    ty1=P['tipo'][1][1]+ACERA
    obst=vereda(obj,lado)
    caja=v['caja']; x0=v['x']-(caja[0]+caja[3])/2+jc
    x0=SEMILLA.get(g,x0)
    borde = g in BORDE or g in MEDIO
    mejor=None
    for c in np.arange(x0-6,x0+6.001,0.05):
        a0=c+jx0-jc; a1=c+jx1-jc
        for sp in (1,-1):
            if borde: px=c; tx=c+sp*(pw+0.45+tw)
            else:
                b0=c+P['juego'][0][0]-jc; b1=c+P['juego'][1][0]-jc
                ep=b1 if sp>0 else b0; et=b0 if sp>0 else b1
                px=ep+sp*(0.10+pw); tx=et-sp*(0.25+tw)
            lo=min(a0,px-pw,tx-tw); hi=max(a1,px+pw,tx+tw)
            if lo<-17.3 or hi>17.3: continue
            sep=4.0 if borde else 0.8
            if any(o2[0]==lado and not (hi+sep<o2[1] or lo-sep>o2[2]) for o2 in ocup.get(obj,[])): continue
            if borde and any(not (a1+0.3<b0 or a0-0.3>b1) for b0,b1 in obst): continue
            if borde: xa,xb=min(px-pw-0.12,tx-tw-0.35),max(px+pw+0.12,tx+tw+0.35)
            else: xa,xb=min(lo-0.12,tx-tw-0.35),max(hi+0.12,tx+tw+0.35)
            if saliente(obj,lado,tx-tw-0.3,tx+tw+0.3,P["tipo"][0][1]+ACERA,ty1+0.15): continue
            t,tap=tapa(obj,lado,xa,xb,ty1+0.06)
            if not plano(obj,lado,px-pw,px+pw,P['placa'][0][1]+ACERA,P['placa'][1][1]+ACERA): continue
            if not plano(obj,lado,tx-tw,tx+tw,P['tipo'][0][1]+ACERA,ty1): continue
            grande=any(b_-a_>=2.5 and b_>t[0] and a_<t[1] for a_,b_,_ in comps(obj,lado))
            if t[0]<-17.6 or t[1]>17.6: continue
            costo=abs(c-x0)+1.5*tap+0.5*(t[1]-t[0]-(xb-xa))+(10 if grande else 0)
            if mejor is None or costo<mejor[0]: mejor=(costo,c,sp,px,tx,lo,hi,t,tap)
    if not mejor: print('SIN LUGAR',g); continue
    _,c,sp,px,tx,lo,hi,t,tap=mejor
    ocup.setdefault(obj,[]).append((lado,min(lo,t[0]),max(hi,t[1])))
    res[g]=dict(x=round(float(c),2),px=round(float(px),3),tx=round(float(tx),3),tapa=[round(t[0],3),round(t[1],3),round(t[2],3),segs(obj,lado,t[3],t[4])])
    print(f'{g:15s} {obj} lado{lado} antes {x0:6.2f} ahora {c:6.2f}  placa {px:6.2f} tipo {tx:6.2f} tapa {t[0]:.2f}..{t[1]:.2f} y{t[2]} tapado {tap:.2f} ')
json.dump(res,open('/tmp/ubic.json','w'))
