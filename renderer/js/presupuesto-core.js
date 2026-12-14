// Budget alerts (no DOM: the tests import this file). Each alert fires once per period: the 5-hour plan window or the calendar day.
export const UMBRALES_PLAN = [0, 50, 75, 90];   // 0 = off
export const MAX_USD = 100000;

// True when the 5-hour plan figure is at or above `umbral` % in a window not warned about yet. `avisados`: Map<perfilKey, window id>.
export function cruzoPlan(avisados, perfil, cinco, umbral) {
  if (!(umbral > 0) || !cinco || !(cinco.pct >= umbral)) return false;
  const ventana = cinco.reinicia || 'sin-hora';
  if (avisados.get(perfil) === ventana) return false;
  avisados.set(perfil, ventana);
  return true;
}

// True when today's estimated USD is at or above `limite` and today was not warned about yet. `estado`: { dia } (updated here).
export function cruzoUsd(estado, dia, usd, limite) {
  if (!(limite > 0) || !(usd >= limite) || estado.dia === dia) return false;
  estado.dia = dia;
  return true;
}

// Settings value → clean number: plan % in UMBRALES_PLAN, USD a whole number of cents between 0 and MAX_USD (0 = off).
export const umbralPlan = (v) => (UMBRALES_PLAN.includes(Number(v)) ? Number(v) : 0);
export const limiteUsd = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(MAX_USD, Math.round(n * 100) / 100) : 0; };
