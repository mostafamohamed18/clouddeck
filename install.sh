#!/bin/sh
# CloudDeck installer for Linux systems without a native package (or for source installs).
# Installs into /opt/clouddeck/venv, links /usr/bin/clouddeck, writes /etc/clouddeck/config.toml
# (only if it does not exist yet) and a systemd or OpenRC service. Run as root.
#
#   sudo ./install.sh [options]
#
# Options (all optional; defaults keep CloudDeck on loopback only):
#   --from PATH            a clouddeck wheel, a wheelhouse directory, or a source checkout
#                          (default: the directory this script is in)
#   --host ADDR            listen address            (default 127.0.0.1)
#   --port N               listen port               (default 3000)
#   --allowed-hosts LIST   comma-separated Host names the browser will use
#   --endpoint URL         emulator endpoint         (default: CloudDeck's built-in default)
#   --emulator-dir DIR     emulator home with credentials and CA
#   --user NAME            service user              (default clouddeck, created if missing)
#   --no-service           do not install a service unit
#   --start                enable and start the service when done
#   --uninstall            remove the venv, link and service (keeps /etc/clouddeck and state)
set -eu

PREFIX=/opt/clouddeck
VENV=$PREFIX/venv
ETC=/etc/clouddeck
SRC=$(cd "$(dirname "$0")" && pwd)
HOST="" PORT="" ALLOWED="" ENDPOINT="" EMUDIR="" SVCUSER=clouddeck
SERVICE=1 START=0 UNINSTALL=0

die() { echo "install.sh: $*" >&2; exit 1; }
while [ $# -gt 0 ]; do
	case $1 in
		--from) SRC=$2; shift ;;
		--host) HOST=$2; shift ;;
		--port) PORT=$2; shift ;;
		--allowed-hosts) ALLOWED=$2; shift ;;
		--endpoint) ENDPOINT=$2; shift ;;
		--emulator-dir) EMUDIR=$2; shift ;;
		--user) SVCUSER=$2; shift ;;
		--no-service) SERVICE=0 ;;
		--start) START=1 ;;
		--uninstall) UNINSTALL=1 ;;
		-h|--help) sed -n '2,22p' "$0"; exit 0 ;;
		*) die "unknown option: $1 (see --help)" ;;
	esac
	shift
done
[ "$(id -u)" -eq 0 ] || die "run as root (sudo)"

if [ -d /run/systemd/system ]; then INIT=systemd
elif command -v openrc-run >/dev/null 2>&1; then INIT=openrc
else INIT=none; fi

if [ "$UNINSTALL" -eq 1 ]; then
	case $INIT in
		systemd) systemctl disable --now clouddeck 2>/dev/null || true
		         rm -f /etc/systemd/system/clouddeck.service; systemctl daemon-reload ;;
		openrc)  rc-service clouddeck stop 2>/dev/null || true
		         rc-update del clouddeck default 2>/dev/null || true; rm -f /etc/init.d/clouddeck ;;
	esac
	[ "$(readlink /usr/bin/clouddeck 2>/dev/null)" = "$VENV/bin/clouddeck" ] && rm -f /usr/bin/clouddeck
	rm -rf "$VENV"
	echo "CloudDeck removed. Kept: $ETC and /var/lib/clouddeck (delete them yourself if wanted)."
	exit 0
fi

# --- python ------------------------------------------------------------------------
PY=""
for c in python3.14 python3.13 python3.12 python3.11 python3; do
	if command -v "$c" >/dev/null 2>&1 &&
		"$c" -c 'import sys, venv; sys.exit(0 if sys.version_info >= (3, 11) else 1)' 2>/dev/null; then
		PY=$(command -v "$c"); break
	fi
done
[ -n "$PY" ] || die "Python 3.11+ with the venv module is required (Debian/Ubuntu: python3-venv)"

# --- what to install -----------------------------------------------------------------
if [ -f "$SRC" ]; then                                   # a wheel file
	PIPARGS="$SRC"
elif ls "$SRC"/clouddeck_console-*.whl >/dev/null 2>&1; then     # a wheelhouse (offline)
	PIPARGS="--no-index --find-links $SRC clouddeck-console"
elif [ -f "$SRC/backend/pyproject.toml" ]; then          # a source checkout
	[ -f "$SRC/backend/clouddeck/static/index.html" ] ||
		die "the web UI is not built: run 'cd frontend && npm ci && npm run build' first"
	PIPARGS="$SRC/backend"
else
	die "nothing to install at $SRC (expected a wheel, a wheelhouse or a source checkout)"
fi

echo "==> virtualenv $VENV"
mkdir -p "$PREFIX"
rm -rf "$VENV"
"$PY" -m venv "$VENV"
# shellcheck disable=SC2086
"$VENV/bin/python" -m pip install --quiet --disable-pip-version-check $PIPARGS
ln -sf "$VENV/bin/clouddeck" /usr/bin/clouddeck

# --- user ------------------------------------------------------------------------------
if ! getent passwd "$SVCUSER" >/dev/null 2>&1; then
	echo "==> creating system user $SVCUSER"
	nologin=$(command -v nologin 2>/dev/null || echo /bin/false)
	if command -v useradd >/dev/null 2>&1; then
		useradd --system --user-group --home-dir /var/lib/clouddeck --no-create-home --shell "$nologin" "$SVCUSER"
	else
		addgroup -S "$SVCUSER" 2>/dev/null || true
		adduser -S -D -H -G "$SVCUSER" -h /var/lib/clouddeck -s "$nologin" "$SVCUSER"
	fi
fi
SVCGROUP=$(id -gn "$SVCUSER")
install -d -m 0750 -o "$SVCUSER" -g "$SVCGROUP" /var/lib/clouddeck

# --- config ------------------------------------------------------------------------------
TEMPLATE="$SRC/packaging/config.toml"
[ -f "$TEMPLATE" ] || TEMPLATE="$(dirname "$0")/packaging/config.toml"
install -d -m 0750 -o root -g "$SVCGROUP" "$ETC"
if [ -f "$ETC/config.toml" ]; then
	echo "==> keeping existing $ETC/config.toml"
	[ -z "$HOST$PORT$ALLOWED$ENDPOINT$EMUDIR" ] ||
		echo "    (options --host/--port/... were not applied; edit the file or $ETC/clouddeck.env)"
else
	echo "==> writing $ETC/config.toml"
	[ -f "$TEMPLATE" ] || die "config template not found (packaging/config.toml)"
	toml_list() { printf '%s' "$1" | awk -F, '{s="";for(i=1;i<=NF;i++){gsub(/^ +| +$/,"",$i);if($i!="")s=s (s?", ":"") "\"" $i "\""}print "[" s "]"}'; }
	sed \
		-e "s|^host = \"127.0.0.1\"|host = \"${HOST:-127.0.0.1}\"|" \
		-e "s|^port = 3000|port = ${PORT:-3000}|" \
		-e "s|^allowed_hosts = \[\]|allowed_hosts = $(toml_list "$ALLOWED")|" \
		"$TEMPLATE" > "$ETC/config.toml.new"
	if [ -n "$ENDPOINT$EMUDIR" ]; then
		# TOML: the top-level key goes before the first table, the endpoint table at the end.
		{
			echo "# Written by install.sh"
			echo "default_endpoint = \"default\""
			echo
			cat "$ETC/config.toml.new"
			echo
			echo "# Written by install.sh"
			echo "[endpoints.default]"
			echo "url = \"${ENDPOINT:-https://127.0.0.1:9297}\""
			[ -z "$EMUDIR" ] || echo "emulator_dir = \"$EMUDIR\""
		} > "$ETC/config.toml.tmp"
		mv "$ETC/config.toml.tmp" "$ETC/config.toml.new"
	fi
	mv "$ETC/config.toml.new" "$ETC/config.toml"
	chown root:"$SVCGROUP" "$ETC/config.toml"; chmod 0640 "$ETC/config.toml"
fi
if [ ! -f "$ETC/clouddeck.env" ] && [ -f "$SRC/packaging/clouddeck.env" ]; then
	install -m 0640 -o root -g "$SVCGROUP" "$SRC/packaging/clouddeck.env" "$ETC/clouddeck.env"
fi
if [ -n "$EMUDIR" ] && ! su -s /bin/sh "$SVCUSER" -c "test -r '$EMUDIR'" 2>/dev/null; then
	echo "warning: user $SVCUSER cannot read $EMUDIR; see README (Emulator credentials)" >&2
fi

# --- service -----------------------------------------------------------------------------
if [ "$SERVICE" -eq 1 ]; then
	case $INIT in
		systemd)
			sed -e "s|^User=clouddeck|User=$SVCUSER|" -e "s|^Group=clouddeck|Group=$SVCGROUP|" \
				"$SRC/packaging/systemd/clouddeck.service" > /etc/systemd/system/clouddeck.service
			systemctl daemon-reload
			if [ "$START" -eq 1 ]; then systemctl enable --now clouddeck; else systemctl try-restart clouddeck || true; fi
			HOW="systemctl enable --now clouddeck" ;;
		openrc)
			install -m 0755 "$SRC/packaging/openrc/clouddeck" /etc/init.d/clouddeck
			[ "$SVCUSER" = clouddeck ] || printf 'CLOUDDECK_USER=%s\nCLOUDDECK_GROUP=%s\n' "$SVCUSER" "$SVCGROUP" > /etc/conf.d/clouddeck
			if [ "$START" -eq 1 ]; then rc-update add clouddeck default; rc-service clouddeck start; fi
			HOW="rc-update add clouddeck default && rc-service clouddeck start" ;;
		*) HOW="sudo -u $SVCUSER CLOUDDECK_STATE_DIR=/var/lib/clouddeck clouddeck serve" ;;
	esac
else
	HOW="clouddeck serve"
fi

echo
echo "CloudDeck $("$VENV/bin/clouddeck" version | cut -d' ' -f2) installed."
echo "  config: $ETC/config.toml   check: clouddeck doctor"
[ "$START" -eq 1 ] || echo "  start:  $HOW"
