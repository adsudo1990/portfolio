// Sergio Visgarra — Portfolio
// Fondo de trama de "Y" isométricas en loop. Reemplaza a la malla de olas en
// Three.js: ahora es un solo video chico (tile de 512 px, loop de 8 s) que se
// dibuja repetido en un canvas fijo con createPattern. El patrón acompaña al
// scroll (se mueve con la página) y se apaga con un degradado (mask-image)
// que empieza en la sección de trabajos (#portfolio): arriba se ve entero y
// a partir de ahí se desvanece hasta dejar el fondo liso del sitio.
//
// El tile se genera por código (bordes y loop continuos, no se ven costuras).
// Pesa ~113 KB en WebM; el MP4 queda de respaldo para Safari viejo.
//
// Es progresivo como el anterior: con ?motion=off o en tema claro no se
// dibuja nada y el sitio queda con los fondos sólidos de siempre (reglas
// .galaxy-active en css/style.css — el nombre quedó de la versión galaxia).
// Con "reducir movimiento" se muestra un cuadro fijo, sin animación.
(function () {
  const canvas = document.getElementById('galaxyCanvas');
  if (!canvas) return;

  const params = new URLSearchParams(location.search);
  if (params.get('motion') === 'off') return;

  const root = document.documentElement;
  const isLight = () => root.getAttribute('data-theme') === 'light';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const TILE_CSS = 256;      // tamaño en pantalla de cada tile (el video es de 512 px: nítido en retina)
  const FADE_VH = 0.6;       // largo del degradado, en altos de pantalla
  const fadeFrom = document.querySelector(canvas.dataset.fadeFrom || '#portfolio');

  const video = document.createElement('video');
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  // fuera de pantalla pero no display:none: algunos navegadores no decodifican
  // cuadros de un video oculto
  video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  video.src = video.canPlayType('video/webm; codecs="vp9"')
    ? 'assets/video/trama-y.webm'
    : 'assets/video/trama-y.mp4';
  document.body.appendChild(video);

  let fadeStart = 0;         // en px de página
  let fadeEnd = 0;
  function measure() {
    const top = fadeFrom
      ? fadeFrom.getBoundingClientRect().top + window.scrollY
      : window.innerHeight;
    fadeStart = top;
    fadeEnd = top + window.innerHeight * FADE_VH;
  }

  let dirty = true;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    measure();
    dirty = true;
  }

  let lastTime = -1;
  let lastScroll = -1;
  function draw() {
    if (video.readyState < 2 || !canvas.clientWidth) return;
    const y = window.scrollY;
    if (!dirty && video.currentTime === lastTime && y === lastScroll) return;
    dirty = false;
    lastTime = video.currentTime;
    lastScroll = y;

    // degradado: entero hasta el inicio de #portfolio, se apaga en FADE_VH
    const a = Math.round(fadeStart - y);
    const b = Math.round(fadeEnd - y);
    const mask = `linear-gradient(to bottom, #000 ${a}px, transparent ${b}px)`;
    canvas.style.webkitMaskImage = mask;
    canvas.style.maskImage = mask;
    if (b <= 0) return; // ya se apagó del todo: no hace falta dibujar

    const pat = ctx.createPattern(video, 'repeat');
    if (!pat) return;
    const k = canvas.width / canvas.clientWidth;
    const s = (TILE_CSS * k) / (video.videoWidth || 512);
    // el patrón sube con la página, como si estuviera pegado al contenido
    const ty = -((y * k) % (TILE_CSS * k));
    pat.setTransform(new DOMMatrix().translateSelf(0, ty).scaleSelf(s, s));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  let raf = null;
  function tick() {
    draw();
    raf = requestAnimationFrame(tick);
  }

  // el video solo corre mientras la trama se ve (arriba del final del degradado)
  function sync() {
    const active = !document.hidden && !isLight();
    if (active && !reduce && window.scrollY < fadeEnd) video.play().catch(() => {});
    else video.pause();
    if (active && !raf) raf = requestAnimationFrame(tick);
    else if (!active && raf) { cancelAnimationFrame(raf); raf = null; }
  }

  function start() {
    if (isLight()) return;
    canvas.hidden = false;
    root.classList.add('galaxy-active');
    resize();
    sync();
  }
  function stop() {
    canvas.hidden = true;
    root.classList.remove('galaxy-active');
    sync();
  }

  video.addEventListener('loadeddata', () => { dirty = true; sync(); });
  video.addEventListener('error', stop);
  window.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('load', () => { measure(); dirty = true; });
  document.addEventListener('visibilitychange', sync);
  const canvasRo = new ResizeObserver(resize);
  canvasRo.observe(canvas);
  // el alto de las secciones cambia cuando cargan imágenes o fuentes
  const bodyRo = new ResizeObserver(() => { measure(); dirty = true; });
  bodyRo.observe(document.body);

  // el tema se cambia con el botón del header (ver main.js)
  new MutationObserver(() => (isLight() ? stop() : start())).observe(root, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  /* ---- cada sección sube como un panel con tilt 3D al entrar en vista.
     Quedan afuera:
     - Skills: su tarjeta con position:sticky se rompería si el contenedor
       padre recibe un transform
     - Portfolio: en mobile es una sola columna con las 15 tarjetas de
       proyectos apiladas (~3000px de alto, contra ~600-1000px del resto).
       rotateX(20deg) sobre un panel tan alto desplaza su borde superior
       más de 1000px durante el scrub inicial — eso era el "hay que
       scrollear de más para llegar a Portfolio"
     - .statement--cta: es el cierre, pegado al final de la página, sin
       casi contenido debajo. El trigger "end: top 45%" no llega a cumplirse
       nunca (no queda scroll suficiente para que su top pase del 45% del
       viewport), así que el scrub se queda a mitad de camino — el texto
       final quedaba semitransparente e inclinado en vez de completarse.
       Se deja siempre visible, sin tilt. ---- */
  function initCardReveals() {
    if (typeof gsap === 'undefined' || typeof ScrollTrigger === 'undefined') return;
    const cards = document.querySelectorAll(
      '.section:not(#skills):not(#portfolio) > .wrap, .statement:not(.statement--cta) > .wrap, .page-header > .wrap'
    );
    cards.forEach((card) => {
      card.parentElement.style.perspective = '1200px';
      // en mobile un panel más alto que la pantalla no se inclina (quedaba
      // desplazado y dejaba huecos vacíos): solo sube y aparece
      const tall = window.innerWidth <= 900 && card.offsetHeight > window.innerHeight * 1.2;
      gsap.fromTo(
        card,
        { rotateX: tall ? 0 : 20, y: tall ? 40 : 90, opacity: 0.25, transformOrigin: '50% 100%' },
        {
          rotateX: 0,
          y: 0,
          opacity: 1,
          ease: 'none',
          scrollTrigger: { trigger: card, start: 'top 92%', end: 'top 45%', scrub: 0.4 },
        }
      );
    });
  }

  start();
  initCardReveals();
})();
