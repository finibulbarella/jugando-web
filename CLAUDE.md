# jugando · web — contexto para Claude (leer entero antes de tocar nada)

Estado: **versión 47**, publicada en GitHub Pages: https://finibulbarella.github.io/jugando-web/ (repo `finibulbarella/jugando-web`, rama `main`). Última revisión de este documento: 11/12/2026.
Entrega final de la facultad: **lunes 14/12/2026**.

## 1. Quién es quién y qué es esto
- Proyecto **jugando** (antes Jugándola): juegos urbanos de caños en las fachadas, paredes, rejas y veredas de Balvanera (CABA), pensados para chicos hasta 8 años en sus recorridos cotidianos. Trabajo académico (UTDT, Lab de Diseño VIII 2026, grupo G22: Josefina Bulbarella "Fini", Josefina De Vicentis, Victoria Suárez). No es comercial.
- **La web es para adultos** (madres, padres, quienes acompañan): explica cómo funciona el sistema, qué aporta el juego, consejos y mitos, y lleva a la app. No es para chicos: no hace falta que los personajes se muevan; sí una interfaz clara, fácil de recorrer.
- Qué busca Fini: que se entienda el proyecto enseguida, con el **lenguaje de la nueva identidad** (libre, personajes grandes, tipografía y frases grandes, símbolos sueltos), no una web "de rectangulitos" ni genérica. Se muestra a pantalla completa en una MacBook Pro 14 (~1470×761): grilla que reparte todo el ancho, mismos márgenes siempre, sin palabras sueltas ni cortes de línea raros.
- Responder siempre en **español rioplatense**, corto y concreto, una cosa por vez.

## 2. Reglas de trabajo (son de Fini, se repitieron muchas veces)
1. Hacer **exactamente lo pedido**. No agregar elementos, efectos, imágenes ni colores que no pidió. No reabrir lo ya definido.
2. **No inventar**: si falta un archivo, texto o medida, avisar y pedirlo. Nunca rehacer un recurso gráfico propio.
3. Una idea propia se rotula **"sugerencia nueva"** con el porqué, y no se aplica hasta que ella diga "dale".
4. Algo grande o ambiguo: devolverle en pocas líneas lo entendido y esperar su OK. Cuando habla en general hay malentendidos.
5. "Borrar/sacar" = solo sacar. Se agrega únicamente cuando dice "sumar/agregar".
6. Comentarios: se anotan y se aplican todos juntos cuando diga "listo".
7. Para ir rápido: probar solo lo que cambió y mostrar; la revisión completa en compu y celular se hace al final.
8. **Antes de subir a `main`** (lo que ve el público/profes) mostrarle el cambio. Un episodio real: subimos "tarjetas" en las filas desplegables sin su OK y hubo que volver a la v47. No subir cambios de diseño sin aprobación.
9. No tocar Blender, Rhino ni los videos desde esta tarea.

## 3. Identidad (obligatoria)
- Paleta, **sin blanco ni gris**: magenta `#FF004F` · petróleo/azul `#003E55` · violeta `#6E44FF` · naranja `#FF3D00` · celeste `#00C4FF` · amarillo `#FFC721` · crema `#FEF7EC`.
- Texto **azul** sobre cualquier color; sobre azul, **crema**. Sobre naranja no va blanco.
- Tipologías (4): Exploración (naranja, triángulo) · Físico (amarillo, ondita) · Ingenio (celeste, asterisco) · Sensorial (violeta, espiral). Los íconos son **los 3D** (`assets/tipos3d/tipos.json`); los 2D ya no se usan nunca.
- Tipografías: **Calistoga** solo para títulos grandes y cifras/frases gigantes · **Gotham Rounded** (Bold para menú, botones, filas, listas; Book para párrafos) · **Shantell Sans** solo cuando habla un personaje ("Vení a jugar", "Una pequeña parada, muchas formas de jugar.", "Mirá. Probá. Inventá."). Gotham tiene licencia: **no se incluye en el repo**; la web la toma de la compu de Fini y si no está cae en **Nunito** (`assets/fonts/nunito.woff2`). Ante la duda: Gotham/Nunito.
- Personajes ("bichos") de crayón en `assets/rec/*.webp`: son dibujos de Fini, no se redibujan ni se recolorean. Sin subrayados/óvalos inventados, sin cajas crema/blancas detrás de textos, sin halos, sin líneas azules de separación (las sacó a propósito).
- Nombres de los juegos: sin número, solo nombre + tipología.

## 4. Estructura del código (sitio estático, sin build)
- `index.html` — todo el contenido. Secciones: menú, `#inicio` (portada), banda de personajes, `#juegos` (tipologías + mapa 3D), `#colores`, `#juego` (¿Qué es jugar?), `#acompanar` (ideas y mitos), `#proyecto`, `#app`, pie.
- `css/web.css` (estilos de la web), `css/mapa.css` (mapa 3D). Hay bloques con comentario `v43`… al final de `web.css`: lo último pisa a lo anterior (muchos `!important` históricos). Al cambiar algo, buscar si un bloque posterior ya lo pisa.
- `js/web.js` (interacción de la página), `js/mapa.js` (barrio 3D con three.js: manzanas, edificios, ubicación de cada juego con `ubicar()`), `js/datos.js` (lista `LUGARES` con la posición de cada juego y datos de fichas), `js/visor.js` (visor 3D de cada juego y sus movimientos), `js/tipos3d.js` (las 4 piezas giratorias), `js/vendor/three.min.js` (build propio, global `T`).
- `assets/ciudad.json` (barrio por capas), `assets/juegos/<id>.json` (18 juegos), `assets/fichas/*.webp` (renders), `assets/rec` (personajes), `assets/tex` (texturas de stickers), `assets/fonts`.
- Rutas **relativas** siempre (corre en `/jugando-web/`). Nunca `/assets/...` con barra inicial.
- JSON de un juego: `{min,max,meshes:[{c,m,b,p,i,g}],groups:{id:{type:'spin'|'path'|'swing',pivot,axis,path,rail,half,s}},stickers:[{kind:'disc'|'quad',tex,r,pos,n,g}]}`. `visor.js` interpreta los grupos (giran, deslizan o oscilan). El JSON sale de los OBJ de los juegos con `tools/juegos_d.py` (rutas absolutas del entorno anterior: adaptarlas; los OBJ **no están en el repo**, pedírselos a Fini) y `tools/m4.py` saca capturas.
- `mapa.js`: no llamar `piezaEn` con margen 0.

## 5. Cómo trabajar con el repo
```
git clone https://github.com/finibulbarella/jugando-web && cd jugando-web
python3 -m http.server 8766        # abrir http://127.0.0.1:8766/
```
- WebGL en pruebas headless (Playwright/Chrome): `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`; viewport 1470×761 para comparar con su pantalla. `reduced_motion='reduce'` ayuda a que no haya animaciones a mitad de captura.
- **Publicar**: `git push origin main` → GitHub Pages tarda 1–2 min. Para forzar recarga del CSS cambiar el `?v=` del `<link>` en `index.html` (hoy `web.css?v=47`) y pedir recarga fuerte (Cmd+Shift+R).
- Tiene que verse bien en compu **y** celular (mapa táctil, filas desplegables).
- Plan B si falla GitHub Pages: la misma v47 está en https://claude.ai/artifact/XyFRkJwtrDp6M5gCbmVKhf (artefacto de Claude, público).

## 6. Fuentes de verdad (Figma "TESIS - LAB 8", fileKey `t2OdlRzRl7pq5DkIG3N1nY`)
- Page **"WEB V47 — PARA EDITAR"** (3864:2): la web v47 hecha editable en 1470 px. Fini edita ahí a mano y después se pasa a código; **no revertir ni "corregir" lo que ella cambió en Figma**, mirar primero cómo lo dejó. Editar sobre la misma page, no crear pages nuevas salvo que lo pida.
- App terminada: page "9. APP ✅" (versión 7 = final). Catálogo de juegos: "3. JUEGOS CATALOGO ✅". Íconos 3D de tipologías: "FICHAS TÉCNICAS - COTAS NUEVAS". Panel general: "1. PANEL FINAL" (tiene mockups de la web).
- Comentarios de Fini en Figma: leerlos antes de editar y tildar los ya resueltos.
- Desde el entorno de Claude no se pueden subir imágenes a Figma (el host de subida está bloqueado): si hace falta una imagen en Figma, la arrastra Fini.

## 7. Estado de la v47 (qué hay y qué no)
Hecho: portada con tag "Entender para acompañar" + bajada para adultos; banda de personajes; "18 juegos en el camino" con 4 tarjetas de tipología (piezas 3D que giran) y mapa 3D del barrio (ciudad nueva, 4 manzanas, un color por tipología); 18 juegos 3D con movimientos (giran, deslizan, oscilan) y ficha con render; Colores; ¿Qué es jugar?; Acompañar sin dirigir (8 ideas en tarjetas de colores + mitos en pila); El proyecto; App (pasos y link); pie.
Filas desplegables: **sin flechita, sin líneas, sin tarjetas** (v47). Fini cree que no se nota que se tocan; probamos flechita y tarjetas redondeadas y **las descartó**. Si vuelve el tema, proponer otra pista de interacción como "sugerencia nueva" y esperar su OK.

## 8. Pendientes conocidos (confirmar con Fini antes de actuar)
- **Cuántos juegos van**: la web dice 18; el video final usa 14. Confirmar.
- Los juegos de la web son de la entrega del 2–3/12. Después las compañeras actualizaron Rhinos (por ej. Dalo vuelta, Ta te tú, ¿Dónde está?, Por acá pasa; bichos 3D). Pedir los OBJ vigentes antes de regenerar JSON.
- Stickers: se usan las texturas existentes en orden; falta la carpeta exacta de stickers.
- Seguí que llegás: los árboles se ven raros. "Líneas de los juegos más chicas": nunca quedó claro a qué se refería.
- Vuelta y vuelta: se ofreció una ranura en los aros para que se note que giran; sin respuesta.
- Mapa nuevo en Figma: falta que Fini arrastre la imagen del barrio v47 a la capa "barrio" de la page de Figma.
- El proyecto: fotos y bichos de esa sección siguen como en versiones viejas del Figma.
- Verificar en la web publicada, a mano, cada movimiento de cada juego.
- `slots_etapa2.csv` (posiciones de la etapa 2) nunca llegó.

## 9. Al empezar una sesión
1. Leer este archivo y `README.md`. 2. `git log --oneline | head` y abrir el sitio local. 3. Preguntarle a Fini (o a su compañera) **qué cambia hoy** y resumirlo en 3 líneas antes de tocar. 4. Mostrar el cambio, esperar OK, recién ahí `git push`.
