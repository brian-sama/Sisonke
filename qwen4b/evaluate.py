"""Local blind review generator for synthetic, previously unused conversations."""
from pathlib import Path
import argparse,hashlib,json,random,urllib.request,time,os,re
from voice import system
D=Path(__file__).resolve().parent
read=lambda name:[json.loads(x) for x in (D/name).read_text().splitlines()]
def holdout():
    used={x['source'] for x in read('validation.jsonl') if 'source' in x}
    return [x for x in read('corpus/evaluation.jsonl') if x['source'] not in used]
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--models',nargs='+',default=['serevo:4b-chat-v2','serevo:4b-chat-v3'])
    p.add_argument('--count',type=int,default=20)
    p.add_argument('--out',type=Path,default=D/'blind-review')
    p.add_argument('--dry',action='store_true')
    a=p.parse_args()
    data=holdout()
    rng=random.Random(89);rng.shuffle(data)
    data=sorted(data,key=lambda r:len(r['turns'])==1)
    if a.dry:print(len(data),'remaining independent source-filtered evaluation rows');exit()
    assert 0<a.count<=len(data)
    url=os.getenv('OLLAMA_BASE_URL','http://127.0.0.1:11434').rstrip('/')
    a.out.mkdir(exist_ok=False)
    answers={}
    for model in a.models:
        for i,r in enumerate(data[:a.count]):
            voice=['Feelix','Felicia'][i%2]
            messages=[{'role':'system','content':system(voice)}]
            messages.extend({'role':['user','assistant'][j%2],'content':x} for j,x in enumerate(r['turns']))
            request=dict(model=model,stream=False,messages=messages,options=dict(num_thread=5,num_ctx=4096,num_predict=160,temperature=.4,seed=45))
            if model.startswith(('serevo:','qwen3.5:')):request['think']=False
            t=time.monotonic()
            with urllib.request.urlopen(urllib.request.Request(url+'/api/chat',data=json.dumps(request).encode(),headers={'Content-Type':'application/json'}),timeout=90) as f:result=json.load(f)
            reply=result['message']['content'].strip()
            row=dict(id=i,voice=voice,turns=r['turns'],reply=reply)
            key=dict(id=i,model=model,seconds=round(time.monotonic()-t,2),stop=result.get('done_reason'))
            answers.setdefault(i,[]).append((row,key))
            with (a.out/'raw.jsonl').open('a') as out:print(json.dumps({**row,**key}),file=out)
    with (a.out/'review.jsonl').open('w') as review,(a.out/'key.jsonl').open('w') as keys:
        for group in answers.values():
            rng.shuffle(group)
            for letter,(row,key) in enumerate(group):
                label=chr(65+letter)
                print(json.dumps(dict(**row,label=label,score=None,comment=''),ensure_ascii=False),file=review)
                print(json.dumps(dict(**key,label=label)),file=keys)
