const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { leerSubagentes } = require('../main/externas');

test('subagentes: running ones (no finished, fresh transcript) and just-finished ones show; old and killed ones do not', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subs-'));
  const poner = (id, meta, hace) => {
    fs.writeFileSync(path.join(dir, `agent-${id}.meta.json`), JSON.stringify(meta));
    fs.writeFileSync(path.join(dir, `agent-${id}.jsonl`), '{}\n');
    const t = (Date.now() - hace) / 1000;
    for (const f of [`agent-${id}.meta.json`, `agent-${id}.jsonl`]) fs.utimesSync(path.join(dir, f), t, t);
  };
  poner('vivo', { description: 'Audit code', agentType: 'general-purpose', model: 'sonnet' }, 5000);
  poner('recien', { description: 'Done now', finished: true }, 10000);
  poner('viejo', { description: 'Done long ago', finished: true }, 11 * 60000);   // finished ones stay 10 min
  poner('muerto', { description: 'Killed', model: 'haiku' }, 60 * 60000);
  fs.writeFileSync(path.join(dir, 'agent-roto.meta.json'), '{no json');
  const r = leerSubagentes(dir);
  assert.deepStrictEqual(r.map((x) => x.id).sort(), ['recien', 'roto', 'vivo']);
  const v = r.find((x) => x.id === 'vivo');
  assert.strictEqual(v.desc, 'Audit code'); assert.strictEqual(v.modelo, 'sonnet'); assert.strictEqual(v.fin, false);
  assert.strictEqual(r.find((x) => x.id === 'recien').fin, true);
  assert.strictEqual(r.find((x) => x.id === 'roto').desc, 'Sub-agent');
  assert.deepStrictEqual(leerSubagentes(path.join(dir, 'no-existe')), []);
  fs.rmSync(dir, { recursive: true, force: true });
});
