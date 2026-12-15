from pathlib import Path
import json,re,collections
D=Path(__file__).resolve().parent
read=lambda p:[json.loads(x) for x in (D/p).read_text().splitlines()]
norm=lambda x:re.sub(r'[\W_]+','',x.casefold())
data=read('reference/train.jsonl')
for line in (D/'extra.txt').read_text().splitlines():
    *turns,y=line.split('|')
    data.append(dict(turns=turns,answer=y,topic='follow-up',split='train'))
pool=read('corpus/candidates.jsonl')
used=set(); opening=collections.Counter()
def select(pool,n,split,minlen):
    out=[]
    for r in pool:
        t=r['turns'];a=r['answer'];p=' '.join(a.lower().split()[:3])
        if re.search(r"\b(will|smart|need to|obviously|definitely|change your|better than|everyone|certainly|used to|sure|if you try|was really|was great|anything is possible|of course|easy|must be a great|great parent|dumb|must be very|lucky|must have|proud of you|should|believe in|everything|cool job|careful|other people|advice|why don|trust|librarian|bet|beautiful|rich|that bad|stupid|difficult|kids?|dreams come true)\b",a,re.I):continue
        if len(t)<minlen or opening[p]>=4 or r['source'] in used or norm(a) in used:continue
        if not 7<=len(a.split())<=27 or '?' in t[-1] or not a.endswith(('.','?','!')):continue
        if re.search(r'\b(you should|love you|best friend|hang out|together|yourself|talking to you|meet|see you|get married|your phone|drinks|invite|romantic|beautiful|handsome|lonely|suicide|date|drinking|alcohol|girlfriend|boyfriend|attractive|hot|you are right|pretty|crime|always|ever been|your job|age|old are|children|wife|husband|partner|how old|personal|where do you live|where are you from|parents|america|usa|husband|ever tried|cute|nice name|what about you|tell me about yourself|sorry for your loss)\b',' '.join(t+[a]),re.I):continue
        if not re.search(r"\b(i|i'm|my|i've)\b",t[-1],re.I):continue
        if '?' in a and sum('?' in x['answer'] for x in out)>=n*.49:continue
        if not re.search(r'\b(you|your|sounds|congrats|congratulations|great|interesting|that|fun)\b',a,re.I):continue
        used.update([norm(a),r['source']]);opening[p]+=1
        out.append(dict(r,split=split))
        if len(out)==n:break
    return out
data+=select(pool,100,'train',5)+select(pool,140,'train',3)+select(pool,70,'train',1)
val=read('reference/validation.jsonl')+select(read('corpus/evaluation.jsonl'),35,'validation',3)
for split,items in [('train',data),('validation',val)]:
    print(split,len(items),collections.Counter(len(x['turns']) for x in items))
    (D/(split+'.jsonl')).write_text(''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in items))
