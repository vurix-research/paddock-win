const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../main/busqueda');

const u = (t, o = {}) => JSON.stringify({ type: 'user', cwd: '/work/app', message: { content: t }, ...o });
const a = (t, o = {}) => JSON.stringify({ type: 'assistant', cwd: '/work/app', message: { content: [{ type: 'text', text: t }, { type: 'tool_use', name: 'Bash', input: { command: 'secretword' } }] }, ...o });
function montar() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'busq-'));
  const proy = path.join(dir, 'projects', '-work-app'); fs.mkdirSync(proy, { recursive: true });
  const esc = (nombre, lineas, t) => { const f = path.join(proy, nombre); fs.writeFileSync(f, lineas.join('\n') + '\n'); fs.utimesSync(f, t, t); };
  esc('s-old.jsonl', [u('fix the Kubernetes ingress please')], 1000);
  esc('s-new.jsonl', [u('hello'), a('Sure, the kubernetes cluster is fine')], 2000);
  esc('s-side.jsonl', [u('kubernetes in a subagent', { isSidechain: true }), u('<command-name>kubernetes</command-name>'), a('kubernetes tool only', { message: { content: [{ type: 'tool_use', name: 'x', input: { a: 'kubernetes' } }] } })], 3000);
  esc('s-big.jsonl', [u('x'.repeat(1100000) + ' kubernetes'), u('plain')], 1500);
  fs.mkdirSync(path.join(proy, 's-new', 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(proy, 's-new', 'subagents', 'agent-1.jsonl'), u('kubernetes deep') + '\n');
  fs.writeFileSync(path.join(proy, 'notes.txt'), 'kubernetes');
  return { dir, raices: [{ ruta: path.join(dir, 'projects') }] };
}

test('limpiarConsulta: caps at 200, strips control chars, non-strings give empty', () => {
  assert.strictEqual(B.limpiarConsulta('a'.repeat(500)).length, 200);
  assert.strictEqual(B.limpiarConsulta('  a\n\tb\x00c '), 'a b c');
  assert.strictEqual(B.limpiarConsulta({}), '');
});
test('finds user prompts and assistant text, newest first, one per session, no sidechain / tool input / big lines', async () => {
  const { dir, raices } = montar();
  const r = await B.buscar(raices, 'KUBERNETES');
  assert.deepStrictEqual(r.map((x) => x.id), ['s-new', 's-old']);
  assert.strictEqual(r[0].rol, 'a'); assert.strictEqual(r[1].rol, 'u');
  assert.ok(r[0].frag.toLowerCase().includes('kubernetes'));
  assert.strictEqual(r[0].cwd, '/work/app'); assert.strictEqual(r[0].carpeta, '-work-app');
  assert.strictEqual(r[0].fecha, 2000000);
  assert.deepStrictEqual(await B.buscar(raices, 'secretword'), []);
  assert.deepStrictEqual(await B.buscar(raices, 'k'), []);
  assert.deepStrictEqual(await B.buscar(raices, 'plain'), [{ ...(await B.buscar(raices, 'plain'))[0], id: 's-big' }]);
  fs.rmSync(dir, { recursive: true, force: true });
});
test('caps: files, results and time', async () => {
  const { dir, raices } = montar();
  assert.deepStrictEqual((await B.buscar(raices, 'kubernetes', { maxResultados: 1 })).map((x) => x.id), ['s-new']);
  assert.strictEqual(B.listarArchivos(raices, 2).length, 2);
  assert.deepStrictEqual((await B.buscar(raices, 'kubernetes', { maxArchivos: 1 })).map((x) => x.id), []);   // the newest file (sidechain only) has none
  let t = 0;
  assert.deepStrictEqual(await B.buscar(raices, 'kubernetes', { maxMs: 5, ahora: () => (t += 10) }), []);
  fs.rmSync(dir, { recursive: true, force: true });
});
test('missing roots and bad files do not throw; profile roots are tagged', async () => {
  const { dir, raices } = montar();
  const r = await B.buscar([{ ruta: path.join(dir, 'nope') }, { ruta: raices[0].ruta, perfil: 'work' }], 'kubernetes');
  assert.strictEqual(r.length, 2); assert.strictEqual(r[0].perfil, 'work');
  fs.rmSync(dir, { recursive: true, force: true });
});
