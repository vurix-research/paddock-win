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

  console.log('M4 order bar as a palette:');
  await js('__paddock.enfocarId(__paddock.estados()[0].id)'); await espera(200);
  await js('__paddock.barraEnfocar()'); await espera(900);
  for (let k = 0; k < 20 && (await js(`document.querySelector('.menciones').getAnimations().length`)); k++) await espera(200);   // the spring ends late without a GPU
  const m4 = await js(`(() => { const p = document.querySelector('.orden-pildora'), l = document.querySelector('.menciones'), r = p.getBoundingClientRect(), lr = l.getBoundingClientRect(), chip = document.querySelector('.orden-chip');
    return { alto: r.height, radio: getComputedStyle(p).borderRadius, modo: __paddock.barraModo(), oculta: l.hidden, grupos: [...l.querySelectorAll('.titulo-sec')].map((e) => e.textContent), agentes: l.querySelectorAll('.mencion:not(.accion-m)').length,
      acciones: [...l.querySelectorAll('.accion-m')].map((e) => e.dataset.accion), teclas: l.querySelectorAll('.mencion kbd').length, pie: !!l.querySelector('.orden-pie kbd'), chip: chip && !chip.hidden ? chip.textContent : '', bola: !!(chip && chip.querySelector('.bola-ag')),
      estados: [...l.querySelectorAll('.mencion .mencion-estado')].map((e) => e.textContent).filter(Boolean).length, bajoDe: lr.top >= r.bottom, enVentana: lr.bottom <= innerHeight && lr.left >= 0, lente: !!l.style.getPropertyValue('--lente'),
      filaAlto: l.querySelector('.mencion').getBoundingClientRect().height, sel: (l.querySelector('.mencion.sel b') || {}).textContent, enviar: !!document.querySelector('.orden-enviar'), desborda: [...l.querySelectorAll('.mencion')].some((e) => e.scrollWidth > e.clientWidth + 1) }; })()`);
  ok(m4.alto === 44 && m4.radio === '22px', `capsule 44 px high, radius 22 (${m4.alto}, ${m4.radio})`);
  ok(m4.modo === 'paleta' && !m4.oculta && m4.grupos.join('/') === 'Agents/Actions', `panel open with groups ${m4.grupos.join(' / ')}`);
  ok(m4.agentes >= 5 && m4.estados >= 4 && m4.teclas >= 5 && m4.filaAlto === 36, `${m4.agentes} target rows (4 agents, teams, all) with state and key, 36 px each`);
  ok(m4.acciones.includes('pausa') && m4.acciones.some((a) => a.startsWith('relay')), `actions: ${m4.acciones.join(', ')}`);
  ok(m4.pie && m4.enviar, 'footer with the keys, send button in the capsule');
  ok(m4.chip && m4.bola && m4.chip === m4.sel, `target chip with the ball of the agent: ${m4.chip}`);
  ok(m4.bajoDe && m4.enVentana && m4.lente && !m4.desborda, 'the panel opens under the capsule, inside the window, with its lens, no clipped rows');
  await foto(win, 'sonda-3-ordenes.png');
  const tecla = (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); };
  tecla('Down'); await espera(250);
  const b1 = await js('__paddock.barraDestino()');
  tecla('Tab'); await espera(250);
  const b2 = await js('__paddock.barraDestino()');
  tecla('Tab'); await espera(250);
  const b3 = await js('__paddock.barraDestino()');
  ok(b1.length === 1 && b1[0] !== m4.chip, `arrow down picks the next agent (${m4.chip} → ${b1[0]})`);
  ok(b2.length === 4 && b3.join() === b1.join(), `Tab switches between one agent and all (${b2.length} → ${b3.length})`);
  await js(`__paddock.barraEscribir('echo SONDA-M4')`); await espera(200);
  tecla('Enter'); await espera(900);
  const lleg = await js(`(() => { const e = __paddock.estados(); const i = e.findIndex((c) => c.nombre === ${JSON.stringify('')} ); return e.map((c, k) => [c.nombre, __paddock.texto(k).includes('SONDA-M4')]); })()`);
  ok(lleg.filter((x) => x[1]).length === 1 && lleg.find((x) => x[1])[0] === b1[0], `Enter sends the order only to the chosen agent (${lleg.filter((x) => x[1]).map((x) => x[0]).join(', ')})`);
  tecla('Escape'); await espera(300);
  ok(await js(`document.querySelector('.menciones').hidden`), 'Esc closes the panel');
  tecla('Escape'); await espera(200);

  console.log('F1 Radio:');
  const ids = (await js('__paddock.estados()')).map((c) => c.id);
  const hook = async (consola, estado, mensaje) => { win.webContents.send('hook:evento', { consola, estado, mensaje, evento: 'Notification' }); await espera(200); };
  await hook(ids[0], 'necesita', 'Claude needs your permission to use Bash');
  await espera(1100);
  await hook(ids[1], 'necesita', 'Claude has a question: which branch should I use?');
  const cont = await js('__paddock.contador()');
  ok(cont.visible && cont.n === '2', `the pill counts who needs you (${cont.n})`);
  await js(`document.querySelector('#necesitan').click()`); await espera(1300);
  const r1 = await js(`(() => { const e = document.querySelector('.radio'), b = e.getBoundingClientRect(), p = document.querySelector('.orden-pildora').getBoundingClientRect();
    return { abierto: !e.hidden, filas: [...e.querySelectorAll('.radio-fila b')].map((x) => x.textContent), tipos: [...e.querySelectorAll('.radio-fila small')].map((x) => x.textContent), cuenta: e.querySelector('.radio-cuenta').textContent,
      botones: [...e.querySelectorAll('.radio-acciones kbd')].map((x) => x.textContent), texto: (e.querySelector('.radio-texto') || {}).textContent, lineas: !!e.querySelector('.radio-codigo.terminal'), pie: e.querySelector('.radio-pie').textContent,
      bajoBarra: b.top >= p.bottom, enVentana: b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, fondo: getComputedStyle(e).backdropFilter, lente: !!e.style.getPropertyValue('--lente'), foco: document.activeElement === e,
      desborda: [...e.querySelectorAll('.radio-fila, .radio-pie, .radio-cab')].some((x) => x.scrollWidth > x.clientWidth + 1) }; })()`);
  const nombres = (await js('__paddock.estados()')).map((c) => c.nombre);
  ok(r1.abierto && r1.filas.join() === [nombres[0], nombres[1]].join() && r1.cuenta === '2 waiting', `the pill opens the Radio; longest wait first: ${r1.filas.join(', ')} (${r1.cuenta})`);
  ok(r1.tipos.join() === 'Permission,Question', `kind of each request: ${r1.tipos.join(', ')}`);
  ok(r1.botones.join() === 'S,N,R,Enter' && /permission to use Bash/.test(r1.texto) && r1.lineas, `the request in view shows its text, the last lines of its terminal and the keys ${r1.botones.join(' ')}`);
  ok(r1.bajoBarra && r1.enVentana && !r1.desborda && r1.foco, 'the tray opens under the order bar, inside the window, nothing clipped, with the keyboard');
  ok(/blur/.test(r1.fondo) && r1.lente, `the tray is glass with its lens (${r1.fondo.slice(0, 40)}…)`);
  await foto(win, 'sonda-4-radio.png');
  const tk = (keyCode) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode }); win.webContents.sendInputEvent({ type: 'char', keyCode }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode }); };
  // S: key "1" goes to the terminal of the first one (the sim is `cat`: the terminal echoes it)
  const antes0 = await js('__paddock.texto(0)');
  tk('s'); await espera(700);
  const tras0 = await js('__paddock.texto(0)');
  ok(!/\n1\n/.test(antes0) && tras0.replace(/\n+$/, '') === antes0.replace(/\n+$/, '') + '\n1', 'S sends the key 1 to that terminal, and nothing else');
  tk('s'); await espera(400);
  ok((await js('__paddock.texto(0)')) === tras0, 'a second S on a request already answered sends nothing');
  const r2 = await js(`(() => { const e = document.querySelector('.radio'); return { sel: e.querySelector('.radio-fila.sel b').textContent, enviada: e.querySelector('.radio-fila.enviada b').textContent, botones: [...e.querySelectorAll('.radio-acciones kbd')].map((x) => x.textContent) }; })()`);
  ok(r2.sel === nombres[1] && r2.enviada === nombres[0] && r2.botones.join() === 'R,Enter', `it moves on to the next one (${r2.sel}); a question offers only ${r2.botones.join(' ')}`);
  // R: a written answer
  tk('r'); await espera(300);
  ok(await js(`document.activeElement.classList.contains('radio-campo')`), 'R opens the field to write the answer');
  for (const ch of 'main') { tk(ch); await espera(30); }
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' }); await espera(1200);
  ok(/main/.test(await js('__paddock.texto(1)')), 'the written answer reaches the terminal of that agent');
  await hook(ids[0], 'trabajando', ''); await hook(ids[1], 'trabajando', ''); await espera(900);
  const r3 = await js(`(() => { const e = document.querySelector('.radio'); return { vacia: e.classList.contains('vacia'), texto: (e.querySelector('.radio-nadie b') || {}).textContent }; })()`);
  ok(r3.vacia && r3.texto === 'Nobody is waiting', `once they are answered: "${r3.texto}"`);
  await espera(1800);
  ok(await js(`document.querySelector('.radio').hidden`), 'and the tray closes by itself');
  await hook(ids[0], 'listo', ''); await hook(ids[1], 'listo', '');

  console.log('F4 phone notice:');
  const cel0 = await js(`__paddock.ajustes().avisoCelular`);
  ok(cel0 && cel0.activo === false && cel0.ntfyTema === '', 'off by default, with no topic');
  await js('__paddock.abrirAjustes()'); await espera(900);
  const s0 = await js(`(() => { const t = [...document.querySelectorAll('.panel .titulo-sec')].find((e) => e.textContent === 'Notice on your phone'); if (!t) return null; const sec = t.parentElement; return { filas: sec.querySelectorAll('.aj-fila').length, on: sec.querySelector('.interruptor').classList.contains('on') }; })()`);
  ok(s0 && s0.filas === 1 && !s0.on, 'Settings › General has "Notice on your phone": one switch, off');
  await js(`[...document.querySelectorAll('.panel .titulo-sec')].find((e) => e.textContent === 'Notice on your phone').parentElement.querySelector('.interruptor').click()`); await espera(900);
  const s1 = await js(`(() => { const sec = [...document.querySelectorAll('.panel .titulo-sec')].find((e) => e.textContent === 'Notice on your phone').parentElement; const p = document.querySelector('.panel').getBoundingClientRect();
    return { filas: sec.querySelectorAll('.aj-fila').length, canales: [...sec.querySelectorAll('[data-canal]')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')), eventos: [...sec.querySelectorAll('[data-evento]')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')),
      horas: [...sec.querySelectorAll('input[type=time]')].map((i) => i.value), fuera: [...sec.querySelectorAll('.aj-fila *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > p.right + 1 || b.left < p.left - 1); }).length, a: __paddock.ajustes().avisoCelular }; })()`);
  ok(s1.a.activo && /^paddock-[a-z0-9]{12}$/.test(s1.a.ntfyTema), 'turning it on makes a random ntfy topic');
  ok(s1.canales.join() === 'ntfy*,Discord,Telegram' && s1.eventos.join() === 'Needs you*,Fails*,Finishes,Reaches 80% context' && s1.horas.join() === '23:00,08:00', `channels ${s1.canales.join(' ')} · events ${s1.eventos.join(', ')} · quiet ${s1.horas.join('–')}`);
  ok(s1.fuera === 0, `the ${s1.filas} rows fit inside the Settings panel`);
  await foto(win, 'sonda-5-celular.png');
  await js(`[...document.querySelectorAll('.panel [data-canal]')].find((b) => b.dataset.canal === 'discord').click()`); await espera(700);
  ok(await js(`!!document.querySelector('.panel input[type=password][placeholder^="https://discord.com"]') || !!document.querySelector('.panel .clave-puesta') || /secure storage/.test(document.querySelector('.panel').textContent)`), 'Discord asks for its webhook in a password field (stored encrypted, never in the settings)');
  await js(`[...document.querySelectorAll('.panel .titulo-sec')].find((e) => e.textContent === 'Notice on your phone').parentElement.querySelector('.interruptor').click()`); await espera(700);
  ok((await js(`__paddock.ajustes().avisoCelular.activo`)) === false, 'and it turns off again');
  await js('__paddock.cerrarTodo()'); await espera(400);
};
