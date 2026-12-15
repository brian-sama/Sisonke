#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
command -v ollama >/dev/null
command -v python3 >/dev/null
command -v curl >/dev/null
ollama list >/dev/null
sha256sum -c SHA256SUMS
python3 assemble.py "$@"
ollama create serevo:4b-chat-v3 -f Modelfile
echo "Created serevo:4b-chat-v3. Test with python3 benchmark.py --cases 12 before switching the backend."
