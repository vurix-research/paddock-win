// Linux packaging: the launcher adds --no-sandbox only where AppArmor forbids the sandbox and no profile/setuid helper fixes it;
// package.json builds AppImage + deb + rpm + tar.gz with the launcher, the AppArmor profile and portable rpm requirements.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { lanzador } = require('../build/despues-empaquetar');

function probar({ restringido, perfil }) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lanz-'));
  fs.writeFileSync(path.join(d, 'userns'), restringido ? '1\n' : '0\n');
  const sh = lanzador('paddock-x')
    .replace('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', path.join(d, 'userns'))
    .replace('/proc/sys/kernel/unprivileged_userns_clone', path.join(d, 'no-existe'))
    .replace('/etc/apparmor.d/paddock-x', perfil ? path.join(d, 'userns') : path.join(d, 'sin-perfil'));
  fs.writeFileSync(path.join(d, 'paddock-x'), sh, { mode: 0o755 });
  fs.writeFileSync(path.join(d, 'paddock-x.bin'), '#!/bin/sh\necho "$@"\n', { mode: 0o755 });
  return execFileSync(path.join(d, 'paddock-x'), ['--abc'], { encoding: 'utf8' }).trim();
}

test('launcher: --no-sandbox only on AppArmor-restricted systems without a profile', () => {
  assert.strictEqual(probar({ restringido: false }), '--abc');
  assert.strictEqual(probar({ restringido: true, perfil: false }), '--no-sandbox --abc');
  assert.strictEqual(probar({ restringido: true, perfil: true }), '--abc');
});

test('package.json: every Linux format, launcher hook, AppArmor profile for deb and rpm, soname requirements for rpm', () => {
  const b = require('../package.json').build;
  assert.deepStrictEqual(b.linux.target, ['AppImage', 'deb', 'rpm', 'tar.gz']);
  assert.strictEqual(b.afterPack, 'build/despues-empaquetar.js');
  assert.strictEqual(b.deb.appArmorProfile, 'build/apparmor-profile.tpl');
  assert.strictEqual(b.rpm.appArmorProfile, 'build/apparmor-profile.tpl');
  assert.ok(b.rpm.depends.every((d) => d === 'xdg-utils' || /\.so(\.\d+)?\(\)\(64bit\)$/.test(d)), 'rpm requirements by soname work on Fedora and openSUSE alike');
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'build', 'apparmor-profile.tpl'), 'utf8'), /\$\{executable\}\{,\.bin\}/);
});
