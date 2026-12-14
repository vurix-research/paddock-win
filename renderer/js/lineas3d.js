// Energy lines in the cloud's own WebGL (same HDR, ACES and bloom as the core), so they are made of the same light:
// each line is a tuft of hair-thin plasma strands in the core's blackbody colors, braided by noise, pinned at both ends,
// with hot packets of light traveling along it and a filled glowing bead where it meets the card.
// The SVG paths in #cables stay as the data source (and as the fallback without WebGL): a MutationObserver re-samples a
// line only when its `d` or `class` changes; pan and zoom only move uniforms. The state (class) sets the look:
//   trabajando  rich fast tuft, white-orange packets core → card
//   listo       4 deep-red strands breathing, a slow packet now and then
//   necesita    amber tuft, flashes card → core on the heartbeat (1.7 s)
//   error       red arcs that cut out and jump back
//   detenida    3 dim embers, almost still (never a hairline)
//   hilo-nota   terminal → note thread with packets into the card
//   hilo-par    bone-white double helix, two packets crossing (terminals on the same note)
//   hilo-repo   fine teal double helix, packets crossing (terminals with a Claude session in the same git repo)
//   hilo-choque hot red double helix, fast packets (two sessions of a team editing the same file)
import * as THREE from 'three';
import { GLSL_FUEGO } from './cerebro3d.js';

const MUESTRAS = 72;
const SEL = 'path.cable, path.hilo-nota, path.hilo-par, path.hilo-repo, path.hilo-choque';
// n strands · strand width px · bundle half-width factor · wave speed · packet speed (−: card → core) · packets on · heat · brightness · tint (0 fire) · error cuts
const ESTILO = {
  trabajando: { n: 12, g: 0.85, a: 1, v: 1, p: 0.55, k: 1, c: 1.0, b: 0.5, tinte: null },
  listo: { n: 5, g: 0.8, a: 0.6, v: 0.3, p: 0.09, k: 0.6, c: 0.55, b: 0.4, tinte: null },
  necesita: { n: 7, g: 0.85, a: 0.8, v: 0.8, p: -0.588, k: 1, c: 1, b: 0.5, tinte: [1, 0.62, 0.16] },
  error: { n: 7, g: 0.9, a: 0.85, v: 1.5, p: 0.8, k: 0.7, c: 1.1, b: 0.6, tinte: null, corte: 1 },
  detenida: { n: 4, g: 0.85, a: 0.45, v: 0.1, p: 0, k: 0, c: 0.3, b: 0.35, tinte: null },
  hilo: { n: 5, g: 0.75, a: 0.55, v: 0.9, p: 0.5, k: 1, c: 0.7, b: 0.45, tinte: null },
  repo: { n: 8, g: 0.65, a: 0.5, v: 1.1, p: 0.6, k: 1.2, c: 1, b: 0.45, tinte: [0.3, 0.76, 0.82], par: 1 },
  choque: { n: 9, g: 0.9, a: 0.7, v: 1.6, p: 0.8, k: 1.2, c: 1.1, b: 0.6, tinte: [1, 0.24, 0.2], par: 1 },
  par: { n: 6, g: 0.8, a: 0.6, v: 0.7, p: 0.4, k: 1, c: 1, b: 0.4, tinte: [1, 0.94, 0.88], par: 1 },
};
function estiloDe(cl) {
  if (/hilo-choque/.test(cl)) return ESTILO.choque;
  if (/hilo-repo/.test(cl)) return ESTILO.repo;
  if (/hilo-par/.test(cl)) return ESTILO.par;
  if (/hilo-nota/.test(cl)) return ESTILO.hilo;
  for (const k of ['trabajando', 'necesita', 'error']) if (cl.includes(k)) return ESTILO[k];
  if (/detenida|pausada/.test(cl)) return ESTILO.detenida;
  return ESTILO.listo;
}

const VERT = /* glsl */ `${GLSL_FUEGO}
  uniform vec3 vista; uniform vec2 res; uniform float t, amp, g, vel, par;
  attribute vec2 nrm; attribute float u, lado, sem;
  varying float vu, vs, vl;
  void main(){
    vec2 p = position.xy * vista.z + vista.xy;                      // world → canvas px
    float env = smoothstep(0., .22, u) * (1. - .75*smoothstep(.82, 1., u)) * (1.1 - .3*u);   // fans out of the core, stays full, gathers at the card
    float f = sem*40., w;
    if (par > .5) w = sin(u*12. - t*vel*3. + (sem > .5 ? 3.1416 : 0.)) * .8 + (ruido(vec3(u*5., sem*9., t*.5)) - .5)*.5;   // double helix
    else w = sin(u*(6. + sem*5.) - t*vel*(2.6 + sem*2.) + f)*.55 + (ruido(vec3(u*5. - t*vel*1.2, sem*13., t*.35)) - .5)*1.3
           + sin(u*55. - t*vel*11. + f)*.05;
    vec2 n = normalize(nrm);
    vec2 s = p + n*(amp*env*w + lado*g*.5);
    gl_Position = vec4(s.x/res.x*2. - 1., 1. - s.y/res.y*2., 0., 1.);
    vu = u; vs = sem; vl = lado; }`;
const FRAG = /* glsl */ `${GLSL_FUEGO}
  uniform float t, velp, paq, calor, brillo, corte, usaTinte; uniform vec3 tinte;
  varying float vu, vs, vl;
  void main(){
    float borde = 1. - abs(vl);                                        // soft round strand edge
    float uu = velp < 0. ? 1. - vu : vu, vp = abs(velp);
    float pk = paq * exp(-pow((fract(uu*1.4 - t*vp + vs*.37) - .5)*22., 2.));    // packets of light
    float fl = .8 + .35*ruido(vec3(vu*9. - t*1.5, t*4.5, vs*20.));      // fire flicker like the core's strands
    vec3 col = usaTinte > .5 ? tinte * (.35 + .55*calor) : fuego(calor);   // one even color per line, like the core
    float a = borde * fl * brillo * (1. + 3.*pk) * smoothstep(0., .05, vu) * mix(.75, 1., vs);
    if (corte > .5) a *= step(.42, ruido(vec3(vu*7., floor(t*7.), vs*5.)));        // error: arcs cut out and come back
    gl_FragColor = vec4(col * a, 1.); }`;
// The bead where the line meets the card: filled, sphere-shaded, no ring.
const PV = /* glsl */ `uniform vec3 vista; uniform vec2 res; uniform float t, tam; attribute float late; varying float vl;
  void main(){ vec2 p = position.xy * vista.z + vista.xy; float b = fract(t/1.7);
    vl = late * (exp(-pow(b*10., 2.)) + .6*exp(-pow((b - .17)*10., 2.)));
    gl_PointSize = tam * (1. + .45*vl); gl_Position = vec4(p.x/res.x*2. - 1., 1. - p.y/res.y*2., 0., 1.); }`;
const PF = /* glsl */ `${GLSL_FUEGO} uniform vec3 tinte; uniform float usaTinte, brillo; varying float vl;
  void main(){ vec2 q = (gl_PointCoord - .5)*2.6; float r = length(q), esf = sqrt(max(0., 1. - r*r/.36));
    float disco = smoothstep(.6, .5, r), halo = exp(-r*r*2.5)*.35;
    vec3 base = usaTinte > .5 ? tinte : fuego(1.6);
    vec3 col = mix(base*.9, usaTinte > .5 ? mix(tinte, vec3(1.), .6) : fuego(3.1), esf*esf) * (.55 + .8*esf);
    gl_FragColor = vec4((col*disco + base*halo) * brillo * (1. + vl), 1.); }`;

export function crearLineas3d({ quieto, alCambio = () => {} }) {
  const escena = new THREE.Scene(), camara = new THREE.Camera();   // the shaders place vertices in clip space themselves
  const uVista = { value: new THREE.Vector3(0, 0, 1) }, uRes = { value: new THREE.Vector2(1, 1) }, uT = { value: 0 };
  const lineas = new Map();   // path → { d, cl, mesh, punto }
  const svg = document.getElementById('cables');
  const ADD = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false };

  function quitar(path) {
    const l = lineas.get(path); if (!l) return;
    for (const o of [l.mesh, l.punto]) { escena.remove(o); o.geometry.dispose(); o.material.dispose(); }
    lineas.delete(path);
  }
  function construir(path, d, cl) {
    quitar(path);
    const L = path.getTotalLength(); if (!(L > 4)) return;
    const E = estiloDe(cl), pts = [];
    for (let i = 0; i <= MUESTRAS; i++) { const q = path.getPointAtLength((L * i) / MUESTRAS); pts.push([q.x, q.y]); }
    const pos = [], nrm = [], u = [], lado = [], sem = [], idx = [];
    let v = 0;
    for (let k = 0; k < E.n; k++) {
      const s = E.par ? (k % 2 ? 0.75 : 0.25) + Math.random() * 0.1 : (k + Math.random()) / E.n;
      for (let i = 0; i <= MUESTRAS; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(MUESTRAS, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
        for (const ld of [-1, 1]) { pos.push(pts[i][0], pts[i][1], 0); nrm.push(-dy / m, dx / m); u.push(i / MUESTRAS); lado.push(ld); sem.push(s); }
        if (i) idx.push(v - 2, v - 1, v, v - 1, v + 1, v);
        v += 2;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('nrm', new THREE.Float32BufferAttribute(nrm, 2));
    g.setAttribute('u', new THREE.Float32BufferAttribute(u, 1));
    g.setAttribute('lado', new THREE.Float32BufferAttribute(lado, 1));
    g.setAttribute('sem', new THREE.Float32BufferAttribute(sem, 1));
    g.setIndex(idx);
    const tinte = { value: new THREE.Vector3(...(E.tinte || [1, 1, 1])) }, usaTinte = { value: E.tinte ? 1 : 0 };
    const mat = new THREE.ShaderMaterial({ ...ADD, vertexShader: VERT, fragmentShader: FRAG, uniforms: {
      vista: uVista, res: uRes, t: uT, amp: { value: 6 }, g: { value: E.g }, vel: { value: E.v }, par: { value: E.par ? 1 : 0 },
      velp: { value: E.p }, paq: { value: E.k }, calor: { value: E.c }, brillo: { value: E.b }, corte: { value: E.corte ? 1 : 0 }, tinte, usaTinte } });
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false;
    const fin = pts[MUESTRAS], pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(E.par ? [...pts[0], 0, ...fin, 0] : [...fin, 0], 3));
    pg.setAttribute('late', new THREE.Float32BufferAttribute(E.par ? [0, 0] : [E.tinte && !E.par ? 1 : 0], 1));
    const pm = new THREE.ShaderMaterial({ ...ADD, vertexShader: PV, fragmentShader: PF, uniforms: { vista: uVista, res: uRes, t: uT, tam: { value: 12 }, tinte, usaTinte, brillo: { value: Math.max(0.6, E.b) } } });
    const punto = new THREE.Points(pg, pm); punto.frustumCulled = false;
    escena.add(mesh, punto);
    lineas.set(path, { d, cl, mesh, punto, E });
  }
  function sincronizar() {
    pendiente = false;
    const vivos = new Set();
    for (const path of svg.querySelectorAll(SEL)) {
      const cl = path.getAttribute('class') || '', d = path.getAttribute('d') || '';
      if (!d || /oculta/.test(cl)) continue;
      vivos.add(path);
      const l = lineas.get(path);
      if (!l || l.d !== d || l.cl !== cl) construir(path, d, cl);
    }
    for (const p of [...lineas.keys()]) if (!vivos.has(p)) quitar(p);
    ultN = -1;   // new meshes carry default uniforms: force the next actualizar to set them
    alCambio();   // the owner (the cloud) may be idle: tell it there is something new to draw
  }
  let pendiente = false, ultAmp = -1, ultZ = -1, ultN = -1;
  const pedirSync = () => { if (!pendiente) { pendiente = true; requestAnimationFrame(sincronizar); } };
  if (svg) {
    svg.classList.add('gl');
    new MutationObserver(pedirSync).observe(svg, { subtree: true, childList: true, attributes: true, attributeFilter: ['d', 'class'] });
    pedirSync();
  }
  return {
    escena, camara,
    cuantas: () => lineas.size,
    // ox, oy, z: the board's view; ancho, alto: canvas css px; t: seconds
    actualizar(ox, oy, z, ancho, alto, t) {
      uVista.value.set(ox, oy, z); uRes.value.set(ancho, alto); uT.value = quieto ? 6 : t;
      const amp = Math.min(8, Math.max(3.5, 6.5 * z));   // bundle stays readable at any zoom, never a hairline, never a tube
      if (amp === ultAmp && z === ultZ && lineas.size === ultN) return;   // uniforms already hold these values
      ultAmp = amp; ultZ = z; ultN = lineas.size;
      for (const l of lineas.values()) { l.mesh.material.uniforms.amp.value = amp * l.E.a; l.punto.material.uniforms.tam.value = Math.min(14, Math.max(8, 11 * z)); }
    },
  };
}
