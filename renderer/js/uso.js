// "Usage" panel (right rail): tokens per day for the last 30 days as stacked bars (by console or by model), this month's total and the
// top 5 folders. Drawn by hand in SVG: thin bars, faint grid, tooltip with the numbers. The transcripts are read in a worker (main process).
import { h, base, corta, NS } from './dom.js';
import { icono } from './iconos.js';
import { S } from './strings.js';
import { armarBarras, formatoTokens, formatoUsd, pesoSegmento, techo, METRICAS } from './uso-core.js';

// calm, desaturated series (the accent is not a data color: it stays for what is active)
const COLORES = ['#D4D4D8', '#8FA3BF', '#9DB89A', '#C9B48A', '#A99BBE', '#C49AAE'];
const COLOR_OTRAS = '#5E5E64';
const se = (tag, at = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };

export function crearUso({ consolas, home, alAbrir = () => {} }) {
  let abierto = false, datos = null, modo = 'consolas', metrica = 'todo', cargando = false, error = '';
  const total = h('span', { class: 'guardado ver mapa-total' });
  const cuerpo = h('div', { class: 'mapa-cuerpo uso-cuerpo' });
  const el = h('aside', { class: 'mapa uso', role: 'dialog', 'aria-label': S.uso.aria, hidden: true },
    h('header', {}, h('b', {}, S.uso.titulo), total, h('span', { class: 'hueco' }),
      h('button', { class: 'b-icono', title: S.uso.cerrar, 'aria-label': S.uso.cerrar, on: { click: () => cerrar() } }, icono('cerrar', 15))),
    cuerpo);
  document.body.append(el);
  let tip = null;

  const colorDe = (series, clave) => (clave === null ? COLOR_OTRAS : COLORES[series.indexOf(clave) % COLORES.length]);
  const segmentos = (opciones, valor, fn) => h('div', { class: 'segmentado', role: 'group' }, opciones.map(([v, txt]) =>
    h('button', { class: v === valor ? 'on' : '', 'aria-pressed': String(v === valor), on: { click: () => fn(v) } }, txt)));

  function grafico() {
    const claves = modo === 'modelos' ? datos.modelos : datos.consolas;
    const g = armarBarras(datos.dias, modo, claves, metrica);
    const W = 340, H = 210, izq = 34, der = 6, arriba = 8, abajo = 20, ancho = W - izq - der, alto = H - arriba - abajo;
    const tope = techo(g.max), n = g.barras.length, paso = ancho / n, grosor = Math.max(3, Math.min(8, paso - 3));
    const svg = se('svg', { class: 'uso-svg', viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': S.uso.ultimos });
    for (let i = 0; i <= 4; i++) {
      const y = arriba + alto - (alto * i) / 4;
      svg.append(se('line', { x1: izq, x2: W - der, y1: y, y2: y, class: 'uso-grilla' }));
      const t = se('text', { x: izq - 5, y: y + 3, class: 'uso-eje', 'text-anchor': 'end' }); t.textContent = formatoTokens((tope * i) / 4); svg.append(t);
    }
    g.barras.forEach((b, i) => {
      const x = izq + paso * i + (paso - grosor) / 2;
      let y = arriba + alto;
      const grupo = se('g', { class: 'uso-barra', 'data-dia': b.dia });
      grupo.append(se('rect', { x: izq + paso * i, y: arriba, width: paso, height: alto, class: 'uso-zona' }));
      for (const p of b.partes) {
        if (p.valor <= 0) continue;
        const hh = Math.max(1, (alto * p.valor) / tope); y -= hh;
        grupo.append(se('rect', { x, y, width: grosor, height: hh, rx: 1, fill: colorDe(g.series, p.clave), class: 'uso-seg' }));
      }
      grupo.addEventListener('pointerenter', (e) => mostrarTip(e, b, g)); grupo.addEventListener('pointermove', (e) => moverTip(e));
      grupo.addEventListener('pointerleave', ocultarTip);
      svg.append(grupo);
      if (i % 7 === 0 ? i < n - 4 : i === n - 1) { const t = se('text', { x: x + grosor / 2, y: H - 5, class: 'uso-eje', 'text-anchor': i === n - 1 ? 'end' : 'middle' }); t.textContent = b.dia.slice(5); svg.append(t); }
    });
    return { svg, g };
  }

  function mostrarTip(e, b, g) {
    ocultarTip();
    const filas = b.partes.filter((p) => p.valor > 0).map((p) => h('div', { class: 'uso-tip-fila' }, h('i', { style: { background: colorDe(g.series, p.clave) } }), h('span', {}, p.clave === null ? S.uso.otras : p.clave), h('b', {}, formatoTokens(p.valor))));
    const dia = datos.dias.find((d) => d.dia === b.dia);
    const det = [0, 0, 0, 0]; for (const v of Object.values(dia.porModelo)) for (let i = 0; i < 4; i++) det[i] += v[i];
    tip = h('div', { class: 'uso-tip' }, h('div', { class: 'uso-tip-t' }, b.dia, h('b', {}, formatoTokens(b.total))),
      ...(filas.length ? filas : [h('small', {}, '—')]),
      dia.costo > 0 ? h('small', { class: 'uso-tip-det' }, `${S.uso.costo}: ${dia.costoParcial ? '≥' : ''}${formatoUsd(dia.costo)}`) : '',
      b.total ? h('small', { class: 'uso-tip-det' }, `${S.uso.entrada} ${formatoTokens(det[0])} · ${S.uso.salida} ${formatoTokens(det[1])} · ${S.uso.cacheLeida} ${formatoTokens(det[2])} · ${S.uso.cacheCreada} ${formatoTokens(det[3])}`) : '');
    document.body.append(tip); moverTip(e);
  }
  function moverTip(e) { if (!tip) return; tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX - tip.offsetWidth - 14 < 8 ? e.clientX + 14 : e.clientX - tip.offsetWidth - 14)) + 'px'; tip.style.top = Math.max(8, Math.min(innerHeight - tip.offsetHeight - 8, e.clientY - 20)) + 'px'; }
  function ocultarTip() { if (tip) { tip.remove(); tip = null; } }

  function pintar() {
    ocultarTip();
    if (!datos) { cuerpo.replaceChildren(h('p', { class: 'mapa-vacio' }, error || S.uso.leyendo)); total.textContent = ''; return; }
    if (!datos.archivos) { cuerpo.replaceChildren(h('div', { class: 'mapa-vacio' }, h('b', {}, S.uso.sinDatos), h('br'), S.uso.sinDatosTexto)); total.textContent = ''; return; }
    const mes = metrica === 'todo' ? datos.mes.total.reduce((a, b) => a + b, 0) : pesoSegmento(datos.mes.total, metrica);
    total.textContent = S.uso.archivos(datos.archivos);
    const { svg, g } = grafico();
    const leyenda = h('div', { class: 'uso-leyenda' }, [...g.series.map((k) => [k, k]), ...(g.hayOtras ? [[null, S.uso.otras]] : [])].map(([k, t]) => h('span', {}, h('i', { style: { background: colorDe(g.series, k) } }), t)));
    const topCarpetas = datos.carpetas.map((c) => ({ ruta: c.ruta, n: metrica === 'todo' ? c.total.reduce((a, b) => a + b, 0) : pesoSegmento(c.total, metrica) }));
    const maxC = Math.max(1, ...topCarpetas.map((c) => c.n));
    const rango = datos.dias.reduce((s, d) => s + (d.costo || 0), 0);   // estimated USD of the shown range
    cuerpo.replaceChildren(
      h('div', { class: 'uso-mes' }, h('small', {}, S.uso.mes(datos.mes.etiqueta)), h('div', { class: 'uso-mes-n' }, h('b', {}, formatoTokens(mes)), h('span', {}, S.uso.tokens),
        datos.mes.costo > 0 ? h('span', { class: 'uso-usd', title: S.uso.costoTitulo }, `${datos.mes.costoParcial ? '≥' : ''}${formatoUsd(datos.mes.costo)}`) : '')),
      h('div', { class: 'uso-controles' },
        segmentos([['consolas', S.uso.porConsola], ['modelos', S.uso.porModelo]], modo, (v) => { modo = v; pintar(); }),
        segmentos(METRICAS.map((m) => [m, S.uso.metricas[m]]), metrica, (v) => { metrica = v; pintar(); })),
      h('div', { class: 'uso-titulo' }, S.uso.ultimos, rango > 0 ? h('span', { class: 'uso-usd', title: S.uso.costoTitulo }, S.uso.costoRango(formatoUsd(rango))) : ''), svg, leyenda,
      h('div', { class: 'uso-titulo' }, S.uso.carpetas),
      h('div', { class: 'uso-carpetas' }, topCarpetas.length ? topCarpetas.map((c) => h('div', { class: 'uso-carpeta', title: corta(c.ruta, home) },
        h('span', { class: 'uso-carpeta-n' }, base(c.ruta) || '/'), h('span', { class: 'uso-carpeta-barra' }, h('i', { style: { width: (100 * c.n / maxC) + '%' } })), h('b', {}, formatoTokens(c.n)))) : h('p', { class: 'mapa-vacio' }, '—')));
  }

  async function cargar() {
    if (cargando) return;
    cargando = true; error = '';
    try {
      // session id → console name, so the bars can be split by console
      const sesiones = {};
      for (const c of consolas.ordenadas()) if (c.sessionId) sesiones[c.sessionId] = c.nombre;
      const r = await window.paddock.uso.leer(sesiones, S.uso.otras);
      if (r.ok) datos = r; else error = `${S.uso.error}: ${r.error}`;
    } catch (e) { error = S.uso.error; }
    cargando = false; if (abierto) pintar();
  }
  const esc = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.velo-dialogo')) { e.preventDefault(); cerrar(); } };
  function abrir() {
    alAbrir(); abierto = true; el.hidden = false; requestAnimationFrame(() => el.classList.add('abierto'));
    document.body.classList.add('uso-abierto'); addEventListener('keydown', esc, true); pintar(); cargar();
  }
  function cerrar() {
    abierto = false; ocultarTip(); el.classList.remove('abierto'); document.body.classList.remove('uso-abierto'); removeEventListener('keydown', esc, true);
    setTimeout(() => { if (!abierto) el.hidden = true; }, 180);
  }
  return { abrir, cerrar, alternar: () => (abierto ? cerrar() : abrir()), cargar, get abierto() { return abierto; }, get datos() { return datos; } };
}
