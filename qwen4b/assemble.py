"""Build a byte-verified Serevo GGUF with Python 3.9+ and no extra packages."""
from pathlib import Path
import argparse,hashlib,json,os,subprocess
D=Path(__file__).resolve().parent
BASE_URL='https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf'
BASE_HASH='00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4'
def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        while b:=f.read(4<<20): h.update(b)
    return h.hexdigest()
def check(p,h):
    if digest(p)!=h: raise SystemExit(f'Checksum mismatch for {p}. Check the download before retrying.')
def build(base,target,manifest):
    if target.exists():
        check(target,manifest['sha256'])
        print('Verified',target)
        return
    if not base.exists():
        tmp=base.with_suffix('.download')
        print('Downloading pinned public Qwen base with curl',flush=True)
        subprocess.run(['curl','-fL','--retry','4','--retry-delay','3','-C','-','-o',str(tmp),BASE_URL],check=True)
        check(tmp,BASE_HASH)
        tmp.rename(base)
    else:check(base,BASE_HASH)
    patch=D/'result'/'trained-block.bin'
    check(patch,manifest['patch_sha256'])
    temp=target.with_suffix('.building')
    h=hashlib.sha256()
    with base.open('rb') as b,patch.open('rb') as p,temp.open('wb') as out:
        for source,offset,size in manifest['segments']:
            f=p if source=='patch' else b
            f.seek(offset)
            while size:
                chunk=f.read(min(size,4<<20))
                if not chunk:raise EOFError(source)
                out.write(chunk)
                h.update(chunk)
                size-=len(chunk)
    if manifest.get('sha256') and h.hexdigest()!=manifest['sha256']:raise ValueError('Unexpected output')
    temp.rename(target)
    print('Built',target,h.hexdigest())
    return h.hexdigest()
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--base',type=Path,default=D/'Qwen3.5-4B-Q4_K_M.gguf')
    a=p.parse_args()
    build(a.base,D/'serevo-4b-Q4_K_M.gguf',json.loads((D/'result/layout.json').read_text()))
