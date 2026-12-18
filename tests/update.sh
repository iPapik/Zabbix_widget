#!/usr/bin/env bash
# Exercise a sandbox copy only. No privileges or actual Zabbix files required.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
ui="$tmp/ui"
mkdir -p "$ui/widgets" "$ui/modules"
touch "$ui/zabbix.php"
cp -R serverhealth "$tmp/"
sed -e "s|^backup=.*|backup=$tmp/backups|" -e '/^.*id -u.*$/d' -e '/^chown /d' update.sh > "$tmp/update.sh"
old="$ui/modules/serverhealth"
cp -R serverhealth "$old"
sed -i 's/"version": "2.1"/"version": "1.0"/' "$old/manifest.json"
echo "legacy" > "$old/old-file"
bash "$tmp/update.sh" "$ui"
diff -qr serverhealth "$old"
bash "$tmp/update.sh" "$ui"
bash "$tmp/update.sh" "$ui" rollback
grep -q '"version": "1.0"' "$old/manifest.json"
test -f "$old/old-file"
echo '<?php !' > "$tmp/serverhealth/actions/WidgetView.php"
if bash "$tmp/update.sh" "$ui"; then exit 1; fi
test -f "$old/old-file"
echo 'Upgrade and rollback OK'
