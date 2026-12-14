// `node prueba/pkgbuild.js <tar.gz> [salida]`: writes the PKGBUILD of the AUR package `paddock-terminal-dashboard-bin` for this version,
// pointing at the release's .tar.gz with its sha256. The release workflow attaches it to every GitHub release.
// To publish on the AUR: clone the AUR repo paddock-terminal-dashboard-bin (aur.archlinux.org), copy this PKGBUILD there,
// run `makepkg --printsrcinfo > .SRCINFO`, commit and push.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pkg = require('../package.json');
const [tarball, salida = path.join(path.dirname(tarball || '.'), 'PKGBUILD')] = process.argv.slice(2);
if (!tarball || !fs.existsSync(tarball)) { console.error('Usage: node prueba/pkgbuild.js <paddock-...-x64.tar.gz> [PKGBUILD]'); process.exit(2); }
const sha = crypto.createHash('sha256').update(fs.readFileSync(tarball)).digest('hex');
const shaIcono = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'build', 'icons', '512x512.png'))).digest('hex');
const repo = String(pkg.repository.url).replace(/^git\+/, '').replace(/\.git$/, '');
const exe = pkg.build.linux.executableName;
const crudo = repo.replace('https://github.com/', 'https://raw.githubusercontent.com/');
const texto = `# Maintainer: ${pkg.author}
pkgname=${exe}-bin
pkgver=${pkg.version}
pkgrel=1
pkgdesc="${pkg.description.replace(/"/g, '')}"
arch=('x86_64')
url="${pkg.homepage}"
license=('MIT')
depends=('gtk3' 'nss' 'alsa-lib' 'libxss' 'libxtst' 'libsecret' 'libnotify' 'mesa' 'xdg-utils' 'python')
optdepends=('playerctl: Now playing card'
            'wmctrl: jump to windows on X11 sessions'
            'grim: live window pictures on Hyprland')
provides=('${exe}')
conflicts=('${exe}')
options=('!strip' '!debug')
source=("${exe}-\${pkgver}.tar.gz::${repo}/releases/download/v\${pkgver}/${exe}-x64.tar.gz"
        "${exe}-\${pkgver}.png::${crudo}/v\${pkgver}/build/icons/512x512.png")
sha256sums=('${sha}'
            '${shaIcono}')

package() {
  local dir
  dir=$(dirname "$(find "$srcdir" -maxdepth 3 -name '${exe}.bin' -print -quit)")
  install -dm755 "$pkgdir/opt/${exe}" "$pkgdir/usr/bin"
  cp -a "$dir/." "$pkgdir/opt/${exe}/"
  ln -s "/opt/${exe}/${exe}" "$pkgdir/usr/bin/${exe}"
  install -Dm644 "$srcdir/${exe}-$pkgver.png" "$pkgdir/usr/share/icons/hicolor/512x512/apps/${exe}.png"
  install -Dm644 /dev/stdin "$pkgdir/usr/share/applications/${exe}.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=${pkg.build.productName}
Comment=${pkg.build.linux.synopsis}
Exec=/usr/bin/${exe} %U
Icon=${exe}
Terminal=false
Categories=Development;
StartupWMClass=${exe}
DESKTOP
}
`;
fs.writeFileSync(salida, texto);
console.log(`PKGBUILD written to ${salida} (sha256 ${sha})`);
