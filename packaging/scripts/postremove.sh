#!/bin/sh
# Remove what postinstall generated. Config in /etc/clouddeck is kept (dpkg removes it on
# purge); state in /var/lib/clouddeck is removed only on deb purge.
set -e
case "${1:-remove}" in
	upgrade|1|failed-upgrade|abort-*) exit 0 ;;
esac
[ "$(readlink /usr/bin/clouddeck 2>/dev/null)" = /opt/clouddeck/venv/bin/clouddeck ] && rm -f /usr/bin/clouddeck
rm -rf /opt/clouddeck/venv
if [ "${1:-}" = purge ]; then
	rm -rf /var/lib/clouddeck /var/log/clouddeck
fi
[ -d /run/systemd/system ] && systemctl daemon-reload >/dev/null 2>&1 || true
exit 0
