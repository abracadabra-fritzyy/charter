#!/bin/bash
# A check of charter-usage-check.sh's corrupt-state handling on scratch dirs: a
# usage-seen.json that does not parse (or has the wrong shape) is treated like a
# first run — it records what is already there, sends nothing, logs the corruption
# to stderr, and is rewritten as valid JSON on an --alert run. Run it beside
# charter-usage-check.sh: bash charter-usage-check.test.sh
set -u
here="$(cd "$(dirname "$0")" && pwd)"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
fails=0
mkdir -p "$T/data" "$T/state"
LEASE=aa11bb22cc33dd44ee55ff66aa77bb88
cat > "$T/data/door-ledger.json" <<EOF
[{"leaseId": "$LEASE", "payer": "0x1111111111111111111111111111111111111111", "createdAt": 1000, "ticksPaidByRenter": 1, "offer": {"id": "host:o1"}}]
EOF

run() { # run <label> [state-content] [--alert]
  local label="$1" content="${2:-}" alert="${3:-}"
  if [ -n "$content" ]; then printf '%s' "$content" > "$T/state/usage-seen.json"; else rm -f "$T/state/usage-seen.json"; fi
  CHARTER_OPS_ENV=/nonexistent CHARTER_OPS_STATE="$T/state" CHARTER_DOOR_DATA="$T/data" \
    bash "$here/charter-usage-check.sh" $alert > "$T/out.txt" 2> "$T/err.txt"
  echo "$label: exit $?"
}

check() { # check <label> <want: silent|message> [want-stderr-corrupt]
  local label="$1" want="$2" corrupt="${3:-}"
  local ok=1
  if [ "$want" = silent ]; then grep -q 'usage: nothing new' "$T/out.txt" || ok=0; grep -q 'Charter: an outside wallet' "$T/out.txt" && ok=0
  else grep -q 'Charter: an outside wallet opened' "$T/out.txt" || ok=0; fi
  grep -q 'Traceback' "$T/err.txt" && ok=0
  if [ "$corrupt" = corrupt ]; then grep -qi 'corrupt' "$T/err.txt" || ok=0; fi
  if [ "$ok" = 1 ]; then echo "  pass: $label"; else echo "  FAIL: $label"; echo "--- out:"; cat "$T/out.txt"; echo "--- err:"; cat "$T/err.txt"; fails=$((fails + 1)); fi
}

check_state() { # check_state <label>
  if python3 -c "import json,sys; s=json.load(open('$T/state/usage-seen.json')); sys.exit(0 if '$LEASE' in s.get('leases',[]) else 1)"; then
    echo "  pass: $1"
  else
    echo "  FAIL: $1 (state not rewritten with the lease seen)"; cat "$T/state/usage-seen.json" 2>/dev/null; fails=$((fails + 1))
  fi
}

run "corrupt JSON, dry run" '{oops'
check "corrupt JSON sends nothing" silent corrupt
run "corrupt JSON, --alert" '{oops' --alert
check "corrupt JSON with --alert still sends nothing" silent corrupt
check_state "corrupt JSON state is rewritten valid with the lease seen"

run "non-iterable value, --alert" '{"leases": 123}' --alert
check "a non-iterable seen value sends nothing, no traceback" silent corrupt
check_state "a non-iterable seen value is rewritten valid with the lease seen"

run "top-level list, dry run" '[1, 2]'
check "a top-level list sends nothing" silent corrupt

run "valid state, lease already seen" "{\"leases\": [\"$LEASE\"], \"renewed\": [], \"pitches\": [], \"decided\": []}"
check "a seen lease stays silent" silent

run "valid state, lease unseen" '{"leases": [], "renewed": [], "pitches": [], "decided": []}'
check "an unseen lease still sends its message" message

echo
if [ "$fails" = 0 ]; then echo "ok"; else echo "FAILED: $fails"; exit 1; fi
