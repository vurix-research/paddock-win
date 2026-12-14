// Steps of prueba/sonda-premium.js, one block per feature (each block checks what its feature draws).
module.exports = async function pasos({ win, js, ok, foto, espera }) {
  console.log('M6 type tokens:');
  const t = await js(`(() => { const cs = getComputedStyle(document.documentElement); const tam = new Set(); for (const e of document.querySelectorAll('body *')) { if (e.closest('.xterm') || !e.getClientRects().length) continue; const f = parseFloat(getComputedStyle(e).fontSize); if (e.textContent.trim() && e.children.length === 0) tam.add(f); }
    return { fs11: cs.getPropertyValue('--fs-11').trim(), e2: cs.getPropertyValue('--e-2').trim(), tam: [...tam].sort((a, b) => a - b) }; })()`);
  ok(t.fs11 === '11px' && t.e2 === '8px', 'tokens --fs-* and --e-* are defined');
  ok(t.tam.every((x) => [11, 12, 13, 16, 22].includes(x)), `visible text uses only the scale: ${t.tam.join(' / ')}`);
  await foto(win, 'sonda-1-tablero.png');

  console.log('Liquid Glass:');
  const v = await js('__paddock.vidrio()');
  ok(v.paneles >= 4 && v.conLente >= 4 && v.filtros >= 2 && !v.roto, `lens filters built per pane size: ${v.conLente}/${v.paneles} panes, ${v.filtros} filters`);
  const riel = await js(`(() => { const e = document.querySelector('.riel'), cs = getComputedStyle(e), id = (e.style.getPropertyValue('--lente').match(/#([^)]+)/) || [])[1], f = id && document.getElementById(id);
    const r = e.getBoundingClientRect(); return { bf: cs.backdropFilter, sombra: cs.boxShadow.includes('inset'), fw: f && +f.getAttribute('width'), fh: f && +f.getAttribute('height'), w: e.offsetWidth, h: e.offsetHeight,
      escala: f && +f.querySelector('feDisplacementMap').getAttribute('scale'), mapa: f && f.querySelector('feImage').getAttribute('href').slice(0, 24), x: r.left, y: r.top }; })()`);
  ok(/url\(.*\) blur\(3px\) saturate\(1\.7\)/.test(riel.bf), `rail backdrop-filter = lens + blur 3 + saturate 1.7 (${riel.bf})`);
  ok(Math.abs(riel.fw - riel.w) <= 2 && Math.abs(riel.fh - riel.h) <= 2 && riel.escala === 48 && riel.mapa.startsWith('data:image/svg+xml'), `filter sized to the pane (${riel.fw}x${riel.fh} for ${riel.w}x${riel.h}), scale ${riel.escala}`);
  ok(riel.sombra, 'specular edge (inset shadows) on the rail');
  const solida = await js(`(() => { const c = document.querySelector('.consola'); const cs = getComputedStyle(c); return cs.backdropFilter === 'none' && !/rgba\\(.*, 0\\.[0-6]/.test(cs.backgroundColor); })()`);
  ok(solida, 'terminal cards stay solid (no backdrop filter)');
  // The glass must not come out empty or flat. A striped sheet goes behind the rail; then the same region is read three ways:
  // lens + blur, blur alone (no --lente) and no backdrop filter. The three must differ, and the lens only along the rim.
  await js(`(() => { const d = document.createElement('div'); d.id = 'sonda-rayas'; d.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:100vh;z-index:1;pointer-events:none;background:repeating-linear-gradient(45deg,#fff 0 6px,#000 6px 12px)'; document.body.append(d); })()`);
  await espera(1500);   // software rendering is slow to redraw a backdrop
  const muestra = async () => { const img = (await win.webContents.capturePage()).crop({ x: Math.round(riel.x), y: Math.round(riel.y), width: Math.round(riel.w), height: Math.round(riel.h) }); return { px: Buffer.from(img.toBitmap()), w: img.getSize().width, h: img.getSize().height }; };
  const difs = (p, q) => { let borde = 0, centro = 0; const m = 22; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = (y * p.w + x) * 4; if (Math.abs(p.px[i] - q.px[i]) + Math.abs(p.px[i + 1] - q.px[i + 1]) + Math.abs(p.px[i + 2] - q.px[i + 2]) > 24) { if (x < m || y < m || x >= p.w - m || y >= p.h - m) borde++; else centro++; } } return { borde, centro }; };
  const conLente = await muestra();
  await js(`(() => { const e = document.querySelector('.riel'); e.dataset.l = e.style.getPropertyValue('--lente'); e.style.removeProperty('--lente'); })()`); await espera(1200);
  const soloBlur = await muestra();
  await js(`document.querySelector('.riel').style.backdropFilter = 'none'`); await espera(1200);
  const nada = await muestra();
  await js(`(() => { const e = document.querySelector('.riel'); e.style.backdropFilter = ''; e.style.setProperty('--lente', e.dataset.l); document.getElementById('sonda-rayas').remove(); })()`); await espera(300);
  const d1 = difs(conLente, soloBlur), d2 = difs(soloBlur, nada);
  ok(d2.borde + d2.centro > 200, `the blur works on what is behind the pane (${d2.borde + d2.centro} pixels change against no filter)`);
  ok(d1.borde > 100, `the lens bends the rim (${d1.borde} rim pixels differ from the plain blur, ${d1.centro} in the middle)`);
  ok(d1.centro < d1.borde, 'the middle of the pane stays clean');
  await js('__paddock.ponerVidrio(false)'); await espera(400);
  const off = await js(`(() => { const e = document.querySelector('.riel'), cs = getComputedStyle(e); return { bf: cs.backdropFilter, lente: e.style.getPropertyValue('--lente'), v: __paddock.vidrio() }; })()`);
  ok(off.bf === 'none' && !off.lente && off.v.conLente === 0, 'low-power mode: no lens, no blur, solid panes');
  await foto(win, 'sonda-2-sin-vidrio.png');
  await js('__paddock.ponerVidrio(true)'); await espera(400);
  ok((await js('__paddock.vidrio()')).conLente >= 4, 'glass back on: the lens returns');

  console.log('Color per agent:');
  const col = await js(`[...document.querySelectorAll('.consola')].map((e) => { const id = e.dataset.id, ag = e.style.getPropertyValue('--ag'), b = e.querySelector('.bola-ag'); return { ag, bola: b ? getComputedStyle(b).backgroundColor : '', borde: getComputedStyle(e).borderTopColor }; })`);
  const hilos = await js(`[...document.querySelectorAll('#cables path.cable')].map((p) => ({ ag: p.style.getPropertyValue('--ag'), trazo: getComputedStyle(p).stroke }))`);
  ok(col.length === 4 && new Set(col.map((c) => c.ag)).size === 4 && col.every((c) => /^#[0-9A-F]{6}$/.test(c.ag)), `each card has its own color: ${col.map((c) => c.ag).join(' ')}`);
  ok(col.every((c) => c.bola && c.bola !== 'rgba(0, 0, 0, 0)') && new Set(col.map((c) => c.bola)).size === 4, 'the ball in the header is painted with it');
  ok(new Set(col.map((c) => c.borde)).size === 4, 'the edge of the card carries it');
  ok(hilos.length >= 4 && hilos.every((h) => h.ag) && new Set(hilos.map((h) => h.trazo)).size >= 4, `the thread of each card carries it (${hilos.length} threads)`);
};
