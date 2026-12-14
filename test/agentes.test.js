// Default agents.json and ajustes.json (main process).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../main/agentes');
const A = require('../main/ajustes');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-test-'));

test('la primera vez crea agentes.json con Claude Code, Codex, Gemini y Shell', () => {
  const d = tmp();
  const l = G.leerAgentes(d);
  assert.deepStrictEqual(l.map((a) => a.id), ['claude', 'codex', 'gemini', 'shell']);
  assert.deepStrictEqual(l.map((a) => a.comando), ['claude', 'codex', 'gemini', '$SHELL']);
  for (const a of l) { assert.ok(a.nombre); assert.ok(Array.isArray(a.args)); }
  const enDisco = JSON.parse(fs.readFileSync(path.join(d, 'agentes.json'), 'utf8'));
  assert.strictEqual(enDisco.length, 4);
});

test('respeta lo que el usuario guardó y descarta lo inválido', () => {
  const d = tmp();
  const l = G.guardarAgentes(d, [
    { nombre: 'Aider', comando: 'aider', args: '--model sonnet  --yes', icono: 'cubo', color: '#30a46c' },
    { nombre: '', comando: 'x' },
    { nombre: 'Sin comando', comando: '' },
    { nombre: 'Aider', comando: 'aider2', icono: 'no-existe', color: 'rojo' },
    'basura',
  ]);
  assert.strictEqual(l.length, 2);
  assert.deepStrictEqual(l[0], { id: 'aider', nombre: 'Aider', comando: 'aider', args: ['--model', 'sonnet', '--yes'], estado: 'salida', icono: 'cubo', color: '#30A46C' });
  assert.strictEqual(l[1].id, 'aider-2'); // unique ids
  assert.ok(!('icono' in l[1]) && !('color' in l[1]));
  assert.deepStrictEqual(G.leerAgentes(d), l);
});

test('un agentes.json roto no tira la app: vuelve a los de fábrica', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'agentes.json'), '{ esto no es json');
  assert.strictEqual(G.leerAgentes(d).length, 4);
});

test('busca comandos en el PATH y expande $SHELL', () => {
  const p = G.armarPath(process.env.PATH);
  assert.ok(G.buscarComando('sh', p), 'sh debería estar');
  assert.strictEqual(G.buscarComando('comando-que-no-existe-paddock', p), null);
  assert.strictEqual(G.expandir('$SHELL', { SHELL: '/bin/zsh' }), '/bin/zsh');
  assert.strictEqual(G.expandir('${HOME}/x', { HOME: '/home/a' }), '/home/a/x');
});

test('ajustes por defecto, guardado y limpieza', () => {
  const d = tmp();
  assert.deepStrictEqual(A.leerAjustes(d), { ...A.DEFECTO, recientes: [] });
  A.guardarAjustes(d, { boveda: '/tmp/b', letra: 99, acento: '#f2555a', otra: 'cosa' });
  const a = A.leerAjustes(d);
  assert.strictEqual(a.boveda, '/tmp/b');
  assert.strictEqual(a.letra, 22); // with a cap
  assert.strictEqual(a.acento, '#F2555A');
  assert.ok(!('otra' in a));
  A.guardarAjustes(d, { acento: 'rojo' });
  assert.strictEqual(A.leerAjustes(d).acento, A.DEFECTO.acento);
  for (const c of ['/a', '/b', '/a', '/c']) A.sumarReciente(d, c);
  assert.deepStrictEqual(A.leerAjustes(d).recientes, ['/c', '/a', '/b']);
});

test('catálogo: agentes de terminal conocidos, cada uno con comando, instalación oficial, web, color e ícono propios; se agregan una sola vez', () => {
  const d = tmp();
  const ids = G.CATALOGO.map((c) => c.id);
  assert.deepStrictEqual(ids, ['copilot', 'aider', 'opencode', 'amp', 'droid', 'cline', 'kilo', 'qwen', 'kimi', 'crush', 'auggie', 'kiro', 'vibe', 'goose', 'freebuff']);
  const defecto = G.AGENTES_DEFECTO;
  const unicos = (k) => new Set([...defecto, ...G.CATALOGO].map((c) => String(c[k]).toUpperCase())).size === defecto.length + G.CATALOGO.length;
  assert.ok(unicos('id') && unicos('comando') && unicos('color'), 'ids, commands and colors never repeat (defaults included)');
  assert.strictEqual(new Set(G.CATALOGO.map((c) => c.icono)).size, G.CATALOGO.length, 'one icon per catalog agent');
  for (const c of G.CATALOGO) {
    assert.match(c.instalar, /^(curl -[a-zA-Z]+ https:\/\/\S+ \| (ba)?sh|npm (i|install) -g @?[a-z0-9@/._-]+)$/, c.id + ': install line is one curl | sh or one npm -g');
    assert.match(c.web, /^https:\/\//); assert.ok(G.ICONOS.includes(c.icono), c.id); assert.match(c.color, /^#[0-9A-F]{6}$/);
    assert.match(c.comando, /^[a-z][a-z0-9-]*$/); assert.strictEqual(c.estado, 'salida');
    // no session ids are known for these agents: resume can only be a "continue the last one here" flag
    if (c.resume) assert.ok(c.resume.length && !c.resume.some((x) => x.includes('{id}')), c.id);
  }
  let l = G.agregarDelCatalogo(d, 'copilot');
  const gb = l.find((a) => a.id === 'copilot');
  assert.deepStrictEqual([gb.nombre, gb.comando, gb.icono, gb.color, gb.estado, gb.resume], ['GitHub Copilot CLI', 'copilot', 'nodos', '#B66CF0', 'salida', ['--continue']]);
  assert.ok(!('instalar' in gb) && !('web' in gb), 'only agent fields are saved');
  assert.strictEqual(G.agregarDelCatalogo(d, 'copilot').filter((a) => a.id === 'copilot').length, 1, 'twice = once');
  assert.strictEqual(G.agregarDelCatalogo(d, 'nada').length, l.length);
  l = G.agregarDelCatalogo(d, 'kiro');
  assert.deepStrictEqual(G.leerAgentes(d).find((a) => a.id === 'kiro').resume, ['chat', '--resume'], 'resume survives the save');
  G.agregarDelCatalogo(d, 'amp');
  assert.ok(!('resume' in G.leerAgentes(d).find((a) => a.id === 'amp')), 'no resume when the vendor documents none');
  // an agent the user already added by hand with the same command is not duplicated
  const d2 = tmp(); G.guardarAgentes(d2, [...G.leerAgentes(d2), { nombre: 'Mi Aider', comando: 'aider', args: [] }]);
  assert.strictEqual(G.agregarDelCatalogo(d2, 'aider').filter((a) => a.comando === 'aider').length, 1);
  // every catalog agent can be added: the list keeps all of them under the limit
  const d3 = tmp(); for (const c of G.CATALOGO) G.agregarDelCatalogo(d3, c.id);
  assert.strictEqual(G.leerAgentes(d3).length, G.AGENTES_DEFECTO.length + G.CATALOGO.length);
});

test('íconos de agente: la lista de main y la del renderer son la misma y cada uno tiene dibujo', () => {
  const src = fs.readFileSync(path.join(__dirname, '../renderer/js/iconos.js'), 'utf8');
  const m = src.match(/export const ICONOS_AGENTE = \[([^\]]*)\]/);
  assert.ok(m);
  const r = [...m[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
  assert.deepStrictEqual(r, G.ICONOS);
  for (const n of r) assert.ok(new RegExp('^  ' + n + ': ', 'm').test(src), n + ' is drawn');
});

test('ajustes: widgets fijados en la barra izquierda (solo clases conocidas, sin repetir) y los perfiles los guardan', () => {
  const a = A.limpiar({ rielWidgets: ['agentes', 'reloj', 'agentes', 'nota', 'malo', 3], orden: ['nueva', 'w-reloj', 'w-temporizador', 'W-mal'] });
  assert.deepStrictEqual(a.rielWidgets, ['agentes', 'reloj']);
  assert.deepStrictEqual(a.orden, ['nueva', 'w-reloj', 'w-temporizador']);
  assert.deepStrictEqual(A.limpiar({}).rielWidgets, []);
  const p = A.limpiar({ pantallas: [{ nombre: 'Code', oculto: [], orden: [], posiciones: {}, rielWidgets: ['git', 'nada'] }, { nombre: 'Old', oculto: [] }] }).pantallas;
  assert.deepStrictEqual(p[0].rielWidgets, ['git']); assert.ok(!('rielWidgets' in p[1]), 'old profiles leave the toolbar as it is');
});
