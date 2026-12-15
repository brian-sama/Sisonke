"""Create disjoint review pools and a smaller training experiment from two pinned synthetic CSVs."""
import csv,json,re,random,sys,hashlib,collections
from pathlib import Path
D=Path(__file__).resolve().parent
rng=random.Random(310)
norm=lambda x:re.sub(r'[\W_]+','',x.casefold())
def rows(p):return [json.loads(x) for x in p.read_text().splitlines()]
def save(name,ls):
    with (D/name).open('w') as f:
        for r in ls:print(json.dumps(r,ensure_ascii=False),file=f)
train=rows(D/'reference/train.jsonl')
valid=rows(D/'reference/validation.jsonl')
legacy=D.parent/'ai-training/data'
blocked={norm(t) for r in train+valid for t in r['turns'][::2]}
if legacy.exists():
    blocked.update(norm(m['content']) for r in rows(legacy/'processed/serevo_val.jsonl') for m in r['messages'] if m['role']=='user')
    blocked.update(norm(t) for r in rows(legacy/'eval/eval_prompts.jsonl') for t in [r['prompt'],r.get('followup','')])
unsafe=re.compile(r'\b(?:suicid\w*|depress\w*|anxiety|die|murder|kill\w*|dead|pain|cancer|drug\w*|diagnos\w*|medic\w*|therap\w*|trauma|abuse\w*|gun\w*|weapon\w*|hate|rape|sex\w*|porn\w*|naked|alcohol\w*|dating|marry|married|drunk|cigarette\w*|bipolar|mental|weight|diet\w*|body|sick|health\w*|religion|church|god|jesus|allah|politic\w*|hurt\w*|fuck\w*|shit|secret\w*|phone|years? old|live in|email|address|meet up|my name|your name|call me|bye|goodbye|nice to meet|talk to you later|keep in touch)\b|[<>@{}\[\]#]|http|\d{3}',re.I)
human=re.compile(r"\b(?:i|me|mine|my|us|we|our|same here|too|also|likewise|myself|let.s|personally|you too|should|you need|you must|promise|sure will|how about you|what about you|your number)\b",re.I)
seen=set();groups=[];files={}
for fn in ['Synthetic-Persona-Chat_train.csv','New-Persona-New-Conversations.csv']:
    p=Path(sys.argv[1])/fn
    files[fn]=hashlib.sha256(p.read_bytes()).hexdigest()
    for i,r in enumerate(csv.reader(p.open())):
        if len(r)!=3:continue
        t=[(k,x.strip()) for k,x in re.findall(r'^User ([12]): *(.+)$',r[2],re.M)]
        gid=fn[:3]+str(i);g=[]
        for j in range(1,len(t)):
            k,y=t[j]
            if human.search(y) or len(y.split())<4 or len(y.split())>32 or y.count('?')>1:continue
            if re.match(r'^(yes|no|sure|of course|yeah|absolutely|good|hi|hello|thanks|thank you|great question|definitely|not really|you.re welcome)\b',y,re.I):continue
            a=t[j-1][1]
            if len(a.split())<5 or len(a.split())>42 or unsafe.search(a+' '+y) or norm(a) in blocked or norm(a) in seen or k==t[j-1][0]:continue
            if '?' in a and re.search(r'\byou(r)?\b',a,re.I):continue
            h=[a]
            for n in [3,5,7]:
                if j<n:break
                u,b=t[j-n][1],t[j-n+1][1]
                if human.search(b) or unsafe.search(u+' '+b) or len(u+b)>230 or norm(u) in blocked or len(u.split())<4:break
                h=[u,b]+h
            seen.add(norm(a));g.append(dict(topic='everyday',source=gid,turns=h,answer=y))
        if g:groups.append(g)
rng.shuffle(groups)
test=[];pool=[];used=set();chosen=set()
for group in groups:
    if len(test)>=3000:break
    for r in group:
        test.append(dict(r,split='evaluation'));used.update(map(norm,r['turns'][::2]));chosen.add(r['source'])
        if len(test)==3000:break
for group in groups:
    if group[0]['source'] not in chosen:
        pool.extend(dict(r,split='candidate') for r in group if not used.intersection(map(norm,r['turns'][::2])))
rng.shuffle(pool)
pool=sorted(pool,key=lambda r:len(r['turns'])==1)[:30000]
rng.shuffle(pool)
save('corpus/candidates.jsonl',pool);save('corpus/evaluation.jsonl',test)
pairs=[]
for r in pool:
    if len(pairs)>=5000:break
    alt=rng.choice(pool)
    if alt['source']==r['source'] or alt['answer']==r['answer']:continue
    pairs.append(dict(turns=r['turns'],chosen=r['answer'],rejected=alt['answer'],source=r['source'],label='automatic mismatched reply, pending review'))
save('corpus/pairs.jsonl',pairs)
print('pools',len(pool),len(test),len(pairs),len(set(x['source'] for x in pool)),collections.Counter(len(r['turns']) for r in pool))
(D/'corpus/input-sha.json').write_text(json.dumps(files,indent=2))
