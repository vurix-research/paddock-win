// The dock the user fills (installed apps, own command, website, remove, move) and the numbers behind the System / Network widgets.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const CAT = require('../main/catalogo-apps');
const SIS = require('../main/sistema');
const { limpiarNodos: limpiar } = require('../main/nodos');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paddock-dw-'));
const desktop = (dir, archivo, lineas) => fs.writeFileSync(path.join(dir, archivo), ['[Desktop Entry]', ...lineas, '', '[Desktop Action nueva]', 'Name=Ignored', 'Exec=ignored'].join('\n'));

test('installed apps: launcher apps only, field codes removed, user folder wins, sorted by name', () => {
  const usuario = tmp(), sistema = tmp();
  desktop(sistema, 'org.gimp.GIMP.desktop', ['Type=Application', 'Name=GIMP', 'Exec=gimp-2.10 %U', 'StartupWMClass=Gimp-2.10']);
  desktop(sistema, 'obsidian.desktop', ['Type=Application', 'Name=Obsidian (system)', 'Exec=/usr/bin/obsidian %u']);
  desktop(usuario, 'obsidian.desktop', ['Type=Application', 'Name=Obsidian', 'Exec=obsidian --no-sandbox %u']);
  desktop(sistema, 'oculta.desktop', ['Type=Application', 'Name=Hidden', 'Exec=x', 'NoDisplay=true']);
  desktop(sistema, 'htop.desktop', ['Type=Application', 'Name=Htop', 'Exec=htop', 'Terminal=true']);
  desktop(sistema, 'shell.desktop', ['Type=Application', 'Name=Shelly', 'Exec=sh -c "echo hi; rm x"']);
  desktop(sistema, 'link.desktop', ['Type=Link', 'Name=A link', 'URL=https://x']);
  const l = CAT.listarInstaladas([usuario, sistema]);
  assert.deepStrictEqual(l.map((a) => [a.id, a.nombre, a.abrir, a.clase]), [
    ['org.gimp.GIMP', 'GIMP', 'gimp-2.10', 'gimp-2.10'],
    ['obsidian', 'Obsidian', 'obsidian --no-sandbox', 'obsidian'],
  ]);
});

test('limpiarExec keeps plain commands and refuses shell syntax', () => {
  assert.strictEqual(CAT.limpiarExec('firefox %u'), 'firefox');
  assert.strictEqual(CAT.limpiarExec('"/opt/app/bin"  --flag %F'), '/opt/app/bin --flag');
  for (const malo of ['a; b', 'a | b', 'echo $HOME', 'run "two words"', 'a\nb', '']) assert.strictEqual(CAT.limpiarExec(malo), '', malo);
});

test('adding, removing and moving dock apps', () => {
  const gimp = { id: 'org.gimp.GIMP', nombre: 'GIMP', clase: 'gimp-2.10', abrir: 'gimp-2.10' };
  let l = CAT.agregarInstalada([], gimp);
  assert.strictEqual(l.length, 1); assert.deepStrictEqual([l[0].id, l[0].tipo, l[0].abrir, l[0].clases], ['gimp', 'ventana', 'gimp-2.10', ['gimp-2.10', 'org-gimp-gimp']]);
  assert.strictEqual(CAT.agregarInstalada(l, gimp).length, 1, 'adding the same app twice keeps one icon');
  assert.strictEqual(CAT.agregarInstalada(l, gimp, { bloque: true })[0].bloque, true, 'the App menu adds it as a board block');
  const p = CAT.agregarPropia(l, { nombre: 'My tool', comando: 'mytool --fast' });
  assert.strictEqual(p.comando, 'mytool --fast'); l = p.lista;
  const w = CAT.agregarPropia(l, { nombre: 'Mail', url: 'https://mail.example.com/' });
  assert.strictEqual(w.comando, ''); l = w.lista;
  assert.deepStrictEqual(l.map((a) => [a.id, a.tipo]), [['gimp', 'ventana'], ['my-tool', 'ventana'], ['mail', 'navegador']]);
  assert.ok(CAT.agregarPropia(l, { nombre: 'Bad', url: 'javascript:alert(1)' }).error);
  assert.ok(CAT.agregarPropia(l, { nombre: 'Bad', comando: 'rm -rf / ; echo' }).error);
  assert.ok(CAT.agregarPropia(l, { nombre: '', comando: 'x' }).error);
  assert.deepStrictEqual(CAT.moverApp(l, 'mail', -1).map((a) => a.id), ['gimp', 'mail', 'my-tool']);
  assert.deepStrictEqual(CAT.moverApp(l, 'gimp', -1).map((a) => a.id), ['gimp', 'my-tool', 'mail'], 'the first one cannot go further left');
  assert.deepStrictEqual(CAT.quitarApp(l, 'my-tool').map((a) => a.id), ['gimp', 'mail']);
});

test('system numbers from /proc and /sys fixtures: CPU %, memory, network speed, battery', () => {
  const proc = tmp(), sys = tmp();
  fs.mkdirSync(path.join(proc, 'net')); fs.mkdirSync(path.join(sys, 'class/power_supply/BAT0'), { recursive: true });
  const poner = (stat, rx, tx) => {
    fs.writeFileSync(path.join(proc, 'stat'), `cpu  ${stat.join(' ')}\ncpu0 1 2 3 4\n`);
    fs.writeFileSync(path.join(proc, 'net/dev'), `Inter-|\n face |\n    lo: 999999 0 0 0 0 0 0 0 999999 0\n  eth0: ${rx} 0 0 0 0 0 0 0 ${tx} 0\nveth1: 5000 0 0 0 0 0 0 0 5000 0\n`);
  };
  fs.writeFileSync(path.join(proc, 'meminfo'), 'MemTotal:       16000000 kB\nMemFree:  1000 kB\nMemAvailable:    4000000 kB\n');
  fs.writeFileSync(path.join(proc, 'uptime'), '3600.5 100.0\n');
  fs.writeFileSync(path.join(sys, 'class/power_supply/BAT0/capacity'), '87\n');
  fs.writeFileSync(path.join(sys, 'class/power_supply/BAT0/status'), 'Charging\n');
  let t = 1000;
  const medir = SIS.crearSistema({ proc, sys, ahora: () => t });
  poner([100, 0, 100, 800, 0, 0, 0], 1000, 500);
  const a = medir();
  assert.strictEqual(a.cpu, null, 'first sample: no CPU % yet'); assert.strictEqual(a.bajada, null);
  assert.deepStrictEqual(a.memoria, { usada: 12000000 * 1024, total: 16000000 * 1024 });
  assert.deepStrictEqual(a.bateria, { pct: 87, cargando: true });
  assert.strictEqual(a.encendido, 3601);
  t = 3000; poner([150, 0, 150, 900, 0, 0, 0], 1000 + 2048 * 2, 500 + 1024 * 2);
  const b = medir();
  assert.strictEqual(b.cpu, 50, '100 busy ticks of 200');
  assert.strictEqual(b.bajada, 2048); assert.strictEqual(b.subida, 1024);
  assert.ok(b.disco && b.disco.total > 0);
  assert.strictEqual(SIS.bateria('/no/such/dir'), null);
});

test('widget nodes are saved with their kind; unknown kinds are dropped; the timer keeps its state', () => {
  const ids = new Set([1]);
  const r = limpiar([
    { id: 1, tipo: 'widget', clase: 'reloj', espacio: 1, caja: { x: 0, y: 0, w: 240, h: 132 } },
    { id: 2, tipo: 'widget', clase: 'temporizador', espacio: 1, caja: { x: 0, y: 0, w: 240, h: 164 }, dur: 300000, resto: 120000, fin: 0 },
    { id: 3, tipo: 'widget', clase: 'bitcoin', espacio: 1, caja: { x: 0, y: 0, w: 240, h: 164 } },
  ], ids);
  assert.deepStrictEqual(r.map((n) => n.clase), ['reloj', 'temporizador']);
  assert.deepStrictEqual([r[1].dur, r[1].resto, r[1].fin], [300000, 120000, 0]);
});

test('System widget extras: CPU temperature from hwmon, the heaviest program, and undo of a dock removal', () => {
  const sys = tmp(), proc = tmp();
  const sensor = (d, nombre, mili) => { fs.mkdirSync(path.join(sys, 'class/hwmon', d), { recursive: true }); fs.writeFileSync(path.join(sys, 'class/hwmon', d, 'name'), nombre + '\n'); fs.writeFileSync(path.join(sys, 'class/hwmon', d, 'temp1_input'), mili + '\n'); };
  sensor('hwmon0', 'nvme', 41000); sensor('hwmon1', 'coretemp', 63500);
  assert.strictEqual(SIS.temperatura(path.join(sys, 'class/hwmon')), 64, 'the CPU sensor wins over the disk');
  assert.strictEqual(SIS.temperatura('/no/such/dir'), null);
  assert.deepStrictEqual(SIS.ticksProceso('42 (Web Content) S 1 2 3 4 5 6 7 8 9 10 120 30 0 0'), { nombre: 'Web Content', ticks: 150 });
  assert.strictEqual(SIS.ticksProceso('basura'), null);
  // two samples: the process with the biggest jump in ticks is the heaviest
  const stat = (total) => fs.writeFileSync(path.join(proc, 'stat'), `cpu  ${total} 0 0 1000 0 0 0\n`);
  const pid = (n, nombre, ticks) => { fs.mkdirSync(path.join(proc, String(n)), { recursive: true }); fs.writeFileSync(path.join(proc, String(n), 'stat'), `${n} (${nombre}) S 1 1 1 0 0 0 0 0 0 0 ${ticks} 0 0 0`); };
  stat(100); pid(10, 'chrome', 50); pid(11, 'node', 10);
  let t = 0; const medir = SIS.crearSistema({ proc, sys, ahora: () => (t += 1000) });
  assert.strictEqual(medir().pesado, null);
  stat(300); pid(10, 'chrome', 80); pid(11, 'node', 110);
  assert.deepStrictEqual(medir().pesado, { nombre: 'node', cpu: 50 });
  // undo puts the app back where it was, once
  let apps = [];
  for (const n of ['Aa', 'Bb', 'Cc']) apps = CAT.agregarPropia(apps, { nombre: n, url: `https://${n}.example/` }).lista;
  const ids = apps.map((a) => a.id), b = apps[1];
  const sin = CAT.quitarApp(apps, b.id);
  assert.deepStrictEqual(sin.map((a) => a.id), [ids[0], ids[2]]);
  assert.deepStrictEqual(CAT.restaurarApp(sin, b, 1).map((a) => a.id), ids);
  assert.deepStrictEqual(CAT.restaurarApp(apps, b, 1).map((a) => a.id), ids, 'already there: nothing doubles');
  assert.ok(CAT.restaurarApp(sin, null, 0).error);
});

test('theme setting: dark by default, light allowed, anything else falls back to dark', () => {
  const A = require('../main/ajustes');
  const d = tmp();
  assert.strictEqual(A.leerAjustes(d).tema, 'oscuro');
  assert.strictEqual(A.guardarAjustes(d, { tema: 'claro' }).tema, 'claro');
  assert.strictEqual(A.leerAjustes(d).tema, 'claro', 'kept');
  assert.strictEqual(A.guardarAjustes(d, { tema: 'neón' }).tema, 'oscuro', 'a bad value falls back to dark');
});
