// Steps of prueba/sonda-premium.js, one block per feature (each block checks what its feature draws).
module.exports = async function pasos({ win, js, ok, foto, espera }) {
  console.log('M6 type tokens:');
  const t = await js(`(() => { const cs = getComputedStyle(document.documentElement); const tam = new Set(); for (const e of document.querySelectorAll('body *')) { if (e.closest('.xterm') || !e.getClientRects().length) continue; const f = parseFloat(getComputedStyle(e).fontSize); if (e.textContent.trim() && e.children.length === 0) tam.add(f); }
    return { fs11: cs.getPropertyValue('--fs-11').trim(), e2: cs.getPropertyValue('--e-2').trim(), tam: [...tam].sort((a, b) => a - b) }; })()`);
  ok(t.fs11 === '11px' && t.e2 === '8px', 'tokens --fs-* and --e-* are defined');
  ok(t.tam.every((x) => [11, 12, 13, 16, 22].includes(x)), `visible text uses only the scale: ${t.tam.join(' / ')}`);
  await foto(win, 'sonda-1-tablero.png');
};
