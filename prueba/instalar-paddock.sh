#!/bin/sh
# Paddock installer for any Linux distro (published as install.sh in every release):
#   curl -fsSL https://github.com/vurix-research/paddock-ia-agent/releases/latest/download/install.sh | sh
# Debian, Ubuntu, Linux Mint, Pop!_OS, elementary → .deb (apt)   Fedora, RHEL, Nobara → .rpm (dnf)   openSUSE → .rpm (zypper)
# Arch, Manjaro, EndeavourOS, CachyOS → package built with makepkg from the release PKGBUILD   anything else → AppImage in ~/.local/bin
set -eu
BASE="${PADDOCK_URL:-https://github.com/vurix-research/paddock-ia-agent/releases/latest/download}"
NOMBRE=paddock-terminal-dashboard
[ "$(uname -m)" = x86_64 ] || { echo "Paddock is only built for x86_64 for now."; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
bajar() { if command -v curl >/dev/null; then curl -fL --progress-bar -o "$2" "$BASE/$1"; else wget -q --show-progress -O "$2" "$BASE/$1"; fi; }
SUDO=; [ "$(id -u)" = 0 ] || SUDO=sudo
ID=; ID_LIKE=; [ -r /etc/os-release ] && . /etc/os-release
TIPO=$(printf '%s %s' "$ID" "$ID_LIKE" | tr 'A-Z' 'a-z')
case " $TIPO " in
  *" debian "*|*" ubuntu "*|*" linuxmint "*|*" pop "*|*" elementary "*|*" zorin "*|*" neon "*)
    bajar "$NOMBRE-amd64.deb" "$TMP/$NOMBRE.deb"; chmod 644 "$TMP/$NOMBRE.deb"; chmod 755 "$TMP"
    $SUDO apt-get install -y "$TMP/$NOMBRE.deb" ;;
  *" fedora "*|*" rhel "*|*" centos "*|*" nobara "*|*" ultramarine "*)
    bajar "$NOMBRE-x86_64.rpm" "$TMP/$NOMBRE.rpm"; $SUDO dnf install -y "$TMP/$NOMBRE.rpm" ;;
  *suse*)
    bajar "$NOMBRE-x86_64.rpm" "$TMP/$NOMBRE.rpm"; $SUDO zypper --non-interactive install --allow-unsigned-rpm "$TMP/$NOMBRE.rpm" ;;
  *" arch "*|*" manjaro "*|*" endeavouros "*|*" cachyos "*|*" garuda "*|*" artix "*)
    command -v makepkg >/dev/null || { echo "makepkg not found (install base-devel)."; exit 1; }
    bajar PKGBUILD "$TMP/PKGBUILD"; (cd "$TMP" && makepkg -si --noconfirm) ;;
  *)
    mkdir -p "$HOME/.local/bin"
    bajar "$NOMBRE-x86_64.AppImage" "$HOME/.local/bin/$NOMBRE"; chmod +x "$HOME/.local/bin/$NOMBRE"
    echo "Installed the AppImage in ~/.local/bin/$NOMBRE (it needs libfuse2; without it run: $NOMBRE --appimage-extract-and-run)." ;;
esac
if [ "${XDG_SESSION_TYPE:-}" = x11 ] && ! command -v wmctrl >/dev/null; then
  echo "Tip: install wmctrl so Paddock can jump to your terminal windows on X11."
fi
echo "Paddock is installed. Open it from your app menu or run: $NOMBRE"
