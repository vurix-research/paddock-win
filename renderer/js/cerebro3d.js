// The Obsidian cloud as "Latido": a crown of red plasma with a double heartbeat pulse (lub-dub) every 1.7 s
// leaving the center, inflating the plasma and flinging embers outward. Each dot is a real note in the vault and each
// arco fino un enlace real entre dos notas. Realistic look: HDR + ACES (in nube.js), blackbody color by heat
// (dark red → red → orange → white only at the peaks), thin strands, noise turbulence and fire-like flicker.
// Interactive: strands bend toward the pointer, notes near it swell, a click sends an impact wave that pushes outward.
import * as THREE from 'three';

let semilla = 7;
const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
const gradoDe = (c) => { const g = new Array(c.notas.length).fill(0); c.enlaces.forEach(([a, b]) => { g[a]++; g[b]++; }); return g; };

const C = { N: 620, gr: 0.75, alfa: 0.52, turb: 0.24, vel: 1.5, calor: 0.4, nucleo: 0.15, giro: 4.5 };

// Shared GLSL. Vertex: depth cue, screen pos, pointer pull, impact ring. Both: value noise and the blackbody ramp.
const COMUN = /* glsl */ `uniform float t, px, hov, onda; uniform vec2 res, mouse;
  float prof(vec3 p){ float c = (modelViewMatrix * vec4(0.,0.,0.,1.)).z; return smoothstep(-2.3, 1.9, (modelViewMatrix * vec4(p,1.)).z - c); }
  vec2 pant(vec4 c){ return (c.xy / c.w * .5 + .5) * res; }
  float cerca(vec2 s){ float d = length(s - mouse) / (110. * px); return hov * exp(-d*d); }
  vec2 tiron(vec2 s){ vec2 d = mouse - s; float k = length(d) / (170. * px); return hov * d * .18 * exp(-k*k); }
  float anillo(vec3 p){ return onda < 0. ? 0. : exp(-pow((length(p) - onda * 3.4) * 3., 2.)) * (1. - smoothstep(.25, 1., onda)); }
  // Heartbeat: two soft shells (lub-dub) leaving the centre every 1.7 s.
  float pulso(vec3 p){ float b = fract(t/1.7), l = length(p);
    return (exp(-pow((l - b*3.3)*2.4, 2.)) * smoothstep(0., .07, b) + .6*exp(-pow((l - (b - .17)*3.3)*2.4, 2.)) * smoothstep(.17, .24, b)) * (1. - b); }
  float hs(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float ruido(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
    return mix(mix(mix(hs(i), hs(i + vec3(1,0,0)), f.x), mix(hs(i + vec3(0,1,0)), hs(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hs(i + vec3(0,0,1)), hs(i + vec3(1,0,1)), f.x), mix(hs(i + vec3(0,1,1)), hs(i + vec3(1,1,1)), f.x), f.y), f.z); }
  // Blackbody ramp, kept red: orange only in the hottest spots.
  vec3 fuego(float h){ h = clamp(h, 0., 3.2);
    return h < 1. ? mix(vec3(.18,.0,.0), vec3(1.,.04,.04), h) : h < 2. ? mix(vec3(1.,.04,.04), vec3(1.,.16,.07), h - 1.) : mix(vec3(1.,.16,.07), vec3(1.,.7,.55), min(1., h - 2.)); }`;
// Fragment shaders can't use the vertex-only helpers (they read modelViewMatrix).
const FRAG = 'uniform float t, px, hov, onda; uniform vec2 res, mouse;\n' + COMUN.slice(COMUN.indexOf('float hs'));
// Noise and the blackbody ramp alone (no uniforms), shared with the energy lines (lineas3d.js).
export const GLSL_FUEGO = COMUN.slice(COMUN.indexOf('float hs'));
const ADD = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };

// Strands (modo 0) and real links (modo 1, pinned at their two notes so they keep pointing at them).
function matHebras(U, grosor, flujo, modo) {
  return new THREE.ShaderMaterial({ uniforms: { ...U, gr: { value: grosor } }, ...ADD,
    vertexShader: /* glsl */ `${COMUN} uniform float gr; attribute vec3 otro; attribute float lado, alfa, sem, u; varying float va, vs, vu, vy, vp, vn, vc, vr, vx;
      float ex;
      vec3 mueve(vec3 p, float f, float uu){ ex = 0.;
        float hy = clamp((p.y + 2.1)/4.2, 0., 1.), pin = ${modo === 1 ? 'sin(3.1416*uu)' : '1.'};
        ${modo === 1 ? '' : 'p.x += sin(p.y*2.3 + t*1.6 + f)*.035; p.z += cos(p.y*2. + t*1.4 + f)*.03;'}
        float T = ${C.turb.toFixed(3)} * (.55 + .9*hy) * pin; vec3 q = p*1.8 + vec3(0., -t*${C.vel.toFixed(2)}, 0.);
        p += T * (vec3(ruido(q), ruido(q + 5.2), ruido(q + 9.7)) - .5) * 2.;
        float pu = pulso(p); p.xz *= 1. + .17*pu; p.y *= 1. + .06*pu; ex += .75*pu;
        float k = anillo(p); p.xz *= 1. + .22*k; p.y *= 1. + .08*k; // impact: the wave pushes the energy outward
        return p; }
      void main(){ float f = sem*40.; vec3 b = mueve(otro, f, u), a = mueve(position, f, u); vx = ex;
        vec4 ca = projectionMatrix*modelViewMatrix*vec4(a,1.), cb = projectionMatrix*modelViewMatrix*vec4(b,1.);
        vec2 sa = pant(ca), d = pant(cb) - sa; d = length(d) < .0001 ? vec2(1.,0.) : normalize(d);
        vp = prof(a); vn = cerca(sa); vr = anillo(a); vc = 1. - smoothstep(0., 1.7, length(a.xz));
        float w = max(gr*px, .9) * mix(.65, 1.1, vp) * (1. + vn*.5);
        vec2 s = sa + tiron(sa) + vec2(-d.y, d.x) * lado * w;
        gl_Position = vec4((s/res*2. - 1.)*ca.w, ca.z, ca.w); va = alfa; vs = sem; vu = u; vy = a.y; }`,
    fragmentShader: /* glsl */ `${FRAG} varying float va, vs, vu, vy, vp, vn, vc, vr, vx;
      void main(){ float fl = ${flujo.toFixed(2)};
        float p = exp(-pow((fract(vu - t*.42*fl + vs*7.) - .5)*14., 2.)) + .6*exp(-pow((fract(vu - t*.66*fl + vs*3.) - .5)*20., 2.));
        float calor = ${C.calor.toFixed(2)} + .25*vc + 1.5*p*fl + 1.1*vn + 2.2*vr + .8*vx;
        float luz = mix(.35, 1., vp*vp) * (1. + 1.2*p*fl) * (1. + .8*vn) * (1. + 2.*vr) * (1. + .45*vx);
        float fl2 = ruido(vec3(vu*9. - t*1.5, t*4.5, vs*20.)); luz *= .4 + 1.25*fl2; calor += .3*fl2; // flicker like fire
        gl_FragColor = vec4(fuego(calor) * va * luz * smoothstep(1.98, 1.1, abs(vy)), 1.); }` });
}
function lineas(tramos, mat) {
  // tramos: [{ pts: Vector3[], alfa }] → one quad (4 vertices, 6 indices) per segment
  const v = [], o = [], l = [], a = [], s = [], u = [], idx = [];
  let n0 = 0;
  for (const { pts, alfa } of tramos) {
    const sem = azar(), n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[i + 1], f0 = Math.sin(Math.PI * (i / n)) ** 0.5, f1 = Math.sin(Math.PI * ((i + 1) / n)) ** 0.5;
      for (const [A, B, lado, al, uu] of [[p, q, -1, alfa * f0, i / n], [p, q, 1, alfa * f0, i / n], [q, p, -1, alfa * f1, (i + 1) / n], [q, p, 1, alfa * f1, (i + 1) / n]]) {
        v.push(A.x, A.y, A.z); o.push(B.x, B.y, B.z); l.push(lado); a.push(al); s.push(sem); u.push(uu);
      }
      idx.push(n0, n0 + 1, n0 + 2, n0 + 1, n0 + 3, n0 + 2); n0 += 4;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('otro', new THREE.Float32BufferAttribute(o, 3));
  g.setAttribute('lado', new THREE.Float32BufferAttribute(l, 1));
  g.setAttribute('alfa', new THREE.Float32BufferAttribute(a, 1));
  g.setAttribute('sem', new THREE.Float32BufferAttribute(s, 1));
  g.setAttribute('u', new THREE.Float32BufferAttribute(u, 1));
  g.setIndex(n0 > 65000 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
  return m;
}
// The core (Corona): a white-hot plasma sphere that beats lub-dub with the cloud, a boiling corona around it, faint
// flickering rays and a wide heat halo. Shaded as a sphere (bright centre, darker limb) so it reads as a volume, not a disc.
function nucleo(U) {
  const m = new THREE.ShaderMaterial({ uniforms: { ...U }, ...ADD,
    vertexShader: /* glsl */ `varying vec2 q; void main(){ q = position.xy; vec4 mv = modelViewMatrix*vec4(0.,0.,0.,1.); mv.xy += position.xy * 1.7; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `${FRAG} varying vec2 q;
      void main(){ float l = length(q), ang = atan(q.y, q.x), b = fract(t/1.7);
        float lat = exp(-pow(b*11., 2.)) + .65*exp(-pow((b - .17)*11., 2.)), golpe = onda < 0. ? 0. : (1. - onda);
        float R = .085 * (1. + .18*lat + .25*golpe);
        float n = ruido(vec3(q*11. + vec2(0., -t*.9), t*.8)), n2 = ruido(vec3(q*26., t*2.3));
        float esf = sqrt(max(0., 1. - pow(l/R, 2.)));                        // sphere normal.z → limb darkening
        float cuerpo = smoothstep(R, R*.93, l) * (.45 + .55*esf) * (.85 + .3*n2);
        float corona = exp(-pow(max(l - R, 0.) / (.035 + .04*n), 1.2)) * smoothstep(R*.7, R, l);
        float rayos = pow(abs(sin(ang*6. + n*4. + t*.35)), 26.) * exp(-max(l - R, 0.)*7.) * smoothstep(R*.9, R*1.2, l) * (.5 + .5*n2);
        float halo = exp(-l*l*30.)*.35 + exp(-l*l*4.)*.07;
        float fade = smoothstep(1., .75, l);
        vec3 col = fuego(2.55)*cuerpo*1.5 + fuego(1.35 + .5*n)*corona*.9 + fuego(1.2)*rayos*.4 + fuego(1.02)*halo;   // red plasma, only the very centre runs hot
        gl_FragColor = vec4(col * fade * ${(C.nucleo * 4.4).toFixed(2)} * (1. + 1.1*lat + 1.4*golpe), 1.); }` });
  const g = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); g.frustumCulled = false; g.renderOrder = -1;
  return g;
}
// Embers flung outward from the centre that fall back down.
function brasas(U, n) {
  const g = new THREE.BufferGeometry(), s = [];
  for (let i = 0; i < n * 4; i++) s.push(azar());
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(n * 3).fill(0), 3));
  g.setAttribute('sem', new THREE.Float32BufferAttribute(s, 4));
  const m = new THREE.ShaderMaterial({ uniforms: { ...U }, ...ADD,
    vertexShader: /* glsl */ `${COMUN} attribute vec4 sem; varying float va, vh;
      void main(){ float f = fract(t*(.07 + sem.x*.09)*2.6 + sem.y);
        float d = 1. - (1. - f)*(1. - f), r = .12 + d*(1. + sem.z*1.5), y = (sem.x - .5)*(.5 + d*2.6) - f*f*.7, a = sem.w*6.283 + f*1.6;
        vec3 p = vec3(cos(a)*r, y, sin(a)*r); va = sin(3.1416*f) * mix(.3, 1., prof(p)) * (.4 + .6*sin(t*5. + sem.w*30.)); vh = sem.z;
        gl_PointSize = (1. + sem.z*2.4)*px; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: /* glsl */ `${FRAG} varying float va, vh; void main(){ float r = length(gl_PointCoord - .5)*2.; gl_FragColor = vec4(fuego(1.15 + vh*.8) * va * exp(-r*r*4.) * .55, 1.); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false;
  return p;
}
// Notes: fully filled glowing beads (no ring): shaded like a small sphere, white-hot centre to red rim, with a soft halo
// (wider on hubs). They swell with the heartbeat, near the pointer, and twinkle on their own.
// enc = 1: a terminal is using this note → bigger, pure white with a red halo so it stands out on the red plasma.
function nodos(pos, tam, hub, U) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos.flatMap((p) => [p.x, p.y, p.z]), 3));
  g.setAttribute('tam', new THREE.Float32BufferAttribute(tam, 1));
  g.setAttribute('hub', new THREE.Float32BufferAttribute(hub, 1));
  g.setAttribute('sem', new THREE.Float32BufferAttribute(pos.map(() => azar()), 1));
  g.setAttribute('enc', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0), 1));
  const m = new THREE.ShaderMaterial({ uniforms: { ...U }, ...ADD,
    vertexShader: /* glsl */ `${COMUN} attribute float tam, sem, hub, enc; varying float vb, vh, vn, ve;
      void main(){ float d = prof(position); vec3 p = position; float pu = pulso(p); p.xz *= 1. + .17*pu; p.y *= 1. + .06*pu; float r = anillo(p); p.xz *= 1. + .22*r; p.y *= 1. + .08*r;
        vec4 c = projectionMatrix*modelViewMatrix*vec4(p,1.); vn = cerca(pant(c)); ve = enc;
        float tw = pow(max(0., sin(t*(1.03 + sem*1.4) + sem*40.)), 12.);   // each note twinkles every few seconds
        vb = (.8 + .2*sin(t*2.2 + sem*6.)) * mix(.4, 1., d) * (1. + 1.2*vn + 2.*r + .5*pu + .9*tw); vh = hub;
        gl_PointSize = max(2., tam*px*mix(.7, 1.1, d)*(1. + vn*.9 + r*.6 + pu*.35 + enc*.9 + tw*.5)*1.5);
        gl_Position = vec4((pant(c) + tiron(pant(c)))/res*2. - 1., c.z/c.w, 1.) * c.w; }`,
    fragmentShader: /* glsl */ `${FRAG} varying float vb, vh, vn, ve;
      void main(){ vec2 q = (gl_PointCoord - .5)*3.; float r = length(q), R = mix(.62, .78, vh);
        float disco = smoothstep(R, R - .1, r), esf = sqrt(max(0., 1. - r*r/(R*R)));
        float br = exp(-r*r*mix(2.2, 1.3, vh))*mix(.16, .3, vh);
        vec3 cuerpo = mix(fuego(1.25 + vn), fuego(2.5), esf*esf) * (.55 + .75*esf);
        vec3 col = mix(cuerpo, vec3(1.7) * (.6 + .5*esf), ve);
        gl_FragColor = vec4(col * vb * disco + fuego(1.2 + vn) * vb * br + vec3(1., .08, .06) * ve * exp(-r*r*.8) * .9, 1.); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false;
  return p;
}

// U: shared uniforms { t, px, res, mouse, hov, onda }
export function crearColumna(cerebro, U) {
  semilla = 7;
  const grupo = new THREE.Group(), grado = gradoDe(cerebro), notas = cerebro.notas;
  const carpetas = [...new Set(notas.map((n) => n.c))], ALTO = 3.0;
  const pos = notas.map((n, i) => {
    const k = carpetas.indexOf(n.c), y = (azar() + azar() + azar() - 1.5) * ALTO * 0.62;
    const ang = (k / carpetas.length) * Math.PI * 2 + (azar() - 0.5) * 0.9 + y * 0.9;
    const esfera = Math.sqrt(Math.max(0.06, 1 - (y / 1.75) ** 2));
    const r = 2.3 * esfera * (0.35 + 0.65 * Math.pow(azar(), 0.7)) / (1 + Math.log1p(grado[i]) * 0.2);
    return new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r);
  });
  // Real links: one clean arc each, bowing outward instead of crossing the axis.
  const enlaces = [];
  cerebro.enlaces.forEach(([a, b]) => {
    const A = pos[a], B = pos[b], M = A.clone().lerp(B, 0.5);
    const largo = A.distanceTo(B), rr = Math.hypot(M.x, M.z) || 1;
    M.x += (M.x / rr) * largo * 0.18; M.z += (M.z / rr) * largo * 0.18;
    enlaces.push({ pts: new THREE.CatmullRomCurve3([A, M, B]).getPoints(28), alfa: 0.14 });
  });
  // Plasma strands: twisted, narrow at the bottom and open at the top, like a flame.
  const hebras = [], claros = [], lobulos = Math.max(3, Math.min(7, carpetas.length));
  for (let s = 0; s < C.N; s++) {
    // Corona: most strands gather in lobes (one per main folder direction); a quarter stay loose so the cloud keeps its hair.
    const fase = s % 4 === 3 ? azar() * 6.283 : (Math.floor(azar() * lobulos) / lobulos) * 6.283 + (azar() + azar() - 1) * 0.55, giro = (azar() - 0.3) * C.giro, ancho = 0.3 + azar() * 1.65, w = 3 + azar() * 3.5, am = 0.012 + azar() * 0.05;
    const y0 = -2.05 + azar() * 0.5, y1 = 2.05 - azar() * 0.5, guia = [];
    for (let i = 0; i <= 22; i++) {
      const y = y0 + (y1 - y0) * (i / 22), huso = 0.25 + 0.75 * ((y + 2.1) / 4.2) ** 1.4, a = fase + y * giro, rr = ancho * huso + Math.sin(y * w + fase) * am;
      guia.push(new THREE.Vector3(Math.cos(a) * rr + y * 0.05, y, Math.sin(a) * rr));
    }
    (s % 4 ? hebras : claros).push({ pts: new THREE.CatmullRomCurve3(guia).getPoints(110), alfa: (0.03 + azar() * 0.045) * C.alfa });
  }
  grupo.add(lineas(hebras, matHebras(U, C.gr, 1, 0)), lineas(claros, matHebras(U, C.gr * 1.3, 1, 0)), lineas(enlaces, matHebras(U, C.gr, 0.5, 1)));
  grupo.add(nucleo(U), brasas(U, 600));
  // Size by real links; the most-linked ~6 % (hubs) are bigger beads with a wider halo.
  const orden = [...grado].sort((x, y) => y - x), corte = Math.max(3, orden[Math.floor(orden.length * 0.06)] || 0);
  const hub = grado.map((g) => (g >= corte ? 1 : 0));
  const tam = grado.map((g, i) => (hub[i] ? 8.5 + Math.min(g, 40) * 0.12 : 2.8 + Math.sqrt(Math.min(g, 16) / 16) * 2.4));
  const puntos = nodos(pos, tam, hub, U);
  grupo.add(puntos);
  grupo.scale.set(0.85, 1.12, 0.85);
  return { grupo, pos, grado, puntos, giroBase: 0.4 };
}
