#!/usr/bin/env bash
set -euo pipefail
umask 022
ui=/usr/share/zabbix/ui
if [[ ! -f "$ui/zabbix.php" && -f /usr/share/zabbix/zabbix.php ]]; then ui=/usr/share/zabbix; fi
if [[ $# -ge 1 ]]; then ui=$1; fi
[[ -f "$ui/zabbix.php" && -d "$ui/modules" && -d "$ui/widgets" ]] || { echo "Укажи каталог интерфейса Zabbix первым аргументом"; exit 1; }
home=$(cd -- "$(dirname -- "$0")" && pwd -P)
target="$ui/modules/serverhealth"
backup=/var/backups/zabbix-serverhealth
[[ $(id -u) == 0 ]] || { echo "Запусти через sudo"; exit 1; }
command -v php >/dev/null || { echo "Для проверки кода нужен php-cli"; exit 1; }
install -d -m 700 "$backup"
exec 9>"$backup/lock"
flock -n 9 || exit 1
stage=$(mktemp -d "$ui/modules/.sh-update.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
source_dir="$home/serverhealth"
if [[ $# -ge 2 && "$2" == rollback ]]; then
    source_dir="$backup/previous"
fi
check_id() {
    php -r '$m=json_decode(file_get_contents($argv[1]),true,512,JSON_THROW_ON_ERROR);
        if (($m["id"]??"")!=="serverhealth" || $m["namespace"]!=="ServerHealth") exit(1);
        echo $m["version"],PHP_EOL;' "$1/manifest.json"
}
if [[ -L "$target" || -L "$source_dir" ]]; then echo "Символические ссылки не поддерживаются"; exit 1; fi
[[ -f "$source_dir/manifest.json" ]] || { echo "Нет исходников или резервной копии"; exit 1; }
echo "Версия для установки"
check_id "$source_dir"
[[ -z $(find "$source_dir" -type l -print -quit) ]] || exit 1
for path in actions/WidgetView.php includes/WidgetForm.php views/widget.edit.php views/widget.view.php assets/js/class.widget.js assets/css/widget.css; do
    test -s "$source_dir/$path"
done
find "$source_dir" -type f -name '*.php' -print0 | xargs -0 -n1 php -l
cp -R "$source_dir" "$stage/new"
chown -R root:root "$stage/new"
find "$stage/new" -type d -exec chmod 755 {} +
find "$stage/new" -type f -exec chmod 644 {} +
if [[ -e "$target" ]]; then
    echo "Текущая версия"
    check_id "$target"
    if diff -qr "$stage/new" "$target" >/dev/null; then echo 'Уже установлена'; exit 0; fi
    snapshot=$(mktemp -d "$backup/backup-$(date +%Y%m%d-%H%M%S)-XXXXXX")
    cp -a "$target" "$snapshot/serverhealth"
    echo "Копия сохранена в $snapshot/serverhealth"
    if [[ -d "$backup/previous" ]]; then mv "$backup/previous" "$snapshot/older"; fi
    cp -a "$snapshot/serverhealth" "$backup/previous"
    mv "$target" "$stage/old"
fi
if ! mv "$stage/new" "$target"; then
    if [[ -d "$stage/old" ]]; then mv "$stage/old" "$target" || trap - EXIT; fi
    exit 1
fi
echo 'Готово. Пересканируй модули Zabbix и обнови панель с Ctrl+F5.'
