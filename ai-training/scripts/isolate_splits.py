"""Reserve validation and evaluation user turns before SFT or preference training."""
import json
import re
import unicodedata
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'data'


def canonical(text):
    return re.sub(r'[\W_]+', '', unicodedata.normalize('NFKC', text).casefold())


def keys(row):
    turns = row.get('messages', row.get('prompt'))
    if isinstance(turns, str):
        return {canonical(t) for t in [turns, row.get('followup')] if t}
    return {canonical(m['content']) for m in turns if m['role'] == 'user'}


def read(path):
    return [json.loads(line) for line in path.read_text(encoding='utf8').splitlines() if line.strip()]


def isolate():
    root = DATA / 'processed'
    reserved = set().union(*(keys(r) for r in read(DATA / 'eval/eval_prompts.jsonl')))
    counts = {}
    for name in ['val', 'train', 'dpo']:
        path = root / f'serevo_{name}.jsonl'
        rows = read(path)
        keep = [r for r in rows if not keys(r) & reserved]
        if not keep:
            raise ValueError(f'No usable rows for {name}')
        if name == 'val':
            reserved.update(set().union(*(keys(r) for r in keep)))
        counts[name] = len(keep)
        # Rebrand generated assistant and system text, preserving original user messages.
        for row in keep:
            for m in row.get('messages', row.get('prompt', [])):
                if isinstance(m, dict) and m['role'] != 'user':
                    m['content'] = m['content'].replace('Serevo', 'Serevo')
            for field in ('chosen', 'rejected'):
                if isinstance(row.get(field), str):
                    row[field] = row[field].replace('Serevo', 'Serevo')
        path.write_text(''.join(json.dumps(r, ensure_ascii=False)+'\n' for r in keep), encoding='utf8')
    return {'train_rows_after_oversample': counts['train'], 'val_rows': counts['val'],
            'dpo_pairs': counts['dpo'], 'holdout_policy': 'All normalized validation and eval user turns excluded from train and DPO'}


if __name__ == '__main__':
    report = DATA / 'processed/build_report.json'
    info = json.loads(report.read_text(encoding='utf8'))
    info.update(isolate())
    report.write_text(json.dumps(info, indent=2)+'\n', encoding='utf8')
    print(info)
