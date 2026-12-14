#!/bin/sh
# `npm run instalar`: builds the app (dist/linux-unpacked) and installs it for the current user, without sudo:
#   ~/.local/share/paddock-terminal-dashboard/app  the app (fully replaced on every install)
#   ~/.local/bin/paddock-terminal-dashboard  opens the app, or brings it to the front if it is already open
#   ~/.local/bin/paddock-run          stable path to the agent launcher (for shell aliases)
#   ~/.local/bin/paddock-tecla        called by Hyprland for the Super keys (paddock key ...)
#   ~/.local/share/applications/paddock-terminal-dashboard.desktop + icons hicolor/*/apps/paddock-terminal-dashboard.png
# To uninstall, delete those paths.
set -e
# $HOME (and so every path below) may hold spaces, quotes, $ or backticks: sq() quotes for sh, dq() for a .desktop Exec value.
sq() { printf "'"; printf '%s' "$1" | sed "s/'/'\\\\''/g"; printf "'"; }
dq() { printf '"'; printf '%s' "$1" | sed -e 's/\\/\\\\\\\\/g' -e 's/[`$"]/\\\\&/g' -e 's/%/%%/g'; printf '"'; }
case "$HOME" in *'
'*) echo "HOME must not contain a newline." >&2; exit 1 ;; esac
RAIZ=$(cd "$(dirname "$0")/.." && pwd)
NOMBRE=paddock-terminal-dashboard
DEST="$HOME/.local/share/$NOMBRE"
BIN="$HOME/.local/bin"
[ "$1" = "--sin-armar" ] || (cd "$RAIZ" && node prueba/dist.js --dir)

mkdir -p "$DEST" "$BIN" "$HOME/.local/share/applications"
rm -rf "$DEST/app.nueva"
cp -a "$RAIZ/dist/linux-unpacked" "$DEST/app.nueva"
rm -rf "$DEST/app.vieja"
[ -d "$DEST/app" ] && mv "$DEST/app" "$DEST/app.vieja"
mv "$DEST/app.nueva" "$DEST/app" || { [ -d "$DEST/app.vieja" ] && mv "$DEST/app.vieja" "$DEST/app"; exit 1; }   # never leave the user without an app
rm -rf "$DEST/app.vieja"

U="$DEST/app/resources/app.asar.unpacked/bin"

# `paddock` (the CLI) is not put on PATH: shortcuts use its full path, $U/paddock
ln -sf "$U/paddock-run" "$BIN/paddock-run"

# paddock-tecla: Hyprland calls it while the app is in front (Super+arrows, Super+Q...). If the app does not use the key, the fallback runs.
cat > "$BIN/paddock-tecla" <<EOT
#!/bin/sh
# paddock-tecla '<paddock key action>' '<fallback for hyprctl dispatch, or empty>'
$(sq "$U/paddock") key \$1 >/dev/null 2>&1 && exit 0
[ -n "\$2" ] && exec hyprctl dispatch "\$2"
exit 0
EOT
chmod +x "$BIN/paddock-tecla"

cat > "$BIN/$NOMBRE" <<EOT
#!/bin/sh
# Opens Paddock; if it is already open, brings it to the front (single instance).
exec $(sq "$DEST/app/$NOMBRE") "\$@"
EOT
chmod +x "$BIN/$NOMBRE"

for t in "$RAIZ"/build/icons/*.png; do
  s=$(basename "$t" .png)
  mkdir -p "$HOME/.local/share/icons/hicolor/$s/apps"
  cp "$t" "$HOME/.local/share/icons/hicolor/$s/apps/$NOMBRE.png"
done

cat > "$HOME/.local/share/applications/$NOMBRE.desktop" <<EOT
[Desktop Entry]
Type=Application
Version=1.0
Name=Paddock-Terminal-Dashboard
Comment=Dashboard of your terminal AI agents
Comment[es]=Tablero de tus agentes de IA de terminal
Exec=$(dq "$BIN/$NOMBRE")
TryExec=$BIN/$NOMBRE
Icon=$NOMBRE
Terminal=false
Categories=Development;
Keywords=terminal;agents;claude;codex;
StartupNotify=true
StartupWMClass=$NOMBRE
EOT
command -v update-desktop-database >/dev/null && update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q "$HOME/.local/share/icons/hicolor" 2>/dev/null || true
echo "Paddock installed in $DEST/app"
