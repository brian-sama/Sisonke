"""Recheck supervision format, split integrity, and the available legacy holdouts."""
from pathlib import Path
import json,re,unicodedata
D=Path(__file__).resolve().parent
def records(path):return [json.loads(s) for s in path.read_text().splitlines() if s.strip()]
def norm(t):return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',t).casefold())
seen={}
for split in ['train','validation']:
    rows=records(D/(split+'.jsonl'))
    assert len(rows)>0
    for r in rows:
        assert r['split']==split and len(r['turns'])%2==1
        assert 0<len(r['answer'].split())<=55 and r['answer'].count('?')<=1
        assert not re.search(r'<\||<think>|\d{5,}|https?://|@',r['answer'])
    seen[split]={norm(t) for r in rows for t in r['turns'][::2]}
    print(split,len(rows),'records,',len(seen[split]),'unique normalized user turns')
assert not seen['train']&seen['validation']
legacy=D.parent/'ai-training/data'
if legacy.exists():
    hold={norm(m['content']) for r in records(legacy/'processed/serevo_val.jsonl') for m in r['messages'] if m['role']=='user'}
    hold.update(norm(t) for r in records(legacy/'eval/eval_prompts.jsonl') for t in [r['prompt'],r.get('followup','')])
    assert not (seen['train']|seen['validation'])&hold
    print('No normalized user-turn overlap with legacy validation or evaluation')
