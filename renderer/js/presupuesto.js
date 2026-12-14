// Daily USD budget alert: every few minutes, reads today's estimated cost (the same numbers as the Usage panel) and warns once per day
// when it reaches the limit in Settings › Notifications. The 5-hour plan alert lives in plan.js (it has the plan figures).
import { S } from './strings.js';
import { formatoUsd } from './uso-core.js';
import { cruzoUsd, limiteUsd } from './presupuesto-core.js';

const CLAVE = 'paddock.presupuesto.dia';   // the day already warned about (survives a restart)
const INTERVALO = 5 * 60000;
const hoyClave = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function crearPresupuesto({ ajustes, avisar, notificar, alPausar }) {
  const estado = { dia: (() => { try { return localStorage.getItem(CLAVE) || ''; } catch { return ''; } })() };
  let ocupado = false;

  async function revisar() {
    const limite = limiteUsd(ajustes().avisoUsd);
    if (!limite || ocupado) return;
    ocupado = true;
    try {
      const r = await window.paddock.uso.leer({}, S.uso.otras);
      const hoy = hoyClave(), d = r && r.ok && Array.isArray(r.dias) ? r.dias.find((x) => x.dia === hoy) : null;
      if (d && cruzoUsd(estado, hoy, d.costo || 0, limite)) {
        try { localStorage.setItem(CLAVE, hoy); } catch {}
        const t = S.presupuesto.usd(formatoUsd(d.costo), formatoUsd(limite));
        avisar(t, 'mal', 15000, alPausar ? { texto: S.presupuesto.pausar, fn: alPausar } : null); notificar(S.presupuesto.titulo, t);
      }
    } catch {} finally { ocupado = false; }
  }
  const reloj = setInterval(revisar, INTERVALO);
  setTimeout(revisar, 20000);   // soon after start, not during it
  return { revisar, destruir: () => clearInterval(reloj) };
}
