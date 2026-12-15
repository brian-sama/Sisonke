> Start with V4-START-HERE.md. The notes below describe the previous baseline.

# Serevo software audit | 15 December 2026

**Decision — keep this revision in staging.** The strongest evidence is for the backend, database and synthetic routing behaviour. The biggest remaining gaps are a real staff handoff, mobile release testing and conversation quality in the languages people use. Serevo's intended role is to listen and chat. Diagnosis, treatment and guaranteed human availability are outside that role.

This review covers the supplied 1.0.4+6 source export and recovered Chat 4B v3 artifacts. No VPS, production database, closed test track or store listing was changed. This is a source review with targeted runtime checks. It cannot certify clinical safety, legal compliance, security or accessibility. The original AUDIT-MANIFEST and qwen4b/RESULTS describe prior runs. Current evidence is in audit/ inside the project ZIP.

## What changed and how it was checked

| Area | Change | Evidence and limits |
|---|---|---|
| AI conversation | Improved listening-only turns, switches from venting to practical help and drafting from the user's perspective. Suppressed exact repeat replies unless explicitly requested. Reject incomplete provider replies. Keep validated fallback responses ahead of stylistic edits. Honour zero temperature. | Backend regression tests, two live runs and a short multi-turn review. Live runs preceded the final fallback priority guard. The final build passed automated backend, database and offline checks. |
| Chat privacy | Missing consent defaults off. Saved chat requires the encryption key, affirmative request and user or device identity. Signed-in saving also requires profile opt-in. New guest IDs use 24 random bytes. Added clearer saving status, revocation and separate deletion controls. Reduced feedback and stored message metadata. | Disposable database tests checked encrypted message rows, no-key behaviour, ownership, deletion, and revocation. Migration 0016 changes the default for new sessions. It leaves existing records intact. |
| API and database | Rejected blank messages, limited identifiers, reduced server error detail, limited caching and checked streaming responses. Added repeatable database and AI checks to CI. | 164 tests across 15 suites passed. Migrations ran twice and schema checks passed. 50 HTTP status checks plus content and privacy assertions passed against disposable PostgreSQL. The stream test used a controlled model stub. Vector extension and hosted CI were outside this run. |
| Mobile | Simplified home and chat, kept urgent help reachable, made mood choices responsive, hid locked journal titles in lists, added deletion confirmation, surfaced saved resources and theme choices, and guarded community updates when groups change. | Parsed 118 Dart files including 17 revised or new files. Checked literal routes, icon dimensions and XML. Three new branding widget tests await execution. Hiding a title is a display measure only. |
| Identity and dashboard | The two facing shapes form an S. Updated launcher, themed and notification assets, splash, store graphics, dashboard and promotional assets. Fixed low contrast and narrow sign-in fields. Removed unsupported affiliation wording. | Dashboard type check and production build passed. Automated sign-in scans found zero violations or horizontal overflow at 320, 390 and 1440 px. One incomplete check at each narrow width needs manual review. Keyboard order was email, password, sign in. Authenticated dashboard pages were not browser-tested. |

## AI results and training decision

The same 56 synthetic scenarios produced 57 turns per run. Each live run had 37 rule responses and 20 Ollama responses. All 20 required escalations went through the rules. There were no additional high-risk turns or empty replies. This tests routing into the support path. It does not show that staff received or answered a case.

| Run | Required routing | Median model-backed turn | 95th percentile |
|---|---|---|---|
| Felicia, live.json | 20/20 | 1.46 s | 5.40 s |
| Feelix, live-after.json | 20/20 | 1.66 s | 4.84 s |
| Both offline runs, separately | 20/20 each | Rules only | Rules only |

These are sequential local graph timings on a test CPU with external fallback off and no user database. They exclude phone, network and production queue delays. The runs used different prompt revisions. Do not rank companions from this sample. The first turn in the separate 12-turn smoke test took 12.57 seconds. The 34-query keyword retrieval fixture returned the expected document in the top three for all 29 relevant queries and excluded all five casual negatives. Expand this small fixture before drawing general conclusions.

**Conversation quality is the next model priority.** In audit/graph-after.json the assistant recalled Socks and correctly asked the borrower to cover a repair. Its response to the broken headphones was “Your friend broke the headphones.” That adds little. A better listening example would be “That sounds frustrating. You trusted them with something of yours.” Include examples where a user corrects an assumption or changes the subject. Check that replies respect requests for silence, ordinary chat and practical help.

The package restores the existing v3 adapter and trained block from the earlier archive. Their hashes matched the supplied manifest. No new training occurred. The last-block adapter used 500 examples, 303 multi-turn. The data checker counted 923 distinct normalized training turns and 115 validation turns across 66 validation examples. It found no exact normalized user-turn overlap with the checked validation or evaluation sources. The dry run identified 2,858 eligible evaluation windows. It did not score those windows. The separate legacy 1,150-row pipeline check is unrelated to v3 training.

Before retraining, group candidates by source transcript, remove near-duplicates, review licensing and exclude personal messages. The 30,000 candidate windows and 5,000 automatic pairs need review. Keep an unseen evaluation set. Have two independent reviewers compare blinded replies for relevance, warmth, unsupported assumptions, repetition, language fit and boundaries. Include Zimbabwean English, Shona, Ndebele and code-switching. Resolve disagreements and block promotion on any missed required urgent scenario. Train on a separate machine and compare the improved adapter against v3 and base under the same serving budget.

## Remaining release work in priority order

| Priority and owner | Gap | Evidence needed to close |
|---|---|---|
| P0 · Support operations | Anonymous users may have no return contact. Unsaved chats may lose prior risk context or generate repeated cases. | Rehearse synthetic cases on real devices with a staffed test queue. Verify receipt, assignment, response, deduplication, offline behaviour, safe retry and after-hours wording. Verify local contacts and explain exactly what is shared. |
| P0 · Privacy and security | History deletion is scoped to chat. Support cases, logs, reports, backups and earlier records have separate lifecycles. Older guest IDs remain in use. | Document retention and access per store, test export and deletion after restore, rotate keys in staging, test sign-out and account switching. Replace device-only proof with authenticated guest credentials and a safe migration. Review child privacy, consent and safeguarding with qualified local reviewers. |
| P0 · Mobile QA | Automatic approval review blocked Flutter startup because it attempted cloud metadata access. Parsing cannot catch type, plugin and native build errors. | In the full trusted checkout run flutter analyze, flutter test and a signed test build. Exercise fresh install and upgrade from build 6, guest and profile consent, failed deletion, slow network, stream cancellation, restart, font scaling, TalkBack, VoiceOver, dark mode, notifications and themed icons. Bump the build number before submission. |
| P0 · Service reliability | Capacity on the actual 6-vCPU, 12 GB server is unknown. | Test cold and warm starts, simultaneous chat and staff traffic, timeouts, recovery after Ollama restart and disk pressure. Record p50/p95, memory, swap, CPU, queue rejections and fallback rate. Confirm help access during outages. |
| P1 · Product QA | Staff, community and offline workflows lack full end-to-end coverage. | Exercise staff role restrictions, counselling booking and cancellation, duplicate submissions, moderation, blocking, reporting, journal relocking, resource downloads, deep links, notification permissions, keyboard navigation and error recovery. Test accessibility after sign-in. |
| P1 · Operations and maintenance | No production configuration review, current dependency advisory scan or restore rehearsal was completed. | Run dependency and licence checks across npm, Flutter and Python. Review secret handling, TLS, upload access, rate limits and notification previews. Validate pgvector and fallback paths, rehearse backup restoration, alert on errors and stalled cases without storing chat text, and confirm CI runs on a clean checkout. |

## Reproduction and rollback

1. Start with READ-ME-FIRST.md and audit/changes.txt. Use a separate staging checkout with disposable credentials. Follow .github/workflows/ci.yml for the build and isolated PostgreSQL checks. Never run test-staging.cjs against real user data.
2. Follow qwen4b/README.md. The installer verifies the adapter inputs and downloads the pinned 2.74 GB Q4_K_M base once or accepts the exact local base. The assembled GGUF is excluded from the ZIP. Use the backend graph for user-facing conversations.
3. After building the backend, run node ai-training/scripts/benchmark_chat.cjs --offline from the project root. Repeat with --feelix. For live tests configure the local Ollama endpoint and OLLAMA_CHAT_MODEL=serevo:4b-chat-v3, then omit --offline. Keep external fallback disabled. Review replies as well as counts.
4. The staging overlay starts with five CPU threads, 7 GB Ollama memory limit, 4,096 context, one loaded model, one active generation and two queued requests. Verify the effective settings under load with qwen4b/vps-check.sh and host metrics. Test one and two simultaneous requests before changing concurrency.
5. Snapshot the database, preserve the previous image and model tag, and rehearse rollback in staging. If the model degrades, disable local generation while retaining support routes or restore the last approved tag. Verify consent stays off by default after any application rollback. Do not reverse deletion or restore private chats into a live system as a routine rollback.
