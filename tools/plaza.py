"""La plaza de Ayacucho y Perón (Rhino "FINI PLAZA.3dm", 12/12) -> assets/plaza.json

Uso: python3 -I tools/plaza.py "<FINI PLAZA.3dm>" assets/plaza.json [triángulos]
El Rhino está en mm, Z arriba: el terreno va de (0,0) a (24000,20000), con los muros en X=0 e Y=0
y la esquina abierta (reja y acceso) en (24000,20000). En la web: metros a escala 1:2 (como los juegos),
Y arriba: x = X, y = Z, z = -Y. mapa.js lo gira y lo pone en una esquina de la manzana de Sensorial.
Se saca el contexto (calles, veredas, edificios, árboles), los calcos con imagen y las piezas chicas
(bulones, tuercas): a la escala del mapa no se ven. Mismo formato que assets/ciudad.json (armarBloque).
"""
import base64, collections, json, sys
import numpy as np
import rhino3dm as r
import fast_simplification as fs

K = 0.0005
FUERA = ('Contexto',)
SIN = ('calco, imagen', 'Curvas guía')
CHICO = 70  # mm: diagonal mínima de una pieza para que se vea


def mallas(g):
    if isinstance(g, r.Mesh): return [g]
    if isinstance(g, r.Extrusion):
        m = g.GetMesh(r.MeshType.Any); return [m] if m else []
    if isinstance(g, r.Brep):
        return [m for m in (f.GetMesh(r.MeshType.Any) for f in g.Faces) if m]
    return []


def main(src, dst, total=170000):
    f = r.File3dm.Read(src)
    capas = list(f.Layers); mats = list(f.Materials)
    def visible(i):
        L = capas[i]
        while True:
            if not L.IsVisible: return False
            if str(L.ParentLayerId) in ('00000000-0000-0000-0000-000000000000', ''): return True
            L = next((x for x in capas if x.Id == L.ParentLayerId), None)
            if L is None: return True
    def color(L):
        c = None
        if L.RenderMaterialIndex >= 0: c = mats[L.RenderMaterialIndex].DiffuseColor[:3]
        if c is None or tuple(c) == (60, 60, 60): c = L.Color[:3]
        return '#%02x%02x%02x' % tuple(c)
    grupos = collections.defaultdict(lambda: [[], [], 0])
    sin_malla = collections.Counter(); chicas = 0
    for o in f.Objects:
        L = capas[o.Attributes.LayerIndex]
        if L.FullPath.split('::')[0] in FUERA or any(s in L.FullPath for s in SIN): continue
        if not visible(o.Attributes.LayerIndex): continue
        b = o.Geometry.GetBoundingBox(True)
        if (b.Max - b.Min).Length < CHICO: chicas += 1; continue
        ms = mallas(o.Geometry)
        if not ms: sin_malla[L.FullPath] += 1; continue
        gr = grupos[color(L)]
        for m in ms:
            v = np.array([[p.X, p.Y, p.Z] for p in m.Vertices], dtype=np.float64)
            t = []
            for i in range(len(m.Faces)):
                q = m.Faces[i]
                t.append((q[0], q[1], q[2]))
                if q[3] != q[2]: t.append((q[0], q[2], q[3]))
            if not t: continue
            gr[0].append(v); gr[1].append(np.array(t, dtype=np.int64) + gr[2]); gr[2] += len(v)
    print('sin malla:', dict(sin_malla), 'chicas:', chicas)
    datos = {}
    for c, (vs, ts, _) in grupos.items():
        v = np.concatenate(vs); t = np.concatenate(ts)
        # soldar vértices repetidos (al décimo de mm) para que la simplificación no abra agujeros
        clave = np.round(v * 10).astype(np.int64)
        _, uno, inv = np.unique(clave, axis=0, return_index=True, return_inverse=True)
        v = v[uno]; t = inv.reshape(-1)[t]
        t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
        datos[c] = (v, t)
    n0 = sum(len(t) for _, t in datos.values())
    print('triángulos:', n0, 'colores:', len(datos))
    meshes, todos = [], []
    for c, (v, t) in sorted(datos.items(), key=lambda kv: -len(kv[1][1])):
        meta = max(300, int(total * len(t) / n0))
        if len(t) > meta:
            v2, t2 = fs.simplify(v.astype(np.float32), t.astype(np.int64), target_reduction=1 - meta / len(t))
            if len(t2) > 0: v, t = v2.astype(np.float64), t2
        p = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1) * K
        meshes.append((c, p, t)); todos.append(p)
    todos = np.concatenate(todos); lo, hi = todos.min(0), todos.max(0); span = np.maximum(hi - lo, 1e-9)
    salida = {'min': lo.round(4).tolist(), 'max': hi.round(4).tolist(), 'meshes': []}
    nt = 0
    for c, p, t in meshes:
        q = np.round((p - lo) / span * 65535).astype('<u2')
        b = 16 if len(p) < 65536 else 32
        idx = t.astype('<u2' if b == 16 else '<u4')
        salida['meshes'].append({'c': c, 'b': b, 'p': base64.b64encode(q.tobytes()).decode(), 'i': base64.b64encode(idx.tobytes()).decode()})
        nt += len(t)
    json.dump(salida, open(dst, 'w'), separators=(',', ':'))
    print('final:', nt, 'triángulos,', len(meshes), 'mallas')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 170000)
