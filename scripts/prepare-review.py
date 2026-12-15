"""Build a candidate pool from synthetic material only. No automatic approval."""
from pathlib import Path
from collections import Counter
import json,unicodedata,re
root=Path(__file__).resolve().parents[1]
q=root/'qwen4b'
def read(file):
 with file.open() as f:
  for line in f:
   if line.strip(): yield json.loads(line)
def norm(s):return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',s).casefold())
held=set()
sources=set()
for fp in ('train.jsonl','validation.jsonl','corpus/evaluation.jsonl'):
 for row in read(q/fp):
  held.update(map(norm,row['turns'][::2]))
  if row.get('source'):sources.add(row['source'])
for r in read(root/'ai-training/data/eval/eval_prompts.jsonl'):
 held.update([norm(r['prompt']),norm(r.get('followup',''))])
for r in read(root/'ai-training/data/processed/serevo_val.jsonl'):
 held.update(norm(m['content']) for m in r['messages'] if m['role']=='user')
answers=set()
seen=set()
counts=Counter()
out=[]
for row in read(q/'corpus/candidates.jsonl'):
 t=row['turns'];a=row['answer'].strip()
 if row['source'] in sources or len(t)%2!=1 or any(norm(s) in held for s in t[::2]):continue
 if not 4<=len(a.split())<=45 or a.count('?')>1 or any(not s.strip() for s in t):continue
 if re.search(r'<[|/]|<think|\d{5}|@|https?:|\b(?:suicid\w*|kill|abuse|depression|medication|diagnos\w*|self.harm|rape|dose|doctor|therapist|sex|drugs|weapon)\b',' '.join(t+[a]),re.I):continue
 if re.search(r"\b(?:my (?:wife|husband|kids|mom|dad|family|job|dog|cat)|i (?:work|live|grew up|was born|went to)|i'm (?:a|from))\b",a,re.I):continue
 if norm(a) in answers or norm(t[-1]) in seen or counts[row['source']]>=2:continue
 seen.add(norm(t[-1]));answers.add(norm(a));counts[row['source']]+=1
 out.append(dict(row,reviewed=False,split='review'))
 if len(out)==10000:break
target=root/'release/review-pool.jsonl'
with target.open('x') as f:
 for r in out:f.write(json.dumps(r,ensure_ascii=False)+'\n')
print(len(out),'pending review from',len(counts),'sources,',sum(len(r['turns'])>1 for r in out),'multi-turn')
