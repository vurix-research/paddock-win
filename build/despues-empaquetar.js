// electron-builder afterPack (Linux): the app's executable becomes a small sh launcher and Electron moves to `<name>.bin`.
// Why: on Ubuntu 24.04+ (and Mint 22+, based on it) AppArmor blocks the user namespaces Chromium's sandbox needs. The .deb/.rpm
// install an AppArmor profile (build/apparmor-profile.tpl, attached to both names), so there the sandbox stays on. The AppImage
// and the .tar.gz cannot install one, and their chrome-sandbox cannot be setuid, so only in that case the launcher adds --no-sandbox
// (the app would not start otherwise). Every other distro (Fedora, Arch, openSUSE, Debian...) is untouched.
const fs = require('fs');
const path = require('path');

const lanzador = (exe) => `#!/bin/sh
# Paddock launcher (see build/despues-empaquetar.js). Runs ${exe}.bin, adding --no-sandbox only where the system forbids the sandbox.
AQUI=$(dirname "$(readlink -f "$0")")
REAL="$AQUI/${exe}.bin"
[ -n "$ELECTRON_RUN_AS_NODE" ] && exec "$REAL" "$@"
if [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = 1 ] || [ "$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null)" = 0 ]; then
  if [ ! -e "/etc/apparmor.d/${exe}" ] && ! { [ -u "$AQUI/chrome-sandbox" ] && [ "$(stat -c %u "$AQUI/chrome-sandbox" 2>/dev/null)" = 0 ]; }; then
    export PADDOCK_SIN_SANDBOX=1   # the app tells the user once that Chromium's sandbox is off
    exec "$REAL" --no-sandbox "$@"
  fi
fi
exec "$REAL" "$@"
`;

module.exports = async (ctx) => {
  if (ctx.electronPlatformName !== 'linux') return;
  const exe = ctx.packager.executableName;
  const real = path.join(ctx.appOutDir, exe);
  const bin = real + '.bin';
  if (!fs.existsSync(bin)) fs.renameSync(real, bin);
  // electron-builder flips `electronFuses` AFTER this hook, on the executable name (the sh launcher by then, which has no fuse
  // sentinel). So flip them here, on the real Electron binary, and tell the packager there is nothing left to do.
  const fuses = ctx.packager.config.electronFuses;
  if (fuses) {
    const { flipFuses } = await import('@electron/fuses');
    await flipFuses(bin, await ctx.packager.generateFuseConfig(fuses));
    ctx.packager.config.electronFuses = null;
  }
  fs.writeFileSync(real, lanzador(exe), { mode: 0o755 });
  fs.chmodSync(real, 0o755);
};
module.exports.lanzador = lanzador;
