"""CPU-friendly final-block LoRA for the official text stream of Qwen3.5-4B."""
from pathlib import Path
import argparse, hashlib, math, json, random, time
import torch
from torch import nn
from torch.nn import functional as F
from safetensors import safe_open
from safetensors.torch import save_file, load_file
from transformers import AutoTokenizer, AutoConfig
from transformers.models.qwen3_5.modeling_qwen3_5 import Qwen3_5DecoderLayer,Qwen3_5TextRotaryEmbedding,Qwen3_5RMSNorm

ROOT=Path(__file__).resolve().parent
REV='851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a'
CHECKSUMS=['26a93f066e1916adb13453dae5a0c707c0fbc71299ed98779571a907b8e74c61','cb544bd9bfae93dc59b0f22b292f5933573854a7f9b97835c67060d7d910e188']
PREFIX='model.language_model.'
RANK=16
DT=torch.bfloat16
from voice import system
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

class Weights:
    def __init__(self,base):
        self.path=Path(base)
        self.cfg=AutoConfig.from_pretrained(base,local_files_only=True).text_config
        self.cfg._attn_implementation='sdpa'
        self.index=json.loads((self.path/'model.safetensors.index.json').read_text())['weight_map']
        self.names=sorted(set(self.index.values()))
        assert len(self.names)==2 and self.cfg.num_hidden_layers==32
    def verify(self):
        for fn,h in zip(self.names,CHECKSUMS):
            if sha(self.path/fn)!=h:raise ValueError('Unexpected base shard '+fn)
    def read(self,k):
        with safe_open(self.path/self.index[k],framework='pt') as f:return f.get_tensor(k)
    def block(self,i):
        with torch.device('meta'): block=Qwen3_5DecoderLayer(self.cfg,i)
        prefix=PREFIX+f'layers.{i}.'
        block.load_state_dict({k:self.read(prefix+k) for k in block.state_dict()},assign=True)
        return block.eval().requires_grad_(False)
    def norm(self):
        n=Qwen3_5RMSNorm(self.cfg.hidden_size,eps=self.cfg.rms_norm_eps)
        n.load_state_dict({'weight':self.read(PREFIX+'norm.weight')},assign=True)
        return n.requires_grad_(False)
    def embed(self):return self.read(PREFIX+'embed_tokens.weight')

def examples(base):
    tok=AutoTokenizer.from_pretrained(base,local_files_only=True)
    rows=[]
    for split in ['train','validation']:
        for i,line in enumerate((ROOT/(split+'.jsonl')).read_text().splitlines()):
            r=json.loads(line)
            messages=[dict(role='system',content=system(r.get('voice',['Felicia','Feelix'][i%2])))]
            messages.extend(dict(role=['user','assistant'][j%2],content=t) for j,t in enumerate(r['turns']))
            prompt=tok.apply_chat_template(messages,tokenize=False,add_generation_prompt=True,enable_thinking=False)
            assert prompt.endswith('<think>\n\n</think>\n\n')
            ids=tok.encode(prompt,add_special_tokens=False)
            target=tok.encode(r['answer'],add_special_tokens=False)+[tok.convert_tokens_to_ids('<|im_end|>')]
            rows.append((split,ids+target[:-1],target))
    return rows

def run_layer(block,x,rotary):
    pos=torch.arange(x.size(1)).view(1,-1).expand(x.size(0),-1)
    pe=rotary(x,pos[None].expand(3,-1,-1))
    return block(x,position_embeddings=pe,attention_mask=None,position_ids=pos,use_cache=False)

@torch.no_grad()
def cache(w,rows,rotary):
    # Right-padding only. All losses exclude padding and context. Causal attention
    # ensures earlier tokens never see padding, even for the recurrent layers.
    order=sorted(range(len(rows)),key=lambda i:len(rows[i][1]))
    groups=[]
    embed=w.embed()
    for i in range(0,len(order),6):
        ids=order[i:i+6]
        tokens=nn.utils.rnn.pad_sequence([torch.tensor(rows[j][1]) for j in ids],batch_first=True)
        groups.append((ids,F.embedding(tokens,embed)))
    del embed
    for i in range(31):
        block=w.block(i)
        groups=[(ids,run_layer(block,x,rotary)) for ids,x in groups]
        del block
        print('frozen block',i,round(time.time()-start,1),flush=True)
    return {str(j):x[k,:len(rows[j][1])].clone() for ids,x in groups for k,j in enumerate(ids)}

class LowRank(nn.Module):
    def __init__(self,layer):
        super().__init__()
        self.layer=layer
        self.A=nn.Parameter(torch.empty(RANK,layer.in_features))
        nn.init.kaiming_uniform_(self.A,a=math.sqrt(5))
        self.B=nn.Parameter(torch.zeros(layer.out_features,RANK))
    def forward(self,x):
        return self.layer(x)+F.linear(F.linear(x.float(),self.A),self.B).to(x.dtype)

def fit(w,rows,h,rotary,out,epochs,reference=None):
    block=w.block(31)
    norm=w.norm()
    head=w.embed()
    adapters={}
    for k,m in list(block.named_modules()):
        if isinstance(m,nn.Linear):
            a=LowRank(m)
            parent,name=k.rsplit('.',1)
            setattr(block.get_submodule(parent),name,a)
            adapters[k]=a
    params=[p for p in block.parameters() if p.requires_grad]
    opt=torch.optim.AdamW(params,lr=0.00018,weight_decay=0.01)
    def loss(idx):
        inputs=nn.utils.rnn.pad_sequence([h[str(j)] for j in idx],batch_first=True)
        states=run_layer(block,inputs,rotary)
        selected=torch.cat([states[b,len(rows[j][1])-len(rows[j][2]):len(rows[j][1])] for b,j in enumerate(idx)])
        labels=torch.tensor([t for j in idx for t in rows[j][2]])
        logits=F.linear(norm(selected),head)
        return F.cross_entropy(logits.float(),labels),len(labels)
    train=[i for i,r in enumerate(rows) if r[0]=='train']
    valid=[i for i,r in enumerate(rows) if r[0]=='validation']
    @torch.no_grad()
    def evaluate():
        total=n=0
        for i in range(0,len(valid),4):
            v,k=loss(valid[i:i+4]);total+=float(v)*k;n+=k
        return total/n
    best=evaluate()
    result={'base':'Qwen/Qwen3.5-4B','revision':REV,'rank':RANK,'alpha':RANK,'layer':31,'modules':list(adapters),
            'trainable':sum(p.numel() for p in params),'train_rows':len(train),'validation_rows':len(valid),
            'train_tokens':sum(len(rows[i][2]) for i in train),'validation_tokens':sum(len(rows[i][2]) for i in valid),
            'baseline_nll':best,'best_epoch':0,'epochs':[]}
    if reference:
        pilot=load_file(str(reference))
        with torch.no_grad():
            saved=[p.clone() for p in params]
            for k,m in adapters.items():
                for letter in 'AB':
                    getattr(m,letter).copy_(pilot[PREFIX+'layers.31.'+k+'.lora_'+letter+'.weight'])
            result['prior_adapter_nll']=evaluate()
            result['initialization']='v2 adapter'
    print(result,flush=True)
    for epoch in range(1,epochs+1):
        random.shuffle(train)
        total=n=0
        for i in range(0,len(train),4):
            opt.zero_grad(set_to_none=True)
            v,k=loss(train[i:i+4])
            v.backward()
            nn.utils.clip_grad_norm_(params,1.,error_if_nonfinite=True)
            opt.step()
            total+=v.item()*k;n+=k
        val=evaluate()
        result['epochs'].append(dict(epoch=epoch,train_nll=total/n,validation_nll=val))
        print(result['epochs'][-1],flush=True)
        if val<best:
            best=val;result['best_epoch']=epoch
            state={PREFIX+'layers.31.'+k+'.lora_'+letter+'.weight':getattr(m,letter).detach().contiguous() for k,m in adapters.items() for letter in 'AB'}
            save_file(state,str(out/'adapter.safetensors'),metadata={'revision':REV,'scale':'1'})
        (out/'metrics.json').write_text(json.dumps(result,indent=2))
        if epoch-result['best_epoch']>=2:break

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('base')
    parser.add_argument('--threads',type=int,default=6)
    parser.add_argument('--epochs',type=int,default=5)
    parser.add_argument('--out',type=Path,default=ROOT/'result')
    parser.add_argument('--cache',type=Path)
    parser.add_argument('--reference',type=Path)
    parser.add_argument('--old-cache',type=Path)
    a=parser.parse_args()
    start=time.time();random.seed(42);torch.manual_seed(42);torch.set_num_threads(a.threads)
    a.out.mkdir(exist_ok=True,parents=True)
    w=Weights(a.base);w.verify()
    rows=examples(a.base)
    key=hashlib.sha256(json.dumps([REV,rows]).encode()).hexdigest()
    rotary=Qwen3_5TextRotaryEmbedding(w.cfg)
    if a.cache and a.cache.exists():
        with safe_open(a.cache,framework='pt') as f:assert f.metadata()['key']==key
        h=load_file(str(a.cache))
    else:
        if a.old_cache:
            current=ROOT
            ROOT=current/'reference'
            old=examples(a.base)
            ROOT=current
            idx=list(range(150))+list(range(500,531))
            assert old==[rows[i] for i in idx]
            with safe_open(a.old_cache,framework='pt') as f:
                assert f.metadata()['key']==hashlib.sha256(json.dumps([REV,old]).encode()).hexdigest()
                h={str(i):f.get_tensor(str(j)) for j,i in enumerate(idx)}
            extra=[i for i in range(len(rows)) if i not in idx]
            new=cache(w,[rows[i] for i in extra],rotary)
            h.update({str(i):new[str(j)] for j,i in enumerate(extra)})
        else:h=cache(w,rows,rotary)
        if a.cache:save_file(h,str(a.cache),metadata={'key':key})
    fit(w,rows,h,rotary,a.out,a.epochs,a.reference or ROOT/"reference"/"pilot.safetensors")
