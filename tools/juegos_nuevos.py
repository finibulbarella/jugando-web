"""Juegos nuevos (Rhinos con bicho y señalética, 10/12) -> assets/juegos/<id>.json

Uso: python3 tools/juegos_nuevos.py <carpeta con las carpetas JUEGO_*> <carpeta del repo> [id ...]
Los OBJ vienen en mm, Z arriba, pared en Y=0 y el juego hacia -Y. En la web: metros a escala 1:2,
Y arriba, la pared en z=0 y el juego hacia +z.
Mismo formato que tools/juegos_d.py; además las mallas con textura (placa de la señalética, stickers)
llevan 't' (textura en assets/juegos/tex) y 'u' (coordenadas uv).
"""
import base64, collections, colorsys, json, os, re, sys
import numpy as np
import fast_simplification as fs
from scipy.sparse.csgraph import minimum_spanning_tree, shortest_path
from scipy.spatial import cKDTree
from PIL import Image

K = 0.0005
BUDGET = 110000
ARCH = {
    'donde-esta': 'JUEGO_A1_donde_esta_con_bicho', 'ta-te-tu': 'JUEGO_A2_ta_te_tu_con_bicho',
    'por-aca-pasa': 'JUEGO_B12_por_aca_pasa_con_bicho', 'dalo-vuelta': 'JUEGO_B2_dalo_vuelta_con_bicho',
    'banco-loco': 'JUEGO_B4_banco_loco_con_bicho', 'me-escuchas': 'JUEGO_C1_me_escuchas_con_bicho',
    'toca-toca': 'JUEGO_C2_toca_toca_con_bicho', 'va-y-viene': 'JUEGO_D1_va_y_viene_con_bicho',
    'a-ver-si-llego': 'JUEGO_D2_a_ver_si_llego_con_bicho', 'trepa-trepa': 'JUEGO_D3_trepa_trepa_con_bicho',
    'arriba-y-abajo': 'JUEGO_D4_arriba_y_abajo_con_bicho', 'paso-a-nivel': 'JUEGO_D5_paso_a_nivel_con_bicho',
    'paso-a-paso': 'JUEGO_D5_paso_a_paso_con_bicho', 'gira-gira': 'JUEGO_B6_gira_gira_con_bicho',
}
PARED_Y = {'va-y-viene': 900, 'gira-gira': 620}  # dónde está la pared en el Rhino (mm), si no es Y=0
# las rayas pintadas se cortan a este largo a cada lado del juego (mm), para no pisar a los vecinos
MARGEN_LINEAS = 100000  # 11/12: las rayas van enteras, como en el Rhino


def sacar(n):
    if n.startswith('Banco_de_hormigon'): return False
    return bool(re.match(r'(PARED|PISO|Pared|Paredes|Piso|Vereda|Muro)', n)) or 'referencia' in n.split('__')[0].lower()


# partes de la señalética: la placa (nube con su sticker) y la tipología (pieza 3D, cartel colgante,
# personajes y sus bulones). En el mapa se ubican aparte del juego.
def parte(n):
    if n.startswith(('Placa_nube', 'SENALETICA')): return 'placa'
    if re.match(r'(Carteles_-_|Personajes_-_|Exploracion_-_|Ingenio_-_|Fisico_-_|Sensorial_-_|Bulones_y_tornillos_inox(__|$))', n): return 'tipo'
    if n.startswith(('LINEAS', 'DIBUJOS')): return 'lineas'
    return ''


def leer(path):
    d = os.path.dirname(path); base = os.path.splitext(os.path.basename(path))[0]
    kd, tex = {}, {}; cur = None
    for l in open(os.path.join(d, base + '.mtl')):
        if l.startswith('newmtl'): cur = l.split()[1]
        elif l.startswith('Kd') and cur: kd[cur] = tuple(float(x) for x in l.split()[1:4])
        elif l.startswith('map_Kd') and cur: tex[cur] = l.split(None, 1)[1].strip()
    V, VT, VN = [], [], []
    F = collections.defaultdict(list)  # (obj, mtl) -> [(v, vt, vn) x3]
    o = mt = None
    for l in open(path):
        c = l[:2]
        if c == 'v ': V.append(l.split()[1:4])
        elif c == 'vt': VT.append(l.split()[1:3])
        elif c == 'vn': VN.append(l.split()[1:4])
        elif c == 'o ': o = l[2:].strip()
        elif l.startswith('usemtl'): mt = l.split()[1]
        elif c == 'f ':
            t = []
            for x in l.split()[1:]:
                p = x.split('/')
                t.append((int(p[0]) - 1, int(p[1]) - 1 if len(p) > 1 and p[1] else -1, int(p[2]) - 1 if len(p) > 2 and p[2] else -1))
            for i in range(1, len(t) - 1): F[(o, mt)].append((t[0], t[i], t[i + 1]))
    V = np.array(V, float); VT = np.array(VT, float) if VT else np.zeros((0, 2)); VN = np.array(VN, float) if VN else np.zeros((0, 3))
    return V, VT, VN, F, kd, tex


def hexa(c): return '#%02x%02x%02x' % tuple(int(round(x * 255)) for x in c)


def acabado(c):
    h, s, v = colorsys.rgb_to_hsv(*c)
    return 'steel' if s < 0.18 else 'pead'


def r3(x): return [round(float(a), 4) for a in x]


# ---------- el eje de un caño: cada punto de la superficie, metido un radio hacia adentro ----------
def eje(objs, V, VN, radio):
    # puntos repartidos sobre la superficie (los tramos rectos casi no tienen vértices)
    rng = np.random.default_rng(1)
    pts = []
    for ob in objs:
        T = ob['T']
        if (T[:, :, 2] < 0).any(): continue
        a, b, c = (V[T[:, k, 0]] for k in range(3))
        na, nb, nc = (VN[T[:, k, 2]] for k in range(3))
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
        n = np.maximum(1, np.round(area / 40).astype(int))
        cara = np.repeat(np.arange(len(T)), n)
        r1 = np.sqrt(rng.random(len(cara))); r2 = rng.random(len(cara))
        w0, w1, w2 = 1 - r1, r1 * (1 - r2), r1 * r2
        p = a[cara] * w0[:, None] + b[cara] * w1[:, None] + c[cara] * w2[:, None]
        nn = na[cara] * w0[:, None] + nb[cara] * w1[:, None] + nc[cara] * w2[:, None]
        nn /= np.linalg.norm(nn, axis=1)[:, None] + 1e-9
        pts.append(p - nn * radio)
    P = np.concatenate(pts)
    # solo los que quedaron juntos (las tapas y los cantos caen lejos)
    tr = cKDTree(P)
    cnt = np.array([len(x) for x in tr.query_ball_point(P, radio * 0.35)])
    P = P[cnt > np.percentile(cnt, 30)]
    # un punto cada 10 mm
    key = np.round(P / 10).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    Q = np.zeros((inv.max() + 1, 3)); np.add.at(Q, inv, P); Q /= np.bincount(inv)[:, None]
    tr = cKDTree(Q)
    pares = tr.query_pairs(radio * 3, output_type='ndarray')
    from scipy.sparse import coo_matrix
    w = np.linalg.norm(Q[pares[:, 0]] - Q[pares[:, 1]], axis=1) + 1e-6
    G = coo_matrix((w, (pares[:, 0], pares[:, 1])), shape=(len(Q), len(Q)))
    M = minimum_spanning_tree(G)
    M = M + M.T
    d0 = shortest_path(M, indices=0, directed=False)
    d0[~np.isfinite(d0)] = -1
    a = int(np.argmax(d0))
    da, pred = shortest_path(M, indices=a, directed=False, return_predecessors=True)
    da[~np.isfinite(da)] = -1
    b = int(np.argmax(da))
    camino = [b]
    while camino[-1] != a: camino.append(pred[camino[-1]])
    C = Q[camino]
    # suavizar y repartir cada 15 mm
    for _ in range(4):
        C[1:-1] = (C[:-2] + C[1:-1] * 2 + C[2:]) / 4
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))])
    xs = np.arange(0, L[-1], 15.0)
    out = np.array([np.interp(xs, L, C[:, k]) for k in range(3)]).T
    return out


def agrupar(gid, OBJ, V, VN):
    GR = {}; asig = {}

    def mapa(p): return MP(np.atleast_2d(np.asarray(p, float)))[0]

    def centro(ks):
        mn = np.min([OBJ[k]['mn'] for k in ks], 0); mx = np.max([OBJ[k]['mx'] for k in ks], 0)
        return (mn + mx) / 2

    def spin(ks, axis, piv, nm):
        GR[nm] = {'type': 'spin', 'axis': axis, 'pivot': r3(mapa(piv))}
        for k in ks: asig[k] = nm

    def rieles(patrones, radio, recorte=60):
        rs = []
        for pat in patrones:
            obs = [o for o in OBJ if re.search(pat, o['o'])]
            if not obs: continue
            rs.append(eje(obs, V, VN, radio))
        out = []
        for P in rs:
            L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
            m = (L > recorte) & (L < L[-1] - recorte)
            out.append(P[m])
        return out

    def fichas(grupos, rs, half=0.03):
        for n, ks in enumerate(grupos):
            c = centro(ks); best = None
            for ri, P in enumerate(rs):
                d = np.linalg.norm(P - c, axis=1); i = int(np.argmin(d))
                if best is None or d[i] < best[0]: best = (d[i], ri, i)
            dist, ri, i = best
            if dist > 120: print('  ficha lejos de su caño', gid, n, round(dist)); continue
            Q = MP(rs[ri])
            L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))])
            GR[f'ficha{n}'] = {'type': 'path', 'axis': 'x', 'pivot': r3(mapa(c)), 'path': [r3(p) for p in Q],
                               'rail': f'tubo{ri}', 'half': half, 's': round(float(L[i]), 4)}
            for k in ks: asig[k] = f'ficha{n}'

    def por_numero(pat):
        por = collections.OrderedDict()
        for k, o in enumerate(OBJ):
            m = re.search(pat, o['o'])
            if m: por.setdefault(m.group(1), []).append(k)
        return list(por.values())

    if gid == 'va-y-viene':
        rs = rieles([r'^CANOS_40_amarillo__', r'^CANOS_40_teal__', r'^CANOS_40_violeta__'], 20)
        fichas(por_numero(r'Manija_(?:GRANDE_|CHICA_STL_)?(\d+)_'), rs)
    elif gid == 'banco-loco':
        rs = rieles([r'^Canos_teal_72__Cano_derecho', r'^Canos_teal_72__Cano_izquierdo'], 36)
        gr = collections.OrderedDict()
        for k, o in enumerate(OBJ):
            m = re.search(r'Ficha_(?:GRANDE|CHICA_STL)_(.+)$', o['o']) or re.search(r'Glifo_\d+_(ficha_.+)$', o['o'])
            if m:
                key = m.group(1).replace('ficha_', '')
                key = next((g for g in gr if g.endswith(key) or key.endswith(g)), key)
                gr.setdefault(key, []).append(k)
        fichas(list(gr.values()), rs)
    if gid in ('banco-loco', 'por-aca-pasa'):
        for nombre in ('corazon', 'estrella', 'flor'):
            ks = [k for k, o in enumerate(OBJ) if re.search(rf'Panel_{nombre}_-_', o['o']) and 'anclaje' not in o['o']
                  and 'cubo_teal_ATRAS' not in o['o'] and k not in asig]
            ej = [k for k in ks if 'eje_' in OBJ[k]['o']]
            if not ks or not ej: continue
            c = centro(ej)
            spin(ks, 'z', c, 'panel_' + nombre)
    elif gid == 'paso-a-paso':
        rs = rieles([r'Pasamanos_izquierdo', r'Pasamanos_escalonado', r'Pasamanos_derecho'], 20, recorte=40)
        fichas(por_numero(r'(Argolla_\w+?_x-?\d+)'), rs)
    elif gid == 'donde-esta':
        for g in por_numero(r'_(C\d+_(?:inf|sup))$'):
            ds = [k for k in g if OBJ[k]['o'].startswith('DISCOS_PEAD')]
            if not ds: continue
            c = centro(ds)
            spin(g, 'y', c, 'disco_' + OBJ[ds[0]]['o'].split('_C')[-1])
    elif gid == 'gira-gira':
        ejes = [k for k, o in enumerate(OBJ) if 'oculto_disco_' in o['o']]
        grupos = por_numero(r'(Disco_\d+|Ficha_plena_\d+)_-_')
        for n, g in enumerate(grupos):
            g = [k for k in g if 'abrazadera' not in OBJ[k]['o']]
            c = centro(g)
            e = min(ejes, key=lambda k: np.linalg.norm((OBJ[k]['mn'] + OBJ[k]['mx'])[[0, 2]] / 2 - c[[0, 2]]))
            piv = (OBJ[e]['mn'] + OBJ[e]['mx']) / 2; piv[1] = c[1]
            spin(g, 'z', piv, f'disco{n}')
    elif gid == 'ta-te-tu':
        for g in por_numero(r'_(M\d+C\d+_f\d+)'):
            cs = [k for k in g if OBJ[k]['o'].startswith('CILINDROS_PEAD')]
            if not cs: continue
            spin(g, 'y', centro(cs), 'cil_' + re.search(r'M\d+C\d+_f\d+', OBJ[cs[0]]['o']).group(0))
    return GR, asig


def textura(src, dst, lado=512):
    im = Image.open(src).convert('RGBA')
    k = min(1, lado / max(im.size))
    if k < 1: im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    im.save(dst, 'WEBP', quality=86)


def convertir(gid, raiz, repo):
    global MP
    d = os.path.join(raiz, ARCH[gid]); path = os.path.join(d, ARCH[gid] + '.obj')
    V, VT, VN, F, kd, tex = leer(path)
    y0 = PARED_Y.get(gid, 0)
    MP = lambda v: np.stack([v[:, 0] * K, v[:, 2] * K, -(v[:, 1] - y0) * K], 1)
    OBJ = []
    for (o, mt), t in F.items():
        if sacar(o): continue
        T = np.array(t)  # n x 3 x 3 (v, vt, vn)
        w = V[np.unique(T[:, :, 0])]
        OBJ.append({'o': o, 'mt': mt, 'T': T, 'mn': w.min(0), 'mx': w.max(0)})
    # las rayas pintadas, solo cerca del juego
    resto = [o for o in OBJ if not o['o'].startswith(('LINEAS', 'DIBUJOS'))]
    x0 = min(o['mn'][0] for o in resto) - MARGEN_LINEAS; x1 = max(o['mx'][0] for o in resto) + MARGEN_LINEAS
    for o in OBJ:
        if o['o'].startswith(('LINEAS', 'DIBUJOS')):
            c = V[o['T'][:, :, 0]].mean(1)
            # enteras a lo largo, pero sin pasar el cordón (la vereda del barrio mide 1,72 desde la pared)
            o['T'] = o['T'][(c[:, 0] >= x0) & (c[:, 0] <= x1) & (-(c[:, 1] - y0) * K <= 1.66)]
    OBJ = [o for o in OBJ if len(o['T'])]
    GR, asig = agrupar(gid, OBJ, V, VN)

    por = collections.defaultdict(list)
    for k, ob in enumerate(OBJ):
        t = tex.get(ob['mt'])
        c = hexa(kd.get(ob['mt'], (0.5, 0.5, 0.5)))
        por[(c, 'h' if ob['o'].startswith('Banco_de_hormigon') else '', asig.get(k), t, parte(ob['o']))].append(ob['T'])
    n0 = sum(len(t) for l in por.values() for t in l)
    # se simplifica cada pieza por separado: así los caños finos no desaparecen al lado de piezas muy densas
    CHICO = 600
    chicos = sum(len(t) for (c, h, g, tx, pt), l in por.items() if not tx for t in l if len(t) <= CHICO)
    grandes = sum(len(t) for (c, h, g, tx, pt), l in por.items() if not tx for t in l if len(t) > CHICO)
    razon = min(1.0, max(0.03, (BUDGET - chicos) / max(1, grandes)))

    def soldar(T):
        t = T[:, :, 0]; ix = np.unique(t); v = V[ix]; m = np.zeros(len(V), dtype=np.int64); m[ix] = np.arange(len(ix)); t = m[t]
        key = np.round(v / 0.01).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        v = v[first]; t = inv.reshape(-1)[t]
        return v, t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]

    def simplificar(v, t):
        objetivo = max(200, int(len(t) * razon))
        if len(t) <= CHICO or len(t) <= objetivo: return v, t
        red = 1 - objetivo / len(t)
        try:
            for _ in range(6):
                v2, t2 = fs.simplify(v.astype(np.float32), t.astype(np.int32), target_reduction=min(red, 0.97), agg=7)
                if len(t2) < 12: break
                v, t = v2.astype(np.float64), t2.astype(np.int64)
                if len(t) <= objetivo * 1.15: break
                red = 1 - objetivo / len(t)
        except Exception as e: print('  sin decimar', gid, e)
        return v, t

    P = []
    for (c, tag, gg, tx, pt), l in por.items():
        if tx:
            T = np.concatenate(l)
            # cada esquina con su uv: vértices sin soldar
            pares = T[:, :, :2].reshape(-1, 2)
            u, inv = np.unique(pares, axis=0, return_inverse=True)
            v = V[u[:, 0]]; uv = VT[u[:, 1]] if (u[:, 1] >= 0).all() else np.zeros((len(u), 2))
            t = inv.reshape(-1, 3)
            P.append(((c, tag, gg, tx, pt), v, t, uv))
            continue
        vs, ts, off = [], [], 0
        for T in l:
            # las rayas pintadas son cintas planas: si se simplifican, se borran a pedazos
            v, t = soldar(T) if pt == 'lineas' else simplificar(*soldar(T))
            vs.append(v); ts.append(t + off); off += len(v)
        P.append(((c, tag, gg, None, pt), np.concatenate(vs), np.concatenate(ts), None))
    W = MP(np.concatenate([v for _, v, _, _ in P]))
    mn = W.min(0); mx = W.max(0); span = np.where(mx - mn < 1e-9, 1, mx - mn)
    os.makedirs(os.path.join(repo, 'assets/juegos/tex'), exist_ok=True)
    meshes = []
    cajas = collections.defaultdict(list)
    for (c, tag, gg, tx, pt), v, t, uv in P:
        w = MP(v)
        cajas[pt or 'juego'].append(w)
        q = np.round((w - mn) / span * 65535).astype('<u2')
        b = 32 if len(w) > 65535 else 16
        ti = t[:, [0, 2, 1]].astype('<u4' if b == 32 else '<u2')  # el cambio de ejes invierte el giro
        dd = {'c': c, 'b': b, 'p': base64.b64encode(q.tobytes()).decode(), 'i': base64.b64encode(ti.tobytes()).decode()}
        dd['m'] = 'pead' if tag else acabado(tuple(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)))
        dd['g'] = gg
        if pt: dd['k'] = pt
        if tx:
            nombre = gid + '-' + os.path.splitext(tx)[0].replace('_', '-').lower()
            textura(os.path.join(d, tx), os.path.join(repo, 'assets/juegos/tex', nombre + '.webp'), 1024 if 'placa' in tx else 512)
            dd['t'] = nombre
            dd['u'] = base64.b64encode(np.round(np.clip(uv, 0, 1) * 65535).astype('<u2').tobytes()).decode()
            dd['m'] = 'pead'
        meshes.append(dd)
    out = {'min': r3(mn), 'max': r3(mx), 'meshes': meshes, 'groups': GR, 'stickers': [],
           # cajas de cada parte (juego, placa, tipo, lineas), para ubicarlas en el mapa
           'partes': {k: [r3(np.concatenate(l).min(0)), r3(np.concatenate(l).max(0))] for k, l in cajas.items()}}
    s = json.dumps(out, separators=(',', ':'))
    open(os.path.join(repo, 'assets/juegos', gid + '.json'), 'w').write(s)
    print(gid, 'tris', n0, '->', sum(len(t) for _, _, t, _ in P), 'MB', round(len(s) / 1e6, 2), 'caja', r3(mn), r3(mx),
          'grupos', collections.Counter(g['type'] for g in GR.values()))


if __name__ == '__main__':
    raiz, repo = sys.argv[1], sys.argv[2]
    for gid in (sys.argv[3:] or ARCH):
        convertir(gid, raiz, repo)
