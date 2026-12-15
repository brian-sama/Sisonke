"""Merge the trained LoRA into original BF16 layer 31, then build a compact Q8 patch."""
from pathlib import Path
import argparse,struct,json,torch,gguf
from safetensors.torch import load_file
from assemble import D,build,digest,check,BASE_HASH
from train import Weights,PREFIX
p=argparse.ArgumentParser()
p.add_argument('hf',type=Path)
p.add_argument('gguf',type=Path)
a=p.parse_args()
torch.set_num_threads(4)
w=Weights(a.hf)
w.verify()
check(a.gguf,BASE_HASH)
if (D/'serevo-4b-Q4_K_M.gguf').exists():raise FileExistsError('Move the previous GGUF before exporting.')
state=load_file(str(D/'result/adapter.safetensors'))
mapping={'mlp.down_proj':'ffn_down','mlp.gate_proj':'ffn_gate','mlp.up_proj':'ffn_up','self_attn.q_proj':'attn_q','self_attn.k_proj':'attn_k','self_attn.v_proj':'attn_v','self_attn.o_proj':'attn_output'}
updates={'blk.31.'+g+'.weight':PREFIX+'layers.31.'+name for name,g in mapping.items()}
r=gguf.GGUFReader(str(a.gguf))
header=bytearray(r.data[:r.data_offset].tobytes())
segments=[['patch',0,len(header)]]
pos=0
seen=set()
patch=D/'result/trained-block.bin'
with patch.open('wb') as out:
    out.write(header)
    for t in sorted(r.tensors,key=lambda t:t.data_offset):
        offset=t.field.offset+8+len(t.name.encode())+4+8*len(t.shape)
        assert struct.unpack_from('<IQ',header,offset)==(int(t.tensor_type),int(t.data_offset-r.data_offset))
        tp=t.tensor_type
        if t.name in updates:
            key=updates[t.name]
            seen.add(t.name)
            original=w.read(key+'.weight')
            assert list(original.shape)==list(reversed(t.shape))
            merged=(original.float()+state[key+'.lora_B.weight']@state[key+'.lora_A.weight']).bfloat16()
            assert torch.isfinite(merged).all() and not torch.equal(original,merged)
            tp=gguf.GGMLQuantizationType.Q8_0
            start=out.tell()
            for x in merged.split(256):
                out.write(gguf.quants.quantize(x.float().numpy(),tp).tobytes())
            size=out.tell()-start
            source='patch'
        else:
            source='base'
            start=int(t.data_offset)
            size=int(t.n_bytes)
        assert pos%32==0 and size%32==0
        struct.pack_into('<IQ',header,offset,int(tp),pos)
        pos+=size
        prev=segments[-1]
        if prev[0]==source and prev[1]+prev[2]==start:prev[2]+=size
        else:segments.append([source,start,size])
    assert seen==set(updates)
    out.seek(0)
    out.write(header)
manifest=dict(segments=segments,patch_sha256=digest(patch))
if __import__('os').getenv('PATCH_ONLY')=='1':
    (D/'result/layout.pending').write_text(json.dumps(manifest))
    raise SystemExit(0)
manifest['sha256']=build(a.gguf,D/'serevo-4b-Q4_K_M.gguf',manifest)
(D/'result/layout.json').write_text(json.dumps(manifest,indent=2))
