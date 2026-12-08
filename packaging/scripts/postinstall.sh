#!/bin/sh
# CloudDeck post-install: create the service user, build the virtualenv offline from the
# bundled wheels, link the CLI. Works for deb, rpm, apk and Arch packages.
# The service is not started automatically on a fresh install: review
# /etc/clouddeck/config.toml first, then enable it (see the message printed below).
set -e

PREFIX=/opt/clouddeck
VENV="$PREFIX/venv"
WHEELS="$PREFIX/wheels"

# --- service user --------------------------------------------------------------------
if ! getent group clouddeck >/dev/null 2>&1; then
	if command -v groupadd >/dev/null 2>&1; then groupadd --system clouddeck
	else addgroup -S clouddeck; fi
fi
if ! getent passwd clouddeck >/dev/null 2>&1; then
	nologin=$(command -v nologin 2>/dev/null || echo /bin/false)
	if command -v useradd >/dev/null 2>&1; then
		useradd --system --gid clouddeck --home-dir /var/lib/clouddeck --no-create-home \
			--shell "$nologin" --comment "CloudDeck console" clouddeck
	else
		adduser -S -D -H -G clouddeck -h /var/lib/clouddeck -s "$nologin" -g "CloudDeck console" clouddeck
	fi
fi
install -d -m 0750 -o clouddeck -g clouddeck /var/lib/clouddeck
chown root:clouddeck /etc/clouddeck /etc/clouddeck/config.toml 2>/dev/null || true
chmod 0750 /etc/clouddeck 2>/dev/null || true
chmod 0640 /etc/clouddeck/config.toml 2>/dev/null || true
[ -f /etc/clouddeck/clouddeck.env ] && chown root:clouddeck /etc/clouddeck/clouddeck.env \
	&& chmod 0640 /etc/clouddeck/clouddeck.env

# --- python virtualenv ---------------------------------------------------------------
PY=""
for c in python3.14 python3.13 python3.12 python3.11 python3.10 python3; do
	if command -v "$c" >/dev/null 2>&1 &&
		"$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' 2>/dev/null; then
		PY=$(command -v "$c"); break
	fi
done
if [ -z "$PY" ]; then
	echo "clouddeck: Python 3.10 or newer is required (python3 not found)" >&2
	exit 1
fi
# Rebuilt from scratch on every install/upgrade so it always matches the bundled wheels.
rm -rf "$VENV"
"$PY" -m venv "$VENV"
"$VENV/bin/python" -m pip install --quiet --no-index --find-links "$WHEELS" \
	--disable-pip-version-check clouddeck
ln -sf "$VENV/bin/clouddeck" /usr/bin/clouddeck

# --- service -------------------------------------------------------------------------
if [ -d /run/systemd/system ]; then
	systemctl daemon-reload >/dev/null 2>&1 || true
	if systemctl is-active --quiet clouddeck; then
		systemctl restart clouddeck || true
		exit 0
	fi
	how="sudo systemctl enable --now clouddeck"
elif command -v rc-service >/dev/null 2>&1; then
	if rc-service clouddeck status >/dev/null 2>&1; then
		rc-service clouddeck restart || true
		exit 0
	fi
	how="sudo rc-update add clouddeck default && sudo rc-service clouddeck start"
else
	how="sudo -u clouddeck CLOUDDECK_STATE_DIR=/var/lib/clouddeck clouddeck serve"
fi

cat <<MSG

CloudDeck is installed. It listens on 127.0.0.1:3000 unless you change it.
  1. Review /etc/clouddeck/config.toml (endpoint, emulator_dir, host, allowed_hosts, auth)
  2. Check it:   clouddeck doctor
  3. Start it:   $how

MSG
