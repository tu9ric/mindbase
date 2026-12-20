#!/bin/bash
set -eu
cd "$(dirname "$0")"
target="$HOME/.local/share/linea"
mkdir -p "$target" "$HOME/.local/share/applications" "$HOME/.local/bin"
cp -r src/{web,main.cjs,folders.cjs,preload.cjs,linea,linea.png} "$target/"
for module in workspace.js drafts.js live.js marked.min.js purify.min.js webdav.js;do
  if [ ! -e "src/web/$module" ];then rm -f -- "$target/web/$module";fi
done
rm -f -- "$target/dav.cjs" "$target/sync.py"
chmod +x "$target/linea"
ln -sf "$target/linea" "$HOME/.local/bin/linea"
ln -sf "$target/linea" "$HOME/.local/bin/mindbase"
cat > "$HOME/.local/share/applications/org.linea.notes.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=mindbase
Name[en]=mindbase
GenericName=Чтение книг
Exec="$target/linea"
Icon=$target/linea.png
Terminal=false
Categories=Office;
Keywords=reader;epub;pdf;djvu;books;книги;чтение;
DESKTOP
