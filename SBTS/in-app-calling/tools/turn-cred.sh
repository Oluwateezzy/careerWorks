#!/usr/bin/env bash
# Prints a time-limited TURN credential in the coturn REST format (use-auth-secret).
#   username = <unix expiry>:<label>
#   password = base64(HMAC-SHA1(secret, username))
# The API's TurnCredentialsService (plan P1-T6) must produce the same output for the same inputs.
#
# Usage: TURN_SECRET=... ./turn-cred.sh [hours=24] [label=p0-test]
#        ./turn-cred.sh --self-test
set -euo pipefail

cred() {
  local secret="$1" user="$2"
  printf '%s' "$user" | openssl dgst -binary -sha1 -hmac "$secret" | openssl base64 -A
}

if [ "${1:-}" = "--self-test" ]; then
  # Fixed vector: HMAC-SHA1("secret", "1700000000:test"), base64.
  # Expected value computed independently with Python's hmac module.
  got="$(cred secret 1700000000:test)"
  want="Jek93IGytc6+tp2hiK0p/AkyVds="
  [ "$got" = "$want" ] && echo "self-test ok ($got)" && exit 0
  echo "self-test failed" >&2; exit 1
fi

: "${TURN_SECRET:?Set TURN_SECRET to the coturn static-auth-secret}"

# --password-only <username>: print just the password for a given username (used by local-stack.sh smoke)
if [ "${1:-}" = "--password-only" ]; then
  cred "$TURN_SECRET" "${2:?username required}"; echo; exit 0
fi

hours="${1:-24}"
label="${2:-p0-test}"
case "$hours" in (*[!0-9]*|'') echo "hours must be a whole number" >&2; exit 2;; esac
expiry=$(( $(date +%s) + hours * 3600 ))
user="${expiry}:${label}"
echo "username=${user}"
echo "password=$(cred "$TURN_SECRET" "$user")"
echo "expires=$(date -u -r "$expiry" 2>/dev/null || date -u -d "@$expiry")"
