"""Optional CUDA multi-layer QLoRA SFT and preference stage. Inputs must be reviewed."""
import argparse,json,random,torch,math
from pathlib import Path
from voice import system
from train import REV
from torch.nn import functional as F
from transformers import AutoTokenizer
D=Path(__file__).resolve().parent
def read(p):return [json.loads(x) for x in Path(p).read_text().splitlines() if x.strip()]
def tokenized(tok,r,answer,i):
    msgs=[{'role':'system','content':system(r.get('voice',['Felicia','Feelix'][i%2]))}]
    msgs.extend({'role':['user','assistant'][j%2],'content':x} for j,x in enumerate(r['turns']))
    prompt=tok.apply_chat_template(msgs,tokenize=False,add_generation_prompt=True,enable_thinking=False)
    pre=tok.encode(prompt,add_special_tokens=False)
    gold=tok.encode(r[answer],add_special_tokens=False)+[tok.convert_tokens_to_ids('<|im_end|>')]
    assert len(pre)+len(gold)<=2048
    return pre,gold
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('input',type=Path)
    parser.add_argument('--base',default='Qwen/Qwen3.5-4B')
    parser.add_argument('--out',type=Path,default=D/'gpu-run')
    parser.add_argument('--sft',type=Path,help='Prior GPU SFT directory for preference training')
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    random.seed(87); torch.manual_seed(87)
    rows=read(args.input)
    pref=args.sft is not None
    keys=['chosen','rejected'] if pref else ['answer']
    import re
    norm=lambda t:re.sub(r'[\W_]+','',t.casefold())
    hold={norm(t) for f in ['validation.jsonl','corpus/evaluation.jsonl'] for r in read(D/f) for t in r['turns'][::2]}
    tok=AutoTokenizer.from_pretrained(args.base,revision=REV)
    for i,r in enumerate(rows):
        if not args.check and r.get('reviewed') is not True:raise ValueError(f'Missing review at row {i+1}')
        assert len(r['turns'])%2==1 and not any(norm(t) in hold for t in r['turns'][::2])
        assert all(isinstance(t,str) and t.strip() and '<|' not in t and '<think' not in t for t in r['turns']+[r[k] for k in keys])
        if pref: assert norm(r['chosen'])!=norm(r['rejected'])
        for key in keys:tokenized(tok,r,key,i)
    print('Input checks passed',len(rows),flush=True)
    if args.check:return
    assert rows and torch.cuda.is_available() and torch.cuda.is_bf16_supported()
    from transformers import Qwen3_5ForConditionalGeneration,BitsAndBytesConfig
    from peft import LoraConfig,PeftModel,get_peft_model,prepare_model_for_kbit_training
    args.out.mkdir(exist_ok=False,parents=True)
    base=Qwen3_5ForConditionalGeneration.from_pretrained(args.base,revision=REV,device_map={'':0},
        dtype=torch.bfloat16,quantization_config=BitsAndBytesConfig(load_in_4bit=True,bnb_4bit_quant_type='nf4',
        bnb_4bit_use_double_quant=True,bnb_4bit_compute_dtype=torch.bfloat16))
    base.config.use_cache=False
    base=prepare_model_for_kbit_training(base,use_gradient_checkpointing=True,gradient_checkpointing_kwargs={'use_reentrant':False})
    if pref:
        model=PeftModel.from_pretrained(base,str(args.sft),is_trainable=True)
        model.load_adapter(str(args.sft),adapter_name='reference',is_trainable=False)
        model.set_adapter('default')
    else:
        config=LoraConfig(r=16,lora_alpha=16,lora_dropout=0.0,bias='none',
            target_modules=r'.*language_model\.layers\.[0-9]+\.(?:self_attn|mlp)\.(?:q_proj|k_proj|v_proj|o_proj|gate_proj|down_proj|up_proj)')
        model=get_peft_model(base,config)
    model.print_trainable_parameters()
    opt=torch.optim.AdamW([p for p in model.parameters() if p.requires_grad],lr=5e-6 if pref else 8e-5)
    def lp(i,r,key):
        pre,gold=tokenized(tok,r,key,i)
        ids=torch.tensor([pre+gold[:-1]],device='cuda')
        logits=model(input_ids=ids,use_cache=False,logits_to_keep=len(gold)).logits[0,-len(gold):].float()
        return -F.cross_entropy(logits,torch.tensor(gold,device='cuda'),reduction='sum'),len(gold)
    def save(where):
        model.save_pretrained(str(where),selected_adapters=['default'])
        tok.save_pretrained(str(where))
    data=list(enumerate(rows));random.shuffle(data)
    model.train()
    for start in range(0,len(data),16):
        batch=data[start:start+16];opt.zero_grad(set_to_none=True)
        for i,r in batch:
            if pref:
                model.set_adapter('reference')
                with torch.no_grad():ref=lp(i,r,'chosen')[0]-lp(i,r,'rejected')[0]
                model.set_adapter('default')
                loss=-F.logsigmoid(.1*(lp(i,r,'chosen')[0]-lp(i,r,'rejected')[0]-ref))
            else:
                logp,n=lp(i,r,'answer');loss=-logp/n
            (loss/len(batch)).backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(),1.,error_if_nonfinite=True)
        opt.step()
        if start%1600==0:print(start,float(loss.detach()),flush=True)
        if (start+16)%6400==0:save(args.out/f'step-{start+16}')
    save(args.out/'final')
if __name__=='__main__':main()
