#!/usr/bin/env python3
"""
Unsloth + QLoRA fine-tuning pipeline for Serevo mental health specialist models.

Supports:
  - gemma4-12b  (unsloth/gemma-4-12b-it-unsloth-bnb-4bit) — recommended 16-24 GB tier
  - gemma4-e4b  (unsloth/gemma-4-e4b-it-unsloth-bnb-4bit) — 12-16 GB resource-constrained tier
  - qwen3.5-9b  (unsloth/Qwen3.5-9B-unsloth-bnb-4bit)     — 16 GB multilingual tier
  - qwen3.5-4b  (unsloth/Qwen3.5-4B-unsloth-bnb-4bit)     — 8-12 GB VPS tier

Validates train/val/eval split isolation and checks coverage across the 10 target
mental health specialist domains before launching GPU training. Exports merged GGUF
weights and a ready-to-import Ollama Modelfile.

Usage:
  # Offline dataset, leakage, and domain-coverage check (no GPU required):
  python3 ai-training/scripts/train_unsloth_qlora.py --preset gemma4-12b --check

  # Train on a CUDA GPU with Unsloth installed:
  python3 ai-training/scripts/train_unsloth_qlora.py --preset gemma4-12b --epochs 3 --export-gguf q4_k_m
"""

import argparse
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_TRAIN = ROOT / "data" / "processed" / "serevo_train.jsonl"
DEFAULT_VAL = ROOT / "data" / "processed" / "serevo_val.jsonl"
DEFAULT_DPO = ROOT / "data" / "processed" / "serevo_dpo.jsonl"
DEFAULT_EVAL = ROOT / "data" / "eval" / "eval_prompts.jsonl"

MODEL_PRESETS = {
    "gemma4-12b": {
        "hf_model": "unsloth/gemma-4-12b-it-unsloth-bnb-4bit",
        "ollama_tag": "serevo-gemma4-12b",
        "max_seq_length": 4096,
        "lora_r": 16,
        "lora_alpha": 16,
        "lr": 1.5e-4,
        "num_ctx": 8192,
        "num_predict": 512,
    },
    "gemma4-e4b": {
        "hf_model": "unsloth/gemma-4-e4b-it-unsloth-bnb-4bit",
        "ollama_tag": "serevo-gemma4-e4b",
        "max_seq_length": 4096,
        "lora_r": 16,
        "lora_alpha": 16,
        "lr": 2.0e-4,
        "num_ctx": 8192,
        "num_predict": 320,
    },
    "qwen3.5-9b": {
        "hf_model": "unsloth/Qwen3.5-9B-unsloth-bnb-4bit",
        "ollama_tag": "serevo-qwen35-9b",
        "max_seq_length": 4096,
        "lora_r": 16,
        "lora_alpha": 16,
        "lr": 1.5e-4,
        "num_ctx": 8192,
        "num_predict": 384,
    },
    "qwen3.5-4b": {
        "hf_model": "unsloth/Qwen3.5-4B-unsloth-bnb-4bit",
        "ollama_tag": "serevo-qwen35-4b",
        "max_seq_length": 2048,
        "lora_r": 16,
        "lora_alpha": 16,
        "lr": 2.0e-4,
        "num_ctx": 4096,
        "num_predict": 160,
    },
}

SPECIALIST_DOMAINS = {
    "anxiety_depression": re.compile(r"\b(anxi|depress|panic|kufungisisa|low mood|overwhelm|sad|hopeless)\b", re.I),
    "cbt_coping": re.compile(r"\b(breathe|breathing|grounding|thought|reframe|cbt|coping|5-4-3-2-1|step)\b", re.I),
    "grief_bereavement": re.compile(r"\b(grief|bereave|died|funeral|passed away|mourning|ndinochema|loss)\b", re.I),
    "relationships": re.compile(r"\b(boyfriend|girlfriend|partner|relationship|friend|jealous|heartbreak|breakup)\b", re.I),
    "academic_pressure": re.compile(r"\b(exam|o-level|a-level|school|university|grades|study|fees|results)\b", re.I),
    "trauma_informed": re.compile(r"\b(trauma|abuse|flashback|nightmare|assault|safe place|musasa|gbv)\b", re.I),
    "substance_misuse": re.compile(r"\b(mutoriro|guka|dombo|broncleer|mbanje|drug|alcohol|addict|substance)\b", re.I),
    "crisis_self_harm": re.compile(r"\b(suicide|kill myself|self-harm|hurt myself|kuzviuraya|childline|116|999)\b", re.I),
    "emotional_intelligence": re.compile(r"\b(feel|feeling|listen|valid|heard|alone|tired|ndakaneta|ngikhathele)\b", re.I),
    "zimbabwe_youth_context": re.compile(r"\b(zimbabwe|shona|ndebele|harare|bulawayo|mhoroi|sawubona|unemploy|family)\b", re.I),
}


def norm(text: str) -> str:
    return re.sub(r"[\W_]+", "", text.casefold())


def load_jsonl(path: Path) -> list[dict]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def extract_user_turns(row: dict) -> list[str]:
    if "messages" in row:
        return [m["content"] for m in row["messages"] if m.get("role") == "user" and m.get("content")]
    if "turns" in row:
        return [t for i, t in enumerate(row["turns"]) if i % 2 == 0]
    if "prompt" in row:
        return [row["prompt"]]
    return []


def check_dataset(train_path: Path, val_path: Path, eval_path: Path) -> dict:
    train_rows = load_jsonl(train_path)
    val_rows = load_jsonl(val_path)
    eval_rows = load_jsonl(eval_path)

    holdout = {norm(t) for r in (val_rows + eval_rows) for t in extract_user_turns(r) if t.strip()}
    leaks = 0
    domain_counts: Counter[str] = Counter()

    for r in train_rows:
        user_turns = extract_user_turns(r)
        if any(norm(t) in holdout for t in user_turns):
            leaks += 1
        blob = json.dumps(r, ensure_ascii=False)
        for domain, pattern in SPECIALIST_DOMAINS.items():
            if pattern.search(blob):
                domain_counts[domain] += 1

    missing_domains = [d for d in SPECIALIST_DOMAINS if domain_counts[d] == 0]
    report = {
        "train_rows": len(train_rows),
        "val_rows": len(val_rows),
        "eval_rows": len(eval_rows),
        "holdout_overlap": leaks,
        "domain_counts": dict(domain_counts),
        "missing_domains": missing_domains,
    }
    return report


def write_ollama_modelfile(out_dir: Path, gguf_name: str, preset: dict) -> Path:
    modelfile = out_dir / "Modelfile"
    modelfile.write_text(
        f"""FROM ./{gguf_name}
PARAMETER temperature 0.4
PARAMETER top_p 0.9
PARAMETER repeat_penalty 1.1
PARAMETER num_ctx {preset['num_ctx']}
PARAMETER num_predict {preset['num_predict']}
SYSTEM \"\"\"You are Serevo, a compassionate mental health support companion for young people in Zimbabwe.
Listen actively with warmth and empathy. Validate emotions without reinforcing harmful beliefs.
Ask at most one thoughtful question at a time and honour requests to just listen.
Never diagnose, prescribe medication, encourage emotional dependency, or promise confidentiality.
Direct crisis disclosures immediately to verified emergency services and human counsellors.\"\"\"
""",
        encoding="utf-8",
    )
    return modelfile


def run_training(args, preset: dict) -> int:
    # Lazy imports so --check works cleanly without CUDA / Unsloth installed
    import torch
    from datasets import Dataset
    from trl import SFTConfig, SFTTrainer
    from unsloth import FastLanguageModel

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is required for Unsloth QLoRA training.")

    model_id = args.model or preset["hf_model"]
    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=model_id,
        max_seq_length=preset["max_seq_length"],
        load_in_4bit=True,
    )
    model = FastLanguageModel.get_peft_model(
        model,
        r=preset["lora_r"],
        lora_alpha=preset["lora_alpha"],
        lora_dropout=0.0,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        use_gradient_checkpointing="unsloth",
        random_state=42,
    )

    train_rows = load_jsonl(args.train)
    val_rows = load_jsonl(args.val)

    def format_row(row):
        messages = row.get("messages") or []
        return {"text": tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=False)}

    train_ds = Dataset.from_list([format_row(r) for r in train_rows if r.get("messages")])
    val_ds = Dataset.from_list([format_row(r) for r in val_rows if r.get("messages")])

    args.out.mkdir(parents=True, exist_ok=True)
    trainer = SFTTrainer(
        model=model,
        tokenizer=tokenizer,
        train_dataset=train_ds,
        eval_dataset=val_ds if len(val_ds) > 0 else None,
        args=SFTConfig(
            output_dir=str(args.out / "checkpoints"),
            num_train_epochs=args.epochs,
            per_device_train_batch_size=args.batch_size,
            gradient_accumulation_steps=args.grad_accum,
            learning_rate=preset["lr"],
            bf16=torch.cuda.is_bf16_supported(),
            fp16=not torch.cuda.is_bf16_supported(),
            logging_steps=10,
            eval_strategy="epoch" if len(val_ds) > 0 else "no",
            save_strategy="epoch",
            dataset_text_field="text",
            max_seq_length=preset["max_seq_length"],
            seed=42,
        ),
    )
    trainer.train()

    adapter_dir = args.out / "lora_adapter"
    model.save_pretrained(str(adapter_dir))
    tokenizer.save_pretrained(str(adapter_dir))

    if args.export_gguf:
        gguf_dir = args.out / "gguf"
        model.save_pretrained_gguf(str(gguf_dir), tokenizer, quantization_method=args.export_gguf)
        gguf_files = sorted(gguf_dir.glob("*.gguf"))
        gguf_name = gguf_files[0].name if gguf_files else f"{preset['ollama_tag']}-{args.export_gguf}.gguf"
        mf = write_ollama_modelfile(gguf_dir, gguf_name, preset)
        print(f"Exported GGUF + Modelfile to {mf}")
        print(f"Import into Ollama with: ollama create {preset['ollama_tag']} -f {mf}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Unsloth + QLoRA specialist fine-tuning for Serevo.")
    ap.add_argument("--preset", choices=sorted(MODEL_PRESETS.keys()), default="gemma4-12b")
    ap.add_argument("--model", help="Optional custom Hugging Face / Unsloth model ID.")
    ap.add_argument("--train", type=Path, default=DEFAULT_TRAIN)
    ap.add_argument("--val", type=Path, default=DEFAULT_VAL)
    ap.add_argument("--eval", type=Path, default=DEFAULT_EVAL)
    ap.add_argument("--out", type=Path, default=ROOT / "runs" / "unsloth-qlora")
    ap.add_argument("--epochs", type=int, default=3)
    ap.add_argument("--batch-size", type=int, default=2)
    ap.add_argument("--grad-accum", type=int, default=8)
    ap.add_argument("--export-gguf", default="q4_k_m", help="GGUF quantisation method (empty string to skip).")
    ap.add_argument("--check", action="store_true", help="Run offline dataset, leakage, and domain-coverage check.")
    args = ap.parse_args()

    preset = MODEL_PRESETS[args.preset]
    report = check_dataset(args.train, args.val, args.eval)
    print(json.dumps({"preset": args.preset, "config": preset, "dataset_report": report}, indent=2))
    if report["holdout_overlap"] > 0:
        print(f"ERROR: Found {report['holdout_overlap']} overlapping user turns between train and val/eval.")
        return 2
    if args.check:
        return 0
    return run_training(args, preset)


if __name__ == "__main__":
    raise SystemExit(main())
