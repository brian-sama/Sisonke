#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
out="benchmark-$(date +%Y%m%d-%H%M%S)"
mkdir "$out"
{ nproc; free -h; df -h .; ollama --version; ollama list; } > "$out/system.txt"
(
 while true; do
 awk '/MemAvailable:|SwapFree:/{printf "%s ",$2} END{print ""}' /proc/meminfo
 sleep 1
 done
) >"$out/available-swap-kib.txt" &
sampler=$!
trap 'kill "$sampler" 2>/dev/null || true' EXIT
for c in 1 2;do
 python3 benchmark.py --threads 5 --cases 12 --concurrency "$c" --out "$out/load-$c.json"
done
ollama ps >"$out/loaded.txt"
python3 chat-check.py >"$out/voices.jsonl"
echo "Synthetic test results in $out"
