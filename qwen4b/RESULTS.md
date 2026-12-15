# Serevo v3 audit and release decisions

**Decision — keep in staging.** This package updates the source, builds the backend and dashboard and provides a working Ollama model. Closed testing still needs device, human and infrastructure checks.

## Model and data

- 500 training examples, up from 150. These comprise the previous 150, another 40 authored examples and 310 filtered synthetic everyday conversations. 303 have multiple user turns. No private app conversations were used.
- Training covered 7,883 answer tokens per pass. The rank-16 adapter updates seven projections in the final transformer block only, with 958,464 trainable parameters. The selected epoch was 3. The adapter and quantized merged weight changes are under result. The pinned deployment base remains Q4_K_M with the seven modified projections stored at Q8_0.
- On the same 66 validation examples, average negative log likelihood per target token was 2.525 for base, 2.158 for v2 and 1.659 for v3. Lower is better. The 23.1% relative drop from v2 measures fit to this small synthetic validation set used for checkpoint selection. It does not establish conversational preference, clinical benefit or real-world safety.
- corpus contains 30,000 candidate windows from 13,943 synthetic transcripts, 3,000 evaluation windows and 5,000 automatically mismatched answer pairs. Windows can share context. After excluding 35 validation examples and their source siblings, 2,858 evaluation windows remain. The pairs are unreviewed. No preference training or multi-layer GPU run was performed. The GPU input checker was exercised with 500 rows.
- result/blind/review.jsonl has 8 paired prompts and 16 shuffled answers. Have two people score independently using review.md before opening the key. In case 2, v3 followed the change to career uncertainty while v2 returned to ballet. In case 1, v3 assumed the user enjoyed their job. Other smoke tests show awkward phrasing and generic responses. No human preference result is available.

## Local tests

| Check | Observed |
| --- | --- |
| Warm Ollama, 12 prompts, one client | Median 1.44 s, p95 2.99 s, median 26.0 generated tokens/s |
| Warm Ollama, six prompts, two clients sharing one slot | Median 3.58 s, p95 5.01 s, all six below 20 s |
| Backend | TypeScript build, 139 Jest tests across 13 suites |
| Disposable PostgreSQL | 37 HTTP status assertions plus content and privacy checks. Migration rerun and schema column check passed |
| Dashboard | Vite production build passed. Main JS chunk 456.29 kB before gzip. Lazy chunks load separately |
| Mobile | 18 Dart files parsed offline. Four added Flutter tests remain unexecuted |

The local CPU benchmark used five threads, context 4096 and warm short prompts. Ollama reported 3.05 GB loaded for the model. This excludes other services and is not total machine memory. The VPS and its six existing model tags were unavailable. No real devices or live users participated. See result for raw timings, persona probes, routing tests and logs. The database streaming test used controlled model output. The graph tests used Ollama without a live user database.

## Application changes and remaining checks

1. **Conversation.** Added automatic, listening, thinking and distraction modes and optional user-managed preferences. Feelix and Felicia retain distinct styles. Recent chat context is bounded. Validate long discussions, topic changes, emotional dependence, age-appropriate replies, false reassurance and escalation with trained reviewers. Review Shona, isiNdebele and code-switching with native speakers before claiming support. The new controls and pilot responses focus on English.
2. **Privacy.** Updated chat deletion, feedback categories, role checks, queue visibility, community identity fields, circle membership, device tokens and notification content. New chat and server deletion are separate. Support cases, reports and backups have separate retention. Review consent, export, deletion, logs and backup expiry with the operator. Verify cross-account behaviour on shared devices and upgrades. Legacy unscoped records can remain on the device and may be visible signed out. Existing full local reset affects other profiles on the same device.
3. **Mobile.** Simplified chat controls, saved offline resources, mood note and tag encryption, owner-scoped journal access, voice cleanup and a neutral opt-in evening reminder. Voice recordings use private file storage without separate audio encryption. Test encryption key recovery, old data migration, playback, offline failures, notification permissions, reboot, accessibility and low-end Android layouts. Verify SMS drafts with a trusted test contact. A draft is not delivery.
4. **Counsellor handoff.** Updated case reuse, atomic claims, assigned-counsellor conversation, authenticated voice access, reconnect refresh and staff event privacy. Test two simultaneous counsellors, anonymous guests, message delivery, recording retention, staff availability and fallback when no one is online. A routed case does not guarantee a person has responded.
5. **Delivery and operations.** The server validates and stores the complete reply before sending NDJSON chunks. This avoids exposing unchecked partial text and does not accelerate generation. Test reverse-proxy buffering, connection drops, duplicate sends, queue overload, database restore and model rollback. Verify installed-model checksums, resource peaks and sustained latency with the app running.
6. **Release.** Automatic approval review blocked Flutter startup because it attempted cloud instance metadata access. Offline parsing cannot check types, dependency compatibility or runtime behaviour. Complete analysis, tests, debug build, signed bundle, closed-track QA and Play disclosures in the release environment. No deployment, signing, push delivery or Play Console changes took place.

## Conversation regression check

Across 12 turns in eight simulated conversations the final graph used Ollama 11 times and routed the urgent case through rules. Its first cold request took 10.82 seconds. Later model turns took 0.78–4.48 seconds. The first listening run repeated the same sentence. With a revised continuation prompt the next run referred to the broken headphones. A subsequent draft reversed the owner of those headphones. A school-fees reply also made an unsupported assumption. Compare graph-before.json and graph.json in result. Generation varies between runs. Include ownership, speaker perspective and factual restraint in the next human-reviewed training set and rerun those cases before rollout.
