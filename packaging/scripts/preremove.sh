#!/bin/sh
# Stop the service on real removal (not on upgrade).
# deb: $1 = remove|upgrade|deconfigure ; rpm: $1 = 0 (erase) or 1 (upgrade) ; apk/arch: no args.
set -e
case "${1:-remove}" in
	upgrade|1) exit 0 ;;
esac
if [ -d /run/systemd/system ]; then
	systemctl disable --now clouddeck >/dev/null 2>&1 || true
elif command -v rc-service >/dev/null 2>&1; then
	rc-service clouddeck stop >/dev/null 2>&1 || true
	rc-update del clouddeck default >/dev/null 2>&1 || true
fi
