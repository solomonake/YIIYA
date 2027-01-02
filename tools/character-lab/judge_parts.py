"""Judge v2: bigger pictures, part-by-part inspection, and 'same' is allowed. The verdict is counted from the parts, not asked for.
A verdict stands only when both picture orders agree; anything else is 'unsure'."""
import sys,json,base64,io,urllib.request,concurrent.futures as cf
from PIL import Image
V=['v000','v045','v135','v225','face','hand']; PARTS=['eyes','face_skin','head_fins','hands','clothes','buttons','boots','tail']
def sheet(p,px=384):
    s=Image.new('RGB',(px*3,px*2))
    for i,v in enumerate(V): s.paste(Image.open(f'{p}_{v}.png').convert('RGB').resize((px,px),Image.LANCZOS),(i%3*px,i//3*px))
    b=io.BytesIO(); s.save(b,'JPEG',quality=93); return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
Q=("Image 1 is model A and image 2 is model B: the same 3D character from the same six angles. One copy may have a small manufacturing fault. "
   "For each body part, compare A with B and say which copy has it WORSE: missing, moved, lopsided, torn, rippled, faceted or discoloured. Answer 'same' when you see no real difference; many parts will be the same. JSON only.")
SC={"type":"json_schema","json_schema":{"name":"v","strict":True,"schema":{"type":"object","properties":{p:{"type":"string","enum":["same","A_worse","B_worse"]} for p in PARTS},"required":PARTS}}}
def call(body):
    r=json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:1234/v1/chat/completions',json.dumps(body).encode(),{'Content-Type':'application/json'}),timeout=150)); return json.loads(r['choices'][0]['message']['content'])
def ask(a,b,model='qwen/qwen3.5-9b'):
    return call(dict(model=model,temperature=0,max_tokens=200,response_format=SC,reasoning_effort='none',messages=[dict(role='user',content=[dict(type='text',text=Q),dict(type='image_url',image_url=dict(url=a)),dict(type='image_url',image_url=dict(url=b))])]))
def compare(pairs,workers=3):
    im={p:sheet(p) for x in pairs for p in x}
    def one(j):
        (p,q),o=j; r=ask(im[q if o else p],im[p if o else q]); A,B=(1,0) if o else (0,1)   # index of the model shown as A / B
        return j,{k:(None if v=='same' else A if v=='A_worse' else B) for k,v in r.items()}
    with cf.ThreadPoolExecutor(workers) as ex: R=dict(ex.map(one,[(x,o) for x in pairs for o in(0,1)]))
    out={}
    for x in pairs:
        a,b=R[(x,0)],R[(x,1)]; parts={k:a[k] for k in PARTS if a[k] is not None and a[k]==b[k]}; n=[list(parts.values()).count(i) for i in(0,1)]
        out[x]=dict(verdict='same' if not any(n) else 'first worse' if n[0]>n[1] else 'second worse' if n[1]>n[0] else 'unsure',agreed=parts,raw=[a,b])
    return out
if __name__=='__main__':
    for (p,q),r in compare([tuple(a.split('=')) for a in sys.argv[1:]]).items(): print(p.split('/')[-1],'vs',q.split('/')[-1],'->',r['verdict'],{k:('first','second')[v] for k,v in r['agreed'].items()},'| flagged per order',[sum(v is not None for v in x.values()) for x in r['raw']])
