#!/usr/bin/env bash
# Read-only snapshot of a DC host for baseline/infra.md (plan P0-T2, P0-T8). Changes nothing.
# Run on the API/coturn host and on the candidate transcription host.
#
#   ./collect-infra.sh                 # snapshot into ./infra-<host>-<date>/
#   ./collect-infra.sh --sample-24h    # also records CPU/memory every minute for 24 h (background)
#
# It does not read container environment variables, .env files or private keys.
# Review the output folder before copying it off the host.
set -uo pipefail

host="$(hostname -s 2>/dev/null || hostname)"
out="infra-${host}-$(date +%Y%m%d-%H%M)"
mkdir -p "$out"
run() { local f="$1"; shift; { echo "\$ $*"; "$@"; } > "$out/$f" 2>&1 || true; }

run system.txt     sh -c 'date -u; uname -a; uptime; nproc; (lscpu 2>/dev/null | grep -E "Model name|^CPU\(s\)|Thread|MHz") ; free -m; df -h / /var/lib/docker 2>/dev/null'
run gpu.txt        sh -c 'command -v nvidia-smi >/dev/null && nvidia-smi || (lspci 2>/dev/null | grep -i -E "vga|3d|nvidia" || echo "no GPU found")'
run network.txt    sh -c 'ip -4 -br addr; echo; ip route; echo; for i in $(ip -o link show | awk -F": " "{print \$2}" | grep -v lo); do echo "== $i"; ethtool "$i" 2>/dev/null | grep -E "Speed|Duplex|Link detected"; done'
run listening.txt  sh -c 'ss -lntu 2>/dev/null | sort -k5'
run docker.txt     sh -c 'docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"; echo; docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}"'
run dns.txt        sh -c 'for n in commandcenter.com.ng www.commandcenter.com.ng turn.commandcenter.com.ng electionssentinel360.com; do printf "%s -> " "$n"; (getent hosts "$n" || echo "no record") | head -1; done'
run firewall-host.txt sh -c 'sudo -n iptables -t nat -S 2>/dev/null | grep -v DOCKER || echo "no host NAT rules readable (DNAT is likely on the DC firewall)"'
# nginx -T prints every loaded config file. It shows certificate paths, not key contents.
run nginx-T.txt    sh -c 'sudo -n nginx -T 2>/dev/null || nginx -T 2>/dev/null || echo "nginx -T needs sudo: run sudo nginx -T > nginx-T.txt by hand"'

if [ "${1:-}" = "--sample-24h" ]; then
  nohup sh -c "vmstat -t 60 1440 > '$out/vmstat-24h.txt'" >/dev/null 2>&1 &
  echo "24 h CPU/memory sample running in the background (pid $!), writing $out/vmstat-24h.txt"
fi

echo "Snapshot written to $out/"
echo "Next: copy it to your machine and run"
echo "  diff <(sed -n '/server_name commandcenter.com.ng/,/^}/p' $out/nginx-T.txt) commandcenter.com.ng.conf"
echo "and fill docsplan/in-app-calling/baseline/infra.md."
