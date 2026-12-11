#!/usr/bin/env bash
# Installs the tools local-stack.sh needs, into $CALLS_LOCAL_HOME/bin (default ~/.sentinel-calls-local/bin).
# Written for Macs where Homebrew has no ready-made packages (macOS 13 Ventura and older),
# where `brew install coturn ffmpeg python@3.11` would compile dozens of dependencies for hours.
#
#   coturn  built from its GitHub release; needs libevent (built here too) and Homebrew openssl@3
#   minio   built with Go (MinIO no longer publishes binaries: dl.min.io returns 410)
#   mc      built with Go
#   ffmpeg  the static binary shipped in the imageio-ffmpeg Python wheel
#   python  uses an existing Python 3.11+ (Homebrew python@3.12 or python@3.11)
#
# Needs: Xcode command line tools, Go, Homebrew openssl@3, Python 3.11+. Safe to re-run: skips what is there.
#   ./local-install.sh            install anything missing
#   ./local-install.sh --force    rebuild everything
set -euo pipefail

HOME_DIR="${CALLS_LOCAL_HOME:-$HOME/.sentinel-calls-local}"
BIN="$HOME_DIR/bin"; SRC="$HOME_DIR/src"; PREFIX="$HOME_DIR/opt"
COTURN_VERSION="${COTURN_VERSION:-4.19.2}"
LIBEVENT_VERSION="2.1.12-stable"
MINIO_REF="${MINIO_REF:-latest}"
MC_REF="${MC_REF:-latest}"
FORCE=0; [ "${1:-}" = "--force" ] && FORCE=1
JOBS="$(sysctl -n hw.ncpu 2>/dev/null || echo 2)"
OPENSSL="$(brew --prefix openssl@3 2>/dev/null || true)"

mkdir -p "$BIN" "$SRC" "$PREFIX"; chmod 700 "$HOME_DIR"
need() { [ "$FORCE" = 1 ] || [ ! -x "$1" ]; }
step() { printf '\n== %s\n' "$*"; }

pick_python() {
  for p in /usr/local/opt/python@3.12/bin/python3.12 /usr/local/opt/python@3.11/bin/python3.11 \
           /opt/homebrew/opt/python@3.12/bin/python3.12 /opt/homebrew/opt/python@3.11/bin/python3.11 \
           "$(command -v python3.12 || true)" "$(command -v python3.11 || true)"; do
    [ -n "$p" ] && [ -x "$p" ] && { echo "$p"; return; }
  done
  return 1
}

command -v go >/dev/null || { echo "Go is required (https://go.dev/dl/)"; exit 1; }
[ -n "$OPENSSL" ] && [ -d "$OPENSSL/lib" ] || { echo "Homebrew openssl@3 is required"; exit 1; }
PY="$(pick_python)" || { echo "Python 3.11 or newer is required"; exit 1; }

if need "$PREFIX/lib/libevent.dylib"; then
  step "libevent $LIBEVENT_VERSION"
  cd "$SRC"
  curl -fsSL -o libevent.tgz "https://github.com/libevent/libevent/releases/download/release-$LIBEVENT_VERSION/libevent-$LIBEVENT_VERSION.tar.gz"
  rm -rf "libevent-$LIBEVENT_VERSION"; tar xzf libevent.tgz; cd "libevent-$LIBEVENT_VERSION"
  CPPFLAGS="-I$OPENSSL/include" LDFLAGS="-L$OPENSSL/lib" ./configure --prefix="$PREFIX" --disable-samples --disable-debug-mode >/dev/null
  make -j"$JOBS" >/dev/null && make install >/dev/null
fi

if need "$BIN/turnserver"; then
  step "coturn $COTURN_VERSION"
  cd "$SRC"
  curl -fsSL -o coturn.tgz "https://github.com/coturn/coturn/archive/refs/tags/$COTURN_VERSION.tar.gz"
  rm -rf "coturn-$COTURN_VERSION"; tar xzf coturn.tgz; cd "coturn-$COTURN_VERSION"
  # Only what local dev needs: no database backends, no Prometheus.
  PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig:$OPENSSL/lib/pkgconfig" \
  CPPFLAGS="-I$PREFIX/include -I$OPENSSL/include" LDFLAGS="-L$PREFIX/lib -L$OPENSSL/lib -Wl,-rpath,$PREFIX/lib" \
  TURN_NO_PQ=1 TURN_NO_MYSQL=1 TURN_NO_MONGO=1 TURN_NO_HIREDIS=1 TURN_NO_PROMETHEUS=1 TURN_NO_SQLITE=1 \
    ./configure --prefix="$PREFIX" >/dev/null
  make -j"$JOBS" >/dev/null
  for b in turnserver turnutils_uclient turnutils_stunclient turnutils_peer; do install -m 755 "bin/$b" "$BIN/$b"; done
fi

if need "$BIN/minio"; then
  step "minio ($MINIO_REF), built with Go: a few minutes"
  if ! GOBIN="$BIN" go install "github.com/minio/minio@$MINIO_REF" 2>"$SRC/minio-install.log"; then
    cd "$SRC"; rm -rf minio; git clone --depth 1 https://github.com/minio/minio.git >/dev/null 2>&1
    cd minio && go build -trimpath -o "$BIN/minio" .
  fi
fi

if need "$BIN/mc"; then
  step "mc ($MC_REF), built with Go"
  if ! GOBIN="$BIN" go install "github.com/minio/mc@$MC_REF" 2>"$SRC/mc-install.log"; then
    cd "$SRC"; rm -rf mc; git clone --depth 1 https://github.com/minio/mc.git >/dev/null 2>&1
    cd mc && go build -trimpath -o "$BIN/mc" .
  fi
fi

if need "$BIN/ffmpeg"; then
  step "ffmpeg (static binary from the imageio-ffmpeg wheel)"
  [ -d "$HOME_DIR/tools-venv" ] || "$PY" -m venv "$HOME_DIR/tools-venv"
  "$HOME_DIR/tools-venv/bin/pip" install -q --upgrade pip imageio-ffmpeg
  ln -sf "$("$HOME_DIR/tools-venv/bin/python" -I -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')" "$BIN/ffmpeg"
fi

ln -sf "$PY" "$BIN/python3-calls"

step "Installed in $BIN"
"$BIN/turnserver" --version 2>/dev/null | head -1 || echo "turnserver: check failed"
"$BIN/minio" --version 2>/dev/null | head -1 || echo "minio: check failed"
"$BIN/mc" --version 2>/dev/null | head -1 || echo "mc: check failed"
"$BIN/ffmpeg" -version 2>/dev/null | head -1 || echo "ffmpeg: check failed"
"$BIN/python3-calls" --version
echo
echo "local-stack.sh finds these automatically. To use them in your shell too:"
echo "  export PATH=\"$BIN:\$PATH\""
