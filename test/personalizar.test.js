// "Full customizable": second brain from a folder or Notion (fake API), which app opens notes, memory for every new agent (settings).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const NT = require('../main/notion');
const AN = require('../main/abrir-notas');
const { limpiar, DEFECTO } = require('../main/ajustes');

test('settings: second brain, notes app, command and memory for every agent; bad values go back to the default', () => {
  assert.strictEqual(DEFECTO.guiaVacia, true);
  assert.strictEqual(limpiar({ guiaVacia: false }).guiaVacia, false);
  assert.strictEqual(limpiar({ guiaVacia: 'no' }).guiaVacia, true);
  assert.deepStrictEqual([DEFECTO.fuenteNotas, DEFECTO.notasApp, DEFECTO.notasComando, DEFECTO.memoriaAuto], ['carpeta', 'obsidian', '', false]);
  let a = limpiar({ fuenteNotas: 'notion', notasApp: 'vscode', notasComando: ' logseq {file} ', memoriaAuto: true });
  assert.deepStrictEqual([a.fuenteNotas, a.notasApp, a.notasComando, a.memoriaAuto], ['notion', 'vscode', 'logseq {file}', true]);
  a = limpiar({ fuenteNotas: 'dropbox', notasApp: 'rm', notasComando: 'a\nb', memoriaAuto: 'yes' });
  assert.deepStrictEqual([a.fuenteNotas, a.notasApp, a.notasComando, a.memoriaAuto], ['carpeta', 'obsidian', '', false]);
});

test('open note with: Obsidian URL, default app, VS Code URL, file manager, own command with {file}', () => {
  const f = '/srv/vault/My note.md';
  assert.deepStrictEqual(AN.planAbrir('obsidian', '', f), { tipo: 'url', url: 'obsidian://open?path=' + encodeURIComponent(f) });
  assert.deepStrictEqual(AN.planAbrir('sistema', '', f), { tipo: 'ruta', ruta: f });
  assert.deepStrictEqual(AN.planAbrir('carpeta', '', f), { tipo: 'mostrar', ruta: f });
  assert.deepStrictEqual(AN.planAbrir('vscode', '', f), { tipo: 'url', url: 'vscode://file/srv/vault/My%20note.md' });
  assert.deepStrictEqual(AN.planAbrir('comando', 'logseq --open {file}', f), { tipo: 'cmd', exe: 'logseq', args: ['--open', f] });
  assert.deepStrictEqual(AN.planAbrir('comando', 'typora', f), { tipo: 'cmd', exe: 'typora', args: [f] }, 'no {file}: the path goes last');
  assert.strictEqual(AN.planAbrir('comando', '', f).tipo, 'error');
  assert.strictEqual(AN.planAbrir('comando', '{file}', f).tipo, 'error', 'the program itself cannot be the note');
  assert.strictEqual(AN.planAbrir('obsidian', '', 'relative.md').tipo, 'error');
  assert.strictEqual(AN.planAbrir('cualquiera', '', f).tipo, 'url', 'unknown → Obsidian');
});

// A fake Notion: /search pages (two per page of results), /pages/:id/markdown, one 429 with Retry-After first.
function notionFalso(paginas, { r429 = true, sinPermiso = new Set() } = {}) {
  const log = []; let primero = r429;
  const res = (status, j, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => j });
  const fetchFn = async (url, o) => {
    log.push([o.method, url.replace(NT.API, ''), o.headers.Authorization, o.headers['Notion-Version']]);
    if (primero) { primero = false; return res(429, {}, { 'retry-after': '1' }); }
    if (o.headers.Authorization !== 'Bearer ntn_ok') return res(401, { message: 'API token is invalid.' });
    if (url.endsWith('/search')) {
      const b = JSON.parse(o.body), desde = b.start_cursor ? Number(b.start_cursor) : 0;
      const parte = paginas.slice(desde, desde + 2);
      return res(200, { results: parte.map((p) => ({ object: 'page', id: p.id, url: `https://notion.so/${p.id}`, last_edited_time: p.editado, in_trash: !!p.papelera,
        properties: { Name: { type: 'title', title: [{ plain_text: p.titulo }] } } })), has_more: desde + 2 < paginas.length, next_cursor: desde + 2 < paginas.length ? String(desde + 2) : null });
    }
    const m = /\/pages\/([^/]+)\/markdown/.exec(url);
    if (m) { const p = paginas.find((x) => x.id === decodeURIComponent(m[1])); if (!p || sinPermiso.has(p.id)) return res(404, { message: 'not found' }); return res(200, { markdown: p.md }); }
    return res(404, {});
  };
  return { fetchFn, log };
}

test('notion: copies shared pages as .md (paging, 429 retry, safe names, duplicates), skips unchanged ones, removes unshared ones only', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-notion-'));
  fs.mkdirSync(path.join(dir, 'Paddock', 'Memory'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Paddock', 'Memory', 'Global memory.md'), 'mine');
  fs.writeFileSync(path.join(dir, 'Mine.md'), 'not from Notion');
  const esperas = [], esperar = async (ms) => { esperas.push(ms); };
  const paginas = [
    { id: 'a1', titulo: 'Plan Q3 / goals?', editado: '2026-12-01', md: '# Goals\n- ship' },
    { id: 'b2', titulo: 'Ideas', editado: '2026-12-02', md: 'See [[Plan Q3 - goals]]' },
    { id: 'c3', titulo: 'Ideas', editado: '2026-12-03', md: 'second Ideas' },
    { id: 'd4', titulo: '', editado: '2026-12-04', md: 'no title', papelera: true },
  ];
  let f = notionFalso(paginas);
  let r = await NT.sincronizar({ token: ' ntn_ok ', dir, fetchFn: f.fetchFn, esperar });
  assert.deepStrictEqual(r, { paginas: 3, nuevas: 3, borradas: 0, errores: 0 }, 'trashed pages are left out');
  assert.deepStrictEqual(esperas, [1000], 'waited the Retry-After of the 429');
  assert.ok(f.log.every((x) => x[3] === NT.VERSION && (x[2] === 'Bearer ntn_ok')), 'trimmed secret and the version header on every call');
  assert.ok(f.log.every((x) => x[0] === 'GET' || x[0] === 'POST') && !f.log.some((x) => /PATCH|DELETE|PUT/.test(x[0])), 'read-only');
  const archivos = fs.readdirSync(dir).filter((x) => x.endsWith('.md')).sort();
  assert.deepStrictEqual(archivos, ['Ideas (2).md', 'Ideas.md', 'Mine.md', 'Plan Q3 - goals.md']);
  assert.match(fs.readFileSync(path.join(dir, 'Plan Q3 - goals.md'), 'utf8'), /^---\nnotion: https:\/\/notion\.so\/a1\nedited: 2026-12-01\n---\n# Goals\n- ship\n$/);

  // second sync: nothing changed → no page is downloaded again
  f = notionFalso(paginas, { r429: false });
  r = await NT.sincronizar({ token: 'ntn_ok', dir, fetchFn: f.fetchFn, esperar });
  assert.deepStrictEqual([r.nuevas, r.borradas], [0, 0]);
  assert.ok(!f.log.some((x) => x[1].includes('/markdown')));

  // a page edited, one unshared: the edited one is fetched again, the unshared file goes, files that are not Notion's stay
  const despues = [{ ...paginas[0], editado: '2026-12-09', md: 'new' }, paginas[1]];
  f = notionFalso(despues, { r429: false });
  r = await NT.sincronizar({ token: 'ntn_ok', dir, fetchFn: f.fetchFn, esperar });
  assert.deepStrictEqual([r.paginas, r.nuevas, r.borradas], [2, 1, 1]);
  assert.ok(!fs.existsSync(path.join(dir, 'Ideas (2).md')));
  assert.ok(fs.existsSync(path.join(dir, 'Mine.md')) && fs.existsSync(path.join(dir, 'Paddock', 'Memory', 'Global memory.md')), 'never touches other files');
  assert.match(fs.readFileSync(path.join(dir, 'Plan Q3 - goals.md'), 'utf8'), /\nnew\n$/);

  // a page that cannot be read counts as an error and keeps its old copy
  f = notionFalso([{ ...despues[0], editado: '2026-12-10' }, despues[1]], { r429: false, sinPermiso: new Set(['a1']) });
  r = await NT.sincronizar({ token: 'ntn_ok', dir, fetchFn: f.fetchFn, esperar });
  assert.deepStrictEqual([r.errores, r.borradas], [1, 0]);
  assert.ok(fs.existsSync(path.join(dir, 'Plan Q3 - goals.md')));

  await assert.rejects(NT.sincronizar({ token: 'bad', dir, fetchFn: notionFalso(paginas, { r429: false }).fetchFn, esperar }), /did not accept the secret/);
  await assert.rejects(NT.sincronizar({ token: '', dir, fetchFn: f.fetchFn, esperar }), /Paste the secret/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('notion: file names never escape the folder', () => {
  for (const t of ['../../etc/passwd', '..', '/abs', 'a\\b', 'con\0trol', '   ', '.hidden']) {
    const n = NT.nombreArchivo(t);
    assert.ok(n && !n.includes('/') && !n.includes('\\') && !n.startsWith('.') && !n.includes('\0'), `${JSON.stringify(t)} → ${n}`);
  }
  assert.strictEqual(NT.nombreArchivo(''), 'Untitled');
});

test('settings: the glass effect is on by default and only a boolean turns it off; rendimiento.css holds the switch', () => {
  assert.strictEqual(DEFECTO.vidrio, true);
  assert.strictEqual(limpiar({ vidrio: false }).vidrio, false);
  assert.strictEqual(limpiar({ vidrio: 'no' }).vidrio, true);
  const css = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'rendimiento.css'), 'utf8');
  assert.match(css, /html\.sin-vidrio \{[^}]*--blur-cromo: none;[^}]*--blur-menu: none;/);
  const estilos = require('./fuente-main').estilosCss();
  assert.ok(!/backdrop-filter: blur\(/.test(estilos.slice(estilos.indexOf('Design layer v6'))), 'the v6 layer only blurs through the variables');
});
