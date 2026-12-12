/* La página alrededor del barrio: el círculo que se dibuja, el menú y lo que se abre y se cierra. */
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const suave = quieto ? 'auto' : 'smooth';
  const nav = $('.nav'), menu = $('.nav__menu');

  /* el círculo de "jugar." arranca sin dibujar */
  const circulo = $('.portada .dibujo');
  const dibujar = () => setTimeout(() => circulo.classList.add('dibujado'), quieto ? 0 : 150);
  if (document.fonts) document.fonts.ready.then(dibujar); else dibujar();

  /* el bicho rosa nunca toca el círculo: si la pantalla es angosta, se achica */
  const rosa = $('.portada__bicho'), anillo = $('.portada .trazo--circulo');
  const separar = () => {
    rosa.style.width = '';
    if (matchMedia('(max-width: 760px)').matches) return;
    const caja = rosa.getBoundingClientRect(), c = anillo.getBoundingClientRect(), aire = 28;
    const alto = caja.width * 481 / 900;            /* proporción del dibujo */
    const abajo = caja.bottom;
    if (caja.left >= c.right + aire || abajo - alto >= c.bottom + aire) return;
    const alLado = caja.right - c.right - aire, porDebajo = (abajo - c.bottom - aire) * 900 / 481;
    rosa.style.width = Math.max(alLado, porDebajo, 0) + 'px';
  };
  separar();
  addEventListener('resize', separar);
  addEventListener('load', separar);
  if (document.fonts) document.fonts.ready.then(separar);

  /* menú del celular */
  const cerrarMenu = () => { nav.classList.remove('abierta'); menu.setAttribute('aria-expanded', 'false'); };
  menu.addEventListener('click', () => menu.setAttribute('aria-expanded', nav.classList.toggle('abierta')));
  document.addEventListener('click', e => { if (!nav.contains(e.target)) cerrarMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarMenu(); });
  for (const a of $$('a[href^="#"]')) {
    a.addEventListener('click', e => {
      const destino = document.getElementById(a.getAttribute('href').slice(1));
      if (!destino) return;
      e.preventDefault();
      cerrarMenu();
      destino.scrollIntoView({ behavior: suave, block: 'start' });
    });
  }
  /* la sección donde estás queda subrayada */
  const links = $$('.nav__links a');
  let esperando = false;
  const marcar = () => {
    esperando = false;
    const linea = innerHeight * 0.4;
    let aca = null;
    for (const s of $$('main > section')) if (s.getBoundingClientRect().top < linea) aca = s.id;
    for (const a of links) {
      if (a.getAttribute('href') === '#' + aca) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    }
  };
  addEventListener('scroll', () => { if (!esperando) { esperando = true; requestAnimationFrame(marcar); } }, { passive: true });
  marcar();

  /* las 4 tipologías: se abre una por vez */
  const tipos = $$('.tipo');
  for (const t of tipos) {
    t.querySelector('.tipo__boton').addEventListener('click', () => {
      const abrir = !t.classList.contains('abierto');
      for (const o of tipos) {
        const si = abrir && o === t;
        o.classList.toggle('abierto', si);
        o.querySelector('.tipo__boton').setAttribute('aria-expanded', si);
        o.querySelector('.tipo__cuerpo').hidden = !si;
      }
      /* en el celular, que el título tocado no se vaya de la pantalla */
      if (abrir && innerWidth <= 760) t.scrollIntoView({ behavior: 'auto', block: 'nearest' });
    });
  }
  $$('.tipo').forEach(t => { t.style.scrollMarginTop = 'var(--nav)'; });

  /* los colores: tocás uno y se abre su información debajo de su renglón */
  const panel = $('#color-panel'), colores = $$('.color');
  let elegido = null;
  const ubicarPanel = () => {
    if (!elegido) return;
    panel.remove();
    const renglon = elegido.offsetTop;
    /* los pares bajan con translate, así que offsetTop es el mismo en todo el renglón */
    const ultimo = colores.filter(c => Math.abs(c.offsetTop - renglon) < 8).pop();
    ultimo.after(panel);
  };
  for (const c of colores) {
    c.addEventListener('click', () => {
      const abrir = elegido !== c;
      for (const o of colores) o.setAttribute('aria-expanded', abrir && o === c);
      if (!abrir) { elegido = null; panel.hidden = true; return; }
      elegido = c;
      const estilo = getComputedStyle(c);
      panel.style.setProperty('--tono', estilo.getPropertyValue('--tono'));
      panel.style.setProperty('--tinta', estilo.getPropertyValue('--tinta'));
      panel.dataset.color = c.dataset.color;
      const texto = panel.querySelector('.color-panel__texto');
      texto.innerHTML = `<h4>${c.querySelector('.color__nombre').textContent}</h4><p class="hex">${c.dataset.hex}</p>`;
      texto.append(c.querySelector('template').content.cloneNode(true));
      panel.hidden = false;
      ubicarPanel();
      c.focus({ preventScroll: true });
      panel.scrollIntoView({ behavior: suave, block: 'nearest' });
    });
  }
  let ancho = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== ancho) { ancho = innerWidth; ubicarPanel(); } });

  /* tocar el nombre de un juego te lleva a ese juego en el barrio */
  for (const b of $$('[data-juego]')) {
    b.addEventListener('click', () => {
      $('#barrio').scrollIntoView({ behavior: suave, block: 'start' });
      if (window.barrio) window.barrio.ir(b.dataset.juego);
    });
  }

  /* las fotos de "El proyecto" van apareciendo y saliendo de a una, siempre hay una a la vista */
  const fotos = $('.collage__fotos');
  if (fotos && !quieto) {
    fotos.classList.add('lista');
    const imgs = [...fotos.children].filter(e => e.tagName === 'IMG');
    let n = 1, dir = 1, ve = false, pausa = 0;
    const pinta = () => imgs.forEach((im, i) => im.classList.toggle('on', i < n));
    pinta();
    setInterval(() => {
      if (!ve || document.hidden) return;
      if ((dir > 0 && n >= imgs.length) || (dir < 0 && n <= 0)) { if (++pausa < 4) return; pausa = 0; dir = -dir; }
      n += dir; pinta();
    }, 420);
    new IntersectionObserver(es => { ve = es[0].isIntersecting; }, { threshold: 0.25 }).observe(fotos);
  }

  /* los títulos grandes se mueven un poquito al bajar */
  if (!quieto) {
    const titulos = $$('main h2, main .sub, main .jugar-es');
    let pendiente = false;
    const mover = () => {
      pendiente = false;
      const amp = innerWidth <= 760 ? 10 : 20;
      for (const t of titulos) {
        const r = t.getBoundingClientRect();
        if (r.bottom < -80 || r.top > innerHeight + 80) continue;
        const c = Math.max(-1, Math.min(1, (r.top + r.height / 2 - innerHeight / 2) / innerHeight));
        t.style.translate = '0 ' + (c * -amp).toFixed(1) + 'px';
      }
    };
    addEventListener('scroll', () => { if (!pendiente) { pendiente = true; requestAnimationFrame(mover); } }, { passive: true });
    mover();
  }

  /* ideas para el camino: anillo de tarjetas que gira con el scroll; tocar una la trae al frente y la agranda */
  (() => {
    const caja = $('.consejos'); if (!caja) return;
    const ideas = [...caja.querySelectorAll('.consejo')].map(d => ({
      tipo: 'Idea', num: d.querySelector('.consejo__n')?.textContent || '',
      frase: d.querySelector('.consejo__t')?.textContent || '',
      saber: d.querySelector('p')?.textContent || ''
    }));
    const mitos = [...document.querySelectorAll('.mitos .mito')].map(d => ({
      tipo: 'Mito', num: 'Mito',
      frase: (d.querySelector('.mito__frase').childNodes[1]?.textContent || '').trim(),
      saber: d.querySelector('.mito__saber p')?.innerHTML || d.querySelector('.mito__saber')?.textContent || ''
    }));
    const datos = mitos;
    const n = datos.length; if (!n) return;
    const escena = document.createElement('div'); escena.className = 'anillo';
    const sticky = document.createElement('div'); sticky.className = 'anillo__escena';
    const aro = document.createElement('div'); aro.className = 'anillo__aro';
    const tarjetas = datos.map((d, i) => {
      const t = document.createElement('button'); t.type = 'button'; t.className = 'anillo__t' + (d.tipo === 'Mito' ? ' anillo__t--mito' : '');
      t.innerHTML = '<small></small><span class="anillo__frase"></span><span class="anillo__saber"></span>';
      t.querySelector('small').textContent = d.num;
      t.querySelector('.anillo__frase').textContent = d.frase.trim();
      t.querySelector('.anillo__saber').innerHTML = d.saber.trim();
      t.addEventListener('click', () => {
        if (i !== activa) { irA(i); return; }
        t.classList.toggle('abierta'); pintar();
      });
      aro.appendChild(t); return t;
    });
    const tit = document.createElement('h3'); tit.className = 'sub mitos-tit'; tit.textContent = 'Mitos';
    const pista = document.createElement('div'); pista.className = 'anillo__pista'; pista.appendChild(aro);
    sticky.append(tit, pista); escena.appendChild(sticky);
    caja.after(escena);
    let giro = 0, activa = 0, objetivo = null;
    const paso = 360 / n;
    const largo = () => escena.offsetHeight - sticky.offsetHeight;
    const irA = i => {
      const y = escena.getBoundingClientRect().top + scrollY + (n > 1 ? i / (n - 1) : 0) * largo();
      scrollTo({ top: y, behavior: suave });
    };
    function pintar() {
      const R = Math.max(340, Math.min(innerWidth * 0.5, 760));
      aro.style.setProperty('--r', R + 'px'); aro.style.transform = 'translateZ(' + (-R) + 'px)';
      tarjetas.forEach((t, i) => {
        let a = i * paso - giro; a = ((a + 540) % 360) - 180;       /* -180..180, 0 = al frente */
        const c = Math.cos(a * Math.PI / 180);
        t.style.transform = `rotateY(${a}deg) translateZ(${R}px)`;
        t.style.opacity = String(Math.max(0.15, (c + 0.35) / 1.35));
        t.style.zIndex = String(Math.round(c * 100) + 100);
        t.style.pointerEvents = c > -0.2 ? 'auto' : 'none';
        t.classList.toggle('al-frente', i === activa);
        if (i !== activa) t.classList.remove('abierta');
        t.tabIndex = c > -0.2 ? 0 : -1;
      });
    }
    function leer() {
      const r = escena.getBoundingClientRect(), L = largo();
      const p = L > 0 ? Math.min(1, Math.max(0, -r.top / L)) : 0;
      giro = p * (n - 1) * paso;
      activa = Math.round(p * (n - 1));
      pintar();
    }
    let q = 0; const pedir = () => { if (!q) q = requestAnimationFrame(() => { q = 0; leer(); }); };
    addEventListener('scroll', pedir, { passive: true }); addEventListener('resize', pedir);
    leer();
  })();

  /* ideas: galería elástica */
  (() => {
    const caja = $('.consejos'); if (!caja) return;
    const ideas = [...caja.querySelectorAll('.consejo')].map(d => [d.querySelector('.consejo__n')?.textContent || '', d.querySelector('.consejo__t')?.textContent || '', d.querySelector('p')?.innerHTML || '']);
    const el = document.createElement('div'); el.className = 'elastico';
    const ps = ideas.map(([n, t, s], i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'el__p';
      b.innerHTML = '<span class="el__n"></span><span class="el__t"></span><span class="el__s"></span>';
      b.querySelector('.el__n').textContent = n; b.querySelector('.el__t').textContent = t; b.querySelector('.el__s').innerHTML = s;
      const abrir = () => ps.forEach(x => x.classList.toggle('on', x === b));
      b.addEventListener('mouseenter', () => { if (matchMedia('(hover:hover)').matches) abrir(); });
      b.addEventListener('click', abrir); b.addEventListener('focus', abrir);
      el.appendChild(b); return b;
    });
    ps[0].classList.add('on');
    caja.hidden = true; caja.after(el);
  })();
})();
