import json,base64,numpy as np,math,sys
from PIL import Image
R='/home/user/jugando-web/'
d=json.load(open(R+'assets/ciudad.json'))
PARED={'#b5654a','#e3d3bb','#efe6d8','#dccfbd','#e9dfcd','#e7d9c4','#b9654a'}
FACH=20.68
X0,X1,DX=-21.2,21.2,0.02; Y0,Y1,DY=0.0,4.0,0.02
NX=int((X1-X0)/DX); NY=int((Y1-Y0)/DY)
def tris(blk,m):
    q=np.frombuffer(base64.b64decode(m['p']),'<u2').reshape(-1,3)/65535
    V=np.array(blk['min'])+q*(np.array(blk['max'])-np.array(blk['min']))
    I=np.frombuffer(base64.b64decode(m['i']),'<u4' if m['b']==32 else '<u2').reshape(-1,3)
    return V[I]
def lado_raster(obj,lado):
    blk=d['b'][obj]; a=lado*math.pi/2
    obst=np.zeros((NY,NX),np.uint8)  # 0 libre,1 pared,2 obstaculo
    prof=np.full((NY,NX),-1.0)        # z max de la pared lisa
    col=np.zeros((NY,NX,3),np.uint8)
    for m in blk['meshes']:
        if m.get('m')=='piso': continue
        Tr=tris(blk,m)
        X=Tr[...,0]*math.cos(a)-Tr[...,2]*math.sin(a); Z=Tr[...,0]*math.sin(a)+Tr[...,2]*math.cos(a); Y=Tr[...,1]
        k=(Z.max(1)>FACH-0.05)&(Z.min(1)<FACH+0.6)&(Y.min(1)<Y1)&(X.max(1)>X0)&(X.min(1)<X1)
        es=m['c'] in PARED; c=tuple(int(m['c'][i:i+2],16) for i in (1,3,5))
        for t in np.nonzero(k)[0]:
            xs,ys,zs=X[t],Y[t],Z[t]
            i0=max(0,int((xs.min()-X0)/DX)); i1=min(NX-1,int((xs.max()-X0)/DX)+1)
            j0=max(0,int((ys.min()-Y0)/DY)); j1=min(NY-1,int((ys.max()-Y0)/DY)+1)
            if i1<i0 or j1<j0: continue
            gx,gy=np.meshgrid(X0+(np.arange(i0,i1+1)+.5)*DX,Y0+(np.arange(j0,j1+1)+.5)*DY)
            # baricéntricas en el plano x-y (proyección frontal)
            x1,y1=xs[0],ys[0];x2,y2=xs[1],ys[1];x3,y3=xs[2],ys[2]
            den=(y2-y3)*(x1-x3)+(x3-x2)*(y1-y3)
            if abs(den)<1e-9: continue
            l1=((y2-y3)*(gx-x3)+(x3-x2)*(gy-y3))/den; l2=((y3-y1)*(gx-x3)+(x1-x3)*(gy-y3))/den; l3=1-l1-l2
            ins=(l1>=-1e-6)&(l2>=-1e-6)&(l3>=-1e-6)
            z=l1*zs[0]+l2*zs[1]+l3*zs[2]
            sub=(slice(j0,j1+1),slice(i0,i1+1))
            P=prof[sub]; O=obst[sub]; Cc=col[sub]
            mejor=ins&(z>P-1e-4)
            # lo más adelante manda
            P[mejor]=z[mejor]; O[mejor]=1 if es else 2; Cc[mejor]=c
    return obst,prof,col
if __name__=='__main__':
    for obj in sys.argv[1:]:
        for lado in range(4):
            o,p,c=lado_raster(obj,lado)
            np.savez_compressed(f'/tmp/fach/{obj}_{lado}.npz',o=o,p=p,c=c)
            Image.fromarray(c[::-1]).resize((NX//2,NY//2)).save(f'/tmp/fach/{obj}_{lado}.png')
            print(obj,lado,'ok')
