/* El barrio: cuatro manzanas, una por categoría, con sus juegos en las veredas.
   Movimiento: "b" es la manzana en la que estás, "s" por dónde vas a su alrededor y "z" cuánto te acercaste. */
(() => {
  const T = window.THREE;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = s => document.querySelector(s);
  const lienzo = $('#mapa'), hilos = $('#hilos'), ficha = $('#ficha');

  const TIPOS = { ingenio: 'Ingenio', exploracion: 'Exploración', sensorial: 'Sensorial', fisico: 'Físico' };
  /* qué parte de cada foto se ve en la ficha (de izquierda a derecha) */
  const ENCUADRE = { 'dalo-vuelta': 18 };

  /* ---------- el recorrido alrededor de la manzana ---------- */
  const VEREDA = 21.55, R = 5, B = VEREDA - R, ARCO = R * Math.PI / 2, Q = 2 * B + ARCO, P = 4 * Q;
  const DOS = Math.PI * 2;
  const envolver = (v, m) => ((v + m / 2) % m + m) % m - m / 2;
  const mezcla = (a, b, k) => a + (b - a) * k;
  const entre = T.MathUtils.clamp;
  const aMundo = (lado, x, y, z) => {
    const a = lado * Math.PI / 2;
    return new T.Vector3(x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a));
  };
  function recorrido(s) {
    const k = Math.round(s / Q), u = s - k * Q, lado = ((k % 4) + 4) % 4;
    if (Math.abs(u) <= B) return { pos: aMundo(lado, u, 0, VEREDA), giro: lado * Math.PI / 2 };
    const f = (Math.abs(u) - B) / ARCO * Math.PI / 2, g = Math.sign(u);
    return { pos: aMundo(lado, g * (B + R * Math.sin(f)), 0, B + R * Math.cos(f)), giro: lado * Math.PI / 2 + g * f };
  }

  /* ---------- las cuatro manzanas ---------- */
  const A = 22.4;          // borde de la vereda (el cordón), desde el centro de cada manzana
  const FACHADA = 20.68;   // la pared de los edificios, desde el centro de cada manzana
  const ACERA = 0.075;     // altura de la vereda
  const CALLE = 0;         // altura del asfalto
  const RUEDA = 0.1;       // cuánto baja la rueda desde el origen de cada auto
  const CENTRO = new T.Vector3(0, 1, -50); // el medio de las cuatro manzanas
  const centroDe = b => new T.Vector3(MANZANAS[b].cx, 0, MANZANAS[b].cz);
  const manzanas = {};

  /* ---------- escena ---------- */
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true }); }
  catch (e) { $('#estado').textContent = 'Este navegador no puede mostrar el 3D.'; return; }
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const escena = new T.Scene();
  escena.environment = new T.PMREMGenerator(renderer).fromScene(new T.RoomEnvironment(), 0.04).texture;
  escena.environmentIntensity = 0.3;
  escena.background = new T.Color('#FEF7EC');
  const camara = new T.PerspectiveCamera(32, 1, 0.2, 900);
  escena.add(new T.HemisphereLight(0xffffff, 0xcdbfa8, 1.25));
  const sol = new T.DirectionalLight(0xfff2e0, 1.9);
  sol.position.set(22, 46, 32);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { near: 5, far: 260 });
  sol.shadow.bias = -0.0003; sol.shadow.normalBias = 0.03; sol.shadow.radius = 2;
  const relleno = new T.DirectionalLight(0xdfe8ff, 0.85);
  relleno.position.set(-30, 25, -34);
  escena.add(sol, sol.target, relleno);

  /* ---------- la ciudad ---------- */
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer;
  const ACABADO = { vidrio: [0.22, 0.35], metal: [0.45, 0.4], auto: [0.35, 0.25] };
  const MAT_TRONCO = new T.MeshStandardMaterial({ color: '#6b4a32', roughness: 0.95 });
  const MAT_TIERRA = new T.MeshStandardMaterial({ color: '#7a5a3f', roughness: 1 });
  const VERDES = ['#4f9d4a', '#5aa94f', '#3f8a46', '#68b25a', '#4a9650'].map(c => new T.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
  /* un árbol bajo poligonal: tronco, tres copas apiladas y su tacita de tierra */
  function arbol(x, z, k) {
    const g = new T.Group(), v = VERDES[Math.abs(Math.round(k)) % VERDES.length];
    const tierra = new T.Mesh(new T.PlaneGeometry(1.1, 1.1), MAT_TIERRA);
    tierra.rotation.x = -Math.PI / 2; tierra.position.set(0, ACERA + 0.012, 0); tierra.receiveShadow = true;
    const tronco = new T.Mesh(new T.CylinderGeometry(0.11, 0.16, 2.8, 8), MAT_TRONCO);
    tronco.position.y = ACERA + 1.4; tronco.castShadow = true;
    g.add(tierra, tronco);
    [[1.45, 2.7, 3.6], [1.15, 3.9, 3.0], [0.8, 4.9, 2.4]].forEach(([r, y, h], i) => {
      const c = new T.Mesh(new T.CylinderGeometry(r * 0.35, r, h * 0.55, 9), v);
      c.position.y = ACERA + y + h * 0.1 - i * 0.05; c.castShadow = true; c.receiveShadow = true;
      g.add(c);
    });
    g.position.set(x, 0, z);
    return g;
  }
  /* las tres copas de un árbol de los caños de Seguí que llegás, sobre sus troncos reales (en medidas del modelo) */
  function copasSegui(j) {
    const g = new T.Group(), e = 0.42;
    [[-2.01, 1.12, 0], [2.01, 1.12, 1]].forEach(([x, z, k]) => {
      [[1.45, 2.7, 3.6], [1.15, 3.9, 3.0], [0.8, 4.9, 2.4]].forEach(([r, y, h], i) => {
        const c = new T.Mesh(new T.CylinderGeometry(r * 0.35 * e, r * e, h * 0.55 * e, 9), VERDES[(k + 1) % VERDES.length]);
        c.position.set(x - j.centro.x, (y + h * 0.1 - i * 0.05) * e - j.centro.y, z - j.centro.z);
        c.castShadow = true; c.receiveShadow = true;
        g.add(c);
      });
    });
    return g;
  }
  const PUERTA = '#5c7d8a';
  function armarBloque(d) {
    const grupo = new T.Group(), span = [0, 1, 2].map(k => d.max[k] - d.min[k]);
    for (const m of d.meshes) {
      /* sin rejas, barandas ni persianas: ensucian la fachada */
      if (m.c === '#55595e') continue;
      const q = new Uint16Array(bytes(m.p)), pos = new Float32Array(q.length);
      for (let i = 0; i < q.length; i++) pos[i] = d.min[i % 3] + q[i] / 65535 * span[i % 3];
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      let idx = m.b === 32 ? new Uint32Array(bytes(m.i)) : new Uint16Array(bytes(m.i));
      /* sin balcones ni cornisas que salen de la pared: quedan volando delante de los juegos */
      if (d.edificio) {
        const k = [];
        for (let t = 0; t < idx.length; t += 3) {
          let afuera = 0, abajo = Infinity;
          for (let e = 0; e < 3; e++) {
            const v = idx[t + e] * 3;
            afuera = Math.max(afuera, Math.abs(pos[v]), Math.abs(pos[v + 2])); abajo = Math.min(abajo, pos[v + 1]);
          }
          if (!(abajo > 0.5 && afuera > FACHADA + 0.06 && afuera < FACHADA + 0.9)) k.push(idx[t], idx[t + 1], idx[t + 2]);
        }
        idx = Uint32Array.from(k);
      }
      geo.setIndex(new T.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      const [roughness, metalness] = ACABADO[m.m] || [0.92, 0];
      const malla = new T.Mesh(geo, new T.MeshStandardMaterial({ color: m.c === '#7a5c46' ? PUERTA : m.c, roughness, metalness, flatShading: true, side: T.DoubleSide }));
      malla.castShadow = m.m !== 'piso'; malla.receiveShadow = true;
      grupo.add(malla);
    }
    return grupo;
  }
  /* el asfalto se extiende bajo todo, así nunca se ve dónde termina el piso */
  function suelo() {
    const malla = new T.Mesh(new T.PlaneGeometry(112, 112), new T.MeshStandardMaterial({ color: '#46464b', roughness: 0.92 }));
    malla.rotation.x = -Math.PI / 2; malla.position.set(CENTRO.x, -0.02, CENTRO.z);
    malla.receiveShadow = true;
    escena.add(malla);
  }
  /* autos estacionados en la calle, corridos para no tapar los juegos */
  function autos(clave, alto, protos) {
    const ocupado = (lado, x) => JUEGOS.some(m => m.tipo === clave && m.lado === lado && Math.abs(m.x - x) < (m.caja[3] - m.caja[0]) / 2 + 2.6);
    const nombres = ['auto3', 'auto2', 'auto4', 'auto1'];
    let n = 0;
    for (let lado = 0; lado < 4; lado++) {
      for (const x of [-12, 11]) {
        if (ocupado(lado, x) || (n * 7 + lado * 3 + (x > 0 ? 1 : 0)) % 3 === 0) continue;
        const o = protos[nombres[n++ % 4]].clone();
        o.scale.setScalar(0.5);
        o.position.copy(aMundo(lado, x, CALLE + RUEDA, A + 0.75)); o.rotation.y = lado * Math.PI / 2;
        alto.add(o);
      }
    }
  }
  /* en la ochava no va ninguna puerta detrás del juego */
  function quitarPuertas(c, radio) {
    escena.updateMatrixWorld(true);
    const v = new T.Vector3();
    escena.traverse(o => {
      /* puertas y también ventanas (vidrio y marco) de la planta baja: detrás del juego queda la pared lisa */
      const col = o.isMesh && o.material.color ? o.material.color.getHexString() : '';
      if (!o.isMesh || ![PUERTA.slice(1), '8fb4c4', 'cbc5ba'].includes(col) || !o.geometry.index) return;
      const P = o.geometry.attributes.position, I = o.geometry.index, k = [];
      for (let t = 0; t < I.count; t += 3) {
        const q = new T.Vector3();
        for (let e = 0; e < 3; e++) q.add(v.fromBufferAttribute(P, I.getX(t + e)).applyMatrix4(o.matrixWorld));
        q.multiplyScalar(1 / 3);
        if (q.distanceTo(c) >= radio || (col === 'cbc5ba' && q.y < 0.4) || q.y > 2.2) k.push(I.getX(t), I.getX(t + 1), I.getX(t + 2));
      }
      if (k.length !== I.count) o.geometry.setIndex(k);
    });
  }
  /* detrás de cada juego, su placa y su tipología: pared lisa. Se sacan ventanas, puertas, rejas y zócalo
     de ese tramo de la planta baja y se pone un paño del color de la fachada */
  const PAREDES = ['b5654a', 'e3d3bb', 'efe6d8', 'dccfbd', 'e9dfcd', 'e7d9c4', 'b9654a'];
  const tapas = [];
  function tapar(edificios, alto, lado, [x0, x1, y1, tramos]) {
    const a = lado * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), v = new T.Vector3();
    edificios.traverse(o => {
      if (!o.isMesh || PAREDES.includes(o.material.color.getHexString())) return;
      const P = o.geometry.attributes.position, I = o.geometry.index, k = [];
      for (let t = 0; t < I.count; t += 3) {
        let X = 0, Y = 0, Z = 0, arriba = 0; /* solo lo que queda entero debajo del paño: nada queda colgando */
        for (let e = 0; e < 3; e++) {
          v.fromBufferAttribute(P, I.getX(t + e));
          X += v.x * c - v.z * s; Y += v.y; Z += v.x * s + v.z * c; arriba = Math.max(arriba, v.y);
        }
        X /= 3; Y /= 3; Z /= 3;
        /* el zócalo queda: es el mismo de toda la cuadra */
        const dentro = arriba > 0.32 && arriba < y1 + 0.02 && X > x0 && X < x1 && Y > ACERA - 0.01 && Z > FACHADA - 1.5 && Z < FACHADA + 0.6;
        if (!dentro) k.push(I.getX(t), I.getX(t + 1), I.getX(t + 2));
      }
      if (k.length !== I.count) o.geometry.setIndex(k);
    });
    for (const [a0, a1, color] of tramos) {
      const g = new T.Group(), h = y1 - ACERA;
      const p = new T.Mesh(new T.PlaneGeometry(a1 - a0 + 0.004, h), new T.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true }));
      p.position.set((a0 + a1) / 2, ACERA + h / 2, FACHADA - 0.005);
      p.receiveShadow = true;
      g.rotation.y = a; g.add(p);
      alto.add(g);
      tapas.push(p);
    }
  }
  async function ciudad() {
    const r = await fetch('assets/ciudad.json');
    if (!r.ok) throw new Error('ciudad');
    const d = await r.json();
    suelo();
    const protos = Object.fromEntries(Object.entries(d.protos).filter(([n]) => n.startsWith('auto')).map(([n, p]) => [n, armarBloque(p)]));
    /* calles, veredas, cordones y mobiliario: todo junto, en coordenadas del barrio */
    for (const [clave, M] of Object.entries(MANZANAS)) {
      /* todo lo que tiene altura va junto */
      const alto = new T.Group();
      alto.position.copy(centroDe(clave));
      const edificios = armarBloque({ ...d.b[M.obj], edificio: true });
      if (clave === PLAZA.b) recortar(edificios, PLAZA.x1, PLAZA.z1);
      medirAlturas(clave, edificios);
      alto.add(edificios);
      /* el borde de la categoría: una franja de color sobre el cordón */
      const franja = new T.MeshStandardMaterial({ color: M.color, roughness: 0.85 });
      for (let lado = 0; lado < 4; lado++) {
        const g = new T.Group(), f = new T.Mesh(new T.PlaneGeometry(2 * (A - 0.4), 0.2), franja);
        f.rotation.x = -Math.PI / 2; f.position.set(0, ACERA + 0.008, A - 0.12);
        f.receiveShadow = true;
        g.rotation.y = lado * Math.PI / 2; g.add(f);
        alto.add(g);
      }
      /* la vereda trae agujeros (tapas de registro): se tapan con el mismo color, un pelo abajo de la superficie */
      const relleno = new T.MeshStandardMaterial({ color: '#cfcfcb', roughness: 0.95 });
      for (let lado = 0; lado < 4; lado++) {
        const g = new T.Group(), f = new T.Mesh(new T.PlaneGeometry(2 * A, A - FACHADA + 0.4), relleno);
        f.rotation.x = -Math.PI / 2; f.position.set(0, ACERA - 0.006, (A + FACHADA) / 2 - 0.2);
        f.receiveShadow = true;
        g.rotation.y = lado * Math.PI / 2; g.add(f);
        alto.add(g);
      }
      /* árboles: sobre el cordón, cada 10 m, lejos de los juegos de esa vereda */
      for (let lado = 0; lado < 4; lado++) {
        for (const x of [-15, -5, 5, 15]) {
          const cerca = JUEGOS.some(m => m.tipo === clave && (m.lado + M.vuelta) % 4 === lado && Math.abs(m.x - x) < 6);
          if (cerca) continue;
          const g = new T.Group();
          g.rotation.y = lado * Math.PI / 2;
          g.add(arbol(x, A - 1.0, (x * 7 + lado * 13 + clave.length) % 5));
          alto.add(g);
        }
      }
      for (const m of JUEGOS) if (m.tipo === clave && m.tapa) tapar(edificios, alto, (m.lado + M.vuelta) % 4, m.tapa);
      autos(clave, alto, protos);
      escena.add(alto);
      manzanas[clave] = { alto, edificios };
    }
    escena.updateMatrixWorld(true);
    plaza();
  }
  /* ---------- la plaza (Ayacucho y Perón) ----------
     De frente, a la derecha: la manzana de Sensorial (adelante a la derecha), en su esquina de adelante que da al cruce del medio,
     lejos de sus dos juegos (¿Me escuchás? en la otra esquina, Toca toca atrás). Las cuentas se hacen en el "marco de la plaza"
     (q = p girado un cuarto de vuelta, así esa esquina queda en +x +z): se sacan las casas de ese pedazo (qx > x1 y qz > z1) y se pone el modelo de Rhino (tools/plaza.py), a escala 1:2
     como los juegos. Su terreno mide 12 x 10 m: los muros quedan contra las casas y la reja da a las dos calles. */
  /* x1 llega un poco más atrás que el terreno (10 m): así el corte cae justo detrás de una casa angosta y no deja una pared finita;
     el metro que sobra queda como vereda, delante de la reja */
  const PLAZA = { id: 'plaza', b: 'sensorial', x1: FACHADA - 11.2, z1: FACHADA - 12, nombre: 'La plaza', tipo: 'plaza', plaza: true,
    /* se la mira desde la esquina (entre los lados 3 y 0 del recorrido), en diagonal */
    s: 3 * Q + B + ARCO / 2, ancho: 14, alto: 3,
    como: 'En la calle, cada tipología aparece por separado. En la manzana de Ayacucho y Perón las cuatro se unen y forman la plaza: el nodo del sistema.',
    aporta: 'Nace una plaza con las cuatro tipologías juntas. Suma al sistema, no lo reemplaza.' };
  /* del marco de la manzana (p) al de la plaza (q) y vuelta: un cuarto de vuelta, el mismo giro que el grupo 'marco' de plaza() */
  const aQ = v => [v[2], v[1], -v[0]], aP = q => [-q[2], q[1], q[0]];
  /* corta las casas por esas dos rectas: se queda lo que está afuera del rectángulo */
  function recortar(casas, x1, z1) {
    const corte = (pol, eje, valor, signo) => {
      const out = [];
      for (let i = 0; i < pol.length; i++) {
        const a = pol[i], b = pol[(i + 1) % pol.length];
        const da = (a[eje] - valor) * signo, db = (b[eje] - valor) * signo;
        if (da >= 0) out.push(a);
        if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push(a.map((v, k) => v + (b[k] - v) * t)); }
      }
      return out;
    };
    casas.traverse(o => {
      if (!o.isMesh) return;
      const P = o.geometry.attributes.position, I = o.geometry.index, nuevos = [];
      let toca = false;
      for (let t = 0; t < I.count; t += 3) {
        const tri = [0, 1, 2].map(e => { const v = I.getX(t + e); return aQ([P.getX(v), P.getY(v), P.getZ(v)]); });
        if (!tri.some(v => v[0] > x1 + 1e-4 && v[2] > z1 + 1e-4)) { nuevos.push(tri.map(aP)); continue; }
        toca = true;
        /* lo que queda: la parte con x <= x1, y la parte con x > x1 y z <= z1 */
        for (const pol of [corte(tri, 0, x1, -1), corte(corte(tri, 0, x1, 1), 2, z1, -1)]) {
          for (let k = 1; k + 1 < pol.length; k++) nuevos.push([pol[0], pol[k], pol[k + 1]].map(aP));
        }
      }
      if (!toca) return;
      const pos = new Float32Array(nuevos.length * 9);
      nuevos.forEach((tri, i) => tri.forEach((v, e) => pos.set(v, i * 9 + e * 3)));
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      geo.setIndex(new T.BufferAttribute(Uint32Array.from({ length: nuevos.length * 3 }, (_, i) => i), 1));
      geo.computeVertexNormals();
      o.geometry.dispose(); o.geometry = geo;
    });
  }
  async function plaza() {
    const M = manzanas[PLAZA.b];
    /* donde se cortaron las casas: medianeras lisas, del alto de la casa de al lado, metro por metro */
    const mapa = alturas[PLAZA.b], celda = v => entre(Math.floor(v + CELDAS / 2), 0, CELDAS - 1);
    /* todo lo de la plaza va en un grupo girado: adentro se trabaja en el marco q (la esquina en +x +z) */
    const marco = new T.Group(); marco.rotation.y = -Math.PI / 2; M.alto.add(marco);
    const altoEn = (qx, qz) => { const [x, , z] = aP([qx, 0, qz]); return mapa[celda(x) * CELDAS + celda(z)]; };
    const medianera = new T.MeshStandardMaterial({ color: '#e3d3bb', roughness: 0.95, flatShading: true, side: T.DoubleSide });
    const lado = (largo, alto, x, z, giro) => {
      const p = new T.Mesh(new T.PlaneGeometry(largo, alto), medianera);
      p.position.set(x, ACERA + alto / 2, z); p.rotation.y = giro; p.castShadow = p.receiveShadow = true;
      marco.add(p);
    };
    for (let z = PLAZA.z1; z < FACHADA - 1e-3; z += 1) {
      const z2 = Math.min(z + 1, FACHADA), h = altoEn(PLAZA.x1 - 0.5, (z + z2) / 2);
      if (h > ACERA + 0.3) lado(z2 - z, h - ACERA, PLAZA.x1 - 0.003, (z + z2) / 2, Math.PI / 2);
    }
    for (let x = PLAZA.x1; x < FACHADA - 1e-3; x += 1) {
      const x2 = Math.min(x + 1, FACHADA), h = altoEn((x + x2) / 2, PLAZA.z1 - 0.5);
      if (h > ACERA + 0.3) lado(x2 - x, h - ACERA, (x + x2) / 2, PLAZA.z1 - 0.003, 0);
    }
    /* el piso de la plaza va al nivel de la vereda */
    const piso = new T.Mesh(new T.PlaneGeometry(FACHADA - PLAZA.x1, FACHADA - PLAZA.z1), new T.MeshStandardMaterial({ color: '#cfcfcb', roughness: 0.95 }));
    piso.rotation.x = -Math.PI / 2; piso.position.set((PLAZA.x1 + FACHADA) / 2, ACERA - 0.004, (PLAZA.z1 + FACHADA) / 2); piso.receiveShadow = true;
    marco.add(piso);
    const r = await fetch('assets/plaza.json?v=4');
    if (!r.ok) return;
    const datos = await r.json(), modelo = armarBloque(datos);
    /* los dibujos de crayón (calcos): planos con su imagen, en el piso, los muros, los carteles y los juegos */
    const cargador = new T.TextureLoader(), texturas = {};
    for (const k of datos.calcos || []) {
      if (!texturas[k.t]) {
        texturas[k.t] = cargador.load('assets/plaza/' + k.t + '.webp', () => { renderer.shadowMap.needsUpdate = true; pedirCuadro(); });
        texturas[k.t].colorSpace = T.SRGBColorSpace; texturas[k.t].anisotropy = 4;
      }
      const mat = new T.MeshStandardMaterial({ map: texturas[k.t], transparent: true, alphaTest: 0.04, roughness: 0.9, side: T.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, depthWrite: false });
      const plano = new T.Mesh(new T.PlaneGeometry(k.w, k.h), mat);
      const der = new T.Vector3(...k.r), arr = new T.Vector3(...k.u), n = new T.Vector3().crossVectors(der, arr);
      plano.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(der, arr, n));
      plano.position.set(...k.c);
      plano.receiveShadow = true; plano.renderOrder = 1;
      modelo.add(plano);
    }
    /* en el Rhino la esquina abierta está en (24, 20) m: a escala 1:2 queda en (12, -10) y va a la esquina de la manzana */
    modelo.rotation.y = -Math.PI / 2;
    modelo.position.set(PLAZA.x1, ACERA, FACHADA - 12);
    marco.add(modelo);
    PLAZA.modelo = modelo;
    escena.updateMatrixWorld(true);
    PLAZA.caja = new T.Box3().setFromObject(modelo);
    PLAZA.centro = PLAZA.caja.getCenter(new T.Vector3()).setY(ACERA);
    renderer.shadowMap.needsUpdate = true;
    pedirCuadro();
  }
  /* la altura de las casas, metro por metro (cada manzana tiene la suya) */
  const CELDAS = 48, alturas = {};
  function medirAlturas(clave, casas) {
    const mapa = alturas[clave] = new Float32Array(CELDAS * CELDAS);
    const celda = v => entre(Math.floor(v + CELDAS / 2), 0, CELDAS - 1);
    casas.traverse(o => {
      if (!o.isMesh) return;
      const p = o.geometry.getAttribute('position'), l = o.geometry.getIndex().array;
      for (let i = 0; i < l.length; i += 3) {
        const x = [0, 1, 2].map(k => p.getX(l[i + k])), z = [0, 1, 2].map(k => p.getZ(l[i + k]));
        const y = Math.max(...[0, 1, 2].map(k => p.getY(l[i + k])));
        for (let a = celda(Math.min(...x)); a <= celda(Math.max(...x)); a++) {
          for (let c = celda(Math.min(...z)); c <= celda(Math.max(...z)); c++) mapa[a * CELDAS + c] = Math.max(mapa[a * CELDAS + c], y);
        }
      }
    });
  }
  /* ¿ese punto queda adentro de las casas de otra manzana? */
  function enOtraCasa(p) {
    for (const clave of Object.keys(MANZANAS)) {
      if (clave === vista.b || !alturas[clave]) continue;
      const c = centroDe(clave);
      const x = p.x - c.x, z = p.z - c.z;
      if (Math.abs(x) >= CELDAS / 2 || Math.abs(z) >= CELDAS / 2) continue;
      const h = alturas[clave][Math.floor(x + CELDAS / 2) * CELDAS + Math.floor(z + CELDAS / 2)];
      if (h > 0.5 && p.y < h + 0.2) return true;
    }
    return false;
  }
  /* cuánto hay que subir la mirada para que ninguna casa de enfrente tape lo que estás viendo */
  function cuantoSubir(blanco, giro, pitch, dist) {
    const m = activo(), puntos = [blanco];
    if (m && !m.plaza) {
      const costado = aMundo((m.lado + MANZANAS[m.tipo].vuelta) % 4, 1, 0, 0);
      for (const k of [-0.45, 0, 0.45]) {
        const q = m.centro.clone().addScaledVector(costado, k * m.ancho);
        /* también un poco de calle delante, para que el juego respire */
        puntos.push(q, q.clone().addScaledVector(m.normal, 4).setY(0));
      }
    }
    const p = new T.Vector3();
    for (let extra = 0; pitch + extra < 1.3; extra += 0.035) {
      const ojo = direccion(giro, pitch + extra).multiplyScalar(dist).add(blanco);
      let libre = true;
      for (const q of puntos) {
        for (let i = 1; i <= 48 && libre; i++) libre = !enOtraCasa(p.lerpVectors(q, ojo, i / 48));
      }
      if (libre) return extra;
    }
    return Math.max(0, 1.3 - pitch);
  }
  /* los modelos pesan: cada juego se baja cuando te acercás a su manzana o lo elegís */
  async function juegos() {
    for (const m of JUEGOS) {
      m.sinPiso = true;
      const j = new Visor.Juego(m, lienzo);
      j.raiz = new T.Group(); j.camara = camara;
      j.dibujar = () => { renderer.shadowMap.needsUpdate = true; pedirCuadro(); };
      const [x0, y0, z0, x1, y1, z1] = m.caja;
      j.centro = new T.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      j.medio = new T.Vector3((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2);
      m.j = j;
    }
  }
  function cargar(m) {
    if (m.cargando) return m.cargando;
    return m.cargando = m.j.armar().then(() => {
      m.j.listo = true;
      for (const [k, g] of Object.entries(m.j.partes || {})) if (m.off && m.off[k]) g.position.add(m.off[k]);
      /* las rayas pintadas siempre por encima de la vereda y de la pared */
      if (m.j.partes && m.j.partes.lineas) m.j.partes.lineas.traverse(o => {
        if (!o.isMesh) return;
        o.material = o.material.clone();
        Object.assign(o.material, { side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      });
      /* rayas que Fini pidió sacar */
      if (m.sinLineas && m.j.partes && m.j.partes.lineas) m.j.partes.lineas.visible = false;
      if (m.id === 'segui') m.j.raiz.add(copasSegui(m.j));
      /* dos pasadas: la primera corre el juego contra la pared y la segunda apoya placa y tipología donde quedó */
      pegarALaPared(m); pegarALaPared(m);
      m.nube = puntosDe(m.j, false);
      m.j.raiz.updateMatrixWorld(true);
      renderer.shadowMap.needsUpdate = true;
      pedirCuadro();
    }).catch(e => { console.error(e); m.cargando = null; });
  }
  /* los juegos de pared van un pelo delante del zócalo, así sus rayas pintadas no se esconden */
  const PANO = FACHADA + 0.04;
  function ubicar() {
    for (const m of JUEGOS) {
      const j = m.j, medio = j.medio, lado = (m.lado + MANZANAS[m.tipo].vuelta) % 4, P = m.partes;
      /* la altura es la del modelo de Rhino: su cero es la vereda */
      const y = ACERA + j.centro.y + 0.004;
      /* el juego (sin placa ni tipología): contra la pared, al borde de la vereda o en el medio */
      const zj0 = Math.min(P.juego[2], (P.lineas || P.juego)[2]), zj1 = Math.max(P.juego[5], (P.lineas || P.juego)[5]);
      const f = m.donde === 'pared' ? PANO + 0.002 + j.centro.z
        : m.donde === 'borde' ? A - 0.26 - (zj1 - j.centro.z)
        : m.donde === 'medio' ? (FACHADA + A) / 2 - ((zj0 + zj1) / 2 - j.centro.z)
        : (FACHADA + A) / 2;
      let pos = aMundo(lado, m.x, y, f), giroJ = lado * Math.PI / 2 + (m.volver ? Math.PI : 0);
      if (m.donde === 'ochava') {
        /* en la esquina: sobre el arco de la ochava, mirando en diagonal hacia la calle */
        const fa = Math.PI / 4, u = 19.98 + ((m.radio ?? 0.25) + j.medio.z) * Math.SQRT1_2;
        pos = aMundo(lado, u, y, u);
        giroJ = lado * Math.PI / 2 + fa;
      }
      j.raiz.position.copy(pos.add(centroDe(m.tipo)));
      j.raiz.rotation.y = giroJ;
      escena.add(j.raiz);
      j.raiz.updateMatrixWorld(true);
      /* placa y tipología: sobre la fachada, a un costado del juego (en coordenadas del modelo) */
      const atras = m.donde === 'ochava' ? 0 : PANO + 0.002 - (f - j.centro.z);
      m.off = {
        placa: new T.Vector3(m.placa ?? 0, 0, atras),
        tipo: new T.Vector3(m.tipoX ?? 0, m.tipoY ?? 0, atras),
        lineas: new T.Vector3(0, 0.003, 0.002)
      };
      m.b = m.tipo; m.f = f; m.giroJ = giroJ; m.ladoR = lado;
      /* la caja de todo: juego, rayas, placa y tipología ya corridas */
      const esquinas = [];
      for (const [k, c] of Object.entries(P)) {
        const o = m.off[k] || new T.Vector3();
        for (const sx of [0, 3]) for (const sy of [1, 4]) for (const sz of [2, 5]) {
          esquinas.push(j.raiz.localToWorld(new T.Vector3(c[sx] - j.centro.x + o.x, c[sy] - j.centro.y + o.y, c[sz] - j.centro.z + o.z)));
        }
      }
      const caja = new T.Box3().setFromPoints(esquinas);
      const costado = aMundo(lado, 1, 0, 0);
      const xs = esquinas.map(e => e.clone().sub(centroDe(m.tipo)).dot(costado));
      const x0 = Math.min(...xs), x1 = Math.max(...xs);
      m.ancho = x1 - x0; m.alto = caja.max.y;
      m.altoJuego = j.raiz.localToWorld(new T.Vector3(0, P.juego[4] - j.centro.y, 0)).y;
      m.s = lado * Q + (x0 + x1) / 2;
      if (m.donde === 'ochava') { m.s = lado * Q + B + ARCO / 2; m.f = VEREDA + 3.5; m.ancho = medio.x * 2; }
      if (m.donde === 'ochava') quitarPuertas(pos, 6);
      m.centro = caja.getCenter(new T.Vector3()).setY(j.raiz.position.y);
      m.normal = new T.Vector3(Math.sin(giroJ), 0, Math.cos(giroJ)).multiplyScalar(m.volver ? -1 : 1);
      m.caja = caja.expandByScalar(0.12);
      m.nube = esquinas;
    }
  }
  /* la pared de verdad no siempre está en FACHADA: se mide con un rayo, y el juego (si va en la pared),
     la placa y la tipología se apoyan sobre ella, sin quedar metidos ni flotando */
  const rayoPared = new T.Raycaster();
  function hastaLaPared(m, punto, n) {
    rayoPared.set(punto.clone().addScaledVector(n, 3), n.clone().negate());
    rayoPared.far = 8;
    const h = rayoPared.intersectObjects([manzanas[m.tipo].edificios, ...tapas], true)[0];
    return h ? h.distance - 3 : null;
  }
  /* ya cargado el modelo: se mide dónde quedó de verdad cada cosa y se apoya contra la pared */
  function pegarALaPared(m) {
    const j = m.j, raiz = j.raiz, n = new T.Vector3(Math.sin(m.giroJ), 0, Math.cos(m.giroJ));
    raiz.updateMatrixWorld(true);
    const inv = raiz.matrixWorld.clone().invert();
    const enRaiz = objs => {
      const caja = new T.Box3();
      for (const o of objs) o.traverse(q => {
        if (!q.isMesh) return;
        q.geometry.computeBoundingBox();
        caja.union(q.geometry.boundingBox.clone().applyMatrix4(q.matrixWorld).applyMatrix4(inv));
      });
      return caja;
    };
    const menorHueco = caja => {
      let menor = Infinity;
      for (let i = 0; i <= 8; i++) for (const fy of [0.2, 0.5, 0.8]) {
        const p = new T.Vector3(mezcla(caja.min.x, caja.max.x, i / 8), mezcla(caja.min.y, caja.max.y, fy), caja.min.z);
        const g = hastaLaPared(m, raiz.localToWorld(p), n);
        if (g !== null) menor = Math.min(menor, g);
      }
      return menor;
    };
    const partes = Object.values(j.partes || {});
    if (m.donde === 'pared') {
      const juego = raiz.children.filter(o => !partes.includes(o));
      const menor = menorHueco(enRaiz(juego));
      if (isFinite(menor)) {
        const mover = 0.006 - menor;
        raiz.position.addScaledVector(n, mover);
        raiz.updateMatrixWorld(true);
        m.f += mover;
      }
    }
    /* la tipología, a un costado pero cerca: bien cerca del juego o de su placa */
    if (j.partes && j.partes.tipo && m.donde !== 'ochava') {
      const juego = enRaiz(raiz.children.filter(o => !partes.includes(o)));
      const otros = [juego]; if (j.partes.placa) otros.push(enRaiz([j.partes.placa]));
      const izq = Math.min(...otros.map(c => c.min.x)), der = Math.max(...otros.map(c => c.max.x));
      const t = enRaiz([j.partes.tipo]), AIRE = 0.3;
      if (t.min.x > der + AIRE) j.partes.tipo.position.x -= t.min.x - der - AIRE;
      else if (t.max.x < izq - AIRE) j.partes.tipo.position.x += izq - AIRE - t.max.x;
      j.partes.tipo.updateMatrixWorld(true);
    }
    for (const k of ['placa', 'tipo']) {
      const g = j.partes && j.partes[k]; if (!g) continue;
      let menor;
      if (k === 'tipo') {
        /* la tipología es un cartel de bandera: su soporte (el lado de atrás, en el medio) va apoyado en la pared */
        const c = enRaiz([g]), gaps = [];
        for (const fy of [0.35, 0.6, 0.85]) {
          const h = hastaLaPared(m, raiz.localToWorld(new T.Vector3((c.min.x + c.max.x) / 2, mezcla(c.min.y, c.max.y, fy), c.min.z)), n);
          if (h !== null) gaps.push(h);
        }
        gaps.sort((a, b) => a - b);
        menor = gaps.length ? gaps[Math.floor(gaps.length / 2)] : Infinity;
      } else menor = menorHueco(enRaiz([g]));
      if (isFinite(menor)) { g.position.z -= menor - 0.015; g.updateMatrixWorld(true); }
    }
    /* con todo en su lugar, el encuadre se mide sobre lo que hay de verdad */
    raiz.updateMatrixWorld(true);
    /* el encuadre mira el juego, su placa y su tipología: las rayas del piso siguen más allá */
    const sinRayas = raiz.children.filter(o => !(j.partes && o === j.partes.lineas));
    const todo = new T.Box3(); for (const o of sinRayas) todo.expandByObject(o);
    const local = enRaiz(sinRayas);
    m.alto = todo.max.y;
    m.altoJuego = enRaiz(raiz.children.filter(o => !partes.includes(o))).max.y + raiz.position.y;
    const antes = m.s;
    if (m.donde !== 'ochava') {
      m.ancho = local.max.x - local.min.x;
      const medio = raiz.localToWorld(local.getCenter(new T.Vector3()));
      m.s = m.ladoR * Q + medio.clone().sub(centroDe(m.tipo)).dot(aMundo(m.ladoR, 1, 0, 0));
      m.centro = medio.setY(raiz.position.y);
    }
    m.caja = todo.expandByScalar(0.12);
    if (viaje && viaje.hacia === m) viaje.ds += envolver(m.s - antes, P);
  }
  /* algunos puntos de cada juego: sirven para que su nombre no lo tape */
  function puntosDe(j, pintado) {
    const l = [];
    if (pintado) {
      for (let i = 0; i <= 24; i++) for (let k = 0; k <= 4; k++) {
        l.push(j.raiz.localToWorld(new T.Vector3((i / 12 - 1) * j.medio.x, 0, (k / 2 - 1) * j.medio.z)));
      }
      return l;
    }
    j.raiz.traverse(o => {
      if (!o.isMesh) return;
      const p = o.geometry.getAttribute('position'), paso = Math.max(1, Math.floor(p.count / 160));
      for (let i = 0; i < p.count; i += paso) l.push(o.localToWorld(new T.Vector3(p.getX(i), p.getY(i), p.getZ(i))));
    });
    const salto = Math.max(1, Math.floor(l.length / 1500));
    return l.filter((_, i) => i % salto === 0);
  }

  /* ---------- cámara ---------- */
  /* tres alturas: z = 0 las cuatro manzanas, z = MZ una manzana, z = 1 frente a un juego */
  const MZ = 0.5, CUARTO = Math.PI / 2;
  const inicio = centroDe('exploracion');
  const vista = { b: 'exploracion', cx: inicio.x, cz: inicio.z, s: 0, g: 0, z: 0, dist: 14, desvio: 0, altura: 0.8, picado: 17, fondo: 0, panel: 0, subir: 0 };
  let W = 1, H = 1, viaje = null, barra = 90;
  const toma = { todo: { dist: 160, corrido: 0 }, mz: { dist: 90, corrido: 0 } };
  const tangente = () => Math.tan(T.MathUtils.degToRad(camara.fov / 2));
  const vertical = () => W / H < 0.8;
  const fichaAbajo = () => W <= 960;

  const aca = () => JUEGOS.filter(m => m.b === vista.b);
  /* donde frena el recorrido: los juegos de la manzana y, en la de Sensorial, la plaza */
  const paradas = () => (vista.b === PLAZA.b && PLAZA.modelo ? [...aca(), PLAZA] : aca());
  function activo() {
    if (vista.z < 0.8) return null;
    let mejor = null, d = 1e9;
    for (const m of paradas()) {
      const dif = Math.abs(envolver(m.s - vista.s, P));
      if (dif < m.ancho / 2 + 1.5 && dif < d) { d = dif; mejor = m; }
    }
    return mejor;
  }
  let PANEL = 552; // lo que ocupa la ficha a la derecha
  function encuadreDe(m) {
    const tv = tangente(), conFicha = !ficha.hidden;
    const libre = conFicha && !fichaAbajo() ? W - PANEL : W;
    const th = tv * libre / H;
    if (!m) return { dist: Math.max(6.5 / (2 * th), 15), desvio: 0, altura: 0.9, picado: 17, fondo: 0 };
    /* la plaza entera, de arriba y en diagonal, mirando desde la esquina hacia su centro */
    if (m.plaza) return { dist: Math.max(15 * 1.1 / (2 * th), 13 / (2 * tv)), desvio: 0, altura: 1, picado: 34, fondo: -7 };
    const estrecho = vertical() && m.angosto;
    const desvio = estrecho ? m.angosto[0] : m.giro + (vertical() && m.ancho > 3 ? 0.35 : 0);
    const ancho = m.ancho * Math.cos(desvio) + 0.8 * Math.sin(desvio);
    const aire = conFicha ? 1.12 : vertical() ? 1.05 : W < 1000 ? 1.3 : 1.34;
    /* con la ficha abajo, el juego tiene que entrar en el tercio de arriba */
    const altoLibre = conFicha && fichaAbajo() ? 0.27 : 1;
    const pared = !['vereda', 'borde', 'raya', 'medio'].includes(m.donde);
    const margen = altoLibre < 1 ? 0.4 : pared ? 0.45 : 0.9;
    const dist = Math.max(ancho * aire / (2 * th), (m.alto + margen) / (2 * tv * altoLibre), m.ancho < 1.2 ? 2.4 : pared ? 3 : 4);
    return { dist, desvio, altura: m.alto * 0.62, picado: estrecho ? m.angosto[1] : m.alto3d, fondo: m.f - VEREDA };
  }
  const direccion = (giro, picado) => new T.Vector3(Math.sin(giro) * Math.cos(picado), Math.sin(picado), Math.cos(giro) * Math.cos(picado));
  const inclinacion = () => (W / H > 0.9 ? 0.2 : 0.07);
  const picadoTodo = () => T.MathUtils.degToRad(W / H > 1.5 ? 43 : W / H > 0.9 ? 50 : 62);
  const picadoMz = () => T.MathUtils.degToRad(W / H > 0.9 ? 44 : 54);
  /* a qué distancia mirar un cuadrado de lado 2 * borde para que llene el espacio libre */
  function medirToma(hx, hz, centro, pitch, aire, arriba) {
    const altoLibre = Math.max(200, H - barra - arriba);
    const tv = tangente() * altoLibre / H, th = tangente() * (W - 8) / H;
    const puntos = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) puntos.push(new T.Vector3(x * hx, 0, z * hz), new T.Vector3(x * (hx - 5), 9, z * (hz - 5)));
    const medio = centro.clone();
    const dir = direccion(inclinacion(), pitch);
    const der = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), dir).normalize();
    const arr = new T.Vector3().crossVectors(dir, der);
    let d = 0;
    for (const q of puntos) {
      const p = q.clone().add(centro).sub(medio);
      d = Math.max(d, Math.abs(p.dot(der)) / th + p.dot(dir), Math.abs(p.dot(arr)) / tv + p.dot(dir));
    }
    const dist = d * aire;
    camara.position.copy(dir).multiplyScalar(dist).add(medio);
    camara.lookAt(medio); camara.aspect = W / H; camara.clearViewOffset(); camara.updateProjectionMatrix(); camara.updateMatrixWorld();
    const ys = puntos.map(q => (1 - q.clone().add(centro).project(camara).y) / 2 * H);
    /* el centro del dibujo va al centro del espacio libre */
    return { dist, corrido: (Math.min(...ys) + Math.max(...ys)) / 2 - (arriba + altoLibre / 2) };
  }
  function medirTomas() {
    const b = $('#barra');
    if (b.offsetHeight) barra = H - b.offsetTop + 6;
    /* de cerca a propósito: las puntas pueden quedar un poco afuera */
    toma.todo = medirToma(52, 52, CENTRO, picadoTodo(), W / H > 0.9 ? 0.92 : 0.86, 10);
    toma.mz = medirToma(A + 2, A + 2, new T.Vector3(0, 1, 0), picadoMz(), W / H > 1.5 ? 0.97 : 0.95, 44);
  }
  /* movimiento libre: arrastrar gira alrededor, shift/alt/botón derecho + arrastrar desplaza; las flechas, Ver todo y las tipologías lo devuelven al recorrido */
  const libre = { yaw: 0, pitch: 0, px: 0, pz: 0, vuelve: false };
  const hayLibre = () => Math.abs(libre.yaw) + Math.abs(libre.pitch) + Math.abs(libre.px) + Math.abs(libre.pz) > 0.001;
  function aplicarLibre(blanco) {
    const off = camara.position.clone().sub(blanco), len = off.length();
    const az = Math.atan2(off.x, off.z) + libre.yaw;
    const el = entre(Math.asin(off.y / len) + libre.pitch, 0.1, 1.5);
    off.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(len);
    const b = blanco.clone(); b.x += libre.px; b.z += libre.pz;
    camara.position.copy(b).add(off);
    return b;
  }
  let luz = null, mira = new T.Vector3(), base = new T.Vector3();
  /* en la plaza, lo que mirás no sale de la plaza */
  function dentroDePlaza() {
    const c = PLAZA.caja;
    if (!c) return;
    libre.px = entre(libre.px, c.min.x + 0.8 - base.x, c.max.x - 0.8 - base.x);
    libre.pz = entre(libre.pz, c.min.z + 0.8 - base.z, c.max.z - 0.8 - base.z);
  }
  function colocar() {
    const hl = hayLibre();
    const z = vista.z, a = entre(z / MZ, 0, 1), e = entre((z - MZ) / (1 - MZ), 0, 1);
    const r = recorrido(vista.s);
    const lejos = vista.g + inclinacion();
    const cercaGiro = r.giro + vista.desvio;
    const giro = lejos + envolver(cercaGiro - lejos, DOS) * e;
    const pitch = mezcla(mezcla(picadoTodo(), picadoMz(), a), T.MathUtils.degToRad(vista.picado), e);
    const cerca = vista.dist * (1 - Math.max(0, z - 1) * 0.9);
    const medio = mezcla(Math.log(toma.todo.dist), Math.log(toma.mz.dist), a);
    const dist = Math.exp(mezcla(medio, Math.log(cerca), e));
    const afuera = new T.Vector3(Math.sin(r.giro), 0, Math.cos(r.giro)).multiplyScalar(vista.fondo);
    const enJuego = r.pos.add(afuera);
    enJuego.x += vista.cx; enJuego.z += vista.cz;
    const blanco = CENTRO.clone().lerp(new T.Vector3(vista.cx, 1, vista.cz), a).lerp(enJuego.setY(vista.altura), e);
    const falta = e > 0.01 ? cuantoSubir(blanco, giro, pitch, dist) : 0;
    camara.position.copy(direccion(giro, pitch + vista.subir * e)).multiplyScalar(dist).add(blanco);
    mira = hl ? aplicarLibre(blanco) : blanco; base = blanco;
    camara.lookAt(mira);
    camara.aspect = W / H;
    /* con la ficha abierta, el juego se corre para que no lo tape */
    const dx = fichaAbajo() ? 0 : PANEL / 2 * vista.panel;
    const lugar = mezcla(toma.todo.corrido, toma.mz.corrido, a) * (1 - e);
    const dy = (fichaAbajo() ? H * 0.335 * vista.panel : 0) + lugar + barra * 0.45 * e * (1 - vista.panel);
    if (dx || dy) camara.setViewOffset(W, H, dx, dy, W, H); else camara.clearViewOffset();
    camara.updateProjectionMatrix();
    camara.updateMatrixWorld();
    /* el sol acompaña la mirada; de cerca la sombra se concentra en la manzana donde estás */
    const cercano = e > 0.5, radio = cercano ? 34 : 118;
    const foco = cercano ? new T.Vector3(vista.cx, 0, vista.cz) : new T.Vector3(CENTRO.x, 0, CENTRO.z);
    if (luz === null || Math.abs(envolver(giro - luz.giro, DOS)) > 0.02 || luz.radio !== radio || luz.foco.distanceTo(foco) > 0.5) {
      luz = { giro, radio, foco };
      sol.target.position.copy(foco); sol.target.updateMatrixWorld();
      sol.position.set(Math.sin(giro + 0.55) * 60, 80, Math.cos(giro + 0.55) * 60).add(foco);
      relleno.position.set(Math.sin(giro - 0.9) * 40, 26, Math.cos(giro - 0.9) * 40);
      Object.assign(sol.shadow.camera, { left: -radio, right: radio, top: radio, bottom: -radio });
      sol.shadow.camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    }
    return falta;
  }
  /* de cerca la calle se extiende, así nunca se ve dónde termina el piso */
  function extenderCalle() {
    const cerca = entre((vista.z - MZ) / (1 - MZ), 0, 1);
    void cerca;
  }

  /* ---------- carteles ---------- */
  function rotulos() {
    /* la plaza tiene su cartel: de lejos te lleva a ella; ahí, abre su ficha */
    PLAZA.cartel = document.createElement('button');
    PLAZA.cartel.type = 'button';
    PLAZA.cartel.className = 'cartel plaza';
    PLAZA.cartel.textContent = PLAZA.nombre;
    PLAZA.cartel.hidden = true;
    PLAZA.cartel.addEventListener('click', () => (activo() === PLAZA ? abrir(PLAZA) : irPlaza()));
    $('#carteles').append(PLAZA.cartel);
    for (const m of JUEGOS) {
      m.cartel = document.createElement('button');
      m.cartel.type = 'button';
      m.cartel.className = 'cartel ' + m.tipo;
      m.cartel.textContent = m.nombre;
      /* el nombre te lleva al juego; si ya estás ahí, abre la ficha */
      m.cartel.addEventListener('click', () => (activo() === m ? abrir(m) : ir(m)));
      $('#carteles').append(m.cartel);
      /* de lejos, un círculo con el ícono por juego: te lleva derecho a él */
      m.punto = document.createElement('button');
      m.punto.type = 'button';
      m.punto.className = 'punto ' + m.tipo;
      m.punto.setAttribute('aria-label', 'Ir a ' + m.nombre);
      m.punto.title = m.nombre;
      m.punto.innerHTML = '<img src="assets/fig/frente-' + m.tipo + '.webp" alt="">';
      m.punto.addEventListener('click', () => ir(m));
      $('#carteles').append(m.punto);
      m.hilo = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      m.hilo.innerHTML = '<line/><circle r="4"/>';
      hilos.append(m.hilo);
    }
  }
  const aPantalla = v => {
    const q = v.clone().project(camara);
    return { x: (q.x + 1) / 2 * W, y: (1 - q.y) / 2 * H, delante: q.z < 1 };
  };
  const deFrente = m => {
    const v = camara.position.clone().sub(m.centro).setY(0).normalize();
    return v.dot(m.normal) > 0.25;
  };
  /* cada cartel sale de su juego, justo arriba; solo se corre lo necesario para no pisar a otro */
  function acomodarCarteles(items, largo) {
    const puestos = [], piso = H - barra;
    const pisa = (x, y, w, h) => puestos.some(o => x < o.x + o.w + 6 && o.x < x + w + 6 && y < o.y + o.h + 5 && o.y < y + h + 5);
    items.sort((p, q) => q.pie.y - p.pie.y);
    for (const o of items) {
      const { w, h, pie } = o, x0 = pie.x - w / 2, y0 = pie.y - largo - h;
      let mejor = null, costo = 1e9;
      const probar = (x, y, extra) => {
        x = entre(x, 6, W - w - 6); y = entre(y, 6, piso - h);
        const c = Math.abs(x - x0) * 1.3 + Math.abs(y - y0) + extra;
        if (c < costo && !pisa(x, y, w, h)) { mejor = { x, y }; costo = c; }
      };
      for (let k = 0; k <= 9; k++) for (const lado of [0, -0.3, 0.3, -0.62, 0.62, -1.1, 1.1]) {
        probar(x0 + lado * w, y0 - k * (h + 6), 0);
        probar(x0 + lado * w, pie.y + largo * 0.7 + k * (h + 6), 60);
      }
      Object.assign(o, mejor || { x: entre(x0, 6, W - w - 6), y: entre(y0, 6, piso - h) });
      puestos.push(o);
    }
  }
  /* lejos: un círculo por juego. En una manzana: todos sus nombres. Frente a un juego: solo ese */
  function etiquetar() {
    const z = vista.z, cercaDe = activo(), conFicha = !ficha.hidden;
    const nivel = z < MZ * 0.55 ? 'todo' : z < 0.8 ? 'manzana' : 'juego';
    $('#barrio').classList.toggle('bajito', H < 600);
    $('#barra').hidden = conFicha;
    $('#todo').setAttribute('aria-pressed', nivel === 'todo');
    for (const b of document.querySelectorAll('.manzanas button')) b.setAttribute('aria-pressed', nivel !== 'todo' && b.dataset.b === vista.b);
    const elegidos = conFicha || nivel === 'todo' ? [] : nivel === 'manzana' ? aca() : cercaDe && !viaje ? [cercaDe] : [];
    const items = [], puntos = [];
    for (const m of JUEGOS) {
      m.cartel.hidden = !elegidos.includes(m);
      m.punto.hidden = conFicha || nivel !== 'todo';
      m.hilo.style.display = 'none';
      if (!m.punto.hidden) {
        const pie = aPantalla(m.centro.clone().setY(m.alto + 0.1));
        if (!pie.delante || pie.x < -20 || pie.x > W + 20 || pie.y < -20 || pie.y > H + 20) m.punto.hidden = true;
        else puntos.push({ m, pie, w: m.punto.offsetWidth, h: m.punto.offsetHeight });
      }
      if (m.cartel.hidden) continue;
      const pie = aPantalla(m.centro.clone().setY(m.alto + 0.1));
      /* al hacer zoom, lo que queda fuera de la pantalla no arrastra su nombre */
      if (!pie.delante || pie.x < -20 || pie.x > W + 20 || pie.y < -20 || pie.y > H + 20) { m.cartel.hidden = true; continue; }
      m.cartel.setAttribute('aria-label', nivel === 'juego' ? m.nombre + ': ver la ficha' : 'Ir a ' + m.nombre);
      m.cartel.classList.toggle('cerca', nivel === 'juego');
      items.push({ m, pie, w: m.cartel.offsetWidth, h: m.cartel.offsetHeight });
    }
    if (nivel === 'juego') {
      for (const o of items) {
        /* el cartel va justo arriba del juego (no de la tipología), siempre a mano para tocarlo */
        const sobre = aPantalla(o.m.centro.clone().setY((o.m.altoJuego || o.m.alto) + 0.12));
        o.x = entre(sobre.x - o.w / 2, 8, W - o.w - 8);
        o.y = entre(sobre.y - o.h - 6, 90, H - o.h - barra);
      }
    } else acomodarCarteles(items, H < 600 || W < 700 ? 20 : 40);
    acomodarCarteles(puntos, 12);
    if (PLAZA.cartel) {
      const c = PLAZA.cartel, ahi = nivel === 'juego' && cercaDe === PLAZA;
      c.hidden = conFicha || !PLAZA.centro || (nivel === 'juego' && !ahi) || (viaje && viaje.hacia === PLAZA);
      if (!c.hidden) {
        const pie = aPantalla(PLAZA.centro.clone().setY(PLAZA.alto + 0.4));
        const w = c.offsetWidth, h = c.offsetHeight;
        if (!pie.delante || pie.x < -20 || pie.x > W + 20 || pie.y < -20 || pie.y > H + 20) c.hidden = true;
        else c.style.transform = `translate(${entre(pie.x - w / 2, 8, W - w - 8)}px, ${entre(pie.y - h - 6, 8, H - h - barra)}px)`;
        c.classList.toggle('cerca', ahi);
        c.setAttribute('aria-label', ahi ? 'La plaza: ver la ficha' : 'Ir a la plaza');
      }
    }
    for (const o of [...items, ...puntos]) {
      const { m, pie, x, y, w, h } = o;
      (puntos.includes(o) ? m.punto : m.cartel).style.transform = `translate(${x}px, ${y}px)`;
      const [l, c] = m.hilo.children;
      /* el hilo sale del borde del cartel que mira al juego */
      /* en los círculos el hilo sale del centro */
      const redondo = puntos.includes(o);
      const x1 = redondo ? x + w / 2 : entre(pie.x, x + 16, x + w - 16), y1 = redondo ? y + h / 2 : pie.y > y + h ? y + h : pie.y < y ? y : y + h / 2;
      m.hilo.style.display = nivel !== 'juego' && Math.hypot(pie.x - x1, pie.y - y1) > 8 ? '' : 'none';
      l.setAttribute('x1', x1); l.setAttribute('y1', y1); l.setAttribute('x2', pie.x); l.setAttribute('y2', pie.y);
      c.setAttribute('cx', pie.x); c.setAttribute('cy', pie.y);
    }
  }

  /* ---------- dibujo, solo cuando algo cambia ---------- */
  let pendiente = false, antes = 0;
  function pedirCuadro() {
    if (pendiente) return;
    pendiente = true;
    antes = antes || performance.now();
    requestAnimationFrame(cuadro);
  }
  function cuadro(ahora) {
    pendiente = false;
    const dt = Math.min(0.05, Math.max(0.001, (ahora - antes) / 1000));
    antes = ahora;
    let sigue = false;
    if (viaje) {
      viaje.t = Math.min(1, viaje.t + dt / viaje.dur);
      const t = viaje.t, k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      vista.s = viaje.s0 + viaje.ds * k;
      vista.g = viaje.g0 + viaje.dg * k;
      vista.z = mezcla(viaje.z0, viaje.z1, k) - Math.sin(Math.PI * k) * viaje.salto;
      vista.cx = mezcla(viaje.c0.x, viaje.c1.x, k); vista.cz = mezcla(viaje.c0.z, viaje.c1.z, k);
      if (t === 1) { const fin = viaje.fin; viaje = null; if (fin) fin(); }
      sigue = true;
    }
    const meta = encuadreDe(viaje ? viaje.hacia : (ficha.hidden ? activo() : abierto));
    const suave = quieto ? 1 : 1 - Math.pow(0.004, dt);
    for (const k of ['dist', 'desvio', 'altura', 'picado', 'fondo']) {
      if (Math.abs(meta[k] - vista[k]) > 0.002) { vista[k] = mezcla(vista[k], meta[k], suave); sigue = true; }
    }
    if (!viaje) {
      /* si cambiaste de manzana haciendo zoom, la mirada la sigue sin saltos */
      const c = centroDe(vista.b);
      for (const [k, v] of [['cx', c.x], ['cz', c.z]]) {
        if (Math.abs(v - vista[k]) > 0.02) { vista[k] = mezcla(vista[k], v, suave); sigue = true; } else vista[k] = v;
      }
    }
    const panel = ficha.hidden ? 0 : 1;
    if (Math.abs(panel - vista.panel) > 0.002) { vista.panel = mezcla(vista.panel, panel, suave); sigue = true; } else vista.panel = panel;
    if (libre.vuelve && hayLibre()) {
      for (const k of ['yaw', 'pitch', 'px', 'pz']) { libre[k] = Math.abs(libre[k]) < 0.002 ? 0 : mezcla(libre[k], 0, suave); }
      sigue = true;
    }
    extenderCalle();
    if (vista.z > 0.2) for (const m of aca()) cargar(m);
    const falta = colocar();
    if (Math.abs(falta - vista.subir) > 0.004) { vista.subir = mezcla(vista.subir, falta, suave); sigue = true; if (quieto) colocar(); }
    renderer.render(escena, camara);
    etiquetar();
    const m = activo();
    if (m && m.j && !viaje) m.j.demo();
    if (sigue) pedirCuadro(); else antes = 0;
  }

  /* mueve la mirada: a un lugar de la vereda (s), a una altura (z), con la manzana girada (g) */
  function viajar({ s = vista.s, z = vista.z, g = vista.g, b = vista.b, hacia = null }) {
    const otra = b !== vista.b;
    libre.vuelve = true;
    vista.b = b;
    const c0 = { x: vista.cx, z: vista.cz }, c1 = centroDe(b);
    const ds = envolver(s - vista.s, P), dg = envolver(g - vista.g, DOS);
    const cerca = vista.z > 0.8 && z > 0.8;
    const salto = !cerca ? 0 : otra ? 0.45 : Math.min(0.25, Math.abs(ds) / Q * 0.2);
    viaje = { c0, c1, s0: vista.s, ds, g0: vista.g, dg, z0: vista.z, z1: z, salto, hacia, t: 0,
      dur: quieto ? 0.001 : entre(0.9 + Math.abs(ds) / P, 0.8, 1.5) };
    pedirCuadro();
  }
  /* el giro de la manzana que corresponde a un lugar de la vereda */
  const giroDe = s => Math.round(s / Q) * CUARTO;
  function ir(m) {
    if (!ficha.hidden) cerrar();
    cargar(m);
    viajar({ s: m.s, g: giroDe(m.s), z: 1, b: m.b, hacia: m });
  }
  function irPlaza() {
    if (!ficha.hidden) cerrar();
    if (!PLAZA.modelo) return;
    viajar({ s: PLAZA.s, g: giroDe(PLAZA.s), z: 1, b: PLAZA.b, hacia: PLAZA });
  }
  const derecho = () => Math.round(vista.g / CUARTO) * CUARTO;
  function irManzana(b) {
    if (!ficha.hidden) cerrar();
    viajar({ b, z: MZ, g: derecho() });
  }
  function verTodo() {
    if (!ficha.hidden) cerrar();
    viajar({ z: 0, g: 0 });
  }

  /* ---------- ficha ---------- */
  let abierto = null, volver = null;
  function abrir(m) {
    abierto = m; volver = document.activeElement;
    if (m.j) cargar(m);
    ficha.className = 'ficha ' + m.tipo;
    const forma = ficha.querySelector('.ficha__tipo');
    /* la plaza: las cuatro tipologías juntas y, en vez de los datos, los tres pasos */
    forma.hidden = !!m.plaza; ficha.querySelector('.ficha__tipos').hidden = !m.plaza;
    ficha.querySelector('dl:not(.ficha__pasos)').hidden = !!m.plaza; ficha.querySelector('.ficha__pasos').hidden = !m.plaza;
    ficha.querySelector('.ficha__aporta').hidden = !!m.plaza;
    if (!m.plaza) { forma.src = 'assets/fig/forma-' + m.tipo + '.webp'; forma.alt = TIPOS[m.tipo]; }
    ficha.querySelector('h3').textContent = m.nombre;
    ficha.querySelector('.ficha__como').textContent = m.como;
    /* en la plaza, dos niveles: la frase en negrita y la explicación en regular, más chica */
    if (m.plaza) ficha.querySelector('.ficha__como').innerHTML = '<span class="ficha__frase">' + m.como.replace('. ', '.</span><span class="ficha__bajada"> ') + '</span>';
    ficha.querySelector('.ficha__aporta').textContent = m.aporta;
    if (!m.plaza) ficha.querySelectorAll('[data-d]').forEach(d => { d.textContent = m[d.dataset.d]; if (/ o en /.test(d.textContent)) d.innerHTML = d.textContent.replace(' o en ', ' o<br>en '); });
    const render = ficha.querySelector('.ficha__render');
    render.src = 'assets/fichas/' + m.id + '.webp'; render.alt = m.plaza ? 'Render de la plaza de Ayacucho y Perón, con los juegos de las cuatro tipologías' : m.nombre + ' instalado en una vereda del barrio';
    render.style.objectPosition = (ENCUADRE[m.id] ?? 50) + '% 50%';
    ficha.hidden = false;
    /* la frase de la plaza va en una línea: si la letra instalada es más ancha, se achica un poco hasta que entre */
    const frase = ficha.querySelector('.ficha__frase');
    if (frase) { frase.style.fontSize = ''; const como = ficha.querySelector('.ficha__como'); let k = 1;
      while (getComputedStyle(frase).whiteSpace === 'nowrap' && frase.getBoundingClientRect().width > como.clientWidth && k > 0.8) { k -= 0.02; frase.style.fontSize = k + 'em'; } }
    PANEL = ficha.offsetWidth + 32;
    ficha.querySelector('.ficha__rueda').scrollTop = 0;
    ficha.querySelector('.ficha__cerrar').focus({ preventScroll: true });
    enfocar();
    pedirCuadro();
  }
  function cerrar() {
    ficha.hidden = true; abierto = null;
    if (volver && volver.isConnected) volver.focus({ preventScroll: true });
    pedirCuadro();
  }
  ficha.querySelector('.ficha__cerrar').addEventListener('click', cerrar);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !ficha.hidden) cerrar(); });

  /* ---------- gestos ---------- */
  const rayo = new T.Raycaster();
  /* de la ventana al barrio, y de ahí al rayo de la cámara */
  const enBarrio = (x, y) => { const r = lienzo.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; };
  function apuntar(x, y) {
    const p = enBarrio(x, y);
    rayo.setFromCamera(new T.Vector2(p.x / W * 2 - 1, -(p.y / H) * 2 + 1), camara);
  }
  function juegoEn(x, y) {
    apuntar(x, y);
    let mejor = null, d = 1e9;
    for (const m of JUEGOS) {
      const p = rayo.ray.intersectBox(m.caja, new T.Vector3());
      if (p && m.j.raiz.visible && deFrente(m) && p.distanceTo(camara.position) < d) { d = p.distanceTo(camara.position); mejor = m; }
    }
    return mejor;
  }
  /* de lejos los juegos son chicos: alcanza con tocar al lado */
  function juegoCerca(x, y, margen = 22) {
    const dedo = enBarrio(x, y);
    let mejor = null, d = margen;
    for (const m of JUEGOS) {
      /* vale el puntito del hilo; el juego en sí, solo si no está del otro lado de la manzana */
      const lugares = m.punto.hidden ? [] : [m.centro.clone().setY(m.alto + 0.1)];
      if (camara.position.clone().sub(m.centro).setY(0).normalize().dot(m.normal) > -0.1) lugares.push(m.centro);
      for (const l of lugares) {
        const p = aPantalla(l), dif = Math.hypot(p.x - dedo.x, p.y - dedo.y);
        if (p.delante && dif < d) { d = dif; mejor = m; }
      }
    }
    return mejor;
  }
  function piezaJusta(x, y) {
    apuntar(x, y);
    for (const m of aca()) {
      if (!deFrente(m) || !rayo.ray.intersectsBox(m.caja)) continue;
      const golpes = rayo.intersectObject(m.j.raiz, true);
      /* unos centímetros de margen: el tornillo del centro no tapa a su disco */
      const h = golpes.find(g => g.object.userData.pieza && g.distance < golpes[0].distance + 0.05);
      if (h) return { m, p: m.j.piezas[h.object.userData.pieza] };
    }
    return null;
  }
  /* las argollas son finas: si el dedo cae al lado, igual las agarra */
  function piezaEn(x, y, margen = 7) {
    if (vista.z < 0.65) return null;
    let t = piezaJusta(x, y);
    for (let r = margen / 2; !t && r <= margen; r += margen / 2) {
      for (let i = 0; !t && i < 8; i++) t = piezaJusta(x + r * Math.cos(i * Math.PI / 4), y + r * Math.sin(i * Math.PI / 4));
    }
    return t;
  }
  const dedos = new Map();
  let g = null;
  /* ---------- moverse ---------- */
  const PASO = 10;
  /* de lejos las flechas giran; frente a un juego caminan por la vereda de esa manzana */
  function avanzar(dir) {
    if (!ficha.hidden) cerrar();
    const z = viaje ? viaje.z1 : vista.z;
    if (z < 0.8) {
      const g = Math.round((viaje ? viaje.g0 + viaje.dg : vista.g) / CUARTO) * CUARTO + dir * CUARTO;
      return viajar({ g, z: z < MZ * 0.55 ? 0 : MZ });
    }
    const desde = viaje ? viaje.s0 + viaje.ds : vista.s;
    let s = desde + dir * PASO;
    const k = Math.round(s / Q), u = s - k * Q;
    /* no frenar en la mitad de una esquina */
    if (Math.abs(u) > B - 3) s = (u * dir > 0 ? k + dir : k) * Q - dir * (B - 4);
    /* el primer juego que haya en ese tramo gana: frenar justo enfrente */
    let juego = null, d = Math.max(PASO, (s - desde) * dir) + 5;
    for (const m of paradas()) {
      const dif = envolver(m.s - desde, P) * dir;
      if (dif > 0.6 && dif <= d) { d = dif; juego = m; }
    }
    if (juego) s = juego.s;
    viajar({ s, g: giroDe(s), z: Math.max(1, z), hacia: juego });
  }
  /* qué manzana estás señalando */
  function manzanaEn(x, y) {
    apuntar(x, y);
    const p = rayo.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -3), new T.Vector3());
    if (!p) return null;
    return Object.keys(MANZANAS).find(b => {
      const c = centroDe(b);
      return Math.abs(p.x - c.x) < A + 3 && Math.abs(p.z - c.z) < A + 3;
    }) || null;
  }
  /* el zoom se queda donde lo dejás; al acercarte elige la manzana y el juego que estás señalando */
  function zoomA(z, x, y) {
    viaje = null;
    const antes = vista.z;
    z = entre(z, 0, activo() === PLAZA || (viaje && viaje.hacia === PLAZA) ? 1.6 : 1.35);
    if (z > antes && antes < MZ * 0.5) {
      const b = manzanaEn(x, y);
      if (b) vista.b = b;
    }
    if (z > antes && antes <= MZ + 0.04) {
      let juego = null, d = 1e9;
      const dedo = enBarrio(x, y);
      for (const m of paradas()) {
        const p = aPantalla(m.centro), dif = Math.hypot(p.x - dedo.x, p.y - dedo.y);
        if (dif < d) { d = dif; juego = m; }
      }
      vista.s = juego.s;
    }
    if (antes >= 0.99 && z < antes) vista.g = vista.g + envolver(giroDe(vista.s) - vista.g, DOS);
    vista.z = z;
    pedirCuadro();
  }
  const atrapar = id => { try { lienzo.setPointerCapture(id); } catch (_) { /* sin captura */ } };
  function pellizcar() {
    viaje = null;
    for (const id of dedos.keys()) atrapar(id);
    const [a, b] = [...dedos.values()];
    g = { modo: 'pellizco', d: Math.hypot(a.x - b.x, a.y - b.y), z: vista.z };
  }
  lienzo.addEventListener('pointerdown', e => {
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    atrapar(e.pointerId);
    if (dedos.size === 2) { pellizcar(); return; }
    const t = piezaEn(e.clientX, e.clientY, e.pointerType === 'mouse' ? 7 : 18);
    g = { modo: t ? 'pieza' : 'tocar', x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, movio: false, mover: e.pointerType !== 'touch' };
    if (t) {
      const { m, p } = t, j = m.j;
      Object.assign(g, { m, p, vistas: new Set([p.id]) });
      j.anims = j.anims.filter(a => a.p !== p);
      p.vel = 0; p.osc = false; p.meta = undefined; g.a = p.angulo; g.t = performance.now(); g.v = 0;
      if (p.type === 'spin') {
        const o = j.aPantalla(p.nodo.getWorldPosition(new T.Vector3()));
        g.o = o; g.ant = Math.atan2(e.clientY - o.y, e.clientX - o.x); g.t = performance.now(); g.v = 0;
      }
    }
    lienzo.classList.add('agarrando');
  });
  lienzo.addEventListener('pointermove', e => {
    if (!dedos.has(e.pointerId)) {
      if (e.pointerType === 'mouse') {
        const pieza = !!piezaEn(e.clientX, e.clientY);
        lienzo.classList.toggle('pieza', pieza);
        lienzo.classList.toggle('sobre', !pieza && vista.z < 0.8 && !!(juegoEn(e.clientX, e.clientY) || manzanaEn(e.clientX, e.clientY)));
      }
      return;
    }
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!g) return;
    if (g.modo === 'pellizco') {
      if (dedos.size < 2) return;
      const [a, b] = [...dedos.values()];
      zoomA(g.z + Math.log2(Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(1, g.d)) * 0.45, (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (Math.hypot(dx, dy) > 6) g.movio = true;
    if (!g.movio) return;
    if (g.modo === 'tocar' && g.mover) {
      const ddx = e.clientX - g.lx, ddy = e.clientY - g.ly;
      g.lx = e.clientX; g.ly = e.clientY;
      libre.vuelve = false; viaje = null;
      if (e.shiftKey || e.altKey || (e.buttons & 2)) {
        /* desplazar sobre el piso, según hacia dónde mira la cámara */
        const f = new T.Vector3(); camara.getWorldDirection(f); f.y = 0; f.normalize();
        const d = new T.Vector3(-f.z, 0, f.x), k = Math.hypot(camara.position.x - CENTRO.x, camara.position.y) * 0.0016 + 0.01;
        libre.px = entre(libre.px - d.x * ddx * k + f.x * ddy * k, -70, 70);
        libre.pz = entre(libre.pz - d.z * ddx * k + f.z * ddy * k, -70, 70);
      } else {
        libre.yaw -= ddx * 0.006; libre.pitch += ddy * 0.005;
      }
      /* en la plaza se gira un poco, siempre desde las calles: nunca por detrás de las casas ni muy de cerca */
      if (activo() === PLAZA) {
        libre.yaw = entre(libre.yaw, -0.7, 0.7); libre.pitch = entre(libre.pitch, -0.22, 0.45);
        dentroDePlaza();
      }
      renderer.shadowMap.needsUpdate = true; pedirCuadro(); return;
    }
    if (g.modo === 'pieza') {
      const p = g.p, j = g.m.j;
      if (p.type === 'flip' || p.type === 'choose') j.girar(p, g.a + dx * 0.016);
      if (p.type === 'swing') {
        const na = entre(g.a + dx * 0.012, -1.2, 1.2), t = performance.now();
        g.v = (na - p.angulo) / Math.max(0.008, (t - g.t) / 1000); g.t = t;
        j.girar(p, na);
      }
      if (p.type === 'turn') {
        /* arrastrando se pintan varios cilindros de una */
        const t = piezaEn(e.clientX, e.clientY, 6);
        if (t && t.m === g.m && !g.vistas.has(t.p.id)) {
          if (!g.primera) { g.primera = true; j.rotarA(p, g.a + Math.PI, 0.35); }
          g.vistas.add(t.p.id); j.rotarA(t.p, (t.p.meta ?? t.p.angulo) + Math.PI, 0.35);
        }
      }
      if (p.type === 'spin') {
        const a = Math.atan2(e.clientY - g.o.y, e.clientX - g.o.x);
        const d = Math.atan2(Math.sin(a - g.ant), Math.cos(a - g.ant)), t = performance.now();
        j.girar(p, p.angulo - d);
        g.v = -d / Math.max(0.008, (t - g.t) / 1000);
        g.ant = a; g.t = t;
      }
      if (p.type === 'path') {
        let mejor = p.s, dist = 1e9;
        const [a, b] = j.limites(p);
        for (let i = 0; i <= 80; i++) {
          const s = a + (b - a) * i / 80;
          const o = j.aPantalla(j.raiz.localToWorld(j.enRecorrido(p, s).pos));
          const d2 = Math.hypot(o.x - e.clientX, o.y - e.clientY);
          if (d2 < dist) { dist = d2; mejor = s; }
        }
        j.deslizar(p, p.s + entre(mejor - p.s, -0.12, 0.12));
      }
      renderer.shadowMap.needsUpdate = true;
    }
    pedirCuadro();
  });
  const soltar = e => {
    if (!dedos.delete(e.pointerId)) return;
    lienzo.classList.remove('agarrando');
    const cancelado = e.type === 'pointercancel';
    if (g && g.modo === 'pieza') {
      const p = g.p, j = g.m.j;
      if (!g.movio) { if (!cancelado) j.tocar(p); }
      else if (p.type === 'flip') j.rotarA(p, Math.round(p.angulo / Math.PI) * Math.PI, 0.35);
      else if (p.type === 'choose') j.rotarA(p, j.caraMasCercana(p, p.angulo), 0.35);
      else if (p.type === 'turn' && g.vistas.size === 1) j.rotarA(p, g.a + Math.PI, 0.35);
      else if (p.type === 'swing') j.columpiar(p, performance.now() - g.t < 120 ? g.v : 0);
      else if (p.type === 'spin') { p.vel = performance.now() - g.t < 90 ? entre(g.v, -26, 26) : 0; if (p.vel) j.rotarA(p, p.angulo, 0.001), p.meta = undefined; }
    } else if (g && g.modo === 'tocar' && !g.movio && !cancelado) {
      if (!ficha.hidden) cerrar();
      else if (vista.z < 0.8) {
        /* tocar un juego te lleva a él, desde cualquier distancia; tocar una manzana te acerca a ella */
        const m = juegoEn(e.clientX, e.clientY) || juegoCerca(e.clientX, e.clientY), b = manzanaEn(e.clientX, e.clientY);
        apuntar(e.clientX, e.clientY);
        if (m) ir(m); else if (PLAZA.caja && rayo.ray.intersectsBox(PLAZA.caja)) irPlaza(); else if (b) irManzana(b);
      } else {
        /* de cerca, tocar el juego (donde no hay una pieza que se mueva) abre su ficha */
        const m = juegoEn(e.clientX, e.clientY);
        if (m) (activo() === m ? abrir(m) : ir(m));
        else if (activo() === PLAZA && !g.movio) { apuntar(e.clientX, e.clientY); if (rayo.ray.intersectsBox(PLAZA.caja)) abrir(PLAZA); }
      }
    }
    if (!dedos.size || (g && g.modo === 'pellizco' && dedos.size < 2)) g = null;
    pedirCuadro();
  };
  lienzo.addEventListener('pointerup', soltar);
  lienzo.addEventListener('pointercancel', soltar);
  /* el pellizco también vale si un dedo cae sobre un cartel o sobre la barra */
  $('#barrio').addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || e.target === lienzo || ficha.contains(e.target)) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dedos.size === 2) pellizcar();
  });
  for (const tipo of ['pointerup', 'pointercancel']) {
    $('#barrio').addEventListener(tipo, e => { if (e.target !== lienzo) dedos.delete(e.pointerId); });
  }
  $('#barrio').addEventListener('wheel', e => {
    if (ficha.contains(e.target)) return;
    /* con las cuatro manzanas a la vista la rueda solo baja o sube la página (para acercarse: tocar una manzana o una tipología); el pellizco (o ctrl) y, ya de cerca, la rueda hacen zoom */
    if (!e.ctrlKey && ficha.hidden && (viaje ? viaje.z1 : vista.z) < 0.02) return;
    e.preventDefault();
    if (!ficha.hidden) cerrar();
    /* el pellizco del trackpad llega como rueda con la tecla ctrl y valores chicos */
    const paso = e.deltaY * (e.deltaMode ? 0.04 : e.ctrlKey ? 0.006 : 0.0011);
    const antes = vista.z;
    zoomA(vista.z - entre(paso, -0.12, 0.12), e.clientX, e.clientY);
    /* en la plaza, el zoom va hacia donde señalás: así se recorre por adentro */
    if (activo() === PLAZA && !viaje && vista.z > antes) {
      apuntar(e.clientX, e.clientY);
      const p = rayo.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -ACERA), new T.Vector3());
      if (p) {
        const k = entre((vista.z - antes) / Math.max(0.05, 1.62 - antes), 0, 1);
        libre.vuelve = false;
        libre.px += (p.x - mira.x) * k; libre.pz += (p.z - mira.z) * k;
        dentroDePlaza();
      }
    }
  }, { passive: false });
  $('#izq').addEventListener('click', () => avanzar(-1));
  $('#der').addEventListener('click', () => avanzar(1));
  $('#todo').addEventListener('click', verTodo);
  lienzo.addEventListener('contextmenu', e => e.preventDefault());
  lienzo.addEventListener('dblclick', () => { libre.vuelve = true; pedirCuadro(); });
  for (const b of document.querySelectorAll('.manzanas button')) b.addEventListener('click', () => irManzana(b.dataset.b));
  addEventListener('keydown', e => {
    const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (dir && aLaVista() && (document.activeElement === document.body || $('#barrio').contains(document.activeElement))) { e.preventDefault(); avanzar(dir); }
  });
  lienzo.addEventListener('keydown', e => {
    const m = activo();
    if ((e.key === 'Enter' || e.key === ' ') && m && m.j && Object.keys(m.j.piezas).length) {
      const l = Object.values(m.j.piezas);
      e.preventDefault(); m.turno = ((m.turno ?? -1) + 1) % l.length; m.j.tocar(l[m.turno]);
    }
  });

  /* un dedo hacia arriba o abajo mueve la página, salvo que agarre una pieza; dos dedos son del barrio */
  lienzo.addEventListener('touchstart', e => {
    const t = e.touches[0];
    if (e.touches.length > 1 || (t && JUEGOS[0].punto && piezaEn(t.clientX, t.clientY, 18))) e.preventDefault();
  }, { passive: false });
  $('#barrio').addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

  /* desde la lista de juegos de la página */
  let listo = false, pedido = null;
  window.barrio = {
    _escena: escena, _camara: camara, _mz: manzanas, _plaza: PLAZA, _alturas: alturas, _foto(o, b) { camara.position.set(...o); camara.lookAt(...b); camara.clearViewOffset(); camara.updateProjectionMatrix(); camara.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true; renderer.render(escena, camara); }, _tapas: tapas, _J: JUEGOS, _pegar: m => pegarALaPared(m),
    _rayo(o, d) { const r = new T.Raycaster(new T.Vector3(...o), new T.Vector3(...d).normalize()); const h = r.intersectObject(escena, true).filter(x => x.object.isMesh)[0]; return h ? [h.point.x, h.point.y, h.point.z, h.distance] : null; },
    _j(id) { return JUEGOS.find(m => m.id === id)?.j; },
    irPlaza() { if (listo) irPlaza(); },
    ir(id) { const m = JUEGOS.find(j => j.id === id); if (!m) { const f = TODOS.find(j => j.id === id); if (f) abrir(f); return; } if (listo) ir(m); else pedido = m; }
  };
  function aLaVista() {
    const r = $('#barrio').getBoundingClientRect();
    return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) > r.height * 0.6;
  }
  /* si se abre una ficha con el barrio a medias, la página se acomoda */
  function enfocar() {
    const r = $('#barrio').getBoundingClientRect(), arriba = document.querySelector('.nav')?.offsetHeight || 0;
    if (Math.abs(r.top - arriba) > 40) $('#barrio').scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' });
  }

  function medir() {
    W = lienzo.clientWidth; H = lienzo.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.setSize(W, H, false);
    if (!ficha.hidden) PANEL = ficha.offsetWidth + 32;
    medirTomas();
    pedirCuadro();
  }

  Promise.all([ciudad(), juegos()]).then(() => {
    ubicar();
    $('#estado').hidden = true;
    rotulos();
    new ResizeObserver(medir).observe(lienzo);
    medir();
    renderer.shadowMap.needsUpdate = true;
    listo = true;
    if (pedido) ir(pedido);
    if (document.fonts) document.fonts.ready.then(pedirCuadro);
  }).catch(e => {
    console.error(e);
    $('#estado').textContent = 'No se pudo cargar el barrio. Recargá la página.';
  });
})();
