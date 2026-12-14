'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { paquetesDistribuidos } = require('../prueba/licencias.js');

test('THIRD-PARTY-LICENSES.txt lists every npm package that goes into the installer (regenerate with node prueba/licencias.js)', () => {
  const txt = fs.readFileSync(path.join(__dirname, '..', 'THIRD-PARTY-LICENSES.txt'), 'utf8');
  const lista = paquetesDistribuidos();
  assert.ok(lista.length > 10, 'node_modules is installed');
  const faltan = lista.filter((p) => !txt.includes(`\n${p.nombre} ${p.version} (`)).map((p) => p.nombre + '@' + p.version);
  assert.deepStrictEqual(faltan, []);
  for (const n of ['onnxruntime-web', 'node-addon-api']) assert.ok(!lista.some((p) => p.nombre === n), `${n} is left out of the package`);
});
