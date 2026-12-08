#!/usr/bin/env bash
# Build CloudDeck release artifacts locally into dist/:
#   clouddeck_console-<v>-py3-none-any.whl, .tar.gz       (Python, PyPI name clouddeck-console)
#   wheelhouse-<arch>/                                     (offline deps for the packages)
#   clouddeck_<v>_<arch>.deb / .rpm / .apk                  (via nfpm; Arch: packaging/arch)
#
# Needs: python3 (with venv), node + npm, nfpm (https://nfpm.goreleaser.com).
# Nothing is uploaded or installed; publishing is a separate, manual step.
#
#   scripts/build-packages.sh                 # amd64 + arm64, version from clouddeck/__init__.py
#   ARCHES=amd64 VERSION=0.1.0 scripts/build-packages.sh
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
DIST="$ROOT/dist"
ARCHES=${ARCHES:-"amd64 arm64"}
PYVERS=${PYVERS:-"3.11 3.12 3.13 3.14"}
PACKAGERS=${PACKAGERS:-"deb rpm apk"}   # Arch: packaging/arch/PKGBUILD
# Project URL for package metadata; CI sets it from the repository. Empty is fine locally.
export CLOUDDECK_HOMEPAGE=${CLOUDDECK_HOMEPAGE:-}
PY=${PYTHON:-python3}
export PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1

need() { command -v "$1" >/dev/null || { echo "missing tool: $1" >&2; exit 1; }; }
need "$PY"; need npm; need nfpm

rm -rf "$DIST" && mkdir -p "$DIST"

echo "==> frontend"
(cd frontend && npm ci --no-audit --no-fund && npm run build)

echo "==> python sdist + wheel"
BUILDENV="$DIST/.buildenv"
"$PY" -m venv "$BUILDENV"
"$BUILDENV/bin/pip" install --quiet --upgrade pip build
"$BUILDENV/bin/python" -m build --outdir "$DIST" backend
WHEEL=$(ls "$DIST"/clouddeck_console-*.whl)
VERSION=${VERSION:-$(basename "$WHEEL" | cut -d- -f2)}
export VERSION
echo "    version $VERSION"

for ARCH in $ARCHES; do
	case $ARCH in
		amd64) M=x86_64 ;;
		arm64) M=aarch64 ;;
		*) echo "unsupported arch $ARCH" >&2; exit 1 ;;
	esac
	WH="$DIST/wheelhouse-$ARCH"
	mkdir -p "$WH"
	cp "$WHEEL" "$WH/"
	echo "==> wheelhouse $ARCH"
	for V in $PYVERS; do
		# pip matches --platform tags exactly, so list each libc's compatible family:
		# glibc (Debian, Ubuntu, Fedora, ...) and musl (Alpine).
		for LIBC in glibc musl; do
			if [ $LIBC = glibc ]; then
				PLATS="manylinux_2_28_$M manylinux_2_17_$M manylinux2014_$M"
			else
				PLATS="musllinux_1_2_$M musllinux_1_1_$M"
			fi
			PF=()
			for P in $PLATS; do PF+=(--platform "$P"); done
			"$BUILDENV/bin/pip" download --quiet --dest "$WH" --only-binary=:all: \
				--python-version "$V" --implementation cp "${PF[@]}" \
				"$WHEEL" ||
				{ echo "wheelhouse-$ARCH: cannot resolve dependencies for cp$V/$LIBC" >&2; exit 1; }
		done
	done
	# Every Python version must have its compiled dependency, or install fails on that distro.
	for V in $PYVERS; do
		T=cp${V/./}
		for L in manylinux musllinux; do
			ls "$WH"/pydantic_core-*-"$T"-*"$L"*"$M".whl >/dev/null 2>&1 ||
				{ echo "wheelhouse-$ARCH lacks pydantic_core for $T/$L" >&2; exit 1; }
		done
	done
	for P in $PACKAGERS; do
		echo "==> $P $ARCH"
		# nfpm expands ${VAR} in metadata fields but not in file paths: substitute ARCH here.
		sed "s|\${ARCH}|$ARCH|g" packaging/nfpm.yaml > "$DIST/.nfpm-$ARCH.yaml"
		nfpm pkg --config "$DIST/.nfpm-$ARCH.yaml" --packager "$P" --target "$DIST/"
	done
done

rm -rf "$BUILDENV" "$DIST"/.nfpm-*.yaml
(cd "$DIST" && find . -maxdepth 1 -type f ! -name '.*' -printf '%P\n' | sort | xargs sha256sum > "$DIST/.sums" && mv "$DIST/.sums" SHA256SUMS)
echo "==> done"; ls -la "$DIST"
