/* Konnector Tech — "The site walk" scroll-tour engine (three.js r128) */
{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const STILL = /still/.test(location.search), FLY = /fly/.test(location.search); // test hooks: no smoothing; drones and planes held in view
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- camera keyframes: section, anchor point, camera position, look target ---------- */
const K = [
  { s: 'top',      at: 0.00, pos: [0, 2.4, 42],     look: [0, 7.4, 0], m: { pos: [0, 2.2, 30], look: [0, 8.6, 0] } },
  { s: 'top',      at: 0.55, pos: [0, 3.6, 17],     look: [0, 5.4, -8] },
  { s: 'top',      at: 0.96, pos: [0, 3.4, -3],     look: [0, 2.4, -28] },
  { s: 'gap',      at: 0.50, pos: [1.0, 1.8, -19.5], look: [-3.6, 1.5, -31] },
  { s: 'promise',  at: 0.50, pos: [-1.0, 1.8, -53.5], look: [3.6, 1.8, -65] },
  { s: 'discover', at: 0.50, pos: [1.0, 1.75, -88],   look: [-3.6, 1.2, -99] },
  { s: 'plan',     at: 0.50, pos: [-1.0, 1.75, -122], look: [3.6, 1.3, -133] },
  { s: 'build',    at: 0.30, pos: [2.4, 3.6, -162], look: [-4.5, 2.2, -177] },
  { s: 'build',    at: 0.76, pos: [2.2, 3.2, -171.5], look: [-5.5, 2.8, -180] },
  { s: 'accept',   at: 0.50, pos: [-1.0, 1.75, -204], look: [3.6, 1.4, -215] },
  { s: 'handover', at: 0.50, pos: [1.0, 1.9, -237],   look: [-3.4, 2.4, -249] },
  { s: 'serve',    at: 0.50, pos: [1.0, 2.0, -271],   look: [-3.4, 2.4, -283] },
  { s: 'mark',     at: 0.30, pos: [-4, 22, -290],   look: [-9, 0, -327], m: { pos: [0, 26, -292], look: [0, 0, -327] } },
  { s: 'mark',     at: 0.80, pos: [-9, 60, -296],   look: [-12.5, 0, -334], m: { pos: [0, 74, -318], look: [0, 0, -324.5] } },
  { s: 'contact',  at: 0.50, pos: [1.6, 2.4, -361],   look: [-4, 3.4, -374] },
];
/* lighting arc, one mood per keyframe: sky top, horizon, fog, sun colour, sun power, sun height, night 0..1, fog density */
const M = [
  ['#0c121d', '#3d4656', '#2f3746', '#b9c3d6', 0.55, 0.14, 0.82, 0.0050],
  ['#121a28', '#4a5466', '#3a4353', '#c6cfdd', 0.65, 0.16, 0.72, 0.0060],
  ['#263249', '#7f8898', '#6b7484', '#ffe0c4', 0.95, 0.22, 0.42, 0.0070],
  ['#5a6d88', '#aab2bd', '#9aa2ad', '#fff1e2', 1.25, 0.36, 0.06, 0.0068],
  ['#6f8cb0', '#c9d1db', '#b9c1cc', '#fff6ec', 1.55, 0.60, 0.00, 0.0046],
  ['#6f8cb0', '#c9d1db', '#b9c1cc', '#fff6ec', 1.6, 0.66, 0.00, 0.0045],
  ['#7493b8', '#ced6df', '#bec6d0', '#fff8f0', 1.65, 0.78, 0.00, 0.0044],
  ['#7796bb', '#d3dae2', '#c3cbd4', '#ffffff', 1.7, 0.88, 0.00, 0.0042],
  ['#7796bb', '#d3dae2', '#c3cbd4', '#ffffff', 1.7, 0.86, 0.00, 0.0042],
  ['#5d7596', '#c8b59d', '#b3a797', '#ffd9ad', 1.45, 0.30, 0.06, 0.0060],
  ['#232d45', '#8c7264', '#5a5357', '#ffb488', 0.95, 0.08, 0.5, 0.0068],
  ['#101829', '#384565', '#29334c', '#91a6d8', 0.30, 0.06, 0.82, 0.0062],
  ['#050811', '#111a2a', '#0c1320', '#7f93c4', 0.18, 0.10, 1.00, 0.0036],
  ['#04070f', '#0f1727', '#0b111d', '#7f93c4', 0.16, 0.10, 1.00, 0.0028],
  ['#1c2537', '#8890a3', '#6b7485', '#ffd2b4', 0.75, 0.12, 0.45, 0.0080],
];
const GATES = [ // stage, keyframe(s) of its stop, gate z
  { name: 'Discover', k0: 5, k1: 5, z: -108 },
  { name: 'Plan', k0: 6, k1: 6, z: -142 },
  { name: 'Build & integrate', k0: 7, k1: 8, z: -198 },
  { name: 'Test & accept', k0: 9, k1: 9, z: -224 },
  { name: 'Hand over', k0: 10, k1: 10, z: -258 },
];

/* ---------- scroll → travel (works with or without 3D) ---------- */
let anchors = [], target = 0, travel = 0, goTo = {};
function measure() {
  const vh = innerHeight;
  let prev = -1e9;
  anchors = K.map(k => {
    const el = document.getElementById(k.s), r = el.getBoundingClientRect();
    let y = r.top + scrollY + r.height * k.at - vh * 0.5;
    y = Math.max(y, prev + 40, k === K[0] ? 0 : -1e9);
    prev = y; return y;
  });
  anchors[0] = Math.min(anchors[0], 0);
  goTo = {};
  K.forEach((k, i) => { if (goTo[k.s] === undefined || Math.abs(k.at - 0.5) < Math.abs(K[goTo[k.s]].at - 0.5)) goTo[k.s] = i; });
  goTo.top = 0;
}
function scrollTravel() {
  const y = scrollY;
  if (y <= anchors[0]) return 0;
  for (let i = 0; i < anchors.length - 1; i++) {
    if (y < anchors[i + 1]) return i + (y - anchors[i]) / (anchors[i + 1] - anchors[i]);
  }
  return anchors.length - 1;
}
measure(); addEventListener('resize', () => { measure(); });
window.__walk = { anchors: () => anchors.slice(), travel: () => travel };
addEventListener('load', measure);

/* ---------- UI: nav, menu, copy, record, wayfinder ---------- */
const nav = $('#nav'), menuBtn = $('#menuBtn');
function toggleMenu(open) {
  nav.classList.toggle('open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  if (open) nav.querySelector('a').focus({ preventScroll: true });
}
menuBtn.addEventListener('click', () => toggleMenu(!nav.classList.contains('open')));
addEventListener('keydown', e => {
  if (e.key === 'Escape' && nav.classList.contains('open')) {
    toggleMenu(false);
    menuBtn.focus();
  }
});
function visit(id, smooth = false) {
  const section = document.getElementById(id)?.closest('.beat');
  if (!section) return;
  measure();
  window.scrollTo({ top: Math.max(0, anchors[goTo[section.id]]), behavior: smooth && !RM ? 'smooth' : 'instant' });
}
// WebKit's default keyboard mode skips links without an explicit tab stop.
$$('[data-go]').forEach(a => { a.tabIndex = 0; });
$$('[data-go], .skip').forEach(a => a.addEventListener('click', e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const compact = nav.classList.contains('open');
  toggleMenu(false);
  if (location.hash !== a.hash) history.pushState(null, '', a.hash);
  visit(a.hash.slice(1), true);
  if (compact) menuBtn.focus({ preventScroll: true });
  if (a.classList.contains('skip')) {
    const section = $('#gap');
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
  }
}));
function restoreSection() {
  if (location.hash) visit(location.hash.slice(1));
}
addEventListener('load', restoreSection);
addEventListener('hashchange', restoreSection);
addEventListener('popstate', () => {
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  toggleMenu(false);
  requestAnimationFrame(() => visit(location.hash.slice(1) || 'top'));
});

const rec = $('#record'), recNow = $('#recNow'), recLis = $$('#record li'), keeps = $$('#record .keeps span');
const cards = $$('.beat').map(sec => ({ sec, card: sec.querySelector('.card') }));
const navLinks = $$('nav.main a');
const ticks = $$('#ticks li');
const wayTxt = $('#wayTxt'), wayDot = $('#way'), bar = $('#bar');
let lastScene = '', lastNow = '';
function moodAt(t) {
  const i = clamp(Math.floor(t), 0, M.length - 1), j = Math.min(i + 1, M.length - 1), f = clamp(t - i, 0, 1);
  return { a: M[i], b: M[j], f };
}
function ui(t) {
  const vh = innerHeight, max = document.documentElement.scrollHeight - vh;
  bar.style.width = (100 * scrollY / Math.max(1, max)) + '%';
  wayDot.style.setProperty('--w', (t / (K.length - 1)).toFixed(4));
  // scene theme
  const m = moodAt(t), night = lerp(m.a[6], m.b[6], m.f);
  const scene = (window.__filmCover || night > 0.5) ? 'night' : 'day'; // the clips are all dusk and night, so cards take the night palette over them
  if (scene !== lastScene) { document.documentElement.dataset.scene = scene; lastScene = scene; }
  // card fades & current section
  let cur = null;
  for (const { sec, card } of cards) {
    const r = sec.getBoundingClientRect();
    const o = clamp(Math.min((vh * 0.92 - r.top) / (vh * 0.35), (r.bottom - vh * 0.1) / (vh * 0.4)), 0, 1);
    card.style.setProperty('--o', (sec.id === 'top' ? 1 - sstep(0.2, 0.75, t) : o).toFixed(3));
    if (r.top < vh * 0.5 && r.bottom > vh * 0.5) cur = sec;
  }
  if (cur) {
    if (wayTxt.textContent !== cur.dataset.zone) wayTxt.textContent = cur.dataset.zone;
    const navId = { gap: 'gap', promise: 'promise', discover: 'discover', plan: 'discover', build: 'discover', accept: 'discover', handover: 'discover', serve: 'serve', mark: 'mark', contact: 'contact' }[cur.id];
    navLinks.forEach(a => a.setAttribute('aria-current', a.dataset.go === navId));
  }
  // delivery record
  rec.classList.toggle('off', t < 2.35 || t > 12.2 && t < 13.6);
  const fresh = t >= 13.6;
  let signed = 0, now = '';
  GATES.forEach((g, i) => {
    const li = recLis[i];
    let st = 'Up next', cls = '';
    if (!fresh) {
      if (t > g.k1 + 0.45) { st = 'Signed off'; cls = 'done'; signed++; }
      else if (t > g.k0 - 0.55) { st = 'In progress'; cls = 'now'; now = `Stage ${i + 1} / 5 · ${g.name}`; }
    }
    li.className = cls; li.querySelector('em').textContent = st;
  });
  if (fresh) now = 'Your project · Stage 1 next';
  else if (!now) now = signed === 5 ? 'All five stages signed off' : signed ? `Stage ${signed} / 5 signed off` : 'Walk to begin';
  if (now !== lastNow) { recNow.textContent = now; lastNow = now; }
  rec.querySelector('h3').firstChild.textContent = fresh ? 'Delivery record · Your project' : 'Delivery record · Example';
  keeps[0].classList.toggle('ok', !fresh && signed >= 3);
  keeps[1].classList.toggle('ok', !fresh && signed >= 3);
  keeps[2].classList.toggle('ok', !fresh && signed >= 4);
  const ap = clamp(0.5 + (t - 9) * 0.5, 0, 1);
  ticks.forEach((li, i) => li.classList.toggle('on', ap > 0.3 + i * 0.06));
}

/* ---------- 3D ---------- */
const canvas = $('#stage');
let renderer = null;
const rootClasses = document.documentElement.classList;
if (!window.__film) rootClasses.add('show-3d');
// Keep navigation and progress live without building a second entrance scene.
// Start WebGL only if a section actually needs the fallback.
function filmFrame() {
  travel = target = scrollTravel();
  ui(travel);
  if (rootClasses.contains('show-3d') && !rootClasses.contains('no3d')) {
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      start().catch(() => { rootClasses.add('no3d'); filmFrame(); });
      return;
    } catch {
      rootClasses.add('no3d');
    }
  }
  requestAnimationFrame(filmFrame);
}
filmFrame();

async function start() {
  const fontsReady = Promise.race([
    Promise.all([
      document.fonts.load('900 64px "Big Shoulders Display"'),
      document.fonts.load('800 64px "Big Shoulders Display"'),
      document.fonts.load('500 32px "JetBrains Mono"'),
    ]),
    new Promise(r => setTimeout(r, 3500)),
  ]).catch(() => {});
  await fontsReady;

  const T = THREE;
  const DPR = Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.6 : 1.75);
  renderer.setPixelRatio(DPR);
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(50, 1, 0.1, 1400);
  scene.fog = new T.FogExp2(0x4a5465, 0.008);

  /* environment light probe (soft studio gradient) */
  {
    const envScene = new T.Scene();
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 256;
    const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.45, '#b9c2cf'); gr.addColorStop(0.55, '#5d6573'); gr.addColorStop(1, '#22262d');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
    const tex = new T.CanvasTexture(cv);
    envScene.add(new T.Mesh(new T.SphereGeometry(10, 32, 16), new T.MeshBasicMaterial({ map: tex, side: T.BackSide })));
    const pm = new T.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.02).texture;
    pm.dispose();
  }

  /* lights */
  const hemi = new T.HemisphereLight(0xdfe7f2, 0x3a3f47, 0.6); scene.add(hemi);
  const sun = new T.DirectionalLight(0xffffff, 2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 220 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  /* ---------- kit: shared materials and helpers (also handed to the diorama module) ---------- */
  const std = (o) => new T.MeshStandardMaterial(o);
  const mat = {
    concrete: std({ color: 0xb4b9c0, roughness: 0.92, metalness: 0 }),
    graphite: std({ color: 0x1a1f27, roughness: 0.6, metalness: 0.25, envMapIntensity: 0.8 }),
    steel: std({ color: 0x8a929c, roughness: 0.32, metalness: 0.85, envMapIntensity: 1.1 }),
    paper: std({ color: 0xeef1f6, roughness: 0.8, metalness: 0 }),
    glass: std({ color: 0xa9c4d8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.25, depthWrite: false, envMapIntensity: 1.4 }),
    cyanLine: new T.MeshBasicMaterial({ color: 0x00c2ff, toneMapped: false }),
    cyanGlow: new T.MeshBasicMaterial({ color: 0x00c2ff, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }),
    cyanSoft: std({ color: 0x0a4f66, emissive: 0x00c2ff, emissiveIntensity: 0.6, roughness: 0.4 }),
    window: new T.MeshBasicMaterial({ color: 0xffe9c4, toneMapped: false }),
  };
  const DISP = '"Big Shoulders Display", "Arial Narrow", sans-serif';
  const MONO = '"JetBrains Mono", monospace';
  function label(text, o = {}) {
    const w = o.w || 2, h = o.h || 0.5;
    const ppm = Math.min(256, 2048 / Math.max(w, h));
    const cv = document.createElement('canvas');
    cv.width = Math.max(8, Math.round(w * ppm)); cv.height = Math.max(8, Math.round(h * ppm));
    const g = cv.getContext('2d');
    if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, cv.width, cv.height); }
    let px = cv.height * (o.mono ? 0.5 : 0.78);
    const weight = o.mono ? '500' : (o.weight || '800');
    const fam = o.mono ? MONO : DISP;
    const set = () => g.font = o.font ? o.font.replace('{size}', px) : `${weight} ${px}px ${fam}`;
    set();
    const pad = cv.height * (o.bg ? 0.18 : 0.02);
    const tw = g.measureText(text).width;
    if (tw > cv.width - pad * 2) { px *= (cv.width - pad * 2) / tw; set(); }
    g.fillStyle = o.color || '#0b1220';
    g.textBaseline = 'middle';
    const al = o.align || 'left';
    g.textAlign = al;
    const x = al === 'center' ? cv.width / 2 : al === 'right' ? cv.width - pad : pad;
    if (o.mono && o.tracking !== 0) { try { g.letterSpacing = (px * 0.06) + 'px'; } catch (_) {} }
    g.fillText(o.upper === false ? text : text.toUpperCase(), x, cv.height * 0.54);
    const tex = new T.CanvasTexture(cv); tex.encoding = T.sRGBEncoding; tex.anisotropy = 4;
    const m = new T.MeshBasicMaterial({ map: tex, transparent: !o.bg, depthWrite: !!o.bg, toneMapped: o.toneMapped !== undefined ? o.toneMapped : true });
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), m);
    mesh.userData.isLabel = true;
    return mesh;
  }
  function tube(points, r, m) {
    return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points, false, 'catmullrom', 0.1), Math.max(16, points.length * 10), r, 10, false), m);
  }
  function person(color) {
    const m = color !== undefined ? std({ color, roughness: 0.7 }) : mat.graphite;
    const g = new T.Group();
    const legs = new T.Mesh(new T.CylinderGeometry(0.16, 0.12, 0.86, 10), m); legs.position.y = 0.43;
    const body = new T.Mesh(new T.CylinderGeometry(0.17, 0.2, 0.62, 10), m); body.position.y = 1.17;
    const head = new T.Mesh(new T.SphereGeometry(0.12, 14, 10), m); head.position.y = 1.62;
    g.add(legs, body, head); return g;
  }
  const kit = { mat, label, tube, person, THREE: T };

  /* ---------- sky dome ---------- */
  const skyU = { top: { value: new T.Color() }, hor: { value: new T.Color() }, night: { value: 0 }, sunDir: { value: new T.Vector3() }, sunCol: { value: new T.Color() } };
  const sky = new T.Mesh(new T.SphereGeometry(1000, 32, 16), new T.ShaderMaterial({
    uniforms: skyU, side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 top,hor,sunCol,sunDir; uniform float night; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){ float y = clamp(vD.y,0.,1.);
        vec3 c = mix(hor, top, pow(y, .55));
        c = mix(c, hor*.55, smoothstep(0.,-.25,vD.y));
        float s = max(dot(vD, normalize(sunDir)),0.);
        c += sunCol * (pow(s,12.)*.25 + pow(s,400.)*.9) * (1.-night*.8);
        vec3 q = floor(vD*420.); float st = step(.9975, h(q)) * smoothstep(.05,.4,y) * night;
        c += vec3(.85,.9,1.)*st;
        gl_FragColor = vec4(c,1.); }`,
  }));
  sky.renderOrder = -10; scene.add(sky); sky.frustumCulled = false;

  /* ---------- ground ---------- */
  {
    const cv = document.createElement('canvas'); cv.width = cv.height = 512;
    const g = cv.getContext('2d');
    g.fillStyle = '#a7acb3'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '40,45,55'},${Math.random() * 0.05})`; const s = Math.random() * 3 + 1; g.fillRect(Math.random() * 512, Math.random() * 512, s, s); }
    for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) { g.fillStyle = `rgba(30,35,45,${0.02 + Math.random() * 0.05})`; g.fillRect(c * 256 + 2, r * 256 + 2, 252, 252); }
    g.strokeStyle = 'rgba(40,46,58,.55)'; g.lineWidth = 2;
    for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * 256, 0); g.lineTo(i * 256, 512); g.stroke(); g.beginPath(); g.moveTo(0, i * 256); g.lineTo(512, i * 256); g.stroke(); }
    const tex = new T.CanvasTexture(cv); tex.encoding = T.sRGBEncoding; tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(220 / 8, 640 / 8); tex.anisotropy = 8;
    const floor = new T.Mesh(new T.PlaneGeometry(220, 640), std({ map: tex, roughness: 0.9, metalness: 0, envMapIntensity: 0.6 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -200); floor.receiveShadow = true;
    scene.add(floor);
    const far = new T.Mesh(new T.PlaneGeometry(3000, 3000), std({ color: 0x7d838c, roughness: 1 }));
    far.rotation.x = -Math.PI / 2; far.position.y = -0.4; scene.add(far);
  }

  /* ---------- glowing ribbon (route line, logo glyph) ---------- */
  const fogU = { fogC: { value: new T.Color() }, fogD: { value: 0.008 } };
  const ribbons = [];
  function ribbon(pts, width, { halo = false, dim = 0.18, y = 0.025, pulse = true, offset = 0, straight = false } = {}) {
    const curve = straight ? new T.LineCurve3(pts[0], pts[pts.length - 1]) : new T.CatmullRomCurve3(pts, false, 'centripetal');
    const n = Math.max(40, Math.round(curve.getLength() * 2));
    const P = curve.getSpacedPoints(n), L = curve.getLength();
    const pos = [], along = [], side = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len, p = P[i];
      for (const s of [-1, 1]) { pos.push(p.x + nx * s * width / 2, y + (halo ? 0.003 : 0), p.z + nz * s * width / 2); along.push(offset + L * i / n); side.push(s); }
      if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('along', new T.Float32BufferAttribute(along, 1));
    geo.setAttribute('side', new T.Float32BufferAttribute(side, 1));
    geo.setIndex(idx);
    const u = { head: { value: 0 }, time: { value: 0 }, dim: { value: dim }, gain: { value: 1 }, pulse: { value: pulse ? 1 : 0 }, ...fogU };
    const m = new T.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: halo ? T.AdditiveBlending : T.NormalBlending,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: `attribute float along; attribute float side; varying float vA; varying float vS; varying float vZ;
        void main(){ vA = along; vS = side; vec4 mv = modelViewMatrix*vec4(position,1.); vZ = -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float head,time,dim,gain,pulse,fogD; uniform vec3 fogC; varying float vA; varying float vS; varying float vZ;
        void main(){
          float lit = mix(dim, 1., smoothstep(head+1.5, head-1.5, vA));
          float p = pulse * exp(-pow(mod(vA - time*16., 46.) - 23., 2.) * .02) * step(vA, head);
          float a; vec3 c = vec3(0., .76, 1.);
          ${halo ? 'a = pow(1. - abs(vS), 2.2) * .55;' : 'a = smoothstep(1., .55, abs(vS));'}
          c = mix(c, vec3(.75,.95,1.), p*.6);
          float f = 1. - exp(-pow(vZ*fogD, 2.));
          a *= (lit + p*.8) * gain * (1. - f*.85);
          gl_FragColor = vec4(c, a); }`,
    });
    const mesh = new T.Mesh(geo, m); mesh.renderOrder = 2; mesh.frustumCulled = false;
    ribbons.push(u);
    return { mesh, u, L };
  }

  /* route: straight plan, then the line bends around a scope change and still arrives */
  const routePts = [[0, 14], [0, -60], [0, -150], [0.3, -160], [3.1, -167.5], [3.0, -173], [-1.7, -181.5], [-0.2, -189], [0, -196], [0, -260], [0, -313.6]]
    .map(([x, z]) => new T.Vector3(x, 0, z));
  const route = ribbon(routePts, 0.2, {});
  const routeHalo = ribbon(routePts, 1.3, { halo: true, pulse: true });
  scene.add(route.mesh, routeHalo.mesh);
  const routeCurve = new T.CatmullRomCurve3(routePts, false, 'centripetal');
  function routeXAt(z) { // sample x on route for a given z
    let best = 0, bd = 1e9;
    for (let i = 0; i <= 200; i++) { const p = routeCurve.getPoint(i / 200); const d = Math.abs(p.z - z); if (d < bd) { bd = d; best = p.x; } }
    return best;
  }
  const routeTable = []; for (let z = 14; z >= -314; z -= 1) routeTable.push(routeXAt(z));
  const rx = z => { const i = clamp(Math.round(14 - z), 0, routeTable.length - 1); return routeTable[i]; };
  const alongAtZ = z => clamp(14 - z, 0, route.L);

  /* scope-change block the line bends around */
  {
    const b = new T.Mesh(new T.BoxGeometry(2.0, 0.9, 1.8), mat.graphite); b.position.set(-0.5, 0.45, -170.5); b.castShadow = b.receiveShadow = true; scene.add(b);
    const l = label('Scope change', { w: 1.8, h: 0.34, color: '#e9eef5' }); l.position.set(-0.5, 0.6, -169.58); scene.add(l);
    const l2 = label('Change request · approved', { w: 1.8, h: 0.16, mono: true, color: '#9fb0c4' }); l2.position.set(-0.5, 0.3, -169.58); scene.add(l2);
  }

  /* ---------- giant letters + logo gateway ---------- */
  const letters = [], LB = { x0: -42, x1: 50 };
  let letterFace = null, nameGlow = null;
  if (window.KFONT) {
    const font = new T.Font(window.KFONT);
    const lm = std({ color: 0x151a22, roughness: 0.55, metalness: 0.35, envMapIntensity: 0.9, fog: false }); // no haze: the name stays crisp even from far back on phones
    // the name reads like a lit sign: pale faces, graphite sides, faces glow brighter as night falls
    letterFace = std({ color: 0xe6ebf2, roughness: 0.5, metalness: 0.1, emissive: 0xe6ebf2, emissiveIntensity: 0.3, fog: false });
    const lmats = [letterFace, lm];
    const make = (txt, anchorX, alignRight) => {
      let x = anchorX;
      const chars = alignRight ? [...txt].reverse() : [...txt];
      for (const ch of chars) {
        const g = new T.TextGeometry(ch, { font, size: 15, height: 3.4, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.08, bevelSegments: 2 });
        g.computeBoundingBox();
        const bb = g.boundingBox, w = bb.max.x - bb.min.x;
        const mesh = new T.Mesh(g, lmats); mesh.castShadow = mesh.receiveShadow = true;
        const left = alignRight ? x - w : x;
        mesh.position.set(left - bb.min.x, 0, -3.6);
        x = alignRight ? x - w - 0.9 : x + w + 0.9;
        mesh.userData.base = 0; letters.push(mesh); scene.add(mesh);
      }
    };
    make('KONN', -8.2, true);
    make('ECTOR', 8.2, false);
    // the full name's width, so the entrance camera can always frame all of it
    const bb = new T.Box3(); letters.forEach(m => { m.updateMatrixWorld(); bb.expandByObject(m); });
    LB.x0 = bb.min.x; LB.x1 = bb.max.x;
    // a soft cyan wash behind the word lifts it off the night sky
    nameGlow = new T.Mesh(new T.PlaneGeometry((LB.x1 - LB.x0) * 1.3, 40), new T.MeshBasicMaterial({ map: glowTex(), color: 0x6fd3ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    nameGlow.position.set((LB.x0 + LB.x1) / 2, 7.5, -12); nameGlow.renderOrder = -1; scene.add(nameGlow);
    if (!RM) letters.forEach(m => { m.position.y = -16; });
  }
  // the logo as the walk-through gate (same geometry as the brand mark)
  const logoNodes = [];
  {
    const s = 0.22, baseY = 1.55, zP = 1.2;
    const P = (x, y) => new T.Vector3((x - 35) * s, baseY + (51 - y) * s, zP);
    const white = std({ color: 0xf2f5f9, roughness: 0.35, metalness: 0.2, envMapIntensity: 1 });
    const paths = [
      [[31.5, 14.5], [13.5, 45.5]],
      [[38.5, 14.5], [43, 22], [37, 33], [56.5, 45.5]],
      [[16.5, 51], [28, 51], [31, 47], [35, 51], [53.5, 51]],
    ];
    const g = new T.Group();
    for (const p of paths) {
      for (let i = 0; i < p.length - 1; i++) {
        const a = P(...p[i]), b = P(...p[i + 1]);
        const len = a.distanceTo(b);
        const seg = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, len, 18), white);
        seg.position.copy(a).add(b).multiplyScalar(0.5);
        seg.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        seg.castShadow = true; g.add(seg);
        const j = new T.Mesh(new T.SphereGeometry(0.42, 18, 12), white); j.position.copy(b); g.add(j);
        if (i === 0) { const j0 = j.clone(); j0.position.copy(a); g.add(j0); }
      }
    }
    for (const [x, y] of [[35, 9], [10, 51], [60, 51]]) {
      const ring = new T.Mesh(new T.TorusGeometry(6.5 * s, 0.42, 18, 48), mat.cyanSoft.clone());
      ring.position.copy(P(x, y)); ring.castShadow = true; g.add(ring);
      const halo = new T.Mesh(new T.CircleGeometry(6.5 * s * 2.2, 40), new T.MeshBasicMaterial({ map: glowTex(), color: 0x00c2ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.8 }));
      halo.position.copy(P(x, y)).add(new T.Vector3(0, 0, 0.05)); g.add(halo);
      logoNodes.push({ ring, halo });
    }
    scene.add(g);
  }
  function glowTex() {
    if (glowTex.t) return glowTex.t;
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return (glowTex.t = new T.CanvasTexture(cv));
  }

  /* ---------- floor words (anamorphic: stretched along the walk) ---------- */
  const floorWords = [
    ['The gap', -22, 1.2], ['What we bring', -56, -1.2], ['Discover', -90, 1.2], ['Plan', -124, -1.2],
    ['Build', -151, 1.0], ['Test & accept', -206, -1.2], ['Hand over', -240, 1.2], ['Who we serve', -274, 1.2],
  ];
  const floorWordMats = [];
  for (const [t, z, x] of floorWords) {
    const l = label(t, { w: 9, h: 1.4, color: '#20262f', align: 'center' });
    l.material.opacity = 0.5; l.material.depthWrite = false; floorWordMats.push(l.material);
    l.rotation.x = -Math.PI / 2; l.scale.set(1, 2.6, 1);
    l.position.set(x * 0 + rx(z) + (x > 0 ? 3.4 : -3.4), 0.012, z); l.renderOrder = 1; scene.add(l);
  }

  /* ---------- the five stage gates (A-frames echoing the mark) ---------- */
  const gateObjs = [];
  GATES.forEach((gd, i) => {
    const g = new T.Group(); g.position.set(rx(gd.z), 0, gd.z);
    const legL = new T.Mesh(new T.BoxGeometry(0.5, 10.3, 0.6), mat.graphite);
    legL.position.set(-2.35, 4.6, 0); legL.rotation.z = -Math.atan2(4.6, 9.2) * 1; g.add(legL);
    const legR = legL.clone(); legR.position.x = 2.35; legR.rotation.z = -legL.rotation.z; g.add(legR);
    const bar = new T.Mesh(new T.BoxGeometry(6.4, 0.32, 0.4), mat.graphite); bar.position.set(0, 4.4, 0); g.add(bar);
    const sign = label(`Stage 0${i + 1} · ${gd.name}`, { w: 4.6, h: 0.58, bg: '#eef1f6', color: '#0b1220', align: 'center' });
    sign.position.set(0, 3.75, 0.32); g.add(sign);
    const node = new T.Mesh(new T.TorusGeometry(0.62, 0.15, 14, 36), mat.steel.clone()); node.position.set(0, 9.35, 0); g.add(node);
    const nodeGlow = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0x00c2ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0 }));
    nodeGlow.scale.set(4, 4, 1); nodeGlow.position.copy(node.position); g.add(nodeGlow);
    // barrier arm: lifts when the stage is signed off
    const post = new T.Mesh(new T.BoxGeometry(0.4, 1.1, 0.4), mat.graphite); post.position.set(-3.7, 0.55, 0.9); g.add(post);
    const pivot = new T.Group(); pivot.position.set(-3.7, 1.05, 0.9); g.add(pivot);
    const armTexCv = document.createElement('canvas'); armTexCv.width = 256; armTexCv.height = 8;
    const ac = armTexCv.getContext('2d'); for (let k = 0; k < 8; k++) { ac.fillStyle = k % 2 ? '#1a1f27' : '#eef1f6'; ac.fillRect(k * 32, 0, 32, 8); }
    const armTex = new T.CanvasTexture(armTexCv); armTex.encoding = T.sRGBEncoding;
    const arm = new T.Mesh(new T.BoxGeometry(7.2, 0.14, 0.14), std({ map: armTex, roughness: 0.6 })); arm.position.x = 3.6; pivot.add(arm);
    const tip = new T.Mesh(new T.SphereGeometry(0.12, 12, 8), mat.cyanLine); tip.position.x = 7.2; pivot.add(tip);
    g.traverse(o => { if (o.isMesh && !o.userData.isLabel) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    gateObjs.push({ pivot, node, nodeGlow, gd });
  });

  /* ---------- site lights along the walk (instanced) ---------- */
  const lampZ = []; for (let z = -6; z > -312; z -= 12) lampZ.push(z);
  const lampN = lampZ.length * 2;
  const poles = new T.InstancedMesh(new T.CylinderGeometry(0.05, 0.07, 4.4, 8).translate(0, 2.2, 0), mat.steel, lampN);
  const headsMat = new T.MeshBasicMaterial({ color: 0x9aa4b1, toneMapped: false });
  const heads = new T.InstancedMesh(new T.BoxGeometry(0.16, 0.5, 0.16).translate(0, 4.6, 0), headsMat, lampN);
  const glowPos = [];
  const dm = new T.Object3D(); let li = 0;
  for (const z of lampZ) for (const sd of [-1, 1]) {
    const x = rx(z) + sd * 5.4; dm.position.set(x, 0, z); dm.updateMatrix();
    poles.setMatrixAt(li, dm.matrix); heads.setMatrixAt(li, dm.matrix); li++;
    glowPos.push(x, 4.6, z);
  }
  poles.castShadow = true; scene.add(poles, heads);
  const lampGlowGeo = new T.BufferGeometry(); lampGlowGeo.setAttribute('position', new T.Float32BufferAttribute(glowPos, 3));
  const lampGlowMat = new T.PointsMaterial({ map: glowTex(), color: 0xbfeeff, size: 3.4, sizeAttenuation: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0 });
  scene.add(new T.Points(lampGlowGeo, lampGlowMat));

  /* ---------- site hoarding (fence panels) ---------- */
  {
    const fz = []; for (let z = -12; z > -300; z -= 3.2) fz.push(z);
    const panelGeo = new T.BoxGeometry(3.0, 2.2, 0.08).translate(0, 1.1, 0);
    const fence = new T.InstancedMesh(panelGeo, std({ color: 0xdfe3e9, roughness: 0.85 }), fz.length * 2);
    let k = 0;
    for (const z of fz) for (const sd of [-1, 1]) { dm.position.set(sd * 18.5, 0, z); dm.rotation.y = Math.PI / 2; dm.updateMatrix(); fence.setMatrixAt(k++, dm.matrix); }
    dm.rotation.set(0, 0, 0);
    fence.receiveShadow = true; scene.add(fence);
  }

  /* ---------- tower cranes ---------- */
  const latticeTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
    g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.strokeRect(2, 2, 60, 60);
    g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
    const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; return t;
  })();
  const latticeMat = (rx_, ry_) => { const t = latticeTex.clone(); t.needsUpdate = true; t.repeat.set(rx_, ry_); return std({ color: 0x2a313b, alphaMap: t, alphaTest: 0.5, transparent: false, side: T.DoubleSide, roughness: 0.7, metalness: 0.3 }); };
  const cranes = [];
  const craneSpecs = [[-44, -26, 44, 36, 0.6], [46, -112, 52, 42, -1.8], [-50, -196, 50, 40, 2.4], [42, -272, 46, 38, -0.7], [-34, -330, 40, 34, 1.2]];
  const craneLights = [];
  for (const [x, z, h, jl, a0] of craneSpecs) {
    const c = new T.Group(); c.position.set(x, 0, z);
    const mast = new T.Mesh(new T.BoxGeometry(1.8, h, 1.8), latticeMat(1, h / 1.8)); mast.position.y = h / 2; c.add(mast);
    const jibG = new T.Group(); jibG.position.y = h; c.add(jibG);
    const jib = new T.Mesh(new T.BoxGeometry(jl, 1.4, 1.4), latticeMat(jl / 1.4, 1)); jib.position.x = jl / 2 - 2; jibG.add(jib);
    const cj = new T.Mesh(new T.BoxGeometry(12, 1, 1.6), latticeMat(12, 1)); cj.position.x = -8; jibG.add(cj);
    const cw = new T.Mesh(new T.BoxGeometry(2.6, 2.4, 2), mat.concrete); cw.position.set(-12.5, -1.2, 0); jibG.add(cw);
    const cab = new T.Mesh(new T.BoxGeometry(2.2, 2, 2.2), mat.paper); cab.position.set(1.6, -1.6, 0); jibG.add(cab);
    const peak = new T.Mesh(new T.ConeGeometry(1.3, 6, 4), latticeMat(2, 3)); peak.position.y = 3.6; peak.rotation.y = Math.PI / 4; jibG.add(peak);
    const cable = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, h * 0.55, 4), mat.graphite); cable.position.set(jl * 0.55, -h * 0.275, 0); jibG.add(cable);
    const hook = new T.Mesh(new T.BoxGeometry(0.6, 0.8, 0.6), mat.cyanSoft); hook.position.set(jl * 0.55, -h * 0.55, 0); jibG.add(hook);
    const load = new T.Mesh(new T.BoxGeometry(3.2, 1.6, 2.2), cranes.length % 2 ? mat.concrete : mat.steel); load.position.y = -1.4; hook.add(load);
    const trolley = new T.Mesh(new T.BoxGeometry(1.4, 0.5, 1.6), mat.graphite); jibG.add(trolley);
    const beacon = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0 }));
    beacon.position.y = 6.8; beacon.scale.set(3, 3, 1); jibG.add(beacon); craneLights.push(beacon);
    c.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(c); cranes.push({ jibG, a0, cable, hook, trolley, h, jl });
  }

  /* ---------- city skyline beyond the site ---------- */
  const skyline = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const g = cv.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 124; y += 8) for (let x = 3; x < 61; x += 7) if (Math.random() < 0.42) { g.fillStyle = `rgba(255,${200 + Math.random() * 40 | 0},${150 + Math.random() * 60 | 0},${0.5 + Math.random() * 0.5})`; g.fillRect(x, y, 4, 4); }
    const t = new T.CanvasTexture(cv); t.encoding = T.sRGBEncoding;
    const n = 170, m = std({ color: 0x3a4250, roughness: 0.9, emissive: 0xffe2b5, emissiveMap: t, emissiveIntensity: 0 });
    const im = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), m, n);
    for (let i = 0; i < n; i++) {
      const sd = i % 2 ? 1 : -1, h = 16 + Math.random() ** 1.6 * 90;
      dm.position.set(sd * (95 + Math.random() * 230), 0, 120 - Math.random() * 640);
      dm.scale.set(10 + Math.random() * 22, h, 10 + Math.random() * 22); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix);
    }
    dm.scale.set(1, 1, 1);
    scene.add(im); return m;
  })();

  /* ---------- drifting dust ---------- */
  const dustU = { camPos: { value: new T.Vector3() }, night: { value: 0 }, time: { value: 0 } };
  {
    const n = innerWidth < 700 ? 500 : 900, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = Math.random() * 60; p[i * 3 + 1] = Math.random() * 14; p[i * 3 + 2] = Math.random() * 60; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
    const pts = new T.Points(g, new T.ShaderMaterial({
      uniforms: dustU, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `uniform vec3 camPos; uniform float time; varying float vF;
        void main(){ vec3 p = position + vec3(sin(time*.11+position.y)*1.5, sin(time*.07+position.x)*.6, time*.25);
          p.xz = mod(p.xz - camPos.xz + 30., 60.) - 30. + camPos.xz; p.y = mod(p.y + camPos.y*.2, 14.);
          vec4 mv = modelViewMatrix*vec4(p,1.); vF = clamp(1. - (-mv.z)/45., 0., 1.);
          gl_PointSize = 70. / -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float night; varying float vF;
        void main(){ float d = length(gl_PointCoord-.5); float a = smoothstep(.5,.0,d)*vF;
          vec3 c = mix(vec3(.55,.6,.66), vec3(.55,.9,1.), night); gl_FragColor = vec4(c, a*mix(.18,.55,night)); }`,
    }));
    pts.frustumCulled = false; scene.add(pts);
  }

  /* ---------- the guide: a node of light that leads the walk ---------- */
  const guide = new T.Group();
  guide.add(new T.Mesh(new T.SphereGeometry(0.14, 20, 14), mat.cyanLine));
  const guideGlow = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0x00c2ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.9 }));
  guideGlow.scale.set(1.6, 1.6, 1); guide.add(guideGlow);
  const guideRing = new T.Mesh(new T.RingGeometry(0.26, 0.31, 40), new T.MeshBasicMaterial({ color: 0x00c2ff, transparent: true, opacity: 0.6, toneMapped: false, depthWrite: false }));
  guideRing.rotation.x = -Math.PI / 2; guideRing.position.y = -0.36;
  guide.add(guideRing); scene.add(guide);

  /* ---------- the mark laid on the ground: revealed from above ---------- */
  const glyph = { parts: [], nodes: [] };
  {
    const s = 0.8, cz = -330;
    const P = (x, y) => new T.Vector3((x - 35) * s, 0, cz + (y - 30) * s);
    const paths = [
      [[13.5, 45.5], [31.5, 14.5]],                              // the plan: straight
      [[38.5, 14.5], [43, 22], [37, 33], [56.5, 45.5]],          // the real world: bends
      [[53.5, 51], [35, 51], [31, 47], [28, 51], [16.5, 51]],    // handover: the base
    ];
    for (const p of paths) {
      // sharpen corners: densify straight segments
      let off = 0; const segs = [];
      for (let i = 0; i < p.length - 1; i++) {
        const a = P(...p[i]), bb = P(...p[i + 1]), dir = bb.clone().sub(a).normalize();
        const a2 = a.clone().addScaledVector(dir, -0.5), b2 = bb.clone().addScaledVector(dir, 0.5);
        const core = ribbon([a2, b2], 1.1, { dim: 0.06, y: 0.03, pulse: false, offset: off, straight: true });
        const halo = ribbon([a2, b2], 5.5, { halo: true, dim: 0.0, y: 0.035 + i * 0.002, pulse: false, offset: off, straight: true });
        scene.add(core.mesh, halo.mesh); segs.push({ core, halo }); off += core.L;
      }
      glyph.parts.push({ segs, L: off });
    }
    for (const [x, y] of [[35, 9], [10, 51], [60, 51]]) {
      const r = new T.Mesh(new T.RingGeometry(6.5 * s - 0.55, 6.5 * s + 0.55, 64), new T.MeshBasicMaterial({ color: 0x00c2ff, transparent: true, opacity: 0.1, toneMapped: false, depthWrite: false }));
      r.rotation.x = -Math.PI / 2; r.position.copy(P(x, y)); r.position.y = 0.04; scene.add(r); glyph.nodes.push(r);
    }
    const words = [['The plan', 13, 28, -0.95], ['The real world', 57, 26, 0.6], ['Handover', 35, 57, 0]];
    for (const [t, x, y, rot] of words) {
      const l = label(t, { w: 16, h: 2.6, color: '#bfefff', align: 'center', toneMapped: false });
      l.rotation.x = -Math.PI / 2; l.rotation.z = rot; l.position.copy(P(x, y)); l.position.y = 0.05; l.material.opacity = 0; scene.add(l);
      glyph.nodes.push(l);
    }
  }

  /* ---------- dioramas from the designer's module ---------- */
  const dioramas = [];
  const PLACE = [
    { k: 'gap', x: -8.2, z: -31, ry: 0.5, kf: 3 },
    { k: 'office', x: 8.2, z: -65, ry: -0.5, kf: 4 },
    { k: 'mobilize', x: -8.2, z: -99, ry: 0.5, kf: 5 },
    { k: 'plan', x: 8.2, z: -133, ry: -0.5, kf: 6 },
    { k: 'execute', x: -9.8, z: -177, ry: 0.42, kf: 7.5 },
    { k: 'accept', x: 8.2, z: -215, ry: -0.5, kf: 9 },
    { k: 'transition', x: -8.2, z: -249, ry: 0.5, kf: 10 },
    { k: 'serve', x: -8.2, z: -283, ry: 0.5, kf: 11 },
    { k: 'nextlot', x: -5, z: -374, ry: 0.3, kf: 14 },
  ];
  let factories = null;
  try { factories = window.KDioramas ? window.KDioramas(T, kit) : null; } catch (e) { console.warn('dioramas', e); }
  for (const pl of PLACE) {
    let d = null;
    try { d = factories && factories[pl.k] ? factories[pl.k]() : null; } catch (e) { console.warn('diorama ' + pl.k, e); }
    if (!d) { // simple placeholder plinth
      const g = new T.Group(); const b = new T.Mesh(new T.BoxGeometry(8, 0.6, 8), mat.concrete); b.position.y = 0.3; g.add(b);
      d = { group: g, update() {} };
    }
    d.group.position.set(pl.x, 0, pl.z); d.group.rotation.y = pl.ry;
    if (pl.k !== 'execute' && pl.k !== 'office') (d.group.userData.captions || []).forEach(c => c.visible = false);
    d.group.traverse(o => { if (o.isMesh && !o.userData.isLabel && !(o.material && (o.material.transparent || o.material.isMeshBasicMaterial))) { o.castShadow = true; o.receiveShadow = true; } });
    // plinth halo on the floor (ties each exhibit to the line)
    scene.add(d.group); dioramas.push({ d, pl });
    // a short branch of the line from the route to the exhibit
    const from = new T.Vector3(rx(pl.z + 6), 0, pl.z + 6), to = new T.Vector3(pl.x * 0.45, 0, pl.z + 3);
    if (pl.k !== 'nextlot' && pl.k !== 'gap') {
      const br = ribbon([from, from.clone().lerp(to, 0.5).add(new T.Vector3(0, 0, -0.5)), to], 0.12, { dim: 0.12, pulse: false, y: 0.045 });
      br.branchZ = pl.z + 6; scene.add(br.mesh); dioramas[dioramas.length - 1].branch = br;
    }
  }

  /* ---------- site activity: crews at work, drones, planes ---------- */
  const activity = (() => {
    const phone = innerWidth < 700;
    // model figures (same silhouette as the exhibits), cyan hard hats
    const prof = [[0, 0], [0.12, 0], [0.135, 0.06], [0.15, 0.78], [0.19, 1.12], [0.205, 1.3], [0.17, 1.4], [0.08, 1.46], [0.05, 1.5], [0, 1.5]].map(a => new T.Vector2(a[0], a[1]));
    const figG = new T.LatheGeometry(prof, 12);
    const headG = new T.SphereGeometry(0.105, 12, 8).translate(0, 1.625, 0);
    const capG = new T.SphereGeometry(0.12, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.645, 0);
    const crateG = new T.BoxGeometry(0.46, 0.34, 0.36).translate(0, 1.0, 0.3);
    const padG = new T.BoxGeometry(0.34, 0.24, 0.03).translate(0, 1.18, 0.26);
    const padM = std({ color: 0x0a4f66, emissive: 0x00c2ff, emissiveIntensity: 0.9, roughness: 0.4 });
    // crews walk a U around the back and sides of each exhibit (never between you and it)
    const U = [[-5.7, 3.2], [-5.7, -5.7], [5.7, -5.7], [5.7, 3.2]];
    const segL = []; let UL = 0; for (let i = 0; i < 3; i++) { const l = Math.hypot(U[i + 1][0] - U[i][0], U[i + 1][1] - U[i][1]); segL.push(l); UL += l; }
    const walkers = [];
    PLACE.filter(pl => pl.k !== 'gap' && pl.k !== 'nextlot').forEach((pl, pi) => {
      const n = phone ? 2 : 4;
      for (let j = 0; j < n; j++) walkers.push({ pl, speed: 0.9 + ((pi * 7 + j * 3) % 5) * 0.12, ph: (j / n) * 2 * UL + pi * 3.1, carry: (j + pi) % 3 });
    });
    const N = walkers.length;
    const bodies = new T.InstancedMesh(figG, mat.paper, N), heads = new T.InstancedMesh(headG, mat.paper, N), caps = new T.InstancedMesh(capG, mat.cyanLine, N);
    const crates = new T.InstancedMesh(crateG, mat.concrete, N), pads = new T.InstancedMesh(padG, padM, N);
    [bodies, heads, caps, crates, pads].forEach(m => { m.frustumCulled = false; m.castShadow = true; scene.add(m); });
    const o = new T.Object3D(), zero = new T.Matrix4().makeScale(0, 0, 0);
    function walkerAt(w, time, out) {
      let u = (time * w.speed + w.ph) % (2 * UL); const back = u > UL; if (back) u = 2 * UL - u;
      let i = 0; while (i < 2 && u > segL[i]) { u -= segL[i]; i++; }
      const a = U[i], b = U[i + 1], f = u / segL[i];
      const lx = a[0] + (b[0] - a[0]) * f, lz = a[1] + (b[1] - a[1]) * f;
      let dx = b[0] - a[0], dz = b[1] - a[1]; if (back) { dx = -dx; dz = -dz; }
      const c = Math.cos(w.pl.ry), s_ = Math.sin(w.pl.ry);
      out.position.set(w.pl.x + lx * c + lz * s_, Math.abs(Math.sin(time * w.speed * 5.2 + w.ph)) * 0.04, w.pl.z - lx * s_ + lz * c);
      out.rotation.set(0, Math.atan2(dx, dz) + w.pl.ry, Math.sin(time * w.speed * 5.2 + w.ph) * 0.03);
    }

    // drones: quadcopters crossing above the site, some carrying a parcel
    const drones = [];
    const droneN = phone ? 3 : 5;
    for (let i = 0; i < droneN; i++) {
      const g = new T.Group();
      g.add(new T.Mesh(new T.BoxGeometry(0.62, 0.16, 0.62), mat.graphite));
      const arm1 = new T.Mesh(new T.BoxGeometry(1.5, 0.05, 0.07), mat.steel); arm1.rotation.y = Math.PI / 4; g.add(arm1);
      const arm2 = arm1.clone(); arm2.rotation.y = -Math.PI / 4; g.add(arm2);
      const rotors = [];
      for (const [x, z] of [[0.53, 0.53], [-0.53, 0.53], [0.53, -0.53], [-0.53, -0.53]]) {
        const r = new T.Mesh(new T.BoxGeometry(0.62, 0.015, 0.06), mat.steel); r.position.set(x, 0.12, z); g.add(r); rotors.push(r);
        const disc = new T.Mesh(new T.CircleGeometry(0.32, 20), mat.cyanGlow); disc.rotation.x = -Math.PI / 2; disc.position.set(x, 0.13, z); g.add(disc);
      }
      if (i % 2 === 0) {
        const line = new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 0.7, 4), mat.graphite); line.position.y = -0.43; g.add(line);
        const parcel = new T.Mesh(new T.BoxGeometry(0.42, 0.32, 0.42), mat.paper); parcel.position.y = -0.92; g.add(parcel);
      }
      const light = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: 0x00c2ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
      light.scale.set(1.6, 1.6, 1); light.position.y = -0.1; g.add(light);
      g.scale.setScalar(2.3); g.visible = false; scene.add(g);
      drones.push({ g, rotors, light, P: 19 + i * 6.5, ph: i * 7.3, dir: i % 2 ? 1 : -1, dz: 20 + i * 9, alt: 6.5 + i * 1.8 });
    }

    // airliners crossing the skyline now and then, with navigation lights
    const planes = [];
    for (let i = 0; i < 2; i++) {
      const g = new T.Group();
      const body = new T.Mesh(new T.CylinderGeometry(0.95, 0.95, 20, 14), mat.paper); body.rotation.z = Math.PI / 2; g.add(body);
      const nose = new T.Mesh(new T.SphereGeometry(0.95, 14, 10), mat.paper); nose.scale.set(2.2, 1, 1); nose.position.x = 10; g.add(nose);
      const tail = new T.Mesh(new T.ConeGeometry(0.95, 4, 14), mat.paper); tail.rotation.z = Math.PI / 2; tail.position.x = -12; g.add(tail);
      const wing = new T.Mesh(new T.BoxGeometry(3.2, 0.22, 17), mat.steel); wing.position.set(0.5, -0.35, 0); wing.rotation.y = 0.12; g.add(wing);
      const wing2 = wing.clone(); wing2.rotation.y = -0.12; g.add(wing2);
      wing.scale.z = 0.5; wing.position.z = 4.2; wing2.scale.z = 0.5; wing2.position.z = -4.2;
      const fin = new T.Mesh(new T.BoxGeometry(2.6, 3.4, 0.18), mat.graphite); fin.position.set(-11.2, 2.1, 0); fin.rotation.z = -0.35; g.add(fin);
      const stab = new T.Mesh(new T.BoxGeometry(1.8, 0.14, 6.2), mat.steel); stab.position.set(-11.6, 0.3, 0); g.add(stab);
      for (const z of [-3.6, 3.6]) { const e = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 2.4, 12), mat.graphite); e.rotation.z = Math.PI / 2; e.position.set(1.8, -0.95, z); g.add(e); }
      const nav = [[0xff4040, 0.5, -0.3, 8.6], [0x40ff80, 0.5, -0.3, -8.6], [0xffffff, -13.6, 0.4, 0]].map(([c, x, y, z]) => {
        const sp = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: c, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }));
        sp.position.set(x, y, z); sp.scale.set(4, 4, 1); g.add(sp); return sp;
      });
      g.visible = false; scene.add(g);
      planes.push({ g, nav, P: 31 + i * 17, ph: 6 + i * 19, dir: i ? -1 : 1, dz: 190 + i * 75, alt: 54 + i * 16 });
    }

    function update(time, camPos, night, t) {
      if (RM) time = 0; // reduced motion: everything holds still
      // crews: only near the camera
      for (let k = 0; k < N; k++) {
        const w = walkers[k];
        if (Math.abs(camPos.z - w.pl.z) > 110 && !(camPos.y > 10 && w.pl.z < -240)) {
          [bodies, heads, caps, crates, pads].forEach(m => m.setMatrixAt(k, zero)); continue;
        }
        walkerAt(w, time, o); o.updateMatrix();
        bodies.setMatrixAt(k, o.matrix); heads.setMatrixAt(k, o.matrix); caps.setMatrixAt(k, o.matrix);
        crates.setMatrixAt(k, w.carry === 0 ? o.matrix : zero);
        pads.setMatrixAt(k, w.carry === 1 ? o.matrix : zero);
      }
      [bodies, heads, caps, crates, pads].forEach(m => m.instanceMatrix.needsUpdate = true);
      padM.emissiveIntensity = 0.6 + night * 0.8;

      const high = camPos.y > 10;
      drones.forEach((d, i) => {
        const span = d.P * 0.62, f = FLY ? 0.3 + i * 0.1 : ((time + d.ph) % d.P) / span;
        d.g.visible = !RM && f < 1 && (t > 0.8 || FLY); // keep the entrance shot clear of the name
        if (!d.g.visible) return;
        d.g.position.set(d.dir * (-75 + 150 * f), high ? camPos.y - 16 - i * 3 : d.alt + Math.sin(time * 0.9 + i) * 0.5, camPos.z - d.dz);
        d.g.rotation.set(0, 0, -d.dir * 0.16 + Math.sin(time * 1.3 + i) * 0.03);
        d.rotors.forEach((r, j) => r.rotation.y = time * 40 + j);
        d.light.material.opacity = 0.35 + night * 0.4 + 0.25 * (Math.sin(time * 5 + i) > 0.6 ? 1 : 0);
      });
      planes.forEach((p, i) => {
        const span = p.P * 0.6, f = FLY ? 0.4 + i * 0.2 : ((time + p.ph) % p.P) / span;
        p.g.visible = !RM && f < 1 && !high;
        if (!p.g.visible) return;
        p.g.position.set(p.dir * (-460 + 920 * f), camPos.y + p.alt, camPos.z - p.dz);
        p.g.rotation.set(0, p.dir > 0 ? 0 : Math.PI, 0.03);
        const strobe = (time * 1.1 + i) % 1 < 0.08 ? 1 : 0;
        p.nav[0].material.opacity = p.nav[1].material.opacity = 0.25 + night * 0.75;
        p.nav[2].material.opacity = strobe * (0.4 + night * 0.6);
      });
    }
    // test hook: show one of each in view for screenshots
    window.__walk = Object.assign(window.__walk || {}, { activity: { drones, planes } });
    return { update };
  })();

  /* ambient reflections fade with the daylight */
  const envMats = [];
  scene.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; ms.forEach(mm => { if (mm && mm.envMapIntensity !== undefined && !mm.__env) { mm.__env = mm.envMapIntensity; envMats.push(mm); } }); });

  /* ---------- sizing ---------- */
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = w / h < 1 ? 62 : w / h < 1.3 ? 56 : 50; camera.updateProjectionMatrix();
    measure();
  }
  resize(); addEventListener('resize', resize);

  /* ---------- camera rails ---------- */
  const V = a => new T.Vector3(...a);
  let posCurve, lookCurve, railMode = '';
  function rails() {
    const mob = innerWidth / innerHeight < 0.9 ? 'm' : 'd';
    const key = mob + (innerWidth / innerHeight).toFixed(2);
    if (key === railMode) return; railMode = key;
    // site entrance: back the camera off until the whole name fits the screen, with the letters in the upper part
    const hero = (() => {
      const A = innerWidth / innerHeight, tv = Math.tan(camera.fov * Math.PI / 360), th = tv * A;
      // phones have no mouse parallax, so the name can fill more of the width
      const cx = (LB.x0 + LB.x1) / 2, half = mob === 'm' ? (LB.x1 - LB.x0) / 2 * 1.1 + 2 : (LB.x1 - LB.x0) / 2 * 1.2 + 3;
      let d = Math.max(half / th, 15 / (0.6 * tv), 40);
      // keep the tops of the letters clear of the header bar
      let hf = 15 / (2 * d * tv); const hb = (innerHeight <= 560 ? 52 : 70) / innerHeight;
      const camY = 2.4;
      let yf = Math.max(hb + 0.03 + hf / 2, mob === 'm' ? 0.26 : 0.22);
      // phones: the hero card docks at the bottom, so centre the name in the clear band between the header and the card
      const docked = matchMedia('(max-width:700px), (max-aspect-ratio:9/10)').matches; // same switch as the CSS that docks the card
      const card = docked && document.querySelector('#top .card');
      if (card && card.offsetHeight) {
        const top = hb + 0.02, ct = (innerHeight - (parseFloat(getComputedStyle(card).bottom) || 24) - card.offsetHeight) / innerHeight - 0.03;
        const room = Math.max(ct - top, 0.08);
        if (hf > room * 0.8) d = Math.max(d, 15 / (2 * tv * room * 0.8)); // too tight: step back a little so the name fits the band
        yf = top + room / 2;
      }
      const pitch = Math.atan((7.5 - camY) / d) - Math.atan((0.5 - yf) * 2 * tv);
      const x = mob === 'm' ? cx : cx * 0.85; // phones: dead centre
      return { pos: [x, camY, d], look: [x, camY + Math.tan(pitch) * d, 0] };
    })();
    // phones: the card sits low, so centre each exhibit in the upper half
    const phone = k => {
      if (k.m) return k.m;
      if (k.s === 'top' || k.s === 'contact') return k;
      const side = k.look[0] > k.pos[0] ? 1 : -1;
      return { pos: [k.pos[0], k.pos[1] + 1.4, k.pos[2] + 3], look: [k.look[0] + side * 3.4, k.look[1] - 2.2, k.look[2]] };
    };
    const pick = (k, i) => i === 0 ? hero : mob === 'm' ? phone(k) : k;
    posCurve = new T.CatmullRomCurve3(K.map((k, i) => V(pick(k, i).pos)), false, 'catmullrom', 0.32);
    lookCurve = new T.CatmullRomCurve3(K.map((k, i) => V(pick(k, i).look)), false, 'catmullrom', 0.32);
  }
  rails(); addEventListener('resize', rails);
  if (document.fonts) document.fonts.ready.then(() => { railMode = ''; rails(); });
  const camPos = new T.Vector3(), camLook = new T.Vector3();
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener('pointermove', e => { ptr.x = e.clientX / innerWidth * 2 - 1; ptr.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });

  const cA = new T.Color(), cB = new T.Color(), tmp = new T.Color();
  const mixHex = (a, b, f, out) => out.set(a).lerp(cB.set(b), f);
  const sunDir = new T.Vector3();
  let t0 = performance.now(), intro = RM ? 1 : 0, introStart = performance.now();
  const lampDay = new T.Color(0x9aa4b1), lampNight = new T.Color(0xe8fbff);

  travel = target = scrollTravel();
  function frame(now) {
    const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
    const time = now / 1000;
    target = scrollTravel();
    travel = RM || STILL ? target : travel + (target - travel) * (1 - Math.exp(-dt / 0.24));
    const t = clamp(travel, 0, K.length - 1);
    intro = RM || STILL ? 1 : clamp((now - introStart) / 2600, 0, 1);

    /* camera */
    const u = t / (K.length - 1);
    posCurve.getPoint(u, camPos); lookCurve.getPoint(u, camLook);
    const ie = 1 - Math.pow(1 - intro, 3);
    camPos.z += (1 - ie) * 14; camPos.y += (1 - ie) * 2.5;
    ptr.sx += (ptr.x - ptr.sx) * (1 - Math.exp(-dt / 0.35)); ptr.sy += (ptr.y - ptr.sy) * (1 - Math.exp(-dt / 0.35));
    const par = RM ? 0 : 1;
    camera.position.copy(camPos);
    const fwd = camLook.clone().sub(camPos).normalize();
    const right = new T.Vector3().crossVectors(fwd, camera.up).normalize();
    const dist = camLook.distanceTo(camPos);
    camLook.addScaledVector(right, ptr.sx * dist * 0.05 * par).y -= ptr.sy * dist * 0.03 * par;
    camera.lookAt(camLook);

    /* mood */
    const m = moodAt(t), f = sstep(0, 1, m.f);
    mixHex(m.a[0], m.b[0], f, skyU.top.value); mixHex(m.a[1], m.b[1], f, skyU.hor.value);
    mixHex(m.a[2], m.b[2], f, scene.fog.color);
    const night = lerp(m.a[6], m.b[6], f);
    scene.fog.density = lerp(m.a[7], m.b[7], f);
    fogU.fogC.value.copy(scene.fog.color); fogU.fogD.value = scene.fog.density;
    mixHex(m.a[3], m.b[3], f, sun.color); sun.intensity = lerp(m.a[4], m.b[4], f);
    const el = lerp(m.a[5], m.b[5], f);
    sunDir.set(-0.55, 0.12 + el * 1.5, 0.75).normalize();
    skyU.sunDir.value.copy(sunDir); skyU.sunCol.value.copy(sun.color); skyU.night.value = night;
    sun.target.position.copy(camPos).addScaledVector(fwd, 16); sun.target.position.y = 0;
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 90);
    hemi.intensity = lerp(0.55, 0.16, night);
    hemi.color.copy(skyU.top.value).lerp(tmp.set(0xffffff), 0.5);
    hemi.groundColor.copy(scene.fog.color).multiplyScalar(0.45);
    renderer.toneMappingExposure = lerp(0.92, 1.1, night);
    headsMat.color.copy(lampDay).lerp(lampNight, sstep(0.2, 0.7, night));
    lampGlowMat.opacity = sstep(0.25, 0.8, night) * 0.85;
    if (letterFace) letterFace.emissiveIntensity = 0.12 + 0.5 * sstep(0.2, 0.8, night);
    if (nameGlow) { nameGlow.material.opacity = 0.5 * sstep(0.3, 0.9, night) * (1 - sstep(1.2, 2.4, t)); nameGlow.visible = nameGlow.material.opacity > 0.005; }
    skyline.emissiveIntensity = sstep(0.3, 0.9, night) * 1.4;
    craneLights.forEach((b, i) => b.material.opacity = sstep(0.3, 0.8, night) * (0.55 + 0.45 * Math.sin(time * 2.2 + i * 1.7)));
    floorWordMats.forEach(mm => mm.opacity = 0.5 * (1 - sstep(0.2, 0.6, night)));
    const envK = lerp(1, 0.1, sstep(0.1, 0.95, night)); envMats.forEach(mm => mm.envMapIntensity = mm.__env * envK);
    dustU.camPos.value.copy(camPos); dustU.night.value = night; dustU.time.value = time;

    /* letters rise; logo nodes breathe */
    letters.forEach((l, i) => { const k = clamp((intro * 2600 - 200 - i * 130) / 1150, 0, 1); l.position.y = -16 * Math.pow(1 - k, 4); });
    logoNodes.forEach((n, i) => { const k = 0.5 + 0.5 * Math.sin(time * 1.4 + i * 2.1); n.ring.material.emissiveIntensity = 0.7 + k * 0.6; n.halo.material.opacity = 0.35 + k * 0.35 + night * 0.25; });

    /* the line: lit behind you and a little ahead */
    const onGround = camPos.y < 6 ? 1 : 0;
    const camAlong = alongAtZ(camPos.z);
    const head = t < 0.9 ? lerp(0, 16, sstep(0.2, 0.9, t)) : t > 11.5 ? route.L + 5 : camAlong + 18;
    route.u.head.value = routeHalo.u.head.value = head;
    ribbons.forEach(r => r.time.value = time);
    route.u.gain.value = 1; routeHalo.u.gain.value = lerp(0.5, 1.4, night);
    dioramas.forEach(({ branch }) => { if (branch) branch.u.head.value = (camPos.z < branch.branchZ + 4) ? 99 : 0; });

    /* gates: sign-off lifts the arm and lights the node */
    gateObjs.forEach(({ pivot, node, nodeGlow, gd }) => {
      const k = RM ? (t > gd.k1 + 0.4 ? 1 : 0) : sstep(gd.k1 + 0.12, gd.k1 + 0.55, t);
      pivot.rotation.z = k * 1.38;
      node.material.color.set(k > 0.5 ? 0x00c2ff : 0x8a929c);
      node.material.emissive = node.material.emissive || new T.Color();
      node.material.emissive.set(0x00c2ff); node.material.emissiveIntensity = k * 1.2;
      nodeGlow.material.opacity = k * (0.6 + night * 0.4);
    });

    /* guide light */
    let gz = clamp(camPos.z - 10, -313, 9), gx = rx(gz), gy = 0.5;
    if (t > 11.6) { const k = sstep(12.6, 14, t); gz = lerp(-313.6, -371, k); gx = lerp(0, -5, k); gy = 0.5 + Math.sin(k * Math.PI) * 6; }
    guide.position.set(gx, gy + Math.sin(time * 2.1) * 0.06, gz);
    guideRing.scale.setScalar(1 + 0.25 * Math.sin(time * 3));
    guideGlow.material.opacity = 0.75 + 0.25 * Math.sin(time * 3);

    /* the mark reveal from above */
    const rv = sstep(11.5, 13.0, t);
    glyph.parts.forEach(({ segs, L }, i) => {
      const k = clamp(rv * 3 - i, 0, 1);
      segs.forEach(({ core, halo }) => { core.u.head.value = halo.u.head.value = k * (L + 4) - 2; core.u.gain.value = 1.2; halo.u.gain.value = 0.9 * sstep(0, 0.3, k); });
    });
    glyph.nodes.forEach((n, i) => { n.material.opacity = i < 3 ? 0.1 + rv * 0.75 : sstep(0.55, 1, rv) * 0.9; });

    /* dioramas */
    dioramas.forEach(({ d, pl }) => {
      const p = clamp(0.5 + (t - pl.kf) * 0.45, 0, 1), on = Math.abs(t - pl.kf) < 0.6;
      const near = Math.abs(camPos.z - pl.z) < 90;
      d.group.visible = near || camPos.y > 10 && pl.z < -260;
      if (d.group.visible) { try { d.update(time, p, on); } catch (e) { d.update = () => {}; console.warn('update ' + pl.k, e); } }
    });

    cranes.forEach((c, i) => {
      // each crane keeps working: the jib slews, the trolley runs out and back, the load goes up and down
      c.jibG.rotation.y = c.a0 + Math.sin(time * 0.11 + i * 1.3) * 0.9 + t * 0.04;
      const tx = c.jl * (0.3 + 0.35 * (0.5 + 0.5 * Math.sin(time * 0.19 + i * 2.1)));
      const drop = c.h * (0.22 + 0.42 * (0.5 + 0.5 * Math.sin(time * 0.15 + i * 0.9)));
      c.trolley.position.set(tx, -0.95, 0);
      c.cable.position.set(tx, -drop / 2, 0); c.cable.scale.y = drop / (c.h * 0.55);
      c.hook.position.set(tx, -drop, 0); c.hook.rotation.y = Math.sin(time * 0.4 + i) * 0.3;
    });
    activity.update(time, camPos, night, t);

    sky.position.copy(camPos);
    if (!window.__filmCover) renderer.render(scene, camera); // a clip covers the screen: let the GPU rest
    ui(t);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
}
