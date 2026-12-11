import re,json,base64,collections,os,sys,colorsys
import numpy as np
import fast_simplification as fs
K=0.5
ARCH={'ARRIBA_Y_ABAJO':'arriba-y-abajo','A_VER_SI_LLEGO':'a-ver-si-llego','BANCO_LOCO':'banco-loco','DALE_COLOR':'dale-color','DALO_VUELTA':'dalo-vuelta','DONDE_ESTA':'donde-esta','GIRA_GIRA':'gira-gira','ME_ESCUCHAS':'me-escuchas','PASO_A_NIVEL':'paso-a-nivel','PASO_A_PASO':'paso-a-paso','POR_ACA_PASA':'por-aca-pasa','QUE_VES':'que-ves','SEGUI_QUE_LLEGAS':'segui','TA_TE_TU':'ta-te-tu','TOCA_TOCA':'toca-toca','TREPA_TREPA':'trepa-trepa','VA_Y_VIENE':'va-y-viene','VUELTA_Y_VUELTA':'vuelta-y-vuelta'}
BUDGET=160000
FRENTE_MAS={'donde-esta','ta-te-tu'}  # estos dos miran hacia +Y
def sacar(n,gid=''):
    if n.startswith('Banco_de_hormigon_referencia'): return False
    if gid=='dalo-vuelta' and n.startswith('Reja_referencia'): return False
    if gid=='segui' and n.startswith(('Tazas_de_arbol','Troncos')): return False
    return bool(re.match(r'(Pared|Paredes|Muro|Piso|Vereda|Referencia|Reja_referencia|Cordon_referencia|Tazas_de_arbol|Troncos)',n))
def leer(path):
    d=os.path.dirname(path); base=os.path.splitext(os.path.basename(path))[0]
    kd={}; cur=None
    for l in open(os.path.join(d,base+'.mtl')):
        if l.startswith('newmtl'): cur=l.split()[1]
        elif l.startswith('Kd') and cur: kd[cur]=tuple(float(x) for x in l.split()[1:4])
    V=[];grp=collections.defaultdict(list);o=None;mt=None
    for l in open(path):
        if l.startswith('v '): p=l.split(); V.append((float(p[1]),float(p[2]),float(p[3])))
        elif l.startswith('o '): o=l[2:].strip()
        elif l.startswith('usemtl'): mt=l.split()[1]
        elif l.startswith('f '):
            t=[int(x.split('/')[0])-1 for x in l.split()[1:]]
            for i in range(1,len(t)-1): grp[(o,mt)].append((t[0],t[i],t[i+1]))
    return np.array(V),grp,kd
def hexa(c): return '#%02x%02x%02x'%tuple(int(round(x*255)) for x in c)
def acabado(c):
    h,s,v=colorsys.rgb_to_hsv(*c)
    return 'steel' if s<0.18 else 'pead'

def caja_dist(p,mn,mx): return float(np.linalg.norm(np.maximum(0,np.maximum(mn-p,p-mx))))
def r3(x): return [round(float(a),4) for a in x]
def agrupar(gid,OBJ):
    GR={}; asig={}
    def spin(ks,axis,piv,nm):
        GR[nm]={'type':'spin','axis':axis,'pivot':r3(piv)}
        for k in ks: asig[k]=nm
    def desliza(ks,tr,nm,rail,half,eje=None):
        # tr = objeto-tramo; ks = piezas de la ficha
        mn=np.min([OBJ[k]['mn'] for k in ks],0); mx=np.max([OBJ[k]['mx'] for k in ks],0); c=(mn+mx)/2
        t=OBJ[tr]; ext=t['mx']-t['mn']; a=int(np.argmax(ext)) if eje is None else eje
        lo=t['mn'][a]+half; hi=t['mx'][a]-half
        if hi-lo<0.05: return
        p0=c.copy(); p1=c.copy(); p0[a]=lo; p1[a]=hi
        GR[nm]={'type':'path','axis':'xyz'[a],'pivot':r3(c),'path':[r3(p0),r3(p1)],'rail':rail,'half':half,'s':round(float(np.clip(c[a]-lo,0,hi-lo)),4)}
        for k in ks: asig[k]=nm
    def cerca(c,pat,minlen=0.12):
        mejor=None;dm=9
        for i,o in enumerate(OBJ):
            if re.search(pat,o['o']) and (o['mx']-o['mn']).max()>=minlen:
                d=caja_dist(c,o['mn'],o['mx'])
                if d<dm: dm=d;mejor=i
        return mejor
    if gid=='vuelta-y-vuelta':
        n=0
        for k,o in enumerate(OBJ):
            if o['o'].startswith('Aro_'): n+=1; spin([k],'y',o['c'],f'aro{n}')
    elif gid=='gira-gira':
        por={}
        for k,o in enumerate(OBJ):
            m=re.search(r'Disco_(\d+)_',o['o'])
            if m: por.setdefault(m.group(1),[]).append(k)
        for n,ks in por.items():
            d=[k for k in ks if 'disco_' in OBJ[k]['o'].lower() and 'cara' not in OBJ[k]['o'].lower()][0]
            c=OBJ[d]['c'].copy(); c[2]=0.03
            spin(ks,'z',c,'disco'+n)
    elif gid=='donde-esta' or gid=='ta-te-tu':
        import json as _j
        st=_j.load(open(f'/home/claude/site/assets/juegos/{gid}.json'))['stickers']
        R=0.105 if gid=='donde-esta' else 0.06
        for n,s in enumerate(st):
            c=np.array(s['pos']); ks=[k for k,o in enumerate(OBJ) if k not in asig and (o['mx']-o['mn']).max()<0.3 and np.linalg.norm(o['c'][:2]-c[:2])<R and o['c'][2]>0.0]
            if ks:
                mn=np.min([OBJ[k]['mn'] for k in ks],0); mx=np.max([OBJ[k]['mx'] for k in ks],0)
                spin(ks,'y',[c[0],(mn[1]+mx[1])/2,(mn[2]+mx[2])/2],f'cara{n}')
    elif gid=='paso-a-paso':
        from cl import centerline
        pipes=[]
        for ob in OBJ:
            if ob['o'].startswith('Cano_naranja_40'):
                T=ob['t']; ix=np.unique(T); w=V[ix]; w=mp(w); m=np.zeros(len(V),int); m[ix]=np.arange(len(ix))
                # el caño es plano en x,y del mundo
                P=centerline(w[:,:2],[m[t] for t in T])
                L=np.cumsum([0]+[float(np.linalg.norm(b-a)) for a,b in zip(P,P[1:])])
                def recorte(P,L,d):
                    # sacar d de cada punta
                    def en(x):
                        i=min(int(np.searchsorted(L,x,'right')-1),len(P)-2); t=(x-L[i])/(L[i+1]-L[i]); return P[i]+(P[i+1]-P[i])*t
                    xs=[d]+[l for l in L if d<l<L[-1]-d]+[L[-1]-d]
                    return np.array([en(x) for x in xs])
                Q=recorte(P,L,0.045)
                pipes.append((Q,ob['c'][2]))
        for n,k in enumerate([i for i,o in enumerate(OBJ) if re.search(r'Manija_\d+_',o['o'])]):
            o=OBJ[k]; c=o['c']
            best=None
            for pi,(Q,z) in enumerate(pipes):
                for a,b in zip(Q,Q[1:]):
                    ab=b-a; t=np.clip(np.dot(c[:2]-a,ab)/np.dot(ab,ab),0,1); d=float(np.linalg.norm(c[:2]-(a+ab*t)))
                    if best is None or d<best[0]: best=(d,pi)
            Q,z=pipes[best[1]]
            P3=[np.array([q[0],q[1],c[2]]) for q in Q]
            Ls=[0.0]
            for a,b in zip(P3,P3[1:]): Ls.append(Ls[-1]+float(np.linalg.norm(b-a)))
            sbest=None
            for i,(a,b) in enumerate(zip(P3,P3[1:])):
                ab=b-a; t=np.clip(np.dot(c-a,ab)/np.dot(ab,ab),0,1); d=float(np.linalg.norm(c-(a+ab*t)))
                if sbest is None or d<sbest[0]: sbest=(d,Ls[i]+t*float(np.linalg.norm(ab)))
            GR[f'ficha{n}']={'type':'path','axis':'x','pivot':r3(c),'path':[r3(p) for p in P3],'rail':f'tubo{best[1]}','half':0.03,'s':round(sbest[1],4)}
            asig[k]=f'ficha{n}'
    elif gid in ('va-y-viene','banco-loco'):
        from cl import centerline
        pipes=[]
        PRE=['Cano_amarillo','Cano_teal','Cano_violeta'] if gid=='va-y-viene' else ['Canos_teal_72__Cano_derecho','Canos_teal_72__Cano_izquierdo']
        for col in PRE:
            obs=[ob for ob in OBJ if ob['o'].startswith(col)]
            if not obs: continue
            ws=[];fs_=[];off=0
            for ob in obs:
                T=ob['t']; ix=np.unique(T); w=mp(V[ix]); m=np.zeros(len(V),int); m[ix]=np.arange(len(ix))
                ws.append(w); fs_+=[m[t]+off for t in T]; off+=len(ix)
            W=np.concatenate(ws); ext=W.max(0)-W.min(0); ax=sorted(np.argsort(ext)[1:]); th=int(np.argsort(ext)[0])
            P2=centerline(W[:,ax],fs_,res=0.002,spacing=0.015)
            P3=[]
            for p in P2:
                near=W[np.linalg.norm(W[:,ax]-p,axis=1)<0.04]
                q=np.zeros(3); q[ax]=p; q[th]=near[:,th].mean() if len(near) else W[:,th].mean(); P3.append(q)
            P3=np.array(P3)
            # sacar un poco de cada punta (las bases)
            L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P3,axis=0),axis=1))])
            def en(x):
                i=min(int(np.searchsorted(L,x,'right')-1),len(P3)-2); t=(x-L[i])/max(L[i+1]-L[i],1e-9); return P3[i]+(P3[i+1]-P3[i])*t
            d=0.05; xs=[d]+[l for l in L if d<l<L[-1]-d]+[L[-1]-d]
            pipes.append(np.array([en(x) for x in xs]))
        ms=[k for k,o in enumerate(OBJ) if re.search(r'Manija_\d+_',o['o'])]
        for n,k in enumerate(ms):
            c=OBJ[k]['c']; best=None
            for pi,Q in enumerate(pipes):
                for i,(a,b) in enumerate(zip(Q,Q[1:])):
                    ab=b-a; t=np.clip(np.dot(c-a,ab)/np.dot(ab,ab),0,1); dd=float(np.linalg.norm(c-(a+ab*t)))
                    if best is None or dd<best[0]: best=(dd,pi)
            Q=pipes[best[1]]
            Ls=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(Q,axis=0),axis=1))])
            sb=None
            for i,(a,b) in enumerate(zip(Q,Q[1:])):
                ab=b-a; t=np.clip(np.dot(c-a,ab)/np.dot(ab,ab),0,1); dd=float(np.linalg.norm(c-(a+ab*t)))
                if sb is None or dd<sb[0]: sb=(dd,Ls[i]+t*float(np.linalg.norm(ab)))
            GR[f'ficha{n}']={'type':'path','axis':'x','pivot':r3(c),'path':[r3(p) for p in Q],'rail':f'tubo{best[1]}','half':0.03,'s':round(float(sb[1]),4)}
            asig[k]=f'ficha{n}'
        if gid=='banco-loco':
            cs=[k for k,o in enumerate(OBJ) if o['o'].startswith(('Cordon','Bolita'))]
            if cs:
                mn=np.min([OBJ[k]['mn'] for k in cs],0); mx=np.max([OBJ[k]['mx'] for k in cs],0)
                GR['pendulo']={'type':'swing','axis':'z','pivot':r3([(mn[0]+mx[0])/2,mx[1],(mn[2]+mx[2])/2])}
                for k in cs: asig[k]='pendulo'
    elif gid in ('__nada__',):
        ms=[k for k,o in enumerate(OBJ) if re.search(r'Manija_\d+_',o['o'])]
        for n,k in enumerate(ms):
            tr=cerca(OBJ[k]['c'],r'tramo_recto')
            if tr is not None: desliza([k],tr,f'ficha{n}',f'r{tr}',0.03)
        if gid=='banco-loco':
            cs=[k for k,o in enumerate(OBJ) if o['o'].startswith(('Cordon','Bolita'))]
            if cs:
                mn=np.min([OBJ[k]['mn'] for k in cs],0); mx=np.max([OBJ[k]['mx'] for k in cs],0)
                GR['pendulo']={'type':'swing','axis':'z','pivot':r3([(mn[0]+mx[0])/2,mx[1],(mn[2]+mx[2])/2])}
                for k in cs: asig[k]='pendulo'
    elif gid=='por-aca-pasa':
        from cl import centerline
        for n,k in enumerate([i for i,o in enumerate(OBJ) if '__Bolita_' in o['o']]):
            forma=OBJ[k]['o'].split('_')[-1]; b=OBJ[k]['c']
            rs=[o for o in OBJ if o['o'].startswith(forma+'_riel')]
            if not rs: continue
            ws=[];fs_=[];off=0
            for ob in rs:
                T=ob['t']; ix=np.unique(T); w=mp(V[ix]); m=np.zeros(len(V),int); m[ix]=np.arange(len(ix))
                ws.append(w[:,:2]); fs_+= [m[t]+off for t in T]; off+=len(ix)
            P=centerline(np.concatenate(ws),fs_,res=0.002,spacing=0.015)
            P=np.array([[p[0],p[1],b[2]] for p in P])
            L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))])
            d=[float(np.linalg.norm(p[:2]-b[:2])) for p in P]; q0=int(np.argmin(d))
            GR[f'bolita{n}']={'type':'path','axis':'x','pivot':r3(b),'path':[r3(p) for p in P],'rail':f'forma{n}','half':0.03,'s':round(float(L[q0]),4)}
            asig[k]=f'bolita{n}'
    elif gid=='dale-color':
        for n,k in enumerate([i for i,o in enumerate(OBJ) if '__bocha_' in o['o']]):
            tr=cerca(OBJ[k]['c'],r'cano_guia',0.1)
            if tr is not None: desliza([k],tr,f'bocha{n}',f'r{tr}',0.03)
    return GR,asig
tot=0
ONLY=os.environ.get('ONLY','').split(',')
for arch,gid in ARCH.items():
    if ONLY!=[''] and gid not in ONLY: continue
    V,grp,kd=leer(f'juegos/juegos_nuevos_OBJ/{arch}.obj')
    mas=gid in FRENTE_MAS
    def mp(v): return np.stack([(-v[:,0] if mas else v[:,0])*K,v[:,2]*K,(v[:,1] if mas else -v[:,1])*K],1)
    OBJ=[]
    for (o,mt),t in grp.items():
        if sacar(o,gid): continue
        ta=np.array(t); w=mp(V[np.unique(ta)])
        OBJ.append({'o':o,'mt':mt,'t':ta,'mn':w.min(0),'mx':w.max(0),'c':(w.min(0)+w.max(0))/2,'w':w if '_riel_' in o else None})
    if gid=='dale-color':
        # el marco del arcoíris es una línea fina: sumo un borde amarillo grueso detrás del tablero
        for ob in [o for o in OBJ if o['o'].startswith('Tablero__tablero_4')]:
            ix=np.unique(ob['t']); pts=V[ix]; c=pts.mean(0)
            nv=pts.copy(); nv[:,0]=c[0]+(nv[:,0]-c[0])*1.07; nv[:,2]=c[2]+(nv[:,2]-c[2])*1.07; nv[:,1]+=0.012
            m=np.full(len(V),-1); m[ix]=np.arange(len(ix))+len(V)
            V=np.concatenate([V,nv]); t2=m[ob['t']]
            mc=[k for k in kd if k.lower().startswith('marco')][0]
            w=mp(V[np.unique(t2)])
            OBJ.append({'o':'Marco__borde_arco','mt':mc,'t':t2,'mn':w.min(0),'mx':w.max(0),'c':(w.min(0)+w.max(0))/2,'w':None})
    if gid=='dale-color':
        OBJ=[o for o in OBJ if not (o['c'][0]>1.65 and o['c'][1]<0.55) and o['c'][0]<1.9]  # sin el arcoíris
    GR,asig=agrupar(gid,OBJ)
    por=collections.defaultdict(list)
    for k,ob in enumerate(OBJ):
        por[(hexa(kd[ob['mt']]),'h' if ob['o'].startswith('Banco_de_hormigon') else '',asig.get(k))].append(ob['t'])
    n0=sum(len(t) for l in por.values() for t in l)
    razon=min(1.0,BUDGET/n0)
    P=[];meshes=[]
    for (c,tag,gg),l in por.items():
        t=np.concatenate(l); ix=np.unique(t); v=V[ix]; m=np.zeros(len(V),dtype=np.int64); m[ix]=np.arange(len(ix)); t=m[t]
        # soldar vértices repetidos
        key=np.round(v/1e-5).astype(np.int64); _,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True)
        v=v[first]; t=inv.reshape(-1)[t]
        t=t[(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,0]!=t[:,2])]
        objetivo=max(24,int(len(t)*razon))
        if len(t)>objetivo and len(t)>(60000 if gid=='por-aca-pasa' else 6000):
            red=1-objetivo/len(t)
            try:
                for _ in range(3):
                    v2,t2=fs.simplify(v.astype(np.float32),t.astype(np.int32),target_reduction=red,agg=3)
                    v,t=v2.astype(np.float64),t2.astype(np.int64)
                    if len(t)<=objetivo*1.15: break
                    red=1-objetivo/len(t)
            except Exception as e: print('  sin decimar',gid,c,e)
        P.append(((c,tag,gg),v,t))
    allv=np.concatenate([v for _,v,_ in P])
    mapa=mp
    W=mapa(allv)
    mn=W.min(0);mx=W.max(0);span=np.where(mx-mn<1e-9,1,mx-mn)
    off=0
    for (c,tag,gg),v,t in P:
        w=mapa(v)
        q=np.round((w-mn)/span*65535).astype('<u2')
        b=32 if len(w)>65535 else 16
        # invertir el orden de las caras: el cambio de ejes invierte el giro
        ti=t[:,[0,2,1]].astype('<u4' if b==32 else '<u2')
        d={'c':c,'b':b,'p':base64.b64encode(q.tobytes()).decode(),'i':base64.b64encode(ti.tobytes()).decode()}
        d['m']='pead' if tag else acabado(tuple(int(c[i:i+2],16)/255 for i in (1,3,5)))
        d['g']=gg
        meshes.append(d)
    out={'min':[round(float(x),4) for x in mn],'max':[round(float(x),4) for x in mx],'meshes':meshes,'groups':GR,'stickers':[]}
    s=json.dumps(out,separators=(',',':')); open(f'out/juegos_d/{gid}.json','w').write(s)
    tot+=len(s)
    print(gid,'tris',n0,'->',sum(len(t) for _,_,t in P),'MB',round(len(s)/1e6,2),'size',[round(float(x),2) for x in (mx-mn)])
print('total MB',tot/1e6)
