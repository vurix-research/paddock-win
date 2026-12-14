// `paddock key <action>`: board actions driven from OUTSIDE the window (a Hyprland bind runs the `paddock` CLI, because when Paddock is the
// focused window Hyprland cannot hand Super+key to the app). No DOM: the page gives the board (`tab`), the tests a fake one.
// Every action answers { ok: true } when it was handled and { ok: false, error } when not (the CLI turns that into exit 1,
// so the Hyprland bind can fall back to its normal action).
//
// tab: { actual() → item | null, items() → [item], vecina(dir) → item | null, ir(item), mover(item, dir) → boolean,
//        cerrar(item), alternarFoco(), nueva(), saltar(item) → Promise<boolean>, dialogoAbierto() → boolean }
// item = { tipo: 'consola' | 'externa' | 'app', c }
export const DIRECCIONES = { left: 'izq', right: 'der', up: 'arriba', down: 'abajo' };
export const ACCIONES = ['focus', 'move', 'close', 'full', 'new', 'jump'];

const si = (datos = {}) => ({ ok: true, datos });
const no = (error) => ({ ok: false, error });

// One grid step: a quarter of the card width (never less than 40 px), the same on both axes.
export const pasoMover = (caja) => Math.max(40, Math.round(((caja && caja.w) || 160) / 4));
export function desplazar(caja, dir) {
  const p = pasoMover(caja);
  const d = { izq: [-p, 0], der: [p, 0], arriba: [0, -p], abajo: [0, p] }[dir];
  return d ? { x: Math.round(caja.x + d[0]), y: Math.round(caja.y + d[1]) } : null;
}

export function crearTeclas(tab) {
  // With nothing focused the keyboard starts at the first card (so Super+arrows work right away).
  const actualOPrimero = () => tab.actual() || null;
  return {
    async ejecutar({ accion, dir } = {}) {
      if (!ACCIONES.includes(accion)) return no(`Unknown key action "${String(accion).slice(0, 20)}".`);
      if (tab.dialogoAbierto()) return no('A dialog is open in Paddock.');
      const f = actualOPrimero();
      if (accion === 'new') { Promise.resolve(tab.nueva()).catch(() => {}); return si(); }
      if (accion === 'focus') {
        const d = DIRECCIONES[dir] || null;
        if (!d) return no('Direction must be left, right, up or down.');
        if (!f) { const p = tab.items()[0]; if (!p) return no('There are no cards on the board.'); tab.ir(p); return si(); }
        const v = tab.vecina(d);
        if (!v) return no('No card in that direction.');
        tab.ir(v); return si();
      }
      if (!f) return no('No card is focused.');
      if (accion === 'move') {
        const d = DIRECCIONES[dir] || null;
        if (!d) return no('Direction must be left, right, up or down.');
        return tab.mover(f, d) ? si() : no('That card cannot be moved now.');
      }
      if (accion === 'close') { Promise.resolve(tab.cerrar(f)).catch(() => {}); return si(); }   // the confirmation waits for the person: answer right away
      if (accion === 'full') { tab.alternarFoco(); return si(); }
      if (accion === 'jump') {
        if (f.tipo !== 'externa' && f.tipo !== 'app') return no('The focused card is not an outside session or an app.');
        return (await tab.saltar(f)) ? si() : no('Could not jump to that terminal.');
      }
      return no('Not handled.');
    },
  };
}
