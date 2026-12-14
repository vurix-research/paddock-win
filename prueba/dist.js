// `npm run dist`: builds the Linux packages (AppImage) with electron-builder.
// The builder cache lives in .cache-builder/ and Electron comes from node_modules (no download).
// `npm run dist:deb` also builds the .deb (needs fpm and libcrypt.so.1 on the system).
// `npm run dist:dir` builds only the unpacked app (dist/linux-unpacked) for a quick check.
// `npm run dist:todo` builds every Linux package: AppImage, .deb, .rpm (needs rpmbuild) and .tar.gz. Releases are built by
// .github/workflows/release.yml on Ubuntu 22.04, so the native modules load on older glibc too (see prueba/glibc.js).
const path = require('path');
const { spawnSync } = require('child_process');
const RAIZ = path.join(__dirname, '..');
const soloCarpeta = process.argv.includes('--dir'), conDeb = process.argv.includes('--deb'), todo = process.argv.includes('--todo');
const extra = process.argv.slice(2).filter((a) => !['--dir', '--deb', '--todo'].includes(a));
const bin = path.join(RAIZ, 'node_modules', '.bin', 'electron-builder');
const args = ['--linux', ...(soloCarpeta ? ['--dir'] : todo ? ['AppImage', 'deb', 'rpm', 'tar.gz'] : conDeb ? ['AppImage', 'deb'] : ['AppImage']), `--config.electronDist=${path.join(RAIZ, 'node_modules', 'electron', 'dist')}`, `--config.electronVersion=${require('electron/package.json').version}`, ...extra];
const r = spawnSync(bin, args, { cwd: RAIZ, stdio: 'inherit', env: { ...process.env, ELECTRON_BUILDER_CACHE: path.join(RAIZ, '.cache-builder'), USE_SYSTEM_FPM: process.env.USE_SYSTEM_FPM || '' } });
process.exit(r.status === null ? 1 : r.status);
