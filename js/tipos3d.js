/* Las cuatro piezas de las tipologías, en 3D: giran solas y se pueden girar con el dedo o el mouse. */
(() => {
  const tipos = [...document.querySelectorAll('.tipo')];
  if (!tipos.length) return;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COLOR = { exploracion: '#FF3D00', fisico: '#FFC721', ingenio: '#00C4FF', sensorial: '#6E44FF' };
  let datos = null, promesa = null;

  const cargar = () => promesa || (promesa = fetch('assets/tipos3d/tipos.json').then(r => r.json()).then(j => (datos = j)));
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

  const geometria = m => {
    const b = bytes(m.d), n = m.n, f = m.f * 3;
    const pos = new Int16Array(b.buffer.slice(0, n * 6));
    const nor = new Int8Array(b.buffer.slice(n * 6, n * 9));
    const idx = new Uint16Array(b.buffer.slice(n * 9, n * 9 + f * 2));
    const p = new Float32Array(n * 3), q = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) { p[i] = pos[i] / 32767; q[i] = nor[i] / 127; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(q, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  };

  const vivos = [];
  const armar = (tipo, clave) => {
    const m = datos[clave], img = tipo.querySelector('.tipo__forma'), boton = tipo.querySelector('.tipo__boton');
    if (!m || !img || tipo.classList.contains('tipo--3d')) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'tipo__3d';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Pieza de ' + clave + ': arrastrala para girarla');
    let r;
    try { r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch (e) { console.error('tipos3d: sin WebGL', e); return; }
    img.before(canvas);
    tipo.classList.add('tipo--3d');
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    const escena = new THREE.Scene();
    escena.add(new THREE.HemisphereLight(0xffffff, 0x8a9db0, 1.5));
    const sol = new THREE.DirectionalLight(0xffffff, 2.4); sol.position.set(-2, 3, 4); escena.add(sol);
    const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    const pieza = new THREE.Mesh(geometria(m), new THREE.MeshStandardMaterial({ color: COLOR[clave], roughness: 0.42, metalness: 0 }));
    pieza.rotation.x = Math.PI / 2;           /* la pieza está acostada: la paramos de frente */
    const pivote = new THREE.Group(); pivote.add(pieza); escena.add(pivote);

    const ajustar = () => {
      const w = canvas.clientWidth || 190, h = canvas.clientHeight || 150;
      r.setSize(w, h, false);
      cam.aspect = w / h;
      cam.position.set(0, 0, (m.r * 1.04) / (Math.tan(cam.fov * Math.PI / 360) * Math.min(1, cam.aspect)));
      cam.updateProjectionMatrix();
      dibujar();
    };
    const dibujar = () => r.render(escena, cam);
    new ResizeObserver(ajustar).observe(canvas);

    const IDLE = quieto ? 0 : 0.5;
    const v = { vx: 0, vy: IDLE, visible: false, arrastra: false, movio: false, ox: 0, oy: 0, dibujar };
    const ejeY = new THREE.Vector3(0, 1, 0), ejeX = new THREE.Vector3(1, 0, 0), q = new THREE.Quaternion();
    v.girar = (ry, rx) => {
      pivote.quaternion.premultiply(q.setFromAxisAngle(ejeY, ry));
      pivote.quaternion.premultiply(q.setFromAxisAngle(ejeX, rx));
    };
    v.idle = IDLE;
    pivote.quaternion.setFromAxisAngle(ejeY, 0.5).premultiply(q.setFromAxisAngle(ejeX, -0.35));  /* inclinada, para que se vea el grosor */
    canvas.addEventListener('pointerdown', e => {
      v.arrastra = true; v.movio = false; v.ox = e.clientX; v.oy = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!v.arrastra) return;
      const dx = e.clientX - v.ox, dy = e.clientY - v.oy;
      if (Math.abs(dx) + Math.abs(dy) > 5) v.movio = true;
      v.ox = e.clientX; v.oy = e.clientY;
      v.girar(dx * 0.012, dy * 0.012);
      v.vy = dx * 0.7; v.vx = dy * 0.7;          /* velocidad que queda al soltar */
    });
    const soltar = () => { v.arrastra = false; };
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointercancel', soltar);
    /* si se arrastró, no cuenta como toque: la tipología no se abre ni se cierra */
    boton.addEventListener('click', e => {
      if (v.movio) { e.stopImmediatePropagation(); e.preventDefault(); v.movio = false; }
    }, true);
    new IntersectionObserver(es => { v.visible = es[0].isIntersecting; }, { rootMargin: '80px' }).observe(canvas);
    vivos.push(v);
    ajustar();
  };

  let t0 = 0;
  const cuadro = t => {
    const dt = Math.min((t - t0) / 1000 || 0.016, 0.05); t0 = t;
    if (!document.hidden) for (const v of vivos) {
      if (!v.visible) continue;
      if (!v.arrastra) {
        /* la inercia se apaga y queda el giro lento de siempre */
        const k = Math.min(1, 2.5 * dt);
        v.vx -= v.vx * k; v.vy += (v.idle - v.vy) * k;
        if (Math.abs(v.vx) + Math.abs(v.vy) > 0.001) v.girar(v.vy * dt, v.vx * dt);
      }
      v.dibujar();
    }
    requestAnimationFrame(cuadro);
  };

  const iniciar = () => cargar().then(() => {
    for (const t of tipos) { const k = Object.keys(COLOR).find(c => t.classList.contains(c)); if (k) armar(t, k); }
    if (vivos.length) requestAnimationFrame(cuadro);
  }).catch(e => console.error('tipos3d', e));

  const zona = document.getElementById('juegos');
  if ('IntersectionObserver' in window && zona) {
    const o = new IntersectionObserver(es => { if (es[0].isIntersecting) { o.disconnect(); iniciar(); } }, { rootMargin: '600px' });
    o.observe(zona);
  } else iniciar();
})();
