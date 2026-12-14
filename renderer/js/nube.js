// WebGL layer of the cloud: a fixed canvas behind the consoles that follows the board's pan and zoom.
// The vault can be switched live (poner) without rebuilding the canvas.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { crearColumna } from './cerebro3d.js';
import { crearLineas3d } from './lineas3d.js';
import { NUBE } from './geometria.js';

const MEDIO_ALTO = 1.75; // half the column height, in scene units

export function crearNube({ lienzo, quieto }) {
  const render = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, alpha: false, powerPreference: 'high-performance' });   // MSAA lives in the composer target; no preserved buffer (it forces a full-frame copy every frame)
  render.toneMapping = THREE.ACESFilmicToneMapping; render.toneMappingExposure = 1.15; // HDR: highlights roll off like film instead of clipping to a white blob
  render.setClearColor(0x000000, 1); // black: the canvas blends with 'screen' so the grid shows through
  const escena = new THREE.Scene(), camara = new THREE.PerspectiveCamera(29, 1, 0.1, 100);
  const uT = { value: 0 }, uPx = { value: 1 }, uRes = { value: new THREE.Vector2(1, 1) };
  const U = { t: uT, px: uPx, res: uRes, mouse: { value: new THREE.Vector2(-9999, -9999) }, hov: { value: 0 }, onda: { value: -1 } };
  let raton = null, hovMeta = 0, ondaT0 = -1, inclX = 0, inclY = 0;
  const comp = new EffectComposer(render, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  comp.addPass(new RenderPass(escena, camara));
  const lineas = crearLineas3d({ quieto, alCambio: () => pedir() });   // the energy lines, drawn over the core with the same bloom and tone mapping
  const pasoLineas = new RenderPass(lineas.escena, lineas.camara); pasoLineas.clear = false; comp.addPass(pasoLineas);
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.5, 0.45));
  comp.addPass(new OutputPass());
  let centro = null, ancho = 1, alto = 1, dpr = 1, gesto = false, vista = { ox: 0, oy: 0, z: 1 };
  const v3 = new THREE.Vector3();

  function liberar(obj) {
    obj.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }
  function poner(cerebro) {
    if (centro) { escena.remove(centro.grupo); liberar(centro.grupo); centro = null; }
    if (cerebro && cerebro.notas.length) { centro = crearColumna(cerebro, U); escena.add(centro.grupo); }
    document.dispatchEvent(new Event('paddock:nube-poner'));   // lets the threads (hilos.js) re-send which notes are lit
    pedir(true);
  }
  // Pixel ratio: at least 1.25x (supersampling: smooth lines and dots), capped for integrated GPUs; 1x while the view is zoomed
  // far out (the column is tiny) or being panned/zoomed (motion hides the softness), so a gesture costs less fill rate.
  function dprObjetivo() {
    if (gesto || vista.z < 0.4) return 1;
    return Math.min(Math.max(devicePixelRatio || 1, 1.25), ancho * alto > 1.3e6 ? 1.25 : 1.5);   // big windows on an integrated GPU: fill rate is what freezes the board
  }
  function aplicarDpr() {
    const d = dprObjetivo(); if (d === dpr && render.getPixelRatio() === d) return false;
    dpr = d; render.setPixelRatio(dpr); render.setSize(ancho, alto, false); comp.setPixelRatio(dpr); comp.setSize(ancho, alto);
    uRes.value.set(ancho * dpr, alto * dpr); U.mouse.value.set(raton ? raton[0] * dpr : -9999, raton ? (alto - raton[1]) * dpr : -9999);
    return true;
  }
  function medir() {
    const r = lienzo.getBoundingClientRect(); ancho = Math.max(1, r.width); alto = Math.max(1, r.height);
    dpr = 0; aplicarDpr();   // dpr = 0 forces the buffers to be resized to the new css size
    camara.aspect = ancho / alto;
    encuadrar();
  }
  // The column is NUBE.h world px tall; on screen NUBE.h * zoom, centered where world 0,0 falls.
  function encuadrar() {
    const k = (NUBE.h * vista.z) / (2 * MEDIO_ALTO);
    const dist = alto / (2 * Math.tan((camara.fov * Math.PI) / 360) * k);
    camara.near = dist * 0.05; camara.far = dist * 20;
    camara.position.set(0, 0.04, 1).normalize().multiplyScalar(dist);
    camara.lookAt(0, 0, 0);
    camara.setViewOffset(ancho, alto, ancho / 2 - vista.ox, alto / 2 - vista.oy, ancho, alto);
    camara.updateProjectionMatrix(); camara.updateMatrixWorld();
    uPx.value = dpr * Math.min(2.2, (NUBE.h * vista.z) / 558);
  }

  // Frame budget: 30 fps while the user interacts (hover, click wave, easing), 15 fps when the cloud only drifts on its own.
  // A pan/zoom or a new request from the user ('urgente') renders on the next display frame. Animation is time-based, so the
  // lower rate changes smoothness, never speed. Paused while hidden, in focus mode (canvas display:none) or scrolled out of view.
  const DT_ACTIVO = 1000 / 30, DT_REPOSO = 1000 / 15;
  const t0 = performance.now(); let pendiente = false, visible = true, enPantalla = true, ultimo = 0, espera = 0, tGesto = 0, ultAhora = 0, tPuntero = 0, foco = false;
  const activa = () => visible && enPantalla && !document.body.classList.contains('modo-foco');
  function cuadro(ahora) {
    pendiente = false;
    if (!activa()) return;   // resumed by the visibility/intersection observers
    const dt = Math.min(100, ahora - (ultAhora || ahora - 16.7)); ultAhora = ahora; ultimo = ahora;
    const k = (r) => 1 - (1 - r) ** (dt / 16.7);   // per-frame easing factor, corrected for the actual frame time
    const t = quieto ? 6 : (ahora - t0) / 1000;
    uT.value = 8 + t;
    // pointer: ease the hover amount, tilt toward the cursor; shockwave runs 0→1 over 1.6 s after a click
    const h = U.hov.value + (hovMeta - U.hov.value) * k(0.08); U.hov.value = Math.abs(h - hovMeta) < 0.002 ? hovMeta : h;
    const tx = raton && !quieto ? (raton[1] / alto - 0.5) * 0.25 : 0, ty = raton && !quieto ? (raton[0] / ancho - 0.5) * 0.35 : 0;
    inclX += (tx - inclX) * k(0.05); inclY += (ty - inclY) * k(0.05);
    U.onda.value = ondaT0 < 0 ? -1 : (ahora - ondaT0) / 1600; if (U.onda.value > 1) { U.onda.value = -1; ondaT0 = -1; }
    lineas.actualizar(vista.ox, vista.oy, vista.z, ancho, alto, 8 + t);
    if (centro) { centro.grupo.rotation.set(inclX, centro.giroBase + t * 0.45 + inclY, 0); centro.grupo.updateMatrixWorld(); }
    comp.render();
    document.dispatchEvent(new Event('paddock:nube-cuadro'));   // the notes moved on screen: the threads (hilos.js) follow
    const moviendo = Math.abs(U.hov.value - hovMeta) > 0 || ondaT0 >= 0 || Math.abs(inclX - tx) > 0.001 || Math.abs(inclY - ty) > 0.001;
    if ((!quieto || moviendo) && (centro || lineas.cuantas())) pedir();
  }
  function interactiva() { return gesto || performance.now() - tPuntero < 1500 || ondaT0 >= 0 || U.hov.value !== hovMeta || Math.abs(inclX) + Math.abs(inclY) > 0.001; }
  // urgente: render on the next display frame (pan/zoom, click wave); otherwise wait out the frame-rate cap.
  function pedir(urgente = false) {
    if (!activa()) return;
    const resto = urgente ? 0 : (interactiva() ? DT_ACTIVO : DT_REPOSO) - (performance.now() - ultimo);
    if (pendiente) { if (urgente && espera) { clearTimeout(espera); espera = 0; requestAnimationFrame(cuadro); } return; }
    pendiente = true;
    if (resto > 4) espera = setTimeout(() => { espera = 0; requestAnimationFrame(cuadro); }, resto - 4); else requestAnimationFrame(cuadro);
  }
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; if (visible) pedir(true); });
  // Not on screen (display:none in focus mode, covered by being scrolled away): stop drawing; resume the moment it shows again.
  new IntersectionObserver((es) => { enPantalla = es[es.length - 1].isIntersecting; if (enPantalla) pedir(true); }).observe(lienzo);
  new MutationObserver(() => { const f = document.body.classList.contains('modo-foco'); if (f !== foco) { foco = f; pedir(true); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  medir();
  new ResizeObserver(() => { const r = lienzo.getBoundingClientRect(); if (Math.abs(r.width - ancho) > 0.5 || Math.abs(r.height - alto) > 0.5) { medir(); pedir(true); } }).observe(lienzo);

  return {
    poner,
    // Pointer over the board (canvas px), or null when it leaves: the column leans toward it and the strands bend to it.
    puntero(x, y) {
      raton = x == null ? null : [x, y]; hovMeta = raton ? 1 : 0; tPuntero = performance.now();
      if (raton) U.mouse.value.set(x * dpr, (alto - y) * dpr);
      pedir(!raton);   // leaving: ease back out right away; moving: follow the 30 fps cap
    },
    // A shockwave of light from the core (on a click).
    pulso() { if (!quieto) { ondaT0 = performance.now(); pedir(true); } },
    ponerVista(ox, oy, z) {
      if (vista.ox === ox && vista.oy === oy && vista.z === z) return;
      vista = { ox, oy, z };
      // where the cloud sits on screen (the light theme draws it in a dark island that follows it; unused in the dark theme)
      { const t = lienzo.parentElement || lienzo; t.style.setProperty('--nx', `${ox}px`); t.style.setProperty('--ny', `${oy}px`); t.style.setProperty('--nr', `${Math.round(NUBE.h * z * 0.95)}px`); }
      // Gesture: 1x pixel ratio until the view has been still for 150 ms (then back to full quality, one extra frame).
      const ya = gesto; gesto = true; if (!ya) aplicarDpr();
      clearTimeout(tGesto); tGesto = setTimeout(() => { gesto = false; if (aplicarDpr()) encuadrar(); pedir(true); }, 150);
      encuadrar(); pedir(true);
    },
    // Canvas position of note i (for the automated tests and for anchoring cards), or null.
    posicionDe(i) {
      if (!centro || !centro.pos[i]) return null;
      v3.copy(centro.pos[i]).applyMatrix4(centro.grupo.matrixWorld).project(camara);
      return [(v3.x * 0.5 + 0.5) * ancho, (-v3.y * 0.5 + 0.5) * alto];
    },
    // Lights the notes in `indices` (red, bigger). Pass an empty set to turn everything off.
    encender(indices) {
      if (!centro) return;
      const a = centro.puntos.geometry.getAttribute('enc');
      for (let i = 0; i < a.count; i++) a.setX(i, indices.has(i) ? 1 : 0);
      a.needsUpdate = true; pedir();
    },
    // Position of note i in board (world) coordinates, or null.
    mundoDe(i) {
      const p = this.posicionDe(i); if (!p) return null;
      return [(p[0] - vista.ox) / vista.z, (p[1] - vista.oy) / vista.z]; // the world origin sits at (ox, oy) on the canvas
    },
    // Index of the note under the pointer (canvas coordinates), or null.
    notaEn(x, y) {
      if (!centro) return null;
      let mejor = null, dm = 10;
      centro.pos.forEach((p, i) => {
        v3.copy(p).applyMatrix4(centro.grupo.matrixWorld).project(camara);
        const d = Math.hypot((v3.x * 0.5 + 0.5) * ancho - x, (-v3.y * 0.5 + 0.5) * alto - y);
        if (d < dm) { dm = d; mejor = i; }
      });
      return mejor;
    },
  };
}
