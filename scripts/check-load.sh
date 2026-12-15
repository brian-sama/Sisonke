#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export OLLAMA_BASE_URL="${OLLAMA_BASE_URL:-http://127.0.0.1:11434}"
[[ "$OLLAMA_BASE_URL" =~ ^http://127\.0\.0\.1:[0-9]+$ ]] || exit 2
out=$(mktemp -d ./load-XXXXXX)
echo "$out"
(while true; do
awk '/MemAvailable:|SwapFree:/{printf "%s ",$2} END{print ""}' /proc/meminfo
sleep 1
done) >"$out/available-swap-kib.txt" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for c in 1 2; do
 python3 load.py --cases "${CASES:-12}" --concurrency "$c" --out "$out/$c.json"
done
python3 - "$out" <<'PY'
import json,sys,pathlib
p=pathlib.Path(sys.argv[1])
s=[json.loads((p/f'{i}.json').read_text())['summary'] for i in [1,2]]
print('minimum available KiB',min(int(r.split()[0]) for r in (p/'available-swap-kib.txt').read_text().splitlines()))
sys.exit(int(any(not i['cases'] or i['within_20s']!=i['cases'] for i in s)))
PY
