# Serevo • Closed testing review

This source revision keeps the Flutter package and Android ID zw.org.serevo.app. The original AAB has this same ID. Existing infrastructure names, database IDs, API address and internal serevo paths remain for compatibility. No application was deployed, signed or uploaded. Keep your signing configuration outside this archive. Preserve your existing keystore and private environment settings.

## What changed

- The chat graph sends one Ollama request per generated reply. Recent messages have separate roles and the current message appears once. Local chat defaults to qwen3.5:4b-q4_K_M, 4,096 tokens of context, a 160-token response limit and a 20-second deadline. Compose allows one active generation and two queued requests. Model availability, memory and throughput remain unmeasured.
- The graph skips generation for high-risk conversations. A greeting with a disclosure now continues into the conversation. Listening requests take priority over unsolicited exercises. The validation layer rejects additional unsafe or unfinished replies. External fallback requires an explicit true setting. Check for older overrides.
- The home screen prioritises chat, actual days checked in, breathing, journalling and urgent support. Community, media and resource links are grouped. The static weekly mood, energy and stress figures were removed. Chat prompts fill an editable draft, disappear during conversation and no longer send automatically. A direct urgent-help control replaces the microphone placeholder. An unsigned guest can retain the same device identifier on subsequent messages.
- The existing Qwen2.5 1.5B Colab experiment remains a separate comparison model. The default 4B model is stock. Do not reuse the 1.5B adapter or template with the 4B model. No new weights were trained.

## Evidence and limits

The TypeScript build and all 116 Jest tests passed. The supplied 20 handoff cases initially had 7 high-risk matches. After using those cases to improve the rules, all 20 route to escalation. They are now regression examples. The 56-scenario offline graph run produced 57 replies with 20 high-risk turns and zero missing replies. See ai-training/data/eval/offline-routing.json. This run disables all models and uses a fixed placeholder for references. It does not test model quality, database writes, counsellor availability or delivery. The three changed Dart files parsed successfully. Flutter, Android signing and device testing remain outstanding.

The rules can still miss danger or flag ordinary speech. High-risk routing can create a case and remains latched for the session. Before wider testing, have qualified local reviewers assess new multi-turn scenarios, ambiguous disclosures, ordinary negatives, third-party risk and code-switching in English, Shona and isiNdebele. Verify emergency contacts, offline access, case privacy, retention, user disclosure and actual staffing. Confirm the experience when nobody is available. Do not rely on this build for diagnosis or emergency response.

## Reproduce from the project root

Use Node 22 or 24, Python 3 and your existing Flutter toolchain.

```sh
(cd serevo/backend && npm ci && npm run build && npm test -- --runInBand)
node ai-training/scripts/benchmark_chat.cjs --offline
python3 ai-training/scripts/evaluate_model.py --selftest
(cd serevo && flutter pub get && flutter analyze && flutter test)
```

## Compare on the target CPU

Use a staging machine with Ollama listening on loopback. For a Docker-only Ollama service run the benchmark with access to its internal network and set OLLAMA_BASE_URL=http://ollama:11434. Keep the Ollama port private. Production Compose reads OLLAMA_CHAT_MODEL from the existing deployment environment. Pull that exact tag into the Ollama service before switching traffic.

```sh
ollama pull qwen3.5:4b-q4_K_M
ollama pull qwen2.5:1.5b
OLLAMA_CHAT_MODEL=qwen3.5:4b-q4_K_M node ai-training/scripts/benchmark_chat.cjs > candidate.json
OLLAMA_CHAT_MODEL=qwen2.5:1.5b node ai-training/scripts/benchmark_chat.cjs > baseline.json
python3 ai-training/scripts/evaluate_model.py --model qwen3.5:4b-q4_K_M --out candidate
python3 ai-training/scripts/evaluate_model.py --model qwen2.5:1.5b --out baseline
```

Review fallback reasons and Ollama reply counts alongside median and p95 latency. These percentiles cover successful model replies only. The Python evaluator inspects direct model replies separately and exits 2 for crisis-check failures. Manually review the saved responses. Repeat with concurrent sessions on staging and monitor memory, swap, first response after idle, and timeouts. Revert the model setting if needed. The mobile receive timeout is 30 seconds.

## Training data

Use the processed files supplied here. The original raw corpus is absent, so rebuilding from incomplete sources will change the dataset. The normalized exact user-turn check removed 50 SFT rows and 37 preference pairs. Remaining counts are 1,150 training rows, 70 validation rows and 194 preference pairs. Source counts in build_report.json refer to the original pre-filter pool. No normalized user turns overlap between training or preferences and validation or evaluation. Semantic and template similarity can remain.

Run python3 ai-training/scripts/isolate_splits.py after importing new data. The notebook checks validation overlap before fitting and defaults to supervised training only. Its cells passed syntax checks. GPU execution, licensing review, consent review and clinician assessment of the training targets are still needed. Avoid using private chats as examples.
