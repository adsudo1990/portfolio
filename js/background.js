// Sergio Visgarra — Portfolio
// Fondo de campo de partículas ondulado (referencia: malla de puntos cyan
// formando olas, tipo terreno de datos) fijo detrás de todo el sitio,
// reemplaza a la galaxia anterior. La malla se mueve sola (olas viajando) y
// además avanza sutilmente al scrollear. El mouse aparta las partículas
// cercanas en un pequeño radio (por eso no es un mesh sólido: son puntos
// sueltos que se pueden separar). Cada sección sube como un panel con tilt
// 3D al entrar en vista — la referencia visual es el crawl de Star Wars,
// eso no cambió.
//
// Todo esto es progresivo: si Three.js no cargó, si se pidió ?motion=off o
// si el tema está en claro, el sitio se queda con los fondos sólidos de
// siempre (ver las reglas .galaxy-active en css/style.css — el nombre de la
// clase quedó de la versión anterior, pero ahora activa este fondo).
(function () {
  const canvas = document.getElementById('galaxyCanvas');
  if (!canvas) return;

  const params = new URLSearchParams(location.search);
  const animationsEnabled = params.get('motion') !== 'off';
  if (!animationsEnabled) return;

  const root = document.documentElement;
  const isLight = () => root.getAttribute('data-theme') === 'light';
  const clamp01 = (n) => Math.min(Math.max(n, 0), 1);

  /* ---- respaldo sin WebGL: si Three.js no cargó, si el navegador no abre
     un contexto WebGL (aceleración por hardware apagada, GPU bloqueada por
     Chrome después de un cuelgue, equipos viejos) o si el contexto se pierde
     en el medio, antes el fondo desaparecía y quedaban las secciones con
     fondo sólido. Ahora se dibuja la misma malla de olas en un canvas 2D:
     misma cámara, mismas olas, mismos colores y la misma dispersión con el
     mouse, con algo menos de puntos para que no pese. ---- */
  function run2DFallback() {
    const old = document.getElementById('galaxyCanvas');
    if (!old) return;
    // un canvas que ya pidió WebGL no puede pasar a 2D: se cambia por uno nuevo
    const cv = old.cloneNode(false);
    old.replaceWith(cv);
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const COLS = 104;
    const ROWS = 74;
    const W = 34;
    const D = 46;
    const AMP = 1.5;
    const TAN = Math.tan((60 * Math.PI) / 180 / 2);
    const cam = [0, 1.5, 6.5];
    const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const fwd = norm([0 - cam[0], 0.2 - cam[1], -14 - cam[2]]);
    const right = norm(cross(fwd, [0, 1, 0]));
    const up = cross(right, fwd);

    const n = COLS * ROWS;
    const base = new Float32Array(n * 2);
    for (let iz = 0; iz < ROWS; iz++) {
      for (let ix = 0; ix < COLS; ix++) {
        const i = iz * COLS + ix;
        base[i * 2] = (ix / (COLS - 1) - 0.5) * W;
        base[i * 2 + 1] = -(iz / (ROWS - 1)) * D + 3;
      }
    }

    // un punto redondo y difuso por tono (valle oscuro → cresta brillante)
    const deep = [12, 26, 46];
    const mid = [53, 220, 198];
    const peak = [200, 255, 246];
    const BUCKETS = 16;
    const sprites = [];
    for (let b = 0; b < BUCKETS; b++) {
      const tone = b / (BUCKETS - 1);
      const from = tone < 0.5 ? deep : mid;
      const to = tone < 0.5 ? mid : peak;
      const k = tone < 0.5 ? tone * 2 : (tone - 0.5) * 2;
      const c = from.map((v, j) => Math.round(v + (to[j] - v) * k));
      const s = document.createElement('canvas');
      s.width = s.height = 32;
      const sx = s.getContext('2d');
      const g = sx.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},1)`);
      g.addColorStop(0.35, `rgba(${c[0]},${c[1]},${c[2]},.85)`);
      g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      sx.fillStyle = g;
      sx.fillRect(0, 0, 32, 32);
      sprites.push(s);
    }

    let vw = 0;
    let vh = 0;
    function resize2D() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      vw = window.innerWidth;
      vh = window.innerHeight;
      cv.width = Math.round(vw * dpr);
      cv.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize2D();
    window.addEventListener('resize', resize2D);

    let mx = -2;
    let my = -2;
    window.addEventListener('mousemove', (e) => {
      mx = (e.clientX / window.innerWidth) * 2 - 1;
      my = -(e.clientY / window.innerHeight) * 2 + 1;
    });
    document.addEventListener('mouseleave', () => { mx = -2; my = -2; });

    const RADIUS = 4.5;
    const PUSH = 2.3;
    let raf2 = null;
    let last = performance.now();
    let elapsed = 0;

    function frame(now) {
      elapsed += Math.min((now - last) / 1000, 0.1);
      last = now;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const t = elapsed + (max > 0 ? clamp01(window.scrollY / max) : 0) * 6;

      // mouse → punto del piso (plano y=0)
      let hx = null;
      let hz = null;
      if (mx > -1.5) {
        const aspect = vw / vh;
        const dx = fwd[0] + right[0] * mx * TAN * aspect + up[0] * my * TAN;
        const dy = fwd[1] + right[1] * mx * TAN * aspect + up[1] * my * TAN;
        const dz = fwd[2] + right[2] * mx * TAN * aspect + up[2] * my * TAN;
        if (dy < 0) {
          const k = -cam[1] / dy;
          hx = cam[0] + dx * k;
          hz = cam[2] + dz * k;
        }
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, vw, vh);
      ctx.globalCompositeOperation = 'lighter';
      const focal = vh / 2 / TAN;
      const half = vh / 2;

      for (let i = 0; i < n; i++) {
        const x = base[i * 2];
        const z = base[i * 2 + 1];
        const y =
          Math.sin(x * 0.35 + t * 0.42) * 0.7 +
          Math.sin(z * 0.22 - t * 0.55) * 0.5 +
          Math.sin((x + z) * 0.16 + t * 0.25) * 0.25;
        let px = x;
        let pz = z;
        if (hx !== null) {
          const ddx = x - hx;
          const ddz = z - hz;
          const d = Math.sqrt(ddx * ddx + ddz * ddz);
          if (d < RADIUS && d > 0.0001) {
            const fo = 1 - d / RADIUS;
            const push = fo * fo * PUSH;
            px += (ddx / d) * push;
            pz += (ddz / d) * push;
          }
        }
        const ox = px - cam[0];
        const oy = y - cam[1];
        const oz = pz - cam[2];
        const zc = ox * fwd[0] + oy * fwd[1] + oz * fwd[2];
        if (zc < 0.1) continue;
        const sx = vw / 2 + ((ox * right[0] + oy * right[1] + oz * right[2]) * focal) / zc;
        const sy = vh / 2 - ((ox * up[0] + oy * up[1] + oz * up[2]) * focal) / zc;
        const size = (0.11 * half) / zc;
        if (sx < -size || sx > vw + size || sy < -size || sy > vh + size) continue;
        const tone = clamp01((y + AMP) / (AMP * 2));
        ctx.drawImage(sprites[Math.round(tone * (BUCKETS - 1))], sx - size / 2, sy - size / 2, size, size);
      }
      raf2 = requestAnimationFrame(frame);
    }

    function start2D() {
      if (isLight()) return;
      cv.hidden = false;
      root.classList.add('galaxy-active');
      if (!raf2) { last = performance.now(); raf2 = requestAnimationFrame(frame); }
    }
    function stop2D() {
      if (raf2) { cancelAnimationFrame(raf2); raf2 = null; }
      cv.hidden = true;
      root.classList.remove('galaxy-active');
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (raf2) { cancelAnimationFrame(raf2); raf2 = null; } }
      else start2D();
    });
    new MutationObserver(() => (isLight() ? stop2D() : start2D())).observe(root, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    start2D();
  }

  if (typeof THREE === 'undefined') {
    run2DFallback();
    initCardReveals();
    return;
  }

  /* ---- escena ---- */
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
  // más baja y mirando más "de frente" que desde arriba: a ras del terreno
  // las crestas se recortan unas contra otras (como en la referencia) en vez
  // de verse como un plano con textura
  camera.position.set(0, 1.5, 6.5);
  camera.lookAt(0, 0.2, -14);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch (e) {
    // sin WebGL disponible: misma malla dibujada en 2D (ver run2DFallback)
    run2DFallback();
    initCardReveals();
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  /* ---- textura de punto redondo: sin esto, los Points de Three.js se
     dibujan como cuadrados ---- */
  function makeDotTexture() {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const cx = c.getContext('2d');
    const grad = cx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = grad;
    cx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }
  const dotTexture = makeDotTexture();

  /* ---- malla de puntos: grilla plana en XZ, cada punto se levanta en Y
     según una suma de senoidales (da el patrón de olas/crestas de la
     referencia sin necesitar una librería de ruido aparte) ---- */
  // +20% más sobre la densidad anterior (137x97 ≈ 125x89 * 1.2) — son casi
  // el doble de puntos que la primera versión
  const GRID_COLS = 137;
  const GRID_ROWS = 97;
  const GRID_W = 34; // ancho total en unidades de mundo
  const GRID_D = 46; // profundidad: se extiende hacia -Z, lejos de cámara
  const count = GRID_COLS * GRID_ROWS;

  const basePos = new Float32Array(count * 2); // (x, z) fijos, no cambian
  const positions = new Float32Array(count * 3); // (x, y, z) — y se anima
  const colors = new Float32Array(count * 3);

  for (let iz = 0; iz < GRID_ROWS; iz++) {
    for (let ix = 0; ix < GRID_COLS; ix++) {
      const i = iz * GRID_COLS + ix;
      const x = (ix / (GRID_COLS - 1) - 0.5) * GRID_W;
      const z = -(iz / (GRID_ROWS - 1)) * GRID_D + 3; // arranca un poco por delante de la cámara
      basePos[i * 2] = x;
      basePos[i * 2 + 1] = z;
      positions[i * 3] = x;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = z;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    map: dotTexture,
    size: 0.11,
    sizeAttenuation: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    transparent: true,
  });
  const field = new THREE.Points(geometry, material);
  scene.add(field);

  // paleta de marca: valle oscuro → cresta brillante (mismos colores que
  // veníamos usando: teal claro y el accent, sobre una base casi negra)
  const deepColor = new THREE.Color('#0c1a2e');
  const midColor = new THREE.Color('#35dcc6');
  const peakColor = new THREE.Color('#c8fff6');
  const AMPLITUDE = 1.5; // suma máxima aproximada de las 3 senoidales de abajo (bajó junto con el movimiento, más leve)

  /* ---- dispersión con el mouse: raycast contra el plano y=0 para saber en
     qué punto del "piso" está apuntando el cursor, y apartar las partículas
     cercanas radialmente (no es un bump para arriba, es un "hueco" en la
     malla, que es lo que pidió: que se "esparzan") ---- */
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const mouseNDC = new THREE.Vector2(-2, -2);
  let mouseWorld = null;
  const MOUSE_RADIUS = 4.5;
  const MOUSE_PUSH = 2.3;

  {
    // sin filtrar por tipo de puntero: algunos touchpads/mouse se reportan
    // como "coarse" según el driver, y eso apagaba el efecto para esos casos
    // sin motivo real — un dispositivo táctil puro simplemente no dispara
    // mousemove, así que el filtro no hacía falta
    window.addEventListener('mousemove', (e) => {
      mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
    });
    document.addEventListener('mouseleave', () => { mouseNDC.set(-2, -2); });
  }

  /* ---- scroll: progreso 0→1 de toda la página ---- */
  function scrollProgress() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return max > 0 ? clamp01(window.scrollY / max) : 0;
  }

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', resize);

  let raf = null;
  const clock = new THREE.Clock();
  let elapsedTotal = 0;
  const posAttr = geometry.attributes.position;
  const colorAttr = geometry.attributes.color;

  function tick() {
    const delta = Math.min(clock.getDelta(), 0.1);
    elapsedTotal += delta;

    // el scroll suma fase a la ola: al bajar la página, el patrón fluye un
    // poco más rápido durante ese tramo — "se mueve sutilmente" con el scroll
    // en vez de solo con el tiempo
    const p = scrollProgress();
    const t = elapsedTotal + p * 6;

    // mouse → mundo, sobre el plano y=0 (solo con puntero fino)
    if (mouseNDC.x > -1.5) {
      raycaster.setFromCamera(mouseNDC, camera);
      const hit = new THREE.Vector3();
      mouseWorld = raycaster.ray.intersectPlane(groundPlane, hit) ? hit : null;
    } else {
      mouseWorld = null;
    }

    for (let i = 0; i < count; i++) {
      const x = basePos[i * 2];
      const z = basePos[i * 2 + 1];
      const h =
        Math.sin(x * 0.35 + t * 0.42) * 0.7 +
        Math.sin(z * 0.22 - t * 0.55) * 0.5 +
        Math.sin((x + z) * 0.16 + t * 0.25) * 0.25;

      let px = x;
      let pz = z;
      if (mouseWorld) {
        const dx = x - mouseWorld.x;
        const dz = z - mouseWorld.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d < MOUSE_RADIUS && d > 0.0001) {
          const falloff = 1 - d / MOUSE_RADIUS;
          const push = (falloff * falloff) * MOUSE_PUSH;
          px += (dx / d) * push;
          pz += (dz / d) * push;
        }
      }

      const i3 = i * 3;
      posAttr.array[i3] = px;
      posAttr.array[i3 + 1] = h;
      posAttr.array[i3 + 2] = pz;

      const tone = clamp01((h + AMPLITUDE) / (AMPLITUDE * 2));
      const c = tone < 0.5 ? deepColor.clone().lerp(midColor, tone * 2) : midColor.clone().lerp(peakColor, (tone - 0.5) * 2);
      colorAttr.array[i3] = c.r;
      colorAttr.array[i3 + 1] = c.g;
      colorAttr.array[i3 + 2] = c.b;
    }
    posAttr.needsUpdate = true;
    colorAttr.needsUpdate = true;

    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  }

  // si la GPU pierde el contexto (cuelgue del driver, Chrome que bloquea
  // WebGL para el sitio), se pasa al dibujo 2D en vez de quedar en negro
  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    run2DFallback();
  });

  function start() {
    if (contextLost || isLight() || !animationsEnabled) return;
    canvas.hidden = false;
    root.classList.add('galaxy-active');
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function stop() {
    if (contextLost) return;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    canvas.hidden = true;
    root.classList.remove('galaxy-active');
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (raf) { cancelAnimationFrame(raf); raf = null; } }
    else start();
  });

  // el tema se cambia con el botón del header (ver main.js); un MutationObserver
  // evita depender del orden en que se registran los listeners de click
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
