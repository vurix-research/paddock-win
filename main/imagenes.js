// Board images: saved once in <userData>/imagenes (named by content), read back as data URLs, and exported
// (image + marks) as PNG files into a temporary folder so an agent can read them by path. Also writes diagram exports.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const MAX_IMAGEN = 12 * 1024 * 1024;
const MAX_EXPORT = 40 * 1024 * 1024;
const TIPOS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const NOMBRE = /^img-[0-9a-f]{16}\.(png|jpg|webp|gif)$/;

function tipoPorBytes(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.length > 6 && /^GIF8[79]a/.test(b.toString('latin1', 0, 6))) return 'gif';
  return null;
}

function decodificar(dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(typeof dataUrl === 'string' && dataUrl.length < MAX_IMAGEN * 1.4 ? dataUrl : '');
  if (!m || !TIPOS[m[1]]) throw new Error('That is not a PNG, JPEG, WebP or GIF image.');
  const b = Buffer.from(m[2], 'base64');
  if (!b.length || b.length > MAX_IMAGEN) throw new Error('The image is too big (12 MB at most).');
  const t = tipoPorBytes(b);
  if (!t) throw new Error('That file is not a real image.');
  return { b, ext: t };
}

function guardarImagen(dir, dataUrl) {
  const { b, ext } = decodificar(dataUrl);
  const archivo = `img-${crypto.createHash('sha256').update(b).digest('hex').slice(0, 16)}.${ext}`;
  const carpeta = path.join(dir, 'imagenes');
  fs.mkdirSync(carpeta, { recursive: true });
  const ruta = path.join(carpeta, archivo);
  if (!fs.existsSync(ruta)) fs.writeFileSync(ruta, b);
  return { archivo };
}

function leerImagen(dir, archivo) {
  if (typeof archivo !== 'string' || !NOMBRE.test(archivo)) throw new Error('Invalid image name.');
  const b = fs.readFileSync(path.join(dir, 'imagenes', archivo));
  return `data:${MIME[archivo.split('.').pop()]};base64,${b.toString('base64')}`;
}

// PNG made by the page (image + marks) → temp folder; returns the file path. Only these folders are ever deleted.
function crearExportador({ tmp = os.tmpdir() } = {}) {
  const carpetas = new Set();
  function exportarPng(base64) {
    if (typeof base64 !== 'string' || base64.length > MAX_EXPORT * 1.4) throw new Error('The picture is too big.');
    const b = Buffer.from(base64.replace(/^data:image\/png;base64,/, ''), 'base64');
    if (tipoPorBytes(b) !== 'png' || b.length > MAX_EXPORT) throw new Error('That is not a PNG.');
    const dir = fs.mkdtempSync(path.join(tmp, 'paddock-img-'));
    carpetas.add(dir);
    const ruta = path.join(dir, `marked-${Date.now()}.png`);
    fs.writeFileSync(ruta, b);
    return ruta;
  }
  const borrarTodo = () => { for (const d of carpetas) { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} } carpetas.clear(); };
  return { exportarPng, borrarTodo, cantidad: () => carpetas.size };
}

// Diagram exports: the user picks where (native dialog in main); this only validates what is written.
const EXPORTABLES = { png: { ext: '.png', binario: true }, excalidraw: { ext: '.excalidraw', binario: false } };
function contenidoExport(tipo, contenido) {
  const t = EXPORTABLES[tipo];
  if (!t || typeof contenido !== 'string' || contenido.length > MAX_EXPORT * 1.4) throw new Error('Invalid export.');
  if (t.binario) {
    const b = Buffer.from(contenido.replace(/^data:image\/png;base64,/, ''), 'base64');
    if (tipoPorBytes(b) !== 'png') throw new Error('That is not a PNG.');
    return b;
  }
  JSON.parse(contenido); // a .excalidraw file is JSON
  return Buffer.from(contenido, 'utf8');
}
const nombreExport = (nombre, tipo) => (String(nombre || 'diagram').replace(/[\\/:*?"<>|\0]/g, '-').replace(/\.(png|excalidraw)$/i, '').slice(0, 60) || 'diagram') + EXPORTABLES[tipo].ext;

module.exports = { guardarImagen, leerImagen, crearExportador, contenidoExport, nombreExport, tipoPorBytes, decodificar, MAX_IMAGEN, NOMBRE, EXPORTABLES };
