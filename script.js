/* ============================================================
   dby — script
   Three.js scene + GSAP + Lenis + interactions
============================================================ */

/* ------------  Helpers  ------------ */
const $  = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = matchMedia('(max-width: 768px)').matches;
const isCoarse = matchMedia('(hover: none), (pointer: coarse)').matches;

/* Wait for UMD libs to load (works from file:// too) */
function ready(cb) {
  let waited = 0;
  const check = () => window.gsap && window.ScrollTrigger && window.Lenis;
  if (check()) return cb();
  const id = setInterval(() => {
    waited += 50;
    if (check()) {
      clearInterval(id);
      cb();
    } else if (waited > 5000) {
      clearInterval(id);
      console.warn('[dby] libs failed to load — check internet connection');
    }
  }, 50);
}

ready(function boot() {
const { gsap, ScrollTrigger, Lenis } = window;
const THREE = window.THREE; // may be undefined if Three.js CDN failed
gsap.registerPlugin(ScrollTrigger);

/* ============================================================
   1. SMOOTH SCROLL — Lenis
============================================================ */
let lenis;
if (!reducedMotion) {
  lenis = new Lenis({
    duration: 1.15,
    easing: t => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    smoothTouch: false,
  });

  lenis.on('scroll', ScrollTrigger.update);

  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);

  // Anchor links — Lenis-aware scroll
  $$('a[href^="#"]').forEach(a => {
    a.addEventListener('click', e => {
      const href = a.getAttribute('href');
      if (href.length < 2) return;
      const target = document.querySelector(href);
      if (!target) return;
      e.preventDefault();
      lenis.scrollTo(target, { offset: -20, duration: 1.4 });
      // close mobile menu
      $('.nav__links')?.classList.remove('is-open');
      $('.nav__burger')?.setAttribute('aria-expanded', 'false');
    });
  });
}

/* ============================================================
   2. THREE.JS HERO SCENE — Organic sphere w/ noise shader
   Function + shaders are declared first; actual call is at the
   bottom of this section so VERT/FRAG are initialised when used.
============================================================ */
const canvas = $('#three-canvas');
let scene3D = { dispose: () => {} };

function initThreeScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isMobile,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1, 100
  );
  camera.position.set(0, 0, 3.2);

  /* --- Sphere with custom noise displacement shader --- */
  // detail subdivides each face by (detail+1)² — keep smooth but reasonable
  const geometry = new THREE.IcosahedronGeometry(1, isMobile ? 12 : 32);

  const uniforms = {
    uTime:       { value: 0 },
    uMouse:      { value: new THREE.Vector2(0, 0) },
    uIntensity:  { value: 0.45 },
    uColorA:     { value: new THREE.Color('#7C3AED') }, // violet
    uColorB:     { value: new THREE.Color('#EC4899') }, // pink
    uColorC:     { value: new THREE.Color('#06B6D4') }, // cyan
    uRimPower:   { value: 2.2 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);

  /* --- Particles in the background --- */
  const particleCount = isMobile ? 200 : 600;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    const r = 3 + Math.random() * 4;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi) - 2;
  }
  const pGeom = new THREE.BufferGeometry();
  pGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const pMat = new THREE.PointsMaterial({
    size: 0.012,
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeom, pMat);
  scene.add(particles);

  /* --- Mouse interaction --- */
  const mouseTarget = new THREE.Vector2(0, 0);
  const mouseCurrent = new THREE.Vector2(0, 0);

  window.addEventListener('pointermove', e => {
    mouseTarget.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouseTarget.y = -(e.clientY / window.innerHeight) * 2 + 1;
  });

  /* --- Resize --- */
  const onResize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  window.addEventListener('resize', onResize);

  /* --- Render loop --- */
  const clock = new THREE.Clock();
  let rafId;
  let isVisible = true;
  const io = new IntersectionObserver(
    ([entry]) => (isVisible = entry.isIntersecting),
    { threshold: 0 }
  );
  io.observe(canvas);

  const render = () => {
    rafId = requestAnimationFrame(render);
    if (!isVisible) return;

    const t = clock.getElapsedTime();
    uniforms.uTime.value = t;

    // Smooth mouse lerp
    mouseCurrent.lerp(mouseTarget, 0.05);
    uniforms.uMouse.value.copy(mouseCurrent);

    // Rotate sphere
    mesh.rotation.y = t * 0.15 + mouseCurrent.x * 0.4;
    mesh.rotation.x = mouseCurrent.y * 0.3;

    // Soft float
    mesh.position.y = Math.sin(t * 0.6) * 0.05;

    // Particles slow drift
    particles.rotation.y = t * 0.03;
    particles.rotation.x = t * 0.02;

    renderer.render(scene, camera);
  };
  render();

  /* --- Hero parallax on scroll --- */
  ScrollTrigger.create({
    trigger: '.hero',
    start: 'top top',
    end: 'bottom top',
    scrub: true,
    onUpdate: self => {
      mesh.scale.setScalar(1 - self.progress * 0.2);
      uniforms.uIntensity.value = 0.45 + self.progress * 0.5;
      mesh.position.z = -self.progress * 1.5;
    },
  });

  return {
    dispose: () => {
      cancelAnimationFrame(rafId);
      renderer.dispose();
      geometry.dispose();
      material.dispose();
      pGeom.dispose();
      pMat.dispose();
      io.disconnect();
    },
  };
}

/* --- Shaders --- */
const VERT = /* glsl */ `
  uniform float uTime;
  uniform vec2  uMouse;
  uniform float uIntensity;

  varying vec3 vNormal;
  varying vec3 vPosition;
  varying float vNoise;

  // Simplex 3D noise — Ashima Arts (public domain)
  vec3 mod289(vec3 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
  vec4 mod289(vec4 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
  vec4 permute(vec4 x){ return mod289(((x*34.0)+1.0)*x); }
  vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v){
    const vec2  C = vec2(1.0/6.0, 1.0/3.0);
    const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;

    i = mod289(i);
    vec4 p = permute( permute( permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);

    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);

    vec4 s0 = floor(b0)*2.0 + 1.0;
    vec4 s1 = floor(b1)*2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
  }

  void main() {
    vec3 pos = position;
    float t = uTime * 0.35;

    // Layered noise for organic feel
    float n1 = snoise(pos * 1.4 + vec3(t));
    float n2 = snoise(pos * 2.6 - vec3(t * 0.6));
    float n  = n1 + n2 * 0.5;

    // Mouse boost
    float mouseInfluence = 1.0 + length(uMouse) * 0.6;
    float disp = n * uIntensity * mouseInfluence;

    pos += normal * disp;

    vNormal = normalize(normalMatrix * normal);
    vPosition = pos;
    vNoise = n;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  uniform float uRimPower;
  uniform float uTime;

  varying vec3 vNormal;
  varying vec3 vPosition;
  varying float vNoise;

  void main() {
    // Fresnel rim
    vec3 viewDir = normalize(-vPosition);
    float rim = 1.0 - max(dot(viewDir, vNormal), 0.0);
    rim = pow(rim, uRimPower);

    // Gradient along noise
    float g = clamp(vNoise * 0.5 + 0.5, 0.0, 1.0);
    vec3 base = mix(uColorA, uColorB, smoothstep(0.0, 0.6, g));
    base = mix(base, uColorC, smoothstep(0.4, 1.0, g));

    // Combine rim glow
    vec3 col = base * 0.35 + base * rim * 1.6;

    // Subtle scan
    col += 0.05 * sin(vPosition.y * 12.0 + uTime * 2.0);

    // Alpha: keep visible body + bright rim
    float alpha = 0.55 + rim * 0.55;
    alpha = clamp(alpha, 0.0, 1.0);

    gl_FragColor = vec4(col, alpha);
  }
`;

/* --- Now that VERT/FRAG are defined, kick off the scene --- */
if (canvas && !reducedMotion && THREE) {
  try {
    scene3D = initThreeScene(canvas);
  } catch (err) {
    console.warn('[dby] Three.js scene failed — using fallback:', err);
    applyCanvasFallback();
  }
} else if (canvas) {
  applyCanvasFallback();
}

function applyCanvasFallback() {
  // Static gradient so the hero isn't a black square
  canvas.style.background =
    'radial-gradient(circle at 35% 40%, rgba(124,58,237,.5), transparent 50%),' +
    'radial-gradient(circle at 65% 60%, rgba(6,182,212,.4), transparent 50%)';
  canvas.style.filter = 'blur(40px)';
}

/* ============================================================
   2b. ABOUT — Iridescent 3D ball with glowing Y
============================================================ */
const aboutCanvas = $('#about-canvas');
if (aboutCanvas && THREE && !reducedMotion) {
  try {
    initAboutScene(aboutCanvas);
  } catch (err) {
    console.warn('[dby] About 3D failed:', err);
  }
}

function initAboutScene(canvas) {
  /* ------------ Simplex 3D noise (GLSL) — injected into PBR vertex shader ------------ */
  const SNOISE_GLSL = /* glsl */ `
    vec3 sn_mod289_v3(vec3 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
    vec4 sn_mod289_v4(vec4 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
    vec4 sn_permute(vec4 x){ return sn_mod289_v4(((x*34.0)+1.0)*x); }
    vec4 sn_taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }

    float snoise(vec3 v){
      const vec2 C = vec2(1.0/6.0, 1.0/3.0);
      const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
      vec3 i  = floor(v + dot(v, C.yyy));
      vec3 x0 = v - i + dot(i, C.xxx);
      vec3 g = step(x0.yzx, x0.xyz);
      vec3 l = 1.0 - g;
      vec3 i1 = min(g.xyz, l.zxy);
      vec3 i2 = max(g.xyz, l.zxy);
      vec3 x1 = x0 - i1 + C.xxx;
      vec3 x2 = x0 - i2 + C.yyy;
      vec3 x3 = x0 - D.yyy;
      i = sn_mod289_v3(i);
      vec4 p = sn_permute(sn_permute(sn_permute(
                i.z + vec4(0.0, i1.z, i2.z, 1.0))
              + i.y + vec4(0.0, i1.y, i2.y, 1.0))
              + i.x + vec4(0.0, i1.x, i2.x, 1.0));
      float n_ = 0.142857142857;
      vec3 ns = n_ * D.wyz - D.xzx;
      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
      vec4 x_ = floor(j * ns.z);
      vec4 y_ = floor(j - 7.0 * x_);
      vec4 x = x_ * ns.x + ns.yyyy;
      vec4 y = y_ * ns.x + ns.yyyy;
      vec4 h = 1.0 - abs(x) - abs(y);
      vec4 b0 = vec4(x.xy, y.xy);
      vec4 b1 = vec4(x.zw, y.zw);
      vec4 s0 = floor(b0)*2.0 + 1.0;
      vec4 s1 = floor(b1)*2.0 + 1.0;
      vec4 sh = -step(h, vec4(0.0));
      vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
      vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
      vec3 p0 = vec3(a0.xy, h.x);
      vec3 p1 = vec3(a0.zw, h.y);
      vec3 p2 = vec3(a1.xy, h.z);
      vec3 p3 = vec3(a1.zw, h.w);
      vec4 norm = sn_taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
      p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
      vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
      m = m * m;
      return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
    }
  `;

  /* ------------ Renderer / camera / scene ------------ */
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 2.9);

  const setSize = () => {
    const w = canvas.clientWidth || 380;
    const h = canvas.clientHeight || 380;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  setSize();

  /* ------------ Lights ------------ */
  scene.add(new THREE.AmbientLight(0xffffff, 0.2));
  const lightViolet = new THREE.PointLight(0x7C3AED, 5.0, 16);
  lightViolet.position.set(-3, 2.5, 3);
  scene.add(lightViolet);
  const lightCyan = new THREE.PointLight(0x06B6D4, 5.0, 16);
  lightCyan.position.set(3, -1.5, 3);
  scene.add(lightCyan);
  const lightPink = new THREE.PointLight(0xEC4899, 3.0, 16);
  lightPink.position.set(0, 1, -4);
  scene.add(lightPink);
  const lightKey = new THREE.PointLight(0xffffff, 1.4, 12);
  lightKey.position.set(0, 4, 2);
  scene.add(lightKey);

  /* ------------ Y emissive texture ------------ */
  const yTex = (() => {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    const draw = () => {
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 1024, 512);
      ctx.font = '700 380px "Clash Display", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('Y', 512, 260);
      if (tex) tex.needsUpdate = true;
    };
    let tex;
    tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    draw();
    document.fonts?.ready?.then(draw).catch(() => {});
    return tex;
  })();

  /* ------------ Geometry — high segments for smooth liquid flow ------------ */
  const segments = isMobile ? 96 : 192;
  const geometry = new THREE.SphereGeometry(1, segments, segments);

  /* ------------ Material — glossy iridescent liquid ------------ */
  const material = new THREE.MeshPhysicalMaterial({
    color: 0x251548,
    metalness: 0.28,
    roughness: 0.08,
    iridescence: 1.0,
    iridescenceIOR: 1.45,
    iridescenceThicknessRange: [220, 760],
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    emissive: 0xffffff,
    emissiveMap: yTex,
    emissiveIntensity: 1.4,
  });

  /* ------------ Hook into PBR vertex shader for liquid displacement ------------ */
  // We inject:
  //  • multi-octave simplex noise (slow flowing surface)
  //  • a press deformation centred on `uPressPoint`, falloff via dot(normal, pressDir)
  // We also recompute the normal by sampling two tangent neighbours so lighting
  // stays consistent with the deformed surface.
  material.onBeforeCompile = shader => {
    shader.uniforms.uTime         = { value: 0 };
    shader.uniforms.uPressPoint   = { value: new THREE.Vector3(0, 0, 1) };
    shader.uniforms.uPressStrength= { value: 0 };
    shader.uniforms.uPressRadius  = { value: 0.55 };
    shader.uniforms.uWobble       = { value: 0.14 };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        uniform float uTime;
        uniform vec3  uPressPoint;
        uniform float uPressStrength;
        uniform float uPressRadius;
        uniform float uWobble;
        ${SNOISE_GLSL}

        // Compute liquid offset (in object space) given a vertex position
        float liquidDisplace(vec3 p, vec3 nrm){
          float t = uTime * 0.4;
          float n1 = snoise(p * 1.2 + vec3(t));
          float n2 = snoise(p * 2.4 - vec3(t * 0.65));
          float n3 = snoise(p * 4.6 + vec3(t * 1.1));
          float wobble = (n1 * 0.55 + n2 * 0.3 + n3 * 0.15);

          float angleCos = dot(nrm, normalize(uPressPoint));
          float pressMask = smoothstep(1.0 - uPressRadius, 1.0, angleCos);
          pressMask = pressMask * pressMask * (3.0 - 2.0 * pressMask);
          float press = -pressMask * uPressStrength * 0.32;

          return wobble * uWobble + press;
        }
      `)
      .replace('#include <beginnormal_vertex>', `
        // Approximate the new normal by sampling two tangent neighbours
        vec3 vNrmO = normalize(position);
        vec3 vTan1 = normalize(cross(vNrmO, abs(vNrmO.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        vec3 vTan2 = normalize(cross(vNrmO, vTan1));
        float vEps = 0.01;
        vec3 vPosBase = position + vNrmO * liquidDisplace(position, vNrmO);
        vec3 vPosTan1 = position + vTan1 * vEps;
        vec3 vPosTan2 = position + vTan2 * vEps;
        vec3 vNrm1 = normalize(vPosTan1);
        vec3 vNrm2 = normalize(vPosTan2);
        vec3 vPosT1 = vPosTan1 + vNrm1 * liquidDisplace(vPosTan1, vNrm1);
        vec3 vPosT2 = vPosTan2 + vNrm2 * liquidDisplace(vPosTan2, vNrm2);
        vec3 objectNormal = normalize(cross(vPosT1 - vPosBase, vPosT2 - vPosBase));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif
      `)
      .replace('#include <begin_vertex>', `
        vec3 nrmL = normalize(position);
        vec3 transformed = position + nrmL * liquidDisplace(position, nrmL);
      `);

    material.userData.shader = shader;
  };

  const sphere = new THREE.Mesh(geometry, material);
  scene.add(sphere);

  // Low-poly proxy for cheap raycasting (avoids ~37k triangle tests per frame)
  const raycastProxy = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18));
  raycastProxy.visible = false;
  sphere.add(raycastProxy); // inherits rotation/position from sphere

  /* ------------ Pointer → 3D press point via raycaster ------------ */
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2(2, 2); // off-screen until first move
  const pressPointObj = new THREE.Vector3(0, 0, 1);
  let pressStrength = 0;
  let pressStrengthTarget = 0;
  let pressing = false;

  canvas.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect();
    pointerNDC.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointerNDC.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  });
  canvas.addEventListener('pointerleave', () => {
    pointerNDC.set(2, 2);
    pressStrengthTarget = 0;
  });
  canvas.addEventListener('pointerdown', () => (pressing = true));
  canvas.addEventListener('pointerup',   () => (pressing = false));
  canvas.addEventListener('pointercancel', () => (pressing = false));

  /* ------------ Resize ------------ */
  const ro = new ResizeObserver(setSize);
  ro.observe(canvas);

  /* ------------ Visibility (don't render off-screen) ------------ */
  let isVisible = true;
  const io = new IntersectionObserver(
    ([entry]) => (isVisible = entry.isIntersecting),
    { threshold: 0 }
  );
  io.observe(canvas);

  /* ------------ Render loop ------------ */
  const clock = new THREE.Clock();
  const render = () => {
    requestAnimationFrame(render);
    if (!isVisible) return;
    const t = clock.getElapsedTime();

    // Idle rotation — slow so the wobble stays the star
    sphere.rotation.y = t * 0.14;
    sphere.rotation.x = Math.sin(t * 0.22) * 0.1;
    sphere.position.y = Math.sin(t * 0.7) * 0.04;

    // Raycast: where does the mouse hit the sphere right now?
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObject(sphere);
    if (hits.length > 0) {
      pressPointObj.copy(hits[0].point);
      sphere.worldToLocal(pressPointObj);
      pressStrengthTarget = pressing ? 1.7 : 0.9;
    } else {
      pressStrengthTarget = 0;
    }
    pressStrength += (pressStrengthTarget - pressStrength) * 0.13;

    // Orbital lights — moving highlights across the surface
    lightViolet.position.x = Math.cos(t * 0.6) * 3.2;
    lightViolet.position.y = Math.sin(t * 0.45) * 2.2 + 0.5;
    lightCyan.position.x   = Math.cos(t * 0.5 + Math.PI) * 3.2;
    lightCyan.position.z   = Math.sin(t * 0.55 + Math.PI) * 2 + 2;

    // Push uniforms into the shader
    if (material.userData.shader) {
      const u = material.userData.shader.uniforms;
      u.uTime.value = t;
      u.uPressPoint.value.copy(pressPointObj);
      u.uPressStrength.value = pressStrength;
    }

    // Subtle emissive breathing
    material.emissiveIntensity = 1.3 + Math.sin(t * 1.2) * 0.2;

    renderer.render(scene, camera);
  };
  render();

  // Flag the avatar so CSS hides the fallback Y
  canvas.parentElement?.classList.add('is-3d');
}

/* ============================================================
   3. CUSTOM CURSOR
============================================================ */
if (!isCoarse) {
  const cursor = $('.cursor');
  const dot = $('.cursor__dot');
  const ring = $('.cursor__ring');

  let mx = 0, my = 0;
  let rx = 0, ry = 0;
  let dx = 0, dy = 0;

  window.addEventListener('pointermove', e => {
    mx = e.clientX;
    my = e.clientY;
  });

  const animateCursor = () => {
    dx += (mx - dx) * 0.6;
    dy += (my - dy) * 0.6;
    rx += (mx - rx) * 0.18;
    ry += (my - ry) * 0.18;

    dot.style.transform = `translate(${dx}px, ${dy}px) translate(-50%, -50%)`;
    ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`;
    requestAnimationFrame(animateCursor);
  };
  animateCursor();

  // Hover targets
  const hoverSel = 'a, button, [data-tilt], summary, .card, .plan, input, textarea, select, label';
  document.addEventListener('pointerover', e => {
    if (e.target.closest(hoverSel)) cursor.classList.add('is-hover');
  });
  document.addEventListener('pointerout', e => {
    if (e.target.closest(hoverSel)) cursor.classList.remove('is-hover');
  });
} else {
  $('.cursor')?.remove();
}

/* ============================================================
   4. NAV — scroll state + mobile burger
============================================================ */
const nav = $('#nav');
ScrollTrigger.create({
  start: 'top -10',
  onUpdate: self => nav.classList.toggle('is-scrolled', self.scroll() > 10),
});

const burger = $('.nav__burger');
burger?.addEventListener('click', () => {
  const links = $('.nav__links');
  const open = links.classList.toggle('is-open');
  burger.setAttribute('aria-expanded', String(open));
  document.body.style.overflow = open ? 'hidden' : '';
  if (lenis) open ? lenis.stop() : lenis.start();
});

/* ============================================================
   5. PROGRESS BAR
============================================================ */
const progressBar = $('.progress span');
ScrollTrigger.create({
  start: 0,
  end: 'max',
  onUpdate: self => {
    progressBar.style.width = `${self.progress * 100}%`;
  },
});

/* ============================================================
   6. REVEAL ANIMATIONS
============================================================ */

// Lines reveal — split into a wrapper, slide up
$$('[data-reveal-line]').forEach(el => {
  // Wrap content in a span so we can clip
  const text = el.textContent;
  el.innerHTML = `<span class="reveal-inner" style="display:inline-block;will-change:transform">${text}</span>`;
});

// Simple text-line reveal
$$('[data-reveal-line]').forEach(el => {
  const inner = el.querySelector('.reveal-inner');
  gsap.set(el, { opacity: 1 });
  gsap.set(inner, { yPercent: 110 });
  ScrollTrigger.create({
    trigger: el,
    start: 'top 88%',
    once: true,
    onEnter: () => {
      gsap.to(inner, {
        yPercent: 0,
        duration: 1.1,
        ease: 'expo.out',
      });
    },
  });
});

// Generic reveal
$$('[data-reveal]').forEach((el, i) => {
  gsap.set(el, { opacity: 0, y: 30 });
  ScrollTrigger.create({
    trigger: el,
    start: 'top 90%',
    once: true,
    onEnter: () => {
      gsap.to(el, {
        opacity: 1,
        y: 0,
        duration: 1,
        delay: (i % 3) * 0.06,
        ease: 'expo.out',
      });
    },
  });
});

/* ============================================================
   7. HERO ENTRANCE TIMELINE
============================================================ */
const heroTL = gsap.timeline({ defaults: { ease: 'expo.out' } });
heroTL
  .from('.nav', { y: -40, opacity: 0, duration: 1 }, 0.1)
  .from('.hero__scroll', { opacity: 0, y: 20, duration: 1 }, 0.6);

/* ============================================================
   8. CARDS — pointer-track glow
============================================================ */
$$('.card').forEach(card => {
  card.addEventListener('pointermove', e => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
});

/* ============================================================
   9. PROJECT TILT (3D hover)
============================================================ */
$$('[data-tilt]').forEach(el => {
  let raf;
  const max = 8;
  const lerp = 0.15;
  const state = { tx: 0, ty: 0, cx: 0, cy: 0 };

  const update = () => {
    state.cx += (state.tx - state.cx) * lerp;
    state.cy += (state.ty - state.cy) * lerp;
    el.style.transform = `perspective(1000px) rotateX(${state.cy}deg) rotateY(${state.cx}deg)`;
    if (Math.abs(state.tx - state.cx) > 0.05 || Math.abs(state.ty - state.cy) > 0.05) {
      raf = requestAnimationFrame(update);
    }
  };

  el.addEventListener('pointermove', e => {
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    state.tx = (px - 0.5) * max * 2;
    state.ty = -(py - 0.5) * max * 2;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(update);
  });

  el.addEventListener('pointerleave', () => {
    state.tx = 0;
    state.ty = 0;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(update);
  });
});

/* ============================================================
   10. PROCESS — timeline progress fill + step activation
============================================================ */
const timeline = $('.process__timeline');
if (timeline) {
  const steps = $$('.step', timeline);

  ScrollTrigger.create({
    trigger: timeline,
    start: 'top 70%',
    end: 'bottom 70%',
    scrub: true,
    onUpdate: self => {
      const p = self.progress;
      timeline.style.setProperty('--prog', `${p * 100}%`);

      // Activate step based on progress
      const activeIndex = Math.min(steps.length - 1, Math.floor(p * steps.length));
      steps.forEach((s, i) => s.classList.toggle('is-active', i <= activeIndex));
    },
  });
}

/* ============================================================
   11. PARALLAX — small sections drift
============================================================ */
gsap.utils.toArray('.section__head').forEach(head => {
  gsap.to(head, {
    yPercent: -12,
    ease: 'none',
    scrollTrigger: {
      trigger: head,
      start: 'top bottom',
      end: 'bottom top',
      scrub: true,
    },
  });
});

/* ============================================================
   12. FORM — handle submit (demo, no backend)
============================================================ */
const form = $('#contact-form');
form?.addEventListener('submit', e => {
  e.preventDefault();
  const btn = form.querySelector('button[type="submit"]');
  const success = form.querySelector('.contact__success');

  // Basic validation
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  btn.classList.add('is-loading');
  btn.disabled = true;

  setTimeout(() => {
    btn.classList.remove('is-loading');
    btn.disabled = false;
    form.reset();
    success.hidden = false;
    gsap.from(success, { opacity: 0, y: 10, duration: .6, ease: 'expo.out' });
    setTimeout(() => (success.hidden = true), 5000);
  }, 1200);
});

/* ============================================================
   13. ANIMATED COUNTERS (hero stats)
============================================================ */
function animateCounter(el) {
  if (el.dataset.counted === '1') return;
  el.dataset.counted = '1';
  const target = parseFloat(el.dataset.count);
  const suffix = el.dataset.suffix || '';
  const divide = parseFloat(el.dataset.divide || '1');
  const obj = { v: 0 };
  gsap.to(obj, {
    v: target,
    duration: 1.6,
    ease: 'expo.out',
    onUpdate: () => {
      const val = obj.v / divide;
      el.textContent = (divide > 1 ? val.toFixed(1) : Math.round(val)) + suffix;
    },
  });
}
$$('[data-count]').forEach(el => {
  ScrollTrigger.create({
    trigger: el,
    start: 'top 90%',
    once: true,
    onEnter: () => animateCounter(el),
  });
  /* Fire immediately if already visible on load */
  if (el.getBoundingClientRect().top < window.innerHeight * 0.95) {
    setTimeout(() => animateCounter(el), 400);
  }
});

/* ============================================================
   14. MAGNETIC BUTTONS
============================================================ */
if (!isCoarse && !reducedMotion) {
  $$('[data-magnetic]').forEach(el => {
    const inner = el.querySelector('.btn__inner') || el;
    const strength = 0.35;
    let raf;
    const state = { x: 0, y: 0, tx: 0, ty: 0 };

    const loop = () => {
      state.x += (state.tx - state.x) * 0.15;
      state.y += (state.ty - state.y) * 0.15;
      el.style.transform = `translate(${state.x * 0.4}px, ${state.y * 0.4}px)`;
      inner.style.transform = `translate(${state.x}px, ${state.y}px)`;
      if (Math.abs(state.tx - state.x) > 0.05 || Math.abs(state.ty - state.y) > 0.05) {
        raf = requestAnimationFrame(loop);
      }
    };

    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      state.tx = (e.clientX - r.left - r.width / 2) * strength;
      state.ty = (e.clientY - r.top - r.height / 2) * strength;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    });
    el.addEventListener('pointerleave', () => {
      state.tx = 0; state.ty = 0;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    });
  });
}

/* ============================================================
   15b. DETAIL MODAL — Services / Projects / Plans
============================================================ */
const SERVICES_DATA = {
  design: {
    eyebrow: 'Service · 01',
    title: 'Design sur mesure',
    sub: "UI/UX, identité visuelle, prototypage. On dessine ton site comme on dessine ta marque : avec intention, pas avec un template.",
    colors: ['#7C3AED', '#EC4899'],
    tags: ['UI/UX', 'Identité', 'Figma', 'Prototypage', 'Design system'],
    stats: [
      { value: '47', label: 'designs livrés' },
      { value: '4.9★', label: 'note moyenne' },
      { value: '6j', label: 'délai moyen' },
      { value: '100%', label: 'original' },
    ],
    features: [
      { icon: '◐', title: 'Maquettes Figma', text: "Wireframes, écrans haute fidélité, prototype cliquable. Tu valides chaque étape avant le code." },
      { icon: '✦', title: 'Direction artistique', text: "Palette, typographie, ton de voix. Une vraie identité visuelle qui te suit partout." },
      { icon: '◉', title: 'Design system', text: "Composants réutilisables, tokens de couleur, grille. Pour grandir sans tout refaire." },
      { icon: '◇', title: 'Tests utilisateurs', text: "Retours réels avant la mise en prod. On vise utile, pas joli pour rien." },
    ],
    steps: [
      { title: 'Découverte', text: "Brief, audit de l'existant, benchmark concurrence." },
      { title: 'Moodboards', text: "3 directions visuelles distinctes, tu choisis." },
      { title: 'Wireframes', text: "Structure de chaque écran, validés avant la mise en couleur." },
      { title: 'Haute fidélité', text: "Maquettes finales en Figma, prototype cliquable." },
      { title: 'Handoff', text: "Specs, exports, design tokens prêts pour le dev." },
    ],
    testimonial: {
      quote: "L'équipe d'DBY a saisi notre univers en un seul appel. Les maquettes ont été validées en interne sans une seule modif majeure.",
      name: 'Sarah Lambert',
      role: 'Fondatrice — Nova Studio',
      c1: '#7C3AED', c2: '#EC4899',
    },
    faq: [
      { q: "Combien d'allers-retours sur les maquettes ?", a: "Trois rounds de modifications inclus. Au-delà, on facture à l'heure (60€)." },
      { q: "Tu fournis les sources Figma ?", a: "Oui, tout te revient. Tu restes propriétaire des fichiers, des polices commerciales et des assets." },
      { q: "Tu peux refondre une identité existante ?", a: "Oui, on appelle ça un rebrand. On part de l'audit pour décider quoi garder, quoi remplacer." },
    ],
  },
  frontend: {
    eyebrow: 'Service · 02',
    title: 'Développement front',
    sub: "Code propre, rapide, lisible. HTML/CSS/JS quand ça suffit, React quand c'est utile. Pas de framework par hype.",
    colors: ['#EC4899', '#7C3AED'],
    tags: ['HTML', 'CSS', 'JavaScript', 'React', 'Next.js', 'Tailwind'],
    stats: [
      { value: '98', label: 'score Lighthouse' },
      { value: '60', label: 'FPS garantis' },
      { value: '< 1s', label: 'first paint' },
      { value: '0', label: 'dependency bloat' },
    ],
    features: [
      { icon: '⚡', title: 'Performance native', text: "Lazy-load, code splitting, optimisation des assets. Ton site charge avant que le visiteur cligne." },
      { icon: '⌘', title: 'Accessibilité (a11y)', text: "Sémantique propre, navigation clavier, lecteurs d'écran. WCAG AA par défaut." },
      { icon: '⊕', title: 'Composants modulaires', text: "Un design system côté code. Tu ajoutes une section, on duplique un composant, c'est fini." },
      { icon: '⊗', title: 'Animations 60fps', text: "GSAP, transitions GPU. Du mouvement qui ne fait pas ramer ton iPhone." },
    ],
    steps: [
      { title: 'Setup', text: "Projet, build, lint, format. Base solide en quelques heures." },
      { title: 'Layout', text: "Structure HTML sémantique, responsive mobile-first." },
      { title: 'Components', text: "Implémentation des écrans avec composants réutilisables." },
      { title: 'Animations', text: "GSAP, transitions, micro-interactions. Le sel du site." },
      { title: 'Recette', text: "Tests multi-device, multi-browser, corrections fines." },
    ],
    testimonial: {
      quote: "Le site charge plus vite que tout ce qu'on avait avant. Et le code est lisible — même mon dev junior s'y retrouve.",
      name: 'Léa Moreau',
      role: 'Co-fondatrice — Volta',
      c1: '#06B6D4', c2: '#22D3EE',
    },
    faq: [
      { q: "React ou pas React ?", a: "Si le site n'a pas besoin d'état complexe, on reste sur du HTML/CSS/JS. Plus rapide à charger, plus simple à maintenir." },
      { q: "Tu peux reprendre un site existant ?", a: "Oui, audit du code d'abord. Si c'est récupérable on optimise ; sinon on refait propre." },
      { q: "Tu utilises Tailwind ?", a: "Souvent oui — gain de temps sans surcoût. Sauf si tu préfères du CSS classique, dans ce cas on fait du CSS classique." },
    ],
  },
  '3d': {
    eyebrow: 'Service · 03',
    title: 'Animations & 3D',
    sub: "Three.js, GSAP, shaders WebGL. Pas de la déco — du sens. Une expérience qui transforme un scroll en moment mémorable.",
    colors: ['#7C3AED', '#06B6D4'],
    tags: ['Three.js', 'GSAP', 'WebGL', 'Shaders', 'Lenis', 'Spline'],
    stats: [
      { value: '60', label: 'FPS desktop' },
      { value: '30', label: 'FPS mobile (mini)' },
      { value: '8', label: 'scènes 3D livrées' },
      { value: '+217%', label: 'temps moyen sur page' },
    ],
    features: [
      { icon: '◑', title: 'Scènes Three.js', text: "Objets 3D interactifs, scrollytelling, environnements immersifs." },
      { icon: '✺', title: 'Shaders GLSL', text: "Effets visuels uniques — distorsions, displacements, iridescences." },
      { icon: '↔', title: 'Scroll-driven', text: "Animations qui réagissent au scroll. Ton site devient un film qu'on déroule." },
      { icon: '⟳', title: 'Performance first', text: "Fallback automatique sur mobile faible, IntersectionObserver pour pause hors-écran." },
    ],
    steps: [
      { title: 'Concept', text: "On définit l'idée 3D : un objet, une scène, une métaphore." },
      { title: 'Prototype', text: "Version brute en JS pour valider le rendu et la perf." },
      { title: 'Intégration', text: "Le scene 3D se branche au site avec scroll triggers." },
      { title: 'Optimisation', text: "Réduction du poly count, compression textures, GPU profiling." },
      { title: 'Polish', text: "Lights, post-processing, micro-mouvements. Le wow." },
    ],
    testimonial: {
      quote: "Les visiteurs s'arrêtent sur la home rien que pour jouer avec la 3D. On est passés de 22s à 1m12s de temps moyen.",
      name: 'Théo Renard',
      role: 'Directeur — Orbit Music',
      c1: '#7C3AED', c2: '#F472B6',
    },
    faq: [
      { q: "Ça marche sur mobile ?", a: "Oui, avec un fallback visuel (gradient animé) si le device est trop faible. Personne ne voit un canvas noir." },
      { q: "Tu utilises Blender ?", a: "Pour les modèles complexes oui. Pour des formes géométriques, on les génère en code (plus léger)." },
      { q: "Combien ça coûte ?", a: "Une scène 3D simple part à 590€. Une expérience scroll complète, c'est plutôt 1500–3000€." },
    ],
  },
  responsive: {
    eyebrow: 'Service · 04',
    title: 'Responsive total',
    sub: "Mobile-first par défaut. Ton site est aussi beau sur un iPhone SE que sur un écran 5K. Aucune compromission.",
    colors: ['#06B6D4', '#10B981'],
    tags: ['Mobile', 'Tablette', 'Desktop', 'Touch', 'PWA-ready'],
    stats: [
      { value: '320', label: 'px largeur mini' },
      { value: '5K', label: 'écran maxi' },
      { value: '12', label: 'devices testés' },
      { value: '0', label: 'bug de breakpoint' },
    ],
    features: [
      { icon: '▢', title: 'Mobile-first', text: "On commence par le plus petit écran. Tout ce qui marche là marche partout." },
      { icon: '⊟', title: 'Breakpoints fluides', text: "clamp(), grid auto-fit, container queries. Le layout s'adapte sans casser." },
      { icon: '◫', title: 'Touch-friendly', text: "Cibles tactiles minimum 44px, gestures natives, pas de hover-only." },
      { icon: '⊡', title: 'PWA optionnelle', text: "Si tu veux que ton site s'installe comme une app, on configure le manifest et le service worker." },
    ],
    steps: [
      { title: 'Audit devices', text: "On liste les cibles : iPhone SE, iPhone 15 Pro, iPad, MacBook, écran 4K, etc." },
      { title: 'Maquettes mobile', text: "On dessine la version mobile en premier. Tablette et desktop suivent." },
      { title: 'Code responsive', text: "CSS fluide, pas de pixels figés. Tout respire." },
      { title: 'Tests croisés', text: "BrowserStack, Polypane, devices physiques quand on les a." },
      { title: 'Recette', text: "On chasse les derniers bugs de débordement ou de hover qui colle." },
    ],
    testimonial: {
      quote: "70% de notre trafic vient du mobile, et le site est plus fluide que beaucoup d'apps natives. Bluffant.",
      name: 'Marc Dubois',
      role: 'Gérant — Atelier Lumen',
      c1: '#EC4899', c2: '#F59E0B',
    },
    faq: [
      { q: "PWA c'est utile pour moi ?", a: "Si tu veux que tes clients ajoutent ton site à leur écran d'accueil, oui. Sinon, optionnel." },
      { q: "Mon site sera-t-il indexé sur mobile en priorité ?", a: "Oui — Google indexe mobile-first depuis 2021. C'est le bon réflexe." },
      { q: "Tu testes sur quels téléphones ?", a: "iPhone SE, 13, 15 Pro, Pixel 7, Galaxy S22. Pour le reste, BrowserStack." },
    ],
  },
  seo: {
    eyebrow: 'Service · 05',
    title: 'Optimisation SEO',
    sub: "Structure, vitesse, métadonnées, schémas. On code propre, Google adore. Tu remontes sans payer la pub.",
    colors: ['#10B981', '#06B6D4'],
    tags: ['On-page', 'Schema.org', 'Sitemap', 'Core Web Vitals', 'Analytics'],
    stats: [
      { value: '98', label: 'score Lighthouse SEO' },
      { value: '<1.2s', label: 'LCP moyen' },
      { value: '+74%', label: 'trafic moyen 90j' },
      { value: '12', label: 'mots-clés top 3' },
    ],
    features: [
      { icon: '⚑', title: 'On-page', text: "Title, meta, h1-h2 propres. Alt sur les images. Sitemap auto." },
      { icon: '⊞', title: 'Schema.org', text: "JSON-LD pour Organisation, Service, FAQ, Article. Snippets enrichis dans Google." },
      { icon: '⏱', title: 'Core Web Vitals', text: "LCP, CLS, INP. Trois métriques de Google qu'on garde au vert." },
      { icon: '⊕', title: 'Tracking', text: "Plausible ou GA4, configurés proprement. Tu vois ce qui marche." },
    ],
    steps: [
      { title: 'Audit', text: "Crawl complet du site existant, identification des trous." },
      { title: 'Mots-clés', text: "Recherche, intentions, opportunités. On vise des termes faisables." },
      { title: 'Implémentation', text: "Méta, schémas, structure de contenu, maillage interne." },
      { title: 'Performance', text: "Lazy-load, fonts subset, images WebP. Google adore." },
      { title: 'Suivi', text: "Search Console + analytics. 30 jours de suivi inclus." },
    ],
    testimonial: {
      quote: "On était invisibles sur Google. Trois mois plus tard, on est top 3 sur 12 requêtes business. ROI : monstrueux.",
      name: 'Hugo Pelletier',
      role: 'Gérant — Café Boréal',
      c1: '#10B981', c2: '#06B6D4',
    },
    faq: [
      { q: "En combien de temps je remonte sur Google ?", a: "Premiers résultats à 4-8 semaines. Position stable à 3 mois. Cas business : plus rapide." },
      { q: "Tu garantis le top 1 ?", a: "Non — personne ne peut le garantir honnêtement. Mais on garantit un site techniquement parfait pour Google." },
      { q: "Backlinks inclus ?", a: "Non, on fait le SEO on-page. Le link-building, c'est un autre métier, qu'on peut sous-traiter chez un partenaire." },
    ],
  },
  deploy: {
    eyebrow: 'Service · 06',
    title: 'Déploiement & maintenance',
    sub: "Mise en ligne, hébergement, monitoring. Tu lances et tu oublies — on s'occupe que tout reste vert.",
    colors: ['#F59E0B', '#EC4899'],
    tags: ['Vercel', 'Netlify', 'Cloudflare', 'Domain', 'Backup', 'Support'],
    stats: [
      { value: '99.99%', label: 'uptime moyen' },
      { value: '< 24h', label: 'temps de réponse' },
      { value: '0', label: 'crash en 2 ans' },
      { value: '7j/7', label: 'monitoring' },
    ],
    features: [
      { icon: '☁', title: 'Hébergement premium', text: "Vercel, Netlify ou Cloudflare. CDN global, HTTPS auto, scaling sans limite." },
      { icon: '◐', title: 'Nom de domaine', text: "On gère la résolution DNS, le mail pro si tu veux, tout configuré clean." },
      { icon: '◆', title: 'Backups', text: "Sauvegardes Git + base si CMS. Tu peux revenir 6 mois en arrière en 30 secondes." },
      { icon: '⌒', title: 'Support continu', text: "Mail prioritaire, fix bug 24h max, conseils sans facturer chaque message." },
    ],
    steps: [
      { title: 'Build prod', text: "Optimisation finale, bundle minifié, images compressées." },
      { title: 'Hébergement', text: "Setup Vercel/Netlify avec CI/CD automatique sur Git push." },
      { title: 'Domaine', text: "Pointage DNS, SSL, redirections www, configuration mail." },
      { title: 'Monitoring', text: "Uptime Robot ou Better Uptime. Alerte SMS si jamais ça tombe." },
      { title: 'Formation', text: "30 min de visio pour t'expliquer où tout se trouve." },
    ],
    testimonial: {
      quote: "En deux ans, zéro downtime, et chaque petit bug est corrigé en moins de 24h. Tranquillité totale.",
      name: 'Rosa Martinez',
      role: 'Architecte — Maison Rosa',
      c1: '#F59E0B', c2: '#EC4899',
    },
    faq: [
      { q: "Combien coûte l'hébergement ?", a: "Inclus la première année. Après : 0–20€/mois selon le trafic et les besoins (Vercel/Netlify ont d'excellents plans gratuits)." },
      { q: "Si je veux changer d'hébergeur plus tard ?", a: "Aucun souci. Tout est en Git, on migre en quelques heures." },
      { q: "Maintenance mensuelle, c'est quoi ?", a: "Mises à jour, monitoring, backup, 1h de modifs offerte par mois. 49€/mois." },
    ],
  },
};

const PROJECTS_DATA = {
  nova: {
    eyebrow: 'Projet · 01',
    title: 'Nova Studio',
    sub: "Site vitrine d'un studio créatif parisien. Scroll immersif, animations GSAP, 3D Three.js. Le défi : transmettre l'univers du studio dès la première seconde.",
    client: 'Nova Studio',
    sector: 'Studio créatif',
    duration: '14 jours',
    delivery: 'Janvier 2025',
    colors: ['#7C3AED', '#06B6D4'],
    tags: ['React', 'GSAP', 'Three.js', 'Lenis', 'Tailwind', 'Vercel'],
    stats: [
      { value: '+217%', label: 'temps sur page' },
      { value: '+92%', label: 'demandes de devis' },
      { value: '99', label: 'score Lighthouse' },
      { value: '14j', label: 'délai de livraison' },
    ],
    features: [
      { icon: '◐', title: 'Hero 3D interactif', text: "Sphère organique en Three.js qui réagit à la souris. Premier wow dès l'ouverture." },
      { icon: '✦', title: 'Scrollytelling', text: "Chaque section se déclenche au scroll avec GSAP. Le site se lit comme un film." },
      { icon: '◉', title: 'Galerie projet', text: "Vidéos en autoplay muet, transitions horizontales. Les projets parlent d'eux-mêmes." },
      { icon: '⟶', title: 'Performance', text: "Lighthouse 99, LCP 0.9s. Même avec la 3D, ça charge avant qu'on cligne." },
    ],
    steps: [
      { title: 'Brief', text: "Appel d'1h30 avec Sarah pour cadrer ton de voix, références, contraintes." },
      { title: 'Moodboard', text: "Trois directions visuelles présentées. On a retenu un mix entre éditorial et tech." },
      { title: 'Wireframes', text: "Six pages structurées en Figma, validation en deux rounds." },
      { title: 'Design HD', text: "Maquettes finales avec design system. Composants documentés." },
      { title: 'Dev + 3D', text: "Intégration en React, scènes Three.js custom, scroll GSAP." },
      { title: 'Recette + déploiement', text: "Tests, corrections fines, mise en ligne sur Vercel." },
    ],
    testimonial: {
      quote: "Le résultat dépasse tout ce que j'imaginais. Les visiteurs restent 3× plus longtemps qu'avant, et on a doublé nos demandes de devis en deux mois. L'équipe d'DBY a saisi l'âme du studio.",
      name: 'Sarah Lambert',
      role: 'Fondatrice — Nova Studio',
      c1: '#7C3AED', c2: '#EC4899',
    },
    faq: [
      { q: "Le site est-il sous CMS ?", a: "Non, c'est du code statique avec des fichiers MDX pour les projets. Sarah ajoute un projet en éditant un fichier — plus simple qu'un CMS pour cette taille." },
      { q: "La 3D fonctionne sur tous les téléphones ?", a: "On a un fallback en gradient animé pour les devices faibles. Personne ne voit un écran cassé." },
      { q: "Combien ça a coûté ?", a: "Forfait Premium (2990€) + options (3D custom, multilingue). Total : 4280€." },
    ],
  },
  lumen: {
    eyebrow: 'Projet · 02',
    title: 'Atelier Lumen',
    sub: "E-shop d'une marque de luminaires haut de gamme. Catalogue produit, panier Stripe, CMS Sanity, livraison en 16 jours.",
    client: 'Atelier Lumen',
    sector: 'E-commerce luminaires',
    duration: '16 jours',
    delivery: 'Mars 2025',
    colors: ['#EC4899', '#F59E0B'],
    tags: ['Next.js', 'Stripe', 'Sanity CMS', 'Tailwind', 'Cloudinary'],
    stats: [
      { value: '+180%', label: 'CA mensuel' },
      { value: '3.2%', label: 'taux conversion' },
      { value: '0.8s', label: 'temps chargement' },
      { value: '16j', label: 'délai livraison' },
    ],
    features: [
      { icon: '⊞', title: 'Catalogue fluide', text: "Filtres par finition, taille, style. Recherche instantanée. 80 produits sans ralentissement." },
      { icon: '🛒', title: 'Panier Stripe', text: "Checkout en 3 clics, paiement carte + Apple Pay + virement. Sécurisé bout en bout." },
      { icon: '✎', title: 'CMS Sanity', text: "Marc ajoute un produit en 2 minutes. Photos, descriptions, stock — tout en autonomie." },
      { icon: '⊟', title: 'SEO produit', text: "Schema.org Product sur chaque page. Snippets riches dans Google : prix, stock, avis." },
    ],
    steps: [
      { title: 'Audit existant', text: "Site WooCommerce lent, dépassé. On part de zéro avec un stack moderne." },
      { title: 'Architecture', text: "Schéma produit, taxonomies, parcours panier mappés sur Figma." },
      { title: 'Design HD', text: "Look haut de gamme, photographies en grand, micro-animations sobres." },
      { title: 'Intégration', text: "Next.js + Sanity en parallèle. Migration des 80 références." },
      { title: 'Stripe', text: "Test mode, webhooks, emails de confirmation, factures auto." },
      { title: 'Mise en ligne', text: "Domaine pointé, redirections 301 depuis l'ancien site, monitoring 7 jours." },
    ],
    testimonial: {
      quote: "E-shop livré en 16 jours, magnifique, rapide, et nos ventes ont fait +180 % le mois suivant. Service au top, du brief à la mise en ligne.",
      name: 'Marc Dubois',
      role: 'Gérant — Atelier Lumen',
      c1: '#EC4899', c2: '#F59E0B',
    },
    faq: [
      { q: "Stripe c'est combien de frais ?", a: "1.4% + 0.25€ par transaction en Europe. C'est l'industrie. Pas de mensualité." },
      { q: "Et la TVA, factures ?", a: "Factures auto à chaque commande, TVA incluse selon pays du client (auto via Stripe Tax)." },
      { q: "Combien ça a coûté ?", a: "Pro (1290€) + module e-commerce (990€) + photos retouchées. Total : 2540€." },
    ],
  },
  volta: {
    eyebrow: 'Projet · 03',
    title: 'Dashboard Volta',
    sub: "Interface analytics pour une SaaS B2B. 50 000+ lignes affichées sans lag, dark mode natif, graphiques temps réel D3.js.",
    client: 'Volta SaaS',
    sector: 'SaaS Analytics',
    duration: '21 jours',
    delivery: 'Février 2025',
    colors: ['#06B6D4', '#22D3EE'],
    tags: ['React', 'D3.js', 'TanStack Table', 'WebSocket', 'Node', 'PostgreSQL'],
    stats: [
      { value: '50k+', label: 'lignes sans lag' },
      { value: '60', label: 'FPS dashboard' },
      { value: '12ms', label: 'render moyen' },
      { value: '21j', label: 'délai livraison' },
    ],
    features: [
      { icon: '◧', title: 'Virtualisation', text: "TanStack Virtual sur les listes. 50 000 lignes, on n'en rend que 30 à l'écran." },
      { icon: '◐', title: 'Graphiques D3', text: "Line charts, heatmaps, treemaps. Lisibles, animés, performants." },
      { icon: '◑', title: 'Temps réel', text: "WebSocket pour les KPI live. Les chiffres bougent en direct quand un événement arrive." },
      { icon: '◓', title: 'Dark mode natif', text: "Pas un theme switch posé sur du clair. Conçu dark dès le wireframe." },
    ],
    steps: [
      { title: 'User research', text: "Interview de 5 utilisateurs internes. Mapping des tâches récurrentes." },
      { title: 'IA / wireframes', text: "Sidebar, header, vues. Structure validée avant le pixel." },
      { title: 'Design system', text: "Tokens dark mode, palette analytique (vert/rouge contextuels)." },
      { title: 'Composants', text: "Table virtualisée, charts D3, modales, command palette." },
      { title: 'Intégration data', text: "API REST + WebSocket. Cache TanStack Query, refetch optimisé." },
      { title: 'QA & livraison', text: "Tests de charge sur 50k lignes, recettes utilisateurs." },
    ],
    testimonial: {
      quote: "Notre dashboard tourne à 60 FPS même avec 50 000 lignes. Le design est devenu un argument commercial à part entière. Les démos client se convertissent mieux.",
      name: 'Léa Moreau',
      role: 'Co-fondatrice — Volta SaaS',
      c1: '#06B6D4', c2: '#22D3EE',
    },
    faq: [
      { q: "Vous gérez aussi le back-end ?", a: "Oui dans ce cas — API REST en Node + Postgres, WebSocket pour le live. Hébergé chez eux." },
      { q: "Export Excel / CSV ?", a: "Inclus. Export PDF pour les rapports clients aussi (avec branding)." },
      { q: "Combien ça a coûté ?", a: "Sur devis (web app custom). Projet ~6800€ tout compris." },
    ],
  },
  rosa: {
    eyebrow: 'Projet · 04',
    title: 'Maison Rosa',
    sub: "Portfolio d'une architecte d'intérieur. Galerie immersive, scroll horizontal, photographies en grand. Le portfolio est devenu son meilleur commercial.",
    client: 'Rosa Martinez',
    sector: 'Architecture intérieure',
    duration: '9 jours',
    delivery: 'Avril 2025',
    colors: ['#F59E0B', '#EC4899'],
    tags: ['HTML', 'GSAP', 'Lenis', 'Cloudinary', 'Netlify'],
    stats: [
      { value: '11', label: 'clients en 3 mois' },
      { value: '+340%', label: 'demandes contact' },
      { value: '1m42', label: 'temps moyen' },
      { value: '9j', label: 'délai livraison' },
    ],
    features: [
      { icon: '◇', title: 'Scroll horizontal', text: "La home se déroule latéralement, comme un livre d'architecture." },
      { icon: '◈', title: 'Galerie pleine page', text: "Photos en 100% écran, captions discrètes. L'œuvre parle." },
      { icon: '◉', title: 'Page projet narrative', text: "Texte + image en alternance. Le récit du chantier, du brief à la livraison." },
      { icon: '◎', title: 'Formulaire contact', text: "Pas de pop-up agressive. Juste un mail bien placé en bas de chaque projet." },
    ],
    steps: [
      { title: 'Audit photo', text: "Rosa avait 200+ photos. On a sélectionné les 60 plus parlantes." },
      { title: 'Storytelling', text: "Pour chaque projet, on a écrit l'histoire. Pas une description — un récit." },
      { title: 'Maquettes', text: "Direction éditoriale chaud + neutre. Beaucoup de blanc autour des photos." },
      { title: 'Intégration', text: "HTML statique, GSAP pour le scroll horizontal, Cloudinary pour les images." },
      { title: 'Mise en ligne', text: "Netlify, domaine maison-rosa.fr, formulaire qui envoie en direct sur son mail." },
    ],
    testimonial: {
      quote: "L'équipe d'DBY a compris l'âme de mon métier en un seul appel. Le portfolio est devenu mon meilleur commercial — 11 nouveaux clients en 3 mois.",
      name: 'Rosa Martinez',
      role: 'Architecte — Maison Rosa',
      c1: '#F59E0B', c2: '#EC4899',
    },
    faq: [
      { q: "Comment elle ajoute un nouveau projet ?", a: "Elle m'envoie photos + texte, je publie en moins d'1h. Pour cette taille, c'est plus simple qu'un CMS." },
      { q: "Pourquoi pas un CMS ?", a: "Pour un portfolio de 12 projets actualisés 4 fois par an, un CMS ajoute de la complexité sans valeur." },
      { q: "Combien ça a coûté ?", a: "Forfait Essentiel (490€) + animations custom + retouches photo. Total : 890€." },
    ],
  },
  boreal: {
    eyebrow: 'Projet · 05',
    title: 'Café Boréal',
    sub: "Site d'un café-restaurant : menu interactif, réservation Resy intégrée, géolocalisation, SEO local. Top 3 sur Google en 90 jours.",
    client: 'Café Boréal',
    sector: 'Restauration',
    duration: '11 jours',
    delivery: 'Mars 2025',
    colors: ['#10B981', '#06B6D4'],
    tags: ['Astro', 'Sanity CMS', 'Resy API', 'Google Maps', 'Schema.org'],
    stats: [
      { value: 'Top 3', label: 'Google "café Lyon 2"' },
      { value: '+74%', label: 'trafic 90 jours' },
      { value: '42%', label: 'réservations directes' },
      { value: '11j', label: 'délai livraison' },
    ],
    features: [
      { icon: '◐', title: 'Menu interactif', text: "Plats avec photos, allergènes, prix. Filtres végétarien, sans gluten. Mis à jour par le chef." },
      { icon: '⏱', title: 'Réservation live', text: "Widget Resy intégré. Le client réserve sans quitter le site." },
      { icon: '⊞', title: 'SEO local', text: "Schema.org Restaurant, fiche Google Business, mots-clés géolocalisés." },
      { icon: '⌒', title: 'Images optimisées', text: "Photos HD du chef en lazyload. Pas un kilo-octet de trop." },
    ],
    steps: [
      { title: 'Shooting photo', text: "Demi-journée de shoot des plats et de la salle. Coordonné par nous." },
      { title: 'Menu en Sanity', text: "Plats structurés, prix, allergènes. Le chef édite en autonomie." },
      { title: 'Design', text: "Look chaleureux, typographie éditoriale, palette terre + cuivre." },
      { title: 'Astro intégration', text: "SSG ultra rapide. Chaque page < 0.8s à charger." },
      { title: 'SEO local', text: "Optimisation Google Business + schémas + maillage interne." },
    ],
    testimonial: {
      quote: "On était invisibles sur Google. Trois mois plus tard, on est top 3 sur 12 requêtes business. ROI : monstrueux. La salle ne désemplit plus le soir.",
      name: 'Hugo Pelletier',
      role: 'Gérant — Café Boréal',
      c1: '#10B981', c2: '#06B6D4',
    },
    faq: [
      { q: "Pourquoi Astro et pas WordPress ?", a: "Astro génère du HTML statique : 10× plus rapide que WP, plus sécurisé, hébergement gratuit. WP n'a aucun intérêt pour ce besoin." },
      { q: "Et si le chef veut changer le menu en pleine soirée ?", a: "Il édite Sanity sur son tel, le site est mis à jour en 30 secondes. Aucun dev requis." },
      { q: "Combien ça a coûté ?", a: "Pro (1290€) + shooting photo + SEO premium. Total : 2190€." },
    ],
  },
  orbit: {
    eyebrow: 'Projet · 06',
    title: 'Orbit Music',
    sub: "Landing d'un artiste électro. Expérience 3D Three.js audio-réactive, scroll cinématique. Une carte de visite qui marque.",
    client: 'Théo Renard',
    sector: 'Musique électro',
    duration: '12 jours',
    delivery: 'Décembre 2024',
    colors: ['#7C3AED', '#F472B6'],
    tags: ['Three.js', 'Web Audio API', 'GSAP', 'Shaders GLSL', 'Vercel'],
    stats: [
      { value: '+517%', label: 'écoutes Spotify' },
      { value: '1m12', label: 'temps moyen' },
      { value: '60', label: 'FPS desktop' },
      { value: '12j', label: 'délai livraison' },
    ],
    features: [
      { icon: '♫', title: 'Audio-réactif', text: "Visuel 3D pulse en rythme avec un extrait de track. Web Audio API + shader." },
      { icon: '◐', title: 'Scène 3D', text: "Sphère iridescente custom, post-processing, lights orbitales. 100% code, pas de modèle." },
      { icon: '⊕', title: 'Liens streaming', text: "Spotify, Apple Music, SoundCloud, Bandcamp. Bouton smart vers le service par défaut." },
      { icon: '✉', title: 'Mailing list', text: "Inscription newsletter via ConvertKit. Théo a déjà 2400 abonnés." },
    ],
    steps: [
      { title: 'Concept', text: "Trois moodboards : néon, brutaliste, organique. Choix : organique iridescent." },
      { title: 'Prototype 3D', text: "Premier rendu Three.js, validation de l'animation et de la forme." },
      { title: 'Audio-shader', text: "Branchement Web Audio sur les uniforms du shader. Le bass déforme la sphère." },
      { title: 'Intégration', text: "Page unique, sections au scroll, transitions GSAP." },
      { title: 'Mise en ligne', text: "Domaine orbit-music.fr, Vercel, analytics Plausible." },
    ],
    testimonial: {
      quote: "Les visiteurs s'arrêtent sur la home rien que pour jouer avec la 3D. On est passés de 22s à 1m12s de temps moyen. Mes écoutes Spotify ont fait +500% en un mois.",
      name: 'Théo Renard',
      role: 'Directeur — Orbit Music',
      c1: '#7C3AED', c2: '#F472B6',
    },
    faq: [
      { q: "L'audio démarre tout seul ?", a: "Non — un bouton 'play' discret. Les navigateurs bloquent l'autoplay sonore (et c'est mieux comme ça)." },
      { q: "Tu peux faire la même chose pour un autre artiste ?", a: "Oui, mais on repart d'une direction visuelle adaptée à l'univers. Pas un template." },
      { q: "Combien ça a coûté ?", a: "Premium (2990€) + 3D custom audio-réactive. Total : 3490€." },
    ],
  },
};

const PLANS_DATA = {
  essentiel: {
    eyebrow: 'Forfait · Essentiel',
    title: 'Forfait Essentiel',
    sub: "Le bon départ. Site vitrine léger, propre, qui te place sur Google. Idéal pour artisans, indépendants, petits commerces.",
    price: '490',
    priceMeta: 'TTC · paiement en 2× (30/70)',
    colors: ['#10B981', '#06B6D4'],
    tags: ['1–3 pages', 'Responsive', 'SEO base', 'Livraison 7j'],
    stats: [
      { value: '7j', label: 'délai livraison' },
      { value: '1–3', label: 'pages incluses' },
      { value: '1 mois', label: 'support' },
      { value: '95+', label: 'Lighthouse' },
    ],
    inclus: [
      "Site vitrine de 1 à 3 pages (Accueil + Services + Contact)",
      "Design moderne, responsive mobile/tablette/desktop",
      "Formulaire de contact simple (envoi sur ton mail)",
      "SEO de base : balises, sitemap, robots.txt",
      "Mise en ligne sur Netlify ou Vercel (hébergement offert 1ère année)",
      "Nom de domaine inclus 1 an (.fr, .com, .be)",
      "1 mois de support après livraison",
      "Formation 30 min visio pour t'expliquer le site",
    ],
    exclus: [
      "Animations 3D ou WebGL custom",
      "Module e-commerce (option +990€)",
      "Blog / CMS (option +390€)",
      "Multilingue (option +290€)",
      "Plus de 3 pages (passer à Pro)",
    ],
    steps: [
      { title: 'Brief', text: "Appel de 30 min — objectifs, public cible, références." },
      { title: 'Devis signé', text: "Acompte 30% (147€), créneau bloqué." },
      { title: 'Maquettes', text: "1 ou 2 directions visuelles. Validation en 24h." },
      { title: 'Dev', text: "Intégration en 3-4 jours. Tu vois avancer chaque jour." },
      { title: 'Livraison', text: "Solde 70%, mise en ligne, formation. Tu es autonome." },
    ],
    testimonial: {
      quote: "Site livré en 5 jours, magnifique, à un prix imbattable. J'ai mes premiers clients via le site une semaine après.",
      name: 'Camille Bernard',
      role: 'Coach sportive indépendante',
      c1: '#10B981', c2: '#06B6D4',
    },
    faq: [
      { q: "Pour qui est ce forfait ?", a: "Artisans, indépendants, freelances, petits commerces qui veulent une présence pro sans budget énorme." },
      { q: "Tu peux ajouter une page plus tard ?", a: "Oui — 90€ par page supplémentaire après livraison." },
      { q: "Et si je veux un site plus ambitieux ?", a: "Passe sur le forfait Pro (1290€) — animations, SEO avancé, jusqu'à 8 pages." },
    ],
  },
  pro: {
    eyebrow: 'Forfait · Pro · ★ Populaire',
    title: 'Forfait Pro',
    sub: "Le meilleur ratio qualité/prix. Site complet, design custom, animations, SEO optimisé. Notre forfait le plus choisi (62% des projets).",
    price: '1 290',
    priceMeta: 'TTC · paiement en 2× (30/70)',
    colors: ['#7C3AED', '#06B6D4'],
    featured: true,
    tags: ['5–8 pages', 'Design custom', 'Animations GSAP', 'SEO+', '14j'],
    stats: [
      { value: '14j', label: 'délai livraison' },
      { value: '5–8', label: 'pages incluses' },
      { value: '3 mois', label: 'support' },
      { value: '98+', label: 'Lighthouse' },
    ],
    inclus: [
      "Site vitrine 5 à 8 pages (selon ton projet)",
      "Design 100% custom — pas de template",
      "Animations GSAP, scroll triggers, micro-interactions",
      "Optimisation SEO complète + Google Analytics ou Plausible",
      "Formulaire avancé (multi-étapes, captcha, anti-spam)",
      "Photos optimisées WebP, lazy-loading, Lighthouse 98+",
      "Mise en ligne premium (Vercel Pro/Cloudflare)",
      "Nom de domaine + mail pro configuré (Google Workspace ou Zoho)",
      "3 mois de support + formation 1h",
    ],
    exclus: [
      "Module e-commerce (option +990€)",
      "Animations 3D WebGL custom (option +890€)",
      "Plus de 8 pages (passer à Premium)",
      "App mobile native (hors scope)",
    ],
    steps: [
      { title: 'Brief approfondi', text: "Appel d'1h, audit concurrents, mots-clés ciblés." },
      { title: 'Devis signé', text: "Acompte 30% (387€), créneau bloqué." },
      { title: 'Moodboard + wireframes', text: "Direction visuelle validée avant les maquettes finales." },
      { title: 'Maquettes HD', text: "5–8 écrans en Figma, prototype cliquable." },
      { title: 'Dev', text: "10 jours d'intégration avec points d'étape tous les 3 jours." },
      { title: 'SEO + perf', text: "Optimisation finale, tests Lighthouse, recette." },
      { title: 'Livraison + formation', text: "Mise en ligne, formation 1h, doc d'utilisation." },
    ],
    testimonial: {
      quote: "Pour 1290€, on a un site qui rivalise avec des agences à 6000€. Le SEO marche fort, on remonte sur nos requêtes business.",
      name: 'Hugo Pelletier',
      role: 'Gérant — Café Boréal',
      c1: '#10B981', c2: '#06B6D4',
    },
    faq: [
      { q: "Pour qui est ce forfait ?", a: "PME, agences, restaurants, professions libérales qui veulent un vrai site qui convertit." },
      { q: "Les animations, je peux les enlever si je préfère sobre ?", a: "Bien sûr. Le design est custom — on l'adapte à ton ton de marque." },
      { q: "Et si j'ai besoin de plus que 8 pages ?", a: "Soit on passe sur Premium, soit on ajoute des pages à l'unité (130€/page)." },
    ],
  },
  premium: {
    eyebrow: 'Forfait · Premium',
    title: 'Forfait Premium',
    sub: "Le grand jeu. Site sur mesure illimité, 3D WebGL, multilingue, SEO avancé, accompagnement long terme. Pour les ambitieux qui veulent marquer.",
    price: '2 990',
    priceMeta: 'TTC · paiement en 3× (30/40/30)',
    colors: ['#EC4899', '#7C3AED'],
    tags: ['Illimité', '3D & WebGL', 'SEO avancé', 'Multilingue', '3–4 sem'],
    stats: [
      { value: '3–4 sem', label: 'délai livraison' },
      { value: '∞', label: 'pages' },
      { value: '6 mois', label: 'support' },
      { value: '99', label: 'Lighthouse' },
    ],
    inclus: [
      "Site sur mesure, pages illimitées",
      "Animations 3D & WebGL custom (Three.js, shaders GLSL)",
      "Design 100% unique avec direction artistique poussée",
      "SEO avancé : audit, mots-clés, schémas, maillage, Lighthouse 99+",
      "Multilingue jusqu'à 3 langues (FR, EN, +1)",
      "CMS Sanity ou Strapi configuré sur mesure",
      "Animations GSAP poussées + scroll cinématique",
      "Hébergement premium 1 an (Vercel Pro / Cloudflare Pro)",
      "Mail pro multi-comptes (Google Workspace)",
      "6 mois de support prioritaire + 2 sessions formation 1h",
      "Accès direct par WhatsApp pour fix express",
    ],
    exclus: [
      "Module e-commerce avancé (option +1490€)",
      "Plus de 3 langues (option +290€/langue)",
      "App mobile native (hors scope)",
    ],
    steps: [
      { title: 'Brief stratégique', text: "Demi-journée d'atelier : positionnement, parcours, objectifs business." },
      { title: 'Devis signé', text: "Acompte 30% (897€), créneau bloqué 4 semaines." },
      { title: 'Recherche & moodboard', text: "Benchmark international, 3 directions visuelles distinctes." },
      { title: 'Design system complet', text: "Composants, tokens, illustrations sur mesure si besoin." },
      { title: 'Wireframes + UX', text: "Toutes les pages structurées, micro-flow validés." },
      { title: 'Maquettes HD', text: "Figma complet, prototype cliquable, design ops documentés." },
      { title: 'Dev', text: "3 semaines d'intégration, démos hebdo, ajustements en continu." },
      { title: '3D & shaders', text: "Scènes Three.js custom, animations audio/scroll-réactives." },
      { title: 'SEO premium + perf', text: "Audit complet, schémas, vitals au vert, soumission Google." },
      { title: 'Livraison royale', text: "Mise en ligne, formation 2h, doc complète, suivi 6 mois." },
    ],
    testimonial: {
      quote: "Forfait Premium, et chaque euro est justifié. Le site est devenu notre meilleur commercial : +217% de temps sur page, +92% de demandes de devis. La 3D nous démarque dans notre secteur.",
      name: 'Sarah Lambert',
      role: 'Fondatrice — Nova Studio',
      c1: '#7C3AED', c2: '#EC4899',
    },
    faq: [
      { q: "Pour qui est ce forfait ?", a: "Marques ambitieuses, studios créatifs, scale-up, artistes établis. Ceux pour qui le site est un actif business." },
      { q: "Combien d'allers-retours design ?", a: "Illimité — on bosse jusqu'à ce que tu sois fier de l'envoyer à ta mère." },
      { q: "Et le délai de 3–4 semaines, c'est fiable ?", a: "Sur 47 projets, on a dépassé 2 fois — toujours pour cause d'ajouts client. Le délai dev pur reste tenu." },
    ],
  },
};

const modal = $('#detail-modal');
const modalContent = $('#modal-content');
const modalEyebrow = $('#modal-eyebrow');
const modalScroll = $('#modal-scroll');
const modalProgress = modal?.querySelector('.modal__progress span');
let lastFocused = null;

function buildModalHTML(data, type) {
  const c1 = data.colors?.[0] || '#7C3AED';
  const c2 = data.colors?.[1] || '#06B6D4';

  const tagsHTML = data.tags?.map(t => `<li>${t}</li>`).join('') || '';
  const statsHTML = data.stats?.map(s => `
    <div class="mb-stat">
      <span class="mb-stat__value">${s.value}</span>
      <span class="mb-stat__label">${s.label}</span>
    </div>
  `).join('') || '';
  const featuresHTML = data.features?.map(f => `
    <div class="mb-feature">
      <div class="mb-feature__icon">${f.icon}</div>
      <div class="mb-feature__title">${f.title}</div>
      <p>${f.text}</p>
    </div>
  `).join('') || '';
  const stepsHTML = data.steps?.map(s => `
    <div class="mb-step">
      <strong>${s.title}</strong>
      <span>${s.text}</span>
    </div>
  `).join('') || '';
  const faqHTML = data.faq?.map(f => `
    <details>
      <summary>${f.q}</summary>
      <p>${f.a}</p>
    </details>
  `).join('') || '';

  // Price section (plans only)
  const priceHTML = data.price ? `
    <div class="mb-price">
      <span class="mb-price__amount">${data.price}</span>
      <span class="mb-price__currency">€</span>
      <span class="mb-price__meta">${data.priceMeta || ''}</span>
    </div>
  ` : '';

  // Plans: inclus / exclus
  const compareHTML = data.inclus ? `
    <div class="mb-block">
      <span class="mb-block__num">02 / Ce qui est inclus</span>
      <h3 class="mb-block__title">Détail des livrables.</h3>
      <p class="mb-block__sub">Tout ce qui est dans le prix — et ce qui demande une option.</p>
      <div class="mb-compare">
        <div class="mb-compare__col">
          <h4>✓ Inclus dans le forfait</h4>
          <ul>${data.inclus.map(i => `<li>${i}</li>`).join('')}</ul>
        </div>
        <div class="mb-compare__col mb-compare__col--off">
          <h4>— Non inclus (options possibles)</h4>
          <ul>${data.exclus.map(i => `<li>${i}</li>`).join('')}</ul>
        </div>
      </div>
    </div>
  ` : '';

  // Projects: client meta
  const metaHTML = data.client ? `
    <div class="mb-block">
      <span class="mb-block__num">02 / Contexte projet</span>
      <h3 class="mb-block__title">Le contexte.</h3>
      <p class="mb-block__sub">Qui, quoi, quand. Le décor avant de plonger dans le détail.</p>
      <div class="mb-grid">
        <div class="mb-feature">
          <div class="mb-feature__icon">◐</div>
          <div class="mb-feature__title">Client</div>
          <p>${data.client}</p>
        </div>
        <div class="mb-feature">
          <div class="mb-feature__icon">✦</div>
          <div class="mb-feature__title">Secteur</div>
          <p>${data.sector}</p>
        </div>
        <div class="mb-feature">
          <div class="mb-feature__icon">⏱</div>
          <div class="mb-feature__title">Durée</div>
          <p>${data.duration}</p>
        </div>
        <div class="mb-feature">
          <div class="mb-feature__icon">⇲</div>
          <div class="mb-feature__title">Livré</div>
          <p>${data.delivery}</p>
        </div>
      </div>
    </div>
  ` : '';

  // Live preview (only for services & projects)
  const previewHTML = type !== 'plan' ? `
    <div class="mb-block">
      <span class="mb-block__num">04 / Aperçu interactif</span>
      <h3 class="mb-block__title">À quoi ça ressemble.</h3>
      <p class="mb-block__sub">Une démo animée du rendu — bouge ta souris dessus pour interagir.</p>
      <div class="mb-preview">
        <div class="mb-preview__device">
          <div class="mb-preview__bar"><span></span><span></span><span></span></div>
          <div class="mb-preview__screen">
            <div class="ph lg"></div>
            <div class="ph md"></div>
            <div class="ph sm"></div>
            <div class="ph-row"><div></div><div></div><div></div></div>
          </div>
        </div>
      </div>
    </div>
  ` : '';

  return `
    <section class="mb-hero" style="--mc1:${c1};--mc2:${c2}">
      <div class="mb-hero__bg"></div>
      <div class="mb-hero__noise"></div>
      <span class="mb-hero__eyebrow">${data.eyebrow}</span>
      <h2 class="mb-hero__title">${data.title}</h2>
      <p class="mb-hero__sub">${data.sub}</p>
      ${priceHTML}
      <ul class="mb-hero__tags">${tagsHTML}</ul>
    </section>

    <div class="mb-block">
      <span class="mb-block__num">01 / Chiffres clés</span>
      <h3 class="mb-block__title">En bref.</h3>
      <p class="mb-block__sub">Les chiffres qui résument ${type === 'project' ? 'le projet' : type === 'plan' ? 'le forfait' : 'le service'}.</p>
      <div class="mb-stats">${statsHTML}</div>
    </div>

    ${metaHTML}
    ${compareHTML}

    ${featuresHTML ? `
    <div class="mb-block">
      <span class="mb-block__num">03 / Détail</span>
      <h3 class="mb-block__title">Ce qu'on fait précisément.</h3>
      <p class="mb-block__sub">Chaque pièce du puzzle, expliquée.</p>
      <div class="mb-grid">${featuresHTML}</div>
    </div>` : ''}

    ${previewHTML}

    ${stepsHTML ? `
    <div class="mb-block">
      <span class="mb-block__num">05 / Process</span>
      <h3 class="mb-block__title">Comment ${type === 'project' ? "on l'a fait" : 'ça se passe'}.</h3>
      <p class="mb-block__sub">Étapes claires, jalons visibles, rien sous le tapis.</p>
      <div class="mb-steps">${stepsHTML}</div>
    </div>` : ''}

    ${data.testimonial ? `
    <div class="mb-block">
      <span class="mb-block__num">06 / Témoignage</span>
      <h3 class="mb-block__title">Le client en parle.</h3>
      <div class="mb-testimonial">
        <p>« ${data.testimonial.quote} »</p>
        <div class="mb-testimonial__author">
          <div class="testimonial__avatar" style="--c1:${data.testimonial.c1};--c2:${data.testimonial.c2}">${data.testimonial.name.charAt(0)}</div>
          <div>
            <strong style="font-family:var(--font-display);font-weight:600;display:block">${data.testimonial.name}</strong>
            <span style="font-family:var(--font-mono);font-size:.75rem;color:var(--text-mute)">${data.testimonial.role}</span>
          </div>
        </div>
      </div>
    </div>` : ''}

    ${faqHTML ? `
    <div class="mb-block">
      <span class="mb-block__num">07 / FAQ</span>
      <h3 class="mb-block__title">Les questions qui reviennent.</h3>
      <div class="mb-faq">${faqHTML}</div>
    </div>` : ''}

    <div class="mb-cta">
      <h3>${type === 'project' ? 'Un projet similaire en tête ?' : type === 'plan' ? 'Prêt à lancer ' + data.title.toLowerCase() + ' ?' : 'On commence ' + data.title.toLowerCase() + ' ?'}</h3>
      <p>${type === 'project' ? "Décris-nous ton idée, on revient sous 24h avec une proposition." : "Réservons un créneau de 20 min pour cadrer ton projet — sans engagement."}</p>
      <div class="mb-cta__row">
        <a href="#contact" class="btn btn--primary" data-close>
          <span class="btn__inner">Démarrer le projet
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </span>
        </a>
        <a href="mailto:yadevweb@gmail.com" class="btn btn--ghost">
          <span class="btn__inner">Envoyer un mail</span>
        </a>
      </div>
    </div>
  `;
}

function openModal(data, type, eyebrowText) {
  if (!modal || !data) return;
  modalEyebrow.textContent = eyebrowText || data.eyebrow || 'Détail';
  modalContent.innerHTML = buildModalHTML(data, type);
  if (window.i18nApply) window.i18nApply();
  lastFocused = document.activeElement;
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  if (lenis) lenis.stop();
  modalScroll.scrollTop = 0;
  if (modalProgress) modalProgress.style.width = '0%';
  // Focus the close button for a11y
  setTimeout(() => modal.querySelector('.modal__close')?.focus(), 100);

  // Animate stat values
  modal.querySelectorAll('.mb-stat').forEach((s, i) => {
    gsap.from(s, { opacity: 0, y: 20, duration: .6, delay: .25 + i * 0.06, ease: 'expo.out' });
  });
  // Animate feature cards
  modal.querySelectorAll('.mb-feature, .mb-step, .mb-list li').forEach((s, i) => {
    gsap.from(s, { opacity: 0, y: 14, duration: .55, delay: .15 + i * 0.04, ease: 'expo.out' });
  });
}

function closeModal() {
  if (!modal || !modal.classList.contains('is-open')) return;
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  if (lenis) lenis.start();
  setTimeout(() => {
    modalContent.innerHTML = '';
    lastFocused?.focus?.();
  }, 650);
}

// Navigate to dedicated pages on card click
$$('[data-service]').forEach(card => {
  card.addEventListener('click', e => {
    e.preventDefault();
    window.location.href = `services/${card.dataset.service}.html`;
  });
});

$$('[data-project]').forEach(card => {
  card.addEventListener('click', e => {
    e.preventDefault();
    window.location.href = `projets/${card.dataset.project}.html`;
  });
});

$$('[data-plan-trigger]').forEach(btn => {
  btn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    window.location.href = `tarifs/${btn.dataset.planTrigger}.html`;
  });
});

$$('[data-plan]').forEach(plan => {
  plan.style.cursor = 'pointer';
  plan.addEventListener('click', e => {
    if (e.target.closest('[data-plan-trigger]')) return;
    window.location.href = `tarifs/${plan.dataset.plan}.html`;
  });
});

// Close interactions
modal?.addEventListener('click', e => {
  if (e.target.closest('[data-close]')) {
    const isAnchor = e.target.closest('a[href^="#"]');
    if (isAnchor) {
      // Let anchor scroll fire — close after
      closeModal();
      setTimeout(() => {
        const href = isAnchor.getAttribute('href');
        const target = document.querySelector(href);
        if (target) {
          if (lenis) lenis.scrollTo(target, { offset: -20, duration: 1.4 });
          else target.scrollIntoView({ behavior: 'smooth' });
        }
      }, 700);
      e.preventDefault();
    } else {
      closeModal();
    }
  }
});

// ESC to close
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
});

// Modal scroll progress
modalScroll?.addEventListener('scroll', () => {
  if (!modalProgress) return;
  const max = modalScroll.scrollHeight - modalScroll.clientHeight;
  const p = max > 0 ? modalScroll.scrollTop / max : 0;
  modalProgress.style.width = `${p * 100}%`;
});

/* ============================================================
   15. CLEAN UP ScrollTrigger refresh after load
============================================================ */
window.addEventListener('load', () => {
  ScrollTrigger.refresh();
});

/* ============================================================
   16. EASTER EGG — console
============================================================ */
console.log(
  '%c <dby/> ',
  'background: linear-gradient(90deg, #7C3AED, #06B6D4); color: white; padding: 6px 12px; font-family: monospace; border-radius: 4px; font-size: 14px;'
);
console.log('%c Site conçu et codé à la main. yadevweb@gmail.com', 'color: #A1A1AA; font-family: monospace');

}); /* end ready() */

/* ============================================================
   METRICS / CHARTS — standalone, hors de ready()
   Utilise uniquement des APIs natives (Canvas, IntersectionObserver,
   requestAnimationFrame). Aucune dépendance à GSAP / Lenis.
============================================================ */
document.addEventListener('DOMContentLoaded', function () {

  /* ── Helpers ── */
  function ease(p) { return 1 - Math.pow(1 - p, 3); }

  function animate(ms, fn) {
    var t0 = performance.now();
    function step(now) {
      var p = Math.min((now - t0) / ms, 1);
      fn(ease(p));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function io(el, cb, threshold) {
    if (!el) return;
    var fired = false;
    new IntersectionObserver(function (entries) {
      if (fired || !entries[0].isIntersecting) return;
      fired = true;
      cb();
    }, { threshold: threshold || 0.2 }).observe(el);
  }

  /* ── Canvas helper: HiDPI aware ── */
  function ctx2d(canvas, w, h) {
    var dpr = window.devicePixelRatio || 1;
    canvas.width  = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width  = w + 'px';
    canvas.style.height = h + 'px';
    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    return ctx;
  }

  /* ════════════════════════════════════════════
     1.  GRAPHIQUE TRAFIC  (courbe + aire)
  ════════════════════════════════════════════ */
  var lineCanvas = document.getElementById('mc-line-canvas');
  var trafficCard = document.querySelector('.mc-traffic');

  if (lineCanvas && trafficCard) {
    var DATA   = [8, 14, 22, 35, 51, 70, 92, 115, 140, 162, 178, 190];
    var LABELS = ['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Aoû','Sep','Oct','Nov','Déc'];
    var H = 160, PL = 4, PR = 4, PT = 14, PB = 4;
    var chartReady = false;

    function pts(W) {
      var cW = W - PL - PR, cH = H - PT - PB, max = 190;
      return DATA.map(function (v, i) {
        return {
          x: PL + (i / (DATA.length - 1)) * cW,
          y: PT + (1 - v / max) * cH,
          label: LABELS[i],
          val: '+' + Math.round(v / max * 180) + '%'
        };
      });
    }

    function drawLine(progress) {
      var W = lineCanvas.parentElement.clientWidth || 500;
      var ctx = ctx2d(lineCanvas, W, H);
      var all = pts(W);
      var n   = Math.max(2, Math.round(progress * (all.length - 1)) + 1);
      var vis = all.slice(0, n);

      ctx.clearRect(0, 0, W, H);

      /* grille horizontale */
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth   = 1;
      [0, 0.33, 0.66, 1].forEach(function (t) {
        var y = PT + t * (H - PT - PB);
        ctx.beginPath(); ctx.moveTo(PL, y); ctx.lineTo(W - PR, y); ctx.stroke();
      });

      /* chemin courbe */
      function path(arr) {
        ctx.beginPath();
        ctx.moveTo(arr[0].x, arr[0].y);
        for (var i = 1; i < arr.length; i++) {
          var cx = (arr[i-1].x + arr[i].x) / 2;
          ctx.bezierCurveTo(cx, arr[i-1].y, cx, arr[i].y, arr[i].x, arr[i].y);
        }
      }

      /* aire dégradée */
      var gA = ctx.createLinearGradient(0, PT, 0, H - PB);
      gA.addColorStop(0, 'rgba(124,58,237,0.30)');
      gA.addColorStop(1, 'rgba(6,182,212,0.02)');
      path(vis);
      ctx.lineTo(vis[vis.length-1].x, H - PB);
      ctx.lineTo(vis[0].x, H - PB);
      ctx.closePath();
      ctx.fillStyle = gA;
      ctx.fill();

      /* ligne lumineuse */
      var gL = ctx.createLinearGradient(PL, 0, W - PR, 0);
      gL.addColorStop(0,   '#7C3AED');
      gL.addColorStop(0.5, '#EC4899');
      gL.addColorStop(1,   '#06B6D4');
      ctx.save();
      ctx.shadowColor = '#7C3AED'; ctx.shadowBlur = 14;
      path(vis);
      ctx.strokeStyle = gL; ctx.lineWidth = 3;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      /* points */
      vis.forEach(function (p) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#7C3AED';
        ctx.shadowColor = '#7C3AED'; ctx.shadowBlur = 10;
        ctx.fill(); ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill();
      });

      /* label dernier point */
      var last = vis[vis.length - 1];
      ctx.font = '700 11px Inter, sans-serif';
      ctx.fillStyle = '#a78bfa';
      ctx.textAlign = 'center';
      ctx.fillText(last.val, last.x, last.y - 14);
    }

    /* tooltip */
    var tooltip = document.getElementById('mc-tooltip');
    var ttM = tooltip && tooltip.querySelector('.mc-tt__month');
    var ttV = tooltip && tooltip.querySelector('.mc-tt__val');

    lineCanvas.addEventListener('mousemove', function (e) {
      if (!tooltip || !chartReady) return;
      var rect = lineCanvas.getBoundingClientRect();
      var mx = e.clientX - rect.left, my = e.clientY - rect.top;
      var W  = lineCanvas.parentElement.clientWidth || 500;
      var hit = null;
      pts(W).forEach(function (p) { if (Math.hypot(mx - p.x, my - p.y) < 18) hit = p; });
      if (hit) {
        ttM.textContent = hit.label; ttV.textContent = hit.val;
        tooltip.style.left = e.clientX + 'px'; tooltip.style.top = e.clientY + 'px';
        tooltip.classList.add('is-visible');
      } else {
        tooltip.classList.remove('is-visible');
      }
    });
    lineCanvas.addEventListener('mouseleave', function () {
      tooltip && tooltip.classList.remove('is-visible');
    });

    /* dessin initial (invisible) puis animation au scroll */
    drawLine(0);
    io(trafficCard, function () {
      animate(2200, function (p) { drawLine(p); });
      chartReady = true;
    }, 0.15);

    window.addEventListener('resize', function () {
      if (chartReady) drawLine(1);
    });
  }

  /* ════════════════════════════════════════════
     2.  RINGS LIGHTHOUSE  (canvas donut)
  ════════════════════════════════════════════ */
  var lighthouseCard = document.querySelector('.mc-lighthouse');

  function drawRing(canvas, score, progress, c1, c2) {
    if (!canvas) return;
    var SZ = canvas.parentElement ? canvas.parentElement.offsetWidth || 110 : 110;
    if (SZ < 50) SZ = 110;
    var cx = SZ / 2, cy = SZ / 2;
    var R  = SZ * 0.37, lw = SZ * 0.13;
    var ctx = ctx2d(canvas, SZ, SZ);
    var shown = Math.round(score * progress);

    ctx.clearRect(0, 0, SZ, SZ);

    /* piste grise */
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth   = lw;
    ctx.stroke();

    /* arc coloré */
    if (progress > 0.001) {
      var start = -Math.PI / 2;
      var end   =  start + 2 * Math.PI * (score / 100) * progress;
      var g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      g.addColorStop(0, c1); g.addColorStop(1, c2);
      ctx.save();
      ctx.shadowColor = c1; ctx.shadowBlur = SZ * 0.17;
      ctx.beginPath(); ctx.arc(cx, cy, R, start, end);
      ctx.strokeStyle = g; ctx.lineWidth = lw; ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    /* chiffre au centre */
    ctx.font         = 'bold ' + Math.round(SZ * 0.195) + 'px Inter, sans-serif';
    ctx.fillStyle    = shown > 0 ? '#ffffff' : 'rgba(255,255,255,0.25)';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shown, cx, cy);
  }

  function resetRings() {
    document.querySelectorAll('.mc-ring-item').forEach(function (item) {
      drawRing(item.querySelector('.mc-ring-canvas'),
        parseInt(item.dataset.score) || 0, 0,
        item.dataset.c1 || '#7C3AED', item.dataset.c2 || '#06B6D4');
    });
  }

  function playRings() {
    document.querySelectorAll('.mc-ring-item').forEach(function (item, i) {
      var score = parseInt(item.dataset.score) || 0;
      var cv = item.querySelector('.mc-ring-canvas');
      var c1 = item.dataset.c1 || '#7C3AED';
      var c2 = item.dataset.c2 || '#06B6D4';
      setTimeout(function () {
        animate(1800, function (p) { drawRing(cv, score, p, c1, c2); });
      }, i * 200);
    });
  }

  resetRings();
  io(lighthouseCard, playRings, 0.2);
  lighthouseCard && lighthouseCard.addEventListener('click', function () {
    resetRings(); playRings();
  });

  window.addEventListener('resize', function () {
    document.querySelectorAll('.mc-ring-item').forEach(function (item) {
      drawRing(item.querySelector('.mc-ring-canvas'),
        parseInt(item.dataset.score) || 0, 1,
        item.dataset.c1 || '#7C3AED', item.dataset.c2 || '#06B6D4');
    });
  });

  /* ════════════════════════════════════════════
     3.  BARRES AVANT / APRÈS
  ════════════════════════════════════════════ */
  var baCard = document.querySelector('.mc-before-after');

  function resetBars() {
    if (!baCard) return;
    baCard.querySelectorAll('.mc-bar-fill').forEach(function (f) { f.style.width = '0%'; });
  }

  function playBars() {
    if (!baCard) return;
    baCard.querySelectorAll('.mc-bar-fill').forEach(function (fill, i) {
      var target = parseFloat(fill.dataset.pct) || 0;
      setTimeout(function () {
        animate(1100, function (p) { fill.style.width = (p * target).toFixed(1) + '%'; });
      }, i * 80);
    });
  }

  resetBars();
  io(baCard, playBars, 0.15);

});
