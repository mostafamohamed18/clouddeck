#!/usr/bin/env bash
# Build CloudDeck release artifacts locally into dist/:
#   clouddeck-<v>-py3-none-any.whl, clouddeck-<v>.tar.gz   (Python, also for PyPI)
#   wheelhouse-<arch>/                                     (offline deps for the packages)
#   clouddeck_<v>_<arch>.deb / .rpm / .apk / .pkg.tar.zst   (via nfpm)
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
PYVERS=${PYVERS:-"3.10 3.11 3.12 3.13 3.14"}
PACKAGERS=${PACKAGERS:-"deb rpm apk"}   # Arch: packaging/arch/PKGBUILD
# Project URL for package metadata; CI sets it from the repository. Empty is fine locally.
export CLOUDDECK_HOMEPAGE=${CLOUDDECK_HOMEPAGE:-}
PY=${PYTHON:-python3}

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
WHEEL=$(ls "$DIST"/clouddeck-*.whl)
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
		for PLAT in manylinux2014_$M manylinux_2_28_$M musllinux_1_2_$M; do
			"$BUILDENV/bin/pip" download --quiet --dest "$WH" --only-binary=:all: \
				--python-version "$V" --implementation cp --platform "$PLAT" \
				"$WHEEL" ||
				echo "    (no complete set for cp$V/$PLAT; other platform tags cover it)"
		done
	done
	# Every Python version must have its compiled dependency, or install fails on that distro.
	for V in $PYVERS; do
		T=cp${V/./}
		ls "$WH"/pydantic_core-*-"$T"-*"$M"*.whl >/dev/null 2>&1 ||
			{ echo "wheelhouse-$ARCH lacks pydantic_core for $T" >&2; exit 1; }
	done
	for P in $PACKAGERS; do
		echo "==> $P $ARCH"
		ARCH=$ARCH nfpm pkg --config packaging/nfpm.yaml --packager "$P" --target "$DIST/"
	done
done

rm -rf "$BUILDENV"
(cd "$DIST" && find . -maxdepth 1 -type f ! -name SHA256SUMS -printf '%P\n' | sort | xargs sha256sum > SHA256SUMS)
echo "==> done"; ls -la "$DIST"
