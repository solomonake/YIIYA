import sys; from PIL import Image,ImageDraw,ImageFont; from looks_list import L; import os
d,out,cols,px=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); q=sys.argv[5].split(',') if len(sys.argv)>5 else None
I=[(i,x) for i,x in enumerate(L) if os.path.exists(f'{d}/r/{i:03d}.png') and (not q or x['name'] in q or x['group'] in q)]; f=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',max(13,px//17)); rows=-(-len(I)//cols); s=Image.new('RGB',(cols*px,rows*px),'#fff6ea')
for k,(i,x) in enumerate(I):
    im=Image.open(f'{d}/r/{i:03d}.png').convert('RGB').resize((px,px),Image.LANCZOS); b=im.getpixel((px//2,px//12)); ImageDraw.Draw(im).text((px//22,px//26),x['name'],font=f,fill='#1f1630' if sum(b)>330 else '#ffffff'); s.paste(im,(k%cols*px,k//cols*px))
s.save(out); print(len(I),'in sheet')
