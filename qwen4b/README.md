# Serevo Chat 4B v3 · staging build

Start with qwen4b/RESULTS.md. Serevo is a listening and conversation companion. Keep the backend safety and human-support routes between people and the model. No live services were changed. The Flutter client and dashboard are source code. The older ai-training folder is historical.

## Install on a separate Linux staging host

Use a running local Ollama service, Python 3.9+, curl, sha256sum and 10 GB free disk for installation. The archive contains the trained adapter and merged weight changes. Installation fetches the pinned 2.74 GB public GGUF once, verifies both inputs and reconstructs the complete model. To work offline supply the exact base listed in assemble.py with bash install.sh --base /absolute/path/to/base.gguf. No training or GPU is needed to run it.

From the extracted project root run

    cd qwen4b
    bash install.sh
    bash vps-check.sh
    bash compare.sh

The last command benchmarks only tags already installed. Run off peak. It may evict a loaded model. Check errors, p95 latency, available memory and swap in the generated files. Keep the service private. For a 6-vCPU, 12 GB shared VPS start with five inference threads, one loaded model, one parallel request, queue two and 4096 context. Send think=false in /api/chat. Direct Ollama calls bypass app safeguards. Use a 20 second backend deadline. Test under realistic simultaneous database, dashboard and API traffic before routing users here.

For a backend running on the same host set LOCAL_AI_ENABLED=true, OLLAMA_CHAT_MODEL=serevo:4b-chat-v3, OLLAMA_BASE_URL=http://127.0.0.1:11434, OLLAMA_NUM_THREAD=5, OLLAMA_TIMEOUT_MS=20000 and EXTERNAL_AI_FALLBACK_ENABLED=false. Preserve the old settings and tag for rollback.

## Docker alternative

Use a separate staging copy with new credentials, isolated ports, data volumes and no live messaging integrations. Back up and test restoring PostgreSQL and existing audio before migrating. Populate the voice_uploads volume with existing recordings before mounting it over /app/uploads. Host and container Ollama stores are separate. From the project root with required compose variables set and the staging environment file configured run

    python3 qwen4b/assemble.py
    dc() { docker compose -p serevo_stage -f sisonke/docker-compose.prod.yml -f qwen4b/compose.v3.yml "$@"; }
    dc config --quiet
    dc up -d ollama
    dc cp qwen4b/Modelfile ollama:/tmp/Modelfile
    dc cp qwen4b/serevo-4b-Q4_K_M.gguf ollama:/tmp/serevo-4b-Q4_K_M.gguf
    dc exec -T ollama ollama create serevo:4b-chat-v3 -f /tmp/Modelfile
    dc exec -T ollama ollama list

Build the app services after configuring their secrets. Verify migrations through 0014, then test authenticated chat, guest chat, claimed cases, offline behaviour and rollback on synthetic data. For rollback restore the previous backend config and image, check the original model is available and restore the matching snapshot if necessary. Never drop active tables to downgrade. The compose path has not been exercised here.

## Reproduce and extend

In sisonke/backend run npm ci, npm run build and npm test -- --runInBand. Use npm run db:migrate and node schema-check.cjs against a disposable test database. test-staging.cjs creates synthetic data and requires a fresh isolated local PostgreSQL instance on 127.0.0.1 port 55489, role serevotest, database postgres, DATABASE_URL and a fresh JWT_SECRET. Run node qwen4b/graph-check.cjs from the root with local Ollama and the compiled backend. In sisonke-admin-dashboard run npm ci and npm run build. In sisonke run flutter pub get, flutter analyze, flutter test and a debug build before device QA.

Work in a separate copy of qwen4b to retrain. Use Python with requirements.txt, the original full Hugging Face checkpoint at the revision in ATTRIBUTION.md and enough disk for weights and caches. The JSONL files are ready to use. To regenerate them run prepare.py with the two source CSVs in one directory, then filter_samples.py. Check source digests against corpus/input-sha.json.

    python3 check_data.py
    python3 train.py /path/to/hf --threads 7 --epochs 3 --cache states.safetensors --out rerun
    python3 evaluate.py --dry

reference/pilot.safetensors holds the v2 warm start. The CPU adapter uses a custom layout. For a new export use a clean copy with the new adapter and metrics in result, no assembled GGUF and run python3 export.py /path/to/hf /path/to/public.gguf. Refresh the checksums for your own build before installing. Never apply the adapter a second time to the merged model.

The separate CUDA experiment requires gpu-requirements.txt and a BF16-capable GPU. Review each candidate for relevance, privacy, tone, safety and false human claims. Correct the replies and set reviewed to true only on individually approved rows. Use the same process with human-ranked chosen and rejected answers. Exclude evaluation sources. Save approved subsets separately.

    python3 gpu_train.py reviewed.jsonl --check
    python3 gpu_train.py reviewed.jsonl --out sft
    python3 gpu_train.py ranked.jsonl --sft sft --out preference

This optional path produces PEFT adapters. Merge and quantize separately with compatible Qwen3.5 tools, then repeat safety and quality tests. The included block exporter supports only the CPU run. Never import private conversations by default.
