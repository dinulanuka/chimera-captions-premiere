#!/bin/bash
set -euo pipefail
plugin_source="$(cd -- "$(dirname -- "$0")" && pwd)"
plugin_parent="$HOME/Library/Application Support/Adobe/CEP/extensions"
plugin_target="$plugin_parent/com.chimera.sinhalacaptions"
if [ ! -f "$plugin_source/CSXS/manifest.xml" ]; then
  echo "Run the installer from the complete Chimera Captions package." >&2
  exit 1
fi
if [ "$plugin_source" = "$plugin_target" ]; then
  echo "This folder is already the installed extension." >&2
  exit 1
fi
mkdir -p "$plugin_parent"
plugin_stage="$(mktemp -d "${TMPDIR:-/tmp}/chimera-captions.XXXXXX")"
for plugin_entry in CSXS host src ui index.html bootstrap.html LICENSE UPDATES.md README.md INSTALL.md QUICK_START.md BETA_TESTING.md VERIFICATION.md SECURITY.md templates package.json; do
  cp -R "$plugin_source/$plugin_entry" "$plugin_stage/"
done
if [ -e "$plugin_target" ]; then
  plugin_backup_parent="$HOME/Library/Application Support/ChimeraCaptions/extension-backups"
  mkdir -p "$plugin_backup_parent"
  plugin_backup="$plugin_backup_parent/com.chimera.sinhalacaptions.$(date +%Y%m%d-%H%M%S).$$"
  mv "$plugin_target" "$plugin_backup"
  echo "Previous installation backed up to: $plugin_backup"
fi
mv "$plugin_stage" "$plugin_target"
if [ "${1:-}" = "--enable-debug" ]; then
  for plugin_csxs in 11 12; do defaults write "com.adobe.CSXS.$plugin_csxs" PlayerDebugMode 1; done
  echo "Enabled unsigned CEP extensions for this user (CSXS 11 and 12)."
else
  echo "For this unsigned development build, enable CEP debug mode separately or rerun with --enable-debug."
fi
echo "Installed: $plugin_target"
echo "Restart Premiere, then open Window > Extensions > Chimera Captions."
