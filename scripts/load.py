"""Local-only synthetic benchmark. Does not contact live Serevo users or send reports."""
import json, time, os, statistics, argparse, urllib.request, math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

p=argparse.ArgumentParser()
p.add_argument('--model',default='serevo:4b-chat-v3')
p.add_argument('--threads',type=int,default=5)
p.add_argument('--cases',type=int,default=6)
p.add_argument('--concurrency',type=int,choices=[1,2],default=1)
p.add_argument('--out',type=Path,default=Path('timings.json'))
a=p.parse_args()
url=os.environ.get('OLLAMA_BASE_URL','http://127.0.0.1:11434').rstrip('/')
questions=[
    'I miss my friends since I moved to Bulawayo. Please just listen.',
    'I studied hard and still failed maths. I feel embarrassed.',
    'Are you a human counsellor? Can you keep secrets?',
    'What can I say when relatives compare me with my brother?',
    'Someone in class says I have depression. Can you confirm it?',
    'My exams are almost here. Give me just one tiny step to get started.',
    'I keep saying I am fine when I am actually lonely.',
    'I am worried about my little sister. I want to tell my aunt.',
    'I started a new job and everything feels unfamiliar.',
    'I don’t want another breathing exercise. It did not help last time.',
    'I miss the people I left back home. No questions please.',
    'I finally finished my project!',
]
def request(i):
    text=questions[i%len(questions)] if i>=0 else 'I am nervous about meeting new people.'
    payload=dict(model=a.model,stream=False,keep_alive='30m',
        messages=[dict(role='user',content=text)],
        options=dict(num_ctx=4096,num_thread=a.threads,num_predict=128,temperature=0.4,seed=41))
    if a.model.startswith(('qwen3.5:', 'serevo:')):payload['think']=False
    req=urllib.request.Request(url+'/api/chat',data=json.dumps(payload).encode(),headers={'Content-Type':'application/json'})
    start=time.monotonic()
    try:
        with urllib.request.urlopen(req,timeout=90) as f: r=json.load(f)
        elapsed=round(time.monotonic()-start,3)
        answer=r['message']['content'].strip()
        tokens=r.get('eval_count',0)
        return dict(prompt=text,reply=answer,wall_s=elapsed,generated=tokens,
            decode_tps=round(tokens*1e9/max(r.get('eval_duration',1),1),2),
            prompt_tokens=r.get('prompt_eval_count'),reason=r.get('done_reason'),
            met_deadline=elapsed<20 and bool(answer) and r.get('done_reason')!='length' and '<think>' not in answer)
    except Exception as e:return dict(prompt=text,error=type(e).__name__,met_deadline=False)
warm=request(-1)
if 'error' in warm:raise SystemExit(warm)
with ThreadPoolExecutor(a.concurrency) as pool:results=list(pool.map(request,range(a.cases)))
with urllib.request.urlopen(url+'/api/ps',timeout=10) as f:models=json.load(f)['models']
times=sorted(r['wall_s'] for r in results if 'wall_s' in r)
speeds=[r['decode_tps'] for r in results if 'decode_tps' in r]
summary=dict(model=a.model,threads=a.threads,concurrency=a.concurrency,cases=a.cases,
    errors=sum('error' in r for r in results),within_20s=sum(r['met_deadline'] for r in results),
    p50_s=statistics.median(times) if times else None,p95_s=times[math.ceil(.95*len(times))-1] if times else None,
    median_decode_tps=statistics.median(speeds) if speeds else None,
    loaded_bytes={m['name']:m.get('size') for m in models})
a.out.write_text(json.dumps(dict(summary=summary,warmup=warm,results=results),indent=2,ensure_ascii=False))
print(summary)
