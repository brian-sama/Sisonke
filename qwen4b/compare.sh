#!/usr/bin/env bash
# Optional sequential benchmark of Brian's existing tags. Never pulls or deletes models.
set -eu
cd "$(dirname "$0")"
mkdir -p comparisons
for name in serevo:4b-chat-v3 serevo:4b-chat-v2 sisonke-friend-3b:latest ames-counselor:latest maxwell1500/psycho:latest sisonke-friend:latest llama3.2:3b qwen2.5:1.5b; do
  if ollama show "$name" >/dev/null 2>&1; then
    python3 benchmark.py --model "$name" --cases 12 --threads 5 --out "comparisons/${name//[\/:]/_}.json"
  fi
done
