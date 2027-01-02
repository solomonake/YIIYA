"""Judge v3: one close-up pair per question."""
import sys; sys.path.insert(0,'.')
from judge_parts import call; import base64,io,concurrent.futures as cf; from PIL import Image
def im(p,v): b=io.BytesIO(); Image.open(f'{p}_{v}.png').convert('RGB').resize((640,640),Image.LANCZOS).save(b,'PNG'); return 'data:image/png;base64,'+base64.b64encode(b.getvalue()).decode()
Q="Two renders of one 3D character from the same camera. First describe every visible difference between image 1 and image 2 (position of eyes and feet, missing buttons or fingers, rippled or faceted surface, colour marks). Then say which image has a manufacturing fault. JSON only."
SC={"type":"json_schema","json_schema":{"name":"v","strict":True,"schema":{"type":"object","properties":{"differences":{"type":"string","maxLength":260},"faulty":{"type":"string","enum":["none","image_1","image_2"]}},"required":["differences","faulty"]}}}
def ask(a,b,v): return call(dict(model='qwen/qwen3.5-9b',temperature=0,max_tokens=220,response_format=SC,reasoning_effort='none',messages=[dict(role='user',content=[dict(type='text',text=Q),dict(type='image_url',image_url=dict(url=im(a,v))),dict(type='image_url',image_url=dict(url=im(b,v)))])]))
def run(jobs):
    def one(j): g,b,v,o=j; r=ask(b if o else g,g if o else b,v); w=r['faulty']; return j,('none' if w=='none' else 'bad' if (w=='image_1')==bool(o) else 'good'),r['differences']
    with cf.ThreadPoolExecutor(3) as ex: return list(ex.map(one,jobs))
if __name__=='__main__':
    g='../blend/smgood'; J=[(g,f'../blend/sm_{k}',v,o) for k,v in(('eyeup','face'),('lostbutton','hand'),('ridges','face'),('bootgap','v000')) for o in(0,1)]+[(g,g,v,0) for v in('face','hand')]
    for (a,b,v,o),w,d in run(J): print(b.split('/')[-1],v,o,'-> flagged',w,'|',d[:170])
