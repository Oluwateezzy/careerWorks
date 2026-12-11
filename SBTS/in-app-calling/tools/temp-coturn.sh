#!/usr/bin/env bash
# Temporary coturn for the Phase 0 network proof (plan P0-T3). Run on the DC host, never in Compose.
# It is removed again with `stop`. The secret is random, lives only in ~/.p0-coturn/, and is deleted on stop.
#
#   PUBLIC_IP=41.222.211.188 PRIVATE_IP=10.60.10.111 ./temp-coturn.sh start
#   ./temp-coturn.sh link https://commandcenter.com.ng/p0-ice-test/   # prints the link testers open
#   ./temp-coturn.sh hairpin       # does a packet to our own public IP come back in?
#   ./temp-coturn.sh status
#   ./temp-coturn.sh stop
#
# Optional TLS test on 5349 with the existing commandcenter.com.ng certificate:
#   TLS=1 PUBLIC_IP=... PRIVATE_IP=... ./temp-coturn.sh start
#
# Ports (the DC test window must forward these to PRIVATE_IP):
#   UDP+TCP 3478, UDP 49152-49215, and TCP 5349 if TLS=1
set -euo pipefail

NAME=p0-coturn
IMAGE="${COTURN_IMAGE:-coturn/coturn:4.6}"   # pin a digest once the tag is pulled: docker inspect --format '{{index .RepoDigests 0}}'
STATE="${HOME}/.p0-coturn"
MIN_PORT=49152
MAX_PORT=49215
CERT_DOMAIN=commandcenter.com.ng

need() { command -v "$1" >/dev/null || { echo "missing: $1" >&2; exit 1; }; }

load() {
  [ -f "$STATE/env" ] || { echo "not started (no $STATE/env)" >&2; exit 1; }
  # shellcheck disable=SC1091
  . "$STATE/env"
}

start() {
  : "${PUBLIC_IP:?set PUBLIC_IP}"
  : "${PRIVATE_IP:?set PRIVATE_IP}"
  if docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then
    echo "$NAME already exists. Run stop first." >&2; exit 1
  fi
  umask 077
  mkdir -p "$STATE"
  SECRET="$(openssl rand -hex 32)"
  printf 'PUBLIC_IP=%s\nPRIVATE_IP=%s\nSECRET=%s\nTLS=%s\n' "$PUBLIC_IP" "$PRIVATE_IP" "$SECRET" "${TLS:-0}" > "$STATE/env"

  local tls_args=(--no-tls --no-dtls) mounts=() user_args=()
  if [ "${TLS:-0}" = "1" ]; then
    [ -d "/etc/letsencrypt/live/$CERT_DOMAIN" ] || { echo "no certificate for $CERT_DOMAIN" >&2; exit 1; }
    tls_args=(--tls-listening-port=5349 --no-dtls --no-tlsv1 --no-tlsv1_1
              "--cert=/etc/letsencrypt/live/$CERT_DOMAIN/fullchain.pem"
              "--pkey=/etc/letsencrypt/live/$CERT_DOMAIN/privkey.pem")
    mounts=(-v /etc/letsencrypt:/etc/letsencrypt:ro)
    # The private key is root-only. Test day only: production coturn (P1) gets its own readable copy.
    user_args=(--user 0)
  fi

  local denied=()
  for r in 0.0.0.0-0.255.255.255 10.0.0.0-10.255.255.255 100.64.0.0-100.127.255.255 \
           127.0.0.0-127.255.255.255 169.254.0.0-169.254.255.255 172.16.0.0-172.31.255.255 \
           192.168.0.0-192.168.255.255 ::1 fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff; do
    denied+=("--denied-peer-ip=$r")
  done

  # The secret is passed on the command line, so it is visible to anyone with docker access on this
  # host for the length of the test. Acceptable for a throwaway secret; P1 uses a config file.
  docker run -d --name "$NAME" --network host --restart no "${user_args[@]}" "${mounts[@]}" "$IMAGE" \
    -n --log-file=stdout --simple-log \
    --listening-port=3478 "--listening-ip=$PRIVATE_IP" "--relay-ip=$PRIVATE_IP" \
    "--external-ip=$PUBLIC_IP/$PRIVATE_IP" "--min-port=$MIN_PORT" "--max-port=$MAX_PORT" \
    --realm=commandcenter.com.ng --use-auth-secret "--static-auth-secret=$SECRET" \
    --fingerprint --no-cli --no-multicast-peers --total-quota=20 --user-quota=4 --max-bps=256000 \
    "${denied[@]}" "${tls_args[@]}" >/dev/null

  sleep 2
  docker ps --filter "name=^${NAME}$" --format 'running: {{.Names}} ({{.Status}})'
  echo "Next: ./temp-coturn.sh hairpin, then ./temp-coturn.sh link <page-url>"
}

link() {
  load
  local page="${1:?give the URL where ice-test/index.html is served}"
  local hours="${2:-12}"
  local out user pass
  out="$(TURN_SECRET="$SECRET" "$(dirname "$0")/turn-cred.sh" "$hours" p0-test)"
  user="$(printf '%s\n' "$out" | sed -n 's/^username=//p')"
  pass="$(printf '%s\n' "$out" | sed -n 's/^password=//p')"
  local enc_user enc_pass
  enc_user="$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=""))' "$user")"
  enc_pass="$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=""))' "$pass")"
  local frag="host=${PUBLIC_IP}&port=3478&expect=${PUBLIC_IP}&u=${enc_user}&p=${enc_pass}"
  [ "${TLS:-0}" = "1" ] && frag="${frag}&tlshost=${CERT_DOMAIN}&tlsport=5349"
  echo "${page%/}/#${frag}"
  echo "(valid for ${hours} h; share only with the testers, by direct message)"
}

hairpin() {
  load
  echo "STUN request from this host to its own public address ${PUBLIC_IP}:3478 ..."
  if timeout 6 docker run --rm --network host "$IMAGE" turnutils_stunclient -p 3478 "$PUBLIC_IP" 2>&1 | tee "$STATE/hairpin.txt" | grep -qi "mapped"; then
    echo "HAIRPIN: yes. The reply came back through the public address."
  else
    echo "HAIRPIN: no reply. The firewall probably does not hairpin. Confirm with the two-way test on the page."
  fi
}

status() {
  docker ps -a --filter "name=^${NAME}$" --format '{{.Names}}  {{.Status}}' || true
  docker logs --tail 30 "$NAME" 2>&1 | grep -v -i "secret" || true
}

stop() {
  docker rm -f "$NAME" >/dev/null 2>&1 && echo "removed $NAME" || echo "$NAME was not running"
  rm -rf "$STATE"
  echo "Now ask the DC to remove the test-window forwards, and remove the /p0-ice-test/ nginx location."
  echo "Then confirm from outside: nmap -sU -p 3478 <public-ip> and nmap -p 3478,5349 <public-ip> show closed/filtered."
}

case "${1:-}" in
  start|link|hairpin|status|stop) need docker; need openssl ;;
esac

case "${1:-}" in
  start) start ;;
  link) shift; link "$@" ;;
  hairpin) hairpin ;;
  status) status ;;
  stop) stop ;;
  *) sed -n '2,16p' "$0"; exit 2 ;;
esac
