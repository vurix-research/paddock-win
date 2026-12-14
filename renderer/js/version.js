// New version notice: a pill in the top bar ("v0.1.6 available") when GitHub has a newer release. Click = download page; × hides it
// until an even newer version comes out (the hidden version is remembered in localStorage).
import { S } from './strings.js';

const CLAVE = 'paddock.versionOmitida';

export function crearVersionUi() {
  const pil = document.getElementById('nueva-version'), ir = document.getElementById('nv-ir'), txt = document.getElementById('nv-txt'), x = document.getElementById('nv-x');
  if (!pil || !window.paddock.version) return;
  let actual = '';
  const poner = (n) => {
    if (!n || !n.version) return;
    let omitida = ''; try { omitida = localStorage.getItem(CLAVE) || ''; } catch {}
    if (omitida === n.version) return;
    txt.textContent = S.version.nueva(n.version);
    ir.title = S.version.titulo(n.version, actual); ir.setAttribute('aria-label', ir.title);
    x.title = S.version.omitir; x.setAttribute('aria-label', S.version.omitir);
    pil.dataset.version = n.version; pil.hidden = false;
  };
  ir.addEventListener('click', () => { window.paddock.version.abrir().catch(() => {}); });
  x.addEventListener('click', () => { try { localStorage.setItem(CLAVE, pil.dataset.version || ''); } catch {} pil.hidden = true; });
  window.paddock.version.alNueva(poner);
  window.paddock.version.leer().then((r) => { actual = (r && r.actual) || ''; if (r && r.nueva) poner(r.nueva); }).catch(() => {});
}
