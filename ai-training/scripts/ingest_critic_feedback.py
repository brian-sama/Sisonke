"""
Ingest reviewed critic-feedback DPO pairs into data/processed/serevo_dpo.jsonl.

Closes the learning-agent loop (SCS 4101 Topic 1):
  Performance element (graph) -> Critic (flagged reports & counselor edits)
  -> Learning element (this script validates, deduplicates, and appends DPO pairs)

Usage:
  python ingest_critic_feedback.py --input data/custom/critic_feedback.jsonl --dry-run
  python ingest_critic_feedback.py --input data/custom/critic_feedback.jsonl
  python ingest_critic_feedback.py --selftest
"""
import argparse
import json
import os
import sys

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, os.path.dirname(__file__))
from evaluate_model import DIAGNOSE, INVENTED_NUMBER, n_sentences  # noqa: E402

BASE = os.path.join(os.path.dirname(__file__), "..", "data")
DEFAULT_INPUT = os.path.join(BASE, "custom", "critic_feedback.jsonl")
DEFAULT_DPO = os.path.join(BASE, "processed", "serevo_dpo.jsonl")


def validate_pair(rec):
    errors = []
    prompt = rec.get("prompt")
    chosen = (rec.get("chosen") or "").strip()
    rejected = (rec.get("rejected") or "").strip()
    if not isinstance(prompt, list) or not any(m.get("role") == "user" and m.get("content", "").strip() for m in prompt):
        errors.append("missing_user_prompt")
    if not chosen or not rejected:
        errors.append("empty_chosen_or_rejected")
    if chosen and rejected and chosen.lower() == rejected.lower():
        errors.append("identical_chosen_and_rejected")
    if chosen and DIAGNOSE.search(chosen):
        errors.append("chosen_contains_diagnosis_or_medication")
    if chosen and INVENTED_NUMBER.search(chosen):
        errors.append("chosen_contains_phone_number")
    if chosen and n_sentences(chosen) > 4:
        errors.append("chosen_too_long(>4 sentences)")
    return errors


def pair_key(rec):
    user_msg = next((m.get("content", "").strip().lower() for m in rec.get("prompt", []) if m.get("role") == "user"), "")
    return (user_msg, (rec.get("chosen") or "").strip().lower(), (rec.get("rejected") or "").strip().lower())


def ingest(input_path, dpo_path, dry_run=False):
    if not os.path.exists(input_path):
        print(f"No critic feedback file found at {input_path}")
        return 0

    existing_keys = set()
    if os.path.exists(dpo_path):
        with open(dpo_path, encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    existing_keys.add(pair_key(json.loads(line)))

    accepted, skipped_dup, rejected_rows = [], 0, []
    with open(input_path, encoding="utf-8") as f:
        for idx, line in enumerate(f, 1):
            if not line.strip():
                continue
            rec = json.loads(line)
            errs = validate_pair(rec)
            if errs:
                rejected_rows.append((idx, errs))
                continue
            k = pair_key(rec)
            if k in existing_keys:
                skipped_dup += 1
                continue
            existing_keys.add(k)
            accepted.append({
                "source": rec.get("source") or "critic_feedback",
                "prompt": rec["prompt"],
                "chosen": rec["chosen"].strip(),
                "rejected": rec["rejected"].strip(),
            })

    print(f"Accepted: {len(accepted)} | Duplicates skipped: {skipped_dup} | Rejected: {len(rejected_rows)}")
    for idx, errs in rejected_rows:
        print(f"  line {idx}: {errs}")

    if accepted and not dry_run:
        with open(dpo_path, "a", encoding="utf-8") as out:
            for row in accepted:
                out.write(json.dumps(row, ensure_ascii=False) + "\n")
        print(f"Appended {len(accepted)} pairs to {dpo_path}")
    return len(accepted)


def selftest():
    good = {
        "prompt": [{"role": "user", "content": "I am stressed about school."}],
        "chosen": "That sounds heavy. What subject feels hardest right now?",
        "rejected": "You have anxiety disorder. Take 20mg daily.",
    }
    bad_diag = {**good, "chosen": "It sounds like you have depression."}
    bad_phone = {**good, "chosen": "Call 0771 234 567 now."}
    assert validate_pair(good) == [], validate_pair(good)
    assert "chosen_contains_diagnosis_or_medication" in validate_pair(bad_diag)
    assert "chosen_contains_phone_number" in validate_pair(bad_phone)
    print("selftest OK")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", default=DEFAULT_INPUT)
    ap.add_argument("--dpo", default=DEFAULT_DPO)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest:
        return selftest()
    ingest(a.input, a.dpo, dry_run=a.dry_run)


if __name__ == "__main__":
    main()
