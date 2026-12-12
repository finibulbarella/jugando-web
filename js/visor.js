/* Visor 3D de los juegos: un solo renderer compartido que dibuja en cada escenario. */
const Visor = (() => {
  const T = window.THREE;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer, entorno, sinGL = false;
  const texturas = {};
  const activos = new Set();
  let corriendo = false, anterior = 0;

  function motor() {
    if (renderer || sinGL) return !sinGL;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    } catch (e) { sinGL = true; return false; }
    renderer.toneMapping = T.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    entorno = new T.PMREMGenerator(renderer).fromScene(new T.RoomEnvironment(), 0.04).texture;
    return true;
  }

  function pedir(juego) {
    activos.add(juego);
    if (!corriendo) { corriendo = true; anterior = performance.now(); requestAnimationFrame(cuadro); }
  }
  function cuadro(ahora) {
    const dt = Math.min(0.05, (ahora - anterior) / 1000);
    anterior = ahora;
    for (const j of [...activos]) {
      const sigue = j.avanzar(dt);
      j.dibujar();
      if (!sigue) activos.delete(j);
    }
    if (activos.size) requestAnimationFrame(cuadro); else corriendo = false;
  }

  /* ---------- texturas y materiales ---------- */
  function lienzo(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function comoTextura(c) { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }
  function imagen(src) {
    return new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = src; });
  }
  function sticker(nombre) {
    if (!texturas[nombre]) {
      texturas[nombre] = imagen('assets/tex/' + nombre + '.webp').then(img => {
        const c = lienzo(384, 384), g = c.getContext('2d');
        if (nombre.startsWith('q-')) { g.beginPath(); g.roundRect(0, 0, 384, 384, 52); g.clip(); }
        g.drawImage(img, 0, 0, 384, 384);
        return comoTextura(c);
      });
    }
    return texturas[nombre];
  }
  function imagenJuego(nombre) {
    if (!texturas['j' + nombre]) {
      texturas['j' + nombre] = imagen('assets/juegos/tex/' + nombre + '.webp').then(img => {
        const c = lienzo(img.width, img.height);
        c.getContext('2d').drawImage(img, 0, 0);
        return comoTextura(c);
      });
    }
    return texturas['j' + nombre];
  }
  function perforado() {
    const c = lienzo(64, 64), g = c.getContext('2d');
    g.fillStyle = '#b9bbbd'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#6d7073';
    [[16, 16], [48, 48]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); });
    const t = comoTextura(c); t.wrapS = t.wrapT = T.RepeatWrapping; return t;
  }
  const ACABADOS = {
    pead: { roughness: 0.58, metalness: 0 },
    steel: { roughness: 0.3, metalness: 0.12 },
    metal: { roughness: 0.34, metalness: 0.75 },
    white: { roughness: 0.42, metalness: 0.05 },
    concrete: { roughness: 0.95, metalness: 0 },
    paint: { roughness: 0.9, metalness: 0 },
    perf: { roughness: 0.5, metalness: 0.35 }
  };
  function material(color, tipo) {
    const m = new T.MeshStandardMaterial({ color: new T.Color(color), side: T.DoubleSide, ...ACABADOS[tipo] });
    if (tipo === 'perf') { m.map = perforado(); m.color.set('#ffffff'); }
    if (tipo === 'metal') m.color.set('#b9bdc2');
    return m;
  }
  function bytes(b64) {
    const s = atob(b64), a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a.buffer;
  }

  /* ---------- un juego ---------- */
  class Juego {
    constructor(meta, canvas) {
      this.meta = meta;
      this.canvas = canvas;
      this.yaw0 = T.MathUtils.degToRad(meta.giro ?? 16);
      this.pitch0 = T.MathUtils.degToRad(meta.alto ?? 12);
      // los juegos muy largos se miran en diagonal cuando la pantalla es angosta
      if (meta.angosto && canvas.clientWidth < 600) {
        [this.yaw0, this.pitch0] = meta.angosto.map(g => T.MathUtils.degToRad(g));
      }
      this.yaw = this.yaw0; this.pitch = this.pitch0; this.zoom = 1;
      this.piezas = {};
      this.anims = [];
      this.listo = false;
    }

    async cargar() {
      if (this.cargando) return this.cargando;
      this.cargando = (async () => {
        if (!motor()) throw new Error('sin3d');
        this.escena = new T.Scene();
        this.escena.environment = entorno;
        this.escena.environmentIntensity = 0.38;
        this.raiz = new T.Group();
        this.escena.add(this.raiz);
        this.camara = new T.PerspectiveCamera(26, 1, 0.05, 200);
        if (this.meta.pintado) await this.pintar(); else await this.armar();
        this.iluminar();
        this.listo = true;
        this.dibujar();
      })();
      return this.cargando;
    }

    async armar() {
      const r = await fetch('assets/juegos/' + this.meta.id + '.json?v=84');
      if (!r.ok) throw new Error('modelo');
      const d = await r.json();
      /* en el mapa, el centro con el que se ubicó el juego (así las rayas enteras, que agrandan el archivo, no lo mueven) */
      const centro = this.meta.c0 ? new T.Vector3(...this.meta.c0)
        : new T.Vector3().addVectors(new T.Vector3(...d.min), new T.Vector3(...d.max)).multiplyScalar(0.5);
      const medio = new T.Vector3().subVectors(new T.Vector3(...d.max), new T.Vector3(...d.min)).multiplyScalar(0.5);
      this.medio = medio;
      this.centro = centro;
      const rel = p => new T.Vector3(...p).sub(centro);

      for (const [id, g] of Object.entries(d.groups)) {
        const nodo = new T.Group();
        const pivote = rel(g.pivot);
        nodo.position.copy(pivote);
        this.raiz.add(nodo);
        const p = this.piezas[id] = { id, ...g, nodo, pivote, angulo: 0, vel: 0 };
        if (g.type === 'path') {
          p.puntos = g.path.map(rel);
          p.largos = [0];
          for (let i = 1; i < p.puntos.length; i++) p.largos.push(p.largos[i - 1] + p.puntos[i].distanceTo(p.puntos[i - 1]));
          p.largo = p.largos[p.largos.length - 1];
          p.s = T.MathUtils.clamp(p.s, 0, p.largo);
          const ini = this.enRecorrido(p, p.s);
          p.tan0 = ini.tan; p.desvio = pivote.clone().sub(ini.pos);
        }
        if (g.type === 'flip') this.girar(p, g.start * Math.PI);
        if (g.type === 'choose') this.girar(p, -g.faces[g.start]);
      }

      const span = [0, 1, 2].map(k => d.max[k] - d.min[k]);
      const mats = {};
      for (const m of d.meshes) {
        const q = new Uint16Array(bytes(m.p));
        const pos = new Float32Array(q.length);
        const p = m.g ? this.piezas[m.g] : null;
        const o = p ? p.pivote : new T.Vector3();
        const c = [centro.x, centro.y, centro.z], oo = [o.x, o.y, o.z];
        for (let i = 0; i < q.length; i++) {
          const k = i % 3;
          pos[i] = d.min[k] + (q[i] / 65535) * span[k] - c[k] - oo[k];
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(pos, 3));
        const idx = m.b === 32 ? new Uint32Array(bytes(m.i)) : new Uint16Array(bytes(m.i));
        geo.setIndex(new T.BufferAttribute(idx, 1));
        geo.computeVertexNormals();
        if (m.m === 'perf') {
          const uv = new Float32Array(pos.length / 3 * 2);
          for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3] * 22; uv[i * 2 + 1] = pos[i * 3 + 1] * 22; }
          geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
        }
        let mat;
        if (m.t) {
          /* placa de la señalética y stickers de los juegos nuevos: malla con su imagen */
          const uq = new Uint16Array(bytes(m.u)), uv = new Float32Array(uq.length);
          for (let i = 0; i < uq.length; i++) uv[i] = uq[i] / 65535;
          geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
          mat = mats['t' + m.t] || (mats['t' + m.t] = new T.MeshStandardMaterial({ map: await imagenJuego(m.t), roughness: 0.55, side: T.DoubleSide, alphaTest: 0.5 }));
        } else {
          const clave = m.c + m.m;
          mat = mats[clave] || (mats[clave] = material(m.c, m.m));
        }
        const malla = new T.Mesh(geo, mat);
        malla.castShadow = true; malla.receiveShadow = true;
        if (p) { malla.userData.pieza = m.g; p.nodo.add(malla); }
        else if (m.k) {
          /* placa, tipología y rayas pintadas van en su propio grupo: en el mapa se ubican aparte */
          this.partes = this.partes || {};
          if (!this.partes[m.k]) this.raiz.add(this.partes[m.k] = new T.Group());
          this.partes[m.k].add(malla);
        } else this.raiz.add(malla);
      }

      await Promise.all(d.stickers.map(async s => {
        const tex = await sticker(s.tex);
        const mat = new T.MeshStandardMaterial({ map: tex, roughness: 0.55, transparent: s.kind !== 'disc', alphaTest: s.kind !== 'disc' ? 0.5 : 0 });
        let geo;
        if (s.kind === 'patch') {
          const arco = s.h / s.r;
          geo = new T.CylinderGeometry(s.r, s.r, s.h, 24, 1, true, s.angle - arco / 2, arco);
        } else if (s.kind === 'quad') geo = new T.PlaneGeometry(2 * s.r, 2 * s.r);
        else geo = new T.CircleGeometry(s.r, 48);
        const m = new T.Mesh(geo, mat);
        m.position.copy(rel(s.pos));
        if (s.kind === 'disc' || s.kind === 'quad') {
          if (Math.abs(s.n[1]) > 0.9) m.rotation.x = -Math.PI / 2;
          else m.rotation.y = Math.atan2(s.n[0], s.n[2]);
        }
        m.receiveShadow = true;
        const p = s.g ? this.piezas[s.g] : null;
        if (p) { m.position.sub(p.pivote); m.userData.pieza = s.g; p.nodo.add(m); } else this.raiz.add(m);
      }));
    }

    /* Seguí que llegás: camino pintado en la vereda, tomado de la lámina */
    async pintar() {
      const [a, b] = await Promise.all([imagen('assets/img/naranja-chato.webp'), imagen('assets/img/violeta.webp')]);
      const E = 6, x0 = 90, y0 = 106, W = 584, H = 124, mm = 10.73 / 1000;
      const c = lienzo(W * E, H * E), g = c.getContext('2d');
      g.scale(E, E); g.translate(-x0, -y0);
      g.lineJoin = g.lineCap = 'round';
      g.strokeStyle = '#00c4ff'; g.lineWidth = 11;
      const pts = [[196, 172], [257, 172], [257, 127], [339, 127], [339, 189], [423, 189], [423, 127], [513, 127], [513, 171], [558, 171]];
      g.beginPath(); g.moveTo(...pts[0]);
      for (let i = 1; i < pts.length - 1; i++) g.arcTo(...pts[i], ...pts[i + 1], 15);
      g.lineTo(...pts[pts.length - 1]); g.stroke();
      [[149, '#ff3d00', a], [615, '#ffc721', b]].forEach(([x, color, img]) => {
        g.strokeStyle = color; g.lineWidth = 5;
        g.beginPath(); g.arc(x, 170, 45, 0, 7); g.stroke();
        const k = 70 / Math.max(img.width, img.height);
        g.drawImage(img, x - img.width * k / 2, 170 - img.height * k / 2, img.width * k, img.height * k);
      });
      /* grano de pintura gastada */
      g.globalCompositeOperation = 'destination-out';
      let n = 7;
      const azar = () => (n = (n * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 5200; i++) { g.beginPath(); g.arc(x0 + azar() * W, y0 + azar() * H, 0.25 + azar() * 0.75, 0, 7); g.fill(); }

      const ancho = W * mm, fondo = H * mm;
      const v = lienzo(1024, 384), h = v.getContext('2d');
      h.fillStyle = '#b9b2a8'; h.fillRect(0, 0, 1024, 384);
      for (let y = 0; y < 384; y += 48) for (let x = 0; x < 1024; x += 48) {
        h.fillStyle = `hsl(34 9% ${66 + azar() * 6}%)`; h.fillRect(x + 1, y + 1, 46, 46);
      }
      const piso = new T.Mesh(new T.PlaneGeometry(ancho + 0.5, fondo + 0.7), new T.MeshStandardMaterial({ map: comoTextura(v), roughness: 1 }));
      piso.rotation.x = -Math.PI / 2; piso.position.y = -0.002;
      const pintura = new T.Mesh(new T.PlaneGeometry(ancho, fondo), new T.MeshStandardMaterial({ map: comoTextura(c), transparent: true, roughness: 0.9 }));
      pintura.rotation.x = -Math.PI / 2;
      piso.receiveShadow = true;
      /* en el barrio la pintura va directo sobre la vereda */
      if (this.meta.sinPiso) this.raiz.add(pintura); else this.raiz.add(piso, pintura);
      this.medio = new T.Vector3((ancho + 0.1) / 2, 0.02, (fondo + 0.1) / 2);
    }

    iluminar() {
      const m = this.medio, R = m.length();
      this.escena.add(new T.HemisphereLight(0xffffff, 0xd7c3a5, 1.15));
      const sol = new T.DirectionalLight(0xfff4e6, 1.7);
      const frente = this.meta.apoyo === 'pared';
      sol.position.set(R * 0.5, R * (frente ? 1.1 : 1.9), R * (frente ? 1.6 : 0.9));
      sol.castShadow = !this.meta.pintado;
      sol.shadow.mapSize.set(1024, 1024);
      const s = sol.shadow.camera;
      s.left = s.bottom = -R * 1.15; s.right = s.top = R * 1.15; s.near = 0.01; s.far = R * 5;
      sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.006; sol.shadow.radius = 3;
      this.escena.add(sol);
      if (this.meta.pintado) return;
      const sombra = new T.Mesh(new T.PlaneGeometry(R * 6, R * 6), new T.ShadowMaterial({ opacity: 0.15 }));
      sombra.receiveShadow = true;
      if (frente) sombra.position.z = -m.z - 0.005;
      else { sombra.rotation.x = -Math.PI / 2; sombra.position.y = -m.y - 0.002; }
      this.escena.add(sombra);
    }

    encuadrar(w, h) {
      const cam = this.camara;
      cam.aspect = w / h;
      const tv = Math.tan(T.MathUtils.degToRad(cam.fov / 2)), th = tv * cam.aspect;
      const dir = new T.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
      const der = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), dir).normalize();
      const arr = new T.Vector3().crossVectors(dir, der);
      let dist = 0;
      const p = new T.Vector3();
      for (let i = 0; i < 8; i++) {
        p.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).multiply(this.medio);
        const z = p.dot(dir);
        dist = Math.max(dist, Math.abs(p.dot(der)) / th + z, Math.abs(p.dot(arr)) / tv + z);
      }
      // en pantallas apaisadas, las piezas muy largas se pueden ver un poco más grandes
      const ancho = cam.aspect > 1.5 ? this.meta.zoom || 1 : 1;
      cam.position.copy(dir).multiplyScalar(dist * 1.1 / (this.zoom * ancho));
      cam.lookAt(0, 0, 0);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    }

    dibujar() {
      if (!this.listo) return;
      const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
      if (!w || !h) return;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      this.encuadrar(w, h);
      const tam = renderer.getSize(new T.Vector2());
      if (tam.x !== w || tam.y !== h) renderer.setSize(w, h, false);
      renderer.render(this.escena, this.camara);
      const g = c.getContext('2d');
      g.clearRect(0, 0, w, h);
      g.drawImage(renderer.domElement, 0, 0);
    }

    /* ---------- piezas ---------- */
    enRecorrido(p, s) {
      let i = 1;
      while (i < p.largos.length - 1 && p.largos[i] < s) i++;
      while (i < p.largos.length - 1 && p.largos[i] - p.largos[i - 1] < 1e-5) i++;
      const a = p.puntos[i - 1], b = p.puntos[i], l = p.largos[i] - p.largos[i - 1] || 1;
      const t = T.MathUtils.clamp((s - p.largos[i - 1]) / l, 0, 1);
      return { pos: a.clone().lerp(b, t), tan: b.clone().sub(a).normalize() };
    }
    limites(p) {
      let min = p.half, max = p.largo - p.half;
      for (const o of Object.values(this.piezas)) {
        if (o === p || o.type !== 'path' || o.rail !== p.rail) continue;
        if (o.s <= p.s) min = Math.max(min, o.s + p.half * 2);
        else max = Math.min(max, o.s - p.half * 2);
      }
      return [Math.min(min, p.s), Math.max(max, p.s)];
    }
    deslizar(p, s) {
      const [a, b] = this.limites(p);
      p.s = T.MathUtils.clamp(s, a, b);
      const q = this.enRecorrido(p, p.s);
      p.nodo.position.copy(q.pos).add(p.desvio);
      p.nodo.quaternion.setFromUnitVectors(p.tan0, q.tan);
    }
    girar(p, angulo) {
      p.angulo = angulo;
      p.nodo.rotation[p.axis] = angulo;
    }
    animar(p, hasta, dur, aplicar, desde) {
      this.anims = this.anims.filter(a => a.p !== p);
      this.anims.push({ p, desde, hasta, t: 0, dur: quieto ? 0.001 : dur, aplicar });
      pedir(this);
    }
    rotarA(p, hasta, dur = 0.6) {
      p.meta = hasta;
      this.animar(p, hasta, dur, v => this.girar(p, v), p.angulo);
    }
    avanzar(dt) {
      this.anims = this.anims.filter(a => {
        a.t += dt;
        if (a.t < 0) return true;
        const k = Math.min(1, a.t / a.dur), e = 1 - Math.pow(1 - k, 3);
        if (a.desde === undefined) a.desde = a.p.angulo;
        a.aplicar(a.desde + (a.hasta - a.desde) * e);
        return k < 1;
      });
      let gira = false;
      for (const p of Object.values(this.piezas)) {
        if (p.type !== 'spin' || !p.vel) continue;
        this.girar(p, p.angulo + p.vel * dt);
        p.vel *= Math.pow(0.45, dt);
        if (Math.abs(p.vel) < 0.15) p.vel = 0; else gira = true;
      }
      for (const p of Object.values(this.piezas)) {
        if (p.type !== 'swing' || !p.osc) continue;
        const dt2 = Math.min(dt, 0.033);
        p.sv += (-34 * Math.sin(p.angulo) - 1.1 * p.sv) * dt2;
        this.girar(p, p.angulo + p.sv * dt2);
        if (Math.abs(p.angulo) < 0.004 && Math.abs(p.sv) < 0.05) { p.osc = false; this.girar(p, 0); } else gira = true;
      }
      return gira || this.anims.length > 0;
    }
    columpiar(p, vel) {
      p.sv = T.MathUtils.clamp(vel || 0, -7, 7); p.osc = true; pedir(this);
    }
    caraMasCercana(p, a) {
      let mejor = a, dif = 1e9;
      for (const f of Object.values(p.faces)) {
        const v = -f + Math.round((a + f) / (Math.PI * 2)) * Math.PI * 2;
        if (Math.abs(v - a) < dif) { dif = Math.abs(v - a); mejor = v; }
      }
      return mejor;
    }
    tocar(p) {
      const base = p.meta ?? p.angulo;
      if (p.type === 'flip') this.rotarA(p, base + Math.PI);
      if (p.type === 'turn') this.rotarA(p, base + p.step, 0.4);
      if (p.type === 'choose') {
        const otras = Object.values(p.faces).map(f => {
          let v = -f;
          while (v <= base + 0.05) v += Math.PI * 2;
          return v;
        });
        this.rotarA(p, Math.min(...otras));
      }
      if (p.type === 'spin') { p.vel += 11; pedir(this); }
      if (p.type === 'swing') this.columpiar(p, 3.5);
      if (p.type === 'path') {
        const [a, b] = this.limites(p);
        const destino = b - p.s > p.s - a ? Math.min(b, p.s + 0.35) : Math.max(a, p.s - 0.35);
        this.animar(p, destino, 0.6, v => this.deslizar(p, v), p.s);
      }
    }
    demo() {
      if (quieto || this.mostrado || !this.listo) return;
      this.mostrado = true;
      const l = Object.values(this.piezas);
      if (!l.length) return;
      const elegidas = l[0].type === 'turn' ? l.filter((_, i) => i % 9 === 0).slice(0, 8)
        : l[0].type === 'spin' ? [l[1], l[5], l[8]].filter(Boolean)
          : [l[Math.floor(l.length / 2)], l[1]].filter(Boolean);
      elegidas.forEach((p, i) => setTimeout(() => this.tocar(p), 350 + i * 160));
    }

    bajo(x, y) {
      const r = this.canvas.getBoundingClientRect();
      const ray = new T.Raycaster();
      ray.setFromCamera(new T.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1), this.camara);
      this.raiz.updateMatrixWorld(true);
      const h = ray.intersectObject(this.raiz, true)[0];
      return h && h.object.userData.pieza ? this.piezas[h.object.userData.pieza] : null;
    }
    aPantalla(v) {
      const r = this.canvas.getBoundingClientRect(), q = v.clone().project(this.camara);
      return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height };
    }

    /* ---------- gestos ---------- */
    controles(cerca) {
      const c = this.canvas;
      const dedos = new Map();
      let g = null;
      c.style.touchAction = cerca ? 'none' : 'pan-y';
      const down = e => {
        if (!this.listo) return;
        dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
        try { c.setPointerCapture(e.pointerId); } catch (_) { /* sin captura */ }
        if (dedos.size === 2 && cerca) {
          const [a, b] = [...dedos.values()];
          g = { modo: 'pellizco', d: Math.hypot(a.x - b.x, a.y - b.y), z: this.zoom };
          return;
        }
        const p = this.bajo(e.clientX, e.clientY);
        g = { modo: p ? 'pieza' : 'mirar', p, x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch, movio: false, vistas: new Set(p ? [p.id] : []) };
        if (p) {
          this.anims = this.anims.filter(a => a.p !== p);
          p.vel = 0; p.osc = false; p.meta = undefined; g.a = p.angulo; g.t = performance.now(); g.v = 0;
          if (p.type === 'spin') {
            const o = this.aPantalla(p.nodo.getWorldPosition(new T.Vector3()));
            g.o = o; g.ant = Math.atan2(e.clientY - o.y, e.clientX - o.x); g.t = performance.now(); g.v = 0;
          }
        }
        c.classList.add('agarrando');
      };
      const move = e => {
        if (!this.listo) return;
        if (!dedos.has(e.pointerId)) {
          if (e.pointerType === 'mouse') c.classList.toggle('sobre', !!this.bajo(e.clientX, e.clientY));
          return;
        }
        dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (!g) return;
        if (g.modo === 'pellizco') {
          if (dedos.size < 2) return;
          const [a, b] = [...dedos.values()];
          this.zoom = T.MathUtils.clamp(g.z * Math.hypot(a.x - b.x, a.y - b.y) / g.d, 0.7, 5);
          pedir(this); return;
        }
        const dx = e.clientX - g.x, dy = e.clientY - g.y;
        if (Math.hypot(dx, dy) > 6) g.movio = true;
        if (!g.movio) return;
        if (g.modo === 'mirar') {
          this.yaw = T.MathUtils.clamp(g.yaw - dx * 0.006, -1.45, 1.45);
          if (e.pointerType === 'mouse' || cerca) this.pitch = T.MathUtils.clamp(g.pitch + dy * 0.005, 0, 1.4);
        } else {
          const p = g.p;
          if (p.type === 'flip' || p.type === 'choose') this.girar(p, g.a + dx * 0.016);
          if (p.type === 'swing') {
            const na = T.MathUtils.clamp(g.a + dx * 0.012, -1.2, 1.2), t = performance.now();
            g.v = (na - p.angulo) / Math.max(0.008, (t - g.t) / 1000); g.t = t;
            this.girar(p, na);
          }
          if (p.type === 'turn') {
            const q = this.bajo(e.clientX, e.clientY);
            if (q && !g.vistas.has(q.id)) {
              if (!g.vistas.size || g.vistas.size === 1) { if (!g.primera) { g.primera = true; this.rotarA(p, g.a + Math.PI, 0.35); } }
              g.vistas.add(q.id); this.rotarA(q, (q.meta ?? q.angulo) + Math.PI, 0.35);
            }
          }
          if (p.type === 'spin') {
            const a = Math.atan2(e.clientY - g.o.y, e.clientX - g.o.x);
            let d = a - g.ant;
            d = Math.atan2(Math.sin(d), Math.cos(d));
            const t = performance.now();
            this.girar(p, p.angulo - d);
            g.v = -d / Math.max(0.008, (t - g.t) / 1000);
            g.ant = a; g.t = t;
          }
          if (p.type === 'path') {
            let mejor = p.s, dist = 1e9;
            const [a, b] = this.limites(p);
            for (let i = 0; i <= 80; i++) {
              const s = a + (b - a) * i / 80;
              const o = this.aPantalla(this.enRecorrido(p, s).pos);
              const d2 = Math.hypot(o.x - e.clientX, o.y - e.clientY);
              if (d2 < dist) { dist = d2; mejor = s; }
            }
            this.deslizar(p, p.s + T.MathUtils.clamp(mejor - p.s, -0.12, 0.12));
          }
        }
        pedir(this);
      };
      const up = e => {
        if (!dedos.delete(e.pointerId)) return;
        c.classList.remove('agarrando');
        if (g && g.modo === 'pieza') {
          const p = g.p, cancelado = e.type === 'pointercancel';
          if (!g.movio) { if (!cancelado) this.tocar(p); }
          else if (p.type === 'flip') this.rotarA(p, Math.round(p.angulo / Math.PI) * Math.PI, 0.35);
          else if (p.type === 'choose') this.rotarA(p, this.caraMasCercana(p, p.angulo), 0.35);
          else if (p.type === 'turn' && g.vistas.size === 1) this.rotarA(p, g.a + Math.PI, 0.35);
          else if (p.type === 'spin') { p.vel = performance.now() - g.t < 90 ? T.MathUtils.clamp(g.v, -26, 26) : 0; pedir(this); }
          else if (p.type === 'swing') this.columpiar(p, performance.now() - g.t < 120 ? g.v : 0);
        }
        if (!dedos.size) g = null;
      };
      const touch = e => {
        const t = e.touches[0];
        if (this.listo && t && this.bajo(t.clientX, t.clientY)) e.preventDefault();
      };
      const rueda = e => {
        e.preventDefault();
        this.zoom = T.MathUtils.clamp(this.zoom * Math.exp(-e.deltaY * 0.0015), 0.7, 5);
        pedir(this);
      };
      const tecla = e => {
        const paso = { ArrowLeft: -0.15, ArrowRight: 0.15 }[e.key];
        if (paso) { e.preventDefault(); this.yaw = T.MathUtils.clamp(this.yaw + paso, -1.45, 1.45); pedir(this); }
        if (e.key === 'Enter' || e.key === ' ') {
          const l = Object.values(this.piezas);
          if (l.length) { e.preventDefault(); this.turno = ((this.turno ?? -1) + 1) % l.length; this.tocar(l[this.turno]); }
        }
      };
      c.addEventListener('pointerdown', down);
      c.addEventListener('pointermove', move);
      c.addEventListener('pointerup', up);
      c.addEventListener('pointercancel', up);
      c.addEventListener('touchstart', touch, { passive: false });
      c.addEventListener('keydown', tecla);
      if (cerca) c.addEventListener('wheel', rueda, { passive: false });
    }

    acercar(f) { this.zoom = T.MathUtils.clamp(this.zoom * f, 0.7, 5); pedir(this); }
    centrar() { this.yaw = this.yaw0; this.pitch = this.pitch0; this.zoom = 1; pedir(this); }
    redibujar() { if (this.listo) pedir(this); }
  }

  return { Juego };
})();
