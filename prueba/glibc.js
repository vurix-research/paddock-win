// `npm run glibc [carpeta] [--max 2.35]`: lists every native file of the built app (.node, bin/*) with the newest GLIBC_x.y it asks for,
// and fails if one asks for more than --max (default 2.35 = Ubuntu 22.04 / Mint 21; Debian 12 is 2.36, Fedora 40 is 2.39).
// --excepto a,b skips files by name.
// A .node built on a newer distro (CachyOS has glibc 2.44) does not load on older ones: the packages must be built on an old base (CI).
const fs = require('fs');
const path = require('path');
const RAIZ = path.join(__dirname, '..');
const args = process.argv.slice(2);
const iMax = args.indexOf('--max'), iEx = args.indexOf('--excepto');
const max = iMax >= 0 ? args[iMax + 1] : '2.35';
const excepto = iEx >= 0 ? String(args[iEx + 1]).split(',') : [];   // e.g. kdotool: only used on Plasma 6 distros, which all have a newer glibc
const carpeta = path.resolve(args.find((a, i) => !a.startsWith('--') && i !== iMax + 1 && i !== iEx + 1) || path.join(RAIZ, 'dist', 'linux-unpacked'));
const num = (v) => v.split('.').map(Number);
const mayor = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
const esElf = (f) => { try { const fd = fs.openSync(f, 'r'); const b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd); return b.toString('latin1') === '\x7fELF'; } catch { return false; } };
function* recorrer(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) yield* recorrer(f);
    else if (e.isFile() && (d === carpeta || /\.(node|so(\.\d+)*)$/.test(e.name) || /[\\/]bin[\\/][^\\/]+$/.test(f) || e.name.endsWith('.bin'))) yield f;
  }
}
if (!fs.existsSync(carpeta)) { console.error(`No ${carpeta}: build first (npm run dist:dir).`); process.exit(2); }
let malos = 0;
for (const f of recorrer(carpeta)) {
  if (!esElf(f) || /[\\/](darwin|win32)[\\/]|arm64|aarch64/.test(f)) continue;
  const vs = [...new Set(fs.readFileSync(f).toString('latin1').match(/GLIBC_2\.[0-9]+(\.[0-9]+)?/g) || [])].map((v) => v.slice(6));
  const top = vs.sort((a, b) => (mayor(a, b) ? 1 : mayor(b, a) ? -1 : 0)).pop() || '-';
  const mal = top !== '-' && mayor(top, max) && !excepto.includes(path.basename(f));
  if (mal) malos++;
  console.log(`${mal ? 'TOO NEW' : 'ok     '}  GLIBC ${top.padEnd(5)}  ${path.relative(carpeta, f)}`);
}
if (malos) { console.error(`\n${malos} file(s) need a glibc newer than ${max}: they will not load on older distros. Build on an older base (the release workflow uses Ubuntu 22.04).`); process.exit(1); }
console.log(`\nAll native files load on glibc ${max} or newer.`);
