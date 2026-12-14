#!/usr/bin/env node
// Regenera THIRD-PARTY-LICENSES.txt con todos los paquetes de npm que van dentro del instalador.
// Uso: node prueba/licencias.js          (escribe el archivo)
//      node prueba/licencias.js --extra <carpeta>   suma un paquete que solo se instala en otro sistema, ya extraído
//        (Windows: `npm pack @img/sharp-win32-x64@<versión>` y `tar xzf`; la carpeta es la `package/` que sale)
//      node prueba/licencias.js --lista  (solo imprime nombre@versión de lo que va)
// Los textos completos de LGPL-3.0 y GPL-3.0 (libvips) salen de /usr/share/licenses/spdx.
'use strict';
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const NM = path.join(RAIZ, 'node_modules');
// Lo que build.files saca del paquete (package.json): esa carpeta no se distribuye.
const FUERA = new Set(['onnxruntime-web', 'node-addon-api']);

function leerPkg(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
}

// Busca una dependencia como lo hace Node: primero anidada, después subiendo hasta node_modules raíz.
function resolver(nombre, desde) {
  let d = desde;
  while (true) {
    const cand = path.join(d, 'node_modules', nombre);
    if (fs.existsSync(path.join(cand, 'package.json'))) return cand;
    if (d === RAIZ) return null;
    d = d.slice(0, d.lastIndexOf(path.sep + 'node_modules' + path.sep));
  }
}

function paquetesDistribuidos() {
  const vistos = new Map();
  const pila = Object.keys(leerPkg(RAIZ).dependencies || {}).map((n) => [n, RAIZ]);
  while (pila.length) {
    const [nombre, desde] = pila.pop();
    const dir = resolver(nombre, desde);
    if (!dir || vistos.has(dir)) continue;
    const pkg = leerPkg(dir);
    // electron-builder saca la carpeta del paquete excluido, pero sus dependencias sí viajan.
    const afuera = FUERA.has(nombre) || [...FUERA].some((f) => dir.includes(path.sep + 'node_modules' + path.sep + f + path.sep));
    vistos.set(dir, afuera ? null : { nombre: pkg.name, version: pkg.version, licencia: String(pkg.license || '').replace(/^\((.*)\)$/, '$1'), dir, pkg });
    const deps = { ...(pkg.dependencies || {}), ...(pkg.optionalDependencies || {}) };
    for (const n of Object.keys(deps)) pila.push([n, dir]);
  }
  return [...vistos.values()].filter(Boolean).sort((a, b) =>
    a.nombre.replace(/^@/, '').localeCompare(b.nombre.replace(/^@/, '')) || a.version.localeCompare(b.version));
}

function archivosLicencia(dir) {
  return fs.readdirSync(dir)
    .filter((f) => /^(licen[cs]e|copying|notice)(\.(md|txt))?$/i.test(f))
    .sort((a, b) => (/notice/i.test(a) ? 1 : 0) - (/notice/i.test(b) ? 1 : 0))
    .map((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim());
}

const SPDX = '/usr/share/licenses/spdx';
function spdx(id) {
  const f = path.join(SPDX, id + '.txt');
  if (!fs.existsSync(f)) throw new Error('Falta ' + f + ' (texto completo de ' + id + ')');
  return fs.readFileSync(f, 'utf8').trim();
}

const ISC = `Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`;

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

// Paquetes que no traen archivo de licencia: texto a mano, con la fuente.
function textoFaltante(p) {
  if (p.nombre === 'onnxruntime-node' || p.nombre === 'onnxruntime-common') {
    return `MIT License (from https://github.com/microsoft/onnxruntime/blob/main/LICENSE;
the npm package ships no license file)

Copyright (c) Microsoft Corporation

${MIT}

ONNX Runtime's own third-party notices (for code compiled into
libonnxruntime.so) are at
https://github.com/microsoft/onnxruntime/blob/main/ThirdPartyNotices.txt`;
  }
  if (p.nombre === 'guid-typescript') {
    return `ISC License (as declared in its package.json; the npm package ships no
license file). Source: https://github.com/NicolasDeveloper/guid-typescript

Copyright (c) the guid-typescript authors

${ISC}`;
  }
  if (p.nombre.startsWith('@img/sharp-libvips-')) {
    const readme = fs.readFileSync(path.join(p.dir, 'README.md'), 'utf8');
    const tabla = (readme.match(/## Licensing[\s\S]*?(?=\n## |$)/) || [''])[0].trim();
    const versiones = fs.readFileSync(path.join(p.dir, 'versions.json'), 'utf8').trim();
    return `LGPL-3.0-or-later. Prebuilt libvips ${JSON.parse(versiones).vips} and the libraries below, by
Lovell Fuller and the libvips contributors.

These libraries are dynamically linked shared objects. You can replace them
with your own build: they are in
resources/app.asar.unpacked/node_modules/${p.nombre}/lib
The complete corresponding source code, with the build scripts, is at
https://github.com/lovell/sharp-libvips (tag v${p.version}).

${tabla}

Bundled versions:
${versiones}

--- GNU Lesser General Public License v3.0 ---

${spdx('LGPL-3.0-or-later')}

--- GNU General Public License v3.0 (referenced by the LGPL v3.0) ---

${spdx('GPL-3.0-or-later')}`;
  }
  return null;
}

const RAYA = '-'.repeat(72);

// --extra <carpeta>: packages that npm installs only on another OS (the Windows build ships @img/sharp-win32-x64).
function extras(argv = process.argv) {
  const r = [];
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--extra' && argv[i + 1]) {
    const dir = path.resolve(argv[++i]), pkg = leerPkg(dir);
    r.push({ nombre: pkg.name, version: pkg.version, licencia: String(pkg.license || '').replace(/^\((.*)\)$/, '$1'), dir, pkg });
  }
  return r;
}

// Prebuilt sharp for Windows: its LICENSE is sharp's (Apache-2.0); the libvips DLLs next to the addon are LGPL.
function notaSharpWindows(p) {
  const readme = fs.readFileSync(path.join(p.dir, 'README.md'), 'utf8');
  const tabla = (readme.match(/This software contains third-party libraries[\s\S]*?(?=\nPlease report|$)/) || [''])[0].trim();
  const versiones = JSON.parse(fs.readFileSync(path.join(p.dir, 'versions.json'), 'utf8'));
  return `The DLLs in resources/app.asar.unpacked/node_modules/${p.nombre}/lib are prebuilt libvips
${versiones.vips} and the libraries below, under LGPL-3.0-or-later (full texts in the
@img/sharp-libvips-linux-x64 entry of this file). They are dynamically linked: you can
replace them with your own build. The complete corresponding source code, with the build
scripts, is at https://github.com/lovell/sharp-libvips (the release that ships libvips ${versiones.vips}).

${tabla}

Bundled versions:
${JSON.stringify(versiones, null, 2)}`;
}

function generar() {
  const vistos = new Set();
  const lista = [...paquetesDistribuidos(), ...extras()].filter((p) => !vistos.has(p.nombre + '@' + p.version) && vistos.add(p.nombre + '@' + p.version))
    .sort((a, b) => a.nombre.replace(/^@/, '').localeCompare(b.nombre.replace(/^@/, '')) || a.version.localeCompare(b.version));
  const partes = [];
  partes.push(`Paddock-Terminal-Dashboard: third-party software notices
=========================================================

Paddock-Terminal-Dashboard includes the following open-source packages. Their license texts are reproduced below as each package ships them; for the few that ship no license file, the entry says where the text comes from.
Electron and Chromium notices are in LICENSE.electron.txt and LICENSES.chromium.html, next to the Paddock executable.
This file is generated by prueba/licencias.js from the packages that go into the installer.

Packages (${lista.length}):
${lista.map((p) => `  ${p.nombre} ${p.version} (${p.licencia || 'see below'})`).join('\n')}
`);
  for (const p of lista) {
    const textos = archivosLicencia(p.dir);
    let cuerpo = textos.length ? textos.join('\n\n' + '. '.repeat(10).trim() + '\n\n') : textoFaltante(p);
    if (!cuerpo) throw new Error('Sin texto de licencia para ' + p.nombre + ': agregalo en textoFaltante()');
    if (/^@img\/sharp-win32-/.test(p.nombre)) cuerpo += '\n\n' + notaSharpWindows(p);
    partes.push(`\n${RAYA}\n${p.nombre} ${p.version} (${p.licencia})\n${RAYA}\n\n${cuerpo}\n`);
  }
  return partes.join('');
}

module.exports = { paquetesDistribuidos };

if (require.main === module) {
  if (process.argv.includes('--lista')) {
    for (const p of paquetesDistribuidos()) console.log(p.nombre + '@' + p.version);
  } else {
    const destino = path.join(RAIZ, 'THIRD-PARTY-LICENSES.txt');
    fs.writeFileSync(destino, generar());
    console.log('Escrito ' + destino);
  }
}
