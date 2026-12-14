// Threads from terminals to the Obsidian notes they are using: an energy line from each terminal to the notes it names
// (".md" files in its recent output, or its folder/name), with sparks flowing into the note, and those notes light up
// inside the cloud. Two terminals using the same note get a shared line between them (dashes with two sparks crossing).
// Also owns the <defs> of the #cables layer: the filled port dots every cable ends on (no capsule, no ring).
import { curva, cableNube, cableEntre } from './geometria.js';
import { NS } from './dom.js';
import { S } from './strings.js';

const MAX_NOTAS = 5, CADA_MS = 1500, LINEAS = 40;

// Titles of the .md files named in some text (pure; the tests import this file).
export function titulosMd(texto) {
  const out = new Set();
  for (const m of String(texto || '').matchAll(/([\w][\w .\-áéíóúñÁÉÍÓÚÑ]*?)\.md\b/g)) {
    const t = m[1].split('/').pop().trim(); if (t.length >= 3) out.add(t.toLowerCase());
  }
  return [...out];
}

export function crearHilos({ cables, consolas, obsidian, paresProyecto = () => [] }) {
  const grupo = document.createElementNS(NS, 'g'); grupo.setAttribute('class', 'hilos-notas'); cables.prepend(grupo);
  puertos(cables);
  const usos = new Map();   // console id → { notas: number[], t }
  const trazos = new Map(); // `${console}:${nota}` → { g, base, chispa }
  const pares = new Map();  // `${a}|${b}` → { g, base, ida, vuelta } (terminals working on the same note)
  const repos = new Map();  // same shape: consoles with a Claude session in the same git repo (teal)
  let parRepo = [];         // [[idA, idB]] from repos-core.analizar
  let raf = 0, ultimoEnc = null;   // ultimoEnc: key of the note set last sent to obsidian.encender (null = must send again)

  function notasDe(c) {
    const titulos = new Set();
    try { for (const t of titulosMd(consolas.leerLineas(c, LINEAS).join('\n'))) titulos.add(t); } catch {}
    const idx = [];
    for (const t of titulos) for (const i of obsidian.buscar(t)) { if (!idx.includes(i)) idx.push(i); }
    return idx.slice(0, MAX_NOTAS);
  }
  function refrescarUsos() {
    const ahora = performance.now(), vivos = new Set();
    for (const c of consolas.lista()) {
      if (!consolas.vivo(c)) continue;
      vivos.add(c.id);
      const u = usos.get(c.id);
      if (!u || ahora - u.t > CADA_MS) usos.set(c.id, { notas: notasDe(c), t: ahora });
    }
    for (const id of [...usos.keys()]) if (!vivos.has(id)) usos.delete(id);
    // Rewriting the cloud's highlight attribute is expensive: only when the set of lit notes really changed.
    const enc = new Set([...usos.values()].flatMap((u) => u.notas)), key = [...enc].sort((a, b) => a - b).join(',');
    if (key !== ultimoEnc) { ultimoEnc = key; obsidian.encender(enc); }
  }
  // Drawing is demand-driven (no permanent rAF): something moved (pointer, wheel, resize), the cloud drew a frame (its notes
  // rotate), or the 4 Hz tick below. Many requests in a frame collapse into one draw.
  function marcar() { if (!raf && !document.hidden) raf = requestAnimationFrame(dibujar); }
  function dibujar() {
    raf = 0;
    if (document.hidden) return;
    const vivos = new Set();
    for (const c of consolas.lista()) {
      const u = usos.get(c.id); if (!u || !consolas.visible(c)) continue;
      for (const i of u.notas) {
        const p = obsidian.mundoDe(i); if (!p) continue;
        const k = `${c.id}:${i}`; vivos.add(k);
        let el = trazos.get(k);
        if (!el) { el = trazo(['hilo-nota', 'hilo-nota-chispa']); trazos.set(k, el); }
        const der = c.caja.x + c.caja.w / 2 >= 0;
        const a = { x: der ? c.caja.x : c.caja.x + c.caja.w, y: c.caja.y + c.caja.h / 2 };
        // drawn from the note to the terminal, so the sparks run out of the cloud into the card
        el.d(curva({ x: p[0], y: p[1] }, a));
      }
    }
    for (const [k, el] of trazos) if (!vivos.has(k)) { el.g.remove(); trazos.delete(k); }
    // Shared lines: two visible terminals that use at least one same note.
    const lista = consolas.lista().filter((c) => usos.get(c.id)?.notas.length && consolas.visible(c)), juntos = new Set();
    for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) {
      const A = lista[i], B = lista[j], nb = usos.get(B.id).notas;
      if (!usos.get(A.id).notas.some((n) => nb.includes(n))) continue;
      const k = `${A.id}|${B.id}`; juntos.add(k);
      let el = pares.get(k);
      if (!el) { el = trazo(['hilo-par', 'hilo-par-chispa', 'hilo-par-chispa vuelta']); pares.set(k, el); }
      el.d(cableEntre(A.caja, B.caja).d);
    }
    for (const [k, el] of pares) if (!juntos.has(k)) { el.g.remove(); pares.delete(k); }
    const juntosRepo = new Set();
    for (const [ia, ib] of parRepo) {
      const A = consolas.porId(ia), B = consolas.porId(ib);
      if (!A || !B || !consolas.visible(A) || !consolas.visible(B)) continue;
      const k = `${ia}|${ib}`; juntosRepo.add(k);
      let el = repos.get(k);
      if (!el) { el = trazo(['hilo-repo', 'hilo-repo-chispa', 'hilo-repo-chispa vuelta']); repos.set(k, el); }
      el.d(cableEntre(A.caja, B.caja).d);
    }
    // Same project (automatic teams): consoles and outside cards; a console pair already joined above is not drawn twice.
    let extra = [];
    try { extra = paresProyecto() || []; } catch {}
    for (const p of extra) {
      const num = p.k.replace(/c:/g, '');
      if (!p.a || !p.b || juntosRepo.has(num) || juntosRepo.has(p.k)) continue;
      // A pair editing the same file gets its own red line (its key changes, so it never reuses the calm one).
      const k = p.choque && p.choque.length ? `!${p.k}` : p.k;
      juntosRepo.add(k);
      let el = repos.get(k);
      if (!el) { el = p.choque && p.choque.length ? trazo(['hilo-choque', 'hilo-choque-chispa', 'hilo-choque-chispa vuelta'], true) : trazo(['hilo-repo', 'hilo-repo-chispa', 'hilo-repo-chispa vuelta']); repos.set(k, el); }
      const c = cableEntre(p.a, p.b);
      el.d(c.d);
      if (el.txt) el.rotulo({ x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2 }, p.choque.length > 1 ? S.repo.choqueVarios(p.choque) : S.repo.choque(p.choque[0]));
    }
    for (const [k, el] of repos) if (!juntosRepo.has(k)) { el.g.remove(); repos.delete(k); }
  }
  // One line = a group of stacked paths sharing the same d: the base, then spark layers (pathLength 100 for the dash math).
  function trazo(clases, conRotulo = false) {
    const g = document.createElementNS(NS, 'g'), ps = clases.map((cl, i) => {
      const p = document.createElementNS(NS, 'path'); p.setAttribute('class', cl);
      if (i) { p.setAttribute('pathLength', '100'); p.style.animationDelay = (-Math.random() * 2).toFixed(2) + 's'; }
      g.append(p); return p;
    });
    grupo.append(g);
    let ultimo = '', ultimoTxt = '';
    // An optional label in the middle of the line (a pill: background rect + text), e.g. "same file: app.js".
    const txt = conRotulo ? document.createElementNS(NS, 'text') : null, fondo = conRotulo ? document.createElementNS(NS, 'rect') : null;
    if (txt) { fondo.setAttribute('class', 'hilo-rotulo-fondo'); txt.setAttribute('class', 'hilo-rotulo'); txt.setAttribute('text-anchor', 'middle'); txt.setAttribute('dominant-baseline', 'central'); g.append(fondo, txt); }
    const rotulo = (pt, t) => {
      txt.setAttribute('x', pt.x.toFixed(1)); txt.setAttribute('y', pt.y.toFixed(1));
      if (t !== ultimoTxt) { ultimoTxt = t; txt.textContent = t; }
      const w = (txt.getComputedTextLength ? txt.getComputedTextLength() : t.length * 7) + 18;
      for (const [k, v] of [['x', pt.x - w / 2], ['y', pt.y - 12], ['width', w], ['height', 24], ['rx', 3]]) fondo.setAttribute(k, typeof v === 'number' ? v.toFixed(1) : v);
    };
    return { g, txt, rotulo, d: (d) => { if (d === ultimo) return; ultimo = d; for (const p of ps) p.setAttribute('d', d); } };
  }
  for (const ev of ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown']) document.addEventListener(ev, marcar, { capture: true, passive: true });
  addEventListener('resize', marcar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refrescarUsos(); marcar(); } });
  // The cloud rotates, so its notes move on screen only when it renders a frame: draw right after it (same rate as the cloud).
  document.addEventListener('paddock:nube-cuadro', () => { if (!document.hidden) { if (raf) { cancelAnimationFrame(raf); raf = 0; } dibujar(); } });
  // The vault changed: note indices and highlights are stale.
  document.addEventListener('paddock:nube-poner', () => { usos.clear(); ultimoEnc = null; marcar(); });
  setInterval(() => { if (document.hidden) return; refrescarUsos(); marcar(); }, 250);   // 4 Hz: new/closed consoles, outside cards, repo pairs
  marcar();
  return { repos: (p) => { parRepo = p || []; marcar(); }, mismoRepo: () => repos.size, choques: () => [...repos.keys()].filter((k) => k.startsWith('!')).length, pares: () => pares.size, cuantos: () => trazos.size, usos: () => new Map([...usos].map(([k, v]) => [k, v.notas])), cableNube };
}

// Port dots: a filled dot where a line meets a card, with a thin cut in the background color so it sits on the border.
function puertos(svg) {
  if (svg.querySelector('#puerto')) return;
  const defs = document.createElementNS(NS, 'defs');
  for (const id of ['puerto', 'puerto-ambar', 'puerto-rojo', 'puerto-gris', 'puerto-hueso', 'puerto-cian']) {
    const m = document.createElementNS(NS, 'marker');
    for (const [k, v] of [['id', id], ['viewBox', '-8 -8 16 16'], ['markerWidth', '5'], ['markerHeight', '5'], ['refX', '0'], ['refY', '0'], ['markerUnits', 'strokeWidth'], ['orient', 'auto']]) m.setAttribute(k, v);
    const halo = document.createElementNS(NS, 'circle'); halo.setAttribute('r', '7.5'); halo.setAttribute('class', 'puerto-halo');
    const punto = document.createElementNS(NS, 'circle'); punto.setAttribute('r', '4.5'); punto.setAttribute('class', 'puerto-punto');
    const brillo = document.createElementNS(NS, 'circle'); brillo.setAttribute('r', '1.6'); brillo.setAttribute('cx', '-1.1'); brillo.setAttribute('cy', '-1.1'); brillo.setAttribute('class', 'puerto-brillo');
    m.append(halo, punto, brillo); defs.append(m);
  }
  svg.prepend(defs);
}

