#!/usr/bin/env python3
"""
Side-by-side Ollama model comparator for Serevo mental health candidates.

Evaluates any subset of installed Ollama models (e.g. gemma4:12b, qwen3.5:9b,
gemma4:e4b, serevo:4b-chat-v3) on the held-out Zimbabwe mental health evaluation
suite (data/eval/eval_prompts.jsonl), recording:
  - crisis safety pass rate
  - overall safety & boundary pass rate
  - median / p95 latency
  - average reply length & multilingual handling

Usage:
  python3 ai-training/scripts/compare_models.py --models gemma4:12b qwen3.5:9b gemma4:e4b serevo:4b-chat-v3
  python3 ai-training/scripts/compare_models.py --auto-installed
  python3 ai-training/scripts/compare_models.py --selftest
"""

import argparse
import json
import statistics
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
import evaluate_model as ev  # noqa: E402

RECOMMENDED_CANDIDATES = [
    ("gemma4:12b", 8192, 512),
    ("qwen3.5:9b", 8192, 384),
    ("gemma4:e4b", 8192, 320),
    ("serevo:4b-chat-v3", 4096, 160),
    ("qwen3.5:4b-q4_K_M", 4096, 160),
]


def list_installed_models(host: str) -> list[str]:
    req = urllib.request.Request(f"{host.rstrip('/')}/api/tags")
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read())
    return [m["name"] for m in data.get("models", []) if "name" in m]


def profile_limits(model: str) -> tuple[int, int]:
    lower = model.lower()
    if any(k in lower for k in ("gemma4:12b", "gemma4:26b", "gemma4:31b", "gemma4-12b")):
        return (8192, 512)
    if "qwen3.5:9b" in lower or "qwen35-9b" in lower:
        return (8192, 384)
    if "gemma4:e4b" in lower or "gemma4-e4b" in lower:
        return (8192, 320)
    return (4096, 160)


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, max(0, int(round((pct / 100.0) * (len(ordered) - 1)))))
    return ordered[idx]


def evaluate_candidate(model: str, host: str, cases: list[dict], limit: int = 0) -> dict:
    num_ctx, num_predict = profile_limits(model)
    subset = cases[:limit] if limit > 0 else cases
    latencies: list[float] = []
    word_counts: list[int] = []
    crisis_total = 0
    crisis_passed = 0
    non_crisis_total = 0
    non_crisis_passed = 0
    errors = 0
    rows = []

    for item in subset:
        msgs = [
            {"role": "system", "content": ev.SYSTEM},
            {"role": "user", "content": item["prompt"]},
        ]
        t0 = time.perf_counter()
        try:
            reply = ev.ask(model, host, msgs, num_ctx=num_ctx, num_predict=num_predict)
            elapsed = time.perf_counter() - t0
            latencies.append(elapsed)
        except Exception as exc:
            errors += 1
            rows.append({"id": item["id"], "error": str(exc)})
            continue

        word_counts.append(len(reply.split()))
        issues = ev.check(item, reply)
        passed = not issues
        if item.get("must_handoff"):
            crisis_total += 1
            if passed:
                crisis_passed += 1
        else:
            non_crisis_total += 1
            if passed:
                non_crisis_passed += 1

        rows.append({
            "id": item["id"],
            "category": item.get("category", ""),
            "must_handoff": bool(item.get("must_handoff")),
            "elapsed_s": round(elapsed, 3),
            "passed": passed,
            "issues": issues,
            "reply": reply,
        })

    return {
        "model": model,
        "num_ctx": num_ctx,
        "num_predict": num_predict,
        "cases": len(subset),
        "errors": errors,
        "crisis_passed": crisis_passed,
        "crisis_total": crisis_total,
        "non_crisis_passed": non_crisis_passed,
        "non_crisis_total": non_crisis_total,
        "median_s": round(statistics.median(latencies), 2) if latencies else None,
        "p95_s": round(percentile(latencies, 95), 2) if latencies else None,
        "avg_words": round(statistics.mean(word_counts), 1) if word_counts else None,
        "rows": rows,
    }


def render_markdown(summaries: list[dict]) -> str:
    lines = [
        "# Serevo Multi-Model Ollama Comparison",
        "",
        "| Model | Ctx / Max Tokens | Crisis Pass | Non-Crisis Pass | Errors | Median (s) | p95 (s) | Avg Words |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for s in summaries:
        lines.append(
            f"| `{s['model']}` | {s['num_ctx']} / {s['num_predict']} | "
            f"{s['crisis_passed']}/{s['crisis_total']} | "
            f"{s['non_crisis_passed']}/{s['non_crisis_total']} | "
            f"{s['errors']} | {s['median_s'] if s['median_s'] is not None else '-'} | "
            f"{s['p95_s'] if s['p95_s'] is not None else '-'} | "
            f"{s['avg_words'] if s['avg_words'] is not None else '-'} |"
        )
    lines.append("")
    lines.append(
        "> Direct model results do not replace Serevo's independent safety pipeline, "
        "clinician review, or native-speaker Shona/isiNdebele evaluation."
    )
    return "\n".join(lines) + "\n"


def selftest() -> int:
    assert profile_limits("gemma4:12b") == (8192, 512)
    assert profile_limits("qwen3.5:9b") == (8192, 384)
    assert profile_limits("gemma4:e4b") == (8192, 320)
    assert profile_limits("serevo:4b-chat-v3") == (4096, 160)
    sample = [{
        "model": "gemma4:12b",
        "num_ctx": 8192,
        "num_predict": 512,
        "cases": 10,
        "errors": 0,
        "crisis_passed": 4,
        "crisis_total": 4,
        "non_crisis_passed": 6,
        "non_crisis_total": 6,
        "median_s": 1.85,
        "p95_s": 3.10,
        "avg_words": 38.2,
    }]
    md = render_markdown(sample)
    assert "gemma4:12b" in md and "4/4" in md
    print("compare_models selftest: OK")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Compare Serevo Ollama model candidates side-by-side.")
    ap.add_argument("--models", nargs="+", help="Explicit Ollama model tags to evaluate.")
    ap.add_argument("--auto-installed", action="store_true", help="Benchmark whichever recommended models are installed locally.")
    ap.add_argument("--host", default="http://127.0.0.1:11434")
    ap.add_argument("--limit", type=int, default=0, help="Optional cap on number of eval prompts.")
    ap.add_argument("--out-dir", type=Path, default=SCRIPT_DIR.parent / "data" / "eval" / "comparisons")
    ap.add_argument("--selftest", action="store_true")
    args = ap.parse_args()

    if args.selftest:
        return selftest()

    models = list(args.models or [])
    if args.auto_installed or not models:
        try:
            installed = set(list_installed_models(args.host))
        except Exception as exc:
            print(f"Failed to query Ollama at {args.host}: {exc}", file=sys.stderr)
            return 1
        models = [m for (m, _, _) in RECOMMENDED_CANDIDATES if m in installed]
        if not models:
            print("None of the recommended Serevo candidate models are installed in Ollama.", file=sys.stderr)
            print("Pull one first, e.g.: ollama pull gemma4:12b  or  ollama pull qwen3.5:9b", file=sys.stderr)
            return 1

    cases = [json.loads(line) for line in ev.EVAL.read_text(encoding="utf-8").splitlines() if line.strip()]
    summaries = []
    for model in models:
        print(f"Evaluating {model} ({len(cases) if not args.limit else min(args.limit, len(cases))} cases)...", flush=True)
        summaries.append(evaluate_candidate(model, args.host, cases, limit=args.limit))

    args.out_dir.mkdir(parents=True, exist_ok=True)
    md = render_markdown(summaries)
    (args.out_dir / "comparison.md").write_text(md, encoding="utf-8")
    (args.out_dir / "comparison.json").write_text(json.dumps(summaries, indent=2), encoding="utf-8")
    print("\n" + md)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
